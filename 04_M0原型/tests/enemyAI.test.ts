// 敌人 AI 状态机回归测试（STS2 对齐版）：
// 1) weighted 敌人正常按 opener + transitions 切招，不再卡死在第一招
// 2) max_consecutive: 1 防连发（如血祖连续 12 回合不连用同一招）
// 3) max_uses 限制（灵液妖分裂 / 山匪头目呼喝 整场最多触发 1 次）
// 4) opener 只执行一次（铁甲卫沉睡→苏醒后永不重睡；骷髅兵开局咒唱后进入攻击循环）
// 5) reactive 条件反制（上古仙傀半血以下插队释放一次甲虫冲锋）
// 6) conditional 跨血线切换阶段时重置 seqIndex（天道化身跌破 66% 从二阶段第一招开始）

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle } from '../src/core/state.ts';
import { rollNextMove } from '../src/core/enemyAI.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

function rollTurns(enemyId: string, turns: number, seed = 42, hook?: (turn: number, enemy: ReturnType<typeof createBattle>['enemies'][number]) => void) {
  const rng = new Rng(seed);
  const st = createBattle(data, { classId: 'sword', enemyIds: [enemyId], seed, rng, ascension: 0 });
  const enemy = st.enemies[0]!;
  const seq: string[] = [];
  for (let t = 0; t < turns; t++) {
    hook?.(t, enemy);
    const id = rollNextMove(data, st, enemy, rng);
    enemy.nextMoveId = id;
    seq.push(id);
  }
  return seq;
}

test('weighted 敌人按 opener + transitions 正常轮换，不再卡死在第一招', () => {
  const asuraMoves = rollTurns('act2_blood_asura', 10, 101);
  assert.equal(asuraMoves[0], 'bees', '血煞魔君应以群蜂开场');
  assert.ok(new Set(asuraMoves).size >= 2, `血煞魔君应会切招，实际：${asuraMoves.join(',')}`);

  const enforcerMoves = rollTurns('act3_celestial_enforcer', 10, 202);
  assert.equal(enforcerMoves[0], 'ram', '天庭执法者应以冲撞开场');
  assert.ok(new Set(enforcerMoves).size >= 2, `天庭执法者应会切招，实际：${enforcerMoves.join(',')}`);

  const ancestorMoves = rollTurns('act3_blood_ancestor', 10, 303);
  assert.equal(ancestorMoves[0], 'soul_burn', '血祖应以灵魂燃烧开场');
  assert.ok(new Set(ancestorMoves).size >= 2, `血祖应会切招，实际：${ancestorMoves.join(',')}`);
});

test('max_consecutive: 1 保证血祖连续 12 回合不连续两次出同一招', () => {
  const moves = rollTurns('act3_blood_ancestor', 12, 777);
  for (let i = 1; i < moves.length; i++) {
    assert.notEqual(moves[i], moves[i - 1], `第 ${i + 1} 回合与前一回合连发同一招 ${moves[i]}：${moves.join(',')}`);
  }
});

test('max_uses 限制灵液妖分裂与山匪头目呼喝最多各用 1 次', () => {
  const oozeMoves = rollTurns('act1_ooze', 25, 888);
  assert.equal(oozeMoves[0], 'illusion');
  assert.equal(oozeMoves[1], 'swipe');
  const splits = oozeMoves.filter((m) => m === 'split').length;
  assert.ok(splits <= 1, `灵液妖分裂次数应 ≤1，实际 ${splits}`);

  const leaderMoves = rollTurns('act1_bandit_leader', 25, 999);
  assert.equal(leaderMoves[0], 'peck');
  const calls = leaderMoves.filter((m) => m === 'call').length;
  assert.ok(calls <= 1, `山匪头目呼喝次数应 ≤1，实际 ${calls}`);
});

test('opener 仅开场执行一次，之后进入常规循环', () => {
  const guardMoves = rollTurns('act1_iron_guard', 6, 11);
  assert.deepEqual(
    guardMoves,
    ['sleep', 'wake', 'slashes', 'slashes', 'slashes', 'slashes'],
    '铁甲卫应沉睡→苏醒后一直连斩',
  );

  const skeletonMoves = rollTurns('act1_skeleton', 6, 22);
  assert.deepEqual(
    skeletonMoves,
    ['incantation', 'dark_strike', 'blade', 'dark_strike', 'blade', 'dark_strike'],
    '骷髅兵应咒唱一次后进入暗袭↔骨刃循环',
  );
});

test('reactive 条件反制：上古仙傀半血以下插队释放一次甲虫冲锋', () => {
  const moves = rollTurns('act3_ancient_puppet', 6, 33, (t, enemy) => {
    if (t === 3) enemy.hp = Math.floor(enemy.maxHp * 0.4);
  });
  assert.deepEqual(
    moves.slice(0, 3),
    ['tongue_lash', 'strike_down_evil', 'for_the_queen'],
    '满血阶段应按循环走',
  );
  assert.equal(moves[3], 'beetle_charge', '半血以下第 1 次应触发甲虫冲锋');
  assert.equal(
    moves.filter((m) => m === 'beetle_charge').length,
    1,
    '整场战斗甲虫冲锋最多触发 1 次',
  );
});

test('conditional 阶段切换时重置 seqIndex', () => {
  const moves = rollTurns('act3_dao_incarnate', 4, 44, (t, enemy) => {
    // 第 1 回合保持 >66%（走第1阶段第2招），第 2 回合跌破 66% 进入二阶段
    if (t === 2) enemy.hp = Math.floor(enemy.maxHp * 0.6);
  });
  assert.equal(moves[0], 'puppet_strings');
  assert.equal(moves[1], 'you_are_mine');
  assert.equal(moves[2], 'off_with_your_head', '跌破 66% 后应从二阶段第 1 招斩首开始');
  assert.equal(moves[3], 'execution', '二阶段第 2 招应接处刑');
});
