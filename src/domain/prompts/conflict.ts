import { NEUTRAL_GENRE_FAMILIES, NEUTRAL_VISUAL_FAMILIES } from './presetTypes';
import { findSlotPreset, findStylePack } from './stylePresets';
import type { NodeStyleSlots } from './compose';
import type { StyleSlot } from './presetTypes';

/**
 * 节点槽位与项目风格之间的冲突。
 *
 * 只在两边确实是「大类不同」时才算冲突：
 * 同一个大类里换一种是合理的（民国 → 八十年代港风），
 * 跨大类才是打架（西方奇幻 → 赛博朋克）。
 */
export interface SlotConflict {
  /** 冲突发生在哪个槽位。 */
  slot: StyleSlot;
  /** 槽位名（题材 / 画面风格…）。 */
  slotLabel: string;
  /** 项目风格包名。 */
  packLabel: string;
  /** 项目那一侧的族。 */
  packFamily: string;
  /** 节点选的预设名。 */
  presetLabel: string;
  /** 节点那一侧的族。 */
  presetFamily: string;
}

const SLOT_LABELS: Record<string, string> = {
  theme: '题材',
  scene: '场景',
  visual: '画面风格',
  lighting: '光线氛围',
  camera: '镜头语言',
  texture: '质感材质',
};

/** 中性族是制作方式，跟任何画风都搭，不算冲突。 */
function visualConflict(packFamily: string, presetFamily: string): boolean {
  if (packFamily === presetFamily) return false;
  if (NEUTRAL_VISUAL_FAMILIES.includes(packFamily as never)) return false;
  if (NEUTRAL_VISUAL_FAMILIES.includes(presetFamily as never)) return false;
  return true;
}

/** 题材同样有中性族：动画二次元 / 写实生活没有对应题材预设，跟任何题材都不算冲突。 */
function themeConflict(packFamily: string, presetFamily: string): boolean {
  if (packFamily === presetFamily) return false;
  if (NEUTRAL_GENRE_FAMILIES.includes(packFamily as never)) return false;
  if (NEUTRAL_GENRE_FAMILIES.includes(presetFamily as never)) return false;
  return true;
}

/**
 * 节点选的槽位跟项目风格是不是两路。
 *
 * 返回空数组表示没有冲突：没选项目风格、槽位没设、
 * 槽位里的 id 是脏数据、或者两边同属一个族。
 *
 * 只判两处：
 * - 题材：项目题材族 vs 节点题材的族；
 * - 画面风格：项目画风族 vs 节点画面风格的族。
 *
 * 场景、镜头、光线、质感不判：项目风格没有场景字段，
 * 镜头与光线是技术维度（手持 / 固定、顺光 / 逆光），
 * 按词表硬比只会误报。
 */
export function slotConflicts(packId: string | undefined, slots: NodeStyleSlots): SlotConflict[] {
  if (!packId) return [];
  const pack = findStylePack(packId);
  if (!pack) return [];
  const conflicts: SlotConflict[] = [];

  const themeId = slots.theme;
  const theme = themeId ? findSlotPreset(themeId) : undefined;
  if (theme && theme.slot === 'theme' && themeConflict(pack.family, theme.group)) {
    conflicts.push({
      slot: 'theme',
      slotLabel: SLOT_LABELS.theme,
      packLabel: pack.label,
      packFamily: pack.family,
      presetLabel: theme.label,
      presetFamily: theme.group,
    });
  }

  const visualId = slots.visual;
  const visual = visualId ? findSlotPreset(visualId) : undefined;
  if (visual && visual.slot === 'visual' && visualConflict(pack.visualFamily, visual.group)) {
    conflicts.push({
      slot: 'visual',
      slotLabel: SLOT_LABELS.visual,
      packLabel: pack.label,
      packFamily: pack.visualFamily,
      presetLabel: visual.label,
      presetFamily: visual.group,
    });
  }

  return conflicts;
}

/**
 * 项目风格里被节点「顶掉」了哪几项。
 *
 * 节点在自己这一层显式选过了，项目的同一项就该让位：
 * 两套画风、两套镜头语言同时写进提示词，模型只能二选一，
 * 出来的结果不稳定。
 *
 * 返回的是给用户看的中文项名。
 */
export function yieldedStyleFields(slots: NodeStyleSlots): string[] {
  const fields: string[] = [];
  const has = (slot: StyleSlot): boolean => {
    const id = slots[slot];
    if (!id) return false;
    return findSlotPreset(id)?.slot === slot;
  };
  if (has('theme')) fields.push('题材', '画面风格', '色彩', '时代', '约束');
  else if (has('visual')) fields.push('画面风格');
  if (has('camera')) fields.push('镜头');
  return fields;
}
