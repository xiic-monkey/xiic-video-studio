/**
 * 题材预设（theme 槽位）。
 *
 * 题材回答的是「这是哪个故事世界的镜头」，是所有槽位里最靠内容的一层。
 * 槽内互斥：一个节点只能选一个题材，西方奇幻和赛博朋克同时出现是自相矛盾的。
 *
 * fragment 写法约定：直接拼进中文提示词的视觉描述片段，不是标签名也不是解释。
 * 写法上写具体物件、材质与光（写魔法阵、羊皮纸、道袍、霓虹反光这类能画出来的东西），
 * 用顿号或逗号分隔，30–55 个汉字，不写句号、不写引号。
 * 纯静态描述的题材另给 byCapability['video.generate']，改成能被镜头运动带动的写法。
 */

import type { SlotPreset } from '../presetTypes';

export const THEME_PRESETS: SlotPreset[] = [
  // ── 奇幻神话 ─────────────────────────────────────────────
  {
    id: 'theme-western-fantasy',
    label: '西方奇幻',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '中世纪石砌城堡与尖塔，羊皮纸卷轴摊在橡木长桌，地面嵌着微光魔法阵，骑士身着羽饰盔甲',
  },
  {
    id: 'theme-eastern-fantasy',
    label: '东方奇幻',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '悬空玉石楼阁藏于云海，檐角挂青铜铃与红灯笼，墙上贴满朱砂符箓，巨兽骨架撑起石门',
  },
  {
    id: 'theme-western-fantasy-epic',
    label: '西方奇幻史诗',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '大陆战场的黑铁王旗在雷云下翻卷，成排重甲军团举着长枪与圣徽，焦土上插满断裂的旗帜',
    byCapability: {
      'video.generate': '黑铁王旗在雷云下翻卷，重甲军团举枪缓步推进，长枪与圣徽随步伐起伏，焦土上残旗接连倒下',
    },
  },
  {
    id: 'theme-fantasy-adventure',
    label: '奇幻冒险',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '地下石砌迷宫里点着松脂火把，宝箱半开露出金币与宝石，墙上刻着褪色符文，探险者背着长剑',
    byCapability: {
      'video.generate': '镜头缓缓推过地下石砌迷宫，松脂火把摇晃，墙上符文随之明灭，宝箱金光随光线移动',
    },
  },
  {
    id: 'theme-dark-fantasy',
    label: '暗黑奇幻',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '血月下的哥特废墟教堂，断裂彩窗漏下暗红光线，鸦群停在无字墓碑上，地面积着灰白尘土',
    byCapability: {
      'video.generate': '血月压在哥特废墟教堂上方，镜头缓慢横移，断裂彩窗投下流动暗红光斑，鸦群扑翅飞散',
    },
  },
  {
    id: 'theme-elven-forest',
    label: '精灵森林奇幻',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '遮天巨树的树冠漏下碎金光斑，垂挂藤蔓与发光菌菇，精灵披风垂落苔藓长阶，箭袋与长弓',
    byCapability: {
      'video.generate': '镜头穿过遮天巨树的树冠，碎金光斑随之晃动，发光菌菇明暗呼吸，藤蔓随风轻摆',
    },
  },
  {
    id: 'theme-mythic-epic',
    label: '神话史诗',
    slot: 'theme',
    group: '奇幻神话',
    fragment: '云海之上的神庙阶梯直通苍穹，玄武岩巨像持雷神之锤守卫殿门，金色铠甲与雷霆在穹顶交汇',
    byCapability: {
      'video.generate': '镜头沿云海之上的神庙阶梯缓缓上升，殿门前的玄武岩巨像撼动，雷电在穹顶滚动炸开',
    },
  },

  // ── 仙侠武侠 ─────────────────────────────────────────────
  {
    id: 'theme-oriental-xianxia',
    label: '东方仙侠',
    slot: 'theme',
    group: '仙侠武侠',
    fragment: '青白色道袍与束发玉冠，掌中灵光凝成剑芒，身后云雾剑阵缓缓旋转，脚下悬着发光符箓',
    byCapability: {
      'video.generate': '青白道袍猎猎作响，掌心灵光凝成剑芒升起，云雾剑阵在身后缓缓旋转，脚下符箓依次点亮',
    },
  },
  {
    id: 'theme-cultivation',
    label: '修仙',
    slot: 'theme',
    group: '仙侠武侠',
    fragment: '素白内衫外罩广袖道袍，腰悬青玉佩与储物袋，掌心托着温润丹药，灵气化成细雾绕身',
    byCapability: {
      'video.generate': '广袖道袍随动作展开，青玉佩在腰间轻晃，掌心丹药泛起微光，细雾状灵气绕身缓缓上升',
    },
  },
  {
    id: 'theme-wuxia',
    label: '仙侠武侠',
    slot: 'theme',
    group: '仙侠武侠',
    fragment: '劲装束袖与皮革护腕，长剑出鞘带起凌厉剑风，客栈二楼木栏与酒旗，山道碎石飞溅',
    byCapability: {
      'video.generate': '劲装束袖，皮革护腕绷紧，长剑出鞘划出凌厉剑风，客栈酒旗翻卷，山道碎石被脚步震起',
    },
  },
  {
    id: 'theme-yokai-strange',
    label: '妖怪志怪',
    slot: 'theme',
    group: '仙侠武侠',
    fragment: '雨夜町屋挂满白纸灯笼，屋檐吊着褪色符纸，狐形影子掠过青苔石阶，纸扎人偶立在角落',
    byCapability: {
      'video.generate': '雨夜町屋的白纸灯笼摇晃滴水，镜头跟进石阶，狐形影子从青苔上掠过，檐下符纸被风吹起',
    },
  },

  // ── 科幻 ────────────────────────────────────────────────
  {
    id: 'theme-cyberpunk',
    label: '赛博朋克都市',
    slot: 'theme',
    group: '科幻',
    fragment: '雨夜高架桥下的狭窄街巷，全息广告牌叠成光墙，湿地面映着粉紫与青蓝霓虹，电缆缠满墙面',
    byCapability: {
      'video.generate': '镜头贴着雨夜高架桥下的街巷前行，全息广告牌滚动闪烁，粉紫青蓝霓虹在积水里被踩碎',
    },
  },
  {
    id: 'theme-steampunk',
    label: '蒸汽朋克 / 蒸汽奇幻',
    slot: 'theme',
    group: '科幻',
    fragment: '铆钉铜管与黄铜压力表盘绕满蒸汽机械，飞艇悬在灰云下，齿轮与传送带咬合转动，煤烟笼罩街口',
    byCapability: {
      'video.generate': '铆钉铜管冒出蒸汽，黄铜表盘指针跳动，齿轮与传送带咬合转动，灰云下的飞艇缓缓驶过',
    },
  },
  {
    id: 'theme-space-opera',
    label: '太空歌剧',
    slot: 'theme',
    group: '科幻',
    fragment: '巨型星舰船体掠过星云，舷窗外是行星环与远处恒星，舱内金属走廊亮着冷白导引灯，制服领口别着徽章',
    byCapability: {
      'video.generate': '镜头沿星舰金属走廊滑行，冷白导引灯逐盏亮起，舷窗外行星环缓缓移动，舰体掠过星云',
    },
  },
  {
    id: 'theme-mecha',
    label: '机甲',
    slot: 'theme',
    group: '科幻',
    fragment: '十几米高的人形机甲蹲在起降坪，液压关节外露，装甲板缝隙透出蓝光，地面被压出裂纹',
    byCapability: {
      'video.generate': '十几米高的人形机甲缓缓起身，液压关节咔咔推出，装甲缝隙蓝光明灭，起降坪地面被踏裂',
    },
  },
  {
    id: 'theme-near-future-scifi',
    label: '科幻近未来',
    slot: 'theme',
    group: '科幻',
    fragment: '玻璃幕墙写字楼与自动通勤轨道，桌面投影半透明界面，无人机沿固定航线飞行，街道整洁明亮',
    byCapability: {
      'video.generate': '镜头掠过玻璃幕墙写字楼，自动通勤轨道无声滑行，半透明界面浮起淡光，无人机沿航线掠过',
    },
  },
  {
    id: 'theme-cyber-oriental',
    label: '东方赛博',
    slot: 'theme',
    group: '科幻',
    fragment: '飞檐斗拱之间悬着全息广告，汉字灯箱沿骑楼亮起，巷口停着带屏电动车，雨水落在金属瓦上',
  },

  // ── 末世灾难 ─────────────────────────────────────────────
  {
    id: 'theme-scifi-apocalypse',
    label: '科幻末世',
    slot: 'theme',
    group: '末世灾难',
    fragment: '被巨浪与尘霾掩埋的城市天际线，断裂高架横跨灰海，残存信号塔独自闪烁，地面覆着盐碱白霜',
  },
  {
    id: 'theme-zombie-apocalypse',
    label: '丧尸末日',
    slot: 'theme',
    group: '末世灾难',
    fragment: '锈蚀街口堆着废弃车辆，撕裂的警戒带被风卷起，墙面布满暗红手印，昏黄天光下尘雾弥漫',
    byCapability: {
      'video.generate': '镜头穿过锈蚀街口的废弃车辆堆，警戒带被风卷起，尘雾在昏黄天光里翻涌，暗红手印掠过墙面',
    },
  },
  {
    id: 'theme-wasteland',
    label: '废土',
    slot: 'theme',
    group: '末世灾难',
    fragment: '龟裂红土荒原上架着生锈输油管与风化石柱，远方沙暴像墙推进，破损公路一直伸到地平线',
    byCapability: {
      'video.generate': '镜头沿着龟裂红土荒原前进，生锈输油管吱呀作响，远方沙暴像墙压来，公路尽头没入沙尘',
    },
  },

  // ── 古装历史 ─────────────────────────────────────────────
  {
    id: 'theme-ancient-power',
    label: '古装权谋',
    slot: 'theme',
    group: '古装历史',
    fragment: '紫檀长案上摊着竹简与印玺，屏风绘山河图，铜灯与宫灯照亮深色帷幔，殿外立着执戟侍卫',
  },
  {
    id: 'theme-palace',
    label: '宫廷',
    slot: 'theme',
    group: '古装历史',
    fragment: '雕花藻井与朱红立柱撑起大殿，鎏金烛台列成长阶，嫔妃衣袖拖过金砖，绣帘后透出侧影',
    byCapability: {
      'video.generate': '镜头沿雕花藻井下的朱红立柱推进，鎏金烛台火焰摇动，嫔妃衣袖拖过金砖，绣帘后侧影微动',
    },
  },
  {
    id: 'theme-historical-era',
    label: '历史年代',
    slot: 'theme',
    group: '古装历史',
    fragment: '粗布长衫与发黄账册算盘，木构柜台后堆着货箱，青石板巷子连着布幌招子，日光斜切过屋檐',
  },

  // ── 都市现实 ─────────────────────────────────────────────
  {
    id: 'theme-republic-era',
    label: '民国',
    slot: 'theme',
    group: '都市现实',
    fragment: '长衫马褂与旗袍剪裁，皮箱与黄包车停在弄堂口，洋楼铁艺栏杆，煤油灯与电灯并存',
    byCapability: {
      'video.generate': '黄包车拉过弄堂口，长衫与旗袍衣角被风带起，煤油灯火苗晃动，远处洋楼电灯次第亮起',
    },
  },
  {
    id: 'theme-80s-hongkong',
    label: '八十年代港风 / 复古港味',
    slot: 'theme',
    group: '都市现实',
    fragment: '手写红纸招牌层层叠出，霓虹灯管烧出暖红光晕，旧木推车与汽水玻璃柜，湿滑路面映着斑驳灯影',
  },
  {
    id: 'theme-urban-life',
    label: '都市现实 / 职场',
    slot: 'theme',
    group: '都市现实',
    fragment: '写字楼玻璃工位与堆叠文件，冷白日光灯与百叶窗，手机屏幕亮在桌面，午后车流从窗外掠过',
  },
  {
    id: 'theme-campus-youth',
    label: '校园青春',
    slot: 'theme',
    group: '都市现实',
    fragment: '蓝白校服与帆布鞋，操场上旧单车排成一行，课桌刻满字迹与贴纸，午后教室窗光斜照进来',
    byCapability: {
      'video.generate': '镜头掠过操场上一排旧单车，风吹起蓝白校服衣角，课桌贴纸轻轻翘起，窗光在地面缓慢移动',
    },
  },
  {
    id: 'theme-healing-daily',
    label: '治愈日常',
    slot: 'theme',
    group: '都市现实',
    fragment: '原木餐桌与棉麻窗帘，窗台盆栽长出新芽，搪瓷杯冒着热气，斜阳在地板上慢慢移动',
    byCapability: {
      'video.generate': '镜头慢慢推近原木餐桌，搪瓷杯口的热气缓缓上升，窗帘被风轻轻吹动，斜阳在地板上移动',
    },
  },
  {
    id: 'theme-food',
    label: '美食',
    slot: 'theme',
    group: '都市现实',
    fragment: '铁锅冒热气的厨房，油花溅在灶台，旧瓷碗盛着热汤面，木案板上切好的葱姜蒜码放整齐',
    byCapability: {
      'video.generate': '铁锅里的油花炸开，热气腾起，旧瓷碗被端上木案板，汤面微微晃动，葱姜蒜的香味仿佛可见',
    },
  },

  // ── 悬疑恐怖 ─────────────────────────────────────────────
  {
    id: 'theme-horror',
    label: '恐怖惊悚',
    slot: 'theme',
    group: '悬疑恐怖',
    fragment: '废弃走廊只剩应急灯闪烁，墙皮剥落露出水泥，脚下积水映出歪斜影子，远处门缝透出微光',
    byCapability: {
      'video.generate': '镜头贴着废弃走廊推进，应急灯规律闪烁，脚下积水泛起涟漪，远处门缝的光忽明忽暗',
    },
  },
  {
    id: 'theme-noir-crime',
    label: '悬疑犯罪 / 黑白悬疑',
    slot: 'theme',
    group: '悬疑恐怖',
    fragment: '黑白高反差影像，雨水顺着霓虹招牌滴落，湿烟与百叶窗阴影割裂面孔，街角警灯扫过卷帘门',
    byCapability: {
      'video.generate': '黑白高反差画面中雨水顺着霓虹招牌滑落，警灯扫过卷帘门，百叶窗阴影从面孔上横移过去',
    },
  },
  {
    id: 'theme-mystery-room',
    label: '密室推理',
    slot: 'theme',
    group: '悬疑恐怖',
    fragment: '上锁的旧书房与拼合线索的地图，桌面散落钥匙与信封，壁炉余烬将熄，窗帘紧闭只留一线光',
  },
];
