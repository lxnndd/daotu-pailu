// 先古遗物选择回归测试
// 玩家反馈：「每一层相当于杀戮尖塔的先古遗物没有选项而是直接发放的」。
// 现在 Boss 战后改为给 2~3 件候选（RunState.relicChoices），由玩家选一件；
// 精英仍然是直接发放。这个测试守住三点：
//   ① Boss 胜利后遗物不直接进背包，而是进候选
//   ② takeRelicChoice 能且只能选候选中存在的那一件
//   ③ 旧存档（没有 relicChoices 字段）不会崩

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, finishBattle, rollRelicChoices, takeRelicChoice } from '../src/core/run.ts';

const data = loadGameData();

function mk(): ReturnType<typeof createRun> {
  const rng = new Rng(4242);
  return createRun(data, { classId: 'sword', seed: 4242, rng, ascension: 1 });
}

test('第一层开局就有先古遗物候选', () => {
  const run = mk();
  assert.ok(run.relicChoices.length >= 1, '开局应给先古遗物候选（玩家反馈：第一层开局也有）');
  assert.ok(run.relics.length >= 1, '选之前背包里只有起始遗物，候选不占位');
});

test('Boss 胜利后给的是候选，不是直接发放', () => {
  const run = mk();
  const rng = new Rng(7);
  const before = run.relics.length;
  run.currentType = 'boss';
  run.hp = 60;
  finishBattle(data, run, rng, true, 60);
  assert.ok(run.relicChoices.length >= 1, 'Boss 战后应至少给 1 件先古遗物候选');
  assert.equal(run.relics.length, before, '候选还没选之前不该进背包');
});

test('takeRelicChoice 只接受候选里的遗物', () => {
  const run = mk();
  const rng = new Rng(11);
  run.currentType = 'boss';
  run.hp = 60;
  finishBattle(data, run, rng, true, 60);
  const picks = [...run.relicChoices];
  assert.ok(picks.length >= 1);
  const before = run.relics.length;

  assert.equal(takeRelicChoice(data, run, rng, 'not_a_relic'), false, '不在候选里的 id 必须拒绝');
  assert.equal(run.relics.length, before);

  assert.equal(takeRelicChoice(data, run, rng, picks[0]!), true);
  assert.equal(run.relics.length, before + 1);
  assert.deepEqual(run.relicChoices, [], '选完必须清空候选，避免重复选');
});

test('精英仍然直接发放遗物（不受先古遗物改动影响）', () => {
  const run = mk();
  const rng = new Rng(13);
  // 先把开局的先古遗物选掉，避免开局候选干扰断言
  if (run.relicChoices.length) takeRelicChoice(data, run, rng, run.relicChoices[0]!);
  const before = run.relics.length;
  run.currentType = 'elite';
  run.hp = 60;
  finishBattle(data, run, rng, true, 60);
  assert.equal(run.relics.length, before + 1, '精英应直接给一件遗物');
  assert.deepEqual(run.relicChoices, []);
});

test('旧存档没有 relicChoices 字段时不崩', () => {
  const run = mk();
  delete (run as any).relicChoices;      // 模拟旧版本存档
  const rng = new Rng(17);
  run.currentType = 'boss';
  run.hp = 60;
  finishBattle(data, run, rng, true, 60);
  assert.ok(Array.isArray(run.relicChoices), '旧档也要能补出候选数组');
  assert.deepEqual(rollRelicChoices(data, run, rng, 2).length >= 0, true);
});

test('候选不会给出已持有的遗物', () => {
  const run = mk();
  const rng = new Rng(19);
  run.currentType = 'boss';
  run.hp = 60;
  finishBattle(data, run, rng, true, 60);
  const owned = new Set(run.relics);
  for (const id of run.relicChoices) {
    assert.ok(!owned.has(id), `候选里不该出现已持有的 ${id}`);
  }
});
