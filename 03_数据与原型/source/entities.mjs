// 召唤物 / 遗物 / 敌人 源表
import { minionSummons } from './_minions.data.mjs';
import { mechSummons } from './mech.data.mjs';

// 用途：build-data.mjs 读取本文件，生成 data/summons、data/relics、data/enemies

// ═══════════════════════ 场外单位（随从 / 符）═══════════════════════
// 2026-12 大改：玩法引入《炉石传说》的随从机制，同时保留符修的「符」。
//
//   kind: 'minion' 随从 —— 由**随从牌**从手牌打出（见 cards.minion.mjs），有攻/血，
//                          玩家手动点选攻击目标，**敌人可以攻击它**（嘲讽优先），站场存活。
//                          keywords 里的 charge(冲锋)/rush(突袭) 决定能否当回合攻击。
//   kind: 'rune'   符   —— 由符修的卡牌生成，**不可被攻击**，每回合自动提供增益或攻击，
//                          `decay` 回合后自然消散。符是符修的职业身份。
//
// 站场上限：随从 5 个（rules.combat.summon_limit）、符 3 个（rules.combat.rune_limit）。
export const summons = [
  // ── 随从（v190：卡池只留 10 张机械随从）──
  // 旧 78 张炉石随从：v190 起卡牌已从卡池下线，召唤数据保留（测试/回归仍用）
  ...minionSummons,
  ...mechSummons,
  // ── 符（6 个，符修专属；不可被攻击，会自然消散）──
  {
    id: 'summon_rune_totem', zh: '力符', en: 'Force Rune',
    kind: 'rune', hp: 99, decay: 3, keywords: ['unique'],
    action: { type: 'buff', status: 'strength', stacks: 1, target: 'player' },
    zh_desc: '每回合给予你 1 点力量，3 回合后消散。不可被攻击。唯一。',
    en_desc: 'Each turn, grant you 1 Strength. Decays after 3 turns. Untargetable. Unique.',
  },
  {
    id: 'summon_charging_seal', zh: '蓄能符', en: 'Charging Seal',
    kind: 'rune', hp: 99, decay: 5, keywords: ['unique'],
    action: { type: 'charge', turns: 3, effects: [{ op: 'damage', amount: 28, target: 'all_enemies' }] },
    zh_desc: '3 回合后对所有敌人造成 28 点伤害，5 回合后消散。不可被攻击。唯一。',
    en_desc: 'After 3 turns, deal 28 damage to ALL enemies. Decays after 5 turns. Untargetable. Unique.',
  },
  {
    id: 'summon_thunder_seal', zh: '雷符', en: 'Thunder Seal',
    kind: 'rune', hp: 99, decay: 4, keywords: ['unique'],
    action: { type: 'charge', turns: 2, effects: [{ op: 'damage', amount: 22, target: 'all_enemies' }] },
    zh_desc: '2 回合后对所有敌人造成 22 点伤害，4 回合后消散。不可被攻击。唯一。',
    en_desc: 'After 2 turns, deal 22 damage to ALL enemies. Decays after 4 turns. Untargetable. Unique.',
  },
  {
    id: 'summon_frost_rune', zh: '霜符', en: 'Frost Rune',
    kind: 'rune', hp: 99, decay: 6, keywords: [],
    action: { type: 'attack', damage: 8, target: 'random_enemy' },
    zh_desc: '每回合对随机敌人造成 8 点伤害，6 回合后消散。不可被攻击。',
    en_desc: 'Each turn, deal 8 damage to a random enemy. Decays after 6 turns. Untargetable.',
  },
  {
    id: 'summon_blood_rune', zh: '血符', en: 'Blood Rune',
    kind: 'rune', hp: 99, decay: 6, keywords: [],
    action: { type: 'heal', amount: 3 },
    zh_desc: '每回合回复你 3 点生命，6 回合后消散。不可被攻击。',
    en_desc: 'Each turn, heal you 3 HP. Decays after 6 turns. Untargetable.',
  },
  {
    id: 'summon_ward_rune', zh: '护符', en: 'Ward Rune',
    kind: 'rune', hp: 99, decay: 5, keywords: [],
    action: { type: 'block', amount: 9 },
    zh_desc: '每回合给予你 9 点格挡，5 回合后消散。不可被攻击。',
    en_desc: 'Each turn, grant you 9 Block. Decays after 5 turns. Untargetable.',
  },
];

// ═══════════════════════ 遗物（21 件）═══════════════════════
// 稀有度：basic(起始) / common / uncommon / rare / boss
// 触发时机（trigger）分类见主大纲 §4.2
export const relics = [
  // ── 初始遗物（5 件，按职业；不进随机池）──
  {
    id: 'basic_sword_manual', zh: "养剑匣", en: "Sword Nurturing Case", rarity: 'starter',
    rarity_key: 'starter', pool: 'starter',
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"strength","stacks":3,"target":"self"}],
    zh_desc: "每场战斗开始时获得 3 点力量。", en_desc: "Start each combat with 3 Strength.",
  },
  {
    id: 'basic_talisman_pouch', zh: "百符囊", en: "Hundred-Talisman Pouch", rarity: 'starter',
    rarity_key: 'starter', pool: 'starter',
    trigger: 'combat_start',
    effects: [{"op":"summon","unit":"summon_rune_totem","count":1},{"op":"summon","unit":"summon_frost_rune","count":1},{"op":"apply_status","status":"summon_limit_up","stacks":2,"target":"self"},{"op":"block","amount":4,"target":"self"}],
    zh_desc: "每场战斗开始时召唤 1 个力符与 1 个霜符，获得 4 点格挡，随从与符上限 +2。", en_desc: "Start each combat with a Force Rune, a Frost Rune, 4 Block and +2 minion/rune limit.",
  },
  {
    id: 'basic_alchemy_cauldron', zh: "青囊丹炉", en: "Medicine Cauldron", rarity: 'starter',
    rarity_key: 'starter', pool: 'starter',
    trigger: 'combat_start',
    extra_potion_slots: 1,
    effects: [{"op":"apply_status","status":"poison","stacks":3,"target":"all_enemies"}],
    zh_desc: "每场战斗开始时对所有敌人施加 3 层中毒；药水栏 +1。", en_desc: "Start each combat by applying 3 Poison to ALL enemies.",
  },
  {
    id: 'basic_body_mirror', zh: "玄铁护心镜", en: "Iron Mirror", rarity: 'starter',
    rarity_key: 'starter', pool: 'starter',
    trigger: 'turn_start',
    effects: [{"op":"block","amount":3,"target":"self"}],
    zh_desc: "每回合开始时获得 3 点格挡。", en_desc: "At the start of each turn, gain 3 Block.",
  },
  {
    id: 'basic_demon_seal', zh: "血魔印", en: "Blood Demon Seal", rarity: 'starter',
    rarity_key: 'starter', pool: 'starter',
    trigger: 'on_lose_hp',
    effects: [{"op":"block","amount_from_lost_hp":true,"multiplier":3,"target":"self"},{"op":"heal","amount":1,"target":"self"}],
    zh_desc: "每当你失去生命时，获得三倍于该数值的格挡，并回复 1 点生命。", en_desc: "Whenever you lose HP, gain three times that much Block and heal 1 HP.",
  },
  // ── STS2 全量遗物（304 件，由 参考/STS2_遗物_映射.json 导入）──
  {
    id: 'relic_amethyst_aubergine', zh: "紫水晶茄子", en: "Amethyst Aubergine", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'on_kill',
    effects: [{"op":"gain_gold","amount":15}],
    note: "忠实：敌人额外掉落 15 金币（击杀时获得）",
    zh_desc: "每击杀 1 名敌人，额外获得 15 金币。",
    en_desc: "Amethyst Aubergine",
  },
  {
    id: 'relic_anchor', zh: "锚", en: "Anchor", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"block","amount":10,"target":"self"}],
    zh_desc: "锚",
    en_desc: "Anchor",
  },
  {
    id: 'relic_bag_of_marbles', zh: "弹珠袋", en: "Bag of Marbles", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"vulnerable","stacks":1,"target":"all_enemies"}],
    zh_desc: "弹珠袋",
    en_desc: "Bag of Marbles",
  },
  {
    id: 'relic_bag_of_preparation', zh: "准备背包", en: "Bag of Preparation", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"draw","count":2}],
    zh_desc: "准备背包",
    en_desc: "Bag of Preparation",
  },
  {
    id: 'relic_blood_vial', zh: "小血瓶", en: "Blood Vial", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"heal","amount":2,"target":"self"}],
    zh_desc: "小血瓶",
    en_desc: "Blood Vial",
  },
  {
    id: 'relic_book_of_five_rings', zh: "五轮书", en: "Book of Five Rings", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'card_added',
    effects: [{"op":"heal","amount":20,"target":"self"}],
    note: "忠实：每加入 5 张牌回复 20 点生命（计数在 run.ts 里）",
    zh_desc: "每向牌组中加入 5 张牌，回复 20 点生命。",
    en_desc: "Book of Five Rings",
  },
  {
    id: 'relic_bronze_scales', zh: "铜质鳞片", en: "Bronze Scales", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"thorns","stacks":3,"target":"self"}],
    zh_desc: "铜质鳞片",
    en_desc: "Bronze Scales",
  },
  {
    id: 'relic_centennial_puzzle', zh: "百年积木", en: "Centennial Puzzle", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'on_lose_hp',
    effects: [{"op":"draw","count":3}],
    limit: { once_per_combat: true },
    note: "忠实：每场战斗首次失去生命抽 3（limit.once_per_combat）",
    zh_desc: "每场战斗第一次失去生命时，抽 3 张牌。",
    en_desc: "Centennial Puzzle",
  },
  {
    id: 'relic_festive_popper', zh: "节日拉炮", en: "Festive Popper", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"damage","amount":9,"target":"all_enemies"}],
    zh_desc: "节日拉炮",
    en_desc: "Festive Popper",
  },
  {
    id: 'relic_gorget', zh: "护喉甲", en: "Gorget", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"plated","stacks":4,"target":"self"}],
    zh_desc: "战斗开始时，获得 4 层甲壳（回合结束时获得等量格挡，每次受攻击减少 1 层）。",
    en_desc: "At the start of combat, gain 4 Plated Armor.",
  },
  {
    id: 'relic_happy_flower', zh: "开心小花", en: "Happy Flower", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number_mod","value":3},
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每 3 个回合获得 1 点能量",
    zh_desc: "每 3 个回合开始时，获得 1 点能量。",
    en_desc: "Happy Flower",
  },
  {
    id: 'relic_juzu_bracelet', zh: "佛珠手链", en: "Juzu Bracelet", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：? 房间不再遭遇常规战斗（run.ts enterNode 特判）",
    zh_desc: "在「?」房间中不再遭遇普通战斗。",
    en_desc: "Regular enemy combats are no longer encountered in ? rooms.",
  },
  {
    id: 'relic_lantern', zh: "灯笼", en: "Lantern", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    condition: {"type":"turn_number","value":1},
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：战斗第一回合 +1 能量（此前误做成每回合 +1）",
    zh_desc: "战斗第一回合额外获得 1 点能量。",
    en_desc: "Lantern",
  },
  {
    id: 'relic_meal_ticket', zh: "餐券", en: "Meal Ticket", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'shop_enter',
    effects: [{"op":"heal","amount":15,"target":"self"}],
    zh_desc: "餐券",
    en_desc: "Meal Ticket",
  },
  {
    id: 'relic_oddly_smooth_stone', zh: "意外光滑的石头", en: "Oddly Smooth Stone", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"dexterity","stacks":1,"target":"self"}],
    zh_desc: "意外光滑的石头",
    en_desc: "Oddly Smooth Stone",
  },
  {
    id: 'relic_pendulum', zh: "摆动球", en: "Pendulum", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number_mod","value":3},
    effects: [{"op":"draw","count":1}],
    note: "忠实：每 3 个回合抽 1 张牌",
    zh_desc: "每 3 个回合开始时，额外抽 1 张牌。",
    en_desc: "Pendulum",
  },
  {
    id: 'relic_potion_belt', zh: "药水腰带", en: "Potion Belt", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"potion_slots","amount":2}],
    zh_desc: "药水腰带",
    en_desc: "Potion Belt",
  },
  {
    id: 'relic_red_mask', zh: "红面具", en: "Red Mask", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"weak","stacks":1,"target":"all_enemies"}],
    zh_desc: "红面具",
    en_desc: "Red Mask",
  },
  {
    id: 'relic_red_skull', zh: "红头骨", en: "Red Skull", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'passive',
    condition: {"type":"hp_below_pct","value":50},
    effects: [],
    note: "忠实：生命 ≤50% 时常驻 +3 攻击伤害（damage.ts 特判）",
    zh_desc: "生命值不高于 50% 时，攻击牌额外造成 3 点伤害。",
    en_desc: "Red Skull",
  },
  {
    id: 'relic_regal_pillow', zh: "皇家枕头", en: "Regal Pillow", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'passive',
    passives: {"rest_heal_bonus":15},
    effects: [],
    note: "忠实：休息额外回复 15（passives.rest_heal_bonus）",
    zh_desc: "休息时额外回复 15 点生命。",
    en_desc: "Regal Pillow",
  },
  {
    id: 'relic_snecko_skull', zh: "异蛇头骨", en: "Snecko Skull", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'passive',
    passives: {"envenom_bonus":1},
    effects: [],
    note: "忠实：施加中毒时 +1 层（passives.envenom_bonus）",
    zh_desc: "每次对敌人施加中毒时，额外 +1 层。",
    en_desc: "Snecko Skull",
  },
  {
    id: 'relic_strawberry', zh: "草莓", en: "Strawberry", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"max_hp","amount":7}],
    zh_desc: "草莓",
    en_desc: "Strawberry",
  },
  {
    id: 'relic_strike_dummy', zh: "打击木偶", en: "Strike Dummy", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'passive',
    passives: {"strike_flat":3},
    effects: [],
    note: "忠实：打击类牌 +3 伤害（passives.strike_flat，按 tag:strike 判定）",
    zh_desc: "名称含「打击」的牌额外造成 3 点伤害。",
    en_desc: "Strike Dummy",
  },
  {
    id: 'relic_vajra', zh: "金刚杵", en: "Vajra", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"strength","stacks":1,"target":"self"}],
    zh_desc: "金刚杵",
    en_desc: "Vajra",
  },
  {
    id: 'relic_venerable_tea_set', zh: "古茶具套装", en: "Venerable Tea Set", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'combat_start',
    condition: {"type":"after_rest"},
    effects: [{"op":"gain_energy","amount":2}],
    note: "忠实：仅休息后的下一场战斗 +2 能量（after_rest 条件）",
    zh_desc: "休息后的下一场战斗开始时，额外获得 2 点能量。",
    en_desc: "Venerable Tea Set",
  },
  {
    id: 'relic_war_paint', zh: "战纹涂料", en: "War Paint", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"upgrade_random_cards","count":2,"card_type":"skill"}],
    note: "忠实：随机升级 2 张技能牌",
    zh_desc: "拾取时，随机升级牌组中的 2 张技能牌。",
    en_desc: "War Paint",
  },
  {
    id: 'relic_whetstone', zh: "磨刀石", en: "Whetstone", rarity: 'relic',
    rarity_key: "common", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"upgrade_random_cards","count":2,"card_type":"attack"}],
    note: "忠实：随机升级 2 张攻击牌",
    zh_desc: "拾取时，随机升级牌组中的 2 张攻击牌。",
    en_desc: "Whetstone",
  },
  {
    id: 'relic_akabeko', zh: "赤牛", en: "Akabeko", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：本场下一张攻击牌 +8 伤害（damage.ts 特判「活力」）",
    zh_desc: "战斗开始时获得 8 点活力：下一张攻击牌额外造成 8 点伤害。",
    en_desc: "Akabeko",
  },
  {
    id: 'relic_bowler_hat', zh: "圆顶礼帽", en: "Bowler Hat", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    passives: {"gold_mul":1.25},
    effects: [],
    note: "忠实：金币获取 +25%（引擎 gainGold 统一倍率）",
    zh_desc: "获得的金币 +25%。",
    en_desc: "Bowler Hat",
  },
  {
    id: 'relic_candelabra', zh: "烛台", en: "Candelabra", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number","value":2},
    effects: [{"op":"gain_energy","amount":2}],
    note: "忠实：仅第 2 回合获得 2 能量（此前误做成每回合 +2）",
    zh_desc: "第 2 回合开始时获得 2 点能量。",
    en_desc: "Candelabra",
  },
  {
    id: 'relic_eternal_feather', zh: "永恒羽毛", en: "Eternal Feather", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'rest',
    effects: [],
    note: "忠实：休息时按牌组每 5 张回 3（run.ts restHeal 特判）",
    zh_desc: "休息时，牌组每 5 张牌额外回复 3 点生命。",
    en_desc: "Eternal Feather",
  },
  {
    id: 'relic_gremlin_horn', zh: "地精之角", en: "Gremlin Horn", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'on_kill',
    effects: [{"op":"gain_energy","amount":1},{"op":"draw","count":1}],
    zh_desc: "地精之角",
    en_desc: "Gremlin Horn",
  },
  {
    id: 'relic_horn_cleat', zh: "船夹板", en: "Horn Cleat", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number","value":2},
    effects: [{"op":"block","amount":14,"target":"self"}],
    zh_desc: "在第 2 回合开始时，获得 14 点格挡。",
    en_desc: "At the start of your 2nd turn, gain 14 Block.",
  },
  {
    id: 'relic_joss_paper', zh: "金纸", en: "Joss Paper", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"cards_exhausted","every":5},
    effects: [{"op":"draw","count":1}],
    note: "忠实：每消耗 5 张抽 1（count_trigger cards_exhausted）",
    zh_desc: "每消耗 5 张牌，抽 1 张牌。",
    en_desc: "Joss Paper",
  },
  {
    id: 'relic_kusarigama', zh: "锁镰", en: "Kusarigama", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"attacks_played","every":3,"per":"turn"},
    effects: [{"op":"damage","amount":6,"target":"random_enemy"}],
    zh_desc: "每回合内打出 3 张攻击牌时，对一名随机敌人造成 6 点伤害。",
    en_desc: "Every time you play 3 Attacks in a single turn, deal 6 damage to a random enemy.",
  },
  {
    id: 'relic_lasting_candy', zh: "吃不完的糖", en: "Lasting Candy", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'combat_win',
    condition: {"type":"battle_count_mod","value":2},
    effects: [{"op":"extra_card_reward","count":1,"type":"power"}],
    note: "忠实：每两场战斗的卡牌奖励额外 +1 能力牌候选",
    zh_desc: "每 2 场战斗，卡牌奖励额外多 1 张能力牌。",
    en_desc: "Lasting Candy",
  },
  {
    id: 'relic_letter_opener', zh: "开信刀", en: "Letter Opener", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"skills_played","every":3,"per":"turn"},
    effects: [{"op":"damage","amount":5,"target":"all_enemies"}],
    zh_desc: "每回合内打出 3 张技能牌时，对所有敌人造成 5 点伤害。",
    en_desc: "Every time you play 3 Skills in a single turn, deal 5 damage to ALL enemies.",
  },
  {
    id: 'relic_lucky_fysh', zh: "招财异鱼", en: "Lucky Fysh", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'card_added',
    effects: [{"op":"gain_gold","amount":15}],
    note: "忠实：每加入 1 张牌获得 15 金币",
    zh_desc: "每向牌组中加入 1 张牌，获得 15 金币。",
    en_desc: "Lucky Fysh",
  },
  {
    id: 'relic_mercury_hourglass', zh: "水银沙漏", en: "Mercury Hourglass", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_start',
    effects: [{"op":"damage","amount":3,"target":"all_enemies"}],
    zh_desc: "水银沙漏",
    en_desc: "Mercury Hourglass",
  },
  {
    id: 'relic_miniature_cannon', zh: "微型大炮", en: "Miniature Cannon", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    passives: {"attack_flat_upgraded":3},
    effects: [],
    note: "忠实：已升级攻击牌 +3 伤害（passives.attack_flat_upgraded）",
    zh_desc: "已升级的攻击牌额外造成 3 点伤害。",
    en_desc: "Miniature Cannon",
  },
  {
    id: 'relic_nunchaku', zh: "双截棍", en: "Nunchaku", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"attacks_played","every":10},
    effects: [{"op":"gain_energy","amount":1}],
    zh_desc: "每打出 10 张攻击牌，获得 1 点能量。",
    en_desc: "Every time you play 10 Attacks, gain 1 Energy.",
  },
  {
    id: 'relic_orichalcum', zh: "奥利哈钢", en: "Orichalcum", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_end',
    condition: {"type":"block_at_most","value":0},
    effects: [{"op":"block","amount":6,"target":"self"}],
    note: "忠实：回合结束时若没有格挡，获得 6 点格挡",
    zh_desc: "回合结束时若你没有格挡，获得 6 点格挡。",
    en_desc: "Orichalcum",
  },
  {
    id: 'relic_ornamental_fan', zh: "精致折扇", en: "Ornamental Fan", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"attacks_played","every":3},
    effects: [{"op":"block","amount":4,"target":"self"}],
    note: "忠实：每打出 3 张攻击牌，获得 4 点格挡",
    zh_desc: "每打出 3 张攻击牌，获得 4 点格挡。",
    en_desc: "Ornamental Fan",
  },
  {
    id: 'relic_pantograph', zh: "缩放仪", en: "Pantograph", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_start',
    limit: { once_per_combat: true },
    condition: {"type":"enemy_is_boss"},
    effects: [{"op":"heal","amount":25,"target":"self"}],
    note: "忠实：Boss 战开始时回复 25 点生命（每场一次）",
    zh_desc: "Boss 战开始时，回复 25 点生命。",
    en_desc: "Pantograph",
  },
  {
    id: 'relic_paper_phrog', zh: "纸蛙", en: "Paper Phrog", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：易伤敌人受到 75% 额外伤害（damage.ts 特判）",
    zh_desc: "易伤敌人受到的伤害增加 75%（而非 50%）。",
    en_desc: "Paper Phrog",
  },
  {
    id: 'relic_parrying_shield', zh: "招架盾", en: "Parrying Shield", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_end',
    condition: {"type":"block_at_least","value":10},
    effects: [{"op":"damage","amount":6,"target":"random_enemy"}],
    note: "忠实：回合末格挡 ≥10 时对随机敌人 6 伤害",
    zh_desc: "回合结束时若你有至少 10 点格挡，对随机敌人造成 6 点伤害。",
    en_desc: "Parrying Shield",
  },
  {
    id: 'relic_pear', zh: "梨子", en: "Pear", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"max_hp","amount":10}],
    zh_desc: "梨子",
    en_desc: "Pear",
  },
  {
    id: 'relic_pen_nib', zh: "钢笔尖", en: "Pen Nib", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    passives: {"pen_nib":true},
    effects: [],
    note: "忠实：每 10 张攻击牌双倍伤害（passives.pen_nib）",
    zh_desc: "每第 10 张攻击牌造成双倍伤害。",
    en_desc: "Pen Nib",
  },
  {
    id: 'relic_permafrost', zh: "永冻冰晶", en: "Permafrost", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    extra_triggers: [{"trigger":"on_play_power","limit":{"once_per_combat":true},"effects":[{"op":"block","amount":7,"target":"self"}]}],
    effects: [],
    note: "忠实：本场首次能力牌获得 7 格挡（extra_triggers + once_per_combat）",
    zh_desc: "每场战斗第一次打出能力牌时，获得 7 点格挡。",
    en_desc: "Permafrost",
  },
  {
    id: 'relic_petrified_toad', zh: "石化蟾蜍", en: "Petrified Toad", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"grant_specific_potion","potion_id":"potion_stone_skin"}],
    note: "忠实：获得专属药水「石肤药水」（+10 格挡；原版石头药水效果未公开，取同义石肤）",
    zh_desc: "拾取时，获得 1 瓶「缚仙锁灵散」。",
    en_desc: "Upon pickup, gain a Potion of Binding.",
  },
  {
    id: 'relic_planisphere', zh: "活动星图", en: "Planisphere", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'event_enter',
    effects: [{"op":"heal","amount":5}],
    note: "忠实：进入问号房间回复 5 点",
    zh_desc: "进入「?」房间时，回复 5 点生命。",
    en_desc: "Planisphere",
  },
  {
    id: 'relic_reptile_trinket', zh: "爬行动物饰品", en: "Reptile Trinket", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'on_use_potion',
    effects: [{"op":"temp_strength","amount":3,"target":"self"}],
    note: "忠实：使用药水时本回合 +3 力量",
    zh_desc: "每当你使用药水时，本回合获得 3 点力量。",
    en_desc: "Reptile Trinket",
  },
  {
    id: 'relic_ripple_basin', zh: "波纹水盆", en: "Ripple Basin", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_end',
    condition: {"type":"no_attack_this_turn"},
    effects: [{"op":"block","amount":4,"target":"self"}],
    note: "忠实：本回合未打出攻击牌则获得 4 点格挡",
    zh_desc: "回合结束时若你本回合未打出攻击牌，获得 4 点格挡。",
    en_desc: "Ripple Basin",
  },
  {
    id: 'relic_self_forming_clay', zh: "自成型黏土", en: "Self-Forming Clay", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'on_lose_hp',
    limit: { per_turn: true },
    effects: [{"op":"block_next_turn","amount":3}],
    note: "忠实：每回合首次失血 → 下回合 3 格挡（block_next_turn）",
    zh_desc: "每回合第一次失去生命时，下回合获得 3 点格挡。",
    en_desc: "Self-Forming Clay",
  },
  {
    id: 'relic_sparkling_rouge', zh: "闪亮口红", en: "Sparkling Rouge", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number","value":3},
    effects: [{"op":"apply_status","status":"strength","stacks":1,"target":"self"},{"op":"apply_status","status":"dexterity","stacks":1,"target":"self"}],
    zh_desc: "在你的第 3 回合开始时，获得 1 点力量与 1 点敏捷。",
    en_desc: "Sparkling Rouge",
  },
  {
    id: 'relic_stone_cracker', zh: "碎石钻", en: "Stone Cracker", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"upgrade_draw_pile","count":2}],
    note: "忠实：战斗开始时升级抽牌堆 2 张牌",
    zh_desc: "战斗开始时，随机升级抽牌堆中的 2 张牌。",
    en_desc: "Stone Cracker",
  },
  {
    id: 'relic_tingsha', zh: "铜钹", en: "Tingsha", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'on_discard',
    effects: [{"op":"damage","amount":3,"target":"random_enemy"}],
    zh_desc: "每当你弃掉 1 张牌时，对一名随机敌人造成 3 点伤害。",
    en_desc: "Whenever you discard a card, deal 3 damage to a random enemy.",
  },
  {
    id: 'relic_tiny_mailbox', zh: "小邮箱", en: "Tiny Mailbox", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'rest',
    effects: [{"op":"grant_potion","count":2}],
    note: "忠实：休息时获得 2 瓶随机药水",
    zh_desc: "在休息处休息时，获得 2 瓶随机药水。",
    en_desc: "Tiny Mailbox",
  },
  {
    id: 'relic_tuning_fork', zh: "音叉", en: "Tuning Fork", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"skills_played","every":10},
    effects: [{"op":"block","amount":7,"target":"self"}],
    zh_desc: "每打出 10 张技能牌，获得 7 点格挡。",
    en_desc: "Every time you play 10 Skills, gain 7 Block.",
  },
  {
    id: 'relic_twisted_funnel', zh: "扭曲漏斗", en: "Twisted Funnel", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"poison","stacks":4,"target":"all_enemies"}],
    zh_desc: "扭曲漏斗",
    en_desc: "Twisted Funnel",
  },
  {
    id: 'relic_vambrace', zh: "臂甲", en: "Vambrace", rarity: 'relic',
    rarity_key: "uncommon", pool: "shared",
    trigger: 'passive',
    passives: {"first_block_double":true},
    effects: [],
    note: "忠实：每场首次从卡牌获得格挡翻倍（passives.first_block_double）",
    zh_desc: "每场战斗中第一次通过卡牌获得格挡时，数值翻倍。",
    en_desc: "Vambrace",
  },
  {
    id: 'relic_art_of_war', zh: "孙子兵法", en: "Art of War", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"last_turn_attacks_at_most","value":0},
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：上回合未出攻击才 +1 能量（修复此前条件恒真的缺陷）",
    zh_desc: "若你上回合没有打出攻击牌，本回合额外获得 1 点能量。",
    en_desc: "Art of War",
  },
  {
    id: 'relic_beating_remnant', zh: "律动残余", en: "Beating Remnant", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    passives: {"hp_loss_cap_turn":20},
    effects: [],
    note: "忠实：单回合失去生命上限 20（passives.hp_loss_cap_turn）",
    zh_desc: "每回合你失去的生命值不超过 20 点。",
    en_desc: "Beating Remnant",
  },
  {
    id: 'relic_bellows', zh: "风箱", en: "Bellows", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：起手全部升级（engine startPlayerTurn 特判）",
    zh_desc: "本场战斗中第一次抽到的手牌全部升级。",
    en_desc: "Bellows",
  },
  {
    id: 'relic_captains_wheel', zh: "舵盘", en: "Captain's Wheel", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number","value":3},
    effects: [{"op":"block","amount":18,"target":"self"}],
    zh_desc: "在第 3 回合开始时，获得 18 点格挡。",
    en_desc: "At the start of your 3rd turn, gain 18 Block.",
  },
  {
    id: 'relic_chandelier', zh: "吊灯", en: "Chandelier", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"turn_number","value":3},
    effects: [{"op":"gain_energy","amount":3}],
    zh_desc: "在第 3 回合开始时，获得 3 点能量。",
    en_desc: "At the start of your 3rd turn, gain 3 Energy.",
  },
  {
    id: 'relic_charons_ashes', zh: "卡戎之灰", en: "Charon's Ashes", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'on_exhaust',
    effects: [{"op":"damage","amount":3,"target":"all_enemies"}],
    zh_desc: "卡戎之灰",
    en_desc: "Charon's Ashes",
  },
  {
    id: 'relic_cloak_clasp', zh: "斗篷扣", en: "Cloak Clasp", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'turn_end',
    effects: [{"op":"block_per_hand","amount":1,"target":"self"}],
    zh_desc: "斗篷扣",
    en_desc: "Cloak Clasp",
  },
  {
    id: 'relic_demon_tongue', zh: "恶魔之舌", en: "Demon Tongue", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：每回合首次失血回复等量（effects.onPlayerLosesHp 特判）",
    zh_desc: "每回合第一次失去生命时，回复等量生命。",
    en_desc: "Demon Tongue",
  },
  {
    id: 'relic_frozen_egg', zh: "冻结之蛋", en: "Frozen Egg", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：获得能力牌时升级（run.ts addCardToRunDeck 特判）",
    zh_desc: "获得能力牌时，将其升级。",
    en_desc: "Frozen Egg",
  },
  {
    id: 'relic_gambling_chip', zh: "赌博筹码", en: "Gambling Chip", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"discard_any_draw"}],
    note: "忠实：战斗开始弃任意张、弃几张抽几张（界面「完成」结算）",
    zh_desc: "战斗开始时，弃掉任意数量的牌，然后抽等量的牌。",
    en_desc: "Gambling Chip",
  },
  {
    id: 'relic_game_piece', zh: "棋子", en: "Game Piece", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'on_play_power',
    effects: [{"op":"draw","count":1}],
    note: "忠实：每打出能力牌抽 1 张",
    zh_desc: "每当你打出能力牌，抽 1 张牌。",
    en_desc: "Game Piece",
  },
  {
    id: 'relic_girya', zh: "壶铃", en: "Girya", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'rest',
    effects: [],
    note: "忠实：休息累计力量（最多 3 次），战斗开始注入",
    zh_desc: "在休息处最多可以累计获得 3 点力量。",
    en_desc: "Girya",
  },
  {
    id: 'relic_ice_cream', zh: "冰淇淋", en: "Ice Cream", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    passives: {"energy_retain":true},
    effects: [],
    note: "忠实：能量可跨回合保留（passives.energy_retain）",
    zh_desc: "能量可以跨回合保留。",
    en_desc: "Ice Cream",
  },
  {
    id: 'relic_intimidating_helmet', zh: "骇人头盔", en: "Intimidating Helmet", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    extra_triggers: [{"trigger":"on_card_played","condition":{"type":"card_cost_at_least","value":2},"effects":[{"op":"block","amount":4,"target":"self"}]}],
    effects: [],
    note: "忠实：打出耗能 ≥2 的牌获得 4 格挡（on_card_played + card_cost_at_least）",
    zh_desc: "每当你打出耗能 ≥2 的牌，获得 4 点格挡。",
    en_desc: "Intimidating Helmet",
  },
  {
    id: 'relic_kunai', zh: "苦无", en: "Kunai", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"attacks_played","every":3,"per":"turn"},
    effects: [{"op":"apply_status","status":"dexterity","stacks":1,"target":"self"}],
    zh_desc: "每回合内打出 3 张攻击牌时，获得 1 点敏捷。",
    en_desc: "Every time you play 3 Attacks in a single turn, gain 1 Dexterity.",
  },
  {
    id: 'relic_lizard_tail', zh: "蜥蜴尾巴", en: "Lizard Tail", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'on_death',
    effects: [{"op":"revive","hp_pct":50}],
    note: "忠实：濒死以 50% 生命复活（每场一次）",
    zh_desc: "当你即将死亡时，回复最大生命值的 50%（每局游戏限触发 1 次）。",
    en_desc: "When you would die, heal to 50% of your Max HP instead (works once per run).",
  },
  {
    id: 'relic_mango', zh: "芒果", en: "Mango", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"max_hp","amount":14}],
    zh_desc: "芒果",
    en_desc: "Mango",
  },
  {
    id: 'relic_meat_on_the_bone', zh: "带骨肉", en: "Meat on the Bone", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'combat_win',
    condition: {"type":"hp_below_pct","value":50},
    effects: [{"op":"heal","amount":12,"target":"self"}],
    note: "忠实：战斗结束生命 ≤50% 时回复 12（run 层条件）",
    zh_desc: "战斗结束时若你的生命值不高于 50%，回复 12 点生命。",
    en_desc: "Meat on the Bone",
  },
  {
    id: 'relic_molten_egg', zh: "熔火之蛋", en: "Molten Egg", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：获得攻击牌时升级（run.ts addCardToRunDeck 特判）",
    zh_desc: "获得攻击牌时，将其升级。",
    en_desc: "Molten Egg",
  },
  {
    id: 'relic_mummified_hand', zh: "干瘪之手", en: "Mummified Hand", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    extra_triggers: [{"trigger":"on_play_power","effects":[{"op":"cost_zero_random_hand"}]}],
    effects: [],
    note: "忠实：能力牌 → 手牌随机 1 张本回合免费（cost_zero_random_hand）",
    zh_desc: "每当你打出能力牌，手牌中随机 1 张本回合费用变为 0。",
    en_desc: "Mummified Hand",
  },
  {
    id: 'relic_old_coin', zh: "古钱币", en: "Old Coin", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'pick_up',
    effects: [{"op":"gain_gold","amount":300}],
    zh_desc: "古钱币",
    en_desc: "Old Coin",
  },
  {
    id: 'relic_paper_krane', zh: "纸鹤", en: "Paper Krane", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：虚弱敌人造成 40% 更少伤害（damage.ts 特判）",
    zh_desc: "虚弱敌人造成的伤害减少 40%（而非 25%）。",
    en_desc: "Paper Krane",
  },
  {
    id: 'relic_pocketwatch', zh: "怀表", en: "Pocketwatch", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'turn_start',
    condition: {"type":"last_turn_cards_at_most","value":3},
    effects: [{"op":"draw","count":3}],
    note: "忠实：上回合 ≤3 张时本回合 +3 抽",
    zh_desc: "若你上回合打出的牌不超过 3 张，本回合额外抽 3 张。",
    en_desc: "Pocketwatch",
  },
  {
    id: 'relic_prayer_wheel', zh: "转经轮", en: "Prayer Wheel", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'combat_win',
    condition: {"type":"enemy_is_normal"},
    effects: [{"op":"extra_card_reward","count":2}],
    note: "忠实：普通战斗额外 1 次卡牌奖励（extra_card_reward）",
    zh_desc: "普通战斗额外掉落 1 次卡牌奖励。",
    en_desc: "Prayer Wheel",
  },
  {
    id: 'relic_rainbow_ring', zh: "彩虹戒指", en: "Rainbow Ring", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    extra_triggers: [{"trigger":"on_card_played","limit":{"per_turn":true},"condition":{"type":"card_type_first_this_turn","value":"attack"},"effects":[{"op":"apply_status","status":"strength","stacks":1,"target":"self"},{"op":"apply_status","status":"dexterity","stacks":1,"target":"self"}]},{"trigger":"on_card_played","limit":{"per_turn":true},"condition":{"type":"card_type_first_this_turn","value":"skill"},"effects":[{"op":"apply_status","status":"strength","stacks":1,"target":"self"},{"op":"apply_status","status":"dexterity","stacks":1,"target":"self"}]},{"trigger":"on_card_played","limit":{"per_turn":true},"condition":{"type":"card_type_first_this_turn","value":"power"},"effects":[{"op":"apply_status","status":"strength","stacks":1,"target":"self"},{"op":"apply_status","status":"dexterity","stacks":1,"target":"self"}]}],
    effects: [],
    note: "忠实：每回合各类型首张牌 +1 力量 +1 敏捷（3 条 extra_triggers）",
    zh_desc: "每回合首次各打出 1 张攻击/技能/能力牌时，获得 1 点力量和 1 点敏捷。",
    en_desc: "Rainbow Ring",
  },
  {
    id: 'relic_razor_tooth', zh: "剃刀牙", en: "Razor Tooth", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：打出的攻击/技能牌本场视为升级（playCard 特判）",
    zh_desc: "你打出的攻击牌与技能牌在本场战斗内被视为已升级。",
    en_desc: "Razor Tooth",
  },
  {
    id: 'relic_ruined_helmet', zh: "损毁头盔", en: "Ruined Helmet", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：本场首次获得力量翻倍（effects.apply_status 特判）",
    zh_desc: "本场战斗中第一次获得力量时，数值翻倍。",
    en_desc: "Ruined Helmet",
  },
  {
    id: 'relic_shovel', zh: "铲子", en: "Shovel", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'rest',
    effects: [{"op":"grant_relic"}],
    note: "忠实：休息时挖掘获得随机遗物（grant_relic）",
    zh_desc: "在休息处可以挖掘，获得 1 件随机遗物。",
    en_desc: "Shovel",
  },
  {
    id: 'relic_shuriken', zh: "手里剑", en: "Shuriken", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'count_trigger',
    count: {"what":"attacks_played","every":3,"per":"turn"},
    effects: [{"op":"apply_status","status":"strength","stacks":1,"target":"self"}],
    zh_desc: "每回合内打出 3 张攻击牌时，获得 1 点力量。",
    en_desc: "Every time you play 3 Attacks in a single turn, gain 1 Strength.",
  },
  {
    id: 'relic_stone_calendar', zh: "历石", en: "Stone Calendar", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'turn_end',
    condition: {"type":"turn_number","value":7},
    effects: [{"op":"damage","amount":52,"target":"all_enemies"}],
    zh_desc: "在第 7 回合结束时，对所有敌人造成 52 点伤害。",
    en_desc: "At the end of turn 7, deal 52 damage to ALL enemies.",
  },
  {
    id: 'relic_sturdy_clamp', zh: "坚固钳子", en: "Sturdy Clamp", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    passives: {"block_retain":10},
    effects: [],
    note: "忠实：最多 10 点格挡可跨回合保留（passives.block_retain）",
    zh_desc: "回合结束时最多保留 10 点格挡。",
    en_desc: "Sturdy Clamp",
  },
  {
    id: 'relic_the_courier', zh: "送货员", en: "The Courier", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    passives: {"shop_discount":0.8,"shop_restock":true},
    effects: [],
    note: "忠实：商店降价 20% 且购买后补货（passives.shop_discount / shop_restock）",
    zh_desc: "商店商品不再售罄，且所有商品降价 20%。",
    en_desc: "The Courier",
  },
  {
    id: 'relic_tough_bandages', zh: "结实绷带", en: "Tough Bandages", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'on_discard',
    effects: [{"op":"block","amount":3,"target":"self"}],
    zh_desc: "结实绷带",
    en_desc: "Tough Bandages",
  },
  {
    id: 'relic_toxic_egg', zh: "毒素之蛋", en: "Toxic Egg", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：获得技能牌时升级（run.ts addCardToRunDeck 特判）",
    zh_desc: "获得技能牌时，将其升级。",
    en_desc: "Toxic Egg",
  },
  {
    id: 'relic_tungsten_rod', zh: "钨合金棍", en: "Tungsten Rod", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：每次失去生命 -1（damage.ts 特判）",
    zh_desc: "每当你失去生命时，少失去 1 点。",
    en_desc: "Tungsten Rod",
  },
  {
    id: 'relic_unceasing_top', zh: "不休陀螺", en: "Unceasing Top", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    extra_triggers: [{"trigger":"on_card_played","condition":{"type":"hand_empty"},"effects":[{"op":"draw","count":1}]}],
    effects: [],
    note: "忠实：手牌为空时抽 1 张（on_card_played + hand_empty）",
    zh_desc: "每当你的手牌为空时，抽 1 张牌。",
    en_desc: "Unceasing Top",
  },
  {
    id: 'relic_unsettling_lamp', zh: "不安油灯", en: "Unsettling Lamp", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：本场首次施加负面状态翻倍（effects.apply_status 特判）",
    zh_desc: "本场战斗中第一次施加负面状态时，效果翻倍。",
    en_desc: "Unsettling Lamp",
  },
  {
    id: 'relic_vexing_puzzlebox', zh: "烦人机关盒", en: "Vexing Puzzlebox", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'combat_start',
    effects: [{"op":"add_random_card","count":1,"to":"hand","freeTurn":true}],
    note: "忠实：随机 1 张牌加入手牌且本回合免费（freeTurn；下回合恢复费用）",
    zh_desc: "战斗开始时，将 1 张随机牌加入手牌，本回合可免费打出。",
    en_desc: "Vexing Puzzlebox",
  },
  {
    id: 'relic_white_beast_statue', zh: "白兽雕像", en: "White Beast Statue", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'passive',
    effects: [],
    note: "忠实：战斗奖励必定出现药水（run.ts finishBattle 特判）",
    zh_desc: "战斗奖励必定出现药水。",
    en_desc: "White Beast Statue",
  },
  {
    id: 'relic_white_star', zh: "白星", en: "White Star", rarity: 'relic',
    rarity_key: "rare", pool: "shared",
    trigger: 'combat_win',
    condition: {"type":"enemy_is_elite"},
    effects: [{"op":"extra_card_reward","count":2,"rarity":"rare"}],
    note: "忠实：精英战额外 1 次卡牌奖励（extra_card_reward）",
    zh_desc: "精英敌人额外掉落 1 次稀有卡牌奖励。",
    en_desc: "White Star",
  },
  {
    id: 'relic_belt_buckle', zh: "腰带扣", en: "Belt Buckle", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    condition: {"type":"no_potion"},
    passives: {"dex_when_no_potion":2},
    effects: [],
    note: "忠实：无药水时 +2 敏捷（passives.dex_when_no_potion）",
    zh_desc: "当你没有药水时，获得 2 点敏捷。",
    en_desc: "Belt Buckle",
  },
  {
    id: 'relic_bread', zh: "面包", en: "Bread", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'turn_start',
    extra_triggers: [{"trigger":"turn_start","condition":{"type":"turn_number","value":1},"effects":[{"op":"gain_energy","amount":-2}]}],
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量、第 1 回合额外 -2 能量",
    zh_desc: "每回合 +1 能量，但第 1 回合会失去 2 点能量。",
    en_desc: "Bread",
  },
  {
    id: 'relic_brimstone', zh: "硫磺", en: "Brimstone", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'turn_start',
    effects: [{"op":"apply_status","status":"strength","stacks":2,"target":"self"},{"op":"apply_status","status":"strength","stacks":1,"target":"all_enemies"}],
    zh_desc: "每回合开始时，你获得 2 点力量，所有敌人获得 1 点力量。",
    en_desc: "At the start of your turn, gain 2 Strength and ALL enemies gain 1 Strength.",
  },
  {
    id: 'relic_burning_sticks', zh: "燃烧木棍", en: "Burning Sticks", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'on_exhaust',
    limit: { once_per_combat: true },
    condition: {"type":"card_type","value":"skill"},
    effects: [{"op":"copy_last_exhausted_card"}],
    note: "忠实：本场首次消耗技能牌 → 复制入手",
    zh_desc: "每场战斗第一次消耗技能牌时，将其复制品加入手牌。",
    en_desc: "Burning Sticks",
  },
  {
    id: 'relic_cauldron', zh: "大锅", en: "Cauldron", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'pick_up',
    effects: [{"op":"grant_potion","count":5}],
    note: "忠实：拾取时获得 5 瓶随机药水",
    zh_desc: "拾取时，制作 5 瓶随机药水。",
    en_desc: "Cauldron",
  },
  {
    id: 'relic_chemical_x', zh: "化学物 X", en: "Chemical X", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    passives: {"x_cost_bonus":2},
    effects: [],
    note: "忠实：X 费牌效果数值 +2（passives.x_cost_bonus，伤害/格挡）",
    zh_desc: "X 费牌的效果数值 +2。",
    en_desc: "Chemical X",
  },
  {
    id: 'relic_dingy_rug', zh: "肮脏地毯", en: "Dingy Rug", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    effects: [],
    note: "忠实：卡牌奖励池本就包含中立/无色牌（run.ts cardPoolOf）",
    zh_desc: "卡牌奖励可以包含无色牌。",
    en_desc: "Dingy Rug",
  },
  {
    id: 'relic_dollys_mirror', zh: "多利之镜", en: "Dolly's Mirror", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'pick_up',
    effects: [{"op":"duplicate_card","count":1}],
    note: "忠实：通过选牌 UI 复制牌组中的牌（duplicate_card / fullRun 已消费该 pendingChoice）",
    zh_desc: "拾取时，复制牌组中 1 张牌。",
    en_desc: "Dolly's Mirror",
  },
  {
    id: 'relic_dragon_fruit', zh: "火龙果", en: "Dragon Fruit", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    passives: {"gold_to_maxhp":1},
    effects: [],
    note: "忠实：每获得一次金币最大生命 +1（passives.gold_to_maxhp）",
    zh_desc: "每当你获得金币，最大生命 +1。",
    en_desc: "Dragon Fruit",
  },
  {
    id: 'relic_ghost_seed', zh: "幽灵种子", en: "Ghost Seed", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    passives: {"ethereal_basics":true},
    effects: [],
    note: "忠实：所有基础打击/防御每场战斗获得虚无（效果等价于永久改牌组）",
    zh_desc: "打击与防御获得「虚无」。",
    en_desc: "Ghost Seed",
  },
  {
    id: 'relic_kifuda', zh: "木札", en: "Kifuda", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_start',
    effects: [{"op":"enchant_random","card_type":"any","enchant":"nimble","value":2,"count":3}],
    note: "忠实（战斗内附魔）：原效果是拾取时给卡牌附魔，这里改为每场战斗开始时随机附魔",
    zh_desc: "每场战斗开始时，随机使 3 张牌获得「伶俐 2」（格挡 +2）。",
    en_desc: "At the start of combat, enchant 3 random cards with Nimble 2 (+2 Block).",
  },
  {
    id: 'relic_lava_lamp', zh: "熔岩灯", en: "Lava Lamp", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_win',
    condition: {"type":"no_damage_taken"},
    effects: [{"op":"upgrade_next_reward"}],
    note: "忠实：未受伤则本次卡牌奖励全部升级（upgrade_next_reward）",
    zh_desc: "若本场战斗未受到伤害，卡牌奖励中的牌全部已升级。",
    en_desc: "Lava Lamp",
  },
  {
    id: 'relic_lees_waffle', zh: "李家华夫饼", en: "Lee's Waffle", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'pick_up',
    effects: [{"op":"max_hp","amount":7},{"op":"heal","amount":999,"target":"self"}],
    note: "忠实：最大生命 +7 并回满",
    zh_desc: "拾取时，最大生命 +7 并回满生命。",
    en_desc: "Lee's Waffle",
  },
  {
    id: 'relic_membership_card', zh: "会员卡", en: "Membership Card", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    passives: {"shop_discount":0.5},
    effects: [],
    note: "忠实：商店 5 折（passives.shop_discount）",
    zh_desc: "所有商店商品半价。",
    en_desc: "Membership Card",
  },
  {
    id: 'relic_miniature_tent', zh: "微型帐篷", en: "Miniature Tent", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'rest',
    effects: [],
    note: "忠实：休息面板可连续做「回血 / 升级」，做完任意数量再离开",
    zh_desc: "在休息处可以选择任意数量的选项。",
    en_desc: "Miniature Tent",
  },
  {
    id: 'relic_mystic_lighter', zh: "神秘打火机", en: "Mystic Lighter", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_start',
    effects: [{"op":"enchant_random","card_type":"attack","enchant":"sharp","value":9,"count":1}],
    note: "忠实：攻击牌额外造成 9 点伤害（战斗开始随机附魔）",
    zh_desc: "每场战斗开始时，随机使 1 张攻击牌获得「锋利 9」（伤害 +9）。",
    en_desc: "At the start of combat, enchant 1 random Attack with Sharp 9 (+9 damage).",
  },
  {
    id: 'relic_orrery', zh: "星系仪", en: "Orrery", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'pick_up',
    effects: [{"op":"card_reward_pick","kinds":["any","any","any","any","any"],"title":"星系仪"}],
    note: "忠实：5 次三选一卡牌奖励（挂起队列，界面逐组选择）",
    zh_desc: "拾取时，获得 5 次卡牌奖励（每次三选一，选 1 张加入牌组）。",
    en_desc: "Orrery",
  },
  {
    id: 'relic_punch_dagger', zh: "拳刃", en: "Punch Dagger", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_start',
    effects: [{"op":"enchant_random","card_type":"attack","enchant":"sharp","value":5,"count":1}],
    note: "忠实（战斗内附魔）：原效果是拾取时给卡牌附魔，这里改为每场战斗开始时随机附魔",
    zh_desc: "每场战斗开始时，随机使 1 张攻击牌获得「锋利 5」（伤害 +5）。",
    en_desc: "At the start of combat, enchant 1 random Attack with Sharp 5 (+5 damage).",
  },
  {
    id: 'relic_ringing_triangle', zh: "三角铃鼓", en: "Ringing Triangle", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'turn_start',
    condition: {"type":"turn_number","value":1},
    effects: [{"op":"apply_status","status":"retain_this_turn","stacks":1,"target":"self"}],
    zh_desc: "第一回合结束时保留所有手牌。",
    en_desc: "Ringing Triangle",
  },
  {
    id: 'relic_royal_stamp', zh: "王室印章", en: "Royal Stamp", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_start',
    effects: [{"op":"enchant_random","card_type":"any","enchant":"sharp","value":2,"count":1}],
    note: "忠实（战斗内附魔）：原效果是拾取时给卡牌附魔，这里改为每场战斗开始时随机附魔",
    zh_desc: "每场战斗开始时，随机使 1 张牌获得「锋利 2」（伤害 +2）。",
    en_desc: "At the start of combat, enchant 1 random card with Sharp 2 (+2 damage).",
  },
  {
    id: 'relic_screaming_flagon', zh: "尖叫酒壶", en: "Screaming Flagon", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'turn_end',
    condition: {"type":"hand_empty"},
    effects: [{"op":"damage","amount":20,"target":"all_enemies"}],
    note: "忠实：回合末无手牌时全体 20 伤害",
    zh_desc: "回合结束时若你的手牌为空，对所有敌人造成 20 点伤害。",
    en_desc: "Screaming Flagon",
  },
  {
    id: 'relic_sling_of_courage', zh: "勇气投石索", en: "Sling of Courage", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_start',
    condition: {"type":"enemy_is_elite"},
    effects: [{"op":"apply_status","status":"strength","stacks":2,"target":"self"}],
    note: "忠实：仅精英战开始 +2 力量",
    zh_desc: "仅精英战开始时，获得 2 点力量。",
    en_desc: "Sling of Courage",
  },
  {
    id: 'relic_the_abacus', zh: "算盘", en: "The Abacus", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'passive',
    effects: [],
    note: "忠实：每次洗牌获得 6 格挡（engine 回合末特判）",
    zh_desc: "每当你洗牌时，获得 6 点格挡。",
    en_desc: "The Abacus",
  },
  {
    id: 'relic_toolbox', zh: "工具箱", en: "Toolbox", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_start',
    effects: [{"op":"card_choose","kind":"colorless","count":3}],
    note: "忠实：战斗内 3 张无色牌三选一加入手牌（pendingCardChoose）",
    zh_desc: "战斗开始时，从 3 张随机无色牌中选择 1 张加入手牌。",
    en_desc: "Toolbox",
  },
  {
    id: 'relic_wing_charm', zh: "羽翼护符", en: "Wing Charm", rarity: 'relic',
    rarity_key: "shop", pool: "shop",
    trigger: 'combat_win',
    effects: [{"op":"enchant_random","count":1,"type":"swift","value":1}],
    note: "忠实：每次卡牌奖励随机 1 张牌附魔「迅捷 1」（第一次打出该牌时抽 1 张）",
    zh_desc: "每次卡牌奖励中随机 1 张牌获得附魔「迅捷 1」。",
    en_desc: "Wing Charm",
  },
  {
    id: 'relic_anchor_fake', zh: "锚？？？", en: "Anchor???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    effects: [{"op":"block","amount":4,"target":"self"}],
    zh_desc: "锚？？？",
    en_desc: "Anchor???",
  },
  {
    id: 'relic_big_mushroom', zh: "大蘑菇", en: "Big Mushroom", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'pick_up',
    passives: {"draw_per_combat_minus":2},
    effects: [{"op":"max_hp","amount":20}],
    note: "忠实：最大生命 +20 且每场少抽 2 张（passives.draw_per_combat_minus）",
    zh_desc: "拾取时最大生命 +20；每场战斗开始时少抽 2 张牌。",
    en_desc: "Big Mushroom",
  },
  {
    id: 'relic_bing_bong', zh: "宾邦", en: "Bing Bong", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    passives: {"card_added_copy":true},
    effects: [],
    note: "忠实：加牌时额外复制 1 张（passives.card_added_copy）",
    zh_desc: "每当你往牌组中加入 1 张牌，额外加入 1 张相同的牌。",
    en_desc: "Bing Bong",
  },
  {
    id: 'relic_blood_vial_fake', zh: "小血瓶？？？", en: "Blood Vial???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    effects: [{"op":"heal","amount":1,"target":"self"}],
    zh_desc: "小血瓶？？？",
    en_desc: "Blood Vial???",
  },
  {
    id: 'relic_bone_tea', zh: "骨茶", en: "Bone Tea", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    effects: [],
    note: "忠实：仅下一场战斗升级起手（run.flags 一次性注入）",
    zh_desc: "仅下一场战斗开始时，升级你的初始手牌。",
    en_desc: "Bone Tea",
  },
  {
    id: 'relic_darkstone_periapt', zh: "黑石护符", en: "Darkstone Periapt", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    effects: [],
    note: "忠实：获得诅咒时最大生命 +6（run.ts card_added 特判）",
    zh_desc: "每当你获得 1 张诅咒，最大生命 +6。",
    en_desc: "Darkstone Periapt",
  },
  {
    id: 'relic_daughter_of_the_wind', zh: "风的女儿", en: "Daughter of the Wind", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'count_trigger',
    count: {"what":"attacks_played","every":1},
    effects: [{"op":"block","amount":1,"target":"self"}],
    zh_desc: "每当你打出 1 张攻击牌，获得 1 点格挡。",
    en_desc: "Daughter of the Wind",
  },
  {
    id: 'relic_dream_catcher', zh: "捕梦网", en: "Dream Catcher", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'rest',
    effects: [{"op":"card_reward_pick","kinds":["any"],"title":"捕梦网"}],
    note: "忠实：休息时获得 1 次三选一卡牌奖励（官方为任意自选；按玩家决定保持三选一并改判忠实）",
    zh_desc: "休息时，获得 1 次三选一卡牌奖励。",
    en_desc: "Dream Catcher",
  },
  {
    id: 'relic_ember_tea', zh: "余烬茶", en: "Ember Tea", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"strength","stacks":2,"target":"self"}],
    note: "忠实：5 场战斗内每场开始 +2 力量（run.ts flags 计时，用完移除）",
    zh_desc: "接下来 5 场战斗开始时获得 2 点力量。",
    en_desc: "Ember Tea",
  },
  {
    id: 'relic_forgotten_soul', zh: "遗忘之魂", en: "Forgotten Soul", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'on_exhaust',
    effects: [{"op":"damage","amount":1,"target":"random_enemy"}],
    zh_desc: "每当你消耗 1 张牌时，对一名随机敌人造成 1 点伤害。",
    en_desc: "Whenever you exhaust a card, deal 1 damage to a random enemy.",
  },
  {
    id: 'relic_fragrant_mushroom', zh: "芳香蘑菇", en: "Fragrant Mushroom", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'pick_up',
    effects: [{"op":"lose_hp","amount":15},{"op":"upgrade_random_cards","count":2}],
    note: "忠实：拾取时失去 15 生命 + 随机升级 2 张",
    zh_desc: "拾取时，失去 15 点生命，随机升级 2 张牌。",
    en_desc: "Fragrant Mushroom",
  },
  {
    id: 'relic_fresnel_lens', zh: "菲涅耳透镜", en: "Fresnel Lens", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    effects: [{"op":"enchant_random","card_type":"skill","enchant":"nimble","value":2,"count":1}],
    note: "忠实：格挡牌附魔「灵巧 2」（战斗开始随机附魔）",
    zh_desc: "每场战斗开始时，随机使 1 张技能牌获得「伶俐 2」（格挡 +2）。",
    en_desc: "At the start of combat, enchant 1 random Skill with Nimble 2 (+2 Block).",
  },
  {
    id: 'relic_hand_drill', zh: "手钻", en: "Hand Drill", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    effects: [],
    note: "忠实：破格挡时给 2 层易伤（damage.ts 特判）",
    zh_desc: "每当你突破敌人格挡时，给予其 2 层易伤。",
    en_desc: "Hand Drill",
  },
  {
    id: 'relic_happy_flower_fake', zh: "开心小花？？？", en: "Happy Flower???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'turn_start',
    condition: {"type":"turn_number_mod","value":5},
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每 5 回合 +1 能量",
    zh_desc: "每 5 个回合获得 1 点能量。",
    en_desc: "Happy Flower???",
  },
  {
    id: 'relic_history_course', zh: "历史课", en: "History Course", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'turn_start',
    effects: [{"op":"copy_last_played_card"}],
    note: "忠实：复制上回合最后打出的攻击/技能牌",
    zh_desc: "回合开始时，将上回合最后打出的攻击/技能牌的复制品加入手牌。",
    en_desc: "History Course",
  },
  {
    id: 'relic_lees_waffle_fake', zh: "李家华夫饼？？？", en: "Lee's Waffle???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'pick_up',
    effects: [{"op":"heal_pct","pct":10}],
    note: "忠实：回复 10% 最大生命",
    zh_desc: "拾取时，回复 10% 生命。",
    en_desc: "Lee's Waffle???",
  },
  {
    id: 'relic_lost_wisp', zh: "迷失鬼火", en: "Lost Wisp", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    extra_triggers: [{"trigger":"on_play_power","effects":[{"op":"damage","amount":8,"target":"all_enemies"}]}],
    effects: [],
    note: "忠实：每打出能力牌全体 8 伤害（extra_triggers on_play_power）",
    zh_desc: "每当你打出能力牌，对所有敌人造成 8 点伤害。",
    en_desc: "Lost Wisp",
  },
  {
    id: 'relic_mango_fake', zh: "芒果？？？", en: "Mango???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'pick_up',
    effects: [{"op":"max_hp","amount":3}],
    zh_desc: "芒果？？？",
    en_desc: "Mango???",
  },
  {
    id: 'relic_maw_bank', zh: "巨口储蓄罐", en: "Maw Bank", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'floor_climb',
    effects: [{"op":"gain_gold","amount":12}],
    note: "忠实：每层 +12 金币，商店消费后失效（run.ts 特判）",
    zh_desc: "每攀爬 1 层获得 12 金币；一旦在商店消费，此效果永久失效。",
    en_desc: "Maw Bank",
  },
  {
    id: 'relic_mr_struggles', zh: "抱抱先生", en: "Mr. Struggles", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'turn_start',
    effects: [{"op":"damage","amount":0,"amount_from_turn":true,"target":"all_enemies"}],
    note: "忠实：伤害等于当前回合数（amount_from_turn）",
    zh_desc: "回合开始时，对所有敌人造成等于当前回合数的伤害。",
    en_desc: "Mr. Struggles",
  },
  {
    id: 'relic_orichalcum_fake', zh: "奥利哈钢？？？", en: "Orichalcum???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'turn_end',
    condition: {"type":"block_at_most","value":0},
    effects: [{"op":"block","amount":3,"target":"self"}],
    note: "忠实：无格挡时回合末获得 3 格挡",
    zh_desc: "回合结束时若你没有格挡，获得 3 点格挡。",
    en_desc: "Orichalcum???",
  },
  {
    id: 'relic_pollinous_core', zh: "花粉核心", en: "Pollinous Core", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'turn_start',
    condition: {"type":"turn_number_mod","value":4},
    effects: [{"op":"draw","count":2}],
    note: "忠实：每 4 回合抽 2",
    zh_desc: "每 4 个回合额外抽 2 张牌。",
    en_desc: "Pollinous Core",
  },
  {
    id: 'relic_royal_poison', zh: "王室猛毒", en: "Royal Poison", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    effects: [{"op":"lose_hp","amount":4,"target":"self","ignore_block":true}],
    note: "忠实：每场战斗开始失去 4 点生命",
    zh_desc: "每场战斗开始时失去 4 点生命。",
    en_desc: "Royal Poison",
  },
  {
    id: 'relic_snecko_eye_fake', zh: "异蛇之眼？？？", en: "Snecko Eye???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    passives: {"confused":true},
    effects: [{"op":"add_random_card","count":1,"to":"hand"}],
    note: "忠实：战斗开始获得混乱",
    zh_desc: "战斗开始时获得混乱（抽到的牌费用随机）。",
    en_desc: "Snecko Eye???",
  },
  {
    id: 'relic_strike_dummy_fake', zh: "打击木偶？？？", en: "Strike Dummy???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    passives: {"strike_flat":1},
    effects: [],
    note: "忠实：打击类牌 +1 伤害（passives.strike_flat）",
    zh_desc: "名称含「打击」的牌额外造成 1 点伤害。",
    en_desc: "Strike Dummy???",
  },
  {
    id: 'relic_sword_of_jade', zh: "玉之剑", en: "Sword of Jade", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"strength","stacks":3,"target":"self"}],
    zh_desc: "玉之剑",
    en_desc: "Sword of Jade",
  },
  {
    id: 'relic_tea_of_discourtesy', zh: "无礼之茶", en: "Tea of Discourtesy", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    effects: [],
    note: "忠实：仅下一场战斗洗入 2 张晕眩（run.flags 一次性注入）",
    zh_desc: "下一场战斗开始时，将 2 张「晕眩」洗入抽牌堆。",
    en_desc: "Tea of Discourtesy",
  },
  {
    id: 'relic_the_boot', zh: "发条靴", en: "The Boot", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'passive',
    passives: {"boot_min":5},
    effects: [],
    note: "忠实：未被格挡伤害 ≤4 时提升到 5（passives.boot_min）",
    zh_desc: "你造成的未被格挡的攻击伤害不会低于 5 点。",
    en_desc: "The Boot",
  },
  {
    id: 'relic_the_chosen_cheese', zh: "天选芝士", en: "The Chosen Cheese", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_win',
    effects: [{"op":"max_hp","amount":1}],
    zh_desc: "天选芝士",
    en_desc: "The Chosen Cheese",
  },
  {
    id: 'relic_venerable_tea_set_fake', zh: "古茶具套装？？？", en: "Venerable Tea Set???", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_start',
    condition: {"type":"after_rest"},
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：仅休息后的下一场战斗 +1 能量（after_rest 条件）",
    zh_desc: "休息后的下一场战斗开始时，额外获得 1 点能量。",
    en_desc: "Venerable Tea Set???",
  },
  {
    id: 'relic_wongos_mystery_ticket', zh: "旺购神秘券", en: "Wongo's Mystery Ticket", rarity: 'relic',
    rarity_key: "event", pool: "event",
    trigger: 'combat_win',
    condition: {"type":"battle_count_mod","value":7},
    effects: [{"op":"grant_relic","count":2}],
    once_per_run: true,
    note: "近似：官方为 5 场战斗后 3 件；按用户要求改为累计 7 场后 2 件、整局仅一次（平衡调整）",
    zh_desc: "累计赢得 7 场战斗后，获得 2 件随机遗物（整局仅一次）。",
    en_desc: "Wongo's Mystery Ticket",
  },
  {
    id: 'relic_alchemical_coffer', zh: "炼金箱", en: "Alchemical Coffer", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"potion_slots","amount":4},{"op":"fill_potions"}],
    note: "忠实：+4 药水栏并立即用随机药水填满",
    zh_desc: "拾取时，获得 4 个装满随机药水的药水栏位。",
    en_desc: "Alchemical Coffer",
  },
  {
    id: 'relic_arcane_scroll', zh: "奥术卷轴", en: "Arcane Scroll", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"add_random_card","count":1,"rarity":"rare"}],
    note: "忠实：随机 1 张稀有牌加入牌组",
    zh_desc: "拾取时，获得 1 张随机稀有牌加入牌组。",
    en_desc: "Arcane Scroll",
  },
  {
    id: 'relic_archaic_tooth', zh: "古老牙齿", en: "Archaic Tooth", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"transform_cards","count":1,"scope":"basic"}],
    note: "忠实：变化 1 张基础牌",
    zh_desc: "拾取时，变化牌组中的 1 张基础牌。",
    en_desc: "Archaic Tooth",
  },
  {
    id: 'relic_astrolabe', zh: "星盘", en: "Astrolabe", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"transform_cards","count":3,"upgrade":true}],
    note: "忠实：变化 3 张牌并升级",
    zh_desc: "拾取时，变化牌组中的 3 张牌并将其升级。",
    en_desc: "Astrolabe",
  },
  {
    id: 'relic_beautiful_bracelet', zh: "华美手镯", en: "Beautiful Bracelet", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"enchant_random","type":"swift","value":3,"count":3}],
    note: "忠实：拾取时给 3 张牌附魔「迅捷 3」（第一次打出抽 3 张牌）",
    zh_desc: "拾取时，为 3 张牌附魔「迅捷 3」。",
    en_desc: "Beautiful Bracelet",
  },
  {
    id: 'relic_black_star', zh: "黑星", en: "Black Star", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_win',
    condition: {"type":"enemy_is_elite"},
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"grant_relic","count":1}],
    note: "忠实：精英战额外掉落 1 件遗物",
    zh_desc: "精英敌人被击败时额外掉落 1 件遗物。",
    en_desc: "Black Star",
  },
  {
    id: 'relic_blessed_antler', zh: "赐福鹿角", en: "Blessed Antler", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    extra_triggers: [{"trigger":"combat_start","effects":[{"op":"add_card","card_id":"status_dazed","count":3,"to":"draw_pile"}]}],
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量与战斗开始洗入 3 张「晕眩」均已表达",
    zh_desc: "每回合获得 1 点能量；战斗开始时将 3 张「晕眩」洗入抽牌堆。",
    en_desc: "Blessed Antler",
  },
  {
    id: 'relic_blood_soaked_rose', zh: "血染玫瑰", en: "Blood-Soaked Rose", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    extra_triggers: [{"trigger":"pick_up","effects":[{"op":"add_card","card_id":"curse_enthralled","to":"deck"}]}],
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：「执迷」诅咒与每回合 +1 能量均已表达",
    zh_desc: "拾取时，加入 1 张「执迷」；每回合开始时获得 1 点能量。",
    en_desc: "Blood-Soaked Rose",
  },
  {
    id: 'relic_booming_conch', zh: "轰鸣海螺", en: "Booming Conch", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    condition: {"type":"enemy_is_elite"},
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"draw","count":2},{"op":"gain_energy","amount":1}],
    note: "忠实：仅精英战开始 +2 抽 +1 能量",
    zh_desc: "仅精英战开始时，额外抽 2 张牌并获得 1 点能量。",
    en_desc: "Booming Conch",
  },
  {
    id: 'relic_brilliant_scarf', zh: "艳丽围巾", en: "Brilliant Scarf", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    passives: {"nth_card_free":5},
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [],
    note: "忠实：每回合第 5 张牌免费（passives.nth_card_free）",
    zh_desc: "每回合从手牌打出的第 5 张牌费用为 0。",
    en_desc: "Brilliant Scarf",
  },
  {
    id: 'relic_calling_bell', zh: "召唤铃铛", en: "Calling Bell", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"add_card","card_id":"curse_bell","to":"deck"},{"op":"grant_relic","count":3}],
    note: "忠实：独特诅咒用卡池中为此预留的「铃铛的诅咒」+ 3 件随机遗物",
    zh_desc: "拾取时，获得 1 个独特诅咒「铃铛的诅咒」和 3 件遗物。",
    en_desc: "Calling Bell",
  },
  {
    id: 'relic_choices_paradox', zh: "选择悖论", en: "Choices Paradox", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"card_choose","kind":"any","count":5,"retain":true}],
    note: "忠实：5 张随机牌选 1 加入手牌且带保留（CardInstance.retain）",
    zh_desc: "战斗开始时，从 5 张随机牌中选择 1 张加入手牌，该牌获得「保留」。",
    en_desc: "Choices Paradox",
  },
  {
    id: 'relic_claws', zh: "利爪", en: "Claws", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"transform_cards","count":6}],
    note: "忠实：变化至多 6 张牌（原版变为「撕咬」，此处随机变化）",
    zh_desc: "拾取时，变化牌组中至多 6 张牌。",
    en_desc: "Upon pickup, transform up to 6 cards in your deck.",
  },
  {
    id: 'relic_crossbow', zh: "十字弓", en: "Crossbow", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"add_random_card","rarity":"common","type":"attack","to":"hand","free":true}],
    note: "忠实：随机攻击牌入手且免费（free 参数）",
    zh_desc: "回合开始时，将 1 张随机攻击牌加入手牌，本回合可免费打出。",
    en_desc: "Crossbow",
  },
  {
    id: 'relic_cursed_pearl', zh: "诅咒珍珠", en: "Cursed Pearl", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"add_card","card_id":"curse_greed","to":"deck"},{"op":"gain_gold","amount":333}],
    note: "忠实：加入 STS2 同名诅咒「贪婪」+ 333 金币",
    zh_desc: "拾取时，获得卡牌「贪婪」，并获得 333 金币。",
    en_desc: "Cursed Pearl",
  },
  {
    id: 'relic_delicate_frond', zh: "娇嫩蕨草", en: "Delicate Frond", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"fill_potions"}],
    note: "忠实：填满所有空药水栏位",
    zh_desc: "拾取时，用随机药水填满所有空药水栏位。",
    en_desc: "Delicate Frond",
  },
  {
    id: 'relic_diamond_diadem', zh: "钻石头冠", en: "Diamond Diadem", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    passives: {"block_retain":20},
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"block","amount":20,"target":"self"}],
    note: "忠实：开局 20 点格挡保留到第 2 回合（passives.block_retain）",
    zh_desc: "战斗开始时获得 20 点格挡，该格挡在第 2 回合开始前不被移除。",
    en_desc: "Diamond Diadem",
  },
  {
    id: 'relic_distinguished_cape', zh: "卓越斗篷", en: "Distinguished Cape", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"max_hp","amount":-9},{"op":"add_specific_card","card_ids":["special_apparition"],"count":3}],
    note: "忠实：最大生命 -9 + 3 张「灵体」（1 费获得无相、消耗）",
    zh_desc: "拾取时，失去 9 点最大生命，并将 3 张「灵体」加入牌组。",
    en_desc: "Distinguished Cape",
  },
  {
    id: 'relic_driftwood', zh: "浮木", en: "Driftwood", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [],
    note: "忠实：每场战斗的卡牌奖励可重掷 1 次（奖励面板「重掷」按钮）",
    zh_desc: "每次卡牌奖励可以重掷 1 次。",
    en_desc: "Driftwood",
  },
  {
    id: 'relic_dusty_tome', zh: "尘封魔典", en: "Dusty Tome", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"add_specific_card","card_ids":["special_apotheosis","special_apparition","special_chrysalis","special_metamorphosis"],"count":1}],
    note: "忠实：从 4 张先古牌中随机获得 1 张",
    zh_desc: "拾取时，获得 1 张随机先古牌。",
    en_desc: "Dusty Tome",
  },
  {
    id: 'relic_ectoplasm', zh: "灵体外质", en: "Ectoplasm", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    passives: {"no_gold":true},
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量且不能再获得金币（passives.no_gold）",
    zh_desc: "每回合 +1 能量，但不能再获得金币。",
    en_desc: "Ectoplasm",
  },
  {
    id: 'relic_electric_shrymp', zh: "放电异虾", en: "Electric Shrymp", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"enchant_random","card_type":"skill","enchant":"nimble","value":2,"count":1}],
    note: "忠实：技能牌附魔（战斗开始随机附魔）",
    zh_desc: "每场战斗开始时，随机使 1 张技能牌获得「伶俐 2」（格挡 +2）。",
    en_desc: "At the start of combat, enchant 1 random Skill with Nimble 2 (+2 Block).",
  },
  {
    id: 'relic_empty_cage', zh: "空鸟笼", en: "Empty Cage", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"remove_cards","count":2}],
    note: "忠实：拾取时移除 2 张牌",
    zh_desc: "拾取时，从牌组中移除 2 张牌。",
    en_desc: "Empty Cage",
  },
  {
    id: 'relic_fiddle', zh: "小提琴", en: "Fiddle", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    passives: {"no_draw_mid_turn":true},
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"draw","count":2}],
    note: "忠实：每回合额外抽 2 张，但回合进行中不能再抽牌（passives.no_draw_mid_turn）",
    zh_desc: "每回合额外抽 2 张牌，但回合开始后不能再抽牌。",
    en_desc: "Fiddle",
  },
  {
    id: 'relic_fishing_rod', zh: "钓鱼竿", en: "Fishing Rod", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_win',
    condition: {"type":"all","of":[{"type":"enemy_is_normal"},{"type":"battle_count_mod","value":3}]},
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"upgrade_random_cards","count":1}],
    note: "忠实：每 3 场普通战斗随机升级 1 张（run 层组合条件）",
    zh_desc: "每 3 场普通战斗后，随机升级 1 张牌。",
    en_desc: "Fishing Rod",
  },
  {
    id: 'relic_glass_eye', zh: "玻璃眼珠", en: "Glass Eye", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"card_reward_pick","kinds":["common","common","uncommon","uncommon","rare"],"title":"玻璃眼珠"}],
    note: "忠实：2 普 + 2 罕 + 1 稀共 5 次三选一",
    zh_desc: "拾取时，获得 5 次卡牌奖励：2 组普通、2 组罕见、1 组稀有。",
    en_desc: "Glass Eye",
  },
  {
    id: 'relic_glitter', zh: "亮片", en: "Glitter", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"future_rewards_enchant","type":"glam"}],
    note: "忠实：之后所有卡牌奖励附魔「华彩」（每场战斗可重放一次）",
    zh_desc: "之后的所有卡牌奖励附魔「华彩」。",
    en_desc: "Glitter",
  },
  {
    id: 'relic_golden_pearl', zh: "金色珍珠", en: "Golden Pearl", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"gain_gold","amount":150}],
    zh_desc: "金色珍珠",
    en_desc: "Golden Pearl",
  },
  {
    id: 'relic_hefty_tablet', zh: "沉重石板", en: "Hefty Tablet", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"grant_rare_card_choice","count":3},{"op":"add_card","card_id":"curse_pain","to":"deck"}],
    note: "忠实：稀有牌三选一（pendingRareChoice）+ 受伤诅咒",
    zh_desc: "拾取时，从 3 张稀有牌中选择 1 张加入牌组，并加入 1 张「受伤」。",
    en_desc: "Hefty Tablet",
  },
  {
    id: 'relic_iron_club', zh: "铁棒", en: "Iron Club", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'count_trigger',
    count: {"what":"cards_played","every":4},
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"draw","count":1}],
    zh_desc: "每打出 4 张牌，抽 1 张牌。",
    en_desc: "Every 4 cards you play, draw 1 card.",
  },
  {
    id: 'relic_jeweled_mask', zh: "宝石面具", en: "Jeweled Mask", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"search_draw_pile","card_type":"power","free":true}],
    note: "忠实：抽牌堆随机能力牌入手且免费（free 参数）",
    zh_desc: "战斗开始时，将抽牌堆中 1 张随机能力牌加入手牌，本场可免费打出。",
    en_desc: "Jeweled Mask",
  },
  {
    id: 'relic_jewelry_box', zh: "珠宝盒", en: "Jewelry Box", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"add_card","card_id":"special_apotheosis"}],
    note: "忠实：加入先古牌「神化」（2 费升级本场所有牌）",
    zh_desc: "拾取时，将 1 张「神化」加入牌组。",
    en_desc: "Jewelry Box",
  },
  {
    id: 'relic_kaleidoscope', zh: "万花筒", en: "Kaleidoscope", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"card_reward_pick","kinds":["any","any"],"title":"万花筒"}],
    note: "忠实：奖励池包含其他角色的牌（跨职业奖励）",
    zh_desc: "拾取时，获得 2 次卡牌奖励；这些奖励里会出现其他职业的牌。",
    en_desc: "Kaleidoscope",
  },
  {
    id: 'relic_large_capsule', zh: "巨大扭蛋", en: "Large Capsule", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"grant_relic","count":2},{"op":"add_card","basic_attack":true},{"op":"add_card","basic_defense":true}],
    note: "忠实：2 件遗物 + 当前职业基础打击/防御各 1 张",
    zh_desc: "拾取时，获得 2 件随机遗物，并加入 1 张「打击」与 1 张「防御」。",
    en_desc: "Large Capsule",
  },
  {
    id: 'relic_lava_rock', zh: "熔岩石", en: "Lava Rock", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_win',
    condition: {"type":"all","of":[{"type":"enemy_is_boss"},{"type":"act_number","value":1}]},
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"grant_relic","count":2}],
    note: "忠实：第一阶段 Boss 额外 2 件遗物",
    zh_desc: "第 1 层 Boss 额外掉落 2 件遗物。",
    en_desc: "Lava Rock",
  },
  {
    id: 'relic_lead_paperweight', zh: "铅制镇纸", en: "Lead Paperweight", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"card_reward_pick","kinds":["colorless"],"choices":2,"title":"铅制镇纸"}],
    note: "忠实：2 张无色牌二选一加入牌组（choices=2）",
    zh_desc: "拾取时，从 2 张无色牌中选择 1 张加入牌组。",
    en_desc: "Lead Paperweight",
  },
  {
    id: 'relic_leafy_poultice', zh: "树叶药膏", en: "Leafy Poultice", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"transform_cards","count":2},{"op":"max_hp","amount":-12}],
    note: "忠实：变化 2 张牌并失去 12 点最大生命",
    zh_desc: "拾取时，变化牌组中的 2 张牌，并失去 12 点最大生命。",
    en_desc: "Leafy Poultice",
  },
  {
    id: 'relic_looming_fruit', zh: "布质果实", en: "Looming Fruit", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"max_hp","amount":31}],
    zh_desc: "布质果实",
    en_desc: "Looming Fruit",
  },
  {
    id: 'relic_lords_parasol', zh: "领主阳伞", en: "Lord's Parasol", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'shop_enter',
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [],
    note: "忠实：进入商店直接获得全部商品（不扣金币，删卡服务除外）",
    zh_desc: "遇到商人时，立即获得他出售的全部物品。",
    en_desc: "Lord's Parasol",
  },
  {
    id: 'relic_lost_coffer', zh: "失物盒", en: "Lost Coffer", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"card_reward_pick","kinds":["any"],"title":"失物盒"},{"op":"grant_potion","count":1}],
    note: "忠实：1 次三选一卡牌奖励 + 1 瓶随机药水",
    zh_desc: "拾取时，获得 1 次卡牌奖励和 1 瓶随机药水。",
    en_desc: "Lost Coffer",
  },
  {
    id: 'relic_meat_cleaver', zh: "切肉刀", en: "Meat Cleaver", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'rest',
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [],
    note: "忠实：每休息处 1 次，删除 2 张牌并永久 +5 最大生命（用户口径）",
    zh_desc: "在休息处可以进行「烹饪」（每个休息处限 1 次）：删除 2 张牌，永久 +5 最大生命。",
    en_desc: "Meat Cleaver",
  },
  {
    id: 'relic_music_box', zh: "音乐盒", en: "Music Box", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'on_attack_played',
    limit: { per_turn: true },
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"copy_played_card_ethereal"}],
    note: "忠实：每回合首张攻击牌的虚无复制品入手",
    zh_desc: "本回合打出第 1 张攻击牌时，将其「虚无」复制品加入手牌。",
    en_desc: "Music Box",
  },
  {
    id: 'relic_neows_sacrifice', zh: "涅奥的牺牲", en: "Neow's Sacrifice", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"grant_specific_potion","potion_id":"potion_ambergris"},{"op":"add_card","card_id":"curse_guilty"}],
    note: "忠实：拾取时获得 1 瓶龙涎香（回复 50% 最大生命；战斗中使用额外进行一个回合）与 1 张「愧疚」诅咒；属涅奥诅咒池（v75 修正：以前缺 ancient_group 会混进普通随机池）",
    zh_desc: "拾取时，获得 1 瓶「龙涎香」，并将 1 张「愧疚」加入牌组。",
    en_desc: "Neow's Sacrifice",
  },
  {
    id: 'relic_neows_talisman', zh: "涅奥的护符", en: "Neow's Talisman", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"upgrade_cards_with_tag","tag":"strike","count":1},{"op":"upgrade_cards_with_tag","tag":"defense","count":1}],
    note: "忠实：按 tag 升级 1 张打击 + 1 张防御（基础防御牌已补 tag:defense）",
    zh_desc: "拾取时，升级 1 张「打击」和 1 张「防御」。",
    en_desc: "Neow's Talisman",
  },
  {
    id: 'relic_neows_torment', zh: "涅奥的苦痛", en: "Neow's Torment", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"add_card","card_id":"special_neows_fury"}],
    note: "忠实：加入「涅奥之怒」（1 费 10 伤 + 弃牌堆回收 2 张、消耗）",
    zh_desc: "拾取时，将 1 张「涅奥之怒」加入牌组。",
    en_desc: "Neow's Torment",
  },
  {
    id: 'relic_new_leaf', zh: "新叶", en: "New Leaf", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"transform_cards","count":1}],
    note: "忠实：变化 1 张牌",
    zh_desc: "拾取时，变化牌组中的 1 张牌。",
    en_desc: "New Leaf",
  },
  {
    id: 'relic_nutritious_oyster', zh: "营养牡蛎", en: "Nutritious Oyster", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"max_hp","amount":11},{"op":"heal","amount":11}],
    note: "忠实：拾取时最大生命 +11 并回复 11 点生命（生命不会留空）",
    zh_desc: "拾取时，最大生命 +11，并回复 11 点生命。",
    en_desc: "Nutritious Oyster",
  },
  {
    id: 'relic_nutritious_soup', zh: "营养汤", en: "Nutritious Soup", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"enchant_random","card_type":"attack","enchant":"sharp","value":2,"count":3}],
    note: "忠实：打击牌附魔（战斗开始随机附魔攻击牌）",
    zh_desc: "每场战斗开始时，随机使 3 张攻击牌获得「锋利 2」（伤害 +2）。",
    en_desc: "At the start of combat, enchant 3 random Attacks with Sharp 2 (+2 damage).",
  },
  {
    id: 'relic_paels_blood', zh: "佩尔之血", en: "Pael's Blood", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"draw","count":1}],
    zh_desc: "佩尔之血",
    en_desc: "Pael's Blood",
  },
  {
    id: 'relic_paels_claw', zh: "佩尔之爪", en: "Pael's Claw", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"enchant_random","card_type":"skill","enchant":"nimble","value":2,"count":3}],
    note: "忠实：防御牌附魔「黏糊」（战斗开始随机附魔技能牌）",
    zh_desc: "每场战斗开始时，随机使 3 张技能牌获得「伶俐 2」（格挡 +2）。",
    en_desc: "At the start of combat, enchant 3 random Skills with Nimble 2 (+2 Block).",
  },
  {
    id: 'relic_paels_eye', zh: "佩尔之眼", en: "Pael's Eye", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [],
    note: "忠实：空过回合（未出牌就结束）消耗手牌并立刻再来一个回合（敌人不行动）",
    zh_desc: "每场战斗第一次空过回合时，消耗所有手牌并获得一个额外回合。",
    en_desc: "Pael's Eye",
  },
  {
    id: 'relic_paels_flesh', zh: "佩尔之肉", en: "Pael's Flesh", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    condition: {"type":"turn_number_at_least","value":3},
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：第 3 回合起每回合 +1 能量",
    zh_desc: "从第 3 回合开始，每回合额外获得 1 点能量。",
    en_desc: "Pael's Flesh",
  },
  {
    id: 'relic_paels_growth', zh: "佩尔的增生组织", en: "Pael's Growth", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"enchant_random","card_type":"any","enchant":"sharp","value":3,"count":1}],
    note: "忠实：1 张牌附魔（战斗开始随机附魔）",
    zh_desc: "每场战斗开始时，随机使 1 张牌获得「锋利 3」（伤害 +3）。",
    en_desc: "At the start of combat, enchant 1 random card with Sharp 3 (+3 damage).",
  },
  {
    id: 'relic_paels_horn', zh: "佩尔之角", en: "Pael's Horn", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"add_specific_card","card_ids":["special_relax"],"count":2}],
    note: "忠实：加入 2 张「放松」（3 费 15 格挡 + 下回合抽 2）",
    zh_desc: "拾取时，将 2 张「放松」加入牌组。",
    en_desc: "Pael's Horn",
  },
  {
    id: 'relic_paels_legion', zh: "佩尔的士兵", en: "Pael's Legion", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [],
    note: "忠实：就绪时下一张牌格挡翻倍，随后休眠 2 回合",
    zh_desc: "你从一张牌中获得的格挡翻倍，然后休眠 2 回合。",
    en_desc: "Pael's Legion",
  },
  {
    id: 'relic_paels_tears', zh: "佩尔之泪", en: "Pael's Tears", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    condition: {"type":"last_turn_energy_at_least","value":1},
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"gain_energy","amount":2}],
    note: "忠实：上回合有剩余能量则本回合 +2 能量",
    zh_desc: "若你上回合结束时还有未花费的能量，本回合额外获得 2 点能量。",
    en_desc: "Pael's Tears",
  },
  {
    id: 'relic_paels_tooth', zh: "佩尔之牙", en: "Pael's Tooth", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [{"op":"remove_cards","count":5}],
    note: "忠实：移除 5 张并记录；每场战斗后返还 1 张已升级",
    zh_desc: "拾取时移除 5 张牌；每场战斗结束后，随机返还其中 1 张（已升级）。",
    en_desc: "Pael's Tooth",
  },
  {
    id: 'relic_paels_wing', zh: "佩尔之翼", en: "Pael's Wing", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    ancient_group: "pael",
    ancient_act: 2,
    effects: [],
    note: "忠实：奖励面板「献祭」按钮，献祭 2 次换 1 件随机遗物",
    zh_desc: "可以把卡牌奖励献祭给佩尔，每献祭 2 次获得 1 件遗物。",
    en_desc: "Pael's Wing",
  },
  {
    id: 'relic_pandoras_box', zh: "潘多拉魔盒", en: "Pandora's Box", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"transform_cards","count":99,"scope":"basic"}],
    note: "忠实：变化所有基础牌（打击/防御）",
    zh_desc: "拾取时，变化牌组中的所有基础牌（打击与防御）。",
    en_desc: "Pandora's Box",
  },
  {
    id: 'relic_phial_holster', zh: "药瓶皮套", en: "Phial Holster", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"potion_slots","amount":1},{"op":"grant_potion","count":2}],
    note: "忠实：+1 药水栏 + 2 瓶随机药水",
    zh_desc: "拾取时，获得 1 个药水栏位和 2 瓶随机药水。",
    en_desc: "Phial Holster",
  },
  {
    id: 'relic_philosophers_stone', zh: "贤者之石", en: "Philosopher's Stone", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    extra_triggers: [{"trigger":"combat_start","effects":[{"op":"apply_status","status":"strength","stacks":1,"target":"all_enemies"}]}],
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量且所有敌人开局 +1 力量",
    zh_desc: "每回合 +1 能量，所有敌人开局 +1 力量。",
    en_desc: "Philosopher's Stone",
  },
  {
    id: 'relic_pomander', zh: "橙型香盒", en: "Pomander", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"upgrade_card_choose","count":1}],
    note: "忠实：拾取时升级 1 张牌（玩家自选）",
    zh_desc: "拾取时，升级任意 1 张牌。",
    en_desc: "Pomander",
  },
  {
    id: 'relic_precarious_shears', zh: "松动羊毛剪", en: "Precarious Shears", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"remove_cards","count":2},{"op":"lose_hp","amount":16}],
    note: "忠实：拾取时移除 2 张牌，并失去 16 点生命（当前生命）",
    zh_desc: "拾取时，从牌组中移除 2 张牌，并失去 16 点生命。",
    en_desc: "Precarious Shears",
  },
  {
    id: 'relic_precise_scissors', zh: "精准剪刀", en: "Precise Scissors", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"remove_cards","count":1}],
    note: "忠实：拾取时移除 1 张牌",
    zh_desc: "拾取时，从牌组中移除 1 张牌。",
    en_desc: "Precise Scissors",
  },
  {
    id: 'relic_preserved_fog', zh: "腌制活雾", en: "Preserved Fog", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"remove_cards","count":3},{"op":"add_card","card_id":"curse_folly","to":"deck","count":1}],
    note: "忠实：移除 3 张牌并加入 1 张「愚行」",
    zh_desc: "拾取时，从牌组中移除 3 张牌，并将 1 张「愚行」加入牌组。",
    en_desc: "Preserved Fog",
  },
  {
    id: 'relic_pumpkin_candle', zh: "南瓜蜡烛", en: "Pumpkin Candle", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量，5 场战斗后熄灭，可在休息处添火重新点燃",
    zh_desc: "每回合开始时获得 1 点能量；5 场战斗后熄灭，可以在休息处添火。",
    en_desc: "Pumpkin Candle",
  },
  {
    id: 'relic_radiant_pearl', zh: "发光珍珠", en: "Radiant Pearl", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"add_card","card_id":"special_cold_light"}],
    note: "忠实：加入「冷光」（0 费 +2 能量、保留、消耗）",
    zh_desc: "拾取时，将 1 张「冷光」加入牌组。",
    en_desc: "Radiant Pearl",
  },
  {
    id: 'relic_runic_pyramid', zh: "符文金字塔", en: "Runic Pyramid", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_end',
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"apply_status","status":"retain_hand","stacks":1,"target":"self"}],
    zh_desc: "在你的回合结束时，不再丢弃手牌。",
    en_desc: "At the end of your turn, you no longer discard your hand.",
  },
  {
    id: 'relic_sai', zh: "钗", en: "Sai", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"block","amount":7,"target":"self"}],
    zh_desc: "钗",
    en_desc: "Sai",
  },
  {
    id: 'relic_sand_castle', zh: "沙堡", en: "Sand Castle", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"upgrade_random_cards","count":6}],
    note: "忠实：随机升级 6 张",
    zh_desc: "拾取时，随机升级 6 张牌。",
    en_desc: "Sand Castle",
  },
  {
    id: 'relic_scroll_boxes', zh: "卷轴箱", en: "Scroll Boxes", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"card_pack_choice","packs":2,"size":3,"class_only":true}],
    note: "忠实：从 2 个卡牌包中选择 1 包（每包 3 张本职业牌）",
    zh_desc: "拾取时，从 2 包卡牌中选 1 包，把整包 3 张加入牌组。",
    en_desc: "Scroll Boxes",
  },
  {
    id: 'relic_seal_of_gold', zh: "黄金印", en: "Seal of Gold", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"exchange_gold_for_energy","gold":5,"energy":1}],
    note: "忠实：回合开始花 5 金币换 1 能量，战斗结束把金币带回 run",
    zh_desc: "回合开始时，花费 5 金币获得 1 点能量（金币不足则不触发）。",
    en_desc: "Seal of Gold",
  },
  {
    id: 'relic_sere_talon', zh: "原初之爪", en: "Sere Talon", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "vakuu",
    ancient_act: 3,
    effects: [{"op":"add_random_curse","count":2},{"op":"add_specific_card","card_ids":["special_wish"],"count":3}],
    note: "忠实：2 张随机诅咒 + 3 张「许愿」（0 费检索抽牌堆 1 张、消耗）",
    zh_desc: "拾取时，将 2 张随机诅咒和 3 张「许愿」加入牌组。",
    en_desc: "Sere Talon",
  },
  {
    id: 'relic_signet_ring', zh: "图章戒指", en: "Signet Ring", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "nonupeipe",
    ancient_act: 3,
    effects: [{"op":"gain_gold","amount":999}],
    zh_desc: "图章戒指",
    en_desc: "Signet Ring",
  },
  {
    id: 'relic_silken_tress', zh: "华美发束", en: "Silken Tress", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"clear_gold"},{"op":"glam_first_reward"}],
    note: "忠实：失去全部金币；第一次卡牌奖励全部附魔「华彩」",
    zh_desc: "拾取时失去所有金币，第一次卡牌奖励的牌附魔「华彩」。",
    en_desc: "Silken Tress",
  },
  {
    id: 'relic_silver_crucible', zh: "白银熔炉", en: "Silver Crucible", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [],
    note: "忠实：前 3 次奖励升级 + 首个宝箱为空（run.flags 计数）",
    zh_desc: "前 3 次卡牌奖励中的牌全部已升级，且第一个宝箱为空。",
    en_desc: "Silver Crucible",
  },
  {
    id: 'relic_small_capsule', zh: "小型扭蛋", en: "Small Capsule", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"grant_relic","count":1}],
    note: "忠实：拾取时获得 1 件随机遗物",
    zh_desc: "拾取时，获得 1 件随机遗物。",
    en_desc: "Small Capsule",
  },
  {
    id: 'relic_snecko_eye', zh: "异蛇之眼", en: "Snecko Eye", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    passives: {"confused":true},
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"draw","count":2}],
    note: "忠实：每回合额外抽 2 张且战斗开始获得混乱（passives.confused）",
    zh_desc: "每回合额外抽 2 张牌，战斗开始时获得混乱（抽到的牌费用随机）。",
    en_desc: "Snecko Eye",
  },
  {
    id: 'relic_sozu', zh: "添水", en: "Sozu", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    passives: {"no_potion":true},
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量且不能再获得药水（passives.no_potion）",
    zh_desc: "每回合 +1 能量，但不能再获得药水。",
    en_desc: "Sozu",
  },
  {
    id: 'relic_spiked_gauntlets', zh: "带刺手甲", en: "Spiked Gauntlets", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    passives: {"power_cost_plus":1},
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量且能力牌耗能 +1（passives.power_cost_plus）",
    zh_desc: "每回合 +1 能量，能力牌耗能 +1。",
    en_desc: "Spiked Gauntlets",
  },
  {
    id: 'relic_stone_humidifier', zh: "石炉加湿器", en: "Stone Humidifier", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'rest',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [{"op":"max_hp","amount":5}],
    zh_desc: "石炉加湿器",
    en_desc: "Stone Humidifier",
  },
  {
    id: 'relic_storybook', zh: "故事书", en: "Storybook", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"add_card","card_id":"special_brightest_flame"}],
    note: "忠实：加入先古牌「至亮之焰」（抽 2、+2 能量、失去 1 最大生命）",
    zh_desc: "拾取时，将 1 张「至亮之焰」加入牌组。",
    en_desc: "Storybook",
  },
  {
    id: 'relic_tanxs_whistle', zh: "坦克斯的哨子", en: "Tanx's Whistle", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"add_card","card_id":"special_whistle"}],
    note: "忠实：加入「吹哨」（2 费 33 伤 + 1 层眩晕、消耗）；眩晕已做成状态（敌人跳过下回合行动）",
    zh_desc: "拾取时，将 1 张「吹哨」加入牌组。",
    en_desc: "Tanx's Whistle",
  },
  {
    id: 'relic_throwing_axe', zh: "投斧", en: "Throwing Axe", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    passives: {"multihit_first_card":true},
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [],
    note: "忠实：本场第一张牌额外结算一次（passives.multihit_first_card）",
    zh_desc: "每场战斗中你打出的第一张牌会额外结算一次。",
    en_desc: "Throwing Axe",
  },
  {
    id: 'relic_toasty_mittens', zh: "烘焙手套", en: "Toasty Mittens", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"exhaust_draw_top","strength":1}],
    note: "忠实：回合开始消耗牌堆顶 + 1 力量",
    zh_desc: "回合开始时，消耗抽牌堆顶 1 张牌并获得 1 点力量。",
    en_desc: "Toasty Mittens",
  },
  {
    id: 'relic_touch_of_orobas', zh: "欧洛巴斯之触", en: "Touch of Orobas", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "orobas",
    ancient_act: 2,
    effects: [{"op":"upgrade_starter_relics"}],
    note: "忠实：将你的初始遗物替换为先古版本（5 件职业初始遗物各有强化版）",
    zh_desc: "拾取时，将你的初始遗物替换为先古强化版本。",
    en_desc: "Touch of Orobas",
  },
  {
    id: 'relic_tri_boomerang', zh: "三刃回旋镖", en: "Tri-Boomerang", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"enchant_random","card_type":"attack","enchant":"sharp","value":2,"count":3}],
    note: "忠实：3 张攻击牌附魔「本能」（战斗开始随机附魔攻击牌）",
    zh_desc: "每场战斗开始时，随机使 3 张攻击牌获得「锋利 2」（伤害 +2）。",
    en_desc: "At the start of combat, enchant 3 random Attacks with Sharp 2 (+2 damage).",
  },
  {
    id: 'relic_velvet_choker', zh: "天鹅绒颈圈", en: "Velvet Choker", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'turn_start',
    passives: {"max_cards_per_turn":6},
    ancient_group: "darv",
    ancient_act: 0,
    effects: [{"op":"gain_energy","amount":1}],
    note: "忠实：每回合 +1 能量且每回合最多打出 6 张牌（passives.max_cards_per_turn）",
    zh_desc: "每回合 +1 能量，但每回合最多打出 6 张牌。",
    en_desc: "Velvet Choker",
  },
  {
    id: 'relic_very_hot_cocoa', zh: "烫嘴可可", en: "Very Hot Cocoa", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_start',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"gain_energy","amount":4}],
    zh_desc: "烫嘴可可",
    en_desc: "Very Hot Cocoa",
  },
  {
    id: 'relic_war_hammer', zh: "战锤", en: "War Hammer", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'combat_win',
    condition: {"type":"enemy_is_elite"},
    ancient_group: "tanx",
    ancient_act: 3,
    effects: [{"op":"upgrade_random_cards","count":4}],
    note: "忠实：每击败精英随机升级 4 张",
    zh_desc: "每击败 1 名精英，随机升级 4 张牌。",
    en_desc: "War Hammer",
  },
  {
    id: 'relic_winged_boots', zh: "羽翼之靴", en: "Winged Boots", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'passive',
    ancient_group: "neow_positive",
    ancient_act: 1,
    effects: [],
    note: "忠实：3 次无视路线（run.ts flags.wingedBoots）",
    zh_desc: "获得 3 次无视路线限制的机会。",
    en_desc: "Winged Boots",
  },
  {
    id: 'relic_yummy_cookie', zh: "美味饼干", en: "Yummy Cookie", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "tezcatara",
    ancient_act: 2,
    effects: [{"op":"upgrade_card_choose","count":4}],
    note: "忠实：自选升级 4 张（pendingChoice upgrade 4）",
    zh_desc: "拾取时，升级牌组中任意 4 张牌。",
    en_desc: "Yummy Cookie",
  },
  {
    id: 'relic_sword_manual_plus', zh: "养剑匣·万剑", en: "Sword Case: Myriad Blades", rarity: 'relic',
    rarity_key: "starter", pool: "starter",
    trigger: 'combat_start',
    effects: [{"op":"apply_status","status":"strength","stacks":5,"target":"self"}],
    note: "忠实：欧洛巴斯之触的强化版初始遗物（3 力量 → 5 力量）",
    zh_desc: "每场战斗开始时获得 5 点力量。",
    en_desc: "Sword Case: Myriad Blades",
  },
  {
    id: 'relic_demon_seal_plus', zh: "血魔印·噬魂", en: "Blood Seal: Soul-Eater", rarity: 'relic',
    rarity_key: "starter", pool: "starter",
    trigger: 'on_lose_hp',
    effects: [{"op":"block","amount_from_lost_hp":true,"multiplier":4,"target":"self"},{"op":"heal","amount":1,"target":"self"}],
    note: "忠实：欧洛巴斯之触的强化版初始遗物（追加回复 2 点生命）",
    zh_desc: "每当你失去生命时，获得四倍于该数值的格挡，并回复 1 点生命。",
    en_desc: "Blood Seal: Soul-Eater",
  },
  {
    id: 'relic_body_mirror_plus', zh: "玄铁护心镜·逆鳞", en: "Iron Mirror: Reverse Scale", rarity: 'relic',
    rarity_key: "starter", pool: "starter",
    trigger: 'turn_start',
    extra_triggers: [{"trigger":"combat_start","effects":[{"op":"apply_status","status":"thorns","stacks":1,"target":"self"}]}],
    effects: [{"op":"block","amount":3,"target":"self"}],
    note: "忠实：欧洛巴斯之触的强化版初始遗物（追加 1 点荆棘）",
    zh_desc: "每回合开始时获得 3 点格挡；每场战斗开始时获得 1 层荆棘。",
    en_desc: "Iron Mirror: Reverse Scale",
  },
  {
    id: 'relic_alchemy_cauldron_plus', zh: "青囊丹炉·九转", en: "Cauldron: Nine Cycles", rarity: 'relic',
    rarity_key: "starter", pool: "starter",
    trigger: 'combat_start',
    extra_potion_slots: 2,
    effects: [{"op":"apply_status","status":"poison","stacks":3,"target":"all_enemies"},{"op":"apply_status","status":"burn","stacks":2,"target":"all_enemies"}],
    note: "忠实：欧洛巴斯之触的强化版初始遗物（追加 2 层灼烧）",
    zh_desc: "每场战斗开始时对所有敌人施加 3 层中毒与 2 层灼烧。",
    en_desc: "Cauldron: Nine Cycles",
  },
  {
    id: 'relic_talisman_pouch_plus', zh: "百符囊·千符", en: "Pouch: Thousand Talismans", rarity: 'relic',
    rarity_key: "starter", pool: "starter",
    trigger: 'combat_start',
    effects: [{"op":"summon","unit":"summon_rune_totem","count":1},{"op":"summon","unit":"summon_frost_rune","count":1},{"op":"summon","unit":"summon_ward_rune","count":1},{"op":"apply_status","status":"summon_limit_up","stacks":3,"target":"self"},{"op":"block","amount":4,"target":"self"}],
    note: "忠实：欧洛巴斯之触的强化版初始遗物（比本体多召唤 1 个护符，避免同名符去重）",
    zh_desc: "每场战斗开始时召唤力符、霜符与护符各 1 个，获得 4 点格挡。",
    en_desc: "Pouch: Thousand Talismans",
  },
  {
    id: 'relic_neows_bones', zh: "涅奥骨骰", en: "Neow's Bones", rarity: 'relic',
    rarity_key: "ancient", pool: "ancient",
    trigger: 'pick_up',
    ancient_group: "neow_curse",
    ancient_act: 1,
    effects: [{"op":"grant_relic","count":2,"ancient_groups":["neow_positive","neow_curse"]},{"op":"add_random_curse","count":1}],
    note: "忠实：拾取时获得 2 件随机涅奥遗物，并将 1 张随机诅咒加入牌组",
    zh_desc: "拾取时，获得 2 件随机涅奥遗物，并将 1 张随机诅咒加入牌组。",
    en_desc: "Neow's Bones",
  },
];

export const enemies = [
  {
    "id": "act1_ooze",
    "zh": "灵液妖",
    "en": "Spirit Ooze",
    "kind": "normal",
    "hp": [
      39,
      46
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "illusion",
        "swipe"
      ],
      "max_consecutive": 1,
      "max_uses": {
        "split": 1
      },
      "initial": [
        {
          "move": "illusion",
          "w": 100
        }
      ],
      "transitions": {
        "illusion": [
          {
            "move": "swipe",
            "w": 100
          }
        ],
        "swipe": [
          {
            "move": "swipe_random",
            "w": 40
          },
          {
            "move": "headbutt",
            "w": 50
          },
          {
            "move": "split",
            "w": 10
          }
        ],
        "swipe_random": [
          {
            "move": "headbutt",
            "w": 65
          },
          {
            "move": "swipe",
            "w": 25
          },
          {
            "move": "split",
            "w": 10
          }
        ],
        "headbutt": [
          {
            "move": "swipe",
            "w": 55
          },
          {
            "move": "swipe_random",
            "w": 35
          },
          {
            "move": "split",
            "w": 10
          }
        ],
        "split": [
          {
            "move": "swipe",
            "w": 50
          },
          {
            "move": "headbutt",
            "w": 50
          }
        ]
      }
    },
    "moves": [
      {
        "id": "illusion",
        "zh": "幻影",
        "en": "Illusory Spores",
        "intent": "attack",
        "damage": 6
      },
      {
        "id": "swipe",
        "zh": "横扫",
        "en": "Thwack",
        "intent": "attack",
        "damage": 8,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 1,
            "target": "self"
          }
        ]
      },
      {
        "id": "swipe_random",
        "zh": "横扫",
        "en": "Swipe Random",
        "intent": "attack",
        "damage": 8,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 1,
            "target": "self"
          }
        ]
      },
      {
        "id": "headbutt",
        "zh": "头槌",
        "en": "Headbutt",
        "intent": "attack",
        "damage": 14
      },
      {
        "id": "split",
        "zh": "分裂",
        "en": "Split",
        "intent": "unknown",
        "effects": [
          {
            "op": "summon_enemy",
            "enemy": "act1_ooze_small",
            "count": 2
          }
        ]
      }
    ],
    "zh_tip": "① 共 5 招、最高单回合 14 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act1_ooze_small",
    "zh": "小灵液妖",
    "en": "Lesser Ooze",
    "kind": "normal",
    "hp": [
      14,
      18
    ],
    "behavior": {
      "type": "weighted",
      "max_consecutive": 2,
      "initial": [
        {
          "move": "tackle",
          "w": 40
        },
        {
          "move": "goop",
          "w": 30
        },
        {
          "move": "slam_weak",
          "w": 30
        }
      ],
      "transitions": {
        "tackle": [
          {
            "move": "tackle",
            "w": 40
          },
          {
            "move": "goop",
            "w": 30
          },
          {
            "move": "slam_weak",
            "w": 30
          }
        ],
        "goop": [
          {
            "move": "tackle",
            "w": 40
          },
          {
            "move": "goop",
            "w": 30
          },
          {
            "move": "slam_weak",
            "w": 30
          }
        ],
        "slam_weak": [
          {
            "move": "tackle",
            "w": 40
          },
          {
            "move": "goop",
            "w": 30
          },
          {
            "move": "slam_weak",
            "w": 30
          }
        ]
      }
    },
    "moves": [
      {
        "id": "tackle",
        "zh": "冲撞",
        "en": "Tackle",
        "intent": "attack",
        "damage": 3
      },
      {
        "id": "goop",
        "zh": "黏液",
        "en": "Goop",
        "intent": "attack",
        "damage": 3
      },
      {
        "id": "slam_weak",
        "zh": "撞击",
        "en": "Slam",
        "intent": "attack",
        "damage": 4
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 4 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act1_bandit",
    "zh": "山匪",
    "en": "Bandit",
    "kind": "normal",
    "hp": [
      54,
      62
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "gimme",
        "double_smash",
        "hehe"
      ]
    },
    "moves": [
      {
        "id": "gimme",
        "zh": "索要",
        "en": "Gimme",
        "intent": "attack",
        "damage": 7,
        "times": 2
      },
      {
        "id": "double_smash",
        "zh": "双重猛击",
        "en": "Double Smash",
        "intent": "attack",
        "damage": 6,
        "times": 2,
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 2,
            "target": "player"
          }
        ]
      },
      {
        "id": "hehe",
        "zh": "窃笑",
        "en": "Hehe",
        "intent": "attack",
        "damage": 10,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 14 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act1_wolf",
    "zh": "灰狼妖",
    "en": "Grey Wolf Spirit",
    "kind": "normal",
    "hp": [
      43,
      49
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "latch"
      ],
      "max_consecutive": 1,
      "initial": [
        {
          "move": "latch",
          "w": 100
        }
      ],
      "transitions": {
        "tackle": [
          {
            "move": "tackle",
            "w": 35
          },
          {
            "move": "latch",
            "w": 35
          },
          {
            "move": "lash",
            "w": 30
          }
        ],
        "latch": [
          {
            "move": "tackle",
            "w": 35
          },
          {
            "move": "latch",
            "w": 35
          },
          {
            "move": "lash",
            "w": 30
          }
        ],
        "lash": [
          {
            "move": "tackle",
            "w": 35
          },
          {
            "move": "latch",
            "w": 35
          },
          {
            "move": "lash",
            "w": 30
          }
        ]
      }
    },
    "moves": [
      {
        "id": "tackle",
        "zh": "冲撞",
        "en": "Tackle",
        "intent": "attack",
        "damage": 9,
        "effects": [
          {
            "op": "apply_status",
            "status": "frail",
            "stacks": 1,
            "target": "player"
          }
        ]
      },
      {
        "id": "latch",
        "zh": "吸附",
        "en": "Latch",
        "intent": "attack",
        "damage": 12
      },
      {
        "id": "lash",
        "zh": "鞭击",
        "en": "Lash",
        "intent": "attack",
        "damage": 3,
        "times": 2
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 12 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act1_skeleton",
    "zh": "骷髅兵",
    "en": "Skeleton Soldier",
    "kind": "normal",
    "hp": [
      52,
      60
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "incantation"
      ],
      "seq": [
        "dark_strike",
        "blade"
      ]
    },
    "moves": [
      {
        "id": "incantation",
        "zh": "咒唱",
        "en": "Incantation",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "ritual",
            "stacks": 4,
            "target": "self"
          }
        ]
      },
      {
        "id": "dark_strike",
        "zh": "暗袭",
        "en": "Dark Strike",
        "intent": "attack",
        "damage": 6
      },
      {
        "id": "blade",
        "zh": "骨刃",
        "en": "Bone Blade",
        "intent": "attack",
        "damage": 11
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 8 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act1_bat",
    "zh": "洞蝠",
    "en": "Cave Bat",
    "kind": "normal",
    "hp": [
      32,
      39
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "butt",
        "slice",
        "hiss"
      ]
    },
    "moves": [
      {
        "id": "butt",
        "zh": "顶撞",
        "en": "Butt",
        "intent": "attack",
        "damage": 12
      },
      {
        "id": "slice",
        "zh": "切割",
        "en": "Slice",
        "intent": "attack",
        "damage": 6,
        "block": 4
      },
      {
        "id": "hiss",
        "zh": "嘶鸣",
        "en": "Hiss",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 12 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act1_gargoyle",
    "zh": "石像鬼",
    "en": "Gargoyle",
    "kind": "normal",
    "hp": [
      66,
      74
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "haunt"
      ],
      "seq": [
        "swipe",
        "stomp"
      ]
    },
    "moves": [
      {
        "id": "swipe",
        "zh": "横扫",
        "en": "Swipe",
        "intent": "attack",
        "damage": 15
      },
      {
        "id": "stomp",
        "zh": "践踏",
        "en": "Stomp",
        "intent": "attack",
        "damage": 4,
        "times": 3
      },
      {
        "id": "haunt",
        "zh": "缠魂",
        "en": "Haunt",
        "intent": "debuff",
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 3,
            "target": "player"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 13 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act1_spider",
    "zh": "毒蛛",
    "en": "Venom Spider",
    "kind": "normal",
    "hp": [
      46,
      54
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "shrinker"
      ],
      "seq": [
        "chomp",
        "stomp"
      ]
    },
    "moves": [
      {
        "id": "shrinker",
        "zh": "收缩",
        "en": "Shrinker",
        "intent": "attack",
        "damage": 5
      },
      {
        "id": "chomp",
        "zh": "啃咬",
        "en": "Chomp",
        "intent": "attack",
        "damage": 9
      },
      {
        "id": "stomp",
        "zh": "践踏",
        "en": "Stomp",
        "intent": "attack",
        "damage": 15
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 13 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act1_bandit_leader",
    "zh": "山匪头目",
    "en": "Bandit Leader",
    "kind": "elite",
    "hp": [
      102,
      102
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "peck"
      ],
      "max_consecutive": 1,
      "max_uses": {
        "call": 1
      },
      "initial": [
        {
          "move": "peck",
          "w": 100
        }
      ],
      "transitions": {
        "peck": [
          {
            "move": "peck",
            "w": 20
          },
          {
            "move": "swoop",
            "w": 55
          },
          {
            "move": "call",
            "w": 25
          }
        ],
        "swoop": [
          {
            "move": "peck",
            "w": 65
          },
          {
            "move": "swoop",
            "w": 10
          },
          {
            "move": "call",
            "w": 25
          }
        ],
        "call": [
          {
            "move": "peck",
            "w": 55
          },
          {
            "move": "swoop",
            "w": 45
          }
        ]
      }
    },
    "moves": [
      {
        "id": "peck",
        "zh": "啄击",
        "en": "Peck",
        "intent": "attack",
        "damage": 4,
        "times": 3
      },
      {
        "id": "swoop",
        "zh": "俯冲",
        "en": "Swoop",
        "intent": "attack",
        "damage": 19
      },
      {
        "id": "call",
        "zh": "呼喝",
        "en": "Call Allies",
        "intent": "unknown",
        "effects": [
          {
            "op": "summon_enemy",
            "enemy": "act1_bandit",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 17 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act1_iron_guard",
    "zh": "铁甲卫",
    "en": "Iron Guard",
    "kind": "elite",
    "hp": [
      114,
      114
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "sleep",
        "wake"
      ],
      "seq": [
        "slashes"
      ]
    },
    "moves": [
      {
        "id": "sleep",
        "zh": "沉睡",
        "en": "Sleep",
        "intent": "attack",
        "damage": 8
      },
      {
        "id": "wake",
        "zh": "苏醒",
        "en": "Wake",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 4,
            "target": "self"
          }
        ]
      },
      {
        "id": "sleep_move_2",
        "zh": "沉睡",
        "en": "Sleep Move 2",
        "intent": "attack",
        "damage": 8
      },
      {
        "id": "slashes",
        "zh": "连斩",
        "en": "Slashes",
        "intent": "attack",
        "damage": 16
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 13 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act1_fallen_sword",
    "zh": "堕剑仙",
    "en": "Fallen Sword Immortal",
    "kind": "boss",
    "hp": [
      194,
      194
    ],
    "behavior": {
      "type": "conditional",
      "phases": [
        {
          "hp_above_pct": 66,
          "seq": [
            "ink_blot",
            "inky_lance",
            "dismember",
            "prepare"
          ]
        },
        {
          "hp_above_pct": 33,
          "seq": [
            "inky_lance",
            "dismember",
            "prepare",
            "ink_blot"
          ]
        },
        {
          "hp_above_pct": 0,
          "seq": [
            "prepare",
            "dismember",
            "inky_lance"
          ]
        }
      ]
    },
    "moves": [
      {
        "id": "ink_blot",
        "zh": "墨渍",
        "en": "Ink Blot",
        "intent": "attack",
        "damage": 10
      },
      {
        "id": "inky_lance",
        "zh": "墨枪",
        "en": "Inky Lance",
        "intent": "attack",
        "damage": 7,
        "times": 2
      },
      {
        "id": "dismember",
        "zh": "肢解",
        "en": "Dismember",
        "intent": "attack",
        "damage": 28,
        "ignore_block": true
      },
      {
        "id": "prepare",
        "zh": "蓄势",
        "en": "Prepare",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 26 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "event_dummy_75",
    "zh": "训练假人·轻",
    "en": "Training Dummy (Light)",
    "kind": "normal",
    "hp": [
      75,
      75
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "jab",
        "jab",
        "brace"
      ]
    },
    "moves": [
      {
        "id": "jab",
        "zh": "木杖敲击",
        "en": "Staff Jab",
        "intent": "attack",
        "damage": 6
      },
      {
        "id": "brace",
        "zh": "木架格挡",
        "en": "Brace",
        "intent": "defend",
        "block": 5
      }
    ],
    "zh_tip": "事件「战痕累累的训练假人」第 1 档：75 血，攻击 6。"
  },
  {
    "id": "event_dummy_150",
    "zh": "训练假人·中",
    "en": "Training Dummy (Medium)",
    "kind": "normal",
    "hp": [
      150,
      150
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "jab",
        "sweep"
      ]
    },
    "moves": [
      {
        "id": "jab",
        "zh": "木杖敲击",
        "en": "Staff Jab",
        "intent": "attack",
        "damage": 6
      },
      {
        "id": "sweep",
        "zh": "横扫木棍",
        "en": "Sweeping Staff",
        "intent": "attack",
        "damage": 9
      }
    ],
    "zh_tip": "事件「战痕累累的训练假人」第 2 档：150 血，攻击 6/9。"
  },
  {
    "id": "event_dummy_300",
    "zh": "训练假人·重",
    "en": "Training Dummy (Heavy)",
    "kind": "normal",
    "hp": [
      300,
      300
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "jab",
        "sweep",
        "brace"
      ]
    },
    "moves": [
      {
        "id": "jab",
        "zh": "木杖敲击",
        "en": "Staff Jab",
        "intent": "attack",
        "damage": 6
      },
      {
        "id": "sweep",
        "zh": "横扫木棍",
        "en": "Sweeping Staff",
        "intent": "attack",
        "damage": 9
      },
      {
        "id": "brace",
        "zh": "木架格挡",
        "en": "Brace",
        "intent": "defend",
        "block": 8
      }
    ],
    "zh_tip": "事件「战痕累累的训练假人」第 3 档：300 血，攻击 6/9，考验构筑的输出上限。"
  },
  {
    "id": "test_dummy",
    "zh": "木桩人",
    "en": "Training Dummy",
    "kind": "normal",
    "hp": [
      9999,
      9999
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "idle"
      ]
    },
    "moves": [
      {
        "id": "idle",
        "zh": "站桩",
        "en": "Idle",
        "intent": "defend"
      }
    ],
    "zh_tip": "测试用木桩：不会攻击、血量 9999，用来验证卡牌/遗物机制。"
  }
]

// ═══════════════════════ 第一层战斗编队 ═══════════════════════
// threat：威胁值，用于自动编队（保证总威胁落在目标区间）
export const encounters = {
  act1: {
    // 2026-10-02 平衡修复（第三轮）：简单池全部改为**单只**——此前含「蝙蝠×2」（总血量 36~44），
    // 起始 10 张卡组打不动，实测第一场就掉 24 血（80→56）。对齐《杀戮尖塔》"简单池 = 单只弱敌"。
    easy_pool: [
      { id: 'e_ooze_single', enemies: ['act1_ooze'], threat: 20 },
      { id: 'e_wolf_single', enemies: ['act1_wolf'], threat: 22 },
      { id: 'e_bat_single', enemies: ['act1_bat'], threat: 16 },
    ],
    // 2026-10-02 平衡修复（第二轮）：第一轮把双只中等编队换成「1 中 + 1 弱」后，跨层模拟平均通过节点
    // 从 4.2 升到 6.0，但仍卡在精英前。第二轮改为「以单只为主」——对齐《杀戮尖塔》第一层
    // （Jaw Worm 单只 40~44 HP）的实际体验，目标是把单场净掉血压到 5~10 点。
    hard_pool: [
      { id: 'e_bandit_solo', enemies: ['act1_bandit'], threat: 30 },
      { id: 'e_gargoyle_solo', enemies: ['act1_gargoyle'], threat: 36 },
      { id: 'e_skeleton_pair', enemies: ['act1_skeleton', 'act1_ooze_small'], threat: 34 },
      { id: 'e_wolf_small', enemies: ['act1_wolf', 'act1_ooze_small'], threat: 32 },
      { id: 'e_spider_pair', enemies: ['act1_spider', 'act1_ooze_small'], threat: 30 },
    ],
    elites: [
      { id: 'e_elite_leader', enemies: ['act1_bandit_leader'], threat: 95 },
      { id: 'e_elite_guard', enemies: ['act1_iron_guard'], threat: 110 },
    ],
    boss: { id: 'e_boss_fallen_sword', enemies: ['act1_fallen_sword'], threat: 200 },
  },
};
