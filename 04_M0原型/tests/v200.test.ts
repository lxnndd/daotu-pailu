// v200 回归：遗物「上回合」条件首回合不触发；机械随从金身 / 超限 / 连击 / 抽牌成长。
//
// 为什么单独写：这些都是「卡面写了、引擎没实现」的缺口（用户 2026-11-10 报告），
// 靠 grep 状态名验证不了，必须真跑一场战斗 / 真抽一张牌。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createRun } from '../src/core/run.ts';
import { createBattle, makeSummon, makeCard, drawCards } from '../src/core/state.ts';
import { startBattle, startPlayerTurn, minionAttack, newTracker } from '../src/core/engine.ts';
import { playCard } from '../src/core/effects.ts';
import { applyDamage } from '../src/core/damage.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState } from '../src/core/types.ts';

const data = loadGameData();

function mkBattle(seed: number): BattleState {
  const rng = new Rng(seed);
  return createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed, rng });
}

test('孙子兵法：战斗第一回合没有「上回合」，不该白给 1 能量', () => {
  const rng = new Rng(11);
  const run = createRun(data, { classId: 'sword', seed: 11, ascension: 0, rng });
  void run;
  const state = mkBattle(11);
  state.relics = ['relic_art_of_war'];
  startBattle(data, state, rng, newTracker());
  assert.equal(state.turn, 1);
  assert.equal(state.energy, state.energyMax, '首回合不该有孙子兵法的 +1 能量');
});

test('怀表：第一回合也不该按「上回合没出牌」多抽 3 张', () => {
  const rng = new Rng(12);
  const state = mkBattle(12);
  state.relics = ['relic_pocketwatch'];
  startBattle(data, state, rng, newTracker());
  assert.equal(state.turn, 1);
  assert.equal(state.hand.length, 5, '首回合应只抽基础 5 张');
});

test('战争机器：抽到机械随从时自身 +3/+3', () => {
  const state = mkBattle(13);
  state.summons.push(makeSummon(data, 'summon_war_machine'));
  const wm = state.summons[0]!;
  const before = { atk: wm.atk, hp: wm.hp, maxHp: wm.maxHp };
  state.drawPile = [makeCard('summon_wally')];
  drawCards(data, state, 1, new Rng(13));
  assert.equal(wm.atk, before.atk + 3, '战争机器攻击力应 +3');
  assert.equal(wm.hp, before.hp + 3, '战争机器生命应 +3');
  assert.equal(wm.maxHp, before.maxHp + 3, '战争机器生命上限应 +3');
});

test('战争机器：抽到非机械随从不成长', () => {
  const state = mkBattle(14);
  state.summons.push(makeSummon(data, 'summon_war_machine'));
  const wm = state.summons[0]!;
  const before = wm.atk;
  state.drawPile = [makeCard('sword_strike')];
  drawCards(data, state, 1, new Rng(14));
  assert.equal(wm.atk, before);
});

test('超限：打出后下回合开始锁定 4 点能量', () => {
  const rng = new Rng(15);
  const state = mkBattle(15);
  state.phase = 'player_action';
  state.energy = 3;
  const card = makeCard('summon_war_machine');
  state.hand.push(card);
  const res = playCard(data, state, rng, card, null, newTracker());
  assert.ok(res.ok, `战争机器应能打出：${res.error ?? ''}`);
  assert.equal(state.overloadNextTurn, 4);
  startPlayerTurn(data, state, rng, newTracker());
  assert.equal(state.overloadNextTurn, 0, '超限只锁一回合');
  assert.equal(state.energy, Math.max(0, state.energyMax - 4), '本回合应少 4 点能量');
});

test('金身：随从第一次受到的伤害完全抵消，第二次正常结算', () => {
  const state = mkBattle(16);
  state.summons.push(makeSummon(data, 'summon_rusty_shield'));
  const shield = state.summons[0]!;
  const hp0 = shield.hp;
  applyDamage(data, state, shield, 5, { isAttack: true });
  assert.equal(shield.hp, hp0, '金身应抵消这次伤害');
  assert.equal(shield.shieldUsed, true, '金身应被消耗');
  applyDamage(data, state, shield, 2, { isAttack: true });
  assert.equal(shield.hp, hp0 - 2, '第二次伤害应正常结算');
});

test('连击：马克999 手动攻击也结算两次', () => {
  const state = mkBattle(17);
  state.summons.push(makeSummon(data, 'summon_mark999'));
  const mark = state.summons[0]!;
  state.phase = 'player_action';
  mark.canAttack = true;
  const enemy = state.enemies[0]!;
  enemy.hp = 999;
  const before = enemy.hp;
  minionAttack(data, state, new Rng(17), newTracker(), mark.uid, enemy.id);
  assert.equal(before - enemy.hp, 16, '8 攻 × 2 次 = 16');
});
