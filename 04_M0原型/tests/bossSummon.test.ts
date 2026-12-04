// Boss 死亡时清理召唤物
// 玩家反馈：「杀戮尖塔的敌人随从貌似是 Boss 死后自己跟着死去」——
// 之前 Boss 死了，它分裂/召唤出来的小怪还留在场上继续打人，玩家要清两遍场。
// 实现：`summon_enemy` 给召唤物记 `summonedBy`（召唤者实例 id），
//       `checkBattleEnd` 在 Boss 倒下时把它们一起置 0。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, checkBattleEnd, makeEnemy } from '../src/core/state.ts';
import { startBattle, newTracker } from '../src/core/engine.ts';

const data = loadGameData();
const BOSS_ID = [...data.enemies.values()].find((e) => e.kind === 'boss')!.id;
const MOB_ID = [...data.enemies.values()].find((e) => e.kind === 'normal')!.id;

function mkBattle() {
  const rng = new Rng(2026);
  const st = createBattle(data, { classId: 'sword', enemyIds: [BOSS_ID], seed: 2026, rng });
  startBattle(data, st, rng, newTracker());
  return { st, rng };
}

test('Boss 倒下时，它召唤的随从一起倒下', () => {
  const { st, rng } = mkBattle();
  const boss = st.enemies.find((e) => e.kind === 'boss')!;
  const mob = makeEnemy(data.enemies.get(MOB_ID)!, rng);
  mob.summonedBy = boss.id;
  st.enemies.push(mob);

  boss.hp = 0;
  checkBattleEnd(st);

  assert.equal(mob.hp, 0, 'Boss 的召唤物应一起倒下');
  assert.equal(st.phase, 'victory', '场上只剩 Boss 与它的召唤物时，应直接判胜利');
});

test('不是 Boss 召唤的随从不跟着倒', () => {
  const { st, rng } = mkBattle();
  const boss = st.enemies.find((e) => e.kind === 'boss')!;
  const bystander = makeEnemy(data.enemies.get(MOB_ID)!, rng);
  bystander.summonedBy = 'someone_else#1';
  st.enemies.push(bystander);

  boss.hp = 0;
  checkBattleEnd(st);

  assert.ok(bystander.hp > 0, '与 Boss 无召唤关系的敌人不该被清掉');
  assert.notEqual(st.phase, 'victory', '还有活着的敌人，战斗不该结束');
});

test('Boss 活着时不会误清召唤物', () => {
  const { st, rng } = mkBattle();
  const boss = st.enemies.find((e) => e.kind === 'boss')!;
  const mob = makeEnemy(data.enemies.get(MOB_ID)!, rng);
  mob.summonedBy = boss.id;
  st.enemies.push(mob);

  checkBattleEnd(st);

  assert.ok(mob.hp > 0, 'Boss 还活着时召唤物应正常存在');
  assert.ok(boss.hp > 0);
});
