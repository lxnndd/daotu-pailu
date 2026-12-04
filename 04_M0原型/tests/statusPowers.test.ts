// 「能力牌到底有没有生效」测试。
//
// 背景：魔修/体修/剑修共有 5 张招牌能力牌的效果在引擎里从未接线 —— 玩家花 2~3 费打出去什么都不发生，
// 而机器人还会主动去打这些废牌（bot.ts 的 lowHpPowers 白名单），双重拖累数据。
// 逐个守住：魔化（增伤 modifier）、不败（减伤 modifier）、血月（回合末回血 trigger）、
// 死愿 / 不死身（卡牌来源的复活）、魔障 / 魔道永昌（按诅咒数一次性结算）。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { makeCard, addStatus, getStatus } from '../src/core/state.ts';
import { computeAttackDamage, applyDamage } from '../src/core/damage.ts';
import { playCard, tryRevive, type EffectContext } from '../src/core/effects.ts';
import { endPlayerTurn, newTracker } from '../src/core/engine.ts';
import { createRun, addCardToRunDeck } from '../src/core/run.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState, EnemyInstance } from '../src/core/types.ts';

const data = loadGameData();

function mkEnemy(hp = 400): EnemyInstance {
  return {
    id: 'e0', defId: 'act1_slime', nameKey: 'enemy.act1_slime', kind: 'normal',
    hp, maxHp: hp, block: 0, statuses: new Map(), nextMoveId: null, seqIndex: 0,
  };
}

function mkState(hp = 60): BattleState {
  return {
    seed: 1, turn: 1, phase: 'player_action',
    player: { id: 'player', nameKey: 'player', hp, maxHp: 60, block: 0, statuses: new Map() },
    enemies: [mkEnemy()], summons: [],
    energy: 3, energyMax: 3, drawPerTurn: 5, handLimit: 10, summonLimit: 3,
    hand: [], drawPile: [], discardPile: [], exhaustPile: [], relics: [],
    cardsPlayedThisTurn: 0, attacksPlayedThisTurn: 0, skillsPlayedThisTurn: 0,
    gainedBlockThisTurn: 0, killsThisCombat: 0, effectDepth: 0, log: [],
    cardsPlayedThisCombat: 0, attacksPlayedThisCombat: 0, skillsPlayedThisCombat: 0,
    relicCounters: new Map(), relicUsedThisTurn: new Set(),
    reviveUsed: false, reviveAllowed: true, pendingPick: null,
    mods: {
      enemy_hp_pct: 100, enemy_damage_pct: 100, elite_hp_pct: 100, boss_hp_pct: 100,
      rest_heal_pct: 100, gold_pct: 100, card_reward_count: 3, potion_drop_pct: 100,
      start_curse: false, start_damage: 0, shop_price_pct: 100, elite_count: 0,
    },
  };
}

function ctxOf(st: BattleState, rng: Rng): EffectContext {
  return { data, state: st, rng, self: st.player, cardTarget: null, source: 'status', tracker: newTracker() };
}

// ─────────────── 魔化：生命低于 50% 时增伤 ───────────────

test('「魔化」在生命低于 50% 时提高造成的伤害', () => {
  const st = mkState(20);          // 20/60 ≈ 33% < 50%
  const enemy = st.enemies[0]!;
  const plain = computeAttackDamage({ data, attacker: st.player, defender: enemy, base: 10 });
  assert.equal(plain, 10, '没有魔化时就是基础伤害');

  addStatus(st.player, 'damage_amp_low_hp', 50);
  const amped = computeAttackDamage({ data, attacker: st.player, defender: enemy, base: 10 });
  assert.equal(amped, 15, '魔化 50 应让 10 点伤害变成 15 点');
});

test('「魔化」在生命高于 50% 时不生效', () => {
  const st = mkState(60);
  addStatus(st.player, 'damage_amp_low_hp', 50);
  assert.equal(
    computeAttackDamage({ data, attacker: st.player, defender: st.enemies[0]!, base: 10 }),
    10,
    '满血时魔化不应有加成',
  );
});

test('「魔化」按层数线性叠加（升级版 75 → +75%）', () => {
  const st = mkState(20);
  addStatus(st.player, 'damage_amp_low_hp', 75);
  assert.equal(
    computeAttackDamage({ data, attacker: st.player, defender: st.enemies[0]!, base: 20 }),
    35,
    '20 × 1.75 = 35',
  );
});

// ─────────────── 不败：生命低于 50% 时受到的伤害减半 ───────────────

test('「不败」在生命低于 50% 时让受到的伤害减半', () => {
  const st = mkState(20);
  const plain = applyDamage(data, st, st.player, 10);
  assert.equal(plain, 10);

  const st2 = mkState(20);
  addStatus(st2.player, 'half_damage_low_hp', 1);
  assert.equal(applyDamage(data, st2, st2.player, 10), 5, '10 点伤害应变成 5 点');
});

test('「不败」在生命高于 50% 时不生效', () => {
  const st = mkState(60);
  addStatus(st.player, 'half_damage_low_hp', 1);
  assert.equal(applyDamage(data, st, st.player, 10), 10, '满血时不败不应减伤');
});

// ─────────────── 血月：回合结束时低血量回血 ───────────────

test('「血月」在回合结束时、生命低于 50% 时回血', () => {
  const st = mkState(20);
  st.player.block = 9999;   // 挡住敌人回合的伤害，单独观察回血
  addStatus(st.player, 'heal_low_hp_turn_end', 5);
  endPlayerTurn(data, st, new Rng(7), newTracker());
  assert.equal(st.player.hp, 25, '20 + 5 点回血 = 25');
});

test('「血月」在生命高于 50% 时不回血', () => {
  const st = mkState(60);
  st.player.block = 9999;
  addStatus(st.player, 'heal_low_hp_turn_end', 5);
  endPlayerTurn(data, st, new Rng(7), newTracker());
  assert.equal(st.player.hp, 60, '满血时不应回血');
});

// ─────────────── 死愿 / 不死身：卡牌来源的复活 ───────────────

test('「死愿」在生命归零时以 50% 生命复活并获得 5 点力量', () => {
  const st = mkState(60);
  st.player.hp = 0;
  addStatus(st.player, 'revive_with_strength', 50);
  const revived = tryRevive(ctxOf(st, new Rng(3)));
  assert.equal(revived, true, '死愿应把玩家救回来');
  assert.equal(st.player.hp, 30, '60 的 50% = 30');
  assert.equal(getStatus(st.player, 'strength'), 5, '死愿额外给 5 点力量');
  assert.equal(st.reviveUsed, true, '复活应被标记为已用');
});

test('「不死身」在生命归零时以 25% 生命复活，但不给力量', () => {
  const st = mkState(60);
  st.player.hp = 0;
  addStatus(st.player, 'revive_once', 25);
  const revived = tryRevive(ctxOf(st, new Rng(3)));
  assert.equal(revived, true);
  assert.equal(st.player.hp, 15, '60 的 25% = 15');
  assert.equal(getStatus(st.player, 'strength'), 0, '不死身不给力量');
});

test('卡牌复活不受「本局已用过遗物复活」限制，但同一场战斗只能用一次', () => {
  const st = mkState(60);
  st.player.hp = 0;
  st.reviveAllowed = false;              // 本局遗物复活已经用掉
  addStatus(st.player, 'revive_once', 25);
  assert.equal(tryRevive(ctxOf(st, new Rng(3))), true, '卡牌复活不应被遗物次数卡住');

  st.player.hp = 0;
  assert.equal(tryRevive(ctxOf(st, new Rng(3))), false, '同一场战斗不能复活第二次');
});

test('没有复活类状态、也没有复活遗物时不会凭空复活', () => {
  const st = mkState(60);
  st.player.hp = 0;
  assert.equal(tryRevive(ctxOf(st, new Rng(3))), false);
  assert.equal(st.player.hp, 0);
});

// ─────────────── 魔障 / 魔道永昌：按牌组诅咒数一次性结算 ───────────────

test('「魔障」按当前战斗中的诅咒数一次性给力量', () => {
  const st = mkState();
  st.energy = 9;   // 魔障 5 费（2026-10-22 按设定重做）
  st.hand = [makeCard('demon_cursepower'), makeCard('curse_obsession'), makeCard('curse_obsession')];
  const r = playCard(data, st, new Rng(5), st.hand[0]!, null, newTracker());
  assert.equal(r.ok, true, `魔障应能打出：${r.error ?? ''}`);
  // 2026-10-22 设定重做后：魔障 = 每有 1 个诅咒获得 1 点力量
  assert.equal(getStatus(st.player, 'strength'), 2, '2 个诅咒 × 每诅咒 1 点力量 = 2');
});

// 2026-10-20：「魔道永昌」从卡牌改成遗物（rare_dark_eternity）——
// 能力牌的效果是战斗内状态，而「获得诅咒」几乎都发生在战斗外，原设计永远触发不了。
// 玩家要求：只加最大生命，不加力量（加力量超模）。
test('「魔道永昌」遗物：每获得一个诅咒，最大生命 +5（不加力量）', () => {
  const run = createRun(data, { classId: 'demon', seed: 1, rng: new Rng(1), ascension: 0 });
  run.relics.push('rare_dark_eternity');
  const hp0 = run.maxHp;
  addCardToRunDeck(data, run, 'curse_obsession');
  assert.equal(run.maxHp, hp0 + 5, '1 个诅咒 = 最大生命 +5');
  assert.equal(run.hp, hp0 + 5, '当前生命同步 +5');
  addCardToRunDeck(data, run, 'curse_obsession');
  assert.equal(run.maxHp, hp0 + 10, '再来一个诅咒再 +5');
  // 非诅咒不触发
  addCardToRunDeck(data, run, 'sword_strike');
  assert.equal(run.maxHp, hp0 + 10, '普通卡不该加最大生命');
  // 没有这件遗物时不触发
  const run2 = createRun(data, { classId: 'demon', seed: 1, rng: new Rng(1), ascension: 0 });
  const hp2 = run2.maxHp;
  addCardToRunDeck(data, run2, 'curse_obsession');
  assert.equal(run2.maxHp, hp2, '没有遗物时获得诅咒不加最大生命');
});

test('没有诅咒时「魔障」不产生任何收益（也不该报错）', () => {
  const st = mkState();
  st.energy = 9;   // 魔障 5 费
  st.hand = [makeCard('demon_cursepower')];
  const r = playCard(data, st, new Rng(5), st.hand[0]!, null, newTracker());
  assert.equal(r.ok, true);
  assert.equal(getStatus(st.player, 'strength'), 0);
});
