// 生成 50 张原生 RGBA 透明底全身战斗立绘任务（5 位主角朝右 + 45 名敌人朝左）
// 用法：node make_sprite_prompts.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const enemyDir = path.join(here, '..', '03_数据与原型', 'data', 'enemies');

const RGBA_PREFIX = 'This is an RGBA format image with transparency. ';
const RGBA_SUFFIX = ' 东方玄幻厚涂插画风格，电影感光影，完整全身入画不裁切头脚，主体居中，无地面阴影块，无文字，无边框。The image has an alpha channel and a transparent background.';

const HEROES = [
  {
    name: 'hero-sword',
    w: 768, h: 1024, seed: 6101,
    desc: '一位冷峻飘逸的东方剑修青年，身着月白与冰蓝镶银边长袍，长发以玉簪半束随风微扬，右手斜持一柄寒光流转的修长古剑，身旁悬浮两柄纤细冰蓝飞剑与凛冽剑气',
  },
  {
    name: 'hero-talisman',
    w: 768, h: 1024, seed: 6202,
    desc: '一位清丽绝伦、沉稳神秘的年轻东方女符修道姑，乌黑长发高挽道髻插素雅青玉发簪、眉心一点朱砂、戴青玉耳坠，身着月白与天青淡碧交领宽袖道袍、腰系青玉佩与金丝流苏，左手掐道诀、右手轻执一柄纤细桃木青铜法剑，周身环绕数张飘浮发光的淡金与青碧灵光符箓',
  },
  {
    name: 'hero-alchemy',
    w: 768, h: 1024, seed: 6103,
    desc: '一位温润狡黠的东方丹修术士，身着翠绿与琥珀金对襟长衫，腰悬玉质药葫芦与百宝囊，右手托举一尊微浮半空、缭绕翠烟与金光的青铜小丹炉',
  },
  {
    name: 'hero-body',
    w: 768, h: 1024, seed: 6104,
    desc: '一位雄健刚猛的东方体修武僧兼古武者，赤铜古铜色健硕上身缠绕战布与铭文青铜护腕，下着玄黑束腿武裤与铁护胫，双手沉腰摆出拳架，双拳缠绕熔金色气血光焰',
  },
  {
    name: 'hero-demon',
    w: 768, h: 1024, seed: 6105,
    desc: '一位邪魅凌厉的东方魔修修士，身着黑紫破损镶暗红滚边残袍，黑发披散、双瞳隐泛赤芒，双臂缠绕玄铁骨链与翻涌的暗紫血色魔气，指尖凝结血红爪芒',
  },
];

const WIDE_OR_BOSS = new Set([
  'act1_wolf', 'act1_spider', 'act1_ooze', 'act1_fallen_sword',
  'act2_jade_wolf', 'act2_plague_rat', 'act2_thunder_marten', 'act2_beast_king',
  'act3_thunder_tribulation', 'act3_myriad_sword', 'act3_star_array', 'act3_dao_incarnate',
]);

const ENEMY_DESC = {
  // Act 1 (15)
  act1_ooze: '一团半透明青翠色灵液妖魔，黏稠胶质躯体中裹着荧光灵核与飘散泡泡，伸出两道液体触须蓄势扑击',
  act1_ooze_small: '一只小巧圆润的淡青色小灵液妖，半透明水滴状软体泛着微弱灵光，俏皮而警惕地绷紧身躯',
  act1_bandit: '一名凶悍的古代山林山匪，披破旧褐皮甲与麻布绑腿，脸上缠半截黑巾，单手扛着带缺口的厚背鬼头刀',
  act1_wolf: '一头体型硕大的灰毛狼妖，青灰皮毛炸立，额头浮现淡淡妖纹，獠牙森冷、四爪低伏呈扑咬姿态',
  act1_skeleton: '一具披着锈蚀古代铁片甲的骷髅兵，眼窝燃着幽绿鬼火，枯骨双手紧握残破长戈与木盾',
  act1_bat: '一只双翼展开如黑伞的狰狞洞蝠妖，皮膜带暗红血管纹路，尖耳獠牙，凌空俯冲扑击姿态',
  act1_gargoyle: '一尊灰黑花岗岩雕成的东方镇墓石像鬼，双翼生有青苔裂纹，青铜兽面狰狞，石爪泛着微弱寒光',
  act1_spider: '一只墨黑带猩红妖斑的巨大毒蛛，八条节肢锐利如刃，口器滴落荧光翠绿毒液，蓄势待发',
  act1_bandit_leader: '一名魁梧威猛的山匪头目，身披虎皮大氅与铁叶重甲，满脸络腮胡带刀疤，双手提着沉重锯齿大刀',
  act1_iron_guard: '一名全身覆盖暗银玄铁重甲的精英铁甲卫，面甲冷硬只露寒目，左手持厚重塔盾、右手执阔刃长戟',
  act1_fallen_sword: '第一层首领堕剑仙，一名坠入魔道的披发剑仙，残破白袍染满黑红剑痕与锁链，周身悬浮数柄裂纹缠绕血气的飞剑，威压极强',
  event_dummy_75: '一尊轻量级练功木假人，粗木桩扎成的东方武馆人形靶，缠着浅色草绳与布条，底座稳固',
  event_dummy_150: '一尊中型练功木假人，硬木雕刻并包裹半身青铜护胸与铁皮护臂，身上留有刀剑劈砍凹痕',
  event_dummy_300: '一尊厚重型练功机关假人，玄铁包边的沉重黑木战傀，肩部镶嵌厚实铜甲与阵纹铁环，气势敦实',
  test_dummy: '一尊简朴的东方武馆练功木桩人，原木躯干伸出两根横木手臂，缠绕麻绳护垫，姿态笔直',

  // Act 2 (15)
  act2_blood_crow: '一只羽毛泛着黑红金属光泽的血羽鸦，展开宽大双翼凌空掠飞，赤红双眼、喙爪染着暗红血雾',
  act2_jade_wolf: '一头矫健凶猛的玉角狼妖，深青皮毛泛冷光，额心生出一根温润却锋利的翠玉独角，周身萦绕妖风',
  act2_bronze_puppet: '一尊高大的古代青铜机关傀儡，锈绿青铜甲片由榫卯与齿轮衔接，胸口嵌着发光灵石核心，双臂厚重如槌',
  act2_plague_rat: '一只驼背佝偻的巨大疫鼠妖，枯灰毛发斑驳缠绕瘴气，黄绿獠牙外露，细长铁尾拖曳污浊毒烟',
  act2_mirror_wraith: '一只漂浮半空的诡异镜魅，披着半透明灰白水墨残纱，面孔位置是一面龟裂的古铜圆镜，镜面泛幽紫寒光',
  act2_qi_deviation: '一名走火入魔的疯狂散修，道袍撕裂、发髻散乱，周身经脉暴起赤青混乱灵光，双目猩红仰首嘶吼',
  act2_thunder_marten: '一只身形矫捷如电的雷纹貂妖，深蓝雪白毛皮布满金色雷电斑纹，尾尖跃动蓝白电弧，凌空腾跃姿态',
  act2_bone_priest: '一名高瘦阴森的白骨祭司，身披暗紫骨饰巫袍，头戴兽骨法冠，手持骷髅骨杖，周围飘荡鬼火符文',
  act2_bone_servant: '一具瘦小弯腰的白骨仆从，裹着破烂灰麻布袍，双爪干枯修长，手中捧着微光幽绿的骨灯',
  act2_puppet_shard: '一件失控悬浮的傀丝残件，半截残破的青铜机关手臂与齿轮核心，被数根发亮的金色灵丝牵引舞动',
  act2_blood_wisp: '一团妖异凝练的血灵能量体，深红与金橙色血液火焰在空中盘旋成幽灵人形轮廓，拖曳长长血焰尾迹',
  act2_blood_asura: '精英血煞魔君，三头六臂雏形的魁梧东方魔尊，披黑金重铠与猩红披风，赤肤魔纹闪耀，多柄血刃齐举压迫感十足',
  act2_array_master: '精英阵道宗师，一位气度森然的黑金袍老修，脚下与身侧悬浮多层发光的八卦青铜阵盘与金色星线，抬手布阵',
  act2_iron_corpse: '精英铁尸真人，一具炼成铁躯的千年古尸修士，青黑金属质感面容，身着绣金暗红前朝官袍，长爪漆黑泛冷光',
  act2_beast_king: '第二层首领万妖王裂天，体型遮天蔽日的上古凶兽王者，狮首蛟尾生有玄金巨角与烈焰鬃毛，爪踏焦黑岩浆裂隙，仰天咆哮威震八荒',

  // Act 3 (15)
  act3_thunder_tribulation: '一团凝结成形的九天劫雷法象，深紫与亮金色雷云翻涌构成威严雷兽轮廓，数道粗壮天雷缠绕劈落',
  act3_myriad_sword: '一尊由数十柄漂浮古剑组成的万剑阵灵，冰蓝与素白剑光汇成巍峨半身剑神轮廓，剑芒森列',
  act3_ancient_puppet: '一尊白玉与鎏金打造的巨大上古仙傀，身形修长威严，仙纹光环悬浮脑后，双臂凝聚金色法印',
  act3_void_wraith: '一只从空间裂隙钻出的虚空怨灵，躯体由墨黑星云与幽紫裂缝构成，拖着破碎残影与诡谲银光',
  act3_plague_ancestor: '一具披满枯藤与墨绿孢子菌伞的瘟祖遗蜕，朽败仙袍下散发着苍白死气与幽绿荧光毒尘',
  act3_mirror_immortal: '一名清冷绝伦又令人不寒而栗的镜仙照影，白银霓裳飘浮于数面破碎琉璃水镜之间，影象虚实难辨',
  act3_demon_general: '一名身披暗金黑甲的魔道战将，狰狞兽面盔下双目如炬，手执一柄缭绕紫黑魔焰的巨型方天魔戟',
  act3_star_array: '一尊由二十八宿星轨与青铜浑天仪构成的星宿阵灵，璀璨银蓝星辰相连成几何仙躯，光晕流转',
  act3_thunder_spirit: '一只轻灵炽烈的天劫雷灵，通体由跳跃的蓝紫电弧与鎏金雷纹凝聚而成，呈飞扑掷雷姿态',
  act3_sword_slave: '一名沉默苍白的剑奴，蒙眼黑布条染着尘霜，身着残旧青灰布袍，双手死死抱持一柄生锈古重剑',
  act3_star_wisp: '一粒晶莹剔透的星屑仙灵，拖着银河般细碎金蓝星尾的悬浮星芒小精怪，散发出清冷星辉',
  act3_celestial_enforcer: '精英天庭执法者，一位冷面威严的金甲天将，身着繁复流金白玉仙甲与红色飘带，单手持璀璨金色律法长枪与镇妖宝印',
  act3_blood_ancestor: '精英血祖，一名飘浮于血莲之上的远古邪修始祖，雪白长发与拖地猩红鹤氅形成强烈对比，周身环绕凝练血球与血煞符链',
  act3_sword_tomb_warden: '精英剑冢守墓人，一位佝偻而深不可测的枯瘦老者，披着满布剑痕的玄黑蓑衣，背后背负缠满布条的巨型古剑匣，手拄断剑',
  act3_dao_incarnate: '最终首领天道化身，超脱凡尘的宏大神秘法相，身着鎏金星纹白玉帝袍却无五官、面呈旋转紫金星云，身后展开巨大发光大道轮盘与天雷符文，居高临下俯视众生',
};

const tasks = [];
for (const h of HEROES) {
  tasks.push({
    name: h.name,
    w: h.w,
    h: h.h,
    seed: h.seed,
    prompt: `${RGBA_PREFIX}${h.desc}，全身站立战斗姿态，侧身朝向画面右侧（面向右侧敌人），双脚完整可见。${RGBA_SUFFIX}`,
  });
}

const allEnemies = [];
for (const act of ['act1', 'act2', 'act3']) {
  const data = JSON.parse(readFileSync(path.join(enemyDir, `${act}.json`), 'utf8'));
  allEnemies.push(...data.enemies);
}

const seedOf = (id) => {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return 7000 + ((h >>> 0) % 90000);
};

for (const e of allEnemies) {
  const desc = ENEMY_DESC[e.id];
  if (!desc) throw new Error(`缺少敌人立绘描述: ${e.id}`);
  const wide = WIDE_OR_BOSS.has(e.id);
  tasks.push({
    name: `enemy-${e.id}`,
    w: wide ? 1024 : 768,
    h: 1024,
    seed: seedOf(e.id),
    prompt: `${RGBA_PREFIX}${desc}，全身战斗姿态，侧身朝向画面左侧（面向左侧玩家），完整入画。${RGBA_SUFFIX}`,
  });
}

writeFileSync(path.join(here, '生图任务_全身立绘.json'), JSON.stringify(tasks, null, 2));
console.log(`✅ 生成 生图任务_全身立绘.json：共 ${tasks.length} 张（主角 ${HEROES.length} + 敌人 ${allEnemies.length}）`);
