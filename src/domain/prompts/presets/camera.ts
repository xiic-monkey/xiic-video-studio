/**
 * 镜头语言预设（camera 槽位）。
 *
 * 只讲机位、焦段、构图和镜头运动，不讲光线与画风，
 * 光线和画风分别由 lighting / visual 槽位负责。
 *
 * fragment 是直接拼进中文提示词的画面描述片段，
 * 用顿号逗号分隔的具象元素，控制在 30–55 字，不要句号结尾。
 *
 * byCapability['video.generate'] 在 fragment 基础上补运动方式与时间维度，
 * 便于视频模型把镜头带动起来；没有对应能力的写法时退回 fragment。
 */

import type { SlotPreset } from '../presetTypes';

export const CAMERA_PRESETS: SlotPreset[] = [
  // ── 镜头 ──────────────────────────────────────────────────
  {
    id: 'cam-handheld',
    label: '手持跟拍',
    slot: 'camera',
    group: '镜头',
    fragment: '手持跟拍视角，35mm 镜头，轻微呼吸晃动，浅景深',
  },
  {
    id: 'cam-push',
    label: '缓慢推镜',
    slot: 'camera',
    group: '镜头',
    fragment: '镜头缓慢向前推进，85mm 长焦压缩空间，焦点落在主体面部',
  },
  {
    id: 'cam-static',
    label: '固定长镜',
    slot: 'camera',
    group: '镜头',
    fragment: '固定机位长镜头，画面稳定不晃动，中远景交代环境与人物关系',
  },
  {
    id: 'cam-low',
    label: '低角度仰拍',
    slot: 'camera',
    group: '镜头',
    fragment: '低机位仰拍，主体压在画面上方，透视夸张显得高大',
  },
  {
    id: 'cam-ots',
    label: '过肩视角',
    slot: 'camera',
    group: '镜头',
    fragment: '过肩视角，前景虚化的人物肩背入画，焦点落在对话主体',
  },

  // ── 机位角度 ──────────────────────────────────────────────
  {
    id: 'cam-aerial-top',
    label: '航拍俯视',
    slot: 'camera',
    group: '机位角度',
    fragment: '无人机高空俯拍全景，垂直俯角俯瞰地貌肌理，人物缩成地面细小剪影，纵深铺满全画面',
    byCapability: {
      'video.generate': '无人机高空俯拍，镜头缓慢升高并垂直下压，地面人物逐渐缩成剪影，纵深持续展开',
    },
  },
  {
    id: 'cam-dutch',
    label: '荷兰角倾斜',
    slot: 'camera',
    group: '机位角度',
    fragment: '画面整体倾斜约十五度，荷兰角构图压歪地平线，主体沿对角线斜向失衡',
  },
  {
    id: 'cam-pov',
    label: '主观视角',
    slot: 'camera',
    group: '机位角度',
    fragment: '主观视角镜头，第一人称视线高度，画面边缘带轻微鱼眼变形与呼吸感晃动',
    byCapability: {
      'video.generate': '主观视角跟随视线移动，镜头随步伐轻微颠簸，画面边缘鱼眼变形随动作持续发生变化',
    },
  },

  // ── 运镜运动 ──────────────────────────────────────────────
  {
    id: 'cam-orbit',
    label: '环绕跟拍',
    slot: 'camera',
    group: '运镜运动',
    fragment: '镜头绕人物环绕推移，24mm 广角保持人物居中，背景连续旋转拉开前后空间关系',
    byCapability: {
      'video.generate': '镜头绕人物持续环绕推移，24mm 广角始终锁定人物，背景在数秒内旋转一整圈',
    },
  },
  {
    id: 'cam-track',
    label: '轨道平移',
    slot: 'camera',
    group: '运镜运动',
    fragment: '镜头沿轨道水平平移，前景物体快速掠过形成遮挡遮掩，主体保持同一位置',
    byCapability: {
      'video.generate': '镜头沿轨道连续水平平移，前景物体快速掠过形成遮挡，主体在画面中位置保持不变',
    },
  },
  {
    id: 'cam-dolly-zoom',
    label: '希区柯克变焦',
    slot: 'camera',
    group: '运镜运动',
    fragment: '推轨伴随反向变焦，主体大小保持不变而背景剧烈压缩，空间产生强烈眩晕错觉',
    byCapability: {
      'video.generate': '推轨与变焦反向同步，两秒内完成一次，主体大小不变而背景被压缩拉扁',
    },
  },
  {
    id: 'cam-zoom-out',
    label: '快速变焦拉远',
    slot: 'camera',
    group: '运镜运动',
    fragment: '快速变焦拉远，焦距瞬间从长端缩到广角，主体急速变小并被周围环境吞没',
    byCapability: {
      'video.generate': '变焦在一秒内从长端急速拉远，主体迅速变小并被环境吞没，速度感强烈',
    },
  },
  {
    id: 'cam-shaky-doc',
    label: '手持晃动纪实',
    slot: 'camera',
    group: '运镜运动',
    fragment: '手持晃动纪实，机身无规律颤动与甩动，画面构图随时偏移失衡带临场感',
  },

  // ── 焦段景别 ──────────────────────────────────────────────
  {
    id: 'cam-fisheye',
    label: '鱼眼广角',
    slot: 'camera',
    group: '焦段景别',
    fragment: '鱼眼超广视野，边缘桶形弯曲拉伸，人物在中心略微膨胀变形，视野远大于常规镜头',
    byCapability: {
      'video.generate': '鱼眼视野随镜头移动产生边缘拉伸，人物在画面中心轻微膨胀，畸变连续变化',
    },
  },
  {
    id: 'cam-macro',
    label: '微距特写',
    slot: 'camera',
    group: '焦段景别',
    fragment: '微距镜头贴近拍摄，100mm 微距放大局部，浅景深下绒毛与纤维纹理纤毫毕现，背景彻底化开',
    byCapability: {
      'video.generate': '微距镜头极缓推近，焦点从纹理外沿缓缓落到主体中心，绒毛细节逐帧放大显现',
    },
  },
  {
    id: 'cam-extreme-closeup',
    label: '大特写面部',
    slot: 'camera',
    group: '焦段景别',
    fragment: '大特写面部填满画面，只留额头到下巴，双眼占据上半幅，皮肤纹理清晰可辨',
    byCapability: {
      'video.generate': '镜头在大特写面部上极缓推近，焦点锁住双眼，随呼吸轻微起伏，全程无剪切',
    },
  },
  {
    id: 'cam-detail',
    label: '特写局部',
    slot: 'camera',
    group: '焦段景别',
    fragment: '特写局部对准手部或物件要害，浅景深压掉背景，主体占据画面三分之二',
  },

  // ── 速度节奏 ──────────────────────────────────────────────
  {
    id: 'cam-slowmo',
    label: '慢动作升格',
    slot: 'camera',
    group: '速度节奏',
    fragment: '升格慢动作，帧率放慢到四分之一速度，微小动作与飞溅细节被逐帧拉长',
    byCapability: {
      'video.generate': '升格慢动作持续记录，帧率放慢四倍，飞溅与发丝在时间里被逐帧拉长缓慢飘落',
    },
  },
  {
    id: 'cam-stop-motion',
    label: '定格跳切',
    slot: 'camera',
    group: '速度节奏',
    fragment: '定格动画跳切，画面逐帧硬切，动作卡顿分段，背景与角色姿态完全静止不动',
    byCapability: {
      'video.generate': '定格动画逐帧跳切，每次切换都是硬切，动作卡顿分段推进，角色在静止帧里完全不动',
    },
  },
  {
    id: 'cam-focus-pull',
    label: '跟焦变焦',
    slot: 'camera',
    group: '速度节奏',
    fragment: '跟焦变焦，画面焦点从前景物体转移到背景主体，合焦过程过渡顺滑无跳变',
    byCapability: {
      'video.generate': '焦点在两秒内从前景物体平顺转移到背景主体，合焦过程连续平滑无跳变',
    },
  },
];
