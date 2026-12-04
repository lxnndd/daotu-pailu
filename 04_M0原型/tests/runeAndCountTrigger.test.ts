// v188 回归测试：
// 1) 符阵/大衍符阵（summon_random kind:'rune'）不得让同名符同时存在 —— 同名符只叠回合数
// 2) 计数类遗物 count.per==='turn'（锁镰/开信刀/苦无/手里剑）按「单回合内」计数，换回合重新计

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle } from '../src/core/state.ts';
import { runEffects, fireCountTriggers } from '../src/core/effects.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState } from '../src/core/types.ts';

const data = loadGameData();
const mkTracker = () => ({ unimplemented: new Set<string>(), warnings: [] as string[] });

function mkBattle(seed: number, classId = 'talisman'): BattleState {
  return createBattle(data, { classId, enemyIds: ['act1_ooze'], seed, rng: new Rng(seed) });
}

function ctxOf(st: BattleState, seed: number) {
  return {
    data,
    state: st,
    rng: new Rng(seed),
    self: st.player,
    cardTarget: null,
    source: 'card',
    tracker: mkTracker(),
  } as never;
}

test('符阵：同名符不会同时存在两张', () => {
  const st = mkBattle(7);
  const ctx = ctxOf(st, 7);
  // 连放 4 次符阵（每次 6 张），超过符位上限后应只叠已有符的回合数
  for (let i = 0; i < 4; i++) runEffects(ctx, [{ op: 'summon_random', count: 6, kind: 'rune' }], 1);
  const runes = st.summons.filter((s) => s.kind === 'rune').map((s) => s.defId);
  assert.ok(runes.length > 0, '应当至少召出一张符');
  assert.equal(new Set(runes).size, runes.length, `同名符重复：${runes.join(',')}`);
});

test('锁镰：每回合内 3 张攻击触发，换回合重新计数', () => {
  const st = mkBattle(11, 'sword');
  st.relics = ['relic_kusarigama'];
  const ctx = ctxOf(st, 11);
  const totalHp = () => st.enemies.reduce((a, e) => a + e.hp, 0);

  const before = totalHp();
  st.attacksPlayedThisTurn = 3;
  fireCountTriggers(ctx);
  assert.ok(totalHp() < before, '本回合打出 3 张攻击应触发锁镰');

  const after = totalHp();
  st.turn += 1;
  st.attacksPlayedThisTurn = 1; // 新回合只打 1 张攻击，不应沿用上回合的计数
  fireCountTriggers(ctx);
  assert.equal(totalHp(), after, '换回合后计数应重新开始');
});

test('音叉：跨回合累计 10 张技能触发', () => {
  const st = mkBattle(13, 'sword');
  st.relics = ['relic_tuning_fork'];
  const ctx = ctxOf(st, 13);
  st.skillsPlayedThisTurn = 6;
  st.skillsPlayedThisCombat = 6;
  fireCountTriggers(ctx);
  assert.equal(st.player.block, 0, '累计 6 张不该触发');
  st.turn += 1;
  st.skillsPlayedThisTurn = 4;
  st.skillsPlayedThisCombat = 10;
  fireCountTriggers(ctx);
  assert.equal(st.player.block, 7, '累计 10 张技能应获得 7 点格挡');
});
