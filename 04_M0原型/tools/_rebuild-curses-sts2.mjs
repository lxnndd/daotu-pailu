// 诅咒换成《杀戮尖塔 2》(STS2) 版本；保留 curse_obsession（N10 开局与魔修引用）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
let s = readFileSync(p, 'utf8');

const start = s.indexOf('  // ═══════════════ 诅咒（照搬《杀戮尖塔》，13 张）═══════════════');
if (start < 0) throw new Error('curse block not found');

const C = (id, zh, en, effects, extra = {}) => `  {
    id: '${id}', zh: ${JSON.stringify(zh)}, en: ${JSON.stringify(en)},
    type: 'curse', rarity: 'special', cost: 0, target: 'none',
    unplayable: true,${extra.keywords ? `\n    keywords: ${JSON.stringify(extra.keywords)},` : ''}${extra.flags ? `\n    flags: ${JSON.stringify(extra.flags)},` : ''}
    effects: ${JSON.stringify(effects)},
    tags: ['curse'],
  },`;

const cards = [
  C('curse_ascender_bane', '诅咒·进阶之灾', "Ascender's Bane", [], { keywords: ['ethereal'], flags: { cannot_remove: true } }),
  C('curse_greed', '诅咒·贪婪', 'Greed', [], { flags: { cannot_remove: true } }),
  C('curse_folly', '诅咒·愚行', 'Folly', [], { keywords: ['innate', 'ethereal'], flags: { cannot_remove: true } }),
  C('curse_anguish', '诅咒·苦悩', 'Anguish', [], { keywords: ['innate'] }),
  C('curse_regret', '诅咒·后悔', 'Regret', [{ op: 'damage_per_hand_at_turn_end', amount: 1 }]),
  C('curse_guilt', '诅咒·罪疚', 'Guilt', []),
  C('curse_bell', '诅咒·钟之诅咒', 'Curse of the Bell', [], { flags: { cannot_remove: true } }),
  C('curse_misfortune', '诅咒·厄运', 'Misfortune', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 13 }], { flags: { cannot_remove: true } }),
  C('curse_decay', '诅咒·腐朽', 'Decay', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 2 }]),
  C('curse_doubt', '诅咒·疑虑', 'Doubt', [{ op: 'status_if_in_hand_at_turn_end', status: 'weak', stacks: 1 }]),
  C('curse_shame', '诅咒·羞耻', 'Shame', [{ op: 'status_if_in_hand_at_turn_end', status: 'frail', stacks: 1 }]),
  C('curse_pain', '诅咒·苦痛', 'Pain', [{ op: 'self_damage_if_in_hand_at_turn_end', amount: 1 }]),
  C('curse_injury', '诅咒·伤口', 'Injury', []),
  C('curse_void', '诅咒·虚空', 'Void', [{ op: 'lose_energy_if_in_hand_at_turn_end', amount: 1 }]),
  C('curse_clumsy', '诅咒·笨拙', 'Clumsy', [], { keywords: ['ethereal'] }),
  C('curse_parasite', '诅咒·寄生', 'Parasite', [], { flags: { cannot_remove: true } }),
  C('curse_obsession', '诅咒·执念', 'Curse of Obsession', [], { flags: { cannot_exhaust: true } }),
];

const end = s.lastIndexOf('];');
s = s.slice(0, start) + '  // ═══════════════ 诅咒（照搬《杀戮尖塔 2》(STS2)，' + cards.length + ' 张）═══════════════\n' + cards.join('\n') + '\n' + s.slice(end);
writeFileSync(p, s, 'utf8');
console.log('STS2 诅咒：' + cards.length + ' 张');
