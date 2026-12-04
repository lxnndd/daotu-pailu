// 遗物触发时机的回归测试。
//
// 为什么需要它：2026-12 给五职业配「招牌起始遗物」时发现，
//   startBattle 先触发 combat_start 遗物、紧接着 startPlayerTurn 第一行就把
//   `state.player.block = 0`，于是**所有「战斗开始时获得 N 点格挡」的遗物一直是空转**
//   （包括早就存在、玩家一直在抽的「铁指环」）。
// 这个 bug 不会被「卡牌能否打出」这类冒烟测试发现 —— 它只在实战开局那一瞬体现，
// 所以必须用「建一场战斗，看开局状态」的测试钉死。
//
// 教训（与之前那次一致）：状态/遗物类实现**不能靠 grep 状态名验证**，
// 必须真跑一场战斗再看数值。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun } from '../src/core/run.ts';
import { createBattle } from '../src/core/state.ts';
import { startBattle, newTracker } from '../src/core/engine.ts';
import { getStatus } from '../src/core/state.ts';

const data = loadGameData();

/**
 * 开一场真实战斗：用该职业的起始卡组 + 起始遗物，敌人用一层最简单的史莱姆。
 *
 * ⚠️ 注意 `createBattle` 的入参类型 `CreateBattleOptions` **只有**
 *    `{classId, enemyIds, seed, rng, ascension?, reviveAllowed?}` ——
 *    它**不接受** `relicIds` / `deckCardIds` / `startHp`（那些字段会被静默忽略，
 *    遗物永远是 `starting_relic_by_class` 推导出来的那几件）。
 *    所以这里要覆盖遗物必须在 `createBattle` 之后、`startBattle` 之前改 `state.relics`。
 *    （`runBattle` 是另一条路径，它在建好 state 之后再打补丁，所以那边传 `relicIds` 有效。）
 */
function openBattle(classId: string, seed = 20260101, overrideRelics?: string[]) {
  const rng = new Rng(seed);
  const run = createRun(data, { classId, seed, ascension: 0, rng });
  const state = createBattle(data, {
    classId,
    enemyIds: ['act1_ooze'],
    seed,
    rng,
    ascension: run.mods,
    reviveAllowed: true,
  } as never);
  if (overrideRelics) state.relics = [...overrideRelics];
  startBattle(data, state, rng, newTracker());
  return { state, run };
}

test('「战斗开始时获得格挡」的遗物必须真的加上格挡（不能被回合开始的清格挡吃掉）', () => {
  const { state } = openBattle('sword', 20260101, ['relic_anchor']);
  assert.equal(
    state.player.block, 10,
    `锚应在开局给出 10 点格挡，实际 ${state.player.block} —— `
    + '说明 combat_start 触发被 startPlayerTurn 的清格挡覆盖了',
  );
});

test('五职业招牌起始遗物都在开局生效', () => {
  const sword = openBattle('sword');
  assert.equal(getStatus(sword.state.player, 'strength'), 3, '剑修「养剑匣」应给 3 点力量');

  const talisman = openBattle('talisman');
  const runes = talisman.state.summons.filter((s) => s.kind === 'rune');
  assert.equal(runes.length, 2, `符修「百符囊」应开局召唤 2 个符，实际 ${runes.length}`);
  assert.ok(talisman.state.player.block >= 4, '符修「百符囊」应给至少 4 点格挡');

  const alchemy = openBattle('alchemy');
  const poisoned = alchemy.state.enemies.filter((e) => getStatus(e, 'poison') >= 3);
  assert.equal(poisoned.length, alchemy.state.enemies.length, '丹修「青囊丹炉」应对所有敌人施加 3 层中毒（设定：开局 3 层）');

  const body = openBattle('body');
  assert.equal(body.state.player.block, 3, '体修「玄铁护心镜」应给 3 点格挡');

  // 魔修「血魔印」在失去生命时才触发，这里只验证它确实装配上了
  const demon = openBattle('demon');
  assert.ok(demon.run.relics.includes('basic_demon_seal'), '魔修应装配「血魔印」');
});

test('符不进入敌人的可选目标（符不可被攻击）', () => {
  const { state } = openBattle('talisman');
  const runes = state.summons.filter((s) => s.kind === 'rune');
  assert.ok(runes.length > 0, '符修开局应至少有 1 个符');
  for (const r of runes) {
    assert.equal(r.untargetable, true, `符「${r.zh ?? r.defId}」必须标记为不可被攻击`);
  }
  const minions = state.summons.filter((s) => s.kind === 'minion');
  for (const m of minions) {
    assert.notEqual(m.untargetable, true, '随从必须是可以被攻击的');
  }
});
