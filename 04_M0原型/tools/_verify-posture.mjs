// v96 架势（body_posture）验证：单回合格挡保留 vs 不动如山（barricade）永久保留
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, makeCard, getStatus, addStatus } from '../src/core/state.ts';
import { playCard } from '../src/core/effects.ts';
import { newTracker, startPlayerTurn } from '../src/core/engine.ts';

const data = loadGameData();

function fresh() {
  const seed = 12345;
  const rng = new Rng(seed);
  const state = createBattle(data, { classId: 'body', enemyIds: ['act1_ooze'], seed, rng });
  state.phase = 'player_action';
  state.turn = 1;
  state.energy = 99;
  state.relics = [];   // 排除起始遗物 basic_body_mirror 的每回合 +3 格挡干扰
  return { state, rng };
}

// ① 打出架势：+10 格挡 + 1 层架势
{
  const { state, rng } = fresh();
  const inst = makeCard('body_posture');
  state.hand = [inst];
  const r = playCard(data, state, rng, inst, null, newTracker());
  console.log('① 打出架势 ok=', r.ok, '| 格挡 =', state.player.block, '（期望 10）| 架势层数 =', getStatus(state.player, 'posture'), '（期望 1）');
}

// ② 架势只保 1 次：下一次回合开始格挡保留，再下一次清空
{
  const { state, rng } = fresh();
  state.player.block = 7;
  addStatus(state.player, 'posture', 1);
  startPlayerTurn(data, state, rng, newTracker());
  const b1 = state.player.block;
  startPlayerTurn(data, state, rng, newTracker());
  console.log('② 架势：第1次回合开始格挡 =', b1, '（期望 7 保留）| 第2次 =', state.player.block, '（期望 0 清空）');
}

// ③ 对照：不动如山（barricade）永久保留
{
  const { state, rng } = fresh();
  state.player.block = 7;
  addStatus(state.player, 'barricade', 1);
  startPlayerTurn(data, state, rng, newTracker());
  const b1 = state.player.block;
  startPlayerTurn(data, state, rng, newTracker());
  console.log('③ 不动如山：第1次 =', b1, '第2次 =', state.player.block, '（两次都应 7）');
}
