// v96 三项修复的验证探针：①涅奥之怒/吹哨 target ②反震一次性 + 回合开始清除 ③四选一 C 方案
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, makeCard, getStatus } from '../src/core/state.ts';
import { playCard, triggerStatuses } from '../src/core/effects.ts';
import { newTracker, startPlayerTurn } from '../src/core/engine.ts';
import { createRun, rollCardChoices } from '../src/core/run.ts';

const data = loadGameData();

function fresh(enemyIds = ['act1_ooze']) {
  const seed = 12345;
  const rng = new Rng(seed);
  const state = createBattle(data, { classId: 'sword', enemyIds, seed, rng });
  state.phase = 'player_action';
  state.turn = 1;
  state.energy = 99;
  return { state, rng };
}

// ① target 字段
const t1 = data.cards.get('special_neows_fury')?.target;
const t2 = data.cards.get('special_whistle')?.target;
console.log('① target: neows_fury =', t1, '| whistle =', t2, '|', t1 === 'single_enemy' && t2 === 'single_enemy' ? 'OK' : 'FAIL');

// ② 涅奥之怒实战伤害（抽 2 张 → 10 伤）
{
  const { state, rng } = fresh();
  const inst = makeCard('special_neows_fury');
  state.hand = [inst, makeCard('sword_shadow'), makeCard('sword_shadow')];
  const e = state.enemies[0];
  const hp0 = e.hp;
  const r = playCard(data, state, rng, inst, e, newTracker());
  console.log('② 涅奥之怒 ok=', r.ok, r.error ?? '', '| 敌人HP', hp0, '→', e.hp, '| 期望 10 伤');
}

// ③ 反震：打出 → 受击一次反弹 2 且层数归零 → 再次受击不反弹 → 回合开始层数清 0
{
  const { state, rng } = fresh();
  const inst = makeCard('body_rebound');
  state.hand = [inst];
  playCard(data, state, rng, inst, null, newTracker());
  console.log('③ 打出反震：复仇层数 =', getStatus(state.player, 'retaliate_on_hurt'), '| 格挡 =', state.player.block, '（期望 5 / 5）');
  const e = state.enemies[0];
  const tracker = newTracker();
  const ctx = { data, state, rng, self: state.player, cardTarget: null, attacker: e, source: 'enemy', tracker };
  const hp0 = e.hp;
  triggerStatuses(ctx, state.player, 'owner_hurt');
  console.log('③ 第1次受击：敌人HP', hp0, '→', e.hp, '（期望 -2）| 复仇层数 =', getStatus(state.player, 'retaliate_on_hurt'), '（期望 0）');
  const hp1 = e.hp;
  triggerStatuses(ctx, state.player, 'owner_hurt');
  console.log('③ 第2次受击：敌人HP', hp1, '→', e.hp, '（期望不变）');
  // 再打一张 → startPlayerTurn 清 0
  const inst2 = makeCard('body_rebound');
  state.hand = [inst2];
  playCard(data, state, rng, inst2, null, newTracker());
  console.log('③ 再打一张：层数 =', getStatus(state.player, 'retaliate_on_hurt'));
  try { startPlayerTurn(data, state, rng, newTracker()); } catch (err) { console.log('  startPlayerTurn 异常：', err.message); }
  console.log('③ 回合开始后层数 =', getStatus(state.player, 'retaliate_on_hurt'), '（期望 0）');
}

// ④ 四选一 C 方案：5000 次统计
{
  const run = createRun(data, { classId: 'sword', seed: 1, rng: new Rng(1) });
  const rng = new Rng(777);
  let n = 0, badLen = 0, n4minion = 0, first3minion = 0, first3rare = 0;
  for (let i = 0; i < 5000; i++) {
    const out = rollCardChoices(data, run, rng, 'normal');
    n++;
    if (out.length !== 4) { badLen++; continue; }
    if (data.cards.get(out[3])?.class === 'minion') n4minion++;
    for (let k = 0; k < 3; k++) {
      const c = data.cards.get(out[k]);
      if (c?.class === 'minion') first3minion++;
      if (c?.rarity === 'rare') first3rare++;
    }
  }
  console.log('④ 5000 次：长度非4 =', badLen, '| 第4格随从率', (n4minion / n * 100).toFixed(1) + '%', '| 前3格随从次数', first3minion, '| 前3格金卡率', (first3rare / (n * 3) * 100).toFixed(2) + '%');
}
