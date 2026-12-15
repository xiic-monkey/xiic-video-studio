import { describe, expect, it } from 'vitest';
import { slotConflicts, yieldedStyleFields } from './conflict';
import {
  GENRE_FAMILIES,
  VISUAL_FAMILIES,
  findSlotPreset,
  slotPresetsOf,
  stylePacks,
} from './stylePresets';

describe('slotConflicts', () => {
  it('题材跨大类的才算冲突', () => {
    // 西方奇幻（奇幻神话）× 赛博朋克都市（科幻）
    const conflicts = slotConflicts('pack-western-fantasy', { theme: 'theme-cyberpunk' });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].slot).toBe('theme');
    expect(conflicts[0].presetLabel).toBe('赛博朋克都市');
    expect(conflicts[0].packFamily).toBe('奇幻神话');
    expect(conflicts[0].presetFamily).toBe('科幻');
  });

  it('同一个大类里换题材不算冲突', () => {
    // 民国与八十年代港风都在都市现实这一档。
    expect(slotConflicts('pack-hk', { theme: 'theme-republic-era' })).toHaveLength(0);
  });

  it('画面风格与项目画风不是一路时算冲突', () => {
    // 国风水墨（国风）× 赛博朋克（科幻）
    const conflicts = slotConflicts('pack-ink', { visual: 'visual-cyber' });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].slot).toBe('visual');
    expect(conflicts[0].packFamily).toBe('国风');
    expect(conflicts[0].presetFamily).toBe('科幻');
  });

  it('制作方式是中性族，跟什么画风都不算冲突', () => {
    // 赛博朋克动画是常见组合：项目是动画、节点是赛博朋克 → 不报。
    expect(slotConflicts('pack-anime', { visual: 'visual-cyber' })).toHaveLength(0);
    // 电影级写实 + 赛博朋克画面也算常见搭配。
    expect(slotConflicts('pack-cinema', { visual: 'visual-cyber' })).toHaveLength(0);
  });

  it('题材中性族跟任何题材都不算冲突', () => {
    // 动画二次元 / 写实生活没有对应的题材预设，不能拿任何题材都判冲突。
    for (const packId of ['pack-anime', 'pack-3d', 'pack-han', 'pack-wedding', 'pack-documentary']) {
      expect(slotConflicts(packId, { theme: 'theme-cyberpunk' })).toHaveLength(0);
      expect(slotConflicts(packId, { theme: 'theme-republic-era' })).toHaveLength(0);
    }
  });

  it('同一画风族不算冲突', () => {
    expect(slotConflicts('pack-ink', { visual: 'visual-dunhuang' })).toHaveLength(0);
  });

  it('没选项目风格、没设槽位、id 是脏数据时都没有冲突', () => {
    expect(slotConflicts(undefined, { theme: 'theme-cyberpunk' })).toHaveLength(0);
    expect(slotConflicts('pack-ink', {})).toHaveLength(0);
    expect(slotConflicts('pack-ink', { theme: 'theme-不存在' })).toHaveLength(0);
    // 画面风格预设不是题材，不能拿来比题材。
    expect(slotConflicts('pack-western-fantasy', { theme: 'visual-cyber' })).toHaveLength(0);
  });

  it('题材与画面风格可以同时各报一条', () => {
    // 国风水墨（国风）× 赛博朋克（科幻）→ 两处都报。
    const conflicts = slotConflicts('pack-ink', { theme: 'theme-cyberpunk', visual: 'visual-cyber' });
    expect(conflicts.map((item) => item.slot)).toEqual(['theme', 'visual']);
  });
});

describe('yieldedStyleFields', () => {
  it('选了题材：项目的题材级字段全部让位', () => {
    expect(yieldedStyleFields({ theme: 'theme-cyberpunk' }))
      .toEqual(['题材', '画面风格', '色彩', '时代', '约束']);
  });

  it('只选了画面风格：只让位画面风格', () => {
    expect(yieldedStyleFields({ visual: 'visual-cyber' })).toEqual(['画面风格']);
  });

  it('只选了镜头：只让位镜头', () => {
    expect(yieldedStyleFields({ camera: 'cam-handheld' })).toEqual(['镜头']);
  });

  it('没设槽位：什么都不让位', () => {
    expect(yieldedStyleFields({})).toEqual([]);
  });

  it('槽位 id 是脏数据时不算设过', () => {
    expect(yieldedStyleFields({ visual: 'visual-不存在' })).toEqual([]);
  });
});

describe('族词表', () => {
  it('每个风格包的题材族与画风族都在词表里', () => {
    const bad = stylePacks().filter((pack) =>
      !GENRE_FAMILIES.includes(pack.family) || !VISUAL_FAMILIES.includes(pack.visualFamily));
    expect(bad.map((pack) => pack.id)).toEqual([]);
  });

  it('题材预设与画面风格预设的 group 都在词表里', () => {
    const badTheme = slotPresetsOf('theme').filter((preset) => !GENRE_FAMILIES.includes(preset.group as never));
    const badVisual = slotPresetsOf('visual').filter((preset) => !VISUAL_FAMILIES.includes(preset.group as never));
    expect(badTheme.map((preset) => preset.id)).toEqual([]);
    expect(badVisual.map((preset) => preset.id)).toEqual([]);
  });

  it('预设 id 唯一', () => {
    const ids = slotPresetsOf('theme').map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(findSlotPreset('theme-western-fantasy')?.group).toBe('奇幻神话');
  });
});
