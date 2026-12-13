import type { SlotPreset } from '../presetTypes';

/**
 * 光线氛围预设（lighting 槽位）。
 *
 * 只讲光：光源在哪、色温多冷多暖、硬还是柔、亮部暗部怎么落。
 * 不讲画风笔触（那是 visual 槽位），也不讲构图与镜头（那是 camera 槽位）。
 *
 * fragment 写法约定：直接拼进中文提示词的具象描述片段，
 * 顿号或逗号分隔，30–55 字，不写句号、不加引号、不作解释。
 * byCapability 是给视频能力用的变体：在 fragment 基础上加入运动与时间维度。
 */
export const LIGHTING_PRESETS: SlotPreset[] = [
  // ── 基础光线 ──────────────────────────────────────────
  {
    id: 'light-dusk',
    label: '黄昏逆光',
    slot: 'lighting',
    group: '光线',
    fragment: '黄昏逆光，低角度暖橙阳光勾出轮廓边缘，空气里有浮尘',
  },
  {
    id: 'light-night',
    label: '冷调夜色',
    slot: 'lighting',
    group: '光线',
    fragment: '冷调夜光，蓝青主色，路灯与窗光做点缀光源，暗部冷而不死黑',
  },
  {
    id: 'light-studio',
    label: '柔光棚拍',
    slot: 'lighting',
    group: '光线',
    fragment: '柔和均匀的棚拍布光，大型柔光箱，眼神光清晰，阴影过渡干净',
  },
  {
    id: 'light-neon',
    label: '霓虹反射',
    slot: 'lighting',
    group: '光线',
    fragment: '霓虹招牌做主光源，湿地反射粉紫与青色光斑，画面湿润有水汽',
  },
  {
    id: 'light-hard',
    label: '硬光高对比',
    slot: 'lighting',
    group: '光线',
    fragment: '强烈的直射硬光，高对比阴影，边缘锐利，暗部厚重',
  },

  // ── 自然光 ────────────────────────────────────────────
  {
    id: 'light-morning',
    label: '晨光',
    slot: 'lighting',
    group: '自然光',
    fragment: '清晨低角度阳光穿过薄雾，色温微暖偏柔，长长的投影落在地面，边缘泛着淡金',
    byCapability: {
      'video.generate':
        '清晨低角度阳光穿过薄雾，色温微暖偏柔，长长的投影随人物移动缓慢滑动，边缘泛着淡金',
    },
  },
  {
    id: 'light-noon',
    label: '正午顶光',
    slot: 'lighting',
    group: '自然光',
    fragment: '正午顶光垂直落下，影子短而硬，光比极大，高光锐利发白，暗部迅速收紧，地面发烫',
  },
  {
    id: 'light-overcast',
    label: '阴天散射光',
    slot: 'lighting',
    group: '自然光',
    fragment: '阴天散射光铺满整个画面，方向感极弱，阴影几乎消失，色彩平淡偏冷灰，白平衡略偏蓝',
  },
  {
    id: 'light-moon',
    label: '月光',
    slot: 'lighting',
    group: '自然光',
    fragment: '月光清冷泛蓝，亮度低而均匀，远景轮廓被银灰边缘勾出，暗部沉入深蓝，颗粒细弱',
    byCapability: {
      'video.generate':
        '月光清冷泛蓝，亮度低而均匀，远景轮廓被银灰边缘勾出，移动时暗部沉入深蓝',
    },
  },
  {
    id: 'light-starlight',
    label: '星空微光',
    slot: 'lighting',
    group: '自然光',
    fragment: '星空微光提供极弱环境亮度，几乎没有方向性，物体只剩轮廓与一点微弱高光',
  },
  {
    id: 'light-window',
    label: '柔和窗光',
    slot: 'lighting',
    group: '自然光',
    fragment: '柔和窗光从一侧斜射进来，大面积漫射，阴影边缘渐渐化开，皮肤受光平滑',
  },

  // ── 人造光 ────────────────────────────────────────────
  {
    id: 'light-candle',
    label: '烛光',
    slot: 'lighting',
    group: '人造光',
    fragment: '烛光近距离照明，暖橙色火焰微微晃动，明暗边界柔和，光线只覆盖近处一小圈',
    byCapability: {
      'video.generate':
        '烛光近距离照明，暖橙色火焰微微晃动，明暗边界柔和，人物转脸时光线只覆盖近处一小圈',
    },
  },
  {
    id: 'light-campfire',
    label: '篝火',
    slot: 'lighting',
    group: '人造光',
    fragment: '篝火从下方打光，橙红火光映在人脸与皮肤上，明灭跳动，边缘被热气扭曲',
  },
  {
    id: 'light-fire',
    label: '火焰光',
    slot: 'lighting',
    group: '人造光',
    fragment: '火焰与余烬的橙黄光，亮度不规则跳动，暗部仍被烤成暖红，阴影方向不断变化',
  },
  {
    id: 'light-car',
    label: '车内光',
    slot: 'lighting',
    group: '人造光',
    fragment: '车内光从车窗与仪表盘渗入，方向杂碎，仪表冷蓝与路灯暖黄交错，面部明暗不均',
    byCapability: {
      'video.generate':
        '车内光从车窗与仪表盘渗入，方向杂碎，仪表冷蓝与路灯暖黄交错，行进中面部明暗不断变化',
    },
  },
  {
    id: 'light-spot',
    label: '舞台追光',
    slot: 'lighting',
    group: '人造光',
    fragment: '舞台追光从上方精准打在一处，光锥内空气可见，主体周围迅速沉入黑暗',
  },

  // ── 特殊光 ────────────────────────────────────────────
  {
    id: 'light-volumetric',
    label: '体积光束',
    slot: 'lighting',
    group: '特殊光',
    fragment: '体积光束穿过缝隙与雾霭，光柱边缘清晰可见，尘埃在光柱中缓慢飞舞，空气有湿感',
    byCapability: {
      'video.generate':
        '体积光束穿过缝隙与雾霭，光柱边缘清晰可见，尘埃在光柱中缓慢飞舞，镜头移动时光柱扫过',
    },
  },
  {
    id: 'light-neon-mixed',
    label: '彩色霓虹混合',
    slot: 'lighting',
    group: '特殊光',
    fragment: '彩色霓虹混合光，洋红青蓝与暖黄交错，墙面与皮肤被染上多色，边缘光斑跳动',
    byCapability: {
      'video.generate':
        '彩色霓虹混合光，洋红青蓝与暖黄交错，墙面与皮肤被染上多色，移动时边缘光斑不断跳动',
    },
  },
  {
    id: 'light-underwater',
    label: '水下光',
    slot: 'lighting',
    group: '特殊光',
    fragment: '水下光从上方穿透，水面波纹折射成晃动的光斑，色彩被青绿吸收，远处逐渐变暗',
    byCapability: {
      'video.generate':
        '水下光从上方穿透，水面波纹折射成晃动的光斑，色彩被青绿吸收，下潜时远处逐渐变暗',
    },
  },
  {
    id: 'light-rim',
    label: '逆光轮廓光',
    slot: 'lighting',
    group: '特殊光',
    fragment: '逆光轮廓光从主体后方勾边，边缘亮成一条线，正面落入暗部，只有发丝透光',
  },
];
