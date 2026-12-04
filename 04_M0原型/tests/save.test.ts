// 存档续玩回归测试
// 存档只存 RunState + RNG 位置（见 web/template.html 的 saveRun/loadSave），
// 所以这里要守住两件事：
//   ① RunState 必须是纯 JSON 数据 —— 往返一次不能丢任何字段（丢字段 = 读档后进度错乱）
//   ② RNG 的 getState/setState 必须能把随机流恢复到同一位置（否则读档后地图/掉落重抽不一样）

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, enterNode, eventsForAct } from '../src/core/run.ts';
import type { RunState } from '../src/core/run.ts';

const data = loadGameData();

/** 存档的序列化方式与 template.html 完全一致：JSON 字符串往返 */
function saveReload(run: RunState): RunState {
  return JSON.parse(JSON.stringify(run)) as RunState;
}

/** 找一个「当前行含事件节点」的 run（地图是随机的，换种子试） */
function findEventRun(): RunState {
  for (let seed = 1; seed <= 300; seed++) {
    const rng = new Rng(seed * 7919);
    const run = createRun(data, { classId: 'demon', seed, rng, ascension: 0 });
    const map = run.maps[run.act - 1];
    for (let r = 0; r < map.rows.length; r++) {
      const cols = map.rows[r] ?? [];
      const c = cols.findIndex((n: any) => n && n.type === 'event');
      if (c >= 0) {
        run.nodeIndex = r;
        run.nodeCol = c;
        return run;
      }
    }
  }
  throw new Error('300 个种子里都没找到事件节点');
}

test('RunState 经过 JSON 往返后字段不丢、值不变', () => {
  const rng = new Rng(123456);
  const run = createRun(data, { classId: 'sword', seed: 7, rng, ascension: 0 });
  const back = saveReload(run);
  assert.deepEqual(back, run, 'JSON 往返后 RunState 应逐字段相等');
  // 关键字段单独再断言一次：这些错了会直接表现为「读档后进度错乱」
  assert.equal(back.classId, 'sword');
  assert.equal(back.deck.length, run.deck.length);
  assert.equal(back.maps.length, 3);
  assert.equal(back.maps[0].rows.length, run.maps[0].rows.length);
  assert.equal(back.phase, 'map');
  assert.equal(back.eventId, null);
});

test('推进若干节点后往返仍一致（含地图与走过的路径）', () => {
  const rng = new Rng(999);
  const run = createRun(data, { classId: 'body', seed: 11, rng, ascension: 0 });
  // 走三步：每步选一个可达列并进入节点；不管什么节点，都把 phase 复位成 map 模拟「节点已处理完」
  for (let step = 0; step < 3; step++) {
    const map = run.maps[run.act - 1];
    const row = map.rows[run.nodeIndex] ?? [];
    const col = row.findIndex(Boolean);
    assert.ok(col >= 0, '当前行应该有节点');
    run.nodeCol = col;
    const type = enterNode(data, run, rng);
    assert.ok(type, '应能进入节点');
    run.phase = 'map';
    run.nodeIndex++;
    run.nodeCol = -1;
    if (run.nodeIndex >= map.rows.length) break;
  }
  assert.ok(run.path.length >= 1, '应该留下走过的路径');
  const back = saveReload(run);
  assert.deepEqual(back, run);
  assert.equal(back.path.length, run.path.length, '走过的路径不能丢');
});

test('事件节点会记住抽到的事件 id（读档不重抽）', () => {
  const run = findEventRun();
  const rng = new Rng(2026);
  const type = enterNode(data, run, rng);
  assert.equal(type, 'event');
  const pool = eventsForAct(data, run.act);
  assert.ok(pool.length > 0);
  // 模拟 showEvent 的抽取逻辑：抽一次记在 run.eventId 上
  if (!run.eventId) run.eventId = rng.pick(pool).id;
  const id = run.eventId;
  const back = saveReload(run);
  assert.equal(back.eventId, id, '往返后事件 id 必须还在');
  // 读档后用同一个 id 能在池子里找回同一个事件，而不是重抽成别的
  assert.ok(pool.some((e) => e.id === back.eventId), '事件 id 应能在本层事件池中找回');
});

test('Rng.setState 能把随机流恢复到同一位置', () => {
  const a = new Rng(424242);
  for (let i = 0; i < 17; i++) a.next();
  const snap = a.getState();
  const expect = [a.next(), a.next(), a.next()];

  const b = new Rng(1);
  b.setState(snap);
  assert.deepEqual([b.next(), b.next(), b.next()], expect, '恢复后应产生相同的随机序列');

  // 存了状态再恢复 → 整段序列复现（模拟「存档 → 刷新 → 继续」）
  const c = new Rng(424242);
  for (let i = 0; i < 17; i++) c.next();
  const d = new Rng(1);
  d.setState(c.getState());
  assert.equal(d.getState(), c.getState());
});
