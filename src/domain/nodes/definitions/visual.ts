import type { BusinessNodeData, CharacterNodeData, FieldDef, Issue, NodeDefinition, SceneCastNodeData } from '../types';
import { missing } from './kit';


function characterNode(): NodeDefinition<CharacterNodeData> {
  return {
    type: 'character', typeVersion: 1, product: '一张角色设定图：同一个人的多个视角排在一张图上', title: '角色三视图', category: 'character',
    inputs: [
      { key: 'prompt', label: '角色描述', dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
      // 负向约束是文本输入：上游节点算好的负向可以直接连过来。
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    outputs: [{ key: 'image', label: '设定图', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: '角色描述', type: 'textarea', placeholder: '年龄、体型、脸型、发型、服装、特征…' },
      { key: 'layout', label: '版式', type: 'select', options: [
        { label: '横版：面部特写 + 正/侧/背', value: 'landscape' },
        { label: '竖版：正/左/右/背 2×2', value: 'portrait' },
      ] },
      { key: 'background', label: '背景', type: 'select', options: [
        { label: '纯白', value: 'white' }, { label: '浅灰', value: 'gray' },
      ] },
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ prompt: '', negative: '', layout: 'landscape', background: 'white' }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', '请填写角色描述'));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成三视图', capability: 'image.generate' }],
  };
}


/** 业务化节点：结构一致，差异在版式参数与提示词模板。 */
function businessNode(config: {
  type: string;
  title: string;
  product: string;
  category: NodeDefinition<any>['category'];
  promptLabel: string;
  promptPlaceholder: string;
  fields: FieldDef[];
  defaults: Record<string, unknown>;
  actionLabel: string;
  /** 输出端口标签：默认「图片」，设定图类节点用「设定图」。 */
  outputLabel?: string;
}): NodeDefinition<BusinessNodeData> {
  return {
    type: config.type,
    typeVersion: 1,
    title: config.title,
    product: config.product,
    category: config.category,
    inputs: [
      { key: 'prompt', label: config.promptLabel, dataType: 'text', role: 'prompt' },
      { key: 'references', label: '参考图', dataType: 'image', role: 'reference_image', multi: true },
      // 负向约束是文本输入：上游节点算好的负向可以直接连过来。
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    outputs: [{ key: 'image', label: config.outputLabel ?? '图片', dataType: 'image' }],
    fields: [
      { key: 'prompt', label: config.promptLabel, type: 'textarea', placeholder: config.promptPlaceholder },
      ...config.fields,
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ prompt: '', negative: '', ...config.defaults }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', `请填写${config.promptLabel}`));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: config.actionLabel, capability: 'image.generate' }],
  };
}


function expressionNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'expression', title: '表情九宫格', category: 'character', product: '一张图里的 9 个表情特写格子',
    promptLabel: '角色描述', promptPlaceholder: '同一角色的外貌、服装、光线基调…',
    actionLabel: '生成表情九宫格',
    fields: [
      { key: 'variant', label: '表情组', type: 'select', options: [
        { label: '基础九种', value: 'happy' },
        { label: '戏剧九种', value: 'dramatic' },
        { label: '克制九种', value: 'calm' },
      ] },
      // 宫格图用方形最合适：每格接近方形，裁开也还能看。
      { key: 'size', label: '画幅', type: 'select', options: [
        { label: '1024×1024（方）', value: '1024x1024' },
        { label: '1536×1024（横）', value: '1536x1024' },
        { label: '1024×1536（竖）', value: '1024x1536' },
      ] },
    ],
    defaults: { variant: 'happy', size: '1024x1024' },
  });
}


function variantNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'variant', title: '造型变体', category: 'character', product: '一张换装 / 换年龄 / 换妆造后的角色设定图，版式与母版三视图一致',
    promptLabel: '角色描述', promptPlaceholder: '同一个角色的固定外貌与身份描述…',
    actionLabel: '生成造型变体',
    fields: [
      { key: 'variant', label: '变体类型', type: 'select', options: [
        { label: '服装', value: 'outfit' }, { label: '年龄', value: 'age' },
        { label: '战损', value: 'battle' }, { label: '妆造', value: 'makeup' },
      ] },
      { key: 'note', label: '变体要求', type: 'text', placeholder: '例如：第 3 集·湿发、左脸擦伤' },
      // 换装稿默认和母版三视图同版式：业内换装流程就是这么做的，
      // 版式一换，模型就会重新构图，同一个角色在不同稿子里长得都不一样。
      { key: 'layout', label: '版式', type: 'select', options: [
        { label: '跟随三视图', value: 'follow' },
        { label: '横版：面部特写 + 正/侧/背', value: 'landscape' },
        { label: '竖版：正/左/右/背 2×2', value: 'portrait' },
      ] },
    ],
    defaults: { variant: 'outfit', note: '', layout: 'follow' },
  });
}


function turnaroundNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'turnaround', title: '360 转面', category: 'character', product: '一张图里 N 个角度的同一人物全身像',
    promptLabel: '角色描述', promptPlaceholder: '同一个角色的固定外貌与服装…',
    actionLabel: '生成转面序列',
    fields: [
      { key: 'steps', label: '方向数', type: 'number', min: 4, max: 24, step: 4 },
      // 一排全身像必须横向排开：竖版画幅里 8 个等高全身像会被压成细长条。
      { key: 'size', label: '画幅', type: 'select', options: [
        { label: '1536×1024（横）', value: '1536x1024' },
        { label: '1024×1024（方）', value: '1024x1024' },
        { label: '1024×1536（竖）', value: '1024x1536' },
      ] },
    ],
    defaults: { steps: 8, size: '1536x1024' },
  });
}


function coverageNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'coverage', title: '场景多机位', category: 'scene', product: '一张图里同一个场景的 9 或 16 个机位，用来挑机位',
    promptLabel: '场景描述', promptPlaceholder: '地点、时间、天气、主要陈设…',
    actionLabel: '生成多机位图',
    fields: [
      { key: 'grid', label: '机位数量', type: 'select', options: [
        { label: '9 个机位（3×3）', value: '3x3' }, { label: '16 个机位（4×4）', value: '4x4' },
      ] },
      // 宫格图用正方形最合适：每格接近方形，裁开也还能看。
      { key: 'size', label: '画幅', type: 'select', options: [
        { label: '1024×1024（方）', value: '1024x1024' },
        { label: '1536×1024（横）', value: '1536x1024' },
        { label: '1024×1536（竖）', value: '1024x1536' },
      ] },
    ],
    defaults: { grid: '3x3', size: '1024x1024' },
  });
}


/**
 * 场景设定图。
 *
 * 角色侧有「角色三视图」当母版，场景侧原本只有多机位宫格——
 * 那是一张用来挑机位的拼图，不是能当参考图用的场景设定稿。
 * 镜头真正需要的是一张「这个空间长什么样」的定稿图：连到镜头节点的参考图端口，
 * 才有跨镜头的空间一致性。
 *
 * 版式对应业内场景设计稿的三种常见形态：单张建立图、四视角设定图、俯视布局图。
 *
 * 「地点」是这个节点的关键字段：环境档案里通常有好几个地点，
 * 整段喂给出图模型会把它们揉成一张怪图。填了地点，
 * 运行时就只从档案里挑出这一个地点的段落（并且丢掉「原文佐证」引文）。
 */
function sceneNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'scene', title: '场景设定图', category: 'scene', product: '一张场景设定稿：这个空间长什么样，画面里没有人物',
    promptLabel: '场景描述', promptPlaceholder: '空间格局、门窗位置、陈设、材质、光线基调…',
    actionLabel: '生成场景设定图',
    outputLabel: '设定图',
    fields: [
      { key: 'locationName', label: '地点', type: 'text', placeholder: '这个设定图是哪个地点，如：暗房' },
      { key: 'layout', label: '版式', type: 'select', options: [
        { label: '单张建立图（一镜到底）', value: 'establish' },
        { label: '四视角设定图（主/侧/俯/细节）', value: 'angles' },
        { label: '俯视布局图（空间关系）', value: 'plan' },
      ] },
      { key: 'state', label: '状态', type: 'text', placeholder: '时间·天气，例如：夜晚·雨' },
      { key: 'size', label: '画幅', type: 'select', options: [
        { label: '1536×1024（横）', value: '1536x1024' },
        { label: '1024×1536（竖）', value: '1024x1536' },
        { label: '1024×1024（方）', value: '1024x1024' },
      ] },
    ],
    defaults: { locationName: '', layout: 'establish', state: '', size: '1536x1024' },
  });
}


/**
 * 场景角色合成。
 *
 * 它把「角色设定 + 环境设定 + 角色参考图 + 场景参考图」合成一张
 * 「角色在场景里」的成品画面：
 * - 角色档案 + 三视图 → 锁住这个人的长相、发型、服装与体型；
 * - 环境档案 + 场景设定图 → 锁住这个空间的格局、陈设、材质与光线。
 *
 * 产物是一张能直接用的成片画面：接给视频节点的首帧端口就能开拍，
 * 接给别的出图节点当参考图就是跨镜头的角色一致性锚点。
 *
 * 输入分四路（两份档案、两组参考图），所以这个节点不用 businessNode 工厂：
 * 工厂只给「提示词 + 参考图」两路，撑不住「谁是谁」的分流。
 *
 * 两个图端口在传输层会塌缩成同一种 reference_image 角色、共享一张额度，
 * 所以额度与提示都按「参考图整体」算，不假装能分别控制。
 */
function sceneCastNode(): NodeDefinition<SceneCastNodeData> {
  return {
    type: 'scene_cast', typeVersion: 1, title: '场景角色合成',
    product: '一张成品画面：角色站在这个场景里，可直接接给视频节点当首帧', category: 'scene',
    inputs: [
      { key: 'prompt', label: '画面要求', dataType: 'text', role: 'prompt' },
      { key: 'characterProfile', label: '角色档案', dataType: 'text', role: 'prompt', multi: true },
      { key: 'locationProfile', label: '环境档案', dataType: 'text', role: 'prompt', multi: true },
      { key: 'characterRefs', label: '角色参考图', dataType: 'image', role: 'reference_image', multi: true },
      { key: 'sceneRefs', label: '场景参考图', dataType: 'image', role: 'reference_image', multi: true },
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    outputs: [{ key: 'image', label: '成品画面', dataType: 'image' }],
    fields: [
      { key: 'locationName', label: '地点', type: 'text', placeholder: '环境档案里是哪个地点，如：暗房' },
      { key: 'prompt', label: '画面要求', type: 'textarea', placeholder: '角色在做什么、什么情绪、什么景别…' },
      { key: 'size', label: '画幅', type: 'select', options: [
        { label: '1536×1024（横）', value: '1536x1024' },
        { label: '1024×1536（竖）', value: '1024x1536' },
        { label: '1024×1024（方）', value: '1024x1024' },
      ] },
      { key: 'negative', label: '负向约束', type: 'textarea' },
    ],
    createDefaults: () => ({ locationName: '', prompt: '', negative: '', size: '1536x1024' }),
    validate: (node, ctx) => {
      const issues: Issue[] = [];
      // 连了档案就等于给了提示词素材，不必再手写画面要求。
      if (!String(node.data.prompt ?? '').trim() && !ctx.hasUpstreamPrompt) {
        issues.push(missing('PROMPT_EMPTY', '请填写画面要求'));
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '合成画面', capability: 'image.generate' }],
  };
}


/**
 * 时序关键帧。
 *
 * 一个镜头里的关键帧（动作开始前 / 当前 / 动作之后），用来给视频节点当
 * 首帧与尾帧参考、或者当镜头衔接的依据。
 *
 * 产物是 4 张独立的关键帧图，不是一张宫格：
 * 模型一次画一张 2×2 的图（这样四帧里的角色、光线、场景才是同一个人同一套衣服），
 * 跑完自动裁成 4 张，每张可以单独接到视频节点上。
 */
function continuityNode(): NodeDefinition<BusinessNodeData> {
  return businessNode({
    type: 'continuity', title: '时序关键帧', category: 'shot',
    product: '4 张独立的关键帧图（同一镜头的 4 个时间点），每张可单独接给视频节点',
    promptLabel: '这一镜发生什么', promptPlaceholder: '动作、情绪、角色状态与走向…',
    actionLabel: '生成关键帧',
    fields: [
      { key: 'variant', label: '关键帧节点', type: 'select', options: [
        { label: '前 3 秒 / 当前 / 后 3 秒 / 收势', value: 'before-after' },
        { label: '前序 / 过程 / 后续 / 结果', value: 'sequence' },
      ] },
      // 关键帧要横向 2×2：裁出来每格 768×512，够当首帧与参考图用。
      { key: 'size', label: '画幅', type: 'select', options: [
        { label: '1536×1024（横）', value: '1536x1024' },
        { label: '1024×1536（竖）', value: '1024x1536' },
      ] },
    ],
    defaults: { variant: 'before-after', size: '1536x1024' },
  });
}

export {
  characterNode, expressionNode, variantNode, turnaroundNode, coverageNode, sceneNode, sceneCastNode, continuityNode,
};
