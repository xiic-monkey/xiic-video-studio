import type { BoardNode } from '../types';
import { parseJsonLoose } from './scriptContent';

/**
 * 环境变体节点的内容语义。
 *
 * 地点是同一个地方，早晚、阴晴、新旧只是它在不同状态下的样子。
 * 所以变体节点不产出新地点，只产出「这个地点在这个状态下的设定描述」，
 * 写进主体库时是给同一个地点追加一个新版本。
 *
 * 状态用自由文本：时段、天气、陈设新旧能任意组合，
 * 拆成固定枚举反而会让模型在组合里挑一个丢掉其余。
 */

/** 一个环境变体。 */
export interface LocationVariant {
  /** 变体属于哪个地点。 */
  locationName: string;
  /** 这个状态下的环境设定描述。 */
  description: string;
}

/** 提示词里要求模型输出的 JSON 形状。 */
export const LOCATION_VARIANT_JSON = '{"locationName":"","description":""}';

/**
 * 解析模型产物。
 *
 * 解析不出 JSON 就按纯文本兜底（描述=全文）：变体描述本来就是一段话，
 * 模型偶尔不裹 JSON 不该让这次运行白跑。
 * 但模型返回数组时按解析失败处理——那不是一段变体描述。
 */
export function parseLocationVariant(raw: string): LocationVariant | undefined {
  const loose = parseJsonLoose(raw);
  // 模型跑偏成数组：那不是一段变体描述，不能拿它去覆盖用户写的内容。
  if (Array.isArray(loose)) return undefined;
  // 不是 JSON：按纯文本兜底（描述本来就是一段话）。
  if (!loose) return { locationName: '', description: raw.trim() };
  const record = loose as Record<string, unknown>;
  const locationName = typeof record.locationName === 'string' ? record.locationName.trim() : '';
  const description = typeof record.description === 'string' ? record.description.trim() : '';
  if (!description) return { locationName, description: raw.trim() };
  return { locationName, description };
}

/** 变体正文：地点名 + 描述，写进主体库时是一段可读的文字。 */
export function formatLocationVariant(variant: LocationVariant, locationName: string): string {
  const name = variant.locationName || locationName.trim();
  const description = variant.description.trim();
  if (!name) return description;
  if (!description) return `地点：${name}`;
  return `地点：${name}\n${description}`;
}

/** 节点字段里的变体描述。 */
export function locationVariantContent(node: BoardNode | undefined): string {
  if (!node || node.type !== 'location_variant') return '';
  return String(node.data.description ?? '').trim();
}
