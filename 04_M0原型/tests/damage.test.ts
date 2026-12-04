// 伤害与格挡公式测试
// 公式顺序（固定，见主大纲 §3.7）：BASE → +力量 → ×虚弱 → ×易伤 → −减伤 → 取整 → 扣格挡

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { computeAttackDamage, applyDamage, gainBlock } from '../src/core/damage.ts';
import { addStatus } from '../src/core/state.ts';
import type { BattleState, Combatant } from '../src/core/types.ts';

const data = loadGameData();

function dummy(id: string, hp = 50): Combatant {
  return { id, nameKey: id, hp, maxHp: hp, block: 0, statuses: new Map() };
}

function fakeState(player: Combatant, enemies: Combatant[] = []): BattleState {
  return {
    seed: 0, turn: 1, phase: 'player_action',
    player, enemies: enemies as any, summons: [],
    energy: 3, energyMax: 3, drawPerTurn: 5, handLimit: 10, summonLimit: 3,
    hand: [], drawPile: [], discardPile: [], exhaustPile: [], relics: [],
    cardsPlayedThisTurn: 0, attacksPlayedThisTurn: 0, skillsPlayedThisTurn: 0,
    gainedBlockThisTurn: 0, killsThisCombat: 0, effectDepth: 0, log: [],
  };
}

test('基础伤害：无任何修正时等于基础值', () => {
  const a = dummy('a'); const d = dummy('d');
  const v = computeAttackDamage({ data, attacker: a, defender: d, base: 6 });
  assert.equal(v, 6);
});

test('力量：每层 +1 伤害', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(a, 'strength', 3);
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 6 }), 9);
});

test('易伤：受到攻击伤害 +50%（向下取整）', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(d, 'vulnerable', 2);
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 7 }), 10); // 7*1.5=10.5→10
});

test('虚弱：造成攻击伤害 -25%', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(a, 'weak', 1);
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 8 }), 6); // 8*0.75=6
});

test('力量先加算、易伤后乘算（顺序不可颠倒）', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(a, 'strength', 2);
  addStatus(d, 'vulnerable', 1);
  // 正确：(6+2)*1.5 = 12 ；若先乘后加则为 6*1.5+2 = 11
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 6 }), 12);
});

test('力量 + 虚弱 + 易伤 三者叠加', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(a, 'strength', 4);
  addStatus(a, 'weak', 1);
  addStatus(d, 'vulnerable', 1);
  // (10+4)*0.75*1.5 = 15.75 → 15
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 10 }), 15);
});

test('减伤（体修「铁铸」）在乘算之后扣除', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(d, 'damage_reduction', 3);
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 10 }), 7);
});

test('伤害下限为 0（不会被减成负数）', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(d, 'damage_reduction', 99);
  assert.equal(computeAttackDamage({ data, attacker: a, defender: d, base: 5 }), 0);
});

test('格挡吸收伤害，溢出部分穿透到生命', () => {
  const state = fakeState(dummy('p'));
  const target = dummy('t', 50);
  target.block = 4;
  const lost = applyDamage(data, state, target, 10);
  assert.equal(target.block, 0, '格挡应被消耗完');
  assert.equal(lost, 6, '溢出 6 点应穿透到生命');
  assert.equal(target.hp, 44);
});

test('无视格挡的伤害直接扣血（DoT）', () => {
  const state = fakeState(dummy('p'));
  const target = dummy('t', 50);
  target.block = 20;
  const lost = applyDamage(data, state, target, 7, { ignoreBlock: true });
  assert.equal(target.block, 20, '格挡不应被消耗');
  assert.equal(lost, 7);
});

test('荆棘：被攻击时反弹等量伤害给攻击者', () => {
  const player = dummy('p', 50);
  const enemy = dummy('e', 30);
  addStatus(player, 'thorns', 3);
  const state = fakeState(player, [enemy]);
  applyDamage(data, state, player, 10, { isAttack: true });
  assert.equal(enemy.hp, 27, '荆棘应反弹 3 点给敌人');
});

test('敏捷：从卡牌获得的格挡 +1/层', () => {
  const player = dummy('p', 50);
  addStatus(player, 'dexterity', 2);
  const state = fakeState(player);
  gainBlock(data, state, 5);
  assert.equal(player.block, 7);
});

test('多段攻击：逐段吃力量加成（三段 6 伤 + 2 力量 = 24）', () => {
  const a = dummy('a'); const d = dummy('d');
  addStatus(a, 'strength', 2);
  const per = computeAttackDamage({ data, attacker: a, defender: d, base: 6 });
  assert.equal(per * 3, 24);
});

test('荆棘：被格挡完全吸收也要反弹', () => {
  const player = dummy('p', 50);
  const enemy = dummy('e', 30);
  addStatus(player, 'thorns', 3);
  player.block = 20;
  const state = fakeState(player, [enemy]);
  const lost = applyDamage(data, state, player, 10, { isAttack: true });
  assert.equal(lost, 0, '格挡吸收，不应掉血');
  assert.equal(enemy.hp, 27, '荆棘仍应反弹 3 点');
});

test('反震：受到攻击（即使被格挡）时反弹并清除', async () => {
  const { Rng } = await import('../src/core/rng.ts');
  const { newTracker } = await import('../src/core/engine.ts');
  const { flushHpLossTriggers } = await import('../src/core/effects.ts');
  const player = dummy('p', 50);
  const enemy = dummy('e', 30);
  addStatus(player, 'retaliate_on_hurt', 5);
  player.block = 20;
  const state = fakeState(player, [enemy]);
  applyDamage(data, state, player, 10, { isAttack: true, attacker: enemy as any });
  flushHpLossTriggers(data, state, new Rng(1), newTracker());
  assert.equal(player.block, 10, '格挡吸收 10 点');
  assert.equal(enemy.hp, 25, '反震应造成 5 点伤害');
  assert.equal(player.statuses.get('retaliate_on_hurt') ?? 0, 0, '反震触发后应移除');
});
