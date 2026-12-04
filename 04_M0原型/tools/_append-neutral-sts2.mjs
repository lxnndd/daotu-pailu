// 追加 7 张 STS2 无色牌（补之前因缺 op 而跳过的：金斧/裂伤/四方斩/疾书/拳斗/齐射/均衡）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
let s = readFileSync(p, 'utf8');
if (s.includes('neutral_golden_axe')) {
  console.log('已追加，跳过');
} else {
  const start = s.indexOf('export const neutralCards = [');
  const end = s.indexOf('];', start);
  if (start < 0 || end < 0) throw new Error('marker');
  const C = (id, zh, en, type, cost, target, effects, upgrade, tags, rarity = 'uncommon') => `  {
    id: '${id}', zh: ${JSON.stringify(zh)}, en: ${JSON.stringify(en)},
    type: '${type}', rarity: '${rarity}', cost: ${cost}, target: '${target}',
    effects: ${JSON.stringify(effects)},
    upgrade: { effects: ${JSON.stringify(upgrade)} },
    tags: ${JSON.stringify(tags)},
  },`;
  const cards = [
    C('neutral_golden_axe', '金斧', 'Golden Axe', 'attack', 1, 'single_enemy',
      [{ op: 'damage_per_cards_played', amount: 1, target: 'target' }], [{ op: 'damage_per_cards_played', amount: 1, target: 'target' }], ['attack', 'scaling'], 'rare'),
    C('neutral_laceration', '裂伤', 'Laceration', 'attack', 2, 'single_enemy',
      [{ op: 'damage_per_debuff', amount: 15, bonus: 5, target: 'target' }], [{ op: 'damage_per_debuff', amount: 18, bonus: 8, target: 'target' }], ['attack', 'debuff'], 'rare'),
    C('neutral_quad_slash', '四方斩', 'Quad Slash', 'attack', 0, 'single_enemy',
      [{ op: 'attack_damage_aoe', amount: 8, target: 'target' }], [{ op: 'attack_damage_aoe', amount: 11, target: 'target' }], ['attack', 'aoe']),
    C('neutral_scrawl', '疾书', 'Scrawl', 'skill', 1, 'self',
      [{ op: 'draw_to_full' }, { op: 'exhaust', target: 'self' }], [{ op: 'draw_to_full' }, { op: 'exhaust', target: 'self' }], ['draw', 'exhaust'], 'rare'),
    C('neutral_brawl', '拳斗', 'Brawl', 'attack', 1, 'single_enemy',
      [{ op: 'damage_then_block', amount: 7, target: 'target' }], [{ op: 'damage_then_block', amount: 9, target: 'target' }], ['attack', 'defense']),
    C('neutral_barrage', '齐射', 'Barrage', 'attack', 1, 'single_enemy',
      [{ op: 'damage', amount: 12, target: 'target' }], [{ op: 'damage', amount: 16, target: 'target' }], ['attack'], 'rare'),
    C('neutral_equilibrium', '均衡', 'Equilibrium', 'skill', 2, 'self',
      [{ op: 'block', amount: 13, target: 'self' }], [{ op: 'block', amount: 16, target: 'self' }], ['defense']),
  ];
  s = s.slice(0, end) + cards.join('\n') + '\n' + s.slice(end);
  writeFileSync(p, s, 'utf8');
  console.log('已追加 7 张 STS2 无色牌');
}
