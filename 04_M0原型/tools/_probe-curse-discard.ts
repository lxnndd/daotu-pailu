// 探针：诅咒能否被「弃牌 / 消耗」待办选中
// 玩家反馈：「丢牌丢不了诅咒」——先确认是核心逻辑不让弃，还是界面点不到。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle } from '../src/core/state.ts';
import { startBattle, newTracker } from '../src/core/engine.ts';
import { pickFromHand } from '../src/core/effects.ts';

const data = loadGameData();
const rng = new Rng(1);
const st = createBattle(data, { classId: 'demon', enemyIds: ['act1_bandit_leader'], seed: 1, rng });
startBattle(data, st, rng, newTracker());

const curses = [...data.cards.values()].filter((c) => c.type === 'curse');
console.log('诅咒总数:', curses.length);

for (const c of curses) {
  const card = { uid: 8000 + Math.floor(Math.random() * 1000), defId: c.id, upgraded: false, costOverride: null };
  st.hand.push(card as any);
  st.pendingPick = { discard: 1, exhaust: 0 };
  const r1 = pickFromHand(data, st, rng, card as any);
  st.pendingPick = { discard: 0, exhaust: 1 };
  const r2 = pickFromHand(data, st, rng, card as any);
  st.pendingPick = null;
  const idx = st.hand.findIndex((x) => x.uid === (card as any).uid);
  if (idx >= 0) st.hand.splice(idx, 1);
  const nm = (data.i18n[`card.${c.id}.name`] ?? c.id) as string;
  console.log(
    `${nm.padEnd(10)} flags=${JSON.stringify(c.flags ?? {})}  ->  弃牌:${r1 ?? '✗不能'}  消耗:${r2 ?? '✗不能'}`,
  );
}
