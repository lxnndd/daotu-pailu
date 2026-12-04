// v190 机械随从测试：数据完整性 / 复活（reborn）/ 种族群体 buff / 连击（multi）/ 每回合费用
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, makeSummon } from '../src/core/state.ts';
import { runEffects, runRuneAction } from '../src/core/effects.ts';
import { applyDamage } from '../src/core/damage.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState } from '../src/core/types.ts';

const data = loadGameData();
const mkTracker = () => ({ unimplemented: new Set<string>(), warnings: [] as string[] });

function mkBattle(seed: number): BattleState {
  return createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed, rng: new Rng(seed) });
}
function ctxOf(st: BattleState, seed: number) {
  return {
    data, state: st, rng: new Rng(seed), self: st.player,
    cardTarget: null, source: 'card', tracker: mkTracker(),
  } as never;
}

const MECHS = [
  'summon_wally', 'summon_eve', 'summon_chaos_smith', 'summon_mechanic', 'summon_holy_water',
  'summon_alphago', 'summon_mech_bunny', 'summon_war_machine', 'summon_rusty_shield', 'summon_mark999',
];

test('机械牌：10 张卡与召唤物齐全，召唤物都带 race=mech', () => {
  for (const id of MECHS) {
    assert.ok(data.cards.get(id), `缺卡 ${id}`);
    const s = data.summons.get(id);
    assert.ok(s, `缺召唤物 ${id}`);
    assert.equal(s!.race, 'mech', `${id} 的 race 不是 mech`);
  }
  const mechs = [...data.summons.values()].filter((s) => s.race === 'mech');
  assert.equal(mechs.length, 10);
});

test('伊娃：阵亡后满血复活一次，第二次死亡不再复活', () => {
  const st = mkBattle(5);
  st.summons.push(makeSummon(data, 'summon_eve'));
  const eve = st.summons[0];
  // 敌人攻击玩家时伊娃不挡刀（absorb 0），这里直接把它的血量打到 0 再触发一次伤害结算
  eve.hp = 0;
  applyDamage(data, st, st.player, 1, { isAttack: true });
  assert.equal(st.summons.length, 1, '伊娃应复活留在场上');
  assert.equal(st.summons[0].hp, st.summons[0].maxHp, '复活后应满血');

  st.summons[0].hp = 0;
  applyDamage(data, st, st.player, 1, { isAttack: true });
  assert.equal(st.summons.length, 0, '第二次死亡不应再复活');
});

test('阿尔法狗：战吼让场上机械 +4/+4，非机械不受影响', () => {
  const st = mkBattle(6);
  st.summons.push(makeSummon(data, 'summon_wally'));
  st.summons.push(makeSummon(data, 'summon_rune_totem')); // 符
  const ctx = ctxOf(st, 6);
  const wally = st.summons.find((s) => s.defId === 'summon_wally')!;
  const before = { atk: wally.atk, maxHp: wally.maxHp };
  runEffects(ctx, [{ op: 'buff_all_summons', atk: 4, hp: 4, race: 'mech' }], 1);
  assert.equal(wally.atk, before.atk + 4);
  assert.equal(wally.maxHp, before.maxHp + 4);
  const rune = st.summons.find((s) => s.defId === 'summon_rune_totem')!;
  assert.equal(rune.atk, 0, '符不受机械 buff 影响');
});

test('马克999：连击一次行动结算两次攻击', () => {
  const st = mkBattle(7);
  st.summons.push(makeSummon(data, 'summon_mark999'));
  const mark = st.summons[0];
  const ctx = ctxOf(st, 7);
  const before = st.enemies.reduce((a, e) => a + e.hp, 0);
  runRuneAction(ctx, mark);
  const after = st.enemies.reduce((a, e) => a + e.hp, 0);
  // 8 攻 × 2 次（连击）；敌人可能已被 buff 影响，这里只要求至少打了两段（> 单次伤害）
  assert.ok(before - after > 8, `连击应至少造成两次攻击伤害，实际 ${before - after}`);
});

test('圣水采集器：每回合提供 2 点费用', () => {
  const st = mkBattle(9);
  st.summons.push(makeSummon(data, 'summon_holy_water'));
  const ctx = ctxOf(st, 9);
  const before = st.energy;
  runRuneAction(ctx, st.summons.find((s) => s.defId === 'summon_holy_water')!);
  assert.equal(st.energy, before + 2);
});
