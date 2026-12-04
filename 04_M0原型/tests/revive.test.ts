// 复活类效果：死愿（卡牌自伤致死）/ 不死身 必须能在出牌后救回
// 玩家反馈（v132）：「死愿在局内烧血不会复活」——此前只有敌人攻击、DoT、手牌诅咒自伤调用 tryRevive

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, makeCard, addStatus, getStatus } from '../src/core/state.ts';
import { startBattle } from '../src/core/engine.ts';
import { playCard } from '../src/core/effects.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

function makeBattle() {
  const rng = new Rng(7);
  const state = createBattle(data, {
    classId: 'demon',
    enemyIds: ['act1_ooze_small'],
    seed: 7,
    rng,
    reviveAllowed: true,
  });
  const tracker = { unimplemented: new Set<string>(), warnings: [] as string[] };
  startBattle(data, state, rng, tracker);
  return { state, rng, tracker };
}

test('死愿：打出烧血牌把自己烧到 0 时以 5% 生命复活并 +5 力量', () => {
  const { state, rng, tracker } = makeBattle();
  addStatus(state.player, 'revive_with_strength', 5);
  state.player.hp = 1;
  state.player.block = 0;
  state.energy = 3;
  const card = makeCard('demon_bloodprice'); // 血价：失去 3 点生命，获得 2 点能量
  state.hand = [card];

  const r = playCard(data, state, rng, card, null, tracker);

  assert.equal(r.ok, true);
  assert.ok(state.player.hp > 0, '应被死愿救回，不能直接判负');
  assert.equal(state.player.hp, Math.max(1, Math.floor((state.player.maxHp * 5) / 100)));
  assert.equal(getStatus(state.player, 'strength'), 5);
  assert.equal(state.reviveUsed, true);
  assert.notEqual(state.phase, 'defeat');
});

test('没有死愿/复活遗物时，烧血到 0 仍然判负', () => {
  const { state, rng, tracker } = makeBattle();
  state.player.hp = 1;
  state.player.block = 0;
  state.energy = 3;
  const card = makeCard('demon_bloodprice');
  state.hand = [card];

  playCard(data, state, rng, card, null, tracker);

  assert.equal(state.player.hp, 0);
  assert.equal(state.phase, 'defeat');
});
