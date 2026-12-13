import { sha256Json } from '../hash';
import type { BoardNode, PromptSegment, PromptSnapshot, StyleGuide } from '../types';
import { compilePrompt, type PromptCompileContext } from './compile';
import { findSlotPreset, STYLE_SLOTS, type StyleSlot } from './stylePresets';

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
 * omitGenre：节点自己选了「题材」槽时为 true。
 * 项目题材是整片子的定位，节点题材是这一镜的具体设定，
 * 两者同时出现会打架（项目写「都市现实」，节点写「西方奇幻」），所以节点优先。
 */
export function projectStyleBlock(styleGuide?: StyleGuide, omitGenre = false): StyleBlock | undefined {
  if (!styleGuide?.presetId) return undefined;
  const rows: string[] = [];
  if (styleGuide.genre && !omitGenre) rows.push(`题材：${styleGuide.genre}`);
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
 * 负向约束。
 *
 * 节点自己写的负向在前，上游连过来的负向其次，项目风格的负向在后：
 * 节点自己的负向是这一条的具体要求，上游的是上游算好的通用要求，
 * 项目负向是整部片子的通用禁区。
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
  return parts.join('，');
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
  // 节点选了题材时，项目级的题材行就不重复注入（节点更具体）。
  const nodeSlots = styleSlotsOf(input.node);
  const project = projectStyleBlock(input.styleGuide, Boolean(nodeSlots.theme));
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
 */
export function compileParts(parts: PromptPart[], ctx: PromptCompileContext): PromptSnapshot {
  const locked = ctx.lockedText ?? ctx.overrides?.text;
  if (locked) return compilePrompt(locked, { ...ctx, lockedText: locked });

  const segments: PromptSegment[] = [];
  const missing = new Set<string>();
  const texts: string[] = [];
  for (const part of parts) {
    if (part.resolve) {
      const compiled = compilePrompt(part.text, ctx);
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
