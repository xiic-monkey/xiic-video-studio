import { sha256Json } from '../hash';
import type { BoardNode, PromptSegment, PromptSnapshot, StyleGuide } from '../types';
import { compilePrompt, type PromptCompileContext } from './compile';
import { findSlotPreset, STYLE_SLOTS, type SlotPreset, type StyleSlot } from './stylePresets';

/**
 * 提示词拼装层。
 *
 * 一次提示词由四段拼起来，顺序固定：
 *
 *   1. 用户写的正文（要解析 {{变量}}）
 *   2. 项目风格（StyleGuide，用户选过风格包才有）
 *   3. 节点槽位预设（题材 / 场景 / 画面风格 / 光线 / 镜头 / 质感）
 *   4. 节点规范（templates.ts 里按节点类型追加的那段固定文本）
 *
 * 顺序有讲究：正文在最前，扩散模型对靠前的词权重更高；
 * 风格紧跟正文，版式规范压在最后 —— 规范是硬约束，不该被风格稀释。
 */

/** 一段有标签的文本。预览里能看出这段是哪来的。 */
export interface StyleBlock {
  key: string;
  label: string;
  text: string;
}

/** 拼装的一段。resolve 为真的那段才会解析 {{变量}}。 */
export interface PromptPart {
  key: string;
  label: string;
  text: string;
  resolve?: boolean;
}

/** 节点上选的槽位。 */
export type NodeStyleSlots = Partial<Record<StyleSlot, string>>;

/**
 * 读节点上的槽位选择。
 *
 * 只认目录里存在的槽位与字符串 id：节点数据来自磁盘（可能是旧版本写的），
 * 认不出来的键直接丢掉，不去猜。
 */
export function styleSlotsOf(node: BoardNode | undefined): NodeStyleSlots {
  const raw = node?.data?.styleSlots;
  if (!raw || typeof raw !== 'object') return {};
  const record = raw as Record<string, unknown>;
  const slots: NodeStyleSlots = {};
  for (const slot of STYLE_SLOTS) {
    const value = record[slot.key];
    if (typeof value === 'string' && value) slots[slot.key] = value;
  }
  return slots;
}

/**
 * 项目风格块。
 *
 * 只有用户主动选过风格包（styleGuide.presetId 有值）才注入：
 * 旧项目导入进来的风格没有这个标记，注入会让提示词凭空多一段、
 * 旧结果被判过期、重新生成要花钱。
 *
 * 注入哪些行由 effectiveStyleGuide 决定（见下）：
 * 节点选了题材时，项目风格里只有镜头语言与负向留着，其余已经清空。
 */
export function projectStyleBlock(styleGuide?: StyleGuide): StyleBlock | undefined {
  if (!styleGuide?.presetId) return undefined;
  const rows: string[] = [];
  if (styleGuide.genre) rows.push(`题材：${styleGuide.genre}`);
  if (styleGuide.visualStyle) rows.push(`画面风格：${styleGuide.visualStyle}`);
  if (styleGuide.colorLanguage) rows.push(`色彩：${styleGuide.colorLanguage}`);
  if (styleGuide.cameraLanguage) rows.push(`镜头：${styleGuide.cameraLanguage}`);
  if (styleGuide.era) rows.push(`时代：${styleGuide.era}`);
  if (styleGuide.constraints) rows.push(`必须：${styleGuide.constraints}`);
  if (!rows.length) return undefined;
  return {
    key: 'style',
    label: '项目风格',
    text: ['（项目风格）', ...rows].join('\n'),
  };
}

/**
 * 槽位里存的预设。认不出来（或存错了槽）的直接当没设。
 *
 * 节点数据来自磁盘，可能是旧版本写的，也可能是手改过的脏数据：
 * 认出来却位置错了，比不认更糟。
 */
export function slotPresetOf(slots: NodeStyleSlots, slot: StyleSlot): SlotPreset | undefined {
  const id = slots[slot];
  if (!id) return undefined;
  const preset = findSlotPreset(id);
  return preset?.slot === slot ? preset : undefined;
}

/**
 * 节点上有效的题材预设 id。
 *
 * 槽位里存的 id 必须真的对应一个题材预设：
 * 旧数据或手改过的脏数据不能当题材用，否则会白白吞掉项目风格。
 */
export function themePresetId(slots: NodeStyleSlots): string | undefined {
  return slotPresetOf(slots, 'theme')?.id;
}

/** 节点上有效的题材预设 id（从节点读）。 */
export function nodeThemeId(node: BoardNode | undefined): string | undefined {
  return themePresetId(styleSlotsOf(node));
}

/**
 * 这个节点真正生效的项目风格。
 *
 * 节点在自己这一层显式选过的，项目的同一项就让位：
 * 选了题材，项目的题材、画面风格、色彩、时代、约束让位（题材是上位概念，
 * 那几项是跟着项目题材走的，留着就是同时下两套打架的要求）；
 * 选了画面风格，项目的画面风格让位；
 * 选了镜头语言，项目的镜头让位。
 * 镜头语言与负向跨题材通用，负向永远留着。
 *
 * 只对「选过风格包的项目」生效：没有 presetId 的老项目，风格是用户自己手写的、
 * 也不会自动注入每个节点，本来就没在跟节点打架，不该被清空 ——
 * 否则模板里写着的 {{style.visualStyle}} 会凭空变空。
 *
 * 返回的是新对象，项目本身的设置不动：
 * 项目风格仍然是项目的，只是这个节点不吃那几项。
 */
export function effectiveStyleGuide(
  node: BoardNode | undefined,
  styleGuide?: StyleGuide,
): StyleGuide | undefined {
  if (!styleGuide) return undefined;
  if (!styleGuide.presetId) return styleGuide;
  const slots = styleSlotsOf(node);
  const hasTheme = Boolean(slotPresetOf(slots, 'theme'));
  const hasVisual = Boolean(slotPresetOf(slots, 'visual'));
  const hasCamera = Boolean(slotPresetOf(slots, 'camera'));
  if (!hasTheme && !hasVisual && !hasCamera) return styleGuide;
  return {
    ...styleGuide,
    genre: hasTheme ? '' : styleGuide.genre,
    visualStyle: hasTheme || hasVisual ? '' : styleGuide.visualStyle,
    colorLanguage: hasTheme ? '' : styleGuide.colorLanguage,
    era: hasTheme ? '' : styleGuide.era,
    constraints: hasTheme ? '' : styleGuide.constraints,
    cameraLanguage: hasCamera ? '' : styleGuide.cameraLanguage,
  };
}

/** 节点槽位块。按槽位声明顺序拼，顺序稳定。 */
export function nodeStyleBlocks(node: BoardNode | undefined, capability?: string): StyleBlock[] {
  const slots = styleSlotsOf(node);
  const blocks: StyleBlock[] = [];
  for (const slot of STYLE_SLOTS) {
    const id = slots[slot.key];
    if (!id) continue;
    const preset = findSlotPreset(id);
    // 槽位与预设必须对得上：把「赛博朋克」存进镜头槽是脏数据，
    // 认出来会把它当成镜头描述塞进提示词，位置错了比不认更糟。
    if (!preset || preset.slot !== slot.key) continue;
    // 图片与视频对同一风格的描述要求不同：视频要能被镜头运动带动。
    const fragment = (capability && preset.byCapability?.[capability]) ?? preset.fragment;
    if (!fragment) continue;
    blocks.push({ key: `slot:${slot.key}`, label: preset.label, text: fragment });
  }
  return blocks;
}

/**
 * 负向的一条约束拆成的最小条目。
 *
 * 顿号与逗号都切：顿号在一句里是枚举（「文字、水印、字幕」是三条禁区），
 * 逗号是分句。切开的唯一用途是去重，拼回去时保持原样。
 */
function negativeTokens(text: string): string[] {
  return text.split(/[、，,]/).map((item) => item.trim()).filter(Boolean);
}

/**
 * 几段负向拼起来，去掉重复的条目。
 *
 * 节点负向与项目负向常有交集：项目负向里写着「文字、水印」，
 * 节点里也写了「文字、水印」，拼起来就是两遍同一句话 ——
 * 既占提示词字数，又让模型以为强调了两次。
 *
 * 前面的优先（节点自己写的先留着），后面重复的直接丢掉。
 * 一段里没去掉任何条目时保留原文，免得把用户写的格式改掉。
 */
function dedupeNegativeParts(parts: string[]): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const part of parts) {
    const tokens = negativeTokens(part);
    const fresh: string[] = [];
    for (const token of tokens) {
      if (seen.has(token)) continue;
      seen.add(token);
      fresh.push(token);
    }
    if (!fresh.length) continue;
    kept.push(fresh.length === tokens.length ? part : fresh.join('、'));
  }
  return kept.join('，');
}

/**
 * 负向约束。
 *
 * 节点自己写的负向在前，上游连过来的负向其次，项目风格的负向在后：
 * 节点自己的负向是这一条的具体要求，上游的是上游算好的通用要求，
 * 项目负向是整部片子的通用禁区。
 *
 * 拼起来之后去重：几段之间常有交集，重复的条目只留最前面那处。
 */
export function composedNegative(
  node: BoardNode | undefined,
  styleGuide?: StyleGuide,
  upstream: string[] = [],
): string {
  const parts: string[] = [];
  const local = String(node?.data?.negative ?? '').trim();
  if (local) parts.push(local);
  const inherited = upstream.map((text) => text.trim()).filter(Boolean);
  if (inherited.length) parts.push(inherited.join('，'));
  const project = styleGuide?.presetId ? String(styleGuide.negative ?? '').trim() : '';
  if (project) parts.push(project);
  return dedupeNegativeParts(parts);
}

export interface ComposeInput {
  /** 用户写的正文。 */
  template: string;
  /** 节点规范（templates.ts 的 instructionFor）。 */
  instruction?: string;
  node?: BoardNode;
  styleGuide?: StyleGuide;
  /** 节点的实际能力（image.generate / image.edit / video.generate…）。 */
  capability?: string;
}

/** 按固定顺序拼出提示词的分段。 */
export function composeParts(input: ComposeInput): PromptPart[] {
  const parts: PromptPart[] = [];
  if (input.template.trim()) {
    parts.push({ key: 'prompt', label: '提示词', text: input.template, resolve: true });
  }
  // 节点选了题材时，项目风格只剩镜头语言（与负向），其余让位给节点题材。
  const project = projectStyleBlock(effectiveStyleGuide(input.node, input.styleGuide));
  if (project) parts.push({ key: project.key, label: project.label, text: project.text });
  for (const block of nodeStyleBlocks(input.node, input.capability)) {
    parts.push({ key: block.key, label: block.label, text: block.text });
  }
  if (input.instruction) {
    parts.push({ key: 'instruction', label: '规范', text: input.instruction });
  }
  return parts;
}

/**
 * 把分段编译成最终提示词。
 *
 * 锁定（promptLocked）时只留锁定文本：用户冻结的就是全部，
 * 再往后面追加风格与规范等于改写他冻结的内容。
 *
 * 传 node 是为了让 {{style.*}} 变量与自动注入的项目风格用同一套口径：
 * 节点选了题材时，项目那几个字段已经让位，变量也不该再取到它们。
 */
export function compileParts(
  parts: PromptPart[],
  ctx: PromptCompileContext,
  node?: BoardNode,
): PromptSnapshot {
  const locked = ctx.lockedText ?? ctx.overrides?.text;
  const styleGuide = node ? effectiveStyleGuide(node, ctx.styleGuide) : ctx.styleGuide;
  if (locked) return compilePrompt(locked, { ...ctx, styleGuide, lockedText: locked });

  const segments: PromptSegment[] = [];
  const missing = new Set<string>();
  const texts: string[] = [];
  for (const part of parts) {
    if (part.resolve) {
      const compiled = compilePrompt(part.text, { ...ctx, styleGuide });
      segments.push(...compiled.segments);
      for (const key of compiled.missingVariables ?? []) missing.add(key);
      texts.push(compiled.text);
    } else {
      segments.push({ key: part.key, label: part.label, text: part.text });
      texts.push(part.text);
    }
  }
  const text = texts.join('\n\n');
  const negative = ctx.overrides?.negative ?? ctx.negative ?? '';
  return {
    text,
    negative,
    segments,
    hash: sha256Json({ text, negative }),
    locked: false,
    missingVariables: missing.size ? [...missing] : undefined,
  };
}
