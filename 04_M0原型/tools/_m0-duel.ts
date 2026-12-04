// M0 技术验证：PvP 双人对局（headless，无网络 / 无 UI）
//
// 目的：验证「双 BattleState + 行动方视角投影/回写」调度层能跑通整局对战：
//   · 双方轮流出牌 / 随从攻击 / 结束回合；
//   · 伤害、格挡、状态、随从归属在双方视角下正确同步；
//   · 每局都能分出胜负，且不出现未捕获异常。
//
// 用法：node tools/_m0-duel.ts [局数]
import { loadGameData } from '../src/data/loader.ts';
import {
  createPvpBattle, applyAction, toView, type PvpAction, type PvpBattle, type Seat,
} from '../src/pvp/battle.ts';
import { playableCards, scoreCard, incomingDamage, chooseTarget } from '../src/sim/bot.ts';

const data = await loadGameData();

const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'] as const;
const CLASS_ZH: Record<string, string> = {
  sword: '剑修', talisman: '符修', alchemy: '丹修', body: '体修', demon: '魔修',
};

/** 从职业池 + 中立池构筑 30 张（同名普通/稀有 2 张、橙 1 张；v1 默认全升级） */
function buildDeck(classId: string): string[] {
  const ids: string[] = [];
  const take = (pool: { id: string; rarity: string; unplayable?: boolean }[]): void => {
    for (const c of pool) {
      const cap = c.rarity === 'rare' ? 1 : 2;
      for (let i = 0; i < cap && ids.length < 30; i++) ids.push(c.id);
    }
  };
  const own = [...data.cards.values()].filter(
    (c) => c.class === classId && !c.unplayable && c.type !== 'status' && c.type !== 'curse',
  );
  take(own);
  if (ids.length < 30) {
    const neutral = [...data.cards.values()].filter(
      (c) => c.class === 'neutral' && !c.unplayable && c.type !== 'status' && c.type !== 'curse',
    );
    take(neutral);
  }
  return ids.slice(0, 30);
}

/** 简易 bot：先随从攻击，再打估值最高的牌，否则结束回合 */
function botAction(pvp: PvpBattle, seat: Seat): PvpAction {
  const st = pvp.sides[seat].state;
  const foes = st.enemies.filter((e) => e.hp > 0);

  const ready = st.summons.filter(
    (s) => s.hp > 0 && s.kind === 'minion' && s.canAttack && !s.hasAttacked,
  );
  if (ready.length && foes.length) {
    const s = ready[0]!;
    return { type: 'minion_attack', uid: s.uid, targetId: foes[0]!.id };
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

interface DuelResult {
  seed: number;
  winner: number | 'draw' | null;
  round: number;
  steps: number;
  actions: number;
  errors: string[];
  pendingSkips: number;
  hp: [number, number];
  finished: boolean;
}

function runDuel(seed: number, classA: string, classB: string): DuelResult {
  const pvp = createPvpBattle(data, {
    seed,
    players: [
      { classId: classA, deckCardIds: buildDeck(classA), relicIds: [], potionIds: [], upgraded: true },
      { classId: classB, deckCardIds: buildDeck(classB), relicIds: [], potionIds: [], upgraded: true },
    ],
  });

  const errors: string[] = [];
  let pendingSkips = 0;
  let actions = 0;
  let steps = 0;

  while (pvp.phase !== 'finished' && steps++ < 800) {
    const seat = pvp.active;
    const st = pvp.sides[seat].state;

    // M0：选牌类待办暂不支持，直接清空（计入统计，用于评估后续优先级）
    if (st.pendingPick || st.pendingCardChoose) {
      st.pendingPick = null;
      st.pendingCardChoose = null;
      pendingSkips++;
    }

    const act = botAction(pvp, seat);
    const r = applyAction(pvp, seat, act);
    actions++;
    if (!r.ok) {
      errors.push(`${act.type}: ${r.error}`);
      const r2 = applyAction(pvp, seat, { type: 'end_turn' });
      if (!r2.ok) {
        errors.push(`end_turn 兜底失败: ${r2.error}`);
        break;
      }
    }

    const st2 = pvp.sides[seat].state;
    if (st2.pendingPick || st2.pendingCardChoose) {
      st2.pendingPick = null;
      st2.pendingCardChoose = null;
      pendingSkips++;
    }
  }

  return {
    seed,
    winner: pvp.winner,
    round: pvp.round,
    steps,
    actions,
    errors,
    pendingSkips,
    hp: [pvp.sides[0].state.player.hp, pvp.sides[1].state.player.hp],
    finished: pvp.phase === 'finished',
  };
}

// ─────────────── 主流程 ───────────────

const games = Number(process.argv[2] ?? 40);
const results: DuelResult[] = [];
const t0 = Date.now();

for (let i = 0; i < games; i++) {
  const a = CLASSES[i % CLASSES.length]!;
  const b = CLASSES[(i + 2) % CLASSES.length]!;
  const seed = 1000 + i;
  try {
    const r = runDuel(seed, a, b);
    results.push(r);
    if (i < 6) {
      const winnerZh = r.winner === 'draw' ? '平局' : r.winner === null ? '无' : CLASS_ZH[r.winner === 0 ? a : b]!;
      console.log(
        `第 ${i + 1} 局 ${CLASS_ZH[a]}(先) vs ${CLASS_ZH[b]}  seed=${seed}  ` +
        `胜者=${winnerZh}  ` +
        `回合=${r.round}  动作=${r.actions}  HP=${r.hp.join('/')}  ` +
        `错误=${r.errors.length}  选牌跳过=${r.pendingSkips}`,
      );
    }
  } catch (err) {
    results.push({
      seed, winner: null, round: 0, steps: 0, actions: 0,
      errors: [`异常: ${(err as Error).message}`], pendingSkips: 0, hp: [0, 0], finished: false,
    });
    console.log(`第 ${i + 1} 局 异常：${(err as Error).message}`);
  }
}

const finished = results.filter((r) => r.finished).length;
const withErrors = results.filter((r) => r.errors.length > 0);
const wins = [0, 0, 0]; // seat0 / seat1 / 平局
for (const r of results) {
  if (r.winner === 0) wins[0]++;
  else if (r.winner === 1) wins[1]++;
  else if (r.winner === 'draw') wins[2]++;
}
const avgRound = results.reduce((s, r) => s + r.round, 0) / results.length;
const avgActions = results.reduce((s, r) => s + r.actions, 0) / results.length;
const totalSkips = results.reduce((s, r) => s + r.pendingSkips, 0);
const avgHp = [
  results.reduce((s, r) => s + r.hp[0], 0) / results.length,
  results.reduce((s, r) => s + r.hp[1], 0) / results.length,
];

console.log('\n=== M0 双人对局汇总 ===');
console.log(`总局数 ${games}  完成 ${finished}  异常 ${games - finished}  有错误 ${withErrors.length}`);
console.log(`先手胜 ${wins[0]} / 后手胜 ${wins[1]} / 平局 ${wins[2]}`);
console.log(`平均回合 ${avgRound.toFixed(1)}  平均动作 ${avgActions.toFixed(1)}  平均剩余 HP ${avgHp.map((h) => h.toFixed(1)).join(' / ')}`);
console.log(`选牌待办跳过 ${totalSkips} 次`);
console.log(`耗时 ${((Date.now() - t0) / 1000).toFixed(2)} s`);

const samples = withErrors.slice(0, 5);
if (samples.length) {
  console.log('\n=== 错误样本（最多 5 条） ===');
  for (const r of samples) console.log(`seed=${r.seed}  ${r.errors.slice(0, 3).join(' | ')}`);
}

const ok = finished === games && withErrors.length === 0;
console.log(`\n${ok ? '✅ M0 通过：整局对战可跑通' : '❌ M0 未通过：存在异常/错误'}`);
process.exit(ok ? 0 : 1);
