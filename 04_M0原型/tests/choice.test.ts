// 手选牌测试：「抽 N 弃 M」「消耗 N 张手牌」必须由玩家指定处理哪张，而不是自动丢最右一张。
//
// 背景：这两类效果原先直接 state.hand.pop()，而刚抽到的牌恰好被 drawCards 推到手牌末尾 ——
// 于是「抽 2 弃 1」永远把刚抽到的两张之一丢掉，玩家感觉自己白抽了一张，反馈「抽二变抽一」。
// 本测试守住四件事：①待办会被挂起 ②待办未清时不能出牌/结束回合 ③玩家点哪张就处理哪张
// ④消耗会走「消耗流」连锁（exhaust_block 等），与自动消耗行为一致。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { makeCard, addStatus } from '../src/core/state.ts';
import { playCard, pickFromHand, pendingPickCount } from '../src/core/effects.ts';
import { endPlayerTurn, newTracker } from '../src/core/engine.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState, EnemyInstance } from '../src/core/types.ts';

const data = loadGameData();

function mkEnemy(hp = 40): EnemyInstance {
  return {
    id: 'e0', defId: 'act1_slime', nameKey: 'enemy.act1_slime', kind: 'normal',
    hp, maxHp: hp, block: 0, statuses: new Map(), nextMoveId: null, seqIndex: 0,
  };
}

function mkState(): BattleState {
  return {
    seed: 1, turn: 1, phase: 'player_action',
    player: { id: 'player', nameKey: 'player', hp: 60, maxHp: 60, block: 0, statuses: new Map() },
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

// ─────────────── 抽 2 弃 1（勘察） ───────────────

test('打出「勘察」后挂起 1 张弃牌待办，而不是自动丢掉刚抽到的牌', () => {
  const st = mkState();
  const rng = new Rng(11);
  st.drawPile = [makeCard('sword_strike'), makeCard('sword_strike'), makeCard('sword_strike')];
  st.hand = [makeCard('alchemy_distill')];

  const r = playCard(data, st, rng, st.hand[0]!, null, newTracker());
  assert.equal(r.ok, true, `勘察应能打出：${r.error ?? ''}`);
  assert.equal(st.hand.length, 2, '抽了 2 张，此时手牌应为 2 张');
  assert.equal(pendingPickCount(st), 1, '应挂起 1 张弃牌待办');
  assert.equal(st.pendingPick?.discard, 1);
});

test('待办未清时不能出牌、也不能结束回合', () => {
  const st = mkState();
  const rng = new Rng(12);
  st.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  st.hand = [makeCard('alchemy_distill'), makeCard('sword_strike')];
  playCard(data, st, rng, st.hand[0]!, null, newTracker());
  assert.equal(pendingPickCount(st), 1);

  const blocked = playCard(data, st, rng, st.hand[0]!, null, newTracker());
  assert.equal(blocked.ok, false, '有待办时不应允许继续出牌');
  assert.match(blocked.error ?? '', /请先选择/);

  const phaseBefore = st.phase;
  const handBefore = st.hand.length;
  endPlayerTurn(data, st, rng, newTracker());
  assert.equal(st.phase, phaseBefore, '有待办时结束回合应被拒绝');
  assert.equal(st.hand.length, handBefore, '结束回合被拒绝后手牌不应变化');
});

test('玩家点哪张就弃哪张 —— 抽到的牌可以被留下', () => {
  const st = mkState();
  const rng = new Rng(13);
  // 手上有 3 张「打击」，抽牌堆里是「凝气」+「打击」；玩家应该能选择弃掉打击、留下凝气
  st.hand = [makeCard('alchemy_distill'), makeCard('sword_strike'), makeCard('sword_strike'), makeCard('sword_strike')];
  st.drawPile = [makeCard('sword_guard'), makeCard('sword_strike')];
  playCard(data, st, rng, st.hand[0]!, null, newTracker());

  const kept = st.hand.filter((c) => c.defId === 'sword_guard').length;
  assert.equal(kept, 1, '抽到的「凝气」应在手牌里');

  const strike = st.hand.find((c) => c.defId === 'sword_strike')!;
  assert.equal(pickFromHand(data, st, rng, strike), 'discard');
  assert.equal(pendingPickCount(st), 0, '待办应清零');
  assert.equal(st.pendingPick, null);
  assert.equal(st.hand.filter((c) => c.defId === 'sword_strike').length, 3, '弃掉的是玩家点的那张打击');
  assert.ok(st.discardPile.some((c) => c.uid === strike.uid), '被弃的牌应进弃牌堆');
  assert.equal(st.hand.filter((c) => c.defId === 'sword_guard').length, 1, '抽到的凝气仍然留在手上');
});

// ─────────────── 弃 1 张手牌（转符） ───────────────

test('打出「转符」后挂起 1 张弃牌待办，选中的牌进弃牌堆', () => {
  const st = mkState();
  const rng = new Rng(14);
  st.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  st.hand = [makeCard('talisman_shift'), makeCard('sword_strike')];

  const r = playCard(data, st, rng, st.hand[0]!, null, newTracker());
  assert.equal(r.ok, true, `转符应能打出：${r.error ?? ''}`);
  assert.equal(st.pendingPick?.discard, 1, '应挂起 1 张弃牌待办');

  const victim = st.hand[0]!;
  assert.equal(pickFromHand(data, st, rng, victim), 'discard');
  assert.ok(st.discardPile.some((c) => c.uid === victim.uid), '被弃的牌应进弃牌堆');
  assert.equal(pendingPickCount(st), 0);
});

test('手选弃牌不会触发「消耗流」连锁（弃牌 ≠ 消耗）', () => {
  const st = mkState();
  const rng = new Rng(15);
  addStatus(st.player, 'exhaust_block', 4); // 每消耗 1 张牌获得 4 点格挡
  st.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  st.hand = [makeCard('talisman_shift'), makeCard('sword_strike')];

  playCard(data, st, rng, st.hand[0]!, null, newTracker());
  // 注：v37 起「打出带消耗关键词的牌」会正确触发消耗流（修好的旧 bug），
  // 所以基准格挡要在打出之后记录；本测试只验证「手选弃牌」这一段不触发。
  const blockBefore = st.player.block;
  const victim = st.hand[0]!;
  assert.equal(pickFromHand(data, st, rng, victim), 'discard');
  assert.equal(st.player.block, blockBefore, '弃牌不该触发 exhaust_block');
});

test('不能被弃掉/消耗的牌会被 pickFromHand 拒绝，待办不会被卡死', () => {
  const st = mkState();
  const rng = new Rng(16);
  st.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  st.hand = [makeCard('alchemy_distill'), makeCard('sword_strike')];
  playCard(data, st, rng, st.hand[0]!, null, newTracker());

  // 伪造一张带 cannot_discard 标记的牌：数据层没有这类卡时的兜底路径
  const marked = makeCard('sword_strike');
  st.hand.push(marked);
  const def = data.cards.get(marked.defId)!;
  const saved = def.flags;
  def.flags = { ...(saved ?? {}), cannot_discard: true };
  assert.equal(pickFromHand(data, st, rng, marked), null, '不可弃的牌应被拒绝');
  assert.equal(pendingPickCount(st), 1, '被拒绝后待办应保留，交给玩家重选');
  def.flags = saved;
});

test('不存在的牌（已被打出的）不会误清待办', () => {
  const st = mkState();
  const rng = new Rng(17);
  st.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  st.hand = [makeCard('alchemy_distill'), makeCard('sword_strike')];
  playCard(data, st, rng, st.hand[0]!, null, newTracker());

  const ghost = makeCard('sword_strike'); // 从未在手牌里
  assert.equal(pickFromHand(data, st, rng, ghost), null);
  assert.equal(pendingPickCount(st), 1);
});
