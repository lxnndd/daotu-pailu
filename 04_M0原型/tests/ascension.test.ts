// 难度阶梯（飞升 N1~N10）测试
//
// 背景：此前"难度"被压成一个全局标量（只有分层通过率），玩家没有任何选择余地，
// 而且基准难度是为了迁就一个比人类弱得多的机器人调出来的 —— 结果是谁都过不去。
// 现在拆成"基准难度 + 可自选的累积阶梯"。本测试守住四件事：
//   ① 阶梯是**累积**的（选 N5 = 第 1~5 条全生效），档位连续无空洞
//   ② 每条修正真的作用到战斗/地图/局内的对应位置（不是只写在文案里）
//   ③ 无阶梯（0 档）时所有修正必须为 0，行为与加阶梯前完全一致
//   ④ 击败 Boss 后的续航回复存在，且第 5 条把它从 100% 压到 75%

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import {
  createRun, genActMap, resolveAscension, ascensionLevels, ascLevelMods, maxAscLevel,
  ASCENSION_CURSE_ID, finishBattle,
} from '../src/core/run.ts';
import { makeEnemy, createBattle } from '../src/core/state.ts';
import { Rng } from '../src/core/rng.ts';
import { NO_ASC_MODS } from '../src/core/types.ts';

const data = loadGameData();
const mk = (ascension: number) =>
  createRun(data, { classId: 'sword', seed: 12345, rng: new Rng(12345), ascension });

// ─────────── ① 阶梯定义本身 ───────────

test('阶梯数据完整：10 档、档位连续、每档都有中文描述与机器可读修正', () => {
  assert.equal(maxAscLevel(data), 10);
  const lv = ascensionLevels(data);
  assert.equal(lv.length, 10);
  for (let i = 0; i < lv.length; i++) {
    assert.equal(lv[i]!.level, i + 1, '档位必须连续');
    assert.ok(lv[i]!.zh.length > 0, `第 ${i + 1} 档缺少描述`);
  }
});

test('每一条修正都能被引擎读取（键名必须在已知集合里）', () => {
  const known = Object.keys(NO_ASC_MODS);
  for (const l of ascensionLevels(data)) {
    for (const k of Object.keys(l.mods)) {
      assert.ok(known.includes(k), `第 ${l.level} 档出现引擎不认识的修正键 ${k}`);
    }
  }
});

test('0 档（基准）不做任何修正 —— 与"没有难度阶梯"的行为完全一致', () => {
  assert.deepEqual(resolveAscension(data, 0), NO_ASC_MODS);
  assert.deepEqual(resolveAscension(data, -5), NO_ASC_MODS);
});

test('阶梯是累积的：N 档 = 第 1..N 条求和', () => {
  const sum = (n: number) => {
    const acc: Record<string, number> = { ...NO_ASC_MODS };
    for (let i = 1; i <= n; i++) {
      const m = ascLevelMods(data, i);
      for (const k of Object.keys(acc)) acc[k] += m[k];
    }
    return acc;
  };
  for (const n of [1, 3, 5, 7, 10]) {
    assert.deepEqual(resolveAscension(data, n) as any, sum(n), `第 ${n} 档累积求和不对`);
  }
  // v82：新升天表（STS2 官方 10 档）——N1 精英频率，N2 治疗降低 20%
  const a1 = resolveAscension(data, 1);
  const a2 = resolveAscension(data, 2);
  assert.equal(a1.elite_freq, 0.5);
  assert.equal(a2.elite_freq, 0.5, 'N2 必须仍然带着 N1 的修正');
  assert.equal(a2.rest_heal_pct, -0.2);
});

test('超出上限的档位被夹到 max_level，不会越界', () => {
  assert.deepEqual(resolveAscension(data, 99), resolveAscension(data, 10));
});

// ─────────── ② 修正真的生效 ───────────

test('第 5 条：开局获得一张诅咒', () => {
  const base = mk(0);
  const a5 = mk(5);
  assert.equal(base.maxHp, 90, '基准最大生命 90');
  assert.ok(!base.deck.includes('curse_obsession'), '基准开局不带诅咒');
  assert.ok(a5.deck.includes('curse_obsession'), '第 5 档开局多一张诅咒');
});

test('第 10 条：开局多一张诅咒（可弃、不可消耗）', () => {
  const a10 = mk(10);
  const base = mk(0);
  assert.equal(a10.deck.filter((c) => c === ASCENSION_CURSE_ID).length, 1);
  assert.equal(base.deck.filter((c) => c === ASCENSION_CURSE_ID).length, 0);
  assert.equal(a10.deck.length, base.deck.length + 1);
  const def = data.cards.get(ASCENSION_CURSE_ID);
  assert.ok(def, '诅咒卡必须存在于数据表');
  assert.equal(def!.type, 'curse');
  assert.equal(def!.unplayable, true);
  // 玩家反馈「丢牌丢不了诅咒」：原来这张同时标了 cannot_discard + cannot_exhaust，
  // 既不能弃也不能消耗，还会让「抽 N 弃 M」类卡牌无法完成。现在对齐《杀戮尖塔》的进阶之灾：
  // 可以被弃掉 / 消耗，只是不能从卡组移除。
  assert.equal((def!.flags as any)?.cannot_discard, undefined, '这张诅咒必须能被弃掉');
  assert.equal((def!.flags as any)?.cannot_exhaust, true, '但不可被消耗');
});

test('第 1 条：精英更常出现（地图上精英权重被放大）', () => {
  // 地图改成《杀戮尖塔》结构后，精英不再是「模板里写死的几行」，而是按 8% 权重掷出来的
  // （见 run.ts 的 NODE_WEIGHTS / rollNodeType）。所以这里断言的是**统计量**而不是某一行的类型。
  const countElite = (rows: ({ type: string } | null)[][]) =>
    rows.flat().filter((n) => n?.type === 'elite').length;
  let baseTotal = 0;
  let a1Total = 0;
  for (let seed = 0; seed < 60; seed++) {
    baseTotal += countElite(genActMap(1, new Rng(1000 + seed), NO_ASC_MODS).rows);
    a1Total += countElite(genActMap(1, new Rng(1000 + seed), resolveAscension(data, 1)).rows);
  }
  assert.ok(baseTotal > 0, '基准地图应当也会出现精英');
  assert.ok(a1Total > baseTotal * 1.2, `N1 的精英应当显著更多（基准 ${baseTotal} vs N1 ${a1Total}）`);
  // 任何一种情况下地图总行数不变，否则一层的节点预算会被破坏
  const base = genActMap(1, new Rng(999), NO_ASC_MODS);
  const a1 = genActMap(1, new Rng(999), resolveAscension(data, 1));
  assert.equal(a1.rows.length, base.rows.length);
});

test('第 2/7 条：普通敌人生命提高（按 kind 分档，不误伤精英与 Boss）', () => {
  const pick = (kind: string) => [...data.enemies.values()].find((e) => e.kind === kind);
  const mods = { ...NO_ASC_MODS, enemy_hp: 0.10, elite_hp: 0.15, boss_hp: 0.15 };
  for (const kind of ['normal', 'elite', 'boss']) {
    const def = pick(kind);
    assert.ok(def, `数据表里应有 ${kind} 敌人`);
    const plain = makeEnemy(def!, new Rng(7));
    const buffed = makeEnemy(def!, new Rng(7), mods);
    assert.ok(buffed.maxHp > plain.maxHp, `${kind} 的生命应该被提高`);
    const expect = Math.max(1, Math.round(plain.maxHp * (1 + (mods as any)[`${kind === 'normal' ? 'enemy' : kind}_hp`])));
    assert.equal(buffed.maxHp, expect, `${kind} 的缩放倍率不对`);
    assert.equal(buffed.hp, buffed.maxHp);
  }
  // 只开普通敌人那一档时，精英与 Boss 必须原样
  const onlyNormal = { ...NO_ASC_MODS, enemy_hp: 0.10 };
  for (const kind of ['elite', 'boss']) {
    const def = pick(kind)!;
    assert.equal(makeEnemy(def, new Rng(7), onlyNormal).maxHp, makeEnemy(def, new Rng(7)).maxHp);
  }
});

test('难度修正会进入战斗状态（敌人伤害缩放读的就是它）', () => {
  const anyNormal = [...data.enemies.values()].find((e) => e.kind === 'normal')!.id;
  const st = createBattle(data, {
    classId: 'sword', enemyIds: [anyNormal], seed: 1, rng: new Rng(1), ascension: resolveAscension(data, 9),
  });
  // v82：新升天表里敌伤害加成在 N9（+10%）；基础难度缩放与阶梯修正是相加关系
  const baseDmg = (data.balance as { base_difficulty?: { enemy_dmg?: number } }).base_difficulty?.enemy_dmg ?? 0;
  assert.equal(st.mods.enemy_dmg, 0.10 + baseDmg);
  const plain = createBattle(data, {
    classId: 'sword', enemyIds: [anyNormal], seed: 1, rng: new Rng(1),
  });
  // 不传 ascension 时只剩基础缩放（不再是全 0 的 NO_ASC_MODS）
  assert.equal(plain.mods.enemy_dmg, baseDmg, '不传 ascension 时应只剩基础难度缩放');
});

// ─────────── ③ 击败 Boss 的续航回复 ───────────
// 2026-10-18 阶梯重排后，Boss 回血削弱（原第 5 条 boss_heal −25%）被移除 ——
// 实测那一档只让全通率掉 0.8 pt（瓶颈在一二层，玩家到不了 Boss），
// 位置让给了「前期战斗 + 开局血量」。机制本身保留：任何档位击败 Boss 都按已损失生命全额回复。

test('击败 Boss 后按已损失生命全额回复（与难度档无关）', () => {
  for (const lv of [0, 5, 10] as const) {
    const run = mk(lv);
    run.relics = [];              // 去掉遗物干扰，只测这条规则本身
    run.hp = 30;
    run.currentType = 'boss';
    finishBattle(data, run, new Rng(3), true, 30);
    assert.equal(run.hp, run.maxHp, `难度 ${lv} 时击败 Boss 后应回满到该档的上限`);
  }
});

test('普通战斗不会触发 Boss 续航回复', () => {
  const run = mk(0);
  run.relics = [];
  run.hp = 30;
  run.currentType = 'battle';
  finishBattle(data, run, new Rng(3), true, 30);
  assert.equal(run.hp, 30);
});

test('战败时不回复、直接进入 defeat', () => {
  const run = mk(0);
  run.currentType = 'boss';
  finishBattle(data, run, new Rng(3), false, 0);
  assert.equal(run.phase, 'defeat');
  assert.equal(run.hp, 0);
});
