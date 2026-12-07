import type { BoardDoc, BoardNode } from '../types';
import { CHAPTER_SCRIPT_JSON } from './chapterScript';
import { CHARACTER_PROFILE_JSON } from './characterProfile';
import { LOCATION_PROFILE_JSON } from './locationProfile';
import { LOCATION_VARIANT_JSON } from './locationVariant';
import { SHOT_BREAKDOWN_JSON } from './shotBreakdown';
import { SHOT_PROMPT_JSON } from './shotPrompt';
import { layoutOf, resolveSheetSpec, type SheetLayout, type SheetSpec } from './sheet';

/**
 * 业务化节点的提示词模板。
 *
 * 这些节点不是新协议：它们只是「通用能力 + 固定版式约束」的组合，
 * 内部仍然调用 image.generate / image.edit / text.chat。
 */

/**
 * 设定图的版式描述。
 *
 * 三视图和造型变体共用这一段：换装稿必须和三视图同版式，
 * 否则模型会自己重新构图，同一个角色在不同稿子里长相都不一样。
 */
function layoutInstruction(layout: SheetLayout): string {
  if (layout === 'portrait') {
    return [
      '竖版 2×2 四视图：左上正面全身、右上左侧四分之三侧身、左下右侧四分之三侧身、右下背面全身，',
      '四格等高对齐、同一个人、同一套服装与发型。',
    ].join('');
  }
  return [
    '横版：左侧 1/3 放大幅面部特写，右侧依次排列正面全身、侧面四分之三（只露出一只眼睛）、背面全身，',
    '三个全身等高对齐、同一个人、同一套服装与发型。',
  ].join('');
}

/** 设定图背景描述。 */
function backgroundInstruction(background: SheetSpec['background']): string {
  return background === 'gray'
    ? '浅灰色无影背景'
    : '纯白色无缝背景';
}

/** 角色三视图的版式与一致性约束。 */
export function characterSheetInstruction(node: BoardNode, spec?: SheetSpec): string {
  const layout = spec?.layout ?? layoutOf(node.data.layout);
  const background = spec?.background ?? (node.data.background === 'gray' ? 'gray' : 'white');
  return [
    '（角色设定图规范）',
    '角色设定图，' + layoutInstruction(layout),
    `${backgroundInstruction(background)}，柔和均匀的棚拍布光，无投影干扰；`,
    '正面双眼对称，侧面只露一只眼睛，背面不画脸；全身像不裁头不裁脚；',
    '不要文字、标签、箭头、水印、边框、道具与场景。',
  ].join('');
}

/** 分镜九宫格的版式约束。 */
export function storyboardGridInstruction(node: BoardNode): string {
  const grid = String((node.data as { grid?: string }).grid ?? '3x3');
  const count = grid === '4x4' ? 16 : 9;
  return [
    `（分镜${grid}规范）`,
    `一张图内排 ${count} 个连续镜头分镜画格，等宽等高、留细白缝分隔；`,
    '同一场景、同一角色、同一光线，从建立镜头逐步推进到近景，构图与景别依次变化；',
    '每格独立完整，不要文字、镜头编号、标签与水印。',
  ].join('');
}

/** 表情九宫格：同一角色的九种表情。 */
export function expressionSheetInstruction(node: BoardNode): string {
  const preset = String((node.data as { variant?: string }).variant ?? 'happy');
  const emotions: Record<string, string> = {
    happy: '开心、惊讶、愤怒、悲伤、恐惧、厌恶、平静、坚定、疲惫',
    calm: '中性、微笑、轻蔑、困惑、担心、得意、无语、冷笑、释然',
    dramatic: '怒吼、狂喜、崩溃、绝望、仇恨、贪婪、虔诚、疯癫、麻木',
  };
  const list = emotions[preset] ?? emotions.happy;
  return [
    '（表情九宫格规范）',
    `一张图内排 9 格面部特写，依次为：${list}；`,
    '九格都是同一个人的正面特写，身份、发型、服装、背景、光线完全一致，只改表情；',
    '纯白背景，肩部以上构图，不要文字、标签与水印。',
  ].join('');
}

/**
 * 造型变体：只改一项，身份不变。
 *
 * 业内通行做法（Banana Designer 的网格穿搭流程、Midjourney 的 --cref 换装、
 * 各类角色设定表的 outfit sheet）都是同一条：**版式照抄母版设定图，只换服装**。
 * 所以这里复用与三视图同一段版式描述，并明确要求「与参考图版式一致」。
 */
export function variantSheetInstruction(node: BoardNode, spec?: SheetSpec): string {
  const kind = String((node.data as { variant?: string }).variant ?? 'outfit');
  const note = String((node.data as { note?: string }).note ?? '').trim();
  const labels: Record<string, string> = {
    outfit: '服装变体',
    age: '年龄变体',
    battle: '战损变体',
    makeup: '妆造变体',
  };
  const label = labels[kind] ?? '造型变体';
  const layout = spec?.layout ?? layoutOf(node.data.layout);
  const background = spec?.background ?? (node.data.background === 'gray' ? 'gray' : 'white');
  return [
    `（${label}规范）`,
    '这是角色设定图的换装版本：版式必须与参考设定图完全一致——同样的画幅、同样的分格数量、',
    '同样的每格内容与摆放位置、同样的背景与光线；',
    layoutInstruction(layout),
    '脸型、五官、发型特征保持可辨认地一致，只改变造型部分；',
    note ? `变体要求：${note}；` : '',
    `${backgroundInstruction(background)}，柔和均匀的棚拍布光，无投影干扰；`,
    '全身像不裁头不裁脚；不要文字、标签、箭头、水印、边框、道具与场景。',
  ].join('');
}

/** 360 转面序列。 */
export function turnaroundInstruction(node: BoardNode): string {
  const steps = Math.max(4, Math.min(24, Number((node.data as { steps?: number }).steps ?? 8)));
  return [
    '（360 度转面规范）',
    `一张图内排 ${steps} 个等高对齐的全身像，角色按均匀角度连续转身一周（正面 → 四分之三 → 侧面 → 背面 → 另一侧 → 正面）；`,
    '每个角度都是同一个人、同一套服装、同一光线；纯白背景；不要文字、角度标注与水印。',
  ].join('');
}

/** 场景多机位。 */
export function coverageInstruction(node: BoardNode): string {
  const grid = String((node.data as { grid?: string }).grid ?? '3x3');
  const count = grid === '4x4' ? 16 : 9;
  return [
    `（多机位${grid}规范）`,
    `一张图内排 ${count} 格同一场景的多机位画面：远景、全景、中景、近景、特写交替，机位高度与角度各不相同；`,
    '场景布局、道具位置、光线方向与时间保持一致，只换机位与景别；不要文字、镜头编号与水印。',
  ].join('');
}

/** 剧情推演四宫格。 */
export function continuityInstruction(node: BoardNode): string {
  const direction = String((node.data as { variant?: string }).variant ?? 'before-after');
  const labels: Record<string, string> = {
    'before-after': '前 3 秒 / 当前 / 后 3 秒',
    sequence: '前序 / 过程 / 后续 / 结果',
  };
  const label = labels[direction] ?? labels['before-after'];
  return [
    '（连续性推演规范）',
    `一张图内排 4 格连续画面，依次为：${label}；`,
    '同一场景、同一角色、同一服装与光线，构图连续、动作衔接自然；不要文字、时间戳与水印。',
  ].join('');
}

/** 重绘：保持原图，只改指定内容。 */
export function redrawInstruction(node: BoardNode): string {
  const note = String((node.data as { note?: string }).note ?? '').trim();
  return [
    '（重绘规范）',
    '保持参考图的构图、视角、光线与风格不变，只修改明确指出的部分，未提及的部分不要改动。',
    note ? `修改要求：${note}；` : '',
  ].join('');
}

/** 局部重绘：只动蒙版区域，其余保持原样。 */
export function inpaintInstruction(node: BoardNode): string {
  const note = String((node.data as { note?: string }).note ?? '').trim();
  return [
    '（局部重绘规范）',
    '只重绘蒙版标记的白色区域；蒙版之外的像素、构图、光线与风格都要原样保留。',
    '白色区域要自然融入周围画面，不要出现拼接痕迹。',
    note ? `补充要求：${note}；` : '',
  ].join('');
}

/**
 * 剧本节点的输出规范。
 *
 * 剧本节点一次要交出两样东西（正文与节拍），所以让模型直接输出 JSON：
 * 解析失败时按纯文本兜底（正文=全文，节拍为空）。
 */
export function scriptInstruction(node: BoardNode): string {
  const title = String((node.data as { title?: string }).title ?? '').trim();
  return [
    '（剧本生成规范）',
    '只输出一个 JSON 对象，不要输出 JSON 以外的任何内容，也不要用代码块包裹。',
    '格式：{"script": "剧本正文", "beats": ["节拍一", "节拍二"]}',
    'script 是可直接拍摄的剧本正文，包含场次标题、动作与台词，用换行分段；',
    'beats 是这场戏的节拍列表，每条一句话，顺序即叙事顺序；',
    title ? `本剧标题：${title}；` : '',
  ].join('');
}

/**
 * 角色拆解节点的输出规范。
 *
 * 角色名直接写进规范文本：instructionFor 拿得到整个节点，
 * 所以不需要动提示词编译那一层就能把「这次拆谁」告诉模型。
 *
 * 规范里有三道防幻觉的闸：
 * - found：原文没这人就明说没找到，不许编；
 * - evidence：必须逐字引用原文，给人核对；
 * - conflicts：让模型自己报告前后不一致，喂给跨章归并。
 */
export function characterProfileInstruction(node: BoardNode): string {
  const name = String((node.data as { characterName?: string }).characterName ?? '').trim();
  const source = String((node.data as { sourceLabel?: string }).sourceLabel ?? '').trim();
  return [
    '（角色拆解规范）',
    `本次只拆解一个角色：${name}`,
    source ? `原文来源：${source}` : '',
    '从下面的原文中提取这个角色的设定，遵守：',
    '1. 只写原文能佐证的内容。原文没有写的字段留空字符串或空数组，不要推测、不要补全、不要写「未提及」。',
    '2. 原文里没有出现这个角色时，found 填 false，其余字段全部留空。',
    '3. 其他角色只在 relations 和 appearances 里提及名字，不要展开他们的设定。',
    '4. appearance 要具体：年龄段、脸型、体型、发型、服装、显著特征。',
    '5. evidence 必须逐字引用原文中的句子（不要改写、不要加解释），供人工核对。',
    '6. 原文对同一角色的描述前后不一致时，写进 conflicts，并写清两处分别是什么。',
    '只输出一个 JSON 对象，不要用代码块包裹，不要输出 JSON 以外的任何内容。',
    `格式：${CHARACTER_PROFILE_JSON}`,
  ].join('\n');
}

/**
 * 章节改编节点的输出规范。
 *
 * 规范里最要紧的两条：
 * - 「每行一个动作或台词」：生产线的拆镜草案按非空行切镜头，
 *   这样改编完的正文不用再手工整理就能拆；
 * - 「只用原文里有的情节」：改编是压缩，不是续写。
 */
export function chapterScriptInstruction(node: BoardNode): string {
  const title = String((node.data as { title?: string }).title ?? '').trim();
  return [
    '（章节改编规范）',
    '你是短剧编剧。把一个章节改编成适合 1-3 分钟竖屏短剧的一集：保留主线冲突、人物动机、可视动作与结尾钩子；删去冗余叙述。',
    title ? `本集标题：${title}；` : '',
    '从下面的章节原文中改编，遵守：',
    '1. 只用原文里已有的情节、人名与设定，不要新增人物与支线。',
    '2. 输出可拍摄的剧本正文，格式要求：',
    '   - 每行一个动作或台词，一个非空行就是一个镜头单元；',
    '   - 场次单独一行标题，格式为「第 N 场 地点 · 时间」；',
    '   - 台词单独成行，用中文引号包住；',
    '   - 不要写小节标题、编号、镜头说明与任何解释文字。',
    '3. 必须用中文。',
    '只输出一个 JSON 对象，不要用代码块包裹，不要输出 JSON 以外的任何内容。',
    `格式：${CHAPTER_SCRIPT_JSON}`,
  ].join('\n');
}

/**
 * 环境拆解节点的输出规范。
 *
 * 防幻觉的闸和角色拆解一样：
 * - 只写原文能佐证的空间，不许把「暗示」写成「设定」；
 * - evidence 必须逐字引用原文；
 * - 地点名用原文里的叫法，跨章合并靠它。
 *
 * 地点状态用自由文本：时段、天气、新旧能任意组合，
 * 拆成固定枚举会让模型在组合里挑一个、把其余丢掉。
 */
export function locationProfileInstruction(node: BoardNode): string {
  const source = String((node.data as { sourceLabel?: string }).sourceLabel ?? '').trim();
  return [
    '（环境拆解规范）',
    '你是短剧美术指导。从下面的章节原文里抽出出现过的拍摄地点，遵守：',
    '1. 只写原文能佐证的空间。原文没写的字段留空字符串或空数组，不要推测、不要补全、不要写「未提及」。',
    '2. 原文里没有出现拍摄地点时，locations 填空数组。',
    '3. name 用原文里的叫法（同一个地方在不同章节可能叫法不同，保持原文写法，人工再合并）。',
    '4. description 写这个空间本身：格局、陈设、材质、光线基调；不要写剧情，不要写角色。',
    '5. states 写原文里出现过的环境状态，自由文本，可以写多条，例如「夜晚，雨」「白天，晴」「破败」。',
    '6. evidence 必须逐字引用原文中的句子（不要改写、不要加解释），供人工核对。',
    source ? `原文来源：${source}` : '',
    '只输出一个 JSON 对象，不要用代码块包裹，不要输出 JSON 以外的任何内容。',
    `格式：${LOCATION_PROFILE_JSON}`,
  ].join('\n');
}

/**
 * 环境变体节点的输出规范。
 *
 * 最要紧的一条：地点身份不变，只改状态。
 * 模型很容易顺手把空间也改了（把暗房改成仓库），所以这里写死。
 */
export function locationVariantInstruction(node: BoardNode): string {
  const name = String((node.data as { locationName?: string }).locationName ?? '').trim();
  const variant = String((node.data as { variant?: string }).variant ?? '').trim();
  return [
    '（环境变体规范）',
    '你是短剧美术指导。给出下面这个地点在指定状态下的环境设定描述，遵守：',
    name ? `地点：${name}` : '',
    variant ? `本次状态：${variant}` : '',
    '1. 保持地点的空间结构、陈设与材质不变，只改变状态与光线：时间、天气、整洁或破败、季节。',
    '2. 不要新增原文里没有的空间，不要写人物与剧情。',
    '3. 用中文，150 字以内，写成可以直接交给美术或图像模型的一段设定。',
    '4. locationName 填这个地点的名字，description 填设定描述。',
    '只输出一个 JSON 对象，不要用代码块包裹，不要输出 JSON 以外的任何内容。',
    `格式：${LOCATION_VARIANT_JSON}`,
  ].join('\n');
}

/**
 * AI 拆镜节点的输出规范。
 *
 * 拆镜和前面几个节点最大的不同：产物是一个列表，
 * 而且列表里的每一项要能直接喂给下游的镜头提示词组装节点。
 *
 * 约束里有两条是行业惯例：
 * - 一场戏 3–12 个镜头，多了观众记不住，少了撑不起一场戏；
 * - 总时长不超过 90 秒：竖屏短剧的「一集」就是这个量级。
 *
 * 防幻觉的闸和角色拆解一样：只用原文里已有的情节，不许编。
 */
export function shotBreakdownInstruction(node: BoardNode): string {
  const source = String((node.data as { sourceLabel?: string }).sourceLabel ?? '').trim();
  return [
    '（分镜拆解规范）',
    '你是短剧分镜导演。把上面的剧本正文拆成这一集的镜头，遵守：',
    source ? `原文来源：${source}` : '',
    '1. 只用正文里已有的情节、人物与台词，不要新增剧情，不要改台词原文。',
    '2. 镜头数量控制在 3 到 12 个之间，总时长不超过 90 秒。',
    '3. 每个镜头必须写清：',
    '   - framing（景别）：远景、全景、中景、中近景、近景、特写；',
    '   - cameraMotion（运镜）：静止、跟拍、推、拉、摇、移、手持，写清楚怎么动；',
    '   - durationSeconds（时长）：1 到 8 的整数秒；',
    '   - action（动作）：只写画面里看得见的主体动作与环境变化，不写心理活动；',
    '   - dialogue（台词）：正文里这一镜对应的台词原文，没有就留空字符串；',
    '   - characters（出场角色）：角色名数组，用正文里的叫法；',
    '   - audioCue（音效）：这一镜的环境声与关键音效；',
    '   - emotionalBeat（情绪）：这一镜承载的情绪；',
    '   - hook（钩子）：这一镜埋的悬念或转折，没有就留空字符串。',
    '4. 竖屏友好：构图要能在 9:16 里站得住，主体不要横排。',
    '5. 必须用中文（framing 等字段的值也用中文）。',
    '只输出一个 JSON 对象，不要用代码块包裹，不要输出 JSON 以外的任何内容。',
    `格式：${SHOT_BREAKDOWN_JSON}`,
  ].join('\n');
}

/**
 * 镜头提示词组装节点的输出规范。
 *
 * 它把三样东西合成一段能直接喂给图像 / 视频模型的提示词：
 * 镜头结构（景别、运镜、时长、动作、台词、角色、音效、情绪）、
 * 角色档案（外貌、服装、性格）、环境档案（空间、光线）。
 *
 * 规范里最要紧的两条：
 * - 只用给定的信息，不许自己加人物、场景或剧情；
 * - 台词写进「speaking / says」这类表演描述，不要写进画面文字 ——
 *   图像模型分不清「她说的是台词」和「画面上写着这句话」。
 */
export function shotPromptInstruction(node: BoardNode): string {
  const index = Number((node.data as { shotIndex?: number }).shotIndex ?? 0);
  const all = index <= 0;
  return [
    '（镜头提示词组装规范）',
    '你是短剧的分镜提示词写手。把给定的镜头结构、角色档案与环境档案合成出片提示词，遵守：',
    all
      ? '本次组装全部镜头：prompt 里每镜一段，段与段之间空一行。'
      : `本次只组装第 ${index} 个镜头：prompt 里只有这一段。`,
    '1. 只用给定的信息，不新增人物、场景、道具与剧情，不改台词原文。',
    '2. 每段包含：景别、运镜、时长、可见动作、角色外貌与服装、环境与光线、情绪。',
    '3. 台词写进表演描述（例如「她低声说：…」），不要写成画面上的文字；不要出现字幕、招牌、水印。',
    '4. 有角色档案时，把该角色的固定外貌与服装写进去，保证同一个角色在各个镜头里长得一样。',
    '5. 有环境档案时，把空间陈设与光线基调写进去。',
    '6. negative 写这一组共同的负向约束（不要字幕、招牌、水印、多余人物等）；只有一段时也照写。',
    '7. 用中文写。',
    '只输出一个 JSON 对象，不要用代码块包裹，不要输出 JSON 以外的任何内容。',
    `格式：${SHOT_PROMPT_JSON}`,
  ].join('\n');
}

/**
 * 业务节点 → 追加到提示词里的规范文本。
 *
 * 给了 doc 就能解析出版式：换装节点要跟着上游三视图的画幅走，
 * 画布上下文缺了时退回到节点自己的设置。
 */
export function instructionFor(node: BoardNode, doc?: BoardDoc): string | undefined {
  const spec = doc ? resolveSheetSpec(doc, node) : undefined;
  switch (node.type) {
    case 'script': return scriptInstruction(node);
    case 'chapter_script': return chapterScriptInstruction(node);
    case 'character_profile': return characterProfileInstruction(node);
    case 'location_profile': return locationProfileInstruction(node);
    case 'location_variant': return locationVariantInstruction(node);
    case 'shot_breakdown': return shotBreakdownInstruction(node);
    case 'shot_prompt': return shotPromptInstruction(node);
    case 'character': return characterSheetInstruction(node, spec);
    case 'storyboard': return storyboardGridInstruction(node);
    case 'expression': return expressionSheetInstruction(node);
    case 'variant': return variantSheetInstruction(node, spec);
    case 'turnaround': return turnaroundInstruction(node);
    case 'coverage': return coverageInstruction(node);
    case 'continuity': return continuityInstruction(node);
    case 'redraw': return redrawInstruction(node);
    case 'inpaint': return inpaintInstruction(node);
    default: return undefined;
  }
}
