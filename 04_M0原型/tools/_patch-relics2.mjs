// 一次性补丁：罕见 / 稀有遗物替换为照搬《杀戮尖塔》的 13 件（只取项目现有 trigger/op 能表达的）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');

const R = (id, zh, en, rarity, trigger, effects, zd, ed, extra = {}) => `  {
    id: '${id}', zh: '${zh}', en: '${en}', rarity: '${rarity}',
    trigger: '${trigger}',${extra.count ? `\n    count: ${JSON.stringify(extra.count)},` : ''}
    effects: ${JSON.stringify(effects)},
    zh_desc: '${zd}', en_desc: '${ed}',
  },`;

const heal = (n) => ({ op: 'heal', amount: n, target: 'self' });
const draw = (n) => ({ op: 'draw', count: n });
const energy = (n) => ({ op: 'gain_energy', amount: n });
const block = (n) => ({ op: 'block', amount: n, target: 'self' });
const status = (sid, n, t) => ({ op: 'apply_status', status: sid, stacks: n, target: t });
const aoe = (n) => ({ op: 'damage', amount: n, target: 'all_enemies' });
const gold = (n) => ({ op: 'gain_gold', amount: n });
const maxhp = (n) => ({ op: 'max_hp', amount: n });

const uncommons = [
  R('uncommon_gremlin_horn', '哥布林号角', 'Gremlin Horn', 'uncommon', 'on_kill', [energy(1), draw(1)],
    '每当一个敌人死亡，获得 1 点能量并抽 1 张牌。', 'Whenever an enemy dies, gain 1 Energy and draw 1 card.'),
  R('uncommon_ink_bottle', '墨水瓶', 'Ink Bottle', 'uncommon', 'count_trigger', [draw(1)],
    '每打出 10 张牌，抽 1 张牌。', 'Every 10 cards played, draw 1 card.', { count: { what: 'cards_played', every: 10 } }),
  R('uncommon_letter_opener', '拆信刀', 'Letter Opener', 'uncommon', 'count_trigger', [aoe(5)],
    '每打出 3 张技能牌，对所有敌人造成 5 点伤害。', 'Every 3 Skills played, deal 5 damage to ALL enemies.', { count: { what: 'skills_played', every: 3 } }),
  R('uncommon_meat_bone', '带骨肉', 'Meat on the Bone', 'uncommon', 'combat_win', [heal(12)],
    '战斗结束时回复 12 点生命。', 'At the end of combat, heal 12 HP.'),
  R('uncommon_self_clay', '自成形黏土', 'Self-Forming Clay', 'uncommon', 'on_lose_hp', [block(3)],
    '失去生命时，获得 3 点格挡。', 'Whenever you lose HP, gain 3 Block.'),
  R('uncommon_kunai', '苦无', 'Kunai', 'uncommon', 'count_trigger', [status('dexterity', 1, 'self')],
    '每打出 3 张攻击牌，获得 1 点敏捷。', 'Every 3 Attacks played, gain 1 Dexterity.', { count: { what: 'attacks_played', every: 3 } }),
  R('uncommon_shuriken', '手里剑', 'Shuriken', 'uncommon', 'count_trigger', [status('strength', 1, 'self')],
    '每打出 3 张攻击牌，获得 1 点力量。', 'Every 3 Attacks played, gain 1 Strength.', { count: { what: 'attacks_played', every: 3 } }),
  R('uncommon_ornamental_fan', '装饰扇', 'Ornamental Fan', 'uncommon', 'count_trigger', [block(4)],
    '每打出 3 张攻击牌，获得 4 点格挡。', 'Every 3 Attacks played, gain 4 Block.', { count: { what: 'attacks_played', every: 3 } }),
  R('uncommon_pear', '梨', 'Pear', 'uncommon', 'pick_up', [maxhp(10)],
    '拾取时最大生命 +10。', 'Upon pickup, raise your Max HP by 10.'),
];

const rares = [
  R('rare_mango', '芒果', 'Mango', 'rare', 'pick_up', [maxhp(14)],
    '拾取时最大生命 +14。', 'Upon pickup, raise your Max HP by 14.'),
  R('rare_old_coin', '古钱币', 'Old Coin', 'rare', 'pick_up', [gold(300)],
    '拾取时获得 300 金币。', 'Upon pickup, gain 300 Gold.'),
  R('rare_charon_ashes', '卡戎之灰', "Charon's Ashes", 'rare', 'on_exhaust', [aoe(3)],
    '每消耗一张牌，对所有敌人造成 3 点伤害。', 'Whenever you Exhaust a card, deal 3 damage to ALL enemies.'),
  R('rare_dead_branch', '枯枝', 'Dead Branch', 'rare', 'on_exhaust', [{ op: 'add_random_card', count: 1, to: 'hand' }],
    '每当一张牌被消耗，随机将 1 张牌加入手牌。', 'Whenever you Exhaust a card, add a random card to your hand.'),
];

const uStart = s.indexOf('  // ── 罕见（8 件）──');
const rStart = s.indexOf('  // ── 稀有（4 件）──');
const bStart = s.indexOf('  // ── Boss（2 件）──');
if (uStart < 0 || rStart < 0 || bStart < 0) throw new Error('marker not found');

s = s.slice(0, uStart)
  + '  // ── 罕见（9 件，照搬《杀戮尖塔》）──\n' + uncommons.join('\n') + '\n'
  + '  // ── 稀有（4 件，照搬《杀戮尖塔》）──\n' + rares.join('\n') + '\n'
  + s.slice(bStart);

writeFileSync(p, s, 'utf8');
console.log('relics patched: uncommon 9 + rare 4');
