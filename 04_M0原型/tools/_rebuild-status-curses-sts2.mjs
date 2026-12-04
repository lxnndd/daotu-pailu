// 状态牌与诅咒换成 STS2 精确版：15 张状态 + 18 张诅咒（引用兼容：保留 curse_void / curse_pain / curse_decay 的 id）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
let s = readFileSync(p, 'utf8');

const start = s.indexOf('export const statusCards = [');
if (start < 0) throw new Error('statusCards marker not found');
const end = s.lastIndexOf('];');
if (end < 0) throw new Error('end not found');

const C = (id, zh, en, type, effects, extra = {}) => `  {
    id: '${id}', zh: ${JSON.stringify(zh)}, en: ${JSON.stringify(en)},
    type: '${type}', rarity: 'special', cost: ${extra.cost ?? 0}, target: ${extra.target ?? "'none'"},${extra.unplayable === false ? '' : '\n    unplayable: true,'}${extra.keywords ? `\n    keywords: ${JSON.stringify(extra.keywords)},` : ''}${extra.flags ? `\n    flags: ${JSON.stringify(extra.flags)},` : ''}
    effects: ${JSON.stringify(effects)},
    tags: ${JSON.stringify([type])},
  },`;

const statusCards = [
  C('status_soot', '煤灰', 'Soot', 'status', []),
  C('status_dazed', '晕眩', 'Dazed', 'status', [], { keywords: ['ethereal'] }),
  C('status_burn', '灼伤', 'Burn', 'status', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 2 }]),
  C('status_infection', '感染', 'Infection', 'status', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 3 }]),
  C('status_toxic', '毒素', 'Toxic', 'status', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 5 }], { cost: 1, unplayable: false, keywords: ['exhaust'] }),
  C('status_void', '虚空', 'Void', 'status', [{ op: 'lose_energy_if_in_hand_at_turn_end', amount: 1 }], { keywords: ['ethereal'] }),
  C('status_waste_away', '衰朽', 'Waste Away', 'status', []),
  C('status_mind_rot', '心灵腐化', 'Mind Rot', 'status', []),
  C('status_sloth', '懒惰', 'Sloth', 'status', []),
  C('status_wound', '伤口', 'Wound', 'status', []),
  C('status_disintegration', '瓦解', 'Disintegration', 'status', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 6 }]),
  C('status_debris', '碎屑', 'Debris', 'status', [], { cost: 1, unplayable: false, keywords: ['exhaust'] }),
  C('status_beckon', '呼唤', 'Beckon', 'status', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 6 }], { cost: 1 }),
  C('status_slimed', '黏液', 'Slimed', 'status', [{ op: 'draw', count: 1 }], { cost: 1, unplayable: false, keywords: ['exhaust'] }),
];

const curseCards = [
  C('curse_ascender_bane', '进阶之灾', "Ascender's Bane", 'curse', [], { keywords: ['ethereal'], flags: { cannot_remove: true } }),
  C('curse_bad_luck', '霉运', 'Bad Luck', 'curse', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 13 }], { flags: { cannot_remove: true } }),
  C('curse_clumsy', '笨拙', 'Clumsy', 'curse', [], { keywords: ['ethereal'] }),
  C('curse_bell', '铃铛的诅咒', 'Curse of the Bell', 'curse', [], { flags: { cannot_remove: true } }),
  C('curse_debt', '债务', 'Debt', 'curse', []),
  C('curse_decay', '腐朽', 'Decay', 'curse', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 2 }]),
  C('curse_doubt', '疑虑', 'Doubt', 'curse', [{ op: 'status_if_in_hand_at_turn_end', status: 'weak', stacks: 1 }]),
  C('curse_enthralled', '执迷', 'Enthralled', 'curse', [], { cost: 2, unplayable: false, flags: { cannot_remove: true } }),
  C('curse_folly', '愚行', 'Folly', 'curse', [], { keywords: ['innate', 'ethereal'], flags: { cannot_remove: true } }),
  C('curse_greed', '贪婪', 'Greed', 'curse', [], { flags: { cannot_remove: true } }),
  C('curse_guilty', '愧疚', 'Guilty', 'curse', []),
  C('curse_pain', '受伤', 'Injury', 'curse', []),
  C('curse_normality', '凡庸', 'Normality', 'curse', []),
  C('curse_poor_sleep', '睡眠不佳', 'Poor Sleep', 'curse', [], { keywords: ['retain'] }),
  C('curse_regret', '悔恨', 'Regret', 'curse', [{ op: 'damage_per_hand_at_turn_end', amount: 1 }]),
  C('curse_shame', '羞耻', 'Shame', 'curse', [{ op: 'status_if_in_hand_at_turn_end', status: 'frail', stacks: 1 }]),
  C('curse_spore_mind', '孢子心灵', 'Spore Mind', 'curse', [], { cost: 1, unplayable: false, keywords: ['exhaust'] }),
  C('curse_writhe', '苦恼', 'Writhe', 'curse', [], { keywords: ['innate'] }),
  C('curse_obsession', '诅咒·执念', 'Curse of Obsession', 'curse', [], { flags: { cannot_exhaust: true } }),
];

const body = 'export const statusCards = [\n'
  + '  // ── STS2 状态牌（15 张）──\n' + statusCards.join('\n') + '\n'
  + '  // ── STS2 诅咒（18 张 + 执念兼容）──\n' + curseCards.join('\n') + '\n'
  + '];\n';

s = s.slice(0, start) + body;
writeFileSync(p, s, 'utf8');
console.log(`STS2 状态 ${statusCards.length} + 诅咒 ${curseCards.length}`);
