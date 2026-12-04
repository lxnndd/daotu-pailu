// 一次性补丁：把普通遗物段替换为照搬《杀戮尖塔》的 15 件（保持 id 唯一，保留 money_pouch 引用）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');

const start = s.indexOf('  // ── 普通（12 件）──');
const end = s.indexOf('  // ── 罕见（8 件）──');
if (start < 0 || end < 0) throw new Error(`marker not found: ${start} ${end}`);

const R = (id, zh, en, trigger, effects, zd, ed) => `  {
    id: '${id}', zh: '${zh}', en: '${en}', rarity: 'common',
    trigger: '${trigger}',
    effects: ${JSON.stringify(effects)},
    zh_desc: '${zd}', en_desc: '${ed}',
  },`;

const block = (n) => ({ op: 'block', amount: n, target: 'self' });
const heal = (n) => ({ op: 'heal', amount: n, target: 'self' });
const draw = (n) => ({ op: 'draw', count: n });
const energy = (n) => ({ op: 'gain_energy', amount: n });
const status = (s, n, t) => ({ op: 'apply_status', status: s, stacks: n, target: t });
const gold = (n) => ({ op: 'gain_gold', amount: n });

const cards = [
  R('common_anchor', '锚', 'Anchor', 'combat_start', [block(10)], '战斗开始时获得 10 点格挡。', 'Start each combat with 10 Block.'),
  R('common_bag_prep', '准备背包', 'Bag of Preparation', 'combat_start', [draw(2)], '战斗开始时额外抽 2 张牌。', 'Start each combat by drawing 2 extra cards.'),
  R('common_blood_vial', '血瓶', 'Blood Vial', 'combat_start', [heal(2)], '战斗开始时回复 2 点生命。', 'Start each combat by healing 2 HP.'),
  R('common_lantern', '灯笼', 'Lantern', 'combat_start', [energy(1)], '战斗开始时获得 1 点能量。', 'Start each combat with 1 Energy.'),
  R('common_smooth_stone', '光滑石头', 'Oddly Smooth Stone', 'combat_start', [status('dexterity', 1, 'self')], '战斗开始时获得 1 点敏捷。', 'Start each combat with 1 Dexterity.'),
  R('common_vajra', '金刚杵', 'Vajra', 'combat_start', [status('strength', 1, 'self')], '战斗开始时获得 1 点力量。', 'Start each combat with 1 Strength.'),
  R('common_marbles', '弹珠袋', 'Bag of Marbles', 'combat_start', [status('vulnerable', 1, 'all_enemies')], '战斗开始时给予所有敌人 1 层易伤。', 'Start each combat by applying 1 Vulnerable to all enemies.'),
  R('common_akabeko', '赤牛', 'Akabeko', 'combat_start', [{ op: 'temp_strength', amount: 8, target: 'self' }], '战斗开始时获得 8 点临时力量（本回合）。', 'Start each combat with 8 temporary Strength for the turn.'),
  R('common_hourglass', '水银沙漏', 'Mercury Hourglass', 'turn_start', [{ op: 'damage', amount: 3, target: 'all_enemies' }], '每回合开始时对所有敌人造成 3 点伤害。', 'At the start of each turn, deal 3 damage to ALL enemies.'),
  R('common_bronze_scales', '青铜鳞片', 'Bronze Scales', 'combat_start', [status('thorns', 3, 'self')], '战斗开始时获得 3 层荆棘。', 'Start each combat with 3 Thorns.'),
  R('common_orichalcum', '山铜', 'Orichalcum', 'turn_end', [block(6)], '回合结束时获得 6 点格挡。', 'At the end of your turn, gain 6 Block.'),
  R('common_puzzle', '百年拼图', 'Centennial Puzzle', 'on_lose_hp', [draw(3)], '失去生命时抽 3 张牌。', 'Whenever you lose HP, draw 3 cards.'),
  R('common_meal_ticket', '餐券', 'Meal Ticket', 'shop_enter', [heal(15)], '进入商店时回复 15 点生命。', 'When entering a shop, heal 15 HP.'),
  // 大嘴存钱罐：沿用旧 id（run.ts 里有「进商店后失效」的特判）
  R('common_money_pouch', '大嘴存钱罐', 'Maw Bank', 'floor_climb', [gold(12)], '每爬一层获得 12 金币；进入商店后失效。', 'Gain 12 gold each floor; stops working after entering a shop.'),
  R('common_burning_blood', '燃烧之血', 'Burning Blood', 'combat_win', [heal(6)], '战斗结束后回复 6 点生命。', 'At the end of combat, heal 6 HP.'),
];

s = s.slice(0, start) + '  // ── 普通（15 件，照搬《杀戮尖塔》）──\n' + cards.join('\n') + '\n' + s.slice(end);
writeFileSync(p, s, 'utf8');
console.log('relics patched: 15');
