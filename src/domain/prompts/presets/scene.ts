/**
 * 「场景」槽位预设。
 *
 * 场景回答的是「这一镜发生在什么地方」，和题材（世界观规则）分工不同：
 * 题材定世界怎么运转，场景定这一镜具体在哪片空间里。
 * 场景之间互斥，一个节点只选一个。
 *
 * fragment 写法约定：直接拼进中文提示词的场景画面描述，不是地点名也不加「场景：」前缀。
 * 用顿号或逗号串起具体物件、地面材质、背景层次和光线来源，长度 30–55 汉字，句末不加句号。
 *
 * byCapability['video.generate']：视频需要能被镜头运动带动的空间描述，
 * 在 fragment 的场景特征上补入运镜与时间维度；其余条目退回 fragment。
 */

import type { SlotPreset } from '../presetTypes';

export const SCENE_PRESETS: SlotPreset[] = [
  // ── 城市 ────────────────────────────────────────────────
  {
    id: 'scene-neon-street',
    label: '雨夜霓虹街巷',
    slot: 'scene',
    group: '城市',
    fragment: '雨夜湿沥青路面反着招牌霓虹，窄巷两侧堆着纸箱与外卖车，尽头路灯晕开一圈白光',
    byCapability: {
      'video.generate': '镜头沿雨夜街道缓慢横移，湿路面霓虹倒影被车灯划开，招牌在积水中晃动，远处巷口有伞影移动',
    },
  },
  {
    id: 'scene-subway-car',
    label: '地铁车厢',
    slot: 'scene',
    group: '城市',
    fragment: '地铁车厢内不锈钢扶手与环形吊环，蓝灰塑料座椅，窗外隧道灯带连成流动光点，地板有细纹',
    byCapability: {
      'video.generate': '车厢随列车晃动，人影在灯带下滑过，窗外隧道光点连成流线，扶手吊环轻晃',
    },
  },
  {
    id: 'scene-old-town',
    label: '老城区',
    slot: 'scene',
    group: '城市',
    fragment: '老城区窄巷灰砖墙面，木质门窗与褪色春联，墙根堆着煤炉与盆栽，晾衣绳横过头顶',
  },
  {
    id: 'scene-rooftop',
    label: '天台',
    slot: 'scene',
    group: '城市',
    fragment: '楼顶天台水泥女儿墙与晾晒被褥，脚下是纵横屋顶与水箱，天际线被高楼切碎，晚霞压在远处',
    byCapability: {
      'video.generate': '镜头从楼顶天台掠过，晾晒被褥被风吹动，远处天际线灯火明灭，云影快速滑过女儿墙',
    },
  },
  {
    id: 'scene-office-elevator',
    label: '写字楼电梯',
    slot: 'scene',
    group: '城市',
    fragment: '写字楼电梯内镜面不锈钢与胡桃木饰面，按钮面板排成竖列，数字屏显示楼层，顶部筒灯冷白',
  },
  {
    id: 'scene-convenience-store',
    label: '24小时便利店',
    slot: 'scene',
    group: '城市',
    fragment: '二十四小时便利店内白炽灯亮得发冷，货架排到天花板，冷柜玻璃映出关东煮蒸汽，收银台旁堆着纸箱',
    byCapability: {
      'video.generate': '推车穿过便利店货架，冷柜玻璃后蒸汽翻涌，收银灯光一闪，镜头贴近货架缓慢平移',
    },
  },
  {
    id: 'scene-street-market',
    label: '菜市场与街边摊',
    slot: 'scene',
    group: '城市',
    fragment: '菜市场与街边摊共用窄道，水泥地摊着泡沫箱与塑料袋，悬挂灯泡照亮肉案与青菜，蒸汽从汤桶升起',
    byCapability: {
      'video.generate': '镜头沿摊位缓慢横移，悬挂灯泡摇晃，肉案上水珠滴落，热气在灯下升腾，人影在窄道里穿行',
    },
  },
  {
    id: 'scene-rental-room',
    label: '城中村出租屋',
    slot: 'scene',
    group: '城市',
    fragment: '城中村出租屋一间半，墙面返潮起皮，单人床靠着窗，塑料桌上摆着泡面与充电宝，窗外是贴满小广告的墙',
  },

  // ── 自然 ────────────────────────────────────────────────
  {
    id: 'scene-mountain-forest',
    label: '山林深处',
    slot: 'scene',
    group: '自然',
    fragment: '山林深处混交林遮住天光，苔藓爬满腐木，雾在树根间流动，脚下落叶与断枝层层叠起，树冠缝隙漏下细光',
    byCapability: {
      'video.generate': '镜头缓慢穿过山林密林，树影在雾里摇动，光柱扫过苔藓腐木，脚下落叶被脚步翻起',
    },
  },
  {
    id: 'scene-snowfield',
    label: '雪原',
    slot: 'scene',
    group: '自然',
    fragment: '雪原一望无际的起伏雪脊，只有几株枯草刺出雪面，风卷起细雪横扫，地平线上是一线灰白的天',
    byCapability: {
      'video.generate': '低机位贴着雪原推进，细雪横扫镜头，枯草从雪中划过，地平线缓缓靠近',
    },
  },
  {
    id: 'scene-desert',
    label: '荒漠',
    slot: 'scene',
    group: '自然',
    fragment: '荒漠沙丘连绵起伏，风把表层吹成细纹，零星骆驼刺与风蚀岩柱立在远处，天空灰黄没有层次',
  },
  {
    id: 'scene-seaside',
    label: '海边',
    slot: 'scene',
    group: '自然',
    fragment: '海边礁石与沙滩交界，浪线反复舔湿深色沙面，远处防波堤与锈色渔船，浪花碎成白沫',
    byCapability: {
      'video.generate': '镜头沿海边礁石横移，浪线反复漫过沙面拍向镜头，白沫散开，渔船在远处轻轻摇晃',
    },
  },
  {
    id: 'scene-cliff',
    label: '悬崖',
    slot: 'scene',
    group: '自然',
    fragment: '悬崖边缘碎石松散，垂直崖壁纹理清晰，崖下是深不见底的云谷，鹰隼在气流里盘旋',
    byCapability: {
      'video.generate': '镜头贴着崖壁向下俯冲，碎石滚落坠入云谷，气流掀动衣角，鹰隼从画面边缘掠过',
    },
  },
  {
    id: 'scene-lakeshore',
    label: '湖边',
    slot: 'scene',
    group: '自然',
    fragment: '湖边浅水区漂着几片落叶，水面平静映出对岸柳树，碎石滩上放着半旧的竹椅，木栈道伸向远处',
  },
  {
    id: 'scene-rainforest',
    label: '雨林',
    slot: 'scene',
    group: '自然',
    fragment: '雨林树冠交叠成穹顶，粗大藤蔓垂到地面，阔叶滴水，腐殖土层松软，湿气在林间凝成白雾',
  },
  {
    id: 'scene-grassland',
    label: '草原',
    slot: 'scene',
    group: '自然',
    fragment: '草原草浪铺到天边，风过处草叶分成明暗两层，稀疏立着几株歪脖子树，远处有牛群剪影',
  },
  {
    id: 'scene-waterfall',
    label: '瀑布',
    slot: 'scene',
    group: '自然',
    fragment: '瀑布从青苔岩壁直落，水幕在谷底炸成白雾，观景栈道贴着岩壁，湿石上长着蕨类',
    byCapability: {
      'video.generate': '镜头沿水幕缓缓上摇，水雾扑满镜头，栈道栏杆被水打湿，水花在谷底持续炸开',
    },
  },

  // ── 室内 ────────────────────────────────────────────────
  {
    id: 'scene-cafe',
    label: '咖啡馆',
    slot: 'scene',
    group: '室内',
    fragment: '咖啡馆临窗卡座与原木长桌，玻璃杯与手冲器具摆在桌面，吧台挂满杯子，暖黄吊灯压低',
    byCapability: {
      'video.generate': '镜头贴着桌面滑过咖啡杯，杯口热气升起，吊灯反光在杯壁移动，窗外行人穿过玻璃',
    },
  },
  {
    id: 'scene-bedroom-study',
    label: '卧室书房',
    slot: 'scene',
    group: '室内',
    fragment: '卧室书房合一的小房间，靠墙一张单人床与旧书桌，桌面堆着书和台灯，窗台摆盆栽，地板有磨损',
  },
  {
    id: 'scene-interrogation-basement',
    label: '地下室审讯室',
    slot: 'scene',
    group: '室内',
    fragment: '地下室改的审讯室，水泥墙面渗着水痕，一盏吊灯压在小铁桌上，角落堆着纸箱，地面有拖拽的划痕',
  },
  {
    id: 'scene-abandoned-factory',
    label: '废弃工厂',
    slot: 'scene',
    group: '室内',
    fragment: '废弃工厂高挑厂房，钢梁裸露爬满锈迹，地面积着碎玻璃与油污，窗格破碎漏进光柱，机器残骸东倒西歪',
  },
  {
    id: 'scene-hospital-ward',
    label: '医院病房',
    slot: 'scene',
    group: '室内',
    fragment: '医院病房两张铁架床与浅绿墙裙，床头呼叫器与监护仪滴滴作响，窗帘半拉，地上铺着米色地胶',
    byCapability: {
      'video.generate': '镜头缓慢推过病床，监护仪曲线跳动，输液滴落，窗帘被空调风轻轻吹起',
    },
  },
  {
    id: 'scene-classroom',
    label: '教室',
    slot: 'scene',
    group: '室内',
    fragment: '教室成排旧课桌与粉笔黑板，窗边挂着褪色横幅，墙上贴满手抄报，午后光斜切过课桌，粉笔灰浮动',
    byCapability: {
      'video.generate': '镜头穿过课桌之间，光斑随窗帘晃动移过桌面，粉笔灰在光里浮动，黑板上的字被擦去',
    },
  },
  {
    id: 'scene-diner-bar',
    label: '餐吧',
    slot: 'scene',
    group: '室内',
    fragment: '餐吧靠墙一排高脚凳与吧台，酒瓶在灯下排成彩色横列，卡座里挂着串灯，角落有台老点唱机',
  },

  // ── 古代 ────────────────────────────────────────────────
  {
    id: 'scene-palace-hall',
    label: '宫殿大殿',
    slot: 'scene',
    group: '古代',
    fragment: '宫殿大殿立着朱红巨柱与蟠龙藻井，金漆地砖映出回廊，帘幔垂到地面，阶前铜炉还冒着一缕烟',
    byCapability: {
      'video.generate': '镜头沿大殿中轴缓慢推进，帘幔被穿堂风掀起，铜炉青烟盘旋，金漆地砖反光流动',
    },
  },
  {
    id: 'scene-inn-room',
    label: '客栈厢房',
    slot: 'scene',
    group: '古代',
    fragment: '客栈厢房木格窗与雕花隔扇，土炕铺着靛蓝粗布被，茶几上摆着油灯与粗瓷碗，墙上挂着斗笠',
  },
  {
    id: 'scene-bamboo-temple',
    label: '竹林山寺',
    slot: 'scene',
    group: '古代',
    fragment: '竹林山寺石阶穿过密竹，竹叶把天光筛成碎斑，山门半掩着黄铜香炉，屋檐挂着旧幡',
    byCapability: {
      'video.generate': '镜头穿行竹林山寺，竹叶拂过镜头，石阶上光斑晃动，山门在雾里渐显',
    },
  },
  {
    id: 'scene-ancient-battlefield',
    label: '古战场',
    slot: 'scene',
    group: '古代',
    fragment: '古战场焦土上插满折断的旗杆，锈蚀铠甲半埋在土里，远处残破城墙缺口露出天空，鸦群盘桓',
  },
  {
    id: 'scene-boudoir',
    label: '闺房',
    slot: 'scene',
    group: '古代',
    fragment: '闺房垂着绣花帐幔与纱帘，梳妆台上有铜镜与胭脂盒，雕花拔步床挂着鸳鸯绣帐，窗纱透进柔光',
  },

  // ── 未来异界 ──────────────────────────────────────────────
  {
    id: 'scene-wasteland-city',
    label: '荒星都市废墟',
    slot: 'scene',
    group: '未来异界',
    fragment: '荒废星球上的都市废墟，倾颓摩天楼骨架插进灰土，街道被沙层掩埋一半，残破广告牌露出半行字',
    byCapability: {
      'video.generate': '镜头越过沙层推入都市废墟，摩天楼骨架在灰土中立着，风卷沙粒横穿街道，广告牌摇晃',
    },
  },
  {
    id: 'scene-space-capsule',
    label: '太空舱内',
    slot: 'scene',
    group: '未来异界',
    fragment: '太空舱内弧形金属壁与固定把手，屏幕亮着绿蓝数据，透明舷窗外是星海，导管与线缆沿壁排布',
    byCapability: {
      'video.generate': '镜头在太空舱内缓慢环绕，屏幕数据滚动，星海在舷窗外缓慢旋转，指示灯依次闪烁',
    },
  },
  {
    id: 'scene-underground-ruins',
    label: '地下遗迹',
    slot: 'scene',
    group: '未来异界',
    fragment: '地下遗迹巨大的石砌穹顶，刻纹方砖与断裂石柱，青苔覆盖渗水痕迹，藤蔓从裂口垂下，幽蓝微光渗入',
  },
  {
    id: 'scene-cyber-plaza',
    label: '赛博广场',
    slot: 'scene',
    group: '未来异界',
    fragment: '赛博广场环形巨幕悬在头顶，全息广告与垂直光柱交错，地面镜面反射，飞行器在楼宇间穿梭',
    byCapability: {
      'video.generate': '镜头从赛博广场地面升起，巨幕广告切换，全息光柱扫过镜面地面，飞行器穿过画面',
    },
  },
  {
    id: 'scene-netherworld',
    label: '幽冥地府',
    slot: 'scene',
    group: '未来异界',
    fragment: '幽冥地府冥河上横着骨白石桥，彼岸雾气翻涌，暗红灯笼成排悬空，脚下黑水倒映远处闸门',
  },
];
