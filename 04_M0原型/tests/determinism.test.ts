// 确定性回归测试：同种子 + 同输入 → 结果必须逐位一致
// 这是本项目性价比最高的测试（见 01_技术架构方案 §5.1），能在几秒内抓住 90% 的非确定性 bug。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng, RngStreams } from '../src/core/rng.ts';
import { createBattle, stateHash } from '../src/core/state.ts';
import { startBattle, endPlayerTurn, enemyTurn, endOfRound, isOver, newTracker } from '../src/core/engine.ts';
import { playBotTurn } from '../src/sim/bot.ts';
import { runBattle } from '../src/sim/bot.ts';

const data = loadGameData();

/** 用一个固定策略跑完一场，返回状态哈希序列 */
function runTrace(seed: number, classId = 'sword', enemyIds = ['act1_bandit_leader']): string[] {
  const rng = new Rng(seed);
  const tracker = newTracker();
  const state = createBattle(data, { classId, enemyIds, seed, rng });
  startBattle(data, state, rng, tracker);
  const trace = [stateHash(state)];
  let guard = 0;
  while (!isOver(state) && guard++ < 200) {
    playBotTurn(data, state, rng, { classId, enemyIds, seed, rng }, tracker);
    trace.push(stateHash(state));
    if (!isOver(state)) enemyTurn(data, state, rng, tracker);
    if (!isOver(state)) endOfRound(data, state, rng, tracker);
    trace.push(stateHash(state));
  }
  return trace;
}

test('同种子 + 同策略 → 状态哈希序列完全一致', () => {
  const a = runTrace(20261002);
  const b = runTrace(20261002);
  assert.deepEqual(a, b, '两次运行的轨迹应逐位一致');
});

test('同种子重复 20 次结果稳定', () => {
  const ref = runTrace(777).join('|');
  for (let i = 0; i < 20; i++) {
    assert.equal(runTrace(777).join('|'), ref, `第 ${i + 1} 次复现失败`);
  }
});

test('不同种子的战斗结果不同（抽样 10 个种子应出现 ≥2 种结局）', () => {
  const outcomes = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const rng = new Rng(1000 + i);
    const r = runBattle(data, { classId: 'sword', enemyIds: ['act1_bandit_leader'], seed: 1000 + i, rng });
    outcomes.add(`${r.victory}:${r.turns}`);
  }
  assert.ok(outcomes.size >= 2, `不同种子应产生不同结果，实际只有 ${[...outcomes].join(',')}`);
});

test('分层 RNG：各流互相独立（改动一个流不影响另一个）', () => {
  const a = new RngStreams(42, 1);
  const b = new RngStreams(42, 1);
  // 消耗 shuffle 流任意次数，不应影响 ai 流
  for (let i = 0; i < 50; i++) a.shuffle.next();
  assert.equal(a.ai.next(), b.ai.next(), 'ai 流不应受 shuffle 流影响');
});

test('全卡牌冒烟中不会产生 NaN（跑一场完整战斗后所有数值有限）', () => {
  const rng = new Rng(31415);
  const r = runBattle(data, { classId: 'demon', enemyIds: ['act1_iron_guard'], seed: 31415, rng });
  assert.ok(Number.isFinite(r.hpLeft));
  assert.ok(Number.isFinite(r.turns));
  assert.ok(r.turns > 0 && r.turns < 200, `回合数异常: ${r.turns}`);
});
