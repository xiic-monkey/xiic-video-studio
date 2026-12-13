import { newId } from '../../ids';
import type { BoardNode, EdgeRole, ProviderProfile } from '../../types';
import type { NodeContext, NodeDefinition, PortDef, VideoNodeData } from '../types';
import { DEFAULT_ROLE } from './kit';
import { audioNode, dubNode, imageNode, inpaintNode, textNode, upscaleNode, videoNode } from './media';
import { sourceNode, sourceNodeKindFor, sourceNodeType, textSourceNode, noteNode, groupNode } from './source';
import {
  chapterScriptNode, characterProfileNode, locationProfileNode, locationVariantNode, scriptNode, shotBreakdownNode, shotPromptNode,
} from './story';
import {
  characterNode, continuityNode, coverageNode, expressionNode, sceneCastNode, sceneNode, turnaroundNode, variantNode,
} from './visual';


const registry = new Map<string, NodeDefinition<any>>([
  ['text', textNode()],
  ['image', imageNode()],
  ['video', videoNode()],
  ['upscale', upscaleNode()],
  ['dub', dubNode()],
  ['audio', audioNode()],
  ['script', scriptNode()],
  ['chapter_script', chapterScriptNode()],
  ['location_profile', locationProfileNode()],
  ['location_variant', locationVariantNode()],
  ['shot_breakdown', shotBreakdownNode()],
  ['shot_prompt', shotPromptNode()],
  ['image_source', sourceNode('image')],
  ['video_source', sourceNode('video')],
  ['audio_source', sourceNode('audio')],
  ['text_source', textSourceNode()],
  ['character', characterNode()],
  ['character_profile', characterProfileNode()],
  ['expression', expressionNode()],
  ['variant', variantNode()],
  ['turnaround', turnaroundNode()],
  ['coverage', coverageNode()],
  ['scene', sceneNode()],
  ['scene_cast', sceneCastNode()],
  ['continuity', continuityNode()],
  ['inpaint', inpaintNode()],
  ['note', noteNode()],
  ['group', groupNode()],
]);

export function getNodeDefinition(type: string): NodeDefinition<any> | undefined {
  return registry.get(type);
}


export function listNodeDefinitions(): NodeDefinition<any>[] {
  return [...registry.values()];
}


export function createNode(
  type: string,
  position: { x: number; y: number },
  overrides: Record<string, unknown> = {},
): BoardNode {
  const def = getNodeDefinition(type);
  if (!def) throw new Error(`Unknown node type: ${type}`);
  return {
    id: newId('node'),
    type,
    typeVersion: def.typeVersion,
    position,
    z: 0,
    data: { ...(def.createDefaults() as Record<string, unknown>), ...overrides },
  };
}


/** 视频节点的三种模式。 */
export type VideoMode = 't2v' | 'firstLast' | 'reference';

/**
 * 每种模式接受的输入端口。
 *
 * 这是「模式 ↔ 端口」的唯一出处：端口可见性（visibleInputPorts）、
 * 模式冲突校验（validateVideoMode）、切模式时该断掉哪些边（setVideoMode 命令）、
 * 拖线时该切到哪个模式（planModeSwitch）都从这里读。几处各写一份早晚会走偏——
 * 走偏的后果是「端口亮着能连上，节点却永远跑不了」。
 *
 * 负向约束三种模式都收：它不是素材，和模式冲突无关。
 * 正因为它不属于任何一种素材模式，它也不能出现在下面的逆映射表里
 * （否则拖一条负向线进来会被当成「要切模式」）。
 */
export const VIDEO_PORTS_BY_MODE: Record<VideoMode, readonly string[]> = {
  t2v: ['prompt', 'negative'],
  firstLast: ['prompt', 'negative', 'start', 'end'],
  reference: ['prompt', 'negative', 'references', 'referenceVideo', 'referenceAudio'],
};

/**
 * 素材端口 → 唯一接受它的模式。
 *
 * 由正查表推导，不手写：两张表互为逆映射，各写一份早晚会漂移，
 * 漂移的后果是「端口亮着能连上，切模式却切错、校验还报缺素材」。
 *
 * 提示词三个模式都收，不在这里：它不属于「素材」，也就不存在模式冲突。
 * 负向约束同理：三个模式都收，也不属于「素材」。
 */
export const VIDEO_PORT_MODE: Record<string, VideoMode> = Object.fromEntries(
  (Object.entries(VIDEO_PORTS_BY_MODE) as Array<[VideoMode, readonly string[]]>)
    .flatMap(([mode, keys]) => keys
      .filter((key) => key !== 'prompt' && key !== 'negative')
      .map((key) => [key, mode] as const)),
);

/** 模式的中文名。提示语与卡片摘要共用。 */
export const VIDEO_MODE_LABEL: Record<VideoMode, string> = {
  t2v: '文生视频',
  firstLast: '首尾帧',
  reference: '全能参考',
};

/** 数据里的模式名 → 中文名；不是已知模式时原样返回（参数可能来自旧画布或后端）。 */
export function videoModeLabel(raw: unknown): string {
  const mode = String(raw ?? '');
  return VIDEO_MODE_LABEL[mode as VideoMode] ?? mode;
}


/** 节点当前的视频模式；数据里存的不是已知值时按文生视频算。 */
export function videoModeOf(node: BoardNode): VideoMode {
  const mode = String((node.data as unknown as VideoNodeData).mode ?? 't2v');
  return (mode === 'firstLast' || mode === 'reference') ? mode : 't2v';
}


/**
 * 视频节点当前模式真正接受的输入端口。
 *
 * 三种模式互斥，各管各的素材端口：
 * - t2v：只有提示词；
 * - firstLast：首帧 / 尾帧；
 * - reference：参考图 / 参考视频 / 参考音频。
 *
 * 不可用的端口不是不画，而是画出来标成「变暗」：用户拖线过去时会得到
 * 「当前节点模式不接受这个端口」的明确提示，而不是一句「拖拽失败」。
 * 所以这里的过滤必须和 validateVideoMode 的判断口径一致——否则会出现
 * 「端口亮着能连上，校验却报模式冲突，节点永远跑不了」的死路。
 */
export function visibleInputPorts(def: NodeDefinition<any>, node: BoardNode): PortDef[] {
  if (def.type !== 'video') return def.inputs;
  const keep = VIDEO_PORTS_BY_MODE[videoModeOf(node)];
  return def.inputs.filter((port) => keep.includes(port.key));
}


/**
 * 连线的角色。
 *
 * 目标端口的 role 优先：连线角色表达的是「这条素材在这个端口上扮演什么」，
 * 同一个源接到不同端口，角色就该不同（图片接首帧是 first_frame，
 * 接参考图是 reference_image）。
 *
 * 副作用：因为总是取目标端口的 role，新建边的 role 必然等于目标端口的
 * role，validate 里的 GRAPH_ROLE_MISMATCH 对新连线永远不会触发——它只对
 * 历史数据或外部构造的边有意义。想让角色真正区分开，得改这里的优先级，
 * 同时放宽 validate 的角色检查。
 */
export function edgeRoleFor(source: PortDef, target: PortDef): EdgeRole {
  return target.role ?? source.role ?? DEFAULT_ROLE[source.dataType] ?? 'reference_image';
}


export function providerSupports(profile: ProviderProfile, capability: string): boolean {
  return profile.enabled && profile.models.some((model) =>
    model.capabilities.some((item) => item.capability === capability));
}


export function capabilityFor(profile: ProviderProfile, modelId: string, capability: string) {
  return profile.models.find((model) => model.id === modelId)
    ?.capabilities.find((item) => item.capability === capability);
}

export { sourceNodeType, sourceNodeKindFor };
export type { NodeContext };
