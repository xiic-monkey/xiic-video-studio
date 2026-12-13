/**
 * 预设数据聚合。
 *
 * 数据按槽位拆成多个文件：一个文件一个槽位，
 * 目录大了以后改某一档不用在几千行里翻。
 */

import type { NegativePreset, SlotPreset, StylePack } from '../presetTypes';
import { THEME_PRESETS } from './theme';
import { SCENE_PRESETS } from './scene';
import { VISUAL_PRESETS } from './visual';
import { LIGHTING_PRESETS } from './lighting';
import { CAMERA_PRESETS } from './camera';
import { TEXTURE_PRESETS } from './texture';
import { NEGATIVE_PRESETS } from './negative';
import { STYLE_PACKS } from './packs';

export const SLOT_PRESETS: SlotPreset[] = [
  ...THEME_PRESETS,
  ...SCENE_PRESETS,
  ...VISUAL_PRESETS,
  ...LIGHTING_PRESETS,
  ...CAMERA_PRESETS,
  ...TEXTURE_PRESETS,
];

export { NEGATIVE_PRESETS, STYLE_PACKS };
