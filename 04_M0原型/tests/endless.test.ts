// v1.6.0 无尽模式与 N10 通关存档回归测试
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, getStatus } from '../src/core/state.ts';
import { Rng } from '../src/core/rng.ts';
import {
  createEndlessRunFromClear,
  effectiveRunMods,
  pickEndlessEncounter,
  applyEndlessEnemyAffixes,
  finishBattle,
  advanceNode,
  enterNode,
  pickEncounter,
} from '../src/core/run.ts';
import type { ClearArchiveSnapshot } from '../src/core/run.ts';

const data = loadGameData();

function sampleSnapshot(): ClearArchiveSnapshot {
  return {
    classId: 'sword',
    maxHp: 112,
    gold: 235,
    deck: ['sw_strike', 'sw_strike', 'sw_defend', 'sw_defend'],
    upgraded: ['sw_strike'],
    relics: ['relic_burning_blood'],
    potions: ['pot_fire'],
    potionSlots: 3,
    enchants: [{ id: 'sw_strike', type: 'sharp', value: 2 }],
    cardRemovalCost: 125,
    flags: { restedLastNode: true, eliteBuffStrength: 2, giryaStrength: 1, ancientGroup: 'darv', ancientGroupAct: 3 },
  };
}

test('createEndlessRunFromClear 克隆存档且不修改原快照', () => {
  const snap = sampleSnapshot();
  const rng = new Rng(12345);
  const run = createEndlessRunFromClear(data, snap, rng, 'arc_1');

  assert.equal(run.endless, true);
  assert.equal(run.endlessLoop, 1);
  assert.equal(run.endlessSourceId, 'arc_1');
  assert.equal(run.ascension, 10);
  assert.equal(run.act, 1);
  assert.equal(run.nodeIndex, 0);
  assert.equal(run.hp, snap.maxHp);
  assert.equal(run.maxHp, snap.maxHp);
  assert.equal(run.gold, snap.gold);
  assert.equal(run.cardRemovalCost, 125);
  assert.equal(run.maps.length, 3);
  assert.deepEqual(run.relicChoices, []);
  assert.deepEqual(run.seenEvents, []);
  assert.equal(run.flags?.giryaStrength, 1);
  assert.equal(run.flags?.eliteBuffStrength, 0);
  assert.equal(run.flags?.restedLastNode, undefined);
  assert.equal(run.flags?.ancientGroup, undefined);

  // 修改无尽局内数组不会污染原快照
  run.deck.push('sw_strike');
  run.upgraded.push('sw_defend');
  run.relics.push('relic_anchor');
  run.potions.length = 0;
  run.enchants![0].value = 99;
  assert.equal(snap.deck.length, 4);
  assert.equal(snap.upgraded.length, 1);
  assert.equal(snap.relics.length, 1);
  assert.equal(snap.potions.length, 1);
  assert.equal(snap.enchants![0].value, 2);
});

test('effectiveRunMods 按轮次叠加敌人生命与伤害倍率', () => {
  const snap = sampleSnapshot();
  const run = createEndlessRunFromClear(data, snap, new Rng(9));
  const baseHp = run.mods.enemy_hp;
  const baseDmg = run.mods.enemy_dmg;

  const loop1 = effectiveRunMods(run);
  assert.ok(Math.abs(loop1.enemy_hp - (baseHp + 0.45)) < 1e-6);
  assert.ok(Math.abs(loop1.elite_hp - (run.mods.elite_hp + 0.45)) < 1e-6);
  assert.ok(Math.abs(loop1.boss_hp - (run.mods.boss_hp + 0.45)) < 1e-6);
  assert.ok(Math.abs(loop1.enemy_dmg - (baseDmg + 0.20)) < 1e-6);
  assert.ok(Math.abs(loop1.elite_dmg - (run.mods.elite_dmg + 0.20)) < 1e-6);
  assert.ok(Math.abs(loop1.boss_dmg - (run.mods.boss_dmg + 0.20)) < 1e-6);

  run.endlessLoop = 3;
  const loop3 = effectiveRunMods(run);
  assert.ok(Math.abs(loop3.boss_hp - (run.mods.boss_hp + 1.35)) < 1e-6);
  assert.ok(Math.abs(loop3.boss_dmg - (run.mods.boss_dmg + 0.60)) < 1e-6);

  run.endless = false;
  assert.deepEqual(effectiveRunMods(run), run.mods);
});

test('pickEndlessEncounter 所有层数、节点类型与轮次的敌人 ID 全部合法', () => {
  const snap = sampleSnapshot();
  const run = createEndlessRunFromClear(data, snap, new Rng(77));
  const rng = new Rng(88);
  for (let loop = 1; loop <= 5; loop++) {
    run.endlessLoop = loop;
    for (const act of [1, 2, 3]) {
      run.act = act;
      for (const type of ['battle', 'elite', 'boss'] as const) {
        run.currentType = type;
        for (let i = 0; i < 12; i++) {
          const ids = pickEndlessEncounter(data, run, rng);
          assert.ok(ids.length > 0, `loop=${loop} act=${act} type=${type} 返回空编队`);
          for (const id of ids) {
            assert.ok(data.enemies.has(id), `非法敌人 ID: ${id}`);
          }
          // pickEncounter 在 endless 下应路由到跨层混编
          const routed = pickEncounter(data, run, rng);
          assert.ok(routed.length > 0 && routed.every((id) => data.enemies.has(id)));
        }
      }
    }
  }
});

test('applyEndlessEnemyAffixes 按轮次施加力量、人工制品、铁血与仪式', () => {
  const rng = new Rng(55);
  const st1 = createBattle(data, { classId: 'sword', enemyIds: ['act1_wolf', 'act1_iron_guard', 'act3_dao_incarnate'], seed: 1, rng });
  applyEndlessEnemyAffixes(st1, 1);
  for (const e of st1.enemies) {
    assert.equal(getStatus(e, 'strength'), 1);
    assert.equal(getStatus(e, 'artifact'), 0);
    assert.equal(getStatus(e, 'metallicize'), 0);
    assert.equal(getStatus(e, 'ritual'), 0);
  }

  const st2 = createBattle(data, { classId: 'sword', enemyIds: ['act1_wolf', 'act1_iron_guard', 'act3_dao_incarnate'], seed: 2, rng });
  applyEndlessEnemyAffixes(st2, 2);
  assert.equal(getStatus(st2.enemies[0], 'strength'), 2);
  assert.equal(getStatus(st2.enemies[0], 'artifact'), 0);
  assert.equal(getStatus(st2.enemies[1], 'artifact'), 1);
  assert.equal(getStatus(st2.enemies[1], 'metallicize'), 4);
  assert.equal(getStatus(st2.enemies[2], 'artifact'), 1);
  assert.equal(getStatus(st2.enemies[2], 'metallicize'), 4);
  assert.equal(getStatus(st2.enemies[2], 'ritual'), 0);

  const st3 = createBattle(data, { classId: 'sword', enemyIds: ['act1_wolf', 'act1_iron_guard', 'act3_dao_incarnate'], seed: 3, rng });
  applyEndlessEnemyAffixes(st3, 3);
  assert.equal(getStatus(st3.enemies[2], 'strength'), 3);
  assert.equal(getStatus(st3.enemies[2], 'artifact'), 2);
  assert.equal(getStatus(st3.enemies[2], 'metallicize'), 6);
  assert.equal(getStatus(st3.enemies[2], 'ritual'), 1);
});

test('无尽模式第 3 层 Boss 胜利后发奖并滚入第 2 轮重置概率与地图', () => {
  const rng = new Rng(2026);
  const run = createEndlessRunFromClear(data, sampleSnapshot(), rng, 'arc_boss');
  const map1 = run.maps[0];
  run.act = 3;
  run.nodeIndex = run.maps[2].rows.length - 1;
  run.currentType = 'boss';
  run.unknownOdds = { battle: 50, shop: 18, treasure: 12 };
  run.potionDropChance = 80;
  run.seenEvents = ['ev_test'];
  run.flags = { ...(run.flags ?? {}), eliteBuffStrength: 3, ancientGroup: 'darv', ancientGroupAct: 3 };

  finishBattle(data, run, rng, true, 88, 300, 112);
  assert.equal(run.phase, 'reward');
  assert.ok(run.rewardChoices.length > 0, '无尽第 3 层 Boss 后应发放卡牌奖励');
  assert.ok(run.gold > 300, '无尽第 3 层 Boss 后应发放金币');

  advanceNode(data, run);
  assert.equal(run.phase, 'map');
  assert.equal(run.endlessLoop, 2);
  assert.equal(run.act, 1);
  assert.equal(run.nodeIndex, 0);
  assert.deepEqual(run.unknownOdds, { battle: 10, shop: 3, treasure: 2 });
  assert.deepEqual(run.seenEvents, []);
  assert.equal(run.flags?.eliteBuffStrength, 0);
  assert.equal(run.flags?.ancientGroup, undefined);
  assert.notEqual(run.maps[0], map1);
});

test('无尽模式遗物池抽空时精英与宝箱改为发放金币兜底', () => {
  const rng = new Rng(999);
  const run = createEndlessRunFromClear(data, sampleSnapshot(), rng);
  // 塞满所有 shared 遗物
  run.relics = [...data.relics.values()].filter((r) => r.pool === 'shared' && !r.ancient_group).map((r) => r.id);
  run.gold = 100;
  run.currentType = 'elite';
  finishBattle(data, run, rng, true, 100, 100, 112);
  assert.ok(run.log.some((l) => l.includes('精英奖励：遗物已集齐，改为获得')));
  assert.ok(run.gold >= 180);

  // 宝箱兜底（N10 与全遗物叠加下 gainGold 会按被动缩放，校验实际获得金币 > 0）
  const goldBefore = run.gold;
  run.act = 1;
  run.nodeIndex = 0;
  run.maps[0].rows[0] = [{ row: 0, col: 0, type: 'treasure', next: [] }];
  run.nodeCol = 0;
  enterNode(data, run, rng);
  assert.equal(run.phase, 'treasure');
  assert.ok(run.gold > goldBefore);
  assert.ok(run.log.some((l) => l.includes('宝箱：遗物已集齐，改为获得')));
});
