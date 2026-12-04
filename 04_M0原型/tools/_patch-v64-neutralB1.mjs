// v64：中立牌 B 级第一批 —— 横祸(随机打出抽牌堆) / 贪婪之手(斩杀金币) / 均衡+箭雨(本回合保留手牌)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) rules：本回合保留手牌 状态 ─────────
let rules = readFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), 'utf8');
if (!rules.includes("id: 'retain_this_turn'")) {
  const anchor = /  \{ id: 'retain_hand', zh: '符文金字塔'/;
  const insert = [
    '  // 均衡 / 箭雨：本回合结束时不弃手牌',
    "  { id: 'retain_this_turn', zh: '手牌保留', en: 'Retain Hand', is_debuff: false,",
    "    stacking: 'duration_only', decay: 'turn_end_clear',",
    "    zh_desc: '本回合结束时不再弃掉手牌。', en_desc: 'You do not discard your hand this turn.' },",
    '',
  ].join('\n');
  rules = rules.replace(anchor, insert + "  { id: 'retain_hand', zh: '符文金字塔'");
  writeFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), rules, 'utf8');
  console.log('rules：retain_this_turn');
}

// ───────── 2) effects：play_random_drawpile op + 斩杀金币 ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');

const a1 = `    case 'play_random_discard_attacks': {`;
const a2 = `    case 'play_random_drawpile': {
      // 横祸（Catastrophe）：从抽牌堆随机打出 N 张牌
      const n = Math.max(1, num('count', 2));
      for (let i = 0; i < n; i++) {
        if (!state.drawPile.length) break;
        const card = state.drawPile.splice(ctx.rng.int(0, state.drawPile.length - 1), 1)[0]!;
        playCardWithoutCost(data, state, ctx.rng, card, ctx.tracker);
        if (state.phase === 'victory' || state.phase === 'defeat') break;
      }
      break;
    }
    case 'play_random_discard_attacks': {`;
if (!eff.includes(a1)) throw new Error('discard op anchor not found');
eff = eff.replace(a1, a2);

// 斩杀金币：在击杀判定段执行 effects 里的 kill_gold
const k1 = `  if (killed) {
    state.killsThisCombat++;`;
const k2 = `  if (killed) {
    // 贪婪之手（Hand of Greed）：斩杀时获得金币
    for (const e of effectsOf(data, playInst)) {
      if (e.op === 'kill_gold') state.gold = (state.gold ?? 0) + Number(e.amount ?? 0);
    }
    state.killsThisCombat++;`;
if (!eff.includes(k1)) throw new Error('kill anchor not found');
eff = eff.replace(k1, k2);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：play_random_drawpile + kills gold');

// ───────── 3) engine：retain_this_turn 参与回合末保留 ─────────
let eng = readFileSync(join(SRC, 'engine.ts'), 'utf8');
const e1 = `  const retainAll = getStatus(state.player, 'retain_hand') > 0;`;
const e2 = `  const retainAll = getStatus(state.player, 'retain_hand') > 0 || getStatus(state.player, 'retain_this_turn') > 0;`;
if (!eng.includes(e1)) throw new Error('retain anchor not found');
eng = eng.replace(e1, e2);
writeFileSync(join(SRC, 'engine.ts'), eng, 'utf8');
console.log('engine：retain_this_turn');

// ───────── 4) 卡牌数据 ─────────
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_catastrophe', {
  type: 'skill', cost: 2, target: 'none',
  effects: [{ op: 'play_random_drawpile', count: 2 }],
  upgrade: { effects: [{ op: 'play_random_drawpile', count: 3 }] },
  note: '忠实：从抽牌堆中随机打出 2 张牌（升级 3 张）',
});
patch('neutral_hand_of_greed', {
  effects: [
    { op: 'damage', amount: 20, target: 'target' },
    { op: 'kill_gold', amount: 20 },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 25, target: 'target' },
      { op: 'kill_gold', amount: 25 },
    ],
  },
  note: '忠实：造成 20 点伤害；斩杀时获得 20 金币（升级 25/25）',
});
patch('neutral_equilibrium', {
  type: 'skill', cost: 2, target: 'self',
  effects: [
    { op: 'block', amount: 13, target: 'self' },
    { op: 'apply_status', status: 'retain_this_turn', stacks: 1, target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'block', amount: 16, target: 'self' },
      { op: 'apply_status', status: 'retain_this_turn', stacks: 1, target: 'self' },
    ],
  },
  keywords: [],
  note: '忠实：获得 13 点格挡；在本回合保留你的手牌（升级 16）',
});
patch('neutral_salvo', {
  type: 'attack', cost: 1, target: 'target',
  effects: [
    { op: 'damage', amount: 12, target: 'target' },
    { op: 'apply_status', status: 'retain_this_turn', stacks: 1, target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 16, target: 'target' },
      { op: 'apply_status', status: 'retain_this_turn', stacks: 1, target: 'self' },
    ],
  },
  keywords: [],
  note: '忠实：造成 12 点伤害；在本回合保留你的手牌（升级 16）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：横祸 / 贪婪之手 / 均衡 / 箭雨');
