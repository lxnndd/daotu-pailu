// DoT（中毒 / 灼烧 / 流血）结算时机的回归测试。
//
// 玩家 m07073：「中毒和灼烧这种东西应该是我回合结束后敌人回合开始前结算的」。
// 改动前敌人的 DoT 在 endOfRound 里跑 —— 也就是**敌人打完之后**。后果：
//   · 你把敌人毒到剩 1 血，它照样先砍你一刀再毒发身亡，毒完全失去「抢先手」的意义；
//   · 「毒杀」这种构筑不成立，丹修的实际强度被系统性低估。
// 现在敌人 DoT 落在 enemyTurn 开头（玩家回合已结束、敌人还没行动）。
//
// 同时守住两件**不能顺手搬走**的东西：
//   · 敌人自己的 `triggerStatuses(owner_turn_end)`（仪式 / 铁血 / 甲壳 的成长）留在回合末 ——
//     搬过来会让敌人凭空空涨一轮力量；
//   · 玩家自己的 DoT 仍留在 endPlayerTurn（玩家回合末），不能跟着一起挪。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle } from '../src/core/state.ts';
import { addStatus, getStatus } from '../src/core/state.ts';
import { endPlayerTurn, endOfRound, enemyTurn, newTracker } from '../src/core/engine.ts';
import { rollNextMove } from '../src/core/enemyAI.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

/** 造一场「符修 vs 单只一层小怪」的战斗当底座（职业无关，只借它的时序）。 */
function mkState(seed = 7) {
  const rng = new Rng(seed);
  const st = createBattle(data, { classId: 'talisman', enemyIds: ['act1_ooze'], seed, rng, ascension: 0 });
  return { rng, st };
}

test('敌人中毒：玩家回合结束时【不】结算', () => {
  const { rng, st } = mkState();
  const e = st.enemies[0];
  e.hp = e.maxHp = 100;
  addStatus(e, 'poison', 4);

  endPlayerTurn(data, st, rng, newTracker());

  assert.equal(e.hp, 100, '玩家回合末不该扣敌人的毒血 —— 毒要等敌人回合开头才发作');
});

test('敌人中毒：敌人回合开头结算', () => {
  const { rng, st } = mkState();
  const e = st.enemies[0];
  e.hp = e.maxHp = 100;
  addStatus(e, 'poison', 4);

  const tracker = newTracker();
  endPlayerTurn(data, st, rng, tracker);
  rollNextMove(data, st, e, rng);
  enemyTurn(data, st, rng, tracker);

  assert.equal(e.hp, 96, '4 层毒应当在敌人行动前扣掉 4 点');
});

test('毒杀：毒到血线的敌人来不及出手就先死', () => {
  const { rng, st } = mkState();
  const e = st.enemies[0];
  e.hp = 3;
  addStatus(e, 'poison', 9);
  const hp0 = st.player.hp;

  const tracker = newTracker();
  endPlayerTurn(data, st, rng, tracker);
  rollNextMove(data, st, e, rng);
  enemyTurn(data, st, rng, tracker);

  assert.ok(e.hp <= 0, '9 层毒应当把 3 血的敌人直接毒死');
  assert.equal(st.player.hp, hp0, '敌人已死，不该还能打到玩家 —— 这正是这次改动的意义');
});

test('玩家自己的 DoT 仍然在玩家回合末结算（不能被一起搬走）', () => {
  const { rng, st } = mkState();
  st.player.hp = st.player.maxHp = 100;
  addStatus(st.player, 'poison', 5);

  endPlayerTurn(data, st, rng, newTracker());

  assert.equal(st.player.hp, 95, '玩家的毒应当在自己的回合末结算');
});

test('敌人 DoT 每轮结算一次、衰减一次（层数走向不变）', () => {
  const { rng, st } = mkState();
  const e = st.enemies[0];
  e.hp = e.maxHp = 100;
  addStatus(e, 'poison', 3);

  const tracker = newTracker();

  // 第 1 轮：敌人回合开头扣 3 点，回合末衰减 3 → 2
  endPlayerTurn(data, st, rng, tracker);
  rollNextMove(data, st, e, rng);
  enemyTurn(data, st, rng, tracker);
  assert.equal(e.hp, 97, '第 1 轮：3 层毒 = 3 点');
  assert.equal(getStatus(e, 'poison'), 3, '结算时不减层');
  endOfRound(data, st, rng, tracker);
  assert.equal(getStatus(e, 'poison'), 2, '衰减发生在回合末');

  // 第 2 轮：只剩 2 层，扣 2 点
  endPlayerTurn(data, st, rng, tracker);
  rollNextMove(data, st, e, rng);
  enemyTurn(data, st, rng, tracker);
  assert.equal(e.hp, 95, '第 2 轮：2 层毒 = 2 点 —— 总量与改动前一致，只是时机提前了');
});
