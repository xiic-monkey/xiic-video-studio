import { describe, expect, it } from 'vitest';
import { emptyStyleGuide } from '../types';
import { node } from '../graph/testFixtures';
import {
  composeParts,
  compileParts,
  composedNegative,
  projectStyleBlock,
  styleSlotsOf,
} from './compose';
import { findStylePack } from './stylePresets';

function packGuide() {
  const pack = findStylePack('pack-cinema')!;
  return { ...emptyStyleGuide(), ...pack.guide, presetId: pack.id, version: 1 };
}

describe('compose', () => {
  it('没选过风格包的项目不注入任何风格', () => {
    // 旧项目导入进来的 styleGuide 没有 presetId：注入会让它的提示词凭空多一段，
    // 旧结果被判过期、重新生成要花钱，所以不注入。
    const legacy = { ...emptyStyleGuide(), visualStyle: '冷色写实' };
    expect(projectStyleBlock(legacy)).toBeUndefined();
    const parts = composeParts({ template: '雨夜街头', node: node('i', 'image'), styleGuide: legacy });
    expect(parts).toHaveLength(1);
    expect(parts[0].text).toBe('雨夜街头');
  });

  it('选过风格包后自动注入项目风格段', () => {
    const guide = packGuide();
    const parts = composeParts({ template: '雨夜街头', node: node('i', 'image'), styleGuide: guide });
    expect(parts).toHaveLength(2);
    expect(parts[1].label).toBe('项目风格');
    expect(parts[1].text).toContain('（项目风格）');
    expect(parts[1].text).toContain('冷青与暖琥珀对撞');
  });

  it('节点槽位按槽位顺序展开，槽内互斥', () => {
    const image = node('i', 'image', { styleSlots: { visual: 'visual-cyber', lighting: 'light-neon' } });
    expect(styleSlotsOf(image)).toEqual({ visual: 'visual-cyber', lighting: 'light-neon' });
    const blocks = composeParts({ template: 'x', node: image }).slice(1);
    expect(blocks.map((block) => block.label)).toEqual(['赛博朋克', '霓虹反射']);
  });

  it('题材与场景排在画面风格前面', () => {
    const image = node('i', 'image', {
      styleSlots: {
        theme: 'theme-western-fantasy',
        scene: 'scene-palace-hall',
        visual: 'visual-cyber',
      },
    });
    const blocks = composeParts({ template: 'x', node: image }).slice(1);
    expect(blocks.map((block) => block.label)).toEqual(['西方奇幻', '宫殿大殿', '赛博朋克']);
  });

  it('节点选了题材时，项目风格只剩镜头语言', () => {
    const guide = packGuide();
    const withTheme = node('i', 'image', { styleSlots: { theme: 'theme-western-fantasy' } });
    const parts = composeParts({ template: 'x', node: withTheme, styleGuide: guide });
    const project = parts.find((part) => part.label === '项目风格');
    // 题材是上位概念：项目的题材、画面风格、色彩、时代、约束都跟着项目题材走，
    // 留着就等于同时下两套打架的要求。镜头语言跨题材通用，留着。
    expect(project?.text).not.toContain('题材：');
    expect(project?.text).not.toContain('画面风格：');
    expect(project?.text).not.toContain('色彩：');
    expect(project?.text).not.toContain('时代：');
    expect(project?.text).not.toContain('必须：');
    expect(project?.text).toContain('镜头：');
  });

  it('项目负向不受题材覆盖影响', () => {
    const guide = packGuide();
    const withTheme = node('i', 'image', { styleSlots: { theme: 'theme-western-fantasy' } });
    // 负向是跨题材的禁区，不跟着题材让位。
    expect(composedNegative(withTheme, guide)).toContain('文字水印');
  });

  it('题材槽里是脏数据时，项目风格照旧全量注入', () => {
    const guide = packGuide();
    const broken = node('i', 'image', { styleSlots: { theme: '不存在的预设' } });
    const project = composeParts({ template: 'x', node: broken, styleGuide: guide }).find((part) => part.label === '项目风格');
    // 认不出来的 id 不能当题材用，否则会白白吞掉项目风格。
    expect(project?.text).toContain('题材：');
    expect(project?.text).toContain('画面风格：');
  });

  it('节点没选任何槽位时，项目风格全量注入', () => {
    const guide = packGuide();
    const image = node('i', 'image');
    const project = composeParts({ template: 'x', node: image, styleGuide: guide }).find((part) => part.label === '项目风格');
    expect(project?.text).toContain('题材：都市现实题材短剧');
    expect(project?.text).toContain('画面风格：');
  });

  it('节点选了画面风格时，项目的画面风格让位', () => {
    const guide = packGuide();
    const image = node('i', 'image', { styleSlots: { visual: 'visual-cyber' } });
    const project = composeParts({ template: 'x', node: image, styleGuide: guide }).find((part) => part.label === '项目风格');
    // 两套画风同时写进提示词，模型只能二选一，出来的结果不稳定。
    expect(project?.text).not.toContain('画面风格：');
    // 题材与其它项目字段照旧注入：节点没在那一层选过。
    expect(project?.text).toContain('题材：都市现实题材短剧');
    expect(project?.text).toContain('色彩：');
  });

  it('节点选了镜头语言时，项目的镜头让位', () => {
    const guide = packGuide();
    const image = node('i', 'image', { styleSlots: { camera: 'cam-handheld' } });
    const project = composeParts({ template: 'x', node: image, styleGuide: guide }).find((part) => part.label === '项目风格');
    expect(project?.text).not.toContain('镜头：');
    expect(project?.text).toContain('画面风格：');
  });

  it('题材覆盖时 {{style.*}} 变量也不再取到项目那几项', () => {
    const guide = packGuide();
    const withTheme = node('i', 'image', { styleSlots: { theme: 'theme-western-fantasy' } });
    const parts = composeParts({ template: '风格：{{style.visualStyle}}', node: withTheme, styleGuide: guide });
    const snapshot = compileParts(parts, { variables: {}, styleGuide: guide }, withTheme);
    // 变量口径必须与自动注入一致：项目那几项已经让位，变量也别再取到。
    expect(snapshot.text.startsWith('风格：')).toBe(true);
    expect(snapshot.text).not.toContain('电影级写实摄影');
    expect(snapshot.missingVariables).toBeUndefined();
  });

  it('老项目（没选过风格包）手写的风格不会被题材清空', () => {
    // 老项目的风格是用户自己写的，也不会自动注入节点，本来就没在跟题材打架。
    const legacy = { ...emptyStyleGuide(), visualStyle: '冷色写实' };
    const withTheme = node('i', 'image', { styleSlots: { theme: 'theme-western-fantasy' } });
    const parts = composeParts({ template: '风格：{{style.visualStyle}}', node: withTheme, styleGuide: legacy });
    const snapshot = compileParts(parts, { variables: {}, styleGuide: legacy }, withTheme);
    expect(snapshot.text.startsWith('风格：冷色写实')).toBe(true);
  });

  it('同一个槽位再选是替换而不是追加', () => {
    const image = node('i', 'image', { styleSlots: { visual: 'visual-cyber' } });
    const swapped = { ...image, data: { ...image.data, styleSlots: { visual: 'visual-anime' } } };
    const blocks = composeParts({ template: 'x', node: swapped }).slice(1);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].label).toBe('日系赛璐璐');
  });

  it('认不出来的槽位 id 直接丢掉', () => {
    const image = node('i', 'image', { styleSlots: { visual: '不存在的预设', camera: 'visual-cyber' } });
    // 「不存在的预设」不是槽位预设 id，camera 里那个也不是 camera 槽的预设。
    expect(styleSlotsOf(image)).toEqual({ visual: '不存在的预设', camera: 'visual-cyber' });
    const blocks = composeParts({ template: 'x', node: image }).slice(1);
    expect(blocks).toHaveLength(0);
  });

  it('视频能力用视频专用写法', () => {
    const video = node('v', 'video', { styleSlots: { visual: 'visual-ink' } });
    const image = composeParts({ template: 'x', node: video, capability: 'video.generate' })[1];
    const still = composeParts({ template: 'x', node: video, capability: 'image.generate' })[1];
    expect(image.text).toContain('水墨动画');
    expect(still.text).toContain('中国水墨画风');
  });

  it('负向约束：节点自己的在前，项目通用的在后', () => {
    const guide = packGuide();
    const image = node('i', 'image', { negative: '文字、水印' });
    expect(composedNegative(image, guide)).toBe('文字、水印，卡通感、畸形手指、文字水印、过曝皮肤');
    // 没选风格包的项目不追加项目负向。
    expect(composedNegative(image, emptyStyleGuide())).toBe('文字、水印');
  });

  it('节点负向与项目负向重复的条目只留一次', () => {
    const pack = findStylePack('pack-ink')!;
    const guide = { ...emptyStyleGuide(), ...pack.guide, presetId: pack.id, version: 1 };
    const image = node('i', 'image', { negative: '文字、水印' });
    // 项目负向里也有「文字」「水印」：重复两遍等于既占字数又让模型以为强调了两次。
    const text = composedNegative(image, guide);
    expect(text.match(/文字/g)?.length).toBe(1);
    expect(text.match(/水印/g)?.length).toBe(1);
    // 项目负向里项目独有的那几条照旧留着。
    expect(text).toContain('印章');
    expect(text).toContain('塑料感高饱和');
  });

  it('字面包含但语义更具体的条目不会被丢掉', () => {
    const guide = packGuide();
    const image = node('i', 'image', { negative: '文字、水印' });
    // 项目负向里的「文字水印」比节点那两条更具体，不能因为字面上包含「文字」就丢。
    expect(composedNegative(image, guide)).toContain('文字水印');
  });

  it('上游负向与项目负向重复时也只留一次', () => {
    const guide = packGuide();
    const image = node('i', 'image');
    const text = composedNegative(image, guide, ['卡通感、过曝皮肤']);
    expect(text.match(/卡通感/g)?.length).toBe(1);
    expect(text.match(/过曝皮肤/g)?.length).toBe(1);
  });

  it('去重时不动用户写的格式', () => {
    const guide = packGuide();
    const image = node('i', 'image', { negative: '红色汽车，避免出现字幕' });
    // 一条都没重复时原文保留：用户的措辞不该被改写。
    expect(composedNegative(image, guide)).toContain('红色汽车，避免出现字幕');
  });

  it('拼装顺序：正文 → 项目风格 → 节点槽位 → 节点规范', () => {
    const guide = packGuide();
    const image = node('i', 'image', { styleSlots: { visual: 'visual-cyber' } });
    const parts = composeParts({
      template: '雨夜街头',
      instruction: '（某节点规范）',
      node: image,
      styleGuide: guide,
    });
    expect(parts.map((part) => part.label)).toEqual(['提示词', '项目风格', '赛博朋克', '规范']);
    const snapshot = compileParts(parts, { variables: {}, styleGuide: guide });
    // 节点选了画面风格，项目的画面风格让位给节点（两套画风不能同时出现）。
    expect(snapshot.text).toBe('雨夜街头\n\n（项目风格）\n题材：都市现实题材短剧\n色彩：冷青与暖琥珀对撞，暗部保留细节\n镜头：手持跟拍与缓慢推镜，手持感轻微\n时代：当代\n必须：人物五官稳定，服装符合剧情阶段，竖屏主体居中安全区\n\n赛博朋克视觉，霓虹冷紫与青蓝对撞，湿滑地面反光，高密度招牌光污染\n\n（某节点规范）');
  });

  it('锁定后不再追加风格与规范', () => {
    const guide = packGuide();
    const image = node('i', 'image', { styleSlots: { visual: 'visual-cyber' } });
    const parts = composeParts({ template: '雨夜街头', instruction: '（规范）', node: image, styleGuide: guide });
    const snapshot = compileParts(parts, { variables: {}, styleGuide: guide, lockedText: '冻结的提示词' });
    expect(snapshot.text).toBe('冻结的提示词');
    expect(snapshot.locked).toBe(true);
  });

  it('正文里的变量照常解析', () => {
    const parts = composeParts({ template: '氛围：{{prompt}}', node: node('i', 'image') });
    const snapshot = compileParts(parts, { variables: { prompt: '压抑' } });
    expect(snapshot.text).toBe('氛围：压抑');
  });
});
