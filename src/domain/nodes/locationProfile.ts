import type { BoardNode } from '../types';
import { parseJsonObjectLoose } from './scriptContent';

/**
 * 环境拆解节点的内容语义。
 *
 * 它是「内容节点」：环境档案写在节点字段里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型按规范从上游原文里抽出出现过的拍摄地点。
 *
 * 与角色拆解的差别只有一个：抽的是地方，而且一个章节里通常有好几个地点，
 * 所以结果是一个列表而不是单个档案。
 *
 * 地点身份与地点状态是两层：
 * - 地点身份（暗房、咖啡厅）→ 主体库里的一条地点主体；
 * - 地点状态（夜晚、雨、破败）→ 这条地点主体的下一个版本。
 * 状态用自由文本记：时段、天气、新旧能任意组合，拆成固定枚举反而不好用。
 */

/** 原文里的一个地点。 */
export interface LocationEntry {
  /** 地点名，统一用原文里的叫法。 */
  name: string;
  /** 这个空间的样子：格局、陈设、材质、光线基调。 */
  description: string;
  /** 原文里出现过的环境状态，自由文本。 */
  states: string[];
  /** 逐字引用的原文句子：给人核对，防模型编造。 */
  evidence: string[];
}

/** 环境档案：一批地点。 */
export interface LocationProfile {
  locations: LocationEntry[];
}

/** 提示词里要求模型输出的 JSON 形状。 */
export const LOCATION_PROFILE_JSON = '{"locations":[{"name":"","description":"","states":[],"evidence":[]}]}';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}

/**
 * 解析模型产物。
 *
 * 解析不出 JSON 就返回 undefined：宁可不回填，也不要把半截 JSON 当环境档案用。
 * locations 不是数组也一样按解析失败处理——那是「没给地点清单」，
 * 不是「原文里没有地点」，两者不能混同。
 */
export function parseLocationProfile(raw: string): LocationProfile | undefined {
  const record = parseJsonObjectLoose(raw);
  if (!record || !Array.isArray(record.locations)) return undefined;
  const rawLocations = record.locations;
  const locations: LocationEntry[] = [];
  for (const item of rawLocations) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const name = text(entry.name);
    const description = text(entry.description);
    const states = textList(entry.states);
    const evidence = textList(entry.evidence);
    // 没有名字的地点没法写进主体库（主体库靠名字归并同一个地方），直接丢。
    if (!name) continue;
    locations.push({ name, description, states, evidence });
  }
  return { locations };
}

/**
 * 结构化结果 → 档案正文。
 *
 * 下游（环境设定图、镜头提示词）吃的是一段提示词友好的文本，
 * 所以这里把 JSON 摊平成固定格式：空字段整行省略，
 * 保证同样的档案每次都产出同构文本（下游缓存键才稳定）。
 */
export function formatLocationProfile(profile: LocationProfile): string {
  if (!profile.locations.length) return '原文里没有出现拍摄地点。';
  const blocks = profile.locations.map((location) => {
    const lines = [`地点：${location.name}`];
    if (location.description) lines.push(`空间：${location.description}`);
    if (location.states.length) lines.push(`状态：${location.states.join('；')}`);
    if (location.evidence.length) {
      lines.push('原文佐证：');
      for (const item of location.evidence) lines.push(`「${item}」`);
    }
    return lines.join('\n');
  });
  return blocks.join('\n\n');
}

/** 节点字段里的环境档案正文。 */
export function locationProfileContent(node: BoardNode | undefined): string {
  if (!node || node.type !== 'location_profile') return '';
  return String(node.data.profile ?? '').trim();
}

/** 环境档案里的一个地点段落。 */
export interface LocationBlock {
  /** 地点名。 */
  name: string;
  /** 段落正文（已去掉「原文佐证」）。 */
  text: string;
}

/**
 * 把档案正文切成地点段落。
 *
 * 档案正文是几个地点块拼起来的（formatLocationProfile 的输出格式）：
 * 每块以「地点：X」开头，空行分隔。
 * 这里只认这个结构 —— 手写的、没有「地点：」开头的段落一律不算地点，
 * 宁可少认也不要猜。
 */
export function locationBlocks(profileText: string): LocationBlock[] {
  const blocks: LocationBlock[] = [];
  for (const chunk of profileText.split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    const head = lines[0];
    if (!head.startsWith('地点：')) continue;
    const name = head.slice('地点：'.length).trim();
    if (!name) continue;
    const kept: string[] = [];
    for (const line of lines.slice(1)) {
      // 原文佐证是逐字引文，给人核对用的，不该进画面。
      if (line.startsWith('原文佐证')) break;
      kept.push(line);
    }
    blocks.push({ name, text: [head, ...kept].join('\n') });
  }
  return blocks;
}

/**
 * 按地点名挑出一段档案。
 *
 * 场景设定图一次只画一个地方：档案整段喂给出图模型会把几个地点揉成一张怪图，
 * 所以这里只取指定地点的那一段。找不到就返回 undefined，调用方按原样处理。
 */
export function pickLocationBlock(profileText: string, name: string): LocationBlock | undefined {
  const wanted = name.trim();
  if (!wanted) return undefined;
  return locationBlocks(profileText).find((block) => block.name === wanted);
}
