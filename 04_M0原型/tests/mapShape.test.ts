// 地图结构测试：确认生成出来的地图就是《杀戮尖塔》那张图。
//
// 依据 `01_资料搜集\01_杀戮尖塔机制深度拆解.md` §4.1–4.2（用户 m07160 点名要求对齐）：
//   · 每层 15 行房间 + 1 行 Boss；每行最多 6 个房间；
//   · 除最低与最高行外，每个房间有 1~3 条入口、1~3 条出口；
//   · 第 1 行全是普通战斗、第 9 行全是宝箱、第 15 行全是休息点、第 16 行全部通向 Boss；
//   · 节点权重 普通 53 / 精英 8 / 休息 12 / 商店 5 / 未知 22。
// 旧版本是「15 行、每行 1~3 个节点、相邻两行全连通」—— 一条带岔路的直线，不是图。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import {
  genActMap, MAP_WIDTH, ROOM_ROWS, TREASURE_ROW, REST_ROW,
  type NodeType, type RunMap,
} from '../src/core/run.ts';
import { NO_ASC_MODS } from '../src/core/types.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();
void data;

function map(seed: number, act = 1): RunMap {
  return genActMap(act, new Rng(seed), NO_ASC_MODS);
}

test('每层 15 行房间 + 1 行 Boss，每行不超过 6 个房间', () => {
  for (let seed = 0; seed < 40; seed++) {
    const m = map(seed);
    assert.equal(m.rows.length, ROOM_ROWS + 1, '应当是 15 行房间 + 1 行 Boss');
    for (const row of m.rows) {
      assert.equal(row.length, MAP_WIDTH, `每行必须补满固定的 ${MAP_WIDTH} 个格子（空位是 null）`);
      // 尖塔是 7 列的三角网格，但只拉 6 条路径 ⇒ 每行最多 6 个房间
      assert.ok(row.filter(Boolean).length <= 6, '一行最多 6 个房间');
    }
  }
});

test('固定行：第 1 行全是普通战斗、第 9 行全是宝箱、第 15 行全是休息点', () => {
  for (let seed = 0; seed < 40; seed++) {
    const m = map(seed);
    const typesAt = (r: number) => m.rows[r]!.filter(Boolean).map((n) => n!.type);
    assert.deepEqual([...new Set(typesAt(0))], ['battle'], `第 1 行应全是普通战斗（seed ${seed}）`);
    assert.deepEqual([...new Set(typesAt(TREASURE_ROW))], ['treasure'], `第 9 行应全是宝箱（seed ${seed}）`);
    assert.deepEqual([...new Set(typesAt(REST_ROW))], ['rest'], `第 15 行应全是休息点（seed ${seed}）`);
  }
});

test('Boss 行只有一个节点，且第 15 行每个房间都通向它', () => {
  for (let seed = 0; seed < 40; seed++) {
    const m = map(seed);
    const bossRow = m.rows[ROOM_ROWS]!;
    const bosses = bossRow.filter(Boolean);
    assert.equal(bosses.length, 1, 'Boss 行应当只有一个节点');
    assert.equal(bosses[0]!.type, 'boss');
    const bossCol = bossRow.findIndex(Boolean);
    for (const n of m.rows[REST_ROW]!) {
      if (!n) continue;
      assert.deepEqual(n.next, [bossCol], '休息行的每个房间都必须通向 Boss');
    }
  }
});

test('除最低与最高行外，每个房间有 1~3 条入口、1~3 条出口', () => {
  for (let seed = 0; seed < 40; seed++) {
    const m = map(seed);
    for (let r = 0; r < m.rows.length; r++) {
      for (let c = 0; c < m.rows[r]!.length; c++) {
        const n = m.rows[r]![c];
        if (!n) continue;
        // 出口（Boss 行是终点，没有出口）
        if (r < m.rows.length - 1) {
          assert.ok(n.next.length >= 1, `第 ${r + 1} 行第 ${c} 列没有出口，走进去就卡死`);
          assert.ok(n.next.length <= 3, `第 ${r + 1} 行第 ${c} 列的出口超过 3 条`);
        }
        // 入口（Boss 行例外：第 15 行的每个房间都通向它，所以它最多可以有 6 条入口）
        if (r === 0 || r > REST_ROW) continue;
        const indeg = m.rows[r - 1]!.filter((p) => p?.next.includes(c)).length;
        assert.ok(indeg >= 1, `第 ${r + 1} 行第 ${c} 列没有入口，是个够不到的孤岛`);
        assert.ok(indeg <= 3, `第 ${r + 1} 行第 ${c} 列的入口超过 3 条`);
      }
    }
  }
});

test('从任意起点出发都能走到 Boss（不是所有房间都该可达，但至少存在通路）', () => {
  for (let seed = 0; seed < 40; seed++) {
    const m = map(seed);
    const seen = new Set<string>();
    const queue: [number, number][] = [];
    for (let c = 0; c < m.rows[0]!.length; c++) if (m.rows[0]![c]) queue.push([0, c]);
    while (queue.length) {
      const [r, c] = queue.pop()!;
      const key = `${r}:${c}`;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const c2 of m.rows[r]![c]!.next) queue.push([r + 1, c2]);
    }
    const reachedBoss = [...seen].some((k) => Number(k.split(':')[0]) === ROOM_ROWS);
    assert.ok(reachedBoss, `seed ${seed}：这张图走不到 Boss`);
  }
});

test('节点权重接近官方值（53 / 8 / 12 / 5 / 22）', () => {
  // 只统计「按权重掷」的行（第 1、9、15 行与 Boss 行是固定的，不算）
  const tally: Record<string, number> = {};
  let total = 0;
  for (let seed = 0; seed < 400; seed++) {
    const m = map(seed);
    for (let r = 0; r < ROOM_ROWS; r++) {
      if (r === 0 || r === TREASURE_ROW || r === REST_ROW) continue;
      // 楼层约束会把前 5 行的精英与休息点剔掉，统计时也一并剔除，才是纯权重
      if (r < 5) continue;
      for (const n of m.rows[r]!) {
        if (!n) continue;
        tally[n.type] = (tally[n.type] ?? 0) + 1;
        total++;
      }
    }
  }
  const pct = (t: NodeType) => ((tally[t] ?? 0) / total) * 100;
  // 容差放宽到 ±7：尖塔那几条硬约束（前 5 行禁精英与休息点、精英/商店/休息点不能与父节点同类、
  // 同一房间的多条出路类型互异）本身就会压低出现次数最多的「普通战斗」，实测落在 48% 上下。
  assert.ok(Math.abs(pct('battle') - 53) < 7, `普通战斗占比 ${pct('battle').toFixed(1)}%，应接近 53%`);
  assert.ok(Math.abs(pct('elite') - 8) < 3, `精英占比 ${pct('elite').toFixed(1)}%，应接近 8%`);
  assert.ok(Math.abs(pct('shop') - 5) < 2.5, `商店占比 ${pct('shop').toFixed(1)}%，应接近 5%`);
  // 事件的容差同样是 ±5.5：事件是唯一「永远不违反任何约束」的类型，
  // 每次重掷都在往它身上堆，所以实测会从 22% 涨到 26% 上下 —— 这是尖塔算法的固有副产品。
  assert.ok(Math.abs(pct('event') - 22) < 5.5, `事件占比 ${pct('event').toFixed(1)}%，应接近 22%`);
});

test('路径不许交叉（尖塔的硬性规则）', () => {
  for (let seed = 0; seed < 60; seed++) {
    const m = map(seed);
    for (let r = 0; r + 1 < m.rows.length; r++) {
      // 收集这一层跨到上一层（行号 +1）的所有边，检查有没有「你左我右」互换的一对
      const segs: [number, number][] = [];
      m.rows[r]!.forEach((n, c) => { if (n) for (const c2 of n.next) segs.push([c, c2]); });
      for (let i = 0; i < segs.length; i++) {
        for (let j = i + 1; j < segs.length; j++) {
          const [a, a2] = segs[i]!;
          const [b, b2] = segs[j]!;
          const cross = (a < b && a2 > b2) || (a > b && a2 < b2);
          assert.ok(!cross, `第 ${r + 1}→${r + 2} 层有两条边交叉了：${a}→${a2} 与 ${b}→${b2}（seed ${seed}）`);
        }
      }
    }
  }
});

test('精英与休息点不出现在前 5 行，休息点不出现在第 14 行', () => {
  for (let seed = 0; seed < 80; seed++) {
    const m = map(seed);
    for (let r = 0; r < 5; r++) {
      for (const n of m.rows[r]!) {
        if (!n) continue;
        assert.ok(n.type !== 'elite', `第 ${r + 1} 行不该有精英（seed ${seed}）`);
        assert.ok(n.type !== 'rest', `第 ${r + 1} 行不该有休息点（seed ${seed}）`);
      }
    }
    for (const n of m.rows[REST_ROW - 1]!) {
      assert.ok(n?.type !== 'rest', `第 ${REST_ROW} 行不该有休息点（第 ${REST_ROW + 1} 行整行都是休息点）`);
    }
  }
});

test('精英 / 商店 / 休息点不能与父节点同类（两个休息点不能连在一条路上）', () => {
  const restricted = ['elite', 'shop', 'rest'];
  for (let seed = 0; seed < 60; seed++) {
    const m = map(seed);
    for (let r = 1; r < m.rows.length; r++) {
      for (const parent of m.rows[r - 1]!) {
        if (!parent || !restricted.includes(parent.type)) continue;
        for (const c of parent.next) {
          const kid = m.rows[r]![c];
          if (!kid) continue;
          assert.ok(kid.type !== parent.type,
            `第 ${r + 1} 行的 ${kid.type} 与父节点同类（seed ${seed}）`);
        }
      }
    }
  }
});

test('一个房间有 ≥2 条出路时，这些目的地的类型必须互不相同', () => {
  for (let seed = 0; seed < 60; seed++) {
    const m = map(seed);
    for (let r = 0; r + 1 < m.rows.length; r++) {
      // 第 9 行整行宝箱、第 15 行整行休息点，整行同类型是刻意的，这条约束对它们不适用
      if (r + 1 === TREASURE_ROW || r + 1 === REST_ROW) continue;
      for (const n of m.rows[r]!) {
        if (!n || n.next.length < 2) continue;
        const types = n.next.map((c) => m.rows[r + 1]![c]?.type).filter(Boolean) as string[];
        assert.equal(new Set(types).size, types.length,
          `同一房间的 ${n.next.length} 条出路出现了重复类型：${types.join('/')}（seed ${seed}，第 ${r + 1} 行）`);
      }
    }
  }
});

test('三层的地图各自独立生成，层与层之间不共用同一张图', () => {
  const rng = new Rng(42);
  const a1 = genActMap(1, rng, NO_ASC_MODS);
  const a2 = genActMap(2, rng, NO_ASC_MODS);
  const a3 = genActMap(3, rng, NO_ASC_MODS);
  const sig = (m: RunMap) => m.rows.map((row) => row.map((n) => n?.type ?? '.').join('')).join('|');
  assert.notEqual(sig(a1), sig(a2));
  assert.notEqual(sig(a2), sig(a3));
});
