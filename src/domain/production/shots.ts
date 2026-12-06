import type { TimelineClip } from '../media/timeline';
import { sha256Json } from '../hash';

export interface ShotAdoption { adoptionId: string; shotId: string; slot: string; assetId: string; specHash: string; adoptedAt: string }
export interface ReplacePreview { canKeepIn: boolean; canKeepOut: boolean; requiresConfirmation: boolean; message?: string }

/**
 * 镜头的主体绑定。
 *
 * 一个镜头里同时站着角色、站在某个地点、手里拿着道具，
 * 所以绑定是列表而不是单个字段：每个绑定带自己的主体与版本。
 */
export interface ShotBinding {
  bindingId: string;
  subjectId: string;
  version: number;
}

/** 读镜头的主体绑定；坏数据直接丢掉，不让一个坏条目卡住整个镜头。 */
export function readShotBindings(payload: Record<string, unknown>): ShotBinding[] {
  const raw = payload.bindings;
  if (!Array.isArray(raw)) return [];
  const items: ShotBinding[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const subjectId = typeof record.subjectId === 'string' ? record.subjectId.trim() : '';
    if (!subjectId) continue;
    const version = Number(record.version ?? 1);
    const bindingId = typeof record.bindingId === 'string' && record.bindingId.trim() ? record.bindingId.trim() : subjectId;
    items.push({ bindingId, subjectId, version: Number.isFinite(version) && version >= 1 ? version : 1 });
  }
  return items;
}

/**
 * 改一行的绑定。
 *
 * 换主体就地替换这一行（同一个主体只留一条）；
 * 清空主体（选了「未绑定」）则删掉这一行。
 */
export function setShotBinding(bindings: readonly ShotBinding[], bindingId: string, subjectId: string, version: number): ShotBinding[] {
  const target = subjectId.trim();
  const next = bindings.filter((binding) => binding.bindingId !== bindingId && binding.subjectId !== target);
  if (!target) return next;
  next.push({ bindingId, subjectId: target, version: version >= 1 ? version : 1 });
  return next;
}

/**
 * 新建一条空的绑定行。
 *
 * id 必须唯一：它既是 React 的 key，也是按行定位的依据，
 * 用「当前行数 + 1」这种序号会在删除行之后撞号。
 */
export function newShotBinding(): ShotBinding {
  return { bindingId: `new-${crypto.randomUUID()}`, subjectId: '', version: 1 };
}

/**
 * 绑定 → 写回镜头的 payload。
 *
 * 没选主体的行（用户点了「+ 绑定主体」但没选）直接丢掉：
 * 后端会因为找不到这个主体而整条保存失败。
 */
export function shotBindingsPayload(shotId: string, bindings: readonly ShotBinding[]): Array<{ bindingId: string; subjectId: string; version: number }> {
  return bindings
    .filter((binding) => binding.subjectId.trim())
    .map((binding) => ({ bindingId: `${shotId}:${binding.subjectId}`, subjectId: binding.subjectId, version: binding.version }));
}

export function shotSpecHash(spec: Record<string, unknown>): string {
  const keys = ['title', 'action', 'dialogue', 'durationMs', 'aspectRatio', 'emotionalBeat', 'hook', 'bindings', 'previousTail', 'genericReferenceIds'];
  return sha256Json(Object.fromEntries(keys.filter((key) => key in spec).map((key) => [key, spec[key]])));
}

export function previewShotReplacement(clip: TimelineClip, adoption: ShotAdoption, asset: { durationTicks: number }): ReplacePreview {
  const duration = clip.sourceOutTicks - clip.sourceInTicks;
  if (asset.durationTicks < duration) return { canKeepIn: clip.sourceInTicks < asset.durationTicks, canKeepOut: false, requiresConfirmation: true, message: '新候选短于当前片段，需要确认裁切' };
  return { canKeepIn: true, canKeepOut: true, requiresConfirmation: false };
}
