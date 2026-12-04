// STS2 事件集（v51）：把项目原有 38 个自制事件整体替换为《杀戮尖塔 2》正式事件。
// ─────────────────────────────────────────────────────────────────────────
// 数据来源：Spire Codex 简体中文事件页 https://spire-codex.com/zhs/beta/events
//   （2026-10 抓取；文本为压缩改写，效果按本作已有 op 映射；含战斗的选项简化为
//    「失去生命 + 奖励」，并在结果文案里写明「（战斗已简化）」）
// 映射约定：
//   · act 1 = 密林/暗港，act 2 = 巢穴，act 3 = 荣耀（本作三层）
//   · 「附魔 X」→ upgrade_random_cards（本作没有完整附魔词条时用升级近似）
//   · 「变化一张牌」→ transform_cards；「移除 N 张」→ remove_cards（挂起自选）
//   · 指定新卡 → add_card（special 池 / 诅咒）；随机牌 → add_random_card
//   · 随机结果用 chance + failEffects（build-data 要求 ≥5 个事件含随机）
// ─────────────────────────────────────────────────────────────────────────
const C = (card_id, extra = {}) => ({ op: 'add_card', card_id, ...extra });
const CURSE = (card_id) => ({ op: 'add_card', card_id });
const GOLD = (amount) => ({ op: 'gain_gold', amount });
const HEAL = (amount) => ({ op: 'heal', amount });
const HURT = (amount) => ({ op: 'lose_hp', amount });
const MAXHP = (amount) => ({ op: 'max_hp', amount });
const UP = (count = 1) => ({ op: 'upgrade_random_cards', count });
const REMOVE = (count = 1) => ({ op: 'remove_cards', count });
const TRANSFORM = (count = 1) => ({ op: 'transform_cards', count });
const RELIC = (count = 1, rarity = 'random') => ({ op: 'grant_relic', count, rarity, pool: 'event' });
// v86：事件近似修复用的 helper
const SPECIFIC_RELIC = (relic_id) => ({ op: 'grant_specific_relic', relic_id });
const SPECIFIC_CARD = (card_ids, count = 1) => ({ op: 'add_specific_card', card_ids: Array.isArray(card_ids) ? card_ids : [card_ids], count });
const ENCHANT_CHOOSE = (enchant_type, value = 2, filter) => ({ op: 'enchant_choose', enchant_type, value, ...(filter ? { filter } : {}) });
const TRANSFORM_TO = (card_id, scope) => ({ op: 'transform_to_card', card_id, ...(scope ? { scope } : {}) });

const POTION = (count = 1, rarity = 'random') => ({ op: 'grant_potion', count, rarity });
const CARD = (rarity = 'common', count = 1, type) => ({ op: 'add_random_card', rarity, count, ...(type ? { type } : {}) });
const REWARD = (kinds = ['any'], title) => ({ op: 'card_reward_pick', kinds, title });

export const sts2Events = [
  // ══════════════════ 第一层：密林 / 暗港（21）══════════════════
  {
    id: 'sts2_abyssal_baths', act: 1, zh: '深渊浴场', en: 'Abyssal Baths',
    zh_text: '你发现一间僻静的密室，沸腾的池水色泽以催眠般的节奏变幻。', en_text: 'A secluded chamber with boiling, shifting pools.',
    options: [
      { id: 'soak', zh: '投身其中', en: 'Bathe', effects: [MAXHP(2), HURT(3)], zh_result: '获得 2 点最大生命，受到 3 点伤害。', en_result: 'Gain 2 Max HP. Lose 3 HP.' },
      { id: 'leave', zh: '敬而远之', en: 'Leave', effects: [HEAL(10)], zh_result: '回复 10 点生命。', en_result: 'Heal 10 HP.' },
    ],
  },
  {
    id: 'sts2_aroma_of_chaos', act: 1, zh: '混沌芳香', en: 'Aroma of Chaos',
    zh_text: '浓烈的花香与腐臭交织，你开始丧失对自我的感知。', en_text: 'A dizzying mixture of scents warps the world around you.',
    options: [
      { id: 'let_go', zh: '放任自流', en: 'Let Go', effects: [TRANSFORM(1)], zh_result: '变化了你牌组中的一张牌。', en_result: 'Transform a card in your deck.' },
      { id: 'hold_on', zh: '维持理智', en: 'Hold On', effects: [UP(1)], zh_result: '升级了你牌组中的一张牌。', en_result: 'Upgrade a card in your deck.' },
    ],
  },
  {
    id: 'sts2_dense_vegetation', act: 1, zh: '茂密的植被', en: 'Dense Vegetation',
    zh_text: '你迷失在藤蔓与蕨类构成的丛林里，死亡的阴影悄然逼近。', en_text: 'Lost in dense vegetation, death draws near.',
    options: [
      { id: 'push_through', zh: '坚持跋涉', en: 'Push Through', effects: [GOLD(70), HURT(8)], zh_result: '获得 70 金币，失去 8 点生命。', en_result: 'Gain 70 Gold. Lose 8 HP.' },
      { id: 'rest', zh: '就地休息', en: 'Rest', effects: [{ op: 'heal_pct_max', pct: 30 }], battle: { enemyIds: ['act1_ooze_small', 'act1_ooze_small'], onWin: [], onLose: [] }, zh_result: '回复 30% 生命，但惊动了藤蔓间的两只小灵液妖（战斗）。胜利后继续赶路，没有额外奖励。', en_result: 'Heal 30% of your Max HP, then fight two oozes. No extra reward.' },
    ],
  },
  {
    id: 'sts2_byrdonis_nest', act: 1, zh: '多尼斯异鸟巢', en: 'Byrdonis Nest',
    zh_text: '一只受伤的绿色异鸟逃走，留下了一颗无人看守的蛋。你的肚子咕咕作响。', en_text: 'A wounded byrd flees, leaving its egg behind.',
    options: [
      { id: 'eat', zh: '吃掉这颗蛋', en: 'Eat the Egg', effects: [MAXHP(7)], zh_result: '获得 7 点最大生命。', en_result: 'Gain 7 Max HP.' },
      { id: 'take', zh: '带走这颗蛋', en: 'Take the Egg', effects: [CARD('rare', 1, 'attack')], zh_result: '获得一张随机稀有攻击牌（异鸟蛋牌）。', en_result: 'Gain a random rare Attack.' },
    ],
  },
  {
    id: 'sts2_cold_light_chorus', act: 1, zh: '冷光合唱团', en: 'Cold Light Chorus',
    zh_text: '沐浴在诡异蓝光下的蘑菇开始歌唱，发光的东西嵌在最大的菌盖里。', en_text: 'Glowing mushrooms sing; something shines inside the largest cap.',
    options: [
      { id: 'dig', zh: '探入菌肉', en: 'Dig In', effects: [REMOVE(2), CURSE('curse_spore_mind')], zh_result: '移除 2 张牌，将一张「孢子心灵」加入牌组。', en_result: 'Remove 2 cards. Add a Spore Mind.' },
      { id: 'offer', zh: '供奉', en: 'Offer', cost: { gold: 100 }, effects: [RELIC(1)], zh_result: '支付 100 金币，获得一件随机遗物。', en_result: 'Pay 100 Gold. Gain a random Relic.' },
    ],
  },
  {
    id: 'sts2_whispering_hollow', act: 1, zh: '低语空谷', en: 'Whispering Hollow',
    zh_text: '一株白骨般的枯树在低声呢喃：来做交易……', en_text: 'A bone-white tree whispers: let us trade.',
    options: [
      { id: 'trade_coins', zh: '交换金币', en: 'Trade Coins', cost: { gold: 40 }, effects: [POTION(2)], zh_result: '支付 40 金币，获得 2 瓶随机药水。', en_result: 'Pay 40 Gold. Gain 2 random Potions.' },
      { id: 'embrace', zh: '拥抱树木', en: 'Embrace the Tree', effects: [HURT(9), TRANSFORM(1)], zh_result: '失去 9 点生命，变化一张牌。', en_result: 'Lose 9 HP. Transform a card.' },
    ],
  },
  {
    id: 'sts2_wood_carvings', act: 1, zh: '木雕', en: 'Wood Carvings',
    zh_text: '盒子里有三件木雕：一只鸟、一条蛇、一个圆环。基座上的凹槽正等着它们。', en_text: 'Three carvings: a bird, a snake, a ring.',
    options: [
                        { id: 'snake', zh: '蛇', en: 'Snake', effects: [ENCHANT_CHOOSE('slither', 1)], zh_result: '为一张牌附魔「蛇行」（抽到这张牌时费用随机变为 0~3）。', en_result: 'Enchant a card with Slither.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
    ],
  },
  {
    id: 'sts2_spring_water', act: 1, zh: '泉水', en: 'Spring',
    zh_text: '碧绿的泉水泛着发光尘埃，看起来十分诱人。', en_text: 'A jade-green spring shimmers with glowing motes.',
    options: [
      { id: 'bottle', zh: '装瓶', en: 'Bottle It', effects: [POTION(1)], zh_result: '获得 1 瓶随机药水。', en_result: 'Gain 1 random Potion.' },
      { id: 'bathe', zh: '沐浴', en: 'Bathe', effects: [REMOVE(1), CURSE('curse_guilty')], zh_result: '移除 1 张牌，将一张「愧疚」加入牌组。', en_result: 'Remove a card. Add a Guilt.' },
    ],
  },
  {
    id: 'sts2_sunken_statue', act: 1, zh: '沉没雕像', en: 'Sunken Statue',
    zh_text: '古老的雕像半沉在池塘中，手按石剑；池底有金光闪动。', en_text: 'An old statue sinks in the pond, hand on a stone sword.',
    options: [
      { id: 'sword', zh: '取下宝石', en: 'Take the Gem', effects: [GOLD(80)], zh_result: '石像手按的石剑上镶着一颗宝石，你取下它换取 80 金币。', en_result: 'Pry the gem from the statue and gain 80 Gold.' },
      { id: 'dive', zh: '潜水', en: 'Dive', effects: [GOLD(110), HURT(7)], zh_result: '获得 110 金币，失去 7 点生命。', en_result: 'Gain 110 Gold. Lose 7 HP.' },
    ],
  },
  {
    id: 'sts2_doors_of_light_dark', act: 1, zh: '光与暗的门扉', en: 'Doors of Light and Dark',
    zh_text: '一扇门凭空出现，门内是两扇发着微光的门与一位看门人。', en_text: 'A door appears; inside, two glowing doors and a doorman.',
    options: [
      { id: 'light', zh: '光之门', en: 'Door of Light', effects: [UP(2)], zh_result: '随机升级 2 张牌。', en_result: 'Upgrade 2 random cards.' },
      { id: 'dark', zh: '暗之门', en: 'Door of Dark', effects: [REMOVE(1)], zh_result: '从牌组中移除 1 张牌。', en_result: 'Remove 1 card from your deck.' },
    ],
  },
  {
    id: 'sts2_drowning_beacon', act: 1, zh: '淹水灯塔', en: 'Drowning Beacon',
    zh_text: '一座沉没的灯塔散发着逆流的光，诡异的发光水积在塔底。', en_text: 'A sunken lighthouse glows with reversed light.',
    options: [
      { id: 'bottle', zh: '装瓶', en: 'Bottle', effects: [POTION(1)], zh_result: '获得 1 瓶随机药水（发光水）。', en_result: 'Gain 1 random Potion.' },
            { id: 'climb', zh: '攀爬', en: 'Climb', cost: { max_hp: 13 }, effects: [SPECIFIC_RELIC('relic_fresnel_lens')], zh_result: '获得菲涅耳透镜，失去 13 点最大生命。', en_result: 'Obtain Fresnel Lens. Lose 13 Max HP.' },
    ],
  },
  {
    id: 'sts2_endless_conveyor', act: 1, zh: '无尽传送带', en: 'Endless Conveyor',
    zh_text: '“无尽盛宴——按饿付费！”多臂大厨的小食在几丁质传送带上盘旋。', en_text: 'An endless feast on a chitinous conveyor belt.',
    options: [
      { id: 'observe', zh: '观察主厨', en: 'Watch the Chef', effects: [UP(1)], zh_result: '随机升级一张牌。', en_result: 'Upgrade a random card.' },
      { id: 'buy', zh: '买一份', en: 'Buy a Dish', cost: { gold: 40 }, effects: [HEAL(20)], zh_result: '支付 40 金币，回复 20 点生命。', en_result: 'Pay 40 Gold. Heal 20 HP.' },
    ],
  },
  {
    id: 'sts2_spiral_vortex', act: 1, zh: '螺旋漩涡', en: 'Spiral Vortex',
    zh_text: '巨大的螺旋漩涡以精准优雅的韵律回旋，墙壁上布满螺旋纹路。', en_text: 'A vast spiral vortex spins with elegant rhythm.',
    options: [
            { id: 'observe', zh: '观察', en: 'Observe', effects: [ENCHANT_CHOOSE('replay', 1)], zh_result: '为一张牌附魔「涡旋」（获得重放 1：每次打出额外结算一次）。', en_result: 'Enchant a card with Spiral.' },
      { id: 'drink', zh: '饮用', en: 'Drink', effects: [{ op: 'heal_pct_max', pct: 33 }], zh_result: '回复 33% 生命。', en_result: 'Heal 33% of your Max HP.' },
    ],
  },
  {
    id: 'sts2_flooded_vault', act: 1, zh: '淹水金库', en: 'Flooded Vault',
    zh_text: '部分淹水的金库里有两个箱子，而你只有一把脆弱的钥匙。', en_text: 'Two chests, one fragile key.',
    options: [
      { id: 'chest1', zh: '第一个箱子', en: 'First Chest', effects: [GOLD(60)], zh_result: '获得 60 金币。', en_result: 'Gain 60 Gold.' },
      { id: 'chest2', zh: '第二个箱子', en: 'Second Chest', effects: [GOLD(330), CURSE('curse_greed')], zh_result: '获得 330 金币，并得到「贪婪」诅咒。', en_result: 'Gain 330 Gold. Add a Greed curse.' },
    ],
  },
  {
    id: 'sts2_flooded_scriptorium', act: 1, zh: '水漫缮写室', en: 'Flooded Scriptorium',
    zh_text: '潮湿的卷轴塞满书架，憔悴的抄写员指了指桌上的器具。', en_text: 'A damp scriptorium full of soaked scrolls.',
    options: [
      { id: 'ink', zh: '血液墨水', en: 'Blood Ink', effects: [MAXHP(6)], zh_result: '获得 6 点最大生命。', en_result: 'Gain 6 Max HP.' },
            { id: 'quill', zh: '触手羽毛笔', en: 'Quill', cost: { gold: 55 }, effects: [ENCHANT_CHOOSE('steady', 1)], zh_result: '支付 55 金币，为一张牌附魔「稳定」（获得保留）。', en_result: 'Pay 55 Gold and enchant a card with Steady.' },
    ],
  },

  // ── v95：补齐官方 Act1 / 暗港缺失的 6 个事件（此前整体替换时漏掉）──
  {
    id: 'sts2_punch_off', act: 1, zh: '角力擂台', en: 'Punch Off',
    zh_text: '两个醉醺醺的修士在篝火旁角力，围观者纷纷下注。', en_text: 'Two drunk cultivators wrestle by the fire while a crowd bets.',
    options: [
      { id: 'nab', zh: '趁机下手', en: 'Nab', effects: [CURSE('curse_pain'), RELIC(1)], zh_result: '你趁乱摸走一件遗物，却被一拳打在要害，获得「受伤」。', en_result: 'Add Injury to your deck. Obtain a random Relic.' },
      { id: 'join', zh: '我也来', en: 'I Can Take Them', effects: [], battle: { enemyIds: ['act1_bandit'], onWin: [RELIC(1), GOLD(75)], onLose: [] }, zh_result: '你跳上擂台，山匪灌了几口烈酒便扑了上来（战斗）。胜利获得 1 件随机遗物与 75 金币。', en_result: 'Fight them for greater rewards. Win: gain a Relic and 75 Gold.' },
    ],
  },
  {
    id: 'sts2_jungle_maze_adventure', act: 1, zh: '丛林迷途', en: 'Jungle Maze Adventure',
    zh_text: '藤蔓间的小径分成两条：一条通往深谷，一条留着前人的脚印。', en_text: 'A fork in the jungle: a deep valley, or footprints left by those before.',
    options: [
      { id: 'solo', zh: '独闯深谷', en: 'Solo Quest', effects: [GOLD(150), HURT(18)], zh_result: '你独自穿过深谷，得到 150 金币，但失去 18 点生命。', en_result: 'Gain 150 Gold. Lose 18 HP.' },
      { id: 'join', zh: '循着脚印', en: 'Join Forces', effects: [GOLD(50)], zh_result: '你循着前人脚印走出迷途，得到 50 金币。', en_result: 'Gain 50 Gold.' },
    ],
  },
  {
    id: 'sts2_morphic_grove', act: 1, zh: '变貌林', en: 'Morphic Grove',
    zh_text: '扭曲的树枝向你伸出手臂，低语着“加入我们”。', en_text: 'Twisted branches reach out, whispering "join us".',
    options: [
      { id: 'group', zh: '融入枝条', en: 'Fight with the Group', effects: [{ op: 'clear_gold' }, TRANSFORM(2)], zh_result: '你交出所有金币，融入枝条的意志，变化 2 张牌。', en_result: 'Lose ALL of your Gold. Transform 2 cards.' },
      { id: 'loner', zh: '独行', en: 'Loner', effects: [MAXHP(5)], zh_result: '你挣脱枝条独自前行，获得 5 点最大生命。', en_result: 'Gain 5 Max HP.' },
    ],
  },
  {
    id: 'sts2_sapphire_seed', act: 1, zh: '蓝宝石种子', en: 'Sapphire Seed',
    zh_text: '一枚泛着蓝光的种子悬在半空，藤蔓正从种子里汲取魂力。', en_text: 'A sapphire seed floats, tendrils draining something from it.',
    options: [
      { id: 'consume', zh: '吞噬', en: 'Consume', effects: [HEAL(9), UP(1)], zh_result: '你吸收种子的蓝光，回复 9 点生命，并升级一张牌。', en_result: 'Heal 9 HP. Upgrade a card.' },
      { id: 'nourish', zh: '培育', en: 'Plant and Nourish', effects: [ENCHANT_CHOOSE('vigorous', 2)], zh_result: '你为种子注入魂力，为一张牌附上「活力 2」（原版「播种」以活力近似）。', en_result: 'Enchant a card with Vigorous 2 (Sown approximated).' },
    ],
  },
  {
    id: 'sts2_unrest_site', act: 1, zh: '不安之地', en: 'Unrest Site',
    zh_text: '枯木林立，树皮间隐约有冤魂的哭号。', en_text: 'Dead trees stand, phantom wails in their bark.',
    options: [
      { id: 'rest', zh: '在此休息', en: 'Rest Anyways', effects: [{ op: 'heal_pct_max', pct: 100 }, CURSE('curse_poor_sleep')], zh_result: '你睡了一觉，生命回满，却获得了「睡眠不佳」。', en_result: 'Heal to full HP. Receive Poor Sleep.' },
      { id: 'kill', zh: '斩断枯木', en: 'Kill the Trees', effects: [MAXHP(-8), RELIC(1)], zh_result: '你斩断枯木，失去 8 点最大生命，获得 1 件随机遗物。', en_result: 'Lose 8 Max HP. Obtain a random Relic.' },
    ],
  },
  {
    id: 'sts2_trash_heap', act: 1, zh: '垃圾堆', en: 'Trash Heap',
    zh_text: '一堆散发恶臭的垃圾，其中或许埋着前人遗失的东西。', en_text: 'A foul heap of trash that may hide lost treasures.',
    options: [
      { id: 'dive', zh: '纵身跃入', en: 'Dive In', effects: [HURT(8), RELIC(1)], zh_result: '你翻找出 1 件随机遗物，但被碎片割伤，失去 8 点生命。', en_result: 'Lose 8 HP. Obtain a random relic.' },
      { id: 'grab', zh: '随手捡拾', en: 'Grab Random Junk', effects: [GOLD(100), CARD('uncommon', 1)], zh_result: '你捡走一些值钱杂物，获得 100 金币与 1 张随机罕见牌。', en_result: 'Gain 100 Gold. Obtain a random forgotten card.' },
    ],
  },

  // ══════════════════ 第二层：巢穴（13）══════════════════
  {
    id: 'sts2_amalgamator', act: 2, zh: '熔合者', en: 'Amalgamator',
    zh_text: '六臂身影的脸是一团流转的发光符文：“让我们开始融合吧！”', en_text: 'A six-armed smith of runes offers to fuse your gear.',
    options: [
            { id: 'strike', zh: '融合打击', en: 'Combine Strikes', effects: [{ op: 'remove_cards', count: 2 }, SPECIFIC_CARD('neutral_ultimate_strike')], zh_result: '移除 2 张牌，获得一张「究极打击」。', en_result: 'Remove 2 cards. Obtain Ultimate Strike.' },
            { id: 'defend', zh: '融合防御', en: 'Combine Defends', effects: [{ op: 'remove_cards', count: 2 }, SPECIFIC_CARD('neutral_ultimate_defend')], zh_result: '移除 2 张牌，获得一张「究极防御」。', en_result: 'Remove 2 cards. Obtain Ultimate Defend.' },
    ],
  },
  {
    id: 'sts2_bugslayer', act: 2, zh: '害虫杀手', en: 'Bugslayer',
    zh_text: '一位剽悍战士与你并肩杀散了虫群：“想要一些消灭害虫的建议吗？”', en_text: 'A warrior offers tips on slaying pests.',
    options: [
            { id: 'slay', zh: '学习杀灭的技巧', en: 'Learn Extermination Technique', effects: [SPECIFIC_CARD('special_exterminate')], zh_result: '获得一张「杀灭」（对所有敌人造成 3 点伤害 4 次）。', en_result: 'Obtain Exterminate.' },
            { id: 'squash', zh: '学习压扁的技巧', en: 'Learn Squash Technique', effects: [SPECIFIC_CARD('special_squash')], zh_result: '获得一张「压扁」（造成 10 点伤害，施加 2 层易伤）。', en_result: 'Obtain Squash.' },
    ],
  },
  {
    id: 'sts2_colorful_philosophers', act: 2, zh: '色彩哲学家', en: 'Colorful Philosophers',
    zh_text: '三座不同颜色的石像争论着哪种颜色最棒，你的意见也被计入其中。', en_text: 'Three statues debate the best color.',
    options: [
      { id: 'join', zh: '加入争论', en: 'Join the Debate', effects: [CARD('uncommon', 3)], zh_result: '获得 3 张随机罕见牌（本作没有角色颜色之分）。', en_result: 'Gain 3 random uncommon cards.' },
      { id: 'listen', zh: '只是旁听', en: 'Just Listen', effects: [UP(1)], zh_result: '随机升级一张牌。', en_result: 'Upgrade a random card.' },
    ],
  },
  {
    id: 'sts2_colossal_flower', act: 2, zh: '巨大花卉', en: 'Colossal Flower',
    zh_text: '巨型花卉长在骸骨堆成的山上，花瓣如刀锋般开合，中心有强力花粉。', en_text: 'A colossal flower grows atop a hill of bones.',
    options: [
      { id: 'nectar', zh: '采集花蜜', en: 'Harvest Nectar', effects: [GOLD(35)], zh_result: '获得 35 金币。', en_result: 'Gain 35 Gold.' },
      { id: 'explore', zh: '深入探索', en: 'Explore Deeper', chance: 0.5, effects: [RELIC(1)], failEffects: [HURT(5), GOLD(40)], zh_result: '成功：获得一件随机遗物；失败：失去 5 点生命并获得 40 金币。', en_result: 'Success: gain a Relic. Fail: lose 5 HP and gain 40 Gold.' },
    ],
  },
  {
    id: 'sts2_field_of_holes', act: 2, zh: '人形洞穴之地', en: 'Field of Man-Sized Holes',
    zh_text: '大片土地上凿满人形轮廓，其中一个洞与你的体型完全契合。', en_text: 'A field of man-sized holes; one fits you perfectly.',
    options: [
      { id: 'resist', zh: '抵抗诱惑', en: 'Resist', effects: [REMOVE(2), CURSE('curse_normality')], zh_result: '移除 2 张牌，将一张「凡庸」加入牌组。', en_result: 'Remove 2 cards. Add a Normality.' },
            { id: 'enter', zh: '进入你的洞', en: 'Enter Your Hole', effects: [ENCHANT_CHOOSE('perfect_fit', 1)], zh_result: '为一张牌附魔「完美契合」（洗牌时置于抽牌堆顶）。', en_result: 'Enchant a card with Perfect Fit.' },
    ],
  },
  {
    id: 'sts2_parasitic_automaton', act: 2, zh: '被寄生的自动机械', en: 'Parasitic Automaton',
    zh_text: '报废的自动机械核心仍在幽幽发光，却被诡异的有机增生吞没。', en_text: 'A broken automaton, its core still glowing.',
    options: [
      { id: 'learn', zh: '学习', en: 'Learn', effects: [CARD('uncommon', 1, 'power')], zh_result: '随机获得一张能力牌。', en_result: 'Gain a random Power.' },
      { id: 'touch', zh: '触碰核心', en: 'Touch the Core', effects: [CARD('common', 1)], zh_result: '随机获得一张普通牌。', en_result: 'Gain a random common card.' },
    ],
  },
  {
    id: 'sts2_lost_wisp', act: 2, zh: '迷失鬼火', en: 'Lost Wisp',
    zh_text: '昆虫残骸环绕着一团微小的光，它迸发出火焰。', en_text: 'A tiny flame surrounded by insect husks.',
    options: [
            { id: 'grab', zh: '抓住这团鬼火', en: 'Grab the Wisp', effects: [], battle: { enemyIds: ['act2_blood_wisp', 'act2_blood_wisp'], onWin: [CURSE('curse_decay'), RELIC(1)], onLose: [] }, zh_result: '鬼火化作两只血灵扑来（战斗）。胜利获得「腐朽」与迷失鬼火（随机遗物）。', en_result: 'Fight two blood wisps. Win: add Decay and gain a Relic.' },
      { id: 'search', zh: '搜索附近', en: 'Search Around', effects: [GOLD(60)], zh_result: '获得 60 金币。', en_result: 'Gain 60 Gold.' },
    ],
  },
  {
    id: 'sts2_soul_grafter', act: 2, zh: '灵魂嫁接者', en: 'Soul Grafter',
    zh_text: '茧燃烧殆尽，一个灵魂嫁接者向你冲来，想与你融为一体。', en_text: 'A soul grafter bursts from its cocoon.',
    options: [
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
            { id: 'refuse', zh: '拒绝', en: 'Refuse', effects: [HURT(10), UP(1)], zh_result: '失去 10 点生命，升级一张牌。', en_result: 'Lose 10 HP. Upgrade a card.' },
    ],
  },
  {
    id: 'sts2_lantern_key', act: 2, zh: '灯火钥匙', en: 'Lantern Key',
    zh_text: '你捡到一把发光的钥匙，有人声称找它很久了。', en_text: 'A glowing key, and someone who wants it.',
    options: [
      { id: 'return', zh: '交还钥匙', en: 'Return the Key', effects: [GOLD(100)], zh_result: '获得 100 金币。', en_result: 'Gain 100 Gold.' },
            { id: 'keep', zh: '留下钥匙', en: 'Keep the Key', effects: [], battle: { enemyIds: ['act1_bandit'], onWin: [RELIC(1)], onLose: [HURT(8)] }, zh_result: '留下一把发光钥匙，山匪前来争夺（战斗）。胜利获得 1 件随机遗物；失败失去 8 点生命。', en_result: 'Keep the key and fight the bandit. Win: gain a Relic. Lose: lose 8 HP.' },
    ],
  },
  {
    id: 'sts2_zen_weaver', act: 2, zh: '修禅织网者', en: 'Zen Weaver',
    zh_text: '撞上蜘蛛网后你竟迅速冷静下来，小蜘蛛愿意收费传授技法。', en_text: 'A tiny spider offers to teach its craft for gold.',
    options: [
            { id: 'breath', zh: '呼吸法', en: 'Breathing Techniques', cost: { gold: 50 }, effects: [SPECIFIC_CARD('special_enlightenment', 2)], zh_result: '支付 50 金币，获得 2 张「开悟」。', en_result: 'Pay 50 Gold. Add 2 Enlightenment.' },
      { id: 'awareness', zh: '情绪觉察', en: 'Emotional Awareness', cost: { gold: 125 }, effects: [REMOVE(1)], zh_result: '支付 125 金币，移除 1 张牌。', en_result: 'Pay 125 Gold. Remove a card.' },
    ],
  },
  {
    id: 'sts2_olrobas_ancient', act: 2, zh: '欧洛巴斯', en: 'Orobas',
    zh_text: '活体虹光的先古存在大笑：“傀儡傀儡！！一路来到这里？！收下这些，拿去拿去！”', en_text: 'The living rainbow laughs and offers gifts.',
    options: [
      { id: 'accept', zh: '收下赠礼', en: 'Accept the Gift', effects: [RELIC(2)], zh_result: '获得 2 件随机先古遗物（先古池未细分，用随机遗物近似）。', en_result: 'Gain 2 random Relics.' },
      { id: 'refuse', zh: '婉拒', en: 'Decline', effects: [MAXHP(5)], zh_result: '获得 5 点最大生命。', en_result: 'Gain 5 Max HP.' },
    ],
  },
  {
    id: 'sts2_mushroom_hunger', act: 2, zh: '蘑菇饥渴', en: 'Mushroom Hunger',
    zh_text: '温馨营地的火上烤着各种蘑菇，你饿得连旁边的死者都没注意到。', en_text: 'Mushrooms roast over a campfire; you are starving.',
    options: [
            { id: 'big', zh: '吃下大蘑菇', en: 'Eat the Big Mushroom', effects: [SPECIFIC_RELIC('relic_big_mushroom'), { op: 'max_hp', amount: 20 }], zh_result: '获得「大蘑菇」并 +20 最大生命。', en_result: 'Gain Big Mushroom and +20 Max HP.' },
      { id: 'fragrant', zh: '芳香蘑菇', en: 'Fragrant Mushroom', effects: [HURT(15), UP(2)], zh_result: '失去 15 点生命，随机升级 2 张牌。', en_result: 'Lose 15 HP. Upgrade 2 cards.' },
    ],
  },
  {
    id: 'sts2_brain_leech', act: 2, zh: '脑蛭', en: 'Brain Leech',
    zh_text: '头顶一痛，一个念头刺入脑海：“分享知识吗？？？”', en_text: 'A thought pierces your mind: share knowledge?',
    options: [
      { id: 'share', zh: '分享知识', en: 'Share Knowledge', effects: [REWARD(['any'], '脑蛭')], zh_result: '从 3 张随机牌中选 1 张加入牌组。', en_result: 'Choose 1 of 3 cards to add.' },
      { id: 'rip', zh: '把它扯下来', en: 'Rip It Off', effects: [HURT(5), REWARD(['colorless'], '脑蛭')], zh_result: '失去 5 点生命，获得一次无色卡牌奖励。', en_result: 'Lose 5 HP. Get a colorless card reward.' },
    ],
  },
  {
    id: 'sts2_potion_courier', act: 2, zh: '药水快递员', en: 'Potion Courier',
    zh_text: '一名药水快递员倒在路边，包裹被洗劫一空，只剩一批难闻的药水。', en_text: 'A dead courier, with only foul potions left.',
    options: [
            { id: 'loot', zh: '洗劫', en: 'Loot', effects: [POTION(1, 'uncommon')], zh_result: '获得 1 瓶随机罕见药水。', en_result: 'Gain 1 random uncommon Potion.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
    ],
  },

  // ══════════════════ 第三层：荣耀（16）══════════════════
  {
    id: 'sts2_battleworn_dummy', act: 3, zh: '战痕累累的训练假人', en: 'Battleworn Dummy',
    zh_text: '训练假人轰鸣着亮起：“选一个档位，让我看看你的成色！”', en_text: 'A training dummy offers three difficulty tiers.',
    options: [
            { id: 'tier1', zh: '第 1 档', en: 'Tier 1', effects: [], battle: { enemyIds: ['event_dummy_75'], onWin: [POTION(1)], onLose: [] }, zh_result: '与 75 血训练假人战斗。胜利获得 1 瓶随机药水。', en_result: 'Fight a 75 HP dummy. Win: gain a Potion.' },
            { id: 'tier2', zh: '第 2 档', en: 'Tier 2', effects: [], battle: { enemyIds: ['event_dummy_150'], onWin: [UP(2)], onLose: [] }, zh_result: '与 150 血训练假人战斗。胜利随机升级 2 张牌。', en_result: 'Fight a 150 HP dummy. Win: upgrade 2 cards.' },
            { id: 'tier3', zh: '第 3 档', en: 'Tier 3', effects: [], battle: { enemyIds: ['event_dummy_300'], onWin: [RELIC(1)], onLose: [] }, zh_result: '与 300 血训练假人战斗。胜利获得 1 件随机遗物。', en_result: 'Fight a 300 HP dummy. Win: gain a Relic.' },
    ],
  },
  {
    id: 'sts2_forgotten_tomb', act: 3, zh: '遗忘之墓', en: 'Forgotten Tomb',
    zh_text: '孤冢上翻腾着蓝焰，一位战死战士的灵魂渴望继续战斗。', en_text: 'Blue flames churn above a lone tomb.',
    options: [
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
                  { id: 'take', zh: '取走', en: 'Take', effects: [SPECIFIC_RELIC('relic_forgotten_soul')], zh_result: '获得「遗忘之魂」。', en_result: 'Obtain Forgotten Soul.' },
    ],
  },
  {
    id: 'sts2_mirror_reflection', act: 3, zh: '镜中倒影', en: 'Mirror Reflection',
    zh_text: '这里感觉不太对劲……镜子里的字句是倒着的。', en_text: 'Something is wrong here; the mirror writes backwards.',
    options: [
      { id: 'touch', zh: '触碰镜子', en: 'Touch the Mirror', effects: [HURT(5), UP(4)], zh_result: '降级 2 张牌、升级 4 张牌（降级无法表达，简化为失去 5 点生命 + 升级 4 张）。', en_result: 'Upgrade 4 cards (downgrade simplified).' },
      { id: 'break', zh: '打碎', en: 'Shatter', effects: [CURSE('curse_bad_luck'), { op: 'duplicate_card', count: 1, mode: 'choose' }], zh_result: '复制你的牌组（简化为复制 1 张自选牌），并获得「霉运」。', en_result: 'Duplicate a card of your choice. Gain Bad Luck.' },
    ],
  },
  {
    id: 'sts2_round_table', act: 3, zh: '圆桌茶会', en: 'Round Table Tea Party',
    zh_text: '你代替加拉洛特爵士赴茶会，金冠巨人骑士质问：“汝来茶会竟敢迟到？！”', en_text: 'You attend a tea party in Sir Galahad’s place.',
    options: [
                  { id: 'fight', zh: '挑事斗殴', en: 'Pick a Fight', effects: [HURT(11), RELIC(1)], zh_result: '你在茶会上挑事，被金冠巨人骑士痛揍一顿，失去 11 点生命；但他赏了你 1 件随机遗物。', en_result: 'Lose 11 HP. Obtain a random Relic.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
    ],
  },
  {
    id: 'sts2_crafting_time', act: 3, zh: '打造时间', en: 'Crafting Time',
    zh_text: '疯狂科学家拦住你：“我的下一件暴行装备正需要一个测试员！”', en_text: 'A mad scientist needs a tester for his next atrocity.',
    options: [
            { id: 'decline', zh: '拒绝', en: 'Decline', effects: [HURT(4)], zh_result: '失去 4 点生命。', en_result: 'Lose 4 HP.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
    ],
  },
  {
    id: 'sts2_judgement', act: 3, zh: '审判', en: 'Judgement',
    zh_text: '号角响起、彩纸飞散：“X 号进入者，你将成为今天审判的判决者。”', en_text: 'You are chosen as today’s judge.',
    options: [
      { id: 'judge', zh: '担当判决者', en: 'Judge', chance: 0.5, effects: [RELIC(2)], failEffects: [HURT(10)], zh_result: '判决成功：获得 2 件随机遗物；失败则失去 10 点生命。', en_result: 'Succeed: gain 2 Relics. Fail: lose 10 HP.' },
      { id: 'refuse', zh: '拒绝', en: 'Refuse', effects: [HURT(6), GOLD(50)], zh_result: '拒绝是不被允许的：失去 6 点生命，获得 50 金币。', en_result: 'Refusal is not allowed: lose 6 HP, gain 50 Gold.' },
    ],
  },
  {
    id: 'sts2_neow_ancient', act: 3, zh: '诺奴佩普', en: 'Neow',
    zh_text: '机缘的化身：“我有几千年都没有接待过访客了！来，我们给你挑些漂亮的穿吧。”', en_text: 'Neow offers you a choice of gifts.',
    options: [
      { id: 'accept', zh: '接受礼物', en: 'Accept', effects: [RELIC(3)], zh_result: '获得 3 件随机遗物。', en_result: 'Gain 3 random Relics.' },
      { id: 'humble', zh: '谦逊推辞', en: 'Stay Humble', effects: [MAXHP(8), UP(2)], zh_result: '获得 8 点最大生命，随机升级 2 张牌。', en_result: 'Gain 8 Max HP. Upgrade 2 cards.' },
    ],
  },
  {
    id: 'sts2_vaku_ancient', act: 3, zh: '瓦库', en: 'Vakuu',
    zh_text: '第一个恶魔：“把你自己交给我，你就能变得和我一样万众畏惧。”', en_text: 'The first demon offers you its power.',
    options: [
      { id: 'pact', zh: '立下契约', en: 'Make a Pact', effects: [HURT(10), RELIC(3)], zh_result: '失去 10 点生命，获得 3 件随机遗物。', en_result: 'Lose 10 HP. Gain 3 Relics.' },
      { id: 'refuse', zh: '拒绝', en: 'Refuse', effects: [CURSE('curse_doubt')], zh_result: '获得「怀疑」诅咒。', en_result: 'Add a Doubt curse.' },
    ],
  },
  {
    id: 'sts2_architect_ancient', act: 3, zh: '建筑师', en: 'The Architect',
    zh_text: '“是大恶魔的走狗来了么？”', en_text: '“Has the demon’s hound come at last?”',
    options: [
      { id: 'gift', zh: '索取赠礼', en: 'Ask for a Gift', effects: [RELIC(2)], zh_result: '获得 2 件随机遗物。', en_result: 'Gain 2 random Relics.' },
      { id: 'leave', zh: '沉默离开', en: 'Leave Silently', effects: [REMOVE(1)], zh_result: '移除 1 张牌。', en_result: 'Remove a card.' },
    ],
  },
  {
    id: 'sts2_wongo_mart', act: 3, zh: '欢迎来到旺购百货', en: 'Welcome to Wongo’s',
    zh_text: '“请随意查看我们的商品，祝您在旺购过得愉快。”店员头也不抬。', en_text: 'A clerk lists Wongo’s goods without looking up.',
    options: [
      { id: 'discount', zh: '旺购的打折货物', en: 'Wongo’s Discount Goods', cost: { gold: 100 }, effects: [RELIC(1)], zh_result: '支付 100 金币，获得 1 件随机遗物。', en_result: 'Pay 100 Gold. Gain a Relic.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [TRANSFORM(1)], zh_result: '离开时随机降级一张牌（降级无法表达，简化为随机变化一张）。', en_result: 'Randomly downgrade a card (approximated as transform).' },
    ],
  },
  {
    id: 'sts2_elder_laurence', act: 3, zh: '长者兰伟德', en: 'Elder Laurence',
    zh_text: '“我们又见面了……是我，兰伟德！”你不认识这个男人。', en_text: '“We meet again... it is I, Laurence!” You do not know him.',
    options: [
      { id: 'gold', zh: '给他 100 金币', en: 'Give 100 Gold', cost: { gold: 100 }, effects: [RELIC(1)], zh_result: '支付 100 金币，获得一件随机遗物。', en_result: 'Pay 100 Gold. Gain a Relic.' },
      { id: 'nothing', zh: '什么也不给', en: 'Give Nothing', effects: [HURT(3)], zh_result: '失去 3 点生命。', en_result: 'Lose 3 HP.' },
    ],
  },
  {
    id: 'sts2_cheese_room', act: 3, zh: '满屋芝士', en: 'Room Full of Cheese',
    zh_text: '这房间里全是芝士！门也是芝士做的。', en_text: 'The room is full of cheese. The door is cheese too.',
    options: [
      { id: 'feast', zh: '大快朵颐', en: 'Feast', effects: [REWARD(['common', 'common'], '满屋芝士')], zh_result: '从 2 组随机普通牌中各选 1 张加入牌组。', en_result: 'Choose 2 common cards to add.' },
            { id: 'search', zh: '四处翻找', en: 'Search', cost: { hp: 14 }, effects: [SPECIFIC_RELIC('relic_the_chosen_cheese')], zh_result: '失去 14 点生命，获得「天选芝士」。', en_result: 'Lose 14 HP. Obtain The Chosen Cheese.' },
    ],
  },
  {
    id: 'sts2_self_help_book', act: 3, zh: '自助指南', en: 'Self-Help Book',
    zh_text: '地上有一本血迹斑斑的《征服高塔的 3 种最佳方法》。', en_text: 'A bloodstained self-help book lies on the floor.',
    options: [
            { id: 'read', zh: '读一读', en: 'Read', effects: [ENCHANT_CHOOSE('sharp', 2)], zh_result: '为一张牌附魔「锋利 2」（伤害 +2）。', en_result: 'Enchant a card with Sharp 2.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [HEAL(6)], zh_result: '回复 6 点生命。', en_result: 'Heal 6 HP.' },
    ],
  },
  {
    id: 'sts2_stone_of_all_time', act: 3, zh: '永恒之石', en: 'Stone of All Time',
    zh_text: '废弃庭院中央的巨石从未离开过原地，牌子上写着「永恒之石」。', en_text: 'A stone that has never left this courtyard.',
    options: [
            { id: 'push', zh: '推一把', en: 'Push', cost: { hp: 6 }, effects: [ENCHANT_CHOOSE('vigorous', 8, 'attack')], zh_result: '失去 6 点生命，为一张攻击牌附魔「活力 8」（第一次打出额外 8 伤害）。', en_result: 'Lose 6 HP. Enchant an Attack with Vigorous 8.' },
      { id: 'study', zh: '研究铭文', en: 'Study the Markings', effects: [MAXHP(10), HURT(4)], zh_result: '获得 10 点最大生命，失去 4 点生命。', en_result: 'Gain 10 Max HP. Lose 4 HP.' },
    ],
  },
  {
    id: 'sts2_this_or_that', act: 3, zh: '这个还是那个？', en: 'This or That?',
    zh_text: '坑洞里伸出一双手臂：一只手紧握着可疑的财宝，另一只拿着一件被诅咒的遗物。', en_text: 'Two hands from a pit: suspicious treasure or a cursed relic.',
    options: [
      { id: 'this', zh: '这个', en: 'This', effects: [HURT(6), GOLD(55)], zh_result: '失去 6 点生命，获得 55 金币。', en_result: 'Lose 6 HP. Gain 55 Gold.' },
      { id: 'that', zh: '那个', en: 'That', effects: [CURSE('curse_clumsy'), RELIC(1)], zh_result: '将一张「笨拙」加入牌组，获得一件随机遗物。', en_result: 'Add Clumsy. Gain a Relic.' },
    ],
  },
  {
    id: 'sts2_legends_were_true', act: 3, zh: '传说是真的', en: 'The Legends Were True',
    zh_text: '密室石台上放着一张地图，你有强烈的冲动想拿走它。事出反常。', en_text: 'A map on a pedestal. Too good to be true.',
    options: [
            { id: 'search', zh: '耐心寻找出口', en: 'Find the Exit', effects: [HURT(8), POTION(1)], zh_result: '失去 8 点生命，获得 1 瓶随机药水。', en_result: 'Lose 8 HP. Gain a Potion.' },
      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },
    ],
  },
  {
    id: 'sts2_slippery_bridge', act: 3, zh: '滑脚木桥', en: 'Slippery Bridge',
    zh_text: '穿过摇摇欲坠的木桥时，暴雨倾盆，狂风要将你的旅程终结于此。', en_text: 'A storm lashes the rickety bridge.',
    options: [
      { id: 'cross', zh: '跨越', en: 'Cross', chance: 0.5, effects: [HURT(3)], failEffects: [HURT(10), TRANSFORM(1)], zh_result: '成功跨越：失去 3 点生命；失足：失去 10 点生命并变化一张牌。', en_result: 'Success: lose 3 HP. Slip: lose 10 HP and transform a card.' },
      { id: 'hold', zh: '再撑一会', en: 'Hold On', effects: [HURT(3), GOLD(20)], zh_result: '失去 3 点生命，获得 20 金币。', en_result: 'Lose 3 HP. Gain 20 Gold.' },
    ],
  },
  {
    id: 'sts2_table_of_truth', act: 3, zh: '真理石板', en: 'Table of Truth',
    zh_text: '石板上刻着熟悉的铭文，你直觉能轻易解读，但必须全神贯注。', en_text: 'A slab of familiar runes hums with calming energy.',
    options: [
      { id: 'read', zh: '解读', en: 'Read', effects: [MAXHP(-3), UP(1)], zh_result: '失去 3 点最大生命，随机升级一张牌。', en_result: 'Lose 3 Max HP. Upgrade a card.' },
      { id: 'smash', zh: '砸碎', en: 'Smash It', effects: [HEAL(20)], zh_result: '回复 20 点生命。', en_result: 'Heal 20 HP.' },
    ],
  },
  {
    id: 'sts2_merchant_question', act: 3, zh: '商人？？？', en: 'The Merchant???',
    zh_text: '一名可疑商人出售 6 件假遗物，每件 42–58 金币。', en_text: 'A suspicious merchant sells fake relics.',
    options: [
      { id: 'buy', zh: '买下一件', en: 'Buy One', cost: { gold: 50 }, effects: [{ op: 'grant_fake_relic' }], zh_result: '支付 50 金币，从商人处买下 1 件「？？？」假遗物。', en_result: 'Pay 50 Gold. Buy one fake (???) relic.' },
      { id: 'leave', zh: '转身离开', en: 'Walk Away', effects: [GOLD(20)], zh_result: '获得 20 金币。', en_result: 'Gain 20 Gold.' },
    ],
  },
];
