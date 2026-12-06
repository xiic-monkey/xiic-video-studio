import type { BoardNode } from '../types';
import { parseJsonObjectLoose } from './scriptContent';

/**
 * AI 拆镜节点的内容语义。
 *
 * 它是「内容节点」：分镜清单写在节点字段里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型按规范从上游原文里拆出这一集的镜头，
 * 结果回填到「分镜清单正文」与「结构化结果」两个字段。
 *
 * 与前面几个节点最大的不同：拆镜的产物是一个**列表**，
 * 而且列表里的每一项要能直接喂给下游的镜头提示词组装节点
 * （景别、运镜、时长、动作、台词、角色、音效、情绪、钩子）。
 */

/** 一个镜头。 */
export interface ShotPlan {
  /** 所属场次标题（「第 1 场 暗房 · 夜」）。模型给不出就留空。 */
  sceneHeading: string;
  /** 景别：远景、全景、中景、中近景、近景、特写。 */
  framing: string;
  /** 运镜：静止、跟拍、推、拉、摇、移、手持。 */
  cameraMotion: string;
  /** 时长（秒），1–8 的整数。 */
  durationSeconds: number;
  /** 画面里发生什么：只写主体与环境的动作。 */
  action: string;
  /** 台词原文。没有台词就留空。 */
  dialogue: string;
  /** 出场角色名，用原文里的叫法。 */
  characters: string[];
  /** 音效与环境声提示。 */
  audioCue: string;
  /** 情绪节拍：这个镜头承载的情绪。 */
  emotionalBeat: string;
  /** 钩子：这个镜头埋的悬念或转折。 */
  hook: string;
}

/** 拆镜结果：一集的镜头列表。 */
export interface ShotBreakdown {
  shots: ShotPlan[];
}

/** 提示词里要求模型输出的 JSON 形状。 */
export const SHOT_BREAKDOWN_JSON = '{"shots":[{"sceneHeading":"","framing":"","cameraMotion":"","durationSeconds":3,"action":"","dialogue":"","characters":[],"audioCue":"","emotionalBeat":"","hook":""}]}';

/** 一集的镜头数下限。 */
export const MIN_SHOTS = 3;
/** 一集的镜头数上限。 */
export const MAX_SHOTS = 12;
/** 单镜时长上限（秒）。 */
export const MAX_SHOT_SECONDS = 8;
/** 一集总时长上限（秒）。 */
export const MAX_TOTAL_SECONDS = 90;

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
 * 顶层必须是对象：模型偶尔直接吐一个数组，
 * 那是「没按格式给」，按解析失败处理，不要当成一集的镜头。
 *
 * 坏镜头直接丢：没有动作的镜头拍不出来，留着只会让下游组装提示词时写出空镜头。
 */
export function parseShotBreakdown(raw: string): ShotBreakdown | undefined {
  const record = parseJsonObjectLoose(raw);
  if (!record || !Array.isArray(record.shots)) return undefined;
  const shots: ShotPlan[] = [];
  for (const item of record.shots) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const action = text(entry.action);
    if (!action) continue;
    const duration = Number(entry.durationSeconds);
    shots.push({
      sceneHeading: text(entry.sceneHeading),
      framing: text(entry.framing),
      cameraMotion: text(entry.cameraMotion),
      durationSeconds: Number.isFinite(duration) ? Math.min(MAX_SHOT_SECONDS, Math.max(1, Math.round(duration))) : 3,
      action,
      dialogue: text(entry.dialogue),
      characters: textList(entry.characters),
      audioCue: text(entry.audioCue),
      emotionalBeat: text(entry.emotionalBeat),
      hook: text(entry.hook),
    });
  }
  if (!shots.length) return undefined;
  return { shots: shots.slice(0, MAX_SHOTS) };
}

/**
 * 结构化结果 → 分镜清单正文。
 *
 * 下游（镜头提示词组装节点）吃的是这段文本，
 * 所以每镜一段、字段固定顺序，空字段整行省略：
 * 同样的镜头每次都产出同构文本，下游缓存键才稳定。
 */
export function formatShotBreakdown(breakdown: ShotBreakdown): string {
  const blocks = breakdown.shots.map((shot, index) => {
    const lines = [`镜头 ${index + 1}`];
    if (shot.sceneHeading) lines.push(`场次：${shot.sceneHeading}`);
    if (shot.framing) lines.push(`景别：${shot.framing}`);
    if (shot.cameraMotion) lines.push(`运镜：${shot.cameraMotion}`);
    lines.push(`时长：${shot.durationSeconds} 秒`);
    lines.push(`动作：${shot.action}`);
    if (shot.dialogue) lines.push(`台词：${shot.dialogue}`);
    if (shot.characters.length) lines.push(`出场角色：${shot.characters.join('、')}`);
    if (shot.audioCue) lines.push(`音效：${shot.audioCue}`);
    if (shot.emotionalBeat) lines.push(`情绪：${shot.emotionalBeat}`);
    if (shot.hook) lines.push(`钩子：${shot.hook}`);
    return lines.join('\n');
  });
  return blocks.join('\n\n');
}

/** 节点字段里的分镜清单正文。 */
export function shotBreakdownContent(node: BoardNode | undefined): string {
  if (!node || node.type !== 'shot_breakdown') return '';
  return String(node.data.profile ?? '').trim();
}
