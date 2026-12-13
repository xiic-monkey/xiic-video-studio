import type { SlotPreset } from '../presetTypes';

/**
 * 画面风格预设（visual 槽位）。
 *
 * 讲的是「怎么看这个画面」：画风、笔触、材质、配色倾向。
 * 不讲光源（那是 lighting 槽位），也不讲构图与镜头（那是 camera 槽位）。
 *
 * fragment 写法约定：直接拼进中文提示词的具象描述片段，
 * 顿号或逗号分隔，30–55 字，不写句号、不加引号、不作解释。
 * byCapability 是给视频能力用的变体：在 fragment 基础上加入运动与时间维度。
 */
export const VISUAL_PRESETS: SlotPreset[] = [
  // ── 国风 ──────────────────────────────────────────────
  {
    id: 'visual-ink',
    label: '国风水墨',
    slot: 'visual',
    group: '国风',
    fragment: '中国水墨画风，生宣纸质感，墨分五色由焦到清，飞白与洇墨边缘，大面积留白',
    byCapability: {
      'video.generate': '中国水墨动画风格，生宣纸质感与墨色晕染，缓速运镜保持水墨留白与笔触节奏',
    },
  },
  {
    id: 'visual-dunhuang',
    label: '敦煌壁画',
    slot: 'visual',
    group: '国风',
    fragment: '敦煌壁画风格，土红与石青石绿矿物颜料，金线勾描轮廓，剥落斑驳的壁画肌理',
  },
  {
    id: 'visual-gongbi',
    label: '工笔花鸟',
    slot: 'visual',
    group: '国风',
    fragment: '宋代工笔花鸟，绢本细笔设色，三矾九染的半透明层次，丝毛一根根劈出',
  },
  {
    id: 'visual-realistic-guofeng',
    label: '写实国风',
    slot: 'visual',
    group: '国风',
    fragment: '写实国风人物摄影，绢本与宣纸质感，低饱和青灰与赭石配色，真实皮肤与衣料细节',
    byCapability: {
      'video.generate':
        '写实国风人物画面，绢本与宣纸质感，低饱和青灰与赭石配色，人物走动时衣料自然垂落，肤色细节稳定',
    },
  },
  {
    id: 'visual-feitian',
    label: '敦煌飞天工笔',
    slot: 'visual',
    group: '国风',
    fragment: '敦煌飞天工笔重彩，土红与石青矿物色层分明，飘带线条流畅连绵，背景大量留白',
  },
  {
    id: 'visual-qinglu',
    label: '宋画青绿山水',
    slot: 'visual',
    group: '国风',
    fragment: '宋画青绿山水，石青石绿分染层叠，金线勾勒山石皴法，绢面陈旧发暗，构图疏朗',
  },
  {
    id: 'visual-cyber-sino',
    label: '赛博国风',
    slot: 'visual',
    group: '国风',
    fragment: '赛博国风，汉字霓虹招牌嵌在飞檐斗拱之间，冷紫与青蓝对撞，榫卯结构反射数据光线',
    byCapability: {
      'video.generate':
        '赛博国风，汉字霓虹招牌在飞檐斗拱之间持续闪烁，冷紫与青蓝对撞，镜头掠过时反射的数据光线流动',
    },
  },

  // ── 奇幻 ──────────────────────────────────────────────
  {
    id: 'visual-western-fantasy',
    label: '西方奇幻厚涂',
    slot: 'visual',
    group: '奇幻',
    fragment: '西方奇幻厚涂插画，笔触堆叠出体积感，金属铠甲与魔法符文细节，暗金与酒红色调',
  },
  {
    id: 'visual-concept-art',
    label: '概念原画',
    slot: 'visual',
    group: '奇幻',
    fragment: '概念原画，大笔触铺底色加细线勾勒，虚构生物结构清晰，奇幻道具功能可读，冷暖强对比',
  },
  {
    id: 'visual-gothic',
    label: '暗黑哥特',
    slot: 'visual',
    group: '奇幻',
    fragment: '暗黑哥特视觉，黑灰冷调配暗紫点缀，尖拱与繁复花纹，烛照阴影拉长，皮肤苍白带冷调',
  },

  // ── 科幻 ──────────────────────────────────────────────
  {
    id: 'visual-cyber',
    label: '赛博朋克',
    slot: 'visual',
    group: '科幻',
    fragment: '赛博朋克视觉，霓虹冷紫与青蓝对撞，湿滑地面反光，高密度招牌光污染',
  },
  {
    id: 'visual-waste',
    label: '废土风',
    slot: 'visual',
    group: '科幻',
    fragment: '废土风，锈蚀金属与干裂沙土，橙褐与灰黄低饱和，风沙颗粒弥漫，残骸与旧管道堆积',
  },
  {
    id: 'visual-mecha',
    label: '机甲硬表面',
    slot: 'visual',
    group: '科幻',
    fragment: '机甲硬表面，哑光装甲板与外露液压结构，锐利边缘与警告涂装，灰白配警示橙，工业接缝清晰',
    byCapability: {
      'video.generate':
        '机甲硬表面，哑光装甲板与外露液压结构，锐利边缘与警告涂装，灰白配警示橙，关节随动作展开',
    },
  },
  {
    id: 'visual-hologram',
    label: '全息霓虹',
    slot: 'visual',
    group: '科幻',
    fragment: '全息霓虹界面，半透明光板悬浮，显示网格与数据流，青洋红辉光，光晕有轻微色散',
    byCapability: {
      'video.generate':
        '全息霓虹界面，半透明光板悬浮，显示网格与数据流，青洋红辉光，面板随操作不断刷新重绘',
    },
  },

  // ── 写实 ──────────────────────────────────────────────
  {
    id: 'visual-photo',
    label: '写实电影',
    slot: 'visual',
    group: '写实',
    fragment: '电影级写实摄影，真实皮肤纹理与毛孔，低对比暗部保留细节，35mm 胶片颗粒',
    byCapability: {
      'video.generate': '电影级写实画面，真实皮肤纹理与自然光衰减，35mm 胶片颗粒，运动中保持真实材质',
    },
  },
  {
    id: 'visual-oil',
    label: '古典油画',
    slot: 'visual',
    group: '写实',
    fragment: '古典油画质感，厚涂笔触与可见颜料堆叠，暖调金棕，暗部通透不发闷',
  },
  {
    id: 'visual-documentary',
    label: '纪录片写实',
    slot: 'visual',
    group: '写实',
    fragment: '纪录片写实，自然抓拍感，轻微颗粒与自然肤色，低对比中性色彩，背景环境保留生活细节',
  },
  {
    id: 'visual-hkfilm',
    label: '复古港片胶片',
    slot: 'visual',
    group: '写实',
    fragment: '复古港片胶片，卤味暖黄与霓虹红交织，胶片颗粒明显，高光轻微溢出，街景招牌密布',
  },
  {
    id: 'visual-fashion',
    label: '时尚大片',
    slot: 'visual',
    group: '写实',
    fragment: '时尚大片质感，高级时装杂志画面，绸缎与缎面反光，妆发精致，低饱和米白与高级灰配色',
  },

  // ── 动画 ──────────────────────────────────────────────
  {
    id: 'visual-anime',
    label: '日系赛璐璐',
    slot: 'visual',
    group: '动画',
    fragment: '日系赛璐璐动画风格，干净平涂色块，明确黑线描边，眼睛有明显高光',
  },
  {
    id: 'visual-3d',
    label: '3D 动画',
    slot: 'visual',
    group: '动画',
    fragment: '皮克斯风格三维动画，造型圆润柔和，皮肤次表面散射，明亮通透布光，电影级渲染',
  },
  {
    id: 'visual-cartoon',
    label: '美式卡通',
    slot: 'visual',
    group: '动画',
    fragment: '美式卡通，粗黑描边轮廓，厚涂平涂色块，造型夸张圆润，阴影用硬边色块，高饱和配色',
    byCapability: {
      'video.generate':
        '美式卡通，粗黑描边轮廓，厚涂平涂色块，造型夸张圆润，动作夸张有力，阴影用硬边色块跳动',
    },
  },
  {
    id: 'visual-clay',
    label: '黏土定格',
    slot: 'visual',
    group: '动画',
    fragment: '黏土定格动画，手捏黏土造型带指纹压痕，微缩布景，饱和色块，抽帧的手感',
  },

  // ── 插画 ──────────────────────────────────────────────
  {
    id: 'visual-watercolor',
    label: '水彩手绘',
    slot: 'visual',
    group: '插画',
    fragment: '水彩手绘插画，纸张水痕与颜料沉淀，透明叠色，边缘柔化，留白呼吸感',
  },
  {
    id: 'visual-flat',
    label: '扁平矢量',
    slot: 'visual',
    group: '插画',
    fragment: '扁平矢量插画，纯色块填充无渐变，粗描边，几何化造型，配色明快干净，背景留白',
  },

  // ── 恐怖 ──────────────────────────────────────────────
  {
    id: 'visual-horror',
    label: '恐怖写实',
    slot: 'visual',
    group: '恐怖',
    fragment: '恐怖写实，暗青与病态黄绿配色，阴影深处看不见细节，墙面潮湿渗水，颗粒噪点偏重',
    byCapability: {
      'video.generate':
        '恐怖写实，暗青与病态黄绿配色，阴影深处看不见细节，墙面潮湿渗水，缓慢推进中颗粒噪点加重',
    },
  },
];
