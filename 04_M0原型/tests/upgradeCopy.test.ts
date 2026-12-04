// 「升级只升一张，不再连坐同名副本」的回归测试。
//
// 起因：玩家反馈「升级一张牌，但是把所有同名的牌都升级了」。
// 根因：`RunState.upgraded` 原来是「已升级卡 id 的集合」，所有读取处都写
//   `run.upgraded.includes(id)` / `!run.upgraded.includes(id)`，
//   于是起始卡组里 5 张「剑击」升 1 张 = 5 张全变「剑击+」。
// 现在 `upgraded` 是**多重集**：升级几张同名副本就有几个条目，
// 配合 `upgradedCount` / `canUpgradeCard` / `deckEntries` 三个助手使用。
//
// 教训：卡组是「多张同名牌」的容器，任何"这个 id 怎么样了"的判断都要问"几张"。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import {
  createRun, restUpgrade, resolveUpgrade, resolveRemove, deckCount, upgradedCount, canUpgradeCard, deckEntries,
} from '../src/core/run.ts';
import { runBattle, expandDeck } from '../src/sim/bot.ts';

const data = await loadGameData();
const makeRun = (seed = 12345) => createRun(data, { classId: 'sword', seed, rng: new Rng(seed), ascension: 0 });

/** 起始卡组里张数最多的那张牌（剑修是「剑击」×5） */
function mostCommon(run: any): string {
  const m = new Map<string, number>();
  for (const id of run.deck) m.set(id, (m.get(id) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]![0];
}

test('升级一张牌只升一张副本，同名的其余副本保持原版', () => {
  const run = makeRun();
  const id = mostCommon(run);
  const total = deckCount(run, id);
  assert.ok(total >= 2, `起始卡组里 ${id} 应当有多张（实际 ${total}）`);

  // 2026-10-22：休息点升级改成「玩家自选」—— restUpgrade 只负责挂起待办，
  // 真正升级走 resolveUpgrade(选中的卡)。
  assert.equal(restUpgrade(data, run), true, '卡组里应当有可升级的牌');
  const picked = [...new Set(run.deck)].find((cid) => canUpgradeCard(data, run, cid))!;
  assert.ok(picked, '应当至少有一张可升级的牌');
  assert.equal(resolveUpgrade(data, run, picked), true, 'resolveUpgrade 应能升级选中的牌');
  const total2 = deckCount(run, picked);
  assert.equal(upgradedCount(run, picked), 1,
    `${picked} 应当只升级 1 张副本，而不是全部 ${total2} 张`);
  assert.equal(deckCount(run, picked), total2, '升级不该改变卡组张数');

  // 全卡组范围的不变量：任何一张牌的升级数都不超过它的副本数
  for (const cid of new Set(run.deck)) {
    assert.ok(upgradedCount(run, cid) <= deckCount(run, cid), `${cid} 升级数超过副本数`);
  }
});

test('deckEntries 展开后「+」的张数与升级计数一致', () => {
  const run = makeRun();
  const id = mostCommon(run);
  const total = deckCount(run, id);
  const want = Math.min(3, total);          // 只升副本数以内的几张
  assert.ok(want >= 2, `起始卡组里 ${id} 应当有多张（实际 ${total}）`);
  for (let i = 0; i < want; i++) run.upgraded.push(id);

  const entries = deckEntries(run);
  assert.equal(entries.length, run.deck.length, '展开后的张数必须等于卡组张数');
  assert.equal(entries.filter((e) => e.id === id && e.upgraded).length, want,
    `展开后 ${id}+ 的张数应当等于升级次数 ${want}`);
  assert.equal(entries.filter((e) => e.id === id && !e.upgraded).length, total - want,
    '其余同名副本必须还是原版');
});

test('同一张牌升满副本数后就不再可升级，restUpgrade 也不该再挑它', () => {
  const run = makeRun();
  const id = mostCommon(run);
  const total = deckCount(run, id);

  for (let i = 0; i < total; i++) run.upgraded.push(id);

  assert.equal(upgradedCount(run, id), total, `${id} 应当被升满 ${total} 张`);
  assert.equal(canUpgradeCard(data, run, id), false, '升满后不该还能升级');
});

test('反复升级永远不会让某张牌的升级数超过它的副本数', () => {
  const run = makeRun();
  // restUpgrade 现在只挂起选择，真正升级要玩家（这里用机器人逻辑）选一张未升满的
  for (let i = 0; i < 80; i++) {
    if (!restUpgrade(data, run)) break;
    const cand = [...new Set(run.deck)].filter((id) => canUpgradeCard(data, run, id));
    if (!cand.length) { run.pendingChoice = null; break; }
    resolveUpgrade(data, run, cand[0]!);
  }
  for (const id of new Set(run.deck)) {
    assert.ok(upgradedCount(run, id) <= deckCount(run, id),
      `${id}：升级 ${upgradedCount(run, id)} 张 > 副本 ${deckCount(run, id)} 张`);
  }
});

test('删掉「+」那一张只减一份升级计数，删原版不动升级计数', () => {
  const run = makeRun();
  const id = mostCommon(run);
  const total = deckCount(run, id);
  run.upgraded.push(id);
  run.upgraded.push(id);          // 2 张升级副本
  assert.equal(upgradedCount(run, id), 2);

  // ① 删一张原版
  run.pendingChoice = { kind: 'remove', count: 1 };
  assert.ok(resolveRemove(data, run, id, false));
  assert.equal(deckCount(run, id), total - 1);
  assert.equal(upgradedCount(run, id), 2, '删原版副本不该动升级计数');

  // ② 删一张「+」
  run.pendingChoice = { kind: 'remove', count: 1 };
  assert.ok(resolveRemove(data, run, id, true));
  assert.equal(deckCount(run, id), total - 2);
  assert.equal(upgradedCount(run, id), 1, '删「+」副本应当减一份升级计数');

  // ③ 兜底：请求删「+」但已经没有升级副本时，退化成删原版而不是报错
  run.pendingChoice = { kind: 'remove', count: 1 };
  const before = deckCount(run, id);
  assert.ok(resolveRemove(data, run, id, true));
  assert.equal(deckCount(run, id), before - 1, '没有升级副本时也应当能删掉一张');
  assert.equal(upgradedCount(run, id), 0, '不该出现负的升级计数');
});

test('进战斗时展开成卡实例：只有对应数量的副本带 +', () => {
  const run = makeRun(777);
  const id = mostCommon(run);
  run.upgraded.push(id);          // 只升 1 张
  const total = deckCount(run, id);

  const inst = expandDeck([...run.deck], [...run.upgraded]);
  assert.equal(inst.length, run.deck.length);
  assert.equal(inst.filter((c) => c.defId === id && c.upgraded).length, 1,
    `${id} 应当只有 1 张带 +（卡组里共 ${total} 张）`);
  assert.equal(inst.filter((c) => c.defId === id && !c.upgraded).length, total - 1);

  // 与 run.ts 的 deckEntries 必须给出同一套「哪几张是 +」
  const a = inst.map((c) => c.defId + (c.upgraded ? '+' : '')).sort();
  const b = deckEntries(run).map((e) => e.id + (e.upgraded ? '+' : '')).sort();
  assert.deepEqual(a, b, '模拟器的 expandDeck 与 run.ts 的 deckEntries 必须一致');
});

test('升满全部副本后，战斗里每一张都带 +', () => {
  const run = makeRun(888);
  const id = mostCommon(run);
  const total = deckCount(run, id);
  for (let i = 0; i < total; i++) run.upgraded.push(id);

  const inst = expandDeck([...run.deck], [...run.upgraded]);
  assert.equal(inst.filter((c) => c.defId === id && c.upgraded).length, total);
  assert.equal(inst.filter((c) => c.defId === id && !c.upgraded).length, 0);
});

test('战斗真的能跑完（升级多重集不会让 runBattle 崩）', () => {
  const run = makeRun(999);
  run.upgraded.push(mostCommon(run));
  const r = runBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 999, rng: new Rng(999),
    deckCardIds: [...run.deck], upgradedIds: [...run.upgraded], startHp: 90,
  });
  assert.ok(r.turns >= 1, '战斗应当至少打过一个回合');
});
