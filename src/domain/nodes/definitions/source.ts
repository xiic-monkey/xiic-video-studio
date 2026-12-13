import type { EdgeRole } from '../../types';
import type { GroupNodeData, NodeDefinition, NoteNodeData } from '../types';
import { missing } from './kit';


/**
 * 素材节点：图片 / 视频 / 音频各一个。
 *
 * 素材进画布只有一种姿势——先变成节点，再连给下游。对标 ComfyUI 的
 * Load Image 与 TapCanvas 的拖图导入：只输出、不输入，选好素材就能接线。
 *
 * 三个节点分开而不是一个「素材」节点带类型下拉：端口类型（image / video /
 * audio）要一开始就确定，连线时才能做类型校验，也不会出现「输出 any、
 * 靠字段猜类型」那种连错也不知道的情况。
 */
type SourceKind = 'image' | 'video' | 'audio';

const SOURCE_META: Record<SourceKind, {
  title: string;
  portLabel: string;
  role: EdgeRole;
  placeholder: string;
  emptyHint: string;
}> = {
  image: {
    title: '图片素材',
    portLabel: '图片',
    role: 'reference_image',
    placeholder: '这张图是什么（例如：角色定妆照）',
    emptyHint: '还没有图片：把图片拖到画布上，或在这里选一张',
  },
  video: {
    title: '视频素材',
    portLabel: '视频',
    role: 'reference_video',
    placeholder: '这段视频是什么（例如：动作参考）',
    emptyHint: '还没有视频：把视频文件拖到画布上，或在这里选一段',
  },
  audio: {
    title: '音频素材',
    portLabel: '音频',
    role: 'reference_audio',
    placeholder: '这段音频是什么（例如：背景音乐）',
    emptyHint: '还没有音频：把音频文件拖到画布上，或在这里选一段',
  },
};

export function sourceNodeType(kind: SourceKind): string {
  return `${kind}_source`;
}


/** 素材类型 → 节点类型。拖文件进来时按扩展名判断用哪一种。 */
export function sourceNodeKindFor(nodeType: string): SourceKind | undefined {
  if (nodeType === 'image_source') return 'image';
  if (nodeType === 'video_source') return 'video';
  if (nodeType === 'audio_source') return 'audio';
  return undefined;
}


function sourceNode(kind: SourceKind): NodeDefinition<Record<string, unknown>> {
  const meta = SOURCE_META[kind];
  return {
    type: sourceNodeType(kind), typeVersion: 1, title: meta.title,
    product: `一段已有的${meta.portLabel}：从资产库选或导入`,
    category: kind === 'audio' ? 'audio' : 'media',
    inputs: [],
    outputs: [{ key: kind, label: meta.portLabel, dataType: kind, role: meta.role }],
    fields: [
      { key: 'note', label: '说明', type: 'text', placeholder: meta.placeholder },
    ],
    createDefaults: () => ({ assetId: '', displayName: '', note: '', kind }),
    validate: (node) => String(node.data.assetId ?? '').trim()
      ? []
      : [missing('SOURCE_EMPTY', `请选择${meta.portLabel}`)],
    actions: [],
  };
}


/**
 * 文本素材：手写的常量文本，作为源连给下游。
 *
 * 素材体系里图片 / 视频 / 音频都能当源，只有文本不能——文本要么写进下游
 * 节点的输入框（换一次改一处），要么连出来复用（一份设定喂多个节点）。
 * 这里补的是后者。
 *
 * 和「备注」的区别：备注是给人看的，不进模型；文本素材只输出。
 * 和「文本 / LLM」的区别：那个跑模型，这个不跑。
 */
function textSourceNode(): NodeDefinition<Record<string, unknown>> {
  return {
    type: 'text_source', typeVersion: 1, title: '文本素材',
    product: '一段手写的固定文本，用来喂给下游',
    category: 'utility',
    inputs: [],
    outputs: [{ key: 'text', label: '文本', dataType: 'text', role: 'prompt' }],
    fields: [
      { key: 'text', label: '内容', type: 'textarea', placeholder: '要喂给下游的文本（例如：角色设定、世界观）' },
      { key: 'note', label: '说明', type: 'text', placeholder: '这段文本是什么' },
    ],
    createDefaults: () => ({ text: '', note: '' }),
    validate: (node) => String(node.data.text ?? '').trim()
      ? []
      : [missing('SOURCE_EMPTY', '请输入文本')],
    actions: [],
  };
}


function noteNode(): NodeDefinition<NoteNodeData> {
  return {
    type: 'note', typeVersion: 1, product: '不出任何东西，只给人看的便签', title: '备注', category: 'utility',
    inputs: [], outputs: [],
    fields: [
      { key: 'text', label: '内容', type: 'textarea' },
      { key: 'color', label: '颜色', type: 'select', options: [
        { label: '默认', value: 'default' }, { label: '薄荷', value: 'mint' }, { label: '暖橙', value: 'warm' },
      ] },
    ],
    createDefaults: () => ({ text: '', color: 'default' }),
    validate: () => [],
    actions: [],
  };
}


function groupNode(): NodeDefinition<GroupNodeData> {
  return {
    type: 'group', typeVersion: 1, product: '不出任何东西，只用来框住一组节点', title: '分组', category: 'utility',
    inputs: [], outputs: [],
    fields: [
      { key: 'label', label: '名称', type: 'text' },
      { key: 'collapsed', label: '折叠', type: 'toggle' },
    ],
    createDefaults: () => ({ label: '分组', collapsed: false }),
    validate: () => [],
    actions: [],
  };
}

export { sourceNode, textSourceNode, noteNode, groupNode };
