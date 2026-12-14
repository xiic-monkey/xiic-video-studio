import type { NegativePreset } from '../presetTypes';

/**
 * 负向预设。
 *
 * 负向不占槽位：它不是「另一种风格」，而是「要排除的东西」。
 * 选中后直接填进节点的负向提示框，用户还能接着手改。
 */
export const NEGATIVE_PRESETS: NegativePreset[] = [
  { id: 'neg-text', label: '文字水印', text: '文字、水印、字幕、logo、签名、印章' },
  { id: 'neg-limb', label: '畸形肢体', text: '畸形手指、多余肢体、五官错位、面部扭曲、比例失调' },
  { id: 'neg-extra', label: '多余人物', text: '多余人物、路人入画、重复角色、镜中倒影穿帮' },
  { id: 'neg-expose', label: '曝光失控', text: '过曝、惨白、死黑、噪点、糊面、拖影' },
  { id: 'neg-blur', label: '低清模糊', text: '低分辨率、模糊、失焦、运动残影、马赛克' },
  { id: 'neg-plastic', label: '塑料质感', text: '塑料感、蜡像脸、过度磨皮、油腻高光、假人质感' },
  { id: 'neg-modern', label: '时代穿帮', text: '现代服饰、现代车辆、电子设备、塑料制品、玻璃幕墙' },
  { id: 'neg-anime', label: '写实穿帮', text: '卡通描边、动漫大眼、赛璐璐平涂、漫画网点' },
  { id: 'neg-extra-face', label: '重复五官', text: '双脸、多张脸、五官重影、脸部拼接、脖子扭曲' },
  { id: 'neg-crowd', label: '拥挤杂乱', text: '杂乱背景、拥挤人群、堆叠杂物、喧闹反射' },
  { id: 'neg-ugly', label: '审美崩坏', text: '审美粗糙、廉价影楼感、俗艳配色、构图杂乱、表情僵硬' },
  { id: 'neg-blood', label: '血腥猎奇', text: '血腥、内脏、伤口特写、断肢、恐怖惊悚' },
  { id: 'neg-artifact', label: '画质瑕疵', text: '压缩伪影、色彩断层、锯齿、涂抹感、过度锐化' },
  { id: 'neg-shadow', label: '脏光影', text: '硬边阴影、脏边、光晕溢出、死黑暗部、彩色溢色' },
  { id: 'neg-repeat', label: '重复穿帮', text: '重复窗户、重复花纹、镜像穿帮、双影、左右不一致' },
  { id: 'neg-scifi', label: '科幻穿帮', text: '飞船引擎、机甲关节、发光面板、悬浮界面、能量盾' },
  { id: 'neg-ancient', label: '古装穿帮', text: '现代拉链、塑料拉链、球鞋、手表、眼镜、羽绒服' },
  { id: 'neg-crop', label: '构图裁切', text: '主体出画、头顶被切、人物断肢、大面积空白、构图失衡' },
  { id: 'neg-express', label: '表情僵硬', text: '假笑、表情僵硬、眼神无光、嘴角下垂、面部无表情' },
];
