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
 * 题材族：判断「节点题材」与「项目风格」是不是同一个大类的依据。
 *
 * 题材之间不是两两不兼容的 —— 民国和八十年代港风放一起不打架，
 * 西方奇幻和赛博朋克放一起才叫打架。所以按大类分组，
 * 同一个大类的题材互相不提示冲突，跨大类才提示。
 *
 * 这份清单也是节点题材预设的 group 用的那套词，
 * 两边用同一套词，比较才有意义。
 */
export const GENRE_FAMILIES = [
  '奇幻神话',
  '仙侠武侠',
  '科幻',
  '末世灾难',
  '古装历史',
  '都市现实',
  '悬疑恐怖',
  '动画二次元',
  '写实生活',
] as const;

export type GenreFamily = (typeof GENRE_FAMILIES)[number];

/**
 * 题材中性族：属于画面/影像类型而不是具体题材的族。
 *
 * 这两族没有对应的节点题材预设（题材预设只覆盖另外 7 个族），
 * 若按大类硬比，选了任何题材都会跟这类项目风格包判成冲突。
 * 跟画面中性族同理：制作方式不跟题材打架。
 */
export const NEUTRAL_GENRE_FAMILIES = ['动画二次元', '写实生活'] as const;

/**
 * 画面族：判断「节点画面风格」与「项目画风」是不是一路的依据。
 *
 * 与题材族不同，画面族里有一部分是「制作方式」而不是「画什么」：
 * 写实与动画能跟任何画风搭（赛博朋克动画、水墨动画都是常见组合），
 * 这两个是中性族，跟它们不冲突。
 * 其余（国风 / 奇幻 / 科幻 / 恐怖 / 插画）是画风本身，两两之间才算冲突。
 *
 * 词表与节点画面风格预设的 group 用同一套词。
 */
export const VISUAL_FAMILIES = ['写实', '动画', '国风', '奇幻', '科幻', '恐怖', '插画'] as const;

/** 中性族：制作方式，跟任何画风都不冲突。 */
export const NEUTRAL_VISUAL_FAMILIES = ['写实', '动画'] as const;

export type VisualFamily = (typeof VISUAL_FAMILIES)[number];

/**
 * 项目级风格包。
 *
 * guide 的字段与 StyleGuide 一一对应：选中即整体覆盖项目的风格设置。
 *
 * family 是这个包所属的题材族（见 GENRE_FAMILIES），
 * 用来判断节点选的题材跟它是不是一路。
 */
export interface StylePack {
  id: string;
  label: string;
  group: string;
  family: GenreFamily;
  /** 这个包的画风属于哪一族（见 VISUAL_FAMILIES）。 */
  visualFamily: VisualFamily;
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
