// 全卡牌冒烟测试：为每张可打出的卡构造最小战斗场景并打出，断言：
//   ① 不报错  ② 不产生 NaN  ③ 不死循环  ④ 至少产生一个可观测变化  ⑤ 不遗留未实现的原语
// 这是本项目性价比最高的一项测试（见 01_技术架构方案 §5.1）

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, makeCard, stateHash } from '../src/core/state.ts';
import { playCard } from '../src/core/effects.ts';
import { newTracker } from '../src/core/engine.ts';

const data = loadGameData();
const allCards = [...data.cards.values()].filter((c) => !c.unplayable);

function freshState(seed = 12345) {
  const rng = new Rng(seed);
  const state = createBattle(data, {
    classId: 'sword',
    enemyIds: ['act1_ooze'],
    seed,
    rng,
  });
  state.phase = 'player_action';
  state.turn = 1;
  state.energy = 99;
  state.lostHpLastTurn = 5;
  return { state, rng };
}

test(`卡池规模合理（${allCards.length} 张可打出卡）`, () => {
  assert.ok(allCards.length > 200, `可打出卡应超过 200 张，实际 ${allCards.length}`);
});

for (const card of allCards) {
  test(`${card.id} 可安全打出`, () => {
    const { state, rng } = freshState();
    const inst = makeCard(card.id);
    state.hand = [inst];
    const tracker = newTracker();
    const target = state.enemies[0]!;
    const before = stateHash(state);

    const r = playCard(data, state, rng, inst, target, tracker);

    assert.ok(r.ok, `${card.id} 打出失败：${r.error}`);
    assert.equal(tracker.unimplemented.size, 0, `${card.id} 触发了未实现的原语：${[...tracker.unimplemented].join(', ')}`);

    // 无 NaN
    assert.ok(Number.isFinite(state.player.hp), `${card.id} 使玩家生命变成 NaN`);
    assert.ok(Number.isFinite(state.energy), `${card.id} 使能量变成 NaN`);
    for (const e of state.enemies) {
      assert.ok(Number.isFinite(e.hp), `${card.id} 使敌人生命变成 NaN`);
    }

    // 至少有一个可观测变化
    const changed =
      stateHash(state) !== before ||
      state.hand.length !== 1 ||
      state.discardPile.length + state.exhaustPile.length > 0;
    assert.ok(changed, `${card.id} 打出后没有任何变化`);
  });
}

test('升级版同样可安全打出', () => {
  const failures: string[] = [];
  for (const card of allCards) {
    if (!card.upgrade) continue;
    const { state, rng } = freshState();
    const inst = makeCard(card.id, true);
    state.hand = [inst];
    const tracker = newTracker();
    const r = playCard(data, state, rng, inst, state.enemies[0]!, tracker);
    if (!r.ok) failures.push(`${card.id}(升级): ${r.error}`);
    if (tracker.unimplemented.size) failures.push(`${card.id}(升级): 未实现 ${[...tracker.unimplemented].join(',')}`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
