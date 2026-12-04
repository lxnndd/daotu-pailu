// 卡池分派测试：随从牌是「独立的牌库」，且出现概率受 rules.mjs 的 card_pools 控制。
//
// 由来：
//   · 玩家 m05865 要求随从牌绝不能混进职业牌里，两套体系严格分开；
//   · 起初两池 50/50（m06044 的「平分」）；
//   · 玩家实测反馈「随从牌出现概率过高」（m07073），降到 20%。
// 这里守住三件事：两池互不交叉、概率落在配置值附近、配置改了能生效。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createRun, cardPoolOf, rollCardPool } from '../src/core/run.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

function mkRun(classId = 'sword', seed = 11) {
  const rng = new Rng(seed);
  return { rng, run: createRun(data, { classId, seed, rng, ascension: 0 }) };
}

test('两个池子互不交叉：随从池里只有随从牌，职业池里一张随从牌都没有', () => {
  const { run } = mkRun();
  const minions = cardPoolOf(data, run, 'minion');
  const classes = cardPoolOf(data, run, 'class');

  assert.ok(minions.length > 0, '随从池不能是空的');
  assert.ok(minions.every((c) => c.class === 'minion'), '随从池里混进了职业牌');
  assert.ok(classes.every((c) => c.class !== 'minion'), '职业池里混进了随从牌');
  assert.ok(classes.every((c) => c.class === run.classId || c.class === 'neutral'),
    '职业池只应包含本职与中立牌');
});

test('随从牌出现概率 ≈ 配置值（当前 20%）', () => {
  const { rng, run } = mkRun();
  const N = 20000;
  let minion = 0;
  for (let i = 0; i < N; i++) if (rollCardPool(data, run, rng) === 'minion') minion++;
  const pct = (minion / N) * 100;
  assert.ok(pct > 18 && pct < 22, `随从牌实际出现率 ${pct.toFixed(1)}%，应落在 20%±2 内`);
});

test('配置改成 0 或 100 时行为随之改变（数值不是写死在代码里）', () => {
  const { rng, run } = mkRun();
  const cfg = data.balance.card_pools as { minion_percent: number };
  const saved = cfg.minion_percent;
  try {
    cfg.minion_percent = 0;
    for (let i = 0; i < 200; i++) assert.equal(rollCardPool(data, run, rng), 'class');
    cfg.minion_percent = 100;
    for (let i = 0; i < 200; i++) assert.equal(rollCardPool(data, run, rng), 'minion');
  } finally {
    cfg.minion_percent = saved;
  }
});
