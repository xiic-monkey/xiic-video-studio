/**
 * 风格预设的类型定义。
 *
 * 单独成文件是为了让数据文件（presets/*.ts）能引用类型，
 * 而不会和 stylePresets.ts 形成循环引用
 * （stylePresets.ts 要聚合这些数据文件）。
 */

/**
 * 节点级槽位。顺序即拼装顺序，越靠前越靠近提示词主体。
 *
 * 前两个槽位是内容层（讲的是「这是什么世界、这是什么地方」），
 * 后四个是形式层（讲的是「怎么看、怎么拍、什么手感」）。
 * 内容层写错整张图就废了，形式层写错只是味道不对 —— 所以顺序也按这个来。
 */
export type StyleSlot = 'theme' | 'scene' | 'visual' | 'lighting' | 'camera' | 'texture';

export const STYLE_SLOTS: Array<{ key: StyleSlot; label: string }> = [
  { key: 'theme', label: '题材' },
  { key: 'scene', label: '场景' },
  { key: 'visual', label: '画面风格' },
  { key: 'lighting', label: '光线氛围' },
  { key: 'camera', label: '镜头语言' },
  { key: 'texture', label: '质感材质' },
];

/** 负向预设：选中后直接填进节点的「负向提示」文本框，不占槽位。 */
export interface NegativePreset {
  id: string;
  label: string;
  text: string;
}

/**
 * 节点级槽位预设。
 *
 * fragment 是通用写法；byCapability 是按能力细分的写法（图片与视频对同一风格的
 * 描述确实不一样：视频要能被镜头运动带动，静态图不用）。
 * 取不到对应能力的写法时退回 fragment。
 */
export interface SlotPreset {
  id: string;
  label: string;
  slot: StyleSlot;
  group: string;
  fragment: string;
  byCapability?: Partial<Record<string, string>>;
}

/**
 * 项目级风格包。
 *
 * guide 的字段与 StyleGuide 一一对应：选中即整体覆盖项目的风格设置。
 */
export interface StylePack {
  id: string;
  label: string;
  group: string;
  line: string;
  guide: {
    genre: string;
    visualStyle: string;
    colorLanguage: string;
    cameraLanguage: string;
    era: string;
    constraints: string;
    negative: string;
  };
}
