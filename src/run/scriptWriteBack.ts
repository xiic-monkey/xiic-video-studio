import { parseScriptPayload } from '../domain/nodes/scriptContent';
import { parseChapterScript } from '../domain/nodes/chapterScript';
import { formatCharacterProfile, parseCharacterProfile } from '../domain/nodes/characterProfile';
import { formatLocationProfile, parseLocationProfile } from '../domain/nodes/locationProfile';
import { formatLocationVariant, parseLocationVariant } from '../domain/nodes/locationVariant';
import { formatShotBreakdown, parseShotBreakdown } from '../domain/nodes/shotBreakdown';
import { parseShotPrompt } from '../domain/nodes/shotPrompt';
import { readAssetText } from '../services/tauri';
import { useBoardStore } from '../stores/boardStore';
import type { BoardNode, RunRecord } from '../domain/types';

/**
 * 运行结果回填。
 *
 * 不同节点类型的回填规则不一样，按类型分派：
 * 剧本节点回填正文与节拍，角色拆解节点回填档案正文与结构化结果。
 */

/**
 * 取这次运行的产物文本。
 *
 * 读不到（资产被删、读取失败）就返回空字符串，调用方据此放弃回填。
 */
async function runText(run: RunRecord): Promise<string> {
  const assetId = run.selectedAssetId ?? run.outputAssetIds[0];
  if (!assetId) return '';
  try {
    return await readAssetText(run.projectId, assetId);
  } catch {
    return '';
  }
}

/**
 * 取这次运行对应的节点。
 *
 * 必须是同一块画板上的节点：别的画布的运行结果不能写进当前画布。
 */
function targetNode(run: RunRecord): BoardNode | undefined {
  const board = useBoardStore.getState().board;
  if (!board || board.id !== run.boardId) return undefined;
  return board.nodes[run.nodeId];
}

/**
 * 文本节点的运行结果回填。
 *
 * 结果写到「生成结果」字段，不覆盖提示词：提示词是这次运行的输入，
 * 被结果冲掉就等于把输入和输出搅在一起。
 */
export async function applyTextOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'text') return;
  const text = await runText(run);
  if (!text) return;
  const output = text.trim();
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较与写回。
  const node = targetNode(run);
  if (!node || node.type !== 'text') return;
  if (!output || output === String(node.data.output ?? '')) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch: { output } }, { history: false });
}

/**
 * 剧本节点的运行结果回填。
 *
 * 剧本节点的输出就是它自己写着的正文与节拍，所以模型跑完后要把结果写回节点，
 * 下游才能立刻拿到新内容（也会让下游的缓存键失效，需要重新跑）。
 * 解析不出 JSON 就保持原样：宁可不回填，也不要把半截 JSON 塞进正文。
 */
export async function applyScriptOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'script') return;
  const text = await runText(run);
  if (!text) return;
  const payload = parseScriptPayload(text);
  if (!payload) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较字段。
  const node = targetNode(run);
  if (!node || node.type !== 'script') return;
  const patch: Record<string, unknown> = {};
  if (payload.script && payload.script !== node.data.body) patch.body = payload.script;
  if (payload.beats && payload.beats !== node.data.beats) patch.beats = payload.beats;
  if (!Object.keys(patch).length) return;
  // 系统回填不进撤销历史：它是这次运行的产物，不是用户的一次编辑。
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
}

/**
 * 角色拆解节点的运行结果回填。
 *
 * 结构化结果（JSON）原样存进「结构化结果」字段，供人工核对与跨章归并；
 * 档案正文是格式化后的提示词文本，喂给下游（三视图、镜头提示词）。
 *
 * 解析不出 JSON 就不回填：半截 JSON 变成档案正文比没有档案更糟。
 *
 * 模型明确说「原文里没有这个角色」时，只更新结构化结果，
 * 不动档案正文：正文里可能是用户自己写好的设定，
 * 一次没找到就把人家的内容抹掉是事故。
 */
export async function applyCharacterProfileOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'character_profile') return;
  const text = await runText(run);
  if (!text) return;
  const profile = parseCharacterProfile(text);
  if (!profile) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较字段。
  const node = targetNode(run);
  if (!node || node.type !== 'character_profile') return;
  const characterName = String(node.data.characterName ?? '').trim();
  const existing = String(node.data.profile ?? '').trim();
  const patch: Record<string, unknown> = {};
  if (text !== node.data.data) patch.data = text;
  if (!profile.found && existing) {
    // 没找到，但档案已经有一份：只记结构化结果，正文保留用户的。
    if (Object.keys(patch).length) {
      useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
    }
    return;
  }
  const formatted = formatCharacterProfile(profile, characterName);
  if (formatted !== node.data.profile) patch.profile = formatted;
  if (!Object.keys(patch).length) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
}

/**
 * 章节改编节点的运行结果回填。
 *
 * 模型按规范输出 JSON；解析不出 JSON 时按纯文本兜底（正文=全文），
 * 用户可以在 Inspector 里改。
 */
export async function applyChapterScriptOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'chapter_script') return;
  const text = await runText(run);
  if (!text) return;
  const body = parseChapterScript(text);
  if (!body) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较。
  const node = targetNode(run);
  if (!node || node.type !== 'chapter_script') return;
  if (body === node.data.body) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch: { body } }, { history: false });
}

/**
 * 环境拆解节点的运行结果回填。
 *
 * 结构化结果原样存进「结构化结果」字段供人工核对；
 * 档案正文是格式化后的提示词文本，喂给下游（环境变体、设定图、镜头提示词）。
 *
 * 和角色拆解同一个道理：模型说「原文里没有地点」时，
 * 只更新结构化结果，不覆盖用户已经写好的档案正文。
 */
export async function applyLocationProfileOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'location_profile') return;
  const text = await runText(run);
  if (!text) return;
  const profile = parseLocationProfile(text);
  if (!profile) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较字段。
  const node = targetNode(run);
  if (!node || node.type !== 'location_profile') return;
  const existing = String(node.data.profile ?? '').trim();
  const patch: Record<string, unknown> = {};
  if (text !== node.data.data) patch.data = text;
  if (!profile.locations.length && existing) {
    if (Object.keys(patch).length) {
      useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
    }
    return;
  }
  const formatted = formatLocationProfile(profile);
  if (formatted !== node.data.profile) patch.profile = formatted;
  if (!Object.keys(patch).length) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
}

/**
 * 环境变体节点的运行结果回填。
 *
 * 变体描述回填到「变体描述」字段，地点名以节点上写的为准：
 * 节点字段是归并主体库的依据，模型给的地点名只作参考。
 */
export async function applyLocationVariantOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'location_variant') return;
  const text = await runText(run);
  if (!text) return;
  const variant = parseLocationVariant(text);
  if (!variant) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较字段。
  const node = targetNode(run);
  if (!node || node.type !== 'location_variant') return;
  const locationName = String(node.data.locationName ?? '').trim();
  const description = formatLocationVariant(variant, locationName);
  if (!description || description === node.data.description) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch: { description } }, { history: false });
}

/**
 * AI 拆镜节点的运行结果回填。
 *
 * 结构化结果原样存进「结构化结果」字段供人工核对；
 * 分镜清单正文是格式化后的镜头列表，喂给下游的镜头提示词组装节点。
 *
 * 解析不出 JSON 就不回填：半截 JSON 变成镜头清单比没有更糟。
 */
export async function applyShotBreakdownOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'shot_breakdown') return;
  const text = await runText(run);
  if (!text) return;
  const breakdown = parseShotBreakdown(text);
  if (!breakdown) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较字段。
  const node = targetNode(run);
  if (!node || node.type !== 'shot_breakdown') return;
  const patch: Record<string, unknown> = {};
  if (text !== node.data.data) patch.data = text;
  const formatted = formatShotBreakdown(breakdown);
  if (formatted !== node.data.profile) patch.profile = formatted;
  if (!Object.keys(patch).length) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
}

/**
 * 镜头提示词组装节点的运行结果回填。
 *
 * 组装结果回填到「组装结果」，负向约束回填到「负向约束」：
 * 下游出片节点的负向端口正是从这份约束里来，
 * 写在同一个地方才不至于只改了正面提示词却忘了负面。
 */
export async function applyShotPromptOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const initial = targetNode(run);
  if (!initial || initial.type !== 'shot_prompt') return;
  const text = await runText(run);
  if (!text) return;
  const parsed = parseShotPrompt(text);
  if (!parsed) return;
  // await 期间用户可能编辑过节点、删掉节点或切了画布：重新取当前节点再比较字段。
  const node = targetNode(run);
  if (!node || node.type !== 'shot_prompt') return;
  const patch: Record<string, unknown> = {};
  if (parsed.prompt !== node.data.output) patch.output = parsed.prompt;
  if (parsed.negative !== String(node.data.negative ?? '')) patch.negative = parsed.negative;
  if (!Object.keys(patch).length) return;
  useBoardStore.getState().apply({ type: 'setNodeData', nodeId: node.id, patch }, { history: false });
}

/** 运行结束后的回填分派：按节点类型选回填规则。 */
export async function applyNodeOutput(run: RunRecord): Promise<void> {
  if (run.status !== 'succeeded') return;
  const node = targetNode(run);
  if (!node) return;
  if (node.type === 'text') await applyTextOutput(run);
  else if (node.type === 'script') await applyScriptOutput(run);
  else if (node.type === 'chapter_script') await applyChapterScriptOutput(run);
  else if (node.type === 'character_profile') await applyCharacterProfileOutput(run);
  else if (node.type === 'location_profile') await applyLocationProfileOutput(run);
  else if (node.type === 'location_variant') await applyLocationVariantOutput(run);
  else if (node.type === 'shot_breakdown') await applyShotBreakdownOutput(run);
  else if (node.type === 'shot_prompt') await applyShotPromptOutput(run);
}
