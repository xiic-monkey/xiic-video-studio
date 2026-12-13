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

  it('节点选了题材时，项目题材不重复注入', () => {
    const guide = packGuide();
    const withTheme = node('i', 'image', { styleSlots: { theme: 'theme-western-fantasy' } });
    const parts = composeParts({ template: 'x', node: withTheme, styleGuide: guide });
    const project = parts.find((part) => part.label === '项目风格');
    expect(project?.text).not.toContain('题材：');
    // 其它项目字段照旧注入。
    expect(project?.text).toContain('画面风格：');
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
    expect(snapshot.text).toBe('雨夜街头\n\n（项目风格）\n题材：都市现实题材短剧\n画面风格：电影级写实摄影，真实皮肤纹理与毛孔，35mm 胶片颗粒\n色彩：冷青与暖琥珀对撞，暗部保留细节\n镜头：手持跟拍与缓慢推镜，手持感轻微\n时代：当代\n必须：人物五官稳定，服装符合剧情阶段，竖屏主体居中安全区\n\n赛博朋克视觉，霓虹冷紫与青蓝对撞，湿滑地面反光，高密度招牌光污染\n\n（某节点规范）');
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
