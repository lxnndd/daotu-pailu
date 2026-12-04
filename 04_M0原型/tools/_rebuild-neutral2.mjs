// 修复 cards.neutral.mjs 结构：以 git HEAD 为模板，只替换中立 12 张，保留 statusCards（含诅咒段）
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
const old = execSync('git -C ' + JSON.stringify(join(HERE, '..', '..')) + ' show HEAD:03_数据与原型/source/cards.neutral.mjs', { encoding: 'utf8' });

const start = old.indexOf('  // ═══════════════ 中立（12 张）═══════════════');
const end = old.indexOf('];', start); // neutralCards 数组的闭合
if (start < 0 || end < 0) throw new Error('neutral block not found');

const block = (n) => ({ op: 'block', amount: n, target: 'self' });
const dmg = (n) => ({ op: 'damage', amount: n, target: 'target' });
const draw = (n) => ({ op: 'draw', count: n });
const heal = (n) => ({ op: 'heal', amount: n, target: 'self' });
const status = (sid, n, t = 'target') => ({ op: 'apply_status', status: sid, stacks: n, target: t });
const exh = { op: 'exhaust', target: 'self' };
const gold = (n) => ({ op: 'gain_gold', amount: n });

const C = (id, zh, en, type, cost, target, effects, upgrade, tags, rarity = 'common') => `  {
    id: '${id}', zh: ${JSON.stringify(zh)}, en: ${JSON.stringify(en)},
    type: '${type}', rarity: '${rarity}', cost: ${cost}, target: '${target}',
    effects: ${JSON.stringify(effects)},
    upgrade: { effects: ${JSON.stringify(upgrade)} },
    tags: ${JSON.stringify(tags)},
  },`;

const cards = [
  C('neutral_bandage_up', '包扎', 'Bandage Up', 'skill', 0, 'self', [heal(4), exh], [heal(6), exh], ['heal', 'exhaust'], 'uncommon'),
  C('neutral_blind', '致盲', 'Blind', 'skill', 0, 'all_enemies', [status('weak', 2, 'all_enemies')], [status('weak', 3, 'all_enemies')], ['debuff'], 'uncommon'),
  C('neutral_deep_breath', '深呼吸', 'Deep Breath', 'skill', 0, 'self', [draw(2)], [draw(3)], ['draw'], 'uncommon'),
  C('neutral_discovery', '发现', 'Discovery', 'skill', 1, 'self', [{ op: 'discover' }], [{ op: 'discover' }, draw(1)], ['discover']),
  C('neutral_finesse', '灵巧', 'Finesse', 'skill', 0, 'self', [block(4), draw(1)], [block(6), draw(1)], ['defense', 'draw'], 'uncommon'),
  C('neutral_flash_of_steel', '钢闪', 'Flash of Steel', 'attack', 0, 'single_enemy', [dmg(3), draw(1)], [dmg(6), draw(1)], ['attack', 'draw'], 'uncommon'),
  C('neutral_good_instincts', '本能', 'Good Instincts', 'skill', 0, 'self', [block(5)], [block(8)], ['defense']),
  C('neutral_swift_strike', '迅捷', 'Swift Strike', 'attack', 0, 'single_enemy', [dmg(7)], [dmg(10)], ['attack'], 'uncommon'),
  C('neutral_trip', '绊倒', 'Trip', 'skill', 0, 'single_enemy', [status('vulnerable', 2)], [status('vulnerable', 3)], ['debuff'], 'uncommon'),
  C('neutral_apotheosis', '神化', 'Apotheosis', 'skill', 2, 'self', [{ op: 'upgrade_card' }, exh], [{ op: 'upgrade_card' }, exh], ['upgrade', 'exhaust'], 'rare'),
  C('neutral_hand_of_greed', '贪婪之手', 'Hand of Greed', 'attack', 2, 'single_enemy', [dmg(20), gold(5)], [dmg(25), gold(8)], ['attack', 'gold'], 'rare'),
  C('neutral_master_of_strategy', '战略大师', 'Master of Strategy', 'skill', 0, 'self', [draw(3), exh], [draw(4), exh], ['draw', 'exhaust'], 'rare'),
];

const out = old.slice(0, start) + '  // ═══════════════ 中立（12 张，照搬《杀戮尖塔》无色牌）═══════════════\n' + cards.join('\n') + '  ' + old.slice(end);
writeFileSync(p, out, 'utf8');
console.log('cards.neutral.mjs 已重建（中立 12 张 + 状态牌 + 诅咒）');
