import type { BoardNode } from '../types';
import { parseJsonObjectLoose } from './scriptContent';

/**
 * 镜头提示词组装节点的内容语义。
 *
 * 它是「内容节点」：组装结果写在节点字段里，不跑也能直连下游；
 * 跑一次（text.chat）则让模型按规范把「镜头结构 + 主体档案」写成一段
 * 可以直接喂给图像 / 视频模型的出片提示词。
 *
 * 为什么要单独一个节点，而不是把提示词拼在拆镜节点里：
 * 提示词要吃的东西来自三个地方 —— 镜头结构（拆镜节点）、
 * 角色档案（角色拆解节点）、环境档案（环境拆解节点）。
 * 这三者分属不同节点，谁先跑完谁才能组装，
 * 所以组装必须是画布上独立的一个环节，而不是某一个节点的附属字段。
 */

/** 提示词里要求模型输出的 JSON 形状。 */
export const SHOT_PROMPT_JSON = '{"prompt":"","negative":""}';

/** 节点字段里的组装结果。 */
export function shotPromptContent(node: BoardNode | undefined): string {
  if (!node || node.type !== 'shot_prompt') return '';
  return String(node.data.output ?? '').trim();
}

/**
 * 解析模型产物。
 *
 * 优先按 JSON 解析（规范要求的那种）；模型没按格式来时退回纯文本，
 * 但要把代码块围栏剥掉 —— 那层围栏进了下游提示词，
 * 图像模型会当成画面里要出现的东西。
 */
export function parseShotPrompt(raw: string): { prompt: string; negative: string } | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const record = parseJsonObjectLoose(trimmed);
  if (record && typeof record.prompt === 'string') {
    // 模型按规范给了 JSON：那就是权威结果。
    // prompt 是空串说明这一次没组装出东西，不能拿整段 JSON 原文当提示词。
    const prompt = record.prompt.trim();
    if (!prompt) return undefined;
    const negative = typeof record.negative === 'string' ? record.negative.trim() : '';
    return { prompt, negative };
  }
  const fenced = trimmed.match(/^```[a-zA-Z]*\s*([\s\S]*?)\s*```$/);
  const candidate = (fenced ? fenced[1] : trimmed).trim();
  if (!candidate) return undefined;
  // 模型有时把负向约束跟在后面（「负向：…」），拆开分别放。
  const parts = candidate.split(/\n\s*(?:负向(?:约束)?|negative)\s*[:：]\s*/i);
  const prompt = parts[0].trim();
  const negative = parts.slice(1).join('\n').trim();
  if (!prompt) return undefined;
  return { prompt, negative };
}
