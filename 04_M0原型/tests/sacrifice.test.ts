// 符修「献祭」不能牺牲符
// 玩家反馈：「符是没有血量的，但是打出了伤害，怀疑是之前符和召唤物的代码重复了」。
// 根因：sacrifice_summon 只按 hp > 0 过滤，而符（rune）数据里 hp 是 99 占位、untargetable，
// 于是献祭会把符当成随从杀掉、并用 99 点「血量」造成 AOE 伤害。
// 本测试守住：献祭只牺牲真正的随从（minion），符原样保留。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, makeCard, makeSummon } from '../src/core/state.ts';
import { startBattle, newTracker } from '../src/core/engine.ts';
import { playCard } from '../src/core/effects.ts';

const data = loadGameData();

function mkBattle() {
  const rng = new Rng(77);
  const st = createBattle(data, { classId: 'talisman', enemyIds: ['act1_ooze'], seed: 77, rng });
  startBattle(data, st, rng, newTracker());
  return { st, rng };
}

test('献祭只牺牲随从，不会拿符去填伤害', () => {
  const { st, rng } = mkBattle();
  st.summons.push(makeSummon(data, 'summon_frost_rune'));   // 符：hp 99 占位
  st.summons.push(makeSummon(data, 'summon_fen_creeper')); // 随从：hp 6
  st.hand = [makeCard('talisman_sacrifice')];
  st.energy = 9;
  const enemy = st.enemies[0]!;
  const hpBefore = enemy.hp;

  const r = playCard(data, st, rng, st.hand[0]!, null, newTracker());
  assert.equal(r.ok, true, `献祭应能打出：${r.error ?? ''}`);

  const rune = st.summons.find((s) => s.defId === 'summon_frost_rune');
  const soldier = st.summons.find((s) => s.defId === 'summon_fen_creeper');
  assert.ok(rune, '符必须还在场上');
  assert.ok(rune!.hp > 0, '符不该被牺牲');
  assert.ok(!soldier || soldier.hp <= 0, '随从应该被牺牲');
  // 伤害应来自随从的 6 点生命，而不是符的 99
  assert.equal(hpBefore - enemy.hp, 6, `伤害应等于被牺牲随从的生命（6），实际 ${hpBefore - enemy.hp}`);
});

test('场上只有符时，献祭不造成任何伤害', () => {
  const { st, rng } = mkBattle();
  st.summons.push(makeSummon(data, 'summon_frost_rune'));
  st.hand = [makeCard('talisman_sacrifice')];
  st.energy = 9;
  const enemy = st.enemies[0]!;
  const hpBefore = enemy.hp;

  const r = playCard(data, st, rng, st.hand[0]!, null, newTracker());
  assert.equal(r.ok, true);
  assert.equal(enemy.hp, hpBefore, '没有可牺牲的随从时不该有伤害');
  assert.ok(st.summons.some((s) => s.defId === 'summon_frost_rune' && s.hp > 0), '符仍然在场上');
});
