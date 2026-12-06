import type { BoardNode } from '../types';
import { parseJsonObjectLoose } from './scriptContent';

/**
 * 角色拆解节点的内容语义。
 *
 * 角色拆解节点是「内容节点」：档案写在节点字段里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型按规范从上游原文里抽出这个角色的设定，
 * 结果回填到「档案正文」与「结构化结果」两个字段。
 *
 * 结构化结果里的 name 与 aliases 是跨章归并同一角色的钥匙：
 * 章节级档案只是素材，合并后的全局档案才是能喂给三视图的档案。
 */

/** 角色档案的结构化形状。 */
export interface CharacterProfile {
  /** 原文里有没有这个角色。没有就不该编。 */
  found: boolean;
  name: string;
  /** 别名与称谓：跨章识别同一人的线索。 */
  aliases: string[];
  /** 身份：学生、医生、助理…… */
  role: string;
  appearance: {
    ageRange: string;
    face: string;
    body: string;
    hair: string;
    wardrobe: string;
    distinguishing: string;
  };
  personality: string;
  speechStyle: string;
  relations: Array<{ name: string; relation: string }>;
  appearances: Array<{ scene: string; summary: string }>;
  /** 逐字引用的原文句子：给人核对，防模型编造。 */
  evidence: string[];
  /** 原文里前后不一致的描述：喂给跨章去重。 */
  conflicts: string[];
}

/** 提示词里要求模型输出的 JSON 形状。 */
export const CHARACTER_PROFILE_JSON = [
  '{"found":true,"name":"","aliases":[],"role":"",',
  '"appearance":{"ageRange":"","face":"","body":"","hair":"","wardrobe":"","distinguishing":""},',
  '"personality":"","speechStyle":"",',
  '"relations":[{"name":"","relation":""}],"appearances":[{"scene":"","summary":""}],',
  '"evidence":[],"conflicts":[]}',
].join('');

/** 空档案：字段齐全、值全空，方便测试与默认值。 */
export function emptyCharacterProfile(): CharacterProfile {
  return {
    found: false,
    name: '',
    aliases: [],
    role: '',
    appearance: { ageRange: '', face: '', body: '', hair: '', wardrobe: '', distinguishing: '' },
    personality: '',
    speechStyle: '',
    relations: [],
    appearances: [],
    evidence: [],
    conflicts: [],
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}

function pairs(value: unknown): Array<{ name: string; relation: string }> {
  if (!Array.isArray(value)) return [];
  const items: Array<{ name: string; relation: string }> = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const name = text(record.name);
    const relation = text(record.relation);
    if (!name && !relation) continue;
    items.push({ name, relation });
  }
  return items;
}

function scenes(value: unknown): Array<{ scene: string; summary: string }> {
  if (!Array.isArray(value)) return [];
  const items: Array<{ scene: string; summary: string }> = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const scene = text(record.scene);
    const summary = text(record.summary);
    if (!scene && !summary) continue;
    items.push({ scene, summary });
  }
  return items;
}

/**
 * 解析模型产物。
 *
 * 解析不出 JSON 就返回 undefined：宁可不回填，也不要把半截 JSON 当档案用。
 * 模型返回数组也按解析失败处理——那是「没给档案」，不是「档案是空的」。
 */
export function parseCharacterProfile(raw: string): CharacterProfile | undefined {
  const record = parseJsonObjectLoose(raw);
  if (!record) return undefined;
  const appearanceRaw = (record.appearance && typeof record.appearance === 'object' && !Array.isArray(record.appearance) ? record.appearance : {}) as Record<string, unknown>;
  const profile: CharacterProfile = {
    found: typeof record.found === 'boolean' ? record.found : false,
    name: text(record.name),
    aliases: textList(record.aliases),
    role: text(record.role),
    appearance: {
      ageRange: text(appearanceRaw.ageRange),
      face: text(appearanceRaw.face),
      body: text(appearanceRaw.body),
      hair: text(appearanceRaw.hair),
      wardrobe: text(appearanceRaw.wardrobe),
      distinguishing: text(appearanceRaw.distinguishing),
    },
    personality: text(record.personality),
    speechStyle: text(record.speechStyle),
    relations: pairs(record.relations),
    appearances: scenes(record.appearances),
    evidence: textList(record.evidence),
    conflicts: textList(record.conflicts),
  };
  // 模型偶尔忘了写 found：只要确实抽出了内容，就当它找到了。
  if (typeof record.found !== 'boolean') {
    const extracted = Boolean(
      profile.name || profile.role || profile.personality || profile.speechStyle
      || profile.aliases.length || profile.relations.length || profile.appearances.length
      || profile.evidence.length || profile.conflicts.length
      || Object.values(profile.appearance).some(Boolean),
    );
    // 既没说 found 又什么都没抽出来：这不是一次有效档案（可能返回了数组或空壳），
    // 按解析失败处理，别拿它去覆盖用户手写的档案。
    if (!extracted) return undefined;
    profile.found = true;
  }
  return profile;
}

/**
 * 结构化结果 → 档案正文。
 *
 * 下游（三视图、镜头提示词）吃的是一段提示词友好的文本，
 * 所以这里把 JSON 摊平成固定格式：空字段整行省略，
 * 保证同样的档案每次都产出同构文本（下游缓存键才稳定）。
 */
export function formatCharacterProfile(profile: CharacterProfile, characterName: string): string {
  const name = profile.name || characterName.trim() || '未命名角色';
  if (!profile.found) return `未在原文中找到角色【${name}】。`;
  const lines: string[] = [];
  const aliases = profile.aliases.filter(Boolean);
  lines.push(aliases.length ? `角色：${name}（别名：${aliases.join('、')}）` : `角色：${name}`);
  if (profile.role) lines.push(`身份：${profile.role}`);
  const appearance = [
    profile.appearance.ageRange && `年龄${profile.appearance.ageRange}`,
    profile.appearance.face && `脸型${profile.appearance.face}`,
    profile.appearance.body && `体型${profile.appearance.body}`,
    profile.appearance.hair && `发型${profile.appearance.hair}`,
    profile.appearance.wardrobe && `服装${profile.appearance.wardrobe}`,
    profile.appearance.distinguishing && `特征${profile.appearance.distinguishing}`,
  ].filter(Boolean).join('；');
  if (appearance) lines.push(`外貌：${appearance}`);
  if (profile.personality) lines.push(`性格：${profile.personality}`);
  if (profile.speechStyle) lines.push(`说话方式：${profile.speechStyle}`);
  const relations = profile.relations
    .filter((item) => item.name || item.relation)
    .map((item) => (item.relation ? `${item.name}（${item.relation}）` : item.name))
    .filter(Boolean);
  if (relations.length) lines.push(`关系：${relations.join('；')}`);
  const appearances = profile.appearances
    .filter((item) => item.scene || item.summary)
    .map((item) => (item.summary ? `${item.scene} — ${item.summary}` : item.scene))
    .filter(Boolean);
  if (appearances.length) lines.push(`出场：${appearances.join('；')}`);
  if (profile.evidence.length) {
    lines.push('原文佐证：');
    for (const item of profile.evidence) lines.push(`「${item}」`);
  }
  if (profile.conflicts.length) {
    lines.push(`原文冲突：${profile.conflicts.join('；')}`);
  }
  return lines.join('\n');
}

/** 节点字段里的档案正文。 */
export function characterProfileContent(node: BoardNode | undefined): string {
  if (!node || node.type !== 'character_profile') return '';
  return String(node.data.profile ?? '').trim();
}
