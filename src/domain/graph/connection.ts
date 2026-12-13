import {
  edgeRoleFor,
  getNodeDefinition,
  VIDEO_MODE_LABEL,
  VIDEO_PORTS_BY_MODE,
  VIDEO_PORT_MODE,
  videoModeOf,
  type VideoMode,
} from '../nodes/definitions';
import type { PortDef } from '../nodes/types';
import type { BoardDoc, BoardEdge, BoardNode } from '../types';
import { catalogCapability, catalogModel } from '../providers/catalog';
import { applyGraphCommand, makeEdge } from './commands';
import { validateConnection } from './validate';

/**
 * 连线决策层：这条线到底能不能连、以什么方式连。
 *
 * 校验（validate.ts）回答「这条边画布认不认」；
 * 这里回答「用户的这次拖线应该怎么落地」：
 * 直接连、切个模式再连、还是拒绝并说清楚怎么才能连上。
 * 两层的口径必须一致，所以它们读的是同一张模式表。
 */

/**
 * 切视频模式时的处置。
 *
 * `dropped` 非空表示这次切换会断掉已有的连线——那就不是「顺手切一下」，
 * 得让人自己决定，所以自动切换在这种情况下不做。
 */
export interface ModeSwitchPlan {
  /** 要切到的模式。 */
  mode: VideoMode;
  /** 触发切换的目标端口（提示语要用它的名字）。 */
  port: PortDef;
  /** 切过去会被断掉的连线。 */
  dropped: BoardEdge[];
}

/**
 * 把线拖到一个「当前模式不接」的端口上时，能不能靠切模式接上。
 *
 * 典型场景：视频节点默认是文生视频，参考图端口是暗的，
 * 用户从出图节点拖过来却只得到一句「当前节点模式不接受这个端口」。
 * 用户的意图很明确——他就是要用这张图当参考，模式本来就该跟着连线走。
 *
 * 返回 undefined 表示这个端口与模式无关（提示词端口，或不是视频节点）。
 */
export function planModeSwitch(doc: BoardDoc, targetId: string, targetPortKey: string): ModeSwitchPlan | undefined {
  const node = doc.nodes[targetId];
  if (!node || node.type !== 'video') return undefined;
  const mode = VIDEO_PORT_MODE[targetPortKey];
  if (!mode) return undefined;
  const port = getNodeDefinition(node.type)?.inputs.find((item) => item.key === targetPortKey);
  if (!port) return undefined;
  if (videoModeOf(node) === mode) return undefined;
  const keep = new Set(VIDEO_PORTS_BY_MODE[mode]);
  const dropped = Object.values(doc.edges).filter((edge) =>
    edge.target === targetId && !keep.has(edge.targetPort));
  return { mode, port, dropped };
}

/**
 * 这个模型支不支持某个视频模式。
 *
 * 口径与 prepare.ts 相同（都看目录里的 modes）：
 * - 模型留空是自动路由，不知道会路由到谁，就不拦；
 * - 自定义模型没有目录条目（catalogCapability 返回 undefined），一律放过，
 *   能不能跑由后端说了算；
 * - 已经选了模型就不该让它跑到运行那一步才失败。
 */
function unsupportedMode(node: BoardNode, mode: VideoMode): string | undefined {
  const modelId = String(node.data.model ?? '').trim();
  if (!modelId) return undefined;
  const modes = catalogCapability(modelId, 'video.generate')?.modes;
  if (!modes || modes.includes(mode)) return undefined;
  const modelName = catalogModel(modelId)?.displayName ?? modelId;
  return `${modelName} 不支持${VIDEO_MODE_LABEL[mode]}模式`;
}

/**
 * 连线该怎么落地的决策。
 *
 * 成功时连边一起给出：边的角色由端口决定，属于领域规则，
 * 调用方不该再自己查一遍端口表算角色（算错了会造出画布自己都不认的边）。
 */
export type ConnectionDecision =
  | { action: 'connect'; edge: BoardEdge }
  /** 先把目标节点切到某个模式，再把线连上。 */
  | { action: 'switchMode'; mode: VideoMode; edge: BoardEdge; message: string }
  | { action: 'reject'; message: string };

/**
 * 一次拖线的完整决策。
 *
 * 规则只有一条：用户的意图优先。端口被模式藏住时，先看能不能靠切模式接上；
 * 能（且不会断掉别的线）就切完再连，不能就把「为什么不行、怎么才行」
 * 一起说清楚，而不是丢一句「不接受这个端口」。
 */
export function decideConnection(
  doc: BoardDoc,
  sourceId: string,
  sourcePortKey: string,
  targetId: string,
  targetPortKey: string,
): ConnectionDecision {
  const source = doc.nodes[sourceId];
  const target = doc.nodes[targetId];
  // 端口在这里解析一次：既要写进边的 role，也要出现在提示语里。
  const sourcePort = source && getNodeDefinition(source.type)?.outputs
    .find((port) => port.key === sourcePortKey);
  const targetPort = target && getNodeDefinition(target.type)?.inputs
    .find((port) => port.key === targetPortKey);
  if (!source || !target || !sourcePort || !targetPort) {
    return { action: 'reject', message: '端口不存在' };
  }
  const role = edgeRoleFor(sourcePort, targetPort);

  const error = validateConnection(doc, sourceId, sourcePortKey, targetId, targetPortKey)
    .find((issue) => issue.severity === 'error');
  if (!error) {
    return { action: 'connect', edge: makeEdge(sourceId, sourcePortKey, targetId, targetPortKey, role) };
  }
  if (error.code !== 'GRAPH_PORT_HIDDEN') return { action: 'reject', message: error.message };

  const plan = planModeSwitch(doc, targetId, targetPortKey);
  if (!plan) return { action: 'reject', message: error.message };

  const current = videoModeOf(target);
  const nextLabel = VIDEO_MODE_LABEL[plan.mode];
  const portLabel = plan.port.label;

  if (plan.dropped.length) {
    return {
      action: 'reject',
      message: `视频节点当前是「${VIDEO_MODE_LABEL[current]}」；${portLabel}端口属于「${nextLabel}」，`
        + `直接切过去会断开 ${plan.dropped.length} 条已连的线。请先在右侧把模式改成「${nextLabel}」`,
    };
  }

  // 切完模式再校验一次：类型不匹配这类问题不是模式能解决的，
  // 不能顺手把模式改了再报一个更让人懵的错。
  const switched = applyGraphCommand(doc, { type: 'setVideoMode', nodeId: targetId, mode: plan.mode });
  const recheck = validateConnection(switched, sourceId, sourcePortKey, targetId, targetPortKey);
  const stillBad = recheck.find((issue) => issue.severity === 'error');
  if (stillBad) return { action: 'reject', message: stillBad.message };

  // 模型不支持这个模式时，线连上了节点也跑不了：
  // 与其留到运行那一步才报 PARAM_MODE_UNSUPPORTED，不如现在就说明白。
  const unsupported = unsupportedMode(target, plan.mode);
  if (unsupported) {
    return {
      action: 'reject',
      message: `${unsupported}。请先给这个节点换一个支持${nextLabel}模式的模型，再把${portLabel}接上`,
    };
  }

  return {
    action: 'switchMode',
    mode: plan.mode,
    edge: makeEdge(sourceId, sourcePortKey, targetId, targetPortKey, role),
    message: `视频节点已切到「${nextLabel}」，${portLabel}接上了`,
  };
}
