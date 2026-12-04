// 遗物整体换成《杀戮尖塔 2》(STS2) 版本：5 件初始遗物保留，其余全部改为 STS2 遗物（无稀有度）
// 数据来源：spire-codex.com/relics（STS2 完整遗物表，298 件），只取项目现有 trigger/op 能表达的子集
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');

const heal = (n) => ({ op: 'heal', amount: n, target: 'self' });
const draw = (n) => ({ op: 'draw', count: n });
const energy = (n) => ({ op: 'gain_energy', amount: n });
const block = (n) => ({ op: 'block', amount: n, target: 'self' });
const status = (sid, n, t) => ({ op: 'apply_status', status: sid, stacks: n, target: t });
const aoe = (n) => ({ op: 'damage', amount: n, target: 'all_enemies' });
const gold = (n) => ({ op: 'gain_gold', amount: n });
const maxhp = (n) => ({ op: 'max_hp', amount: n });

const R = (id, zh, en, trigger, effects, zd, ed, extra = {}) => `  {
    id: '${id}', zh: ${JSON.stringify(zh)}, en: ${JSON.stringify(en)}, rarity: '${extra.rarity ?? 'relic'}',
    trigger: '${trigger}',${extra.count ? `\n    count: ${JSON.stringify(extra.count)},` : ''}
    effects: ${JSON.stringify(effects)},
    zh_desc: ${JSON.stringify(zd)}, en_desc: ${JSON.stringify(ed)},
  },`;

const starters = [
  R('basic_sword_manual', '养剑匣', 'Sword Nurturing Case', 'combat_start', [status('strength', 3, 'self')],
    '每场战斗开始时获得 3 点力量。', 'Start each combat with 3 Strength.', { rarity: 'starter' }),
  R('basic_talisman_pouch', '百符囊', 'Hundred-Talisman Pouch', 'combat_start',
    [{ op: 'summon', unit: 'summon_rune_totem', count: 1 }, { op: 'summon', unit: 'summon_frost_rune', count: 1 }, status('summon_limit_up', 2, 'self'), block(4)],
    '每场战斗开始时召唤 1 个力符与 1 个霜符，获得 4 点格挡，随从与符上限 +2。', 'Start each combat with a Force Rune, a Frost Rune, 4 Block and +2 minion/rune limit.', { rarity: 'starter' }),
  R('basic_alchemy_cauldron', '青囊丹炉', 'Medicine Cauldron', 'combat_start', [status('poison', 3, 'all_enemies')],
    '每场战斗开始时对所有敌人施加 3 层中毒。', 'Start each combat by applying 3 Poison to ALL enemies.', { rarity: 'starter' }),
  R('basic_body_mirror', '玄铁护心镜', 'Iron Mirror', 'turn_start', [block(3)],
    '每回合开始时获得 3 点格挡。', 'At the start of each turn, gain 3 Block.', { rarity: 'starter' }),
  R('basic_demon_seal', '血魔印', 'Blood Demon Seal', 'on_lose_hp',
    [{ op: 'block', amount_from_lost_hp: true, multiplier: 3, target: 'self' }],
    '每当你失去生命时，获得三倍于该数值的格挡。', 'Whenever you lose HP, gain three times that much Block.', { rarity: 'starter' }),
];

const relics = [
  // ── 战斗开始 ──
  R('relic_anchor', '锚', 'Anchor', 'combat_start', [block(10)], '战斗开始时获得 10 点格挡。', 'Start each combat with 10 Block.'),
  R('relic_bag_marbles', '弹珠袋', 'Bag of Marbles', 'combat_start', [status('vulnerable', 1, 'all_enemies')], '战斗开始时给予所有敌人 1 层易伤。', 'At the start of each combat, apply 1 Vulnerable to ALL enemies.'),
  R('relic_bag_prep', '准备背包', 'Bag of Preparation', 'combat_start', [draw(2)], '战斗开始时额外抽 2 张牌。', 'At the start of each combat, draw 2 additional cards.'),
  R('relic_blood_vial', '血瓶', 'Blood Vial', 'combat_start', [heal(2)], '战斗开始时回复 2 点生命。', 'At the start of each combat, heal 2 HP.'),
  R('relic_lantern', '灯笼', 'Lantern', 'combat_start', [energy(1)], '战斗开始时获得 1 点能量。', 'Start each combat with 1 additional Energy.'),
  R('relic_smooth_stone', '光滑石头', 'Oddly Smooth Stone', 'combat_start', [status('dexterity', 1, 'self')], '战斗开始时获得 1 点敏捷。', 'Start each combat with 1 Dexterity.'),
  R('relic_vajra', '金刚杵', 'Vajra', 'combat_start', [status('strength', 1, 'self')], '战斗开始时获得 1 点力量。', 'Start each combat with 1 Strength.'),
  R('relic_bronze_scales', '青铜鳞片', 'Bronze Scales', 'combat_start', [status('thorns', 3, 'self')], '战斗开始时获得 3 层荆棘。', 'Start each combat with 3 Thorns.'),
  R('relic_festive_popper', '节日拉炮', 'Festive Popper', 'combat_start', [aoe(9)], '战斗开始时对所有敌人造成 9 点伤害。', 'At the start of each combat, deal 9 damage to ALL enemies.'),
  R('relic_red_mask', '红面具', 'Red Mask', 'combat_start', [status('weak', 1, 'all_enemies')], '战斗开始时对所有敌人施加 1 层虚弱。', 'At the start of each combat, apply 1 Weak to ALL enemies.'),
  R('relic_gorget', '护喉', 'Gorget', 'combat_start', [status('plated', 4, 'self')], '战斗开始时获得 4 层护甲。', 'Start each combat with 4 Plating.'),
  R('relic_sword_jade', '玉剑', 'Sword of Jade', 'combat_start', [status('strength', 3, 'self')], '战斗开始时获得 3 点力量。', 'Start each combat with 3 Strength.'),
  R('relic_akabeko', '赤牛', 'Akabeko', 'combat_start', [{ op: 'temp_strength', amount: 8, target: 'self' }], '战斗开始时获得 8 点临时力量（本回合）。', 'At the start of each combat, gain 8 temporary Strength.'),
  // ── 回合开始 / 结束 ──
  R('relic_hourglass', '水银沙漏', 'Mercury Hourglass', 'turn_start', [aoe(3)], '每回合开始时对所有敌人造成 3 点伤害。', 'At the start of your turn, deal 3 damage to ALL enemies.'),
  R('relic_orichalcum', '山铜', 'Orichalcum', 'turn_end', [block(6)], '回合结束时若没有格挡，获得 6 点格挡。', 'If you end your turn without Block, gain 6 Block.'),
  // ── 受伤 / 击杀 ──
  R('relic_puzzle', '百年拼图', 'Centennial Puzzle', 'on_lose_hp', [draw(3)], '首次失去生命时抽 3 张牌。', 'The first time you lose HP each combat, draw 3 cards.'),
  R('relic_self_clay', '自成形黏土', 'Self-Forming Clay', 'on_lose_hp', [block(3)], '失去生命时获得 3 点格挡。', 'Whenever you lose HP in combat, gain 3 Block.'),
  R('relic_gremlin_horn', '哥布林号角', 'Gremlin Horn', 'on_kill', [energy(1), draw(1)], '每当一个敌人死亡，获得 1 点能量并抽 1 张牌。', 'Whenever an enemy dies, gain 1 Energy and draw 1 card.'),
  // ── 消耗 / 弃牌 ──
  R('relic_charon_ashes', '卡戎之灰', "Charon's Ashes", 'on_exhaust', [aoe(3)], '每消耗一张牌，对所有敌人造成 3 点伤害。', 'Whenever you Exhaust a card, deal 3 damage to ALL enemies.'),
  R('relic_forgotten_soul', '被遗忘的灵魂', 'Forgotten Soul', 'on_exhaust', [{ op: 'damage', amount: 1, target: 'random_enemy' }], '每消耗一张牌，对随机敌人造成 1 点伤害。', 'Whenever you Exhaust a card, deal 1 damage to a random enemy.'),
  R('relic_tingsha', '叮当', 'Tingsha', 'on_discard', [aoe(3)], '每弃一张牌，对随机敌人造成 3 点伤害。', 'Whenever you discard a card, deal 3 damage to a random enemy.'),
  R('relic_tough_bandages', '坚韧绷带', 'Tough Bandages', 'on_discard', [block(3)], '每弃一张牌，获得 3 点格挡。', 'Whenever you discard a card, gain 3 Block.'),
  // ── 计数 ──
  R('relic_ink_bottle', '墨水瓶', 'Ink Bottle', 'count_trigger', [draw(1)], '每打出 10 张牌，抽 1 张牌。', 'Every 10 cards played, draw 1 card.', { count: { what: 'cards_played', every: 10 } }),
  R('relic_letter_opener', '拆信刀', 'Letter Opener', 'count_trigger', [aoe(5)], '每打出 3 张技能牌，对所有敌人造成 5 点伤害。', 'Every time you play 3 Skills in a single turn, deal 5 damage to ALL enemies.', { count: { what: 'skills_played', every: 3 } }),
  R('relic_kunai', '苦无', 'Kunai', 'count_trigger', [status('dexterity', 1, 'self')], '每打出 3 张攻击牌，获得 1 点敏捷。', 'Every time you play 3 Attacks, gain 1 Dexterity.', { count: { what: 'attacks_played', every: 3 } }),
  R('relic_shuriken', '手里剑', 'Shuriken', 'count_trigger', [status('strength', 1, 'self')], '每打出 3 张攻击牌，获得 1 点力量。', 'Every time you play 3 Attacks, gain 1 Strength.', { count: { what: 'attacks_played', every: 3 } }),
  R('relic_ornamental_fan', '装饰扇', 'Ornamental Fan', 'count_trigger', [block(4)], '每打出 3 张攻击牌，获得 4 点格挡。', 'Every time you play 3 Attacks, gain 4 Block.', { count: { what: 'attacks_played', every: 3 } }),
  R('relic_nunchaku', '双节棍', 'Nunchaku', 'count_trigger', [energy(1)], '每打出 10 张攻击牌，获得 1 点能量。', 'Every time you play 10 Attacks, gain 1 Energy.', { count: { what: 'attacks_played', every: 10 } }),
  R('relic_tuning_fork', '音叉', 'Tuning Fork', 'count_trigger', [block(7)], '每打出 10 张技能牌，获得 7 点格挡。', 'Every time you play 10 Skills, gain 7 Block.', { count: { what: 'skills_played', every: 10 } }),
  // ── 局外 ──
  R('relic_meal_ticket', '餐券', 'Meal Ticket', 'shop_enter', [heal(15)], '进入商店时回复 15 点生命。', 'Whenever you enter a shop room, heal 15 HP.'),
  R('relic_maw_bank', '大嘴存钱罐', 'Maw Bank', 'floor_climb', [gold(12)], '每爬一层获得 12 金币；在商店消费后失效。', 'Gain 12 Gold each floor; stops working after spending Gold at the shop.'),
  R('relic_burning_blood', '燃烧之血', 'Burning Blood', 'combat_win', [heal(6)], '战斗结束后回复 6 点生命。', 'At the end of combat, heal 6 HP.'),
  R('relic_black_blood', '黑血', 'Black Blood', 'combat_win', [heal(12)], '战斗结束后回复 12 点生命。', 'At the end of combat, heal 12 HP.'),
  R('relic_meat_bone', '带骨肉', 'Meat on the Bone', 'combat_win', [heal(12)], '战斗结束时若生命不高于 50%，回复 12 点生命。', 'If your HP is at or below 50% at the end of combat, heal 12 HP.'),
  R('relic_royal_pillow', '皇家枕头', 'Regal Pillow', 'rest', [heal(15)], '休息时额外回复 15 点生命。', 'Whenever you Rest, heal an additional 15 HP.'),
  R('relic_eternal_feather', '永恒之羽', 'Eternal Feather', 'rest', [heal(8)], '休息时额外回复 8 点生命（简化自每 5 张牌回 3）。', 'Heal 8 extra HP when resting.'),
  R('relic_pantograph', '受电弓', 'Pantograph', 'combat_win', [heal(25)], 'Boss 战结束后回复 25 点生命（简化）。', 'Heal 25 HP at the end of a Boss combat.'),
  // ── 拾取 ──
  R('relic_pear', '梨', 'Pear', 'pick_up', [maxhp(10)], '拾取时最大生命 +10。', 'Upon pickup, raise your Max HP by 10.'),
  R('relic_mango', '芒果', 'Mango', 'pick_up', [maxhp(14)], '拾取时最大生命 +14。', 'Upon pickup, raise your Max HP by 14.'),
  R('relic_strawberry', '草莓', 'Strawberry', 'pick_up', [maxhp(7)], '拾取时最大生命 +7。', 'Upon pickup, raise your Max HP by 7.'),
  R('relic_looming_fruit', '硕果', 'Looming Fruit', 'pick_up', [maxhp(31)], '拾取时最大生命 +31。', 'Upon pickup, raise your Max HP by 31.'),
  R('relic_old_coin', '古钱币', 'Old Coin', 'pick_up', [gold(300)], '拾取时获得 300 金币。', 'Upon pickup, gain 300 Gold.'),
  R('relic_golden_pearl', '金珍珠', 'Golden Pearl', 'pick_up', [gold(150)], '拾取时获得 150 金币。', 'Upon pickup, gain 150 Gold.'),
  R('relic_signet_ring', '印章戒指', 'Signet Ring', 'pick_up', [gold(999)], '拾取时获得 999 金币。', 'Upon pickup, gain 999 Gold.'),
  R('relic_potion_belt', '药水腰带', 'Potion Belt', 'pick_up', [{ op: 'potion_slots', amount: 2 }], '拾取时获得 2 个药水栏。', 'Upon pickup, gain 2 potion slots.'),
  R('relic_whetstone', '磨刀石', 'Whetstone', 'pick_up', [{ op: 'upgrade_random_cards', count: 2 }], '拾取时升级 2 张随机攻击牌。', 'Upon pickup, Upgrade 2 random Attacks.'),
  R('relic_war_paint', '战争涂装', 'War Paint', 'pick_up', [{ op: 'upgrade_random_cards', count: 2 }], '拾取时升级 2 张随机技能牌。', 'Upon pickup, Upgrade 2 random Skills.'),
  R('relic_tiny_house', '小房子', 'Tiny House', 'pick_up', [gold(50), maxhp(5), { op: 'potion_slots', amount: 1 }, { op: 'upgrade_random_cards', count: 1 }],
    '拾取时获得 50 金币、最大生命 +5、药水栏 +1，并升级 1 张随机牌。', 'Upon pickup: gain 50 Gold, raise Max HP by 5, gain a potion slot and upgrade a random card.'),
  R('relic_lee_waffle', '李氏华夫饼', "Lee's Waffle", 'pick_up', [maxhp(7), heal(999)], '拾取时最大生命 +7 并回满生命。', "Upon pickup, raise your Max HP by 7 and heal all of your HP."),
  // ── 被动钩子 ──
  R('relic_tungsten_rod', '钨棒', 'Tungsten Rod', 'passive', [], '每当你失去生命时，少失去 1 点。', 'Whenever you would lose HP, lose 1 less.'),
  R('relic_ice_cream', '冰淇淋', 'Ice Cream', 'passive', [], '能量在回合之间保留。', 'Energy is now conserved between turns.'),
  R('relic_paper_phrog', '纸青蛙', 'Paper Phrog', 'passive', [], '易伤的敌人受到 75%（而非 50%）额外伤害。', 'Enemies with Vulnerable take 75% more damage rather than 50%.'),
  R('relic_paper_krane', '纸鹤', 'Paper Krane', 'passive', [], '虚弱的敌人造成 40%（而非 25%）更少伤害。', 'Enemies with Weak deal 40% less damage rather than 25%.'),
  R('relic_runic_pyramid', '符文金字塔', 'Runic Pyramid', 'combat_start', [status('retain_hand', 1, 'self')], '战斗中你的手牌不再于回合结束时弃掉。', 'At the end of your turn, you no longer discard your Hand.'),
  R('relic_white_beast', '白色野兽雕像', 'White Beast Statue', 'passive', [], '战斗奖励必定包含药水。', 'Potions always appear in combat rewards.'),
  R('relic_the_courier', '信使', 'The Courier', 'passive', [], '商店价格降低 20%。', 'The merchant prices are reduced by 20%.'),
];

const start = s.indexOf('export const relics = [');
const end = s.indexOf('export const enemies = [');
if (start < 0 || end < 0) throw new Error('relics block not found');

const body = 'export const relics = [\n'
  + '  // ── 初始遗物（5 件，按职业；不进随机池）──\n' + starters.join('\n') + '\n'
  + '  // ── 照搬《杀戮尖塔 2》(STS2)（' + relics.length + ' 件，无稀有度区分）──\n' + relics.join('\n') + '\n'
  + '];\n\n';

s = s.slice(0, start) + body + s.slice(end);
writeFileSync(p, s, 'utf8');
console.log(`STS2 遗物重做：初始 ${starters.length} + 照搬 ${relics.length}`);
