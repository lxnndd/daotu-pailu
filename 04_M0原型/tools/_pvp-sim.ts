// PvP 平衡数据：5×5 职业对局矩阵（headless，双方 bot，直接驱动 PvP 调度层）
//
// 用法：node tools/_pvp-sim.ts [每对局数]
// 输出：职业 × 职业 胜率矩阵、职业总胜率、先手胜率、平均回合/动作、错误与选牌次数。
import { loadGameData } from '../src/data/loader.ts';
import {
  createPvpBattle, applyAction, type PvpAction, type PvpBattle, type Seat,
} from '../src/pvp/battle.ts';
import { playableCards, scoreCard, incomingDamage, chooseTarget } from '../src/sim/bot.ts';

const data = await loadGameData();

const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'] as const;
const CLASS_ZH: Record<string, string> = {
  sword: '剑修', talisman: '符修', alchemy: '丹修', body: '体修', demon: '魔修',
};

/** 从职业池 + 中立池构筑 30 张（稀有 1 张、其它 2 张） */
function buildDeck(classId: string): string[] {
  const ids: string[] = [];
  const take = (pool: { id: string; rarity: string }[]): void => {
    for (const c of pool) {
      const cap = c.rarity === 'rare' ? 1 : 2;
      for (let i = 0; i < cap && ids.length < 30; i++) ids.push(c.id);
    }
  };
  const pickable = (c: { unplayable?: boolean; type: string }): boolean =>
    !c.unplayable && c.type !== 'status' && c.type !== 'curse';
  take([...data.cards.values()].filter((c) => c.class === classId && pickable(c)));
  if (ids.length < 30) take([...data.cards.values()].filter((c) => c.class === 'neutral' && pickable(c)));
  return ids.slice(0, 30);
}

const DECKS: Record<string, string[]> = Object.fromEntries(CLASSES.map((c) => [c, buildDeck(c)]));

/** 简易 bot 动作：先随从攻击，再打出估值最高的牌 */
function botAction(pvp: PvpBattle, seat: Seat): PvpAction {
  const st = pvp.sides[seat].state;
  const foes = st.enemies.filter((e) => e.hp > 0);
  const ready = st.summons.filter((s) => s.hp > 0 && s.kind === 'minion' && s.canAttack && !s.hasAttacked);
  if (ready.length && foes.length) {
    return { type: 'minion_attack', uid: ready[0]!.uid, targetId: foes[0]!.id };
  }
  const playable = playableCards(data, st);
  if (playable.length) {
    const inc = incomingDamage(data, st);
    const scored = playable.map((c) => ({ c, s: scoreCard(data, st, c, 'greedy', inc) }));
    scored.sort((a, b) => b.s - a.s);
    const best = scored[0];
    if (best && best.s > 0) {
      const idx = st.hand.indexOf(best.c);
      if (idx >= 0) {
        const def = data.cards.get(best.c.defId);
        const target = def?.target === 'single_enemy' ? chooseTarget(st, 0) : null;
        return { type: 'play_card', handIndex: idx, targetId: target?.id };
      }
    }
  }
  return { type: 'end_turn' };
}

interface SimResult {
  winner: number | 'draw' | null;
  round: number;
  actions: number;
  opts: number;
  errors: string[];
  finished: boolean;
}

function runDuel(seed: number, a: string, b: string): SimResult {
  const pvp = createPvpBattle(data, {
    seed,
    players: [
      { classId: a, deckCardIds: DECKS[a]!, relicIds: [], potionIds: [], upgraded: true },
      { classId: b, deckCardIds: DECKS[b]!, relicIds: [], potionIds: [], upgraded: true },
    ],
  });
  const errors: string[] = [];
  let actions = 0;
  let opts = 0;
  let guard = 0;

  while (pvp.phase !== 'finished' && guard++ < 1000) {
    const seat = pvp.active;
    const st = pvp.sides[seat].state;
    // 选牌待办：按服务端 AI 托管的同一策略处理
    const choose = st.pendingCardChoose;
    if (choose) {
      const id = choose.choices[0];
      if (id) {
        const r = applyAction(pvp, seat, { type: 'choose_card', cardId: id });
        actions++; opts++;
        if (!r.ok) errors.push('choose_card: ' + r.error);
        continue;
      }
      st.pendingCardChoose = null;
      continue;
    }
    const pick = st.pendingPick;
    if (pick) {
      const card = st.hand[0];
      let ok = false;
      if (card) {
        const r = applyAction(pvp, seat, { type: 'pick_hand', handUid: card.uid });
        actions++; opts++;
        ok = r.ok;
        if (!r.ok) errors.push('pick_hand: ' + r.error);
      }
      if (!ok) {
        const r = applyAction(pvp, seat, { type: 'finish_discard' });
        actions++; opts++;
        if (!r.ok) { errors.push('finish_discard: ' + r.error); break; }
      }
      continue;
    }
    const act = botAction(pvp, seat);
    const r = applyAction(pvp, seat, act);
    actions++;
    if (!r.ok) {
      errors.push(act.type + ': ' + r.error);
      const r2 = applyAction(pvp, seat, { type: 'end_turn' });
      if (!r2.ok) { errors.push('end_turn 兜底失败: ' + r2.error); break; }
    }
  }
  return { winner: pvp.winner, round: pvp.round, actions, opts, errors, finished: pvp.phase === 'finished' };
}

// ─────────────── 主流程 ───────────────
const perPair = Number(process.argv[2] ?? 40);
const t0 = Date.now();
/** cells[a|b] = a 视角下对 b 的胜场与总局数 */
const cells = new Map<string, { w: number; n: number }>();
function cellOf(a: string, b: string): { w: number; n: number } {
  const k = a + '|' + b;
  let v = cells.get(k);
  if (!v) { v = { w: 0, n: 0 }; cells.set(k, v); }
  return v;
}
const firstGames = new Map<string, number>();
const firstWins = new Map<string, number>();
const all: SimResult[] = [];

for (const a of CLASSES) {
  for (const b of CLASSES) {
    if (a === b) continue;
    for (let g = 0; g < perPair; g++) {
      const seed = 10000 + g * 97 + CLASSES.indexOf(a) * 13 + CLASSES.indexOf(b) * 7;
      const aFirst = g % 2 === 0;
      const s0 = aFirst ? a : b;
      const s1 = aFirst ? b : a;
      const r = runDuel(seed, s0, s1);
      all.push(r);
      cellOf(a, b).n++; cellOf(b, a).n++;
      const winCls = r.winner === 0 ? s0 : r.winner === 1 ? s1 : null;
      if (winCls) {
        const loser = winCls === a ? b : a;
        cellOf(winCls, loser).w++;
      }
      firstGames.set(s0, (firstGames.get(s0) ?? 0) + 1);
      if (r.winner === 0) firstWins.set(s0, (firstWins.get(s0) ?? 0) + 1);
    }
  }
}

const total = all.length;
const finished = all.filter((r) => r.finished).length;
const errs = all.filter((r) => r.errors.length > 0);
const draws = all.filter((r) => r.winner === 'draw').length;
const avgRound = all.reduce((s, r) => s + r.round, 0) / total;
const avgAct = all.reduce((s, r) => s + r.actions, 0) / total;
const totalOpts = all.reduce((s, r) => s + r.opts, 0);
const pad = (s: string, n: number): string => s + ' '.repeat(Math.max(0, n - [...s].length));

console.log('=== PvP 职业对局矩阵（双方 bot · 贪心策略 · 30 张全升级卡组）===');
console.log(`每对 ${perPair} 局 · 总 ${total} 局 · 完成 ${finished} · 平局 ${draws} · 有错误 ${errs.length}`);
console.log('');
let head = pad('职业', 8) + pad('总胜率', 10);
for (const b of CLASSES) head += pad('对' + CLASS_ZH[b]!, 9);
console.log(head);
for (const a of CLASSES) {
  const wins = CLASSES.reduce((s, b) => (a === b ? s : s + cellOf(a, b).w), 0);
  const games = CLASSES.reduce((s, b) => (a === b ? s : s + cellOf(a, b).n), 0);
  let line = pad(CLASS_ZH[a]!, 8) + pad(((wins / Math.max(1, games)) * 100).toFixed(1) + '%', 10);
  for (const b of CLASSES) {
    if (a === b) { line += pad('—', 9); continue; }
    const c = cellOf(a, b);
    line += pad(((c.w / Math.max(1, c.n)) * 100).toFixed(0) + '%', 9);
  }
  console.log(line);
}
console.log('');
console.log('先手胜率：');
for (const c of CLASSES) {
  const f = firstGames.get(c) ?? 1;
  const w = firstWins.get(c) ?? 0;
  console.log(`  ${CLASS_ZH[c]}（先手）${((w / f) * 100).toFixed(1)}%（${w}/${f}）`);
}
const firstTotal = [...firstWins.values()].reduce((s, v) => s + v, 0);
const firstAll = [...firstGames.values()].reduce((s, v) => s + v, 0);
console.log(`  合计先手胜率 ${((firstTotal / Math.max(1, firstAll)) * 100).toFixed(1)}%（${firstTotal}/${firstAll}）`);
console.log('');
console.log(`平均回合 ${avgRound.toFixed(1)} · 平均动作 ${avgAct.toFixed(1)} · 选牌动作 ${totalOpts}`);
console.log(`耗时 ${((Date.now() - t0) / 1000).toFixed(2)} s`);
if (errs.length) {
  console.log('');
  console.log('错误样例（前 5）：');
  for (const e of errs.slice(0, 5)) console.log('  ' + e.errors.join(' | '));
}
