// v97 探针：铁臂 / 骨劲 / 血怒 三张「本回合」卡必须在回合结束时失效
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, makeCard, getStatus } from '../src/core/state.ts';
import { playCard, triggerStatuses } from '../src/core/effects.ts';
import { applyDamage } from '../src/core/damage.ts';
import { newTracker, startPlayerTurn, endPlayerTurn } from '../src/core/engine.ts';

const data = loadGameData();

function fresh(classId = 'body') {
  const seed = 777;
  const rng = new Rng(seed);
  const state = createBattle(data, { classId, enemyIds: ['act1_ooze'], seed, rng });
  state.phase = 'player_action';
  state.turn = 1;
  state.energy = 99;
  state.relics = [];
  return { state, rng };
}

// ① 铁臂：+2 攻击加成，回合结束后清除
{
  const { state, rng } = fresh();
  const inst = makeCard('body_ironarm');
  state.hand = [inst];
  playCard(data, state, rng, inst, null, newTracker());
  const b1 = getStatus(state.player, 'attack_bonus_turn');
  startPlayerTurn(data, state, rng, newTracker());
  endPlayerTurn(data, state, rng, newTracker());
  const b2 = getStatus(state.player, 'attack_bonus_turn');
  console.log(`① 铁臂：打出后加成 = ${b1}（期望 2）→ 回合结束后 = ${b2}（期望 0）`);
}

// ② 骨劲：10 格挡 → +2 临时力量，回合结束扣回
{
  const { state, rng } = fresh();
  state.player.block = 10;
  const inst = makeCard('body_bonestrength');
  state.hand = [inst];
  playCard(data, state, rng, inst, null, newTracker());
  const str1 = getStatus(state.player, 'strength');
  const tmp1 = getStatus(state.player, 'temp_strength');
  endPlayerTurn(data, state, rng, newTracker());
  const str2 = getStatus(state.player, 'strength');
  const tmp2 = getStatus(state.player, 'temp_strength');
  console.log(`② 骨劲：力量 = ${str1} 临时力量 = ${tmp1}（期望 2 / 2）→ 回合结束后 力量 = ${str2} 临时力量 = ${tmp2}（期望 0 / 0）`);
}

// ③ 血怒：受伤（走 enemyAI 同款触发链）→ +1 临时力量，回合结束扣回
{
  const { state, rng } = fresh('demon');
  const inst = makeCard('demon_bloodrage');
  state.hand = [inst];
  playCard(data, state, rng, inst, null, newTracker());
  const r1 = getStatus(state.player, 'rage_on_hurt_turn');
  applyDamage(data, state, state.player, 3, { ignoreBlock: true });
  // 真实链路由 enemyAI.ts:175 / effects.ts onPlayerLosesHp 派发（applyDamage 只累加、不直接派发）
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'status', tracker: newTracker() };
  triggerStatuses(ctx, state.player, 'owner_hurt');
  const str1 = getStatus(state.player, 'strength');
  const tmp1 = getStatus(state.player, 'temp_strength');
  endPlayerTurn(data, state, rng, newTracker());
  const r2 = getStatus(state.player, 'rage_on_hurt_turn');
  const str2 = getStatus(state.player, 'strength');
  console.log(`③ 血怒：层数 = ${r1}（期望 1）；受伤后 力量 = ${str1} 临时力量 = ${tmp1}（期望 1 / 1）→ 回合结束后 状态 = ${r2}（期望 0）力量 = ${str2}（期望 0）`);
}

// ④ 对照：磨锋（既有临时力量）与越战越勇（能力永久）
{
  const { state, rng } = fresh('sword');
  const inst = makeCard('sword_whet');
  state.hand = [inst];
  playCard(data, state, rng, inst, null, newTracker());
  const s1 = getStatus(state.player, 'strength');
  endPlayerTurn(data, state, rng, newTracker());
  console.log(`④ 磨锋：力量 = ${s1}（期望 3）→ 回合结束后 = ${getStatus(state.player, 'strength')}（期望 0）`);
}
