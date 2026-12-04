// 中立牌换成《杀戮尖塔 2》(STS2) 无色牌（15 张）；状态牌与诅咒段保留
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
let s = readFileSync(p, 'utf8');

const start = s.indexOf('  // ═══════════════ 中立（12 张，照搬《杀戮尖塔》无色牌）═══════════════');
if (start < 0) throw new Error('neutral marker not found');
const end = s.indexOf('];', start);
if (end < 0) throw new Error('neutral end not found');

const block = (n) => ({ op: 'block', amount: n, target: 'self' });
const dmg = (n) => ({ op: 'damage', amount: n, target: 'target' });
const aoe = (n) => ({ op: 'damage', amount: n, target: 'all_enemies' });
const draw = (n) => ({ op: 'draw', count: n });
const energy = (n) => ({ op: 'gain_energy', amount: n });
const status = (sid, n, t = 'target') => ({ op: 'apply_status', status: sid, stacks: n, target: t });
const exh = { op: 'exhaust', target: 'self' };

const C = (id, zh, en, type, cost, target, effects, upgrade, tags, rarity = 'uncommon', extra = {}) => `  {
    id: '${id}', zh: ${JSON.stringify(zh)}, en: ${JSON.stringify(en)},
    type: '${type}', rarity: '${rarity}', cost: ${cost}, target: '${target}',${extra.keywords ? `\n    keywords: ${JSON.stringify(extra.keywords)},` : ''}
    effects: ${JSON.stringify(effects)},
    upgrade: { effects: ${JSON.stringify(upgrade)} },
    tags: ${JSON.stringify(tags)},
  },`;

const cards = [
  // ── STS2 无色 · 罕见 ──
  C('neutral_flash', '一闪', 'Flash', 'attack', 0, 'single_enemy', [dmg(5), draw(1)], [dmg(8), draw(1)], ['attack', 'draw']),
  C('neutral_dramatic_entrance', '戏剧登场', 'Dramatic Entrance', 'attack', 0, 'all_enemies', [aoe(11), exh], [aoe(15), exh], ['aoe', 'exhaust'], 'uncommon', { keywords: ['innate'] }),
  C('neutral_ultimate_strike', '究极打击', 'Ultimate Strike', 'attack', 1, 'single_enemy', [dmg(14)], [dmg(20)], ['attack']),
  C('neutral_dark_shackles', '暗之足枷', 'Dark Shackles', 'skill', 0, 'single_enemy', [status('strength', 9, 'target')], [status('strength', 15, 'target')], ['debuff', 'exhaust']),
  C('neutral_jack_of_all_trades', '万事通', 'Jack of All Trades', 'skill', 0, 'self', [{ op: 'add_random_card', count: 1, to: 'hand' }, exh], [{ op: 'add_random_card', count: 2, to: 'hand' }, exh], ['discover', 'exhaust']),
  C('neutral_finesse', '技巧', 'Finesse', 'skill', 0, 'self', [block(4), draw(1)], [block(7), draw(1)], ['defense', 'draw']),
  C('neutral_production', '生产', 'Production', 'skill', 0, 'self', [energy(2), exh], [energy(2), exh], ['energy', 'exhaust']),
  C('neutral_forethought', '预读', 'Forethought', 'skill', 0, 'self', [draw(2), exh], [draw(2), exh], ['draw', 'exhaust']),
  C('neutral_panic_button', '紧急按钮', 'Panic Button', 'skill', 0, 'self', [block(30), exh], [block(40), exh], ['defense', 'exhaust']),
  C('neutral_ultimate_defend', '究极防御', 'Ultimate Defend', 'skill', 1, 'self', [block(11)], [block(15)], ['defense']),
  C('neutral_discovery', '发现', 'Discovery', 'skill', 1, 'self', [{ op: 'discover' }, exh], [{ op: 'discover' }, exh], ['discover', 'exhaust']),
  C('neutral_shockwave', '冲击波', 'Shockwave', 'skill', 2, 'all_enemies', [status('weak', 3, 'all_enemies'), status('vulnerable', 3, 'all_enemies'), exh], [status('weak', 5, 'all_enemies'), status('vulnerable', 5, 'all_enemies'), exh], ['debuff', 'exhaust']),
  C('neutral_valor', '武勇', 'Valor', 'skill', 1, 'self', [status('strength', 1, 'self'), status('dexterity', 1, 'self')], [status('strength', 2, 'self'), status('dexterity', 2, 'self')], ['buff']),
  // ── STS2 无色 · 稀有 ──
  C('neutral_hand_of_greed', '贪婪之手', 'Hand of Greed', 'attack', 2, 'single_enemy', [dmg(20), { op: 'on_kill', effects: [{ op: 'gain_gold', amount: 20 }] }], [dmg(25), { op: 'on_kill', effects: [{ op: 'gain_gold', amount: 25 }] }], ['attack', 'gold'], 'rare'),
  C('neutral_master_of_strategy', '战略家', 'Master of Strategy', 'skill', 0, 'self', [draw(3), exh], [draw(4), exh], ['draw', 'exhaust'], 'rare'),
];

s = s.slice(0, start) + '  // ═══════════════ 中立（15 张，照搬《杀戮尖塔 2》(STS2) 无色牌）═══════════════\n' + cards.join('\n') + '  ' + s.slice(end);
writeFileSync(p, s, 'utf8');
console.log('STS2 中立牌：' + cards.length + ' 张');
