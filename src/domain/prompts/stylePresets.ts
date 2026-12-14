/**
 * 风格预设目录（对外入口）。
 *
 * 两类预设，分工不同：
 *
 * - 项目级风格包（StylePack）：一整套视觉基调。选一个就写进项目的 StyleGuide，
 *   全项目的节点都吃到 —— 这是「整部片子统一调性」的那一层。
 * - 节点级槽位预设（SlotPreset）：单个槽位（题材 / 场景 / 画面风格 / 光线 / 镜头 / 质感），
 *   只作用于一个节点。槽内互斥、槽间叠加。
 *
 * 为什么必须分槽位，不能自由叠加：
 * 「洛丽塔」本身就是二次元的一个子类，「国风 + 二次元 + 洛丽塔」三个词一起给模型
 * 等于互相矛盾，出来的画面是糊的。业内通行做法（ComfyUI 的 SDXL Prompt Styler、
 * 即梦的风格模板库、海螺的风格模板库）都是槽位内单选、槽位间组合，
 * 所以这里照同一套结构设计，不做标签云。
 *
 * 内置预设走常量文件，和模型目录（providers/catalog.ts）是同一套做法：
 * 随应用发版、更新有版本号、不进数据库。用户自建模板是另一件事（要动后端实体）。
 *
 * 数据本身按槽位拆在 presets/ 目录下，一个文件一个槽位：
 * 目录越大越需要分文件，否则几千行里翻一条预设要靠搜。
 */

import type { NegativePreset, SlotPreset, StylePack } from './presetTypes';
import { NEGATIVE_PRESETS, SLOT_PRESETS, STYLE_PACKS } from './presets';

export {
  GENRE_FAMILIES,
  NEUTRAL_VISUAL_FAMILIES,
  STYLE_SLOTS,
  VISUAL_FAMILIES,
  type GenreFamily,
  type NegativePreset,
  type SlotPreset,
  type StylePack,
  type StyleSlot,
  type VisualFamily,
} from './presetTypes';

/** 全部槽位预设。 */
export function slotPresets(): SlotPreset[] {
  return SLOT_PRESETS;
}

/** 某个槽位下的预设。 */
export function slotPresetsOf(slot: SlotPreset['slot']): SlotPreset[] {
  return SLOT_PRESETS.filter((item) => item.slot === slot);
}

/** 按 id 找槽位预设。 */
export function findSlotPreset(id: string): SlotPreset | undefined {
  return SLOT_PRESETS.find((item) => item.id === id);
}

/** 全部负向预设。 */
export function negativePresets(): NegativePreset[] {
  return NEGATIVE_PRESETS;
}

/** 全部项目级风格包。 */
export function stylePacks(): StylePack[] {
  return STYLE_PACKS;
}

/** 按 id 找风格包。 */
export function findStylePack(id: string): StylePack | undefined {
  return STYLE_PACKS.find((item) => item.id === id);
}

/**
 * 预设的分类列表（去重后按出现顺序）。
 *
 * UI 按分类分组展示，所以顺序就是目录里的声明顺序。
 */
export function presetGroups(items: Array<{ group: string }>): string[] {
  const seen: string[] = [];
  for (const item of items) {
    if (!seen.includes(item.group)) seen.push(item.group);
  }
  return seen;
}
