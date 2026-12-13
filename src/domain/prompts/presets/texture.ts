/**
 * 质感材质预设（texture 槽位）。
 *
 * 只讲表面材质与成像质感，不讲构图与镜头运动，
 * 构图和运动分别由 camera 槽位负责。
 *
 * fragment 是直接拼进中文提示词的画面描述片段，
 * 用顿号逗号分隔的具象元素，控制在 30–55 字，不要句号结尾。
 *
 * byCapability['video.generate'] 在 fragment 基础上补时间与动态维度，
 * 让材质在运动中能被看见变化；没有对应能力的写法时退回 fragment。
 */

import type { SlotPreset } from '../presetTypes';

export const TEXTURE_PRESETS: SlotPreset[] = [
  // ── 质感 ──────────────────────────────────────────────────
  {
    id: 'tex-film',
    label: '胶片颗粒',
    slot: 'texture',
    group: '质感',
    fragment: '柯达 Portra 400 胶片质感，细腻颗粒与柔和肤色，边缘轻微暗角',
  },
  {
    id: 'tex-skin',
    label: '细腻皮肤',
    slot: 'texture',
    group: '质感',
    fragment: '真实细腻的皮肤纹理与毛孔细节，干净通透不磨皮',
  },
  {
    id: 'tex-worn',
    label: '粗粝做旧',
    slot: 'texture',
    group: '质感',
    fragment: '粗粝做旧质感，磨损划痕与浮灰，材质带使用痕迹',
  },
  {
    id: 'tex-clean',
    label: '干净数字',
    slot: 'texture',
    group: '质感',
    fragment: '干净数字渲染，画面锐利通透，色彩准确无颗粒',
  },

  // ── 胶片 ──────────────────────────────────────────────────
  {
    id: 'tex-hd-scan',
    label: '高清胶片扫描',
    slot: 'texture',
    group: '胶片',
    fragment: '高分辨率胶片扫描质感，保留银盐颗粒与轻微划痕，肤色层次丰富而通透',
    byCapability: {
      'video.generate': '高分辨率胶片扫描质感，颗粒与划痕随镜头推近逐渐放大显现，划痕在画面中缓慢漂移',
    },
  },
  {
    id: 'tex-light-leak',
    label: '胶片漏光',
    slot: 'texture',
    group: '胶片',
    fragment: '胶片漏光效果，画面边缘渗入橙红光斑与彩虹条纹，暗部泛出油彩色晕光',
    byCapability: {
      'video.generate': '胶片漏光效果，橙红光斑与彩虹条纹在画面边缘缓慢漂移，暗部油彩色晕随曝光起伏',
    },
  },

  // ── 材质 ──────────────────────────────────────────────────
  {
    id: 'tex-metal-oxidation',
    label: '金属氧化',
    slot: 'texture',
    group: '材质',
    fragment: '金属氧化质感，表面浮起铜绿与锈斑，斑驳分布不均露出底材本色与油亮反光',
    byCapability: {
      'video.generate': '金属氧化质感，锈斑与铜绿随时间缓慢蔓延加深，氧化层纹理逐渐浮现出来',
    },
  },
  {
    id: 'tex-silk',
    label: '丝绸光泽',
    slot: 'texture',
    group: '材质',
    fragment: '真丝缎面质感，光泽随曲面流动，织纹细密清晰，垂坠形成柔和自然褶皱与柔和阴影',
    byCapability: {
      'video.generate': '真丝缎面质感，光泽随角色动作在布面上流动，垂坠褶皱在运动中缓慢起伏',
    },
  },
  {
    id: 'tex-water-drop',
    label: '湿润水珠',
    slot: 'texture',
    group: '材质',
    fragment: '表面覆盖一层凝结水珠，珠面折射高光，水痕沿弧面缓慢滑落留下湿润轨迹',
    byCapability: {
      'video.generate': '表面凝结水珠随时间缓缓滑落并汇成细流，珠面折射高光随水滴移动不断变化位置',
    },
  },
  {
    id: 'tex-fabric',
    label: '织物质感',
    slot: 'texture',
    group: '材质',
    fragment: '织物编织纹理清晰可见，纤维交错排列，纱线毛边与织纹起伏细节丰富立体',
    byCapability: {
      'video.generate': '织物编织纹理清晰可见，纤维在动作拉扯下轻微拉伸变形，褶皱处织纹随受力收放',
    },
  },
  {
    id: 'tex-ceramic',
    label: '陶瓷釉面',
    slot: 'texture',
    group: '材质',
    fragment: '陶瓷釉面质感，表层光泽温润带细微开片纹路，边缘釉厚积成浅色流淌痕',
  },
  {
    id: 'tex-brushed-metal',
    label: '金属拉丝',
    slot: 'texture',
    group: '材质',
    fragment: '金属拉丝表面，纹理呈细密平行走向，反光被拉成长条连贯的高光带状感',
  },
  {
    id: 'tex-stone-wall',
    label: '粗糙石墙',
    slot: 'texture',
    group: '材质',
    fragment: '粗糙石墙质感，表面坑洼凹凸布满凿痕，灰浆脱落露出斑驳石块本色与裂纹',
  },

  // ── 纸墨 ──────────────────────────────────────────────────
  {
    id: 'tex-paper-photo',
    label: '纸质老照片',
    slot: 'texture',
    group: '纸墨',
    fragment: '泛黄旧照片质感，纸张纤维与折痕清晰，边角微微卷曲，色彩褪成淡褐暖调',
  },
  {
    id: 'tex-ink-paper',
    label: '水墨纸纹',
    slot: 'texture',
    group: '纸墨',
    fragment: '宣纸纤维纹理清晰，吸墨边缘自然洇散，墨色浓淡分层并留有飞白笔痕感',
    byCapability: {
      'video.generate': '宣纸纤维纹理清晰，吸墨边缘在时间推移中持续洇散扩大，墨色边界缓慢晕开',
    },
  },

  // ── 数字 ──────────────────────────────────────────────────
  {
    id: 'tex-neon-plastic',
    label: '霓虹塑料感',
    slot: 'texture',
    group: '数字',
    fragment: '塑料玩具质感，高饱和哑光表面带细微模具纹路，边缘反光泛出塑料光泽',
  },
];
