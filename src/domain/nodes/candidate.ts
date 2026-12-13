import { getNodeDefinition } from './definitions';

/**
 * 节点产物种类。
 *
 * 这是领域知识（哪种节点产出哪种素材），所以住在 domain 里：
 * 画布的节点卡片、通用 UI 的结果查看器、右侧 Inspector 都要用，
 * 放在 inspector 文件夹下会让另外两层反过来依赖 Inspector。
 */
export type CandidateKind = 'image' | 'video' | 'audio' | 'text';

/**
 * 输出端口的数据类型 → 产物种类。
 *
 * frame 等同于图片（它只是「当作首尾帧用的图」），剧本与节拍等同于文本。
 * 种类从节点定义的输出端口推导，不再手写「哪些节点出视频、哪些出文本」——
 * 那种清单每加一个节点就得同步一次，漏了就会用错查看器。
 */
const KIND_BY_DATA_TYPE: Record<string, CandidateKind> = {
  image: 'image',
  frame: 'image',
  video: 'video',
  audio: 'audio',
  text: 'text',
  script: 'text',
  beat: 'text',
};

/**
 * 节点类型 → 产物种类。
 *
 * 决定结果查看器按什么方式展示候选：视频能播、音频能听、文本只能读。
 * 没有输出端口（备注、分组）或未知节点按图片处理——它们本来也没有产物。
 */
export function candidateKind(nodeType: string): CandidateKind {
  const output = getNodeDefinition(nodeType)?.outputs[0];
  return (output && KIND_BY_DATA_TYPE[output.dataType]) ?? 'image';
}
