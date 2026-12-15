import { create } from 'zustand';
import {
  inboundTextAssetIds, prepareRun, type PrepareDeps, type RunLabel, type RunRequestDraft,
} from '../domain/run/prepare';
import type { BoardDoc, CostEstimate } from '../domain/types';
import type { Issue } from '../domain/nodes/types';
import { cancelRun as cancelRemoteRun, preparePaidRun, readAssetText, startPaidRun } from '../services/tauri';
import { useBoardStore } from '../stores/boardStore';
import { useProviderStore } from '../stores/providerStore';
import { useRunStore } from '../stores/runStore';
import { useStudioStore } from '../stores/studioStore';

export interface PendingRun {
  boardId: string;
  nodeId: string;
  request: RunRequestDraft;
  preview: Awaited<ReturnType<typeof preparePaidRun>>;
  label: RunLabel;
  cost?: CostEstimate;
  warnings: Issue[];
  inputCount: number;
  /** 重新生成：强制 cache miss，这次会真实调用模型。 */
  regenerate?: boolean;
}

interface RunControllerState {
  busy: Record<string, boolean>;
  pending?: PendingRun;
  requestRun(nodeId: string, association?: { entityId: string; action: string }, options?: RunRequestOptions): Promise<void>;
  /** 批量运行：按顺序请求运行多个节点。 */
  requestRunBatch(nodeIds: string[]): Promise<void>;
  confirmRun(): Promise<void>;
  dismissRun(): void;
  cancelRun(nodeId: string): Promise<void>;
}

export interface RunRequestOptions {
  /**
   * 重新生成：跳过缓存复用，强制真跑一次。
   *
   * 「运行」命中缓存时不会扣费、也不会出新图；想用同一份提示词再出一版，
   * 必须显式走这条路径。它照样要过费用确认。
   */
  regenerate?: boolean;
}

/**
 * 上游文本缓存。
 *
 * 文本资产本身不可变（内容寻址），所以按资产 id 缓存是安全的。
 * 但缓存没有失效入口：项目切换后旧的文本还留在内存里。
 * 这里按项目分桶，切项目自然隔离。
 */
const textCache = new Map<string, Map<string, string>>();

function cacheOf(projectId: string): Map<string, string> {
  const existing = textCache.get(projectId);
  if (existing) return existing;
  const created = new Map<string, string>();
  textCache.set(projectId, created);
  return created;
}

/** 丢弃某个项目的文本缓存。 */
export function invalidateTextCache(projectId?: string): void {
  if (projectId) {
    textCache.delete(projectId);
    return;
  }
  textCache.clear();
}

async function readTexts(assetIds: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const projectId = useStudioStore.getState().currentProjectId;
  if (!projectId) return out;
  const cache = cacheOf(projectId);
  await Promise.all(assetIds.map(async (assetId) => {
    const hit = cache.get(assetId);
    if (hit !== undefined) {
      out[assetId] = hit;
      return;
    }
    try {
      const value = await readAssetText(projectId, assetId);
      cache.set(assetId, value);
      out[assetId] = value;
    } catch (error) {
      // 读取失败与「内容本来为空」要能区分：留一条日志，运行前由 domain 拦截。
      // 只记录资产 id 与错误信息，不打印 API Key，也不打印资产内容。
      console.warn('[run] 读取上游文本失败', { assetId, message: messageOf(error) });
      out[assetId] = '';
    }
  }));
  return out;
}

function snapshotDeps(doc: BoardDoc): PrepareDeps {
  const studio = useStudioStore.getState();
  const providers = useProviderStore.getState();
  const runs = useRunStore.getState();
  return {
    project: studio.projects.find((item) => item.id === studio.currentProjectId),
    profiles: providers.profiles,
    hasKeys: providers.hasKeys,
    runs: Object.values(runs.runs),
    assets: runs.assets,
    texts: {},
    assetHost: providers.assetHost
      ? { strategy: providers.assetHost.strategy, publicBaseUrl: providers.assetHost.publicBaseUrl }
      : undefined,
  };
}

function notify(message: string) {
  useBoardStore.getState().notify(message);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 批量运行队列。
 *
 * requestRun 每次只准备一个节点并等待用户确认；批量要接着跑，
 * 就必须在确认完成后再从队列里取下一个，而不是在 for 循环里一次问完。
 */
let batchQueue: string[] = [];

async function drainBatch(): Promise<void> {
  while (batchQueue.length) {
    const state = useRunController.getState();
    if (state.pending) return;
    const nodeId = batchQueue[0];
    batchQueue = batchQueue.slice(1);
    await state.requestRun(nodeId);
    // 已经准备的这次要等用户确认：停在 pending，确认后由 confirmRun 再续上。
    if (useRunController.getState().pending) return;
  }
}

export const useRunController = create<RunControllerState>((set, get) => ({
  busy: {},

  async requestRun(nodeId, association, options) {
    // 确认框打开期间不再接受新的运行请求：背景里的「运行」按钮此时是失效的，
    // 避免 Enter 之类的按键重复发起运行、替换掉正在等待确认的那一次。
    if (get().pending) return;
    if (!useBoardStore.getState().board) return;
    set((state) => ({ busy: { ...state.busy, [nodeId]: true } }));
    try {
      // 运行前先把画布落库：后端按服务端画布校验节点与修订号，
      // 刚添加还没保存的节点会被判成「未知节点」。
      if (useBoardStore.getState().dirty) {
        await useBoardStore.getState().flush();
        const saveError = useBoardStore.getState().saveError;
        if (saveError) throw new Error(saveError);
        if (useBoardStore.getState().dirty) throw new Error('画布正在保存，请稍后再运行');
      }
      const doc = useBoardStore.getState().board;
      if (!doc) return;
      const deps = snapshotDeps(doc);
      const texts = await readTexts(inboundTextAssetIds(doc, nodeId, deps.runs, deps.assets));
      const regenerate = Boolean(options?.regenerate);
      const outcome = prepareRun(doc, nodeId, { ...deps, texts }, { regenerate });
      if (!outcome.ok) {
        notify(outcome.issues.map((issue) => issue.message).join('；'));
        return;
      }
      const request = association
        ? {
            ...outcome.request,
            entityId: association.entityId,
            action: association.action,
            cacheKey: `${outcome.request.cacheKey}:production:${association.entityId}:${association.action}`,
            cachedAssetId: undefined,
          }
        : outcome.request;
      const preview = await preparePaidRun(request.projectId, request.boardId, doc.revision ?? 0, request);
      // 生产动作（镜头重拍等）带自己的 cacheKey 后缀，后端不可能命中缓存，
      // 也不会复用已选候选：这里必须走确认流程，不能拿「缓存命中」的名义
      // 静默发起一次真实付费运行。
      // 「重新生成」同理：它明确要求强制 cache miss，必须走确认流程。
      if (outcome.cached && !association && !regenerate) {
        const run = await startPaidRun(preview, request);
        // 只回写这条运行记录：load() 会清空素材表（assets），不能在这里调用。
        useRunStore.getState().upsertRun(run);
        notify('缓存命中，未产生费用');
        return;
      }
      set({
        pending: {
          boardId: doc.id,
          nodeId,
          request,
          preview,
          label: outcome.label,
          cost: outcome.cost,
          warnings: outcome.warnings,
          inputCount: request.inputs.length,
          regenerate,
        },
      });
    } catch (error) {
      notify(messageOf(error));
    } finally {
      set((state) => ({ busy: { ...state.busy, [nodeId]: false } }));
    }
  },

  async requestRunBatch(nodeIds) {
    // 批量运行必须逐个走确认流程：一次性全部预检会同时弹出多个确认框，
    // 费用也说不清。这里排成队列，用户确认一个、跑一个，确认后自动续下一个。
    if (!nodeIds.length) return;
    if (get().pending) {
      notify('还有运行待确认，已停止批量运行');
      return;
    }
    batchQueue = [...nodeIds];
    await drainBatch();
  },

  async confirmRun() {
    const pending = get().pending;
    if (!pending) return;
    const currentBoardId = useBoardStore.getState().board?.id;
    if (currentBoardId !== pending.boardId) {
      // 画板已经切换：丢弃这次待确认的运行，不要用旧画板的请求发起运行。
      batchQueue = [];
      set({ pending: undefined });
      notify('画布已切换，本次运行已取消');
      return;
    }
    set({ pending: undefined, busy: { ...get().busy, [pending.nodeId]: true } });
    try {
      const run = await startPaidRun(pending.preview, pending.request);
      useRunStore.getState().upsertRun(run);
    } catch (error) {
      notify(messageOf(error));
    } finally {
      set((state) => ({ busy: { ...state.busy, [pending.nodeId]: false } }));
    }
    // 确认完这一条，继续准备队列里的下一条（没有队列时是空操作）。
    await drainBatch();
  },

  dismissRun() {
    batchQueue = [];
    set({ pending: undefined });
  },

  async cancelRun(nodeId) {
    const runs = useRunStore.getState().runs;
    const latest = Object.values(runs)
      .filter((run) => run.nodeId === nodeId)
      .sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0];
    if (!latest) return;
    if (latest.status !== 'queued' && latest.status !== 'running') {
      notify('该运行已经结束，无需取消');
      return;
    }
    try {
      await cancelRemoteRun(latest.id);
    } catch (error) {
      notify(messageOf(error));
    }
  },
}));
