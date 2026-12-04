// 药水系统测试：数据表 / 稀有度抽取 / 背包槽位 / 战斗内使用 / 战斗外使用 / 商店 / 掉落
//
// 背景：药水此前是"规则里配好了、数据表与引擎都不存在"的静默缺失（同敌人减益失效那类问题）。
// 本测试守住四件事：①数据表完整 ②槽位上限被遵守 ③战斗内外效果真的生效 ④战斗外不能乱用战斗药水。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData, potionName, potionDesc } from '../src/data/loader.ts';
import {
  createRun, grantPotion, rollPotionRarity, usePotionOutOfCombat, discardPotion,
  applyRunEffects, buildShop, buyFromShop, finishBattle,
} from '../src/core/run.ts';
import { usePotionInBattle } from '../src/core/effects.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState, EnemyInstance, RunState } from '../src/core/types.ts';

const data = loadGameData();

function mkRun(seed = 1): RunState {
  return createRun(data, { classId: 'sword', seed, rng: new Rng(seed) });
}

function mkEnemy(id: string, hp: number): EnemyInstance {
  return {
    id, defId: 'act1_slime', nameKey: 'enemy.act1_slime', kind: 'normal',
    hp, maxHp: hp, block: 0, statuses: new Map(), nextMoveId: null, seqIndex: 0,
  };
}

function mkState(playerHp = 50, enemies: EnemyInstance[] = []): BattleState {
  return {
    seed: 0, turn: 1, phase: 'player_action',
    player: { id: 'player', nameKey: 'player', hp: playerHp, maxHp: playerHp, block: 0, statuses: new Map() },
    enemies, summons: [],
    energy: 3, energyMax: 3, drawPerTurn: 5, handLimit: 10, summonLimit: 3,
    hand: [], drawPile: [], discardPile: [], exhaustPile: [], relics: [],
    cardsPlayedThisTurn: 0, attacksPlayedThisTurn: 0, skillsPlayedThisTurn: 0,
    gainedBlockThisTurn: 0, killsThisCombat: 0, effectDepth: 0, log: [],
  };
}

const tracker = () => ({ unimplemented: new Set<string>(), warnings: [] as string[] });

// ─────────────── 数据表 ───────────────
test('药水数据表：43 种，稀有度/目标/文案齐全', () => {
  assert.equal(data.potions.size, 43);
  for (const p of data.potions.values()) {
    assert.ok(['common', 'uncommon', 'rare'].includes(p.rarity), `${p.id} 稀有度非法`);
    assert.ok(['none', 'single_enemy', 'all_enemies'].includes(p.target), `${p.id} target 非法`);
    assert.ok(p.effects.length > 0, `${p.id} 没有 effects`);
    assert.ok(p.zh && p.en, `${p.id} 缺中英文名`);
    assert.notEqual(potionName(data, p.id), `potion.${p.id}.name`, `${p.id} 缺中文名文案`);
    assert.notEqual(potionDesc(data, p.id), `potion.${p.id}.desc`, `${p.id} 缺中文描述`);
  }
});

test('药水稀有度分布：整体以普通为主', () => {
  const counts = { common: 0, uncommon: 0, rare: 0 };
  for (const p of data.potions.values()) counts[p.rarity]++;
  assert.ok(counts.common >= counts.uncommon && counts.uncommon >= counts.rare,
    `稀有度数量应呈金字塔，实际 ${JSON.stringify(counts)}`);
});

test('rollPotionRarity：只产出三种稀有度，且 rare 明显少于 common', () => {
  const rng = new Rng(20260101);
  const counts: Record<string, number> = { common: 0, uncommon: 0, rare: 0 };
  for (let i = 0; i < 4000; i++) {
    const r = rollPotionRarity(data, rng);
    assert.ok(r in counts, `出现了非法稀有度 ${r}`);
    counts[r]!++;
  }
  assert.ok(counts.common! > counts.uncommon!, 'common 应多于 uncommon');
  assert.ok(counts.uncommon! > counts.rare!, 'uncommon 应多于 rare');
});

// ─────────────── 背包与槽位 ───────────────
test('grantPotion：受药水槽上限约束', () => {
  const run = mkRun();
  assert.equal(run.potionSlots, 3);
  assert.equal(run.potions.length, 0);
  const a = grantPotion(data, run, new Rng(1), 'common');
  const b = grantPotion(data, run, new Rng(2), 'common');
  const c = grantPotion(data, run, new Rng(3), 'common');
  assert.ok(a && b && c, '前三瓶应成功');
  // v53：槽满不直接丢弃，改为挂起待玩家选择替换（界面弹替换面板）
  const d = grantPotion(data, run, new Rng(4), 'common');
  assert.ok(d, '第四瓶应挂起待替换');
  assert.ok(run.pendingPotion, '应记录待替换药水');
  assert.equal(run.potions.length, 3);
  assert.equal(run.pendingPotion?.id, d!.id, '挂起的就是这瓶新药水');
});

test('grantPotion：指定的稀有度会被尊重', () => {
  const run = mkRun();
  const p = grantPotion(data, run, new Rng(7), 'rare');
  assert.ok(p);
  assert.equal(p!.rarity, 'rare');
});

test('discardPotion：能腾出槽位', () => {
  const run = mkRun();
  grantPotion(data, run, new Rng(1), 'common');
  grantPotion(data, run, new Rng(2), 'common');
  const first = run.potions[0]!;
  assert.equal(discardPotion(run, first), true);
  assert.equal(run.potions.length, 1);
  assert.ok(grantPotion(data, run, new Rng(3), 'common'), '丢弃后应能再拾取');
});

test('potion_slots：规则里的遗物效果能提升槽位', () => {
  const run = mkRun();
  const notes = applyRunEffects(data, run, [{ op: 'potion_slots', amount: 1 }], new Rng(1));
  assert.equal(run.potionSlots, 4);
  assert.ok(notes.join('').includes('药水槽'));
});

// ─────────────── 局内效果 ───────────────
test('applyRunEffects：grant_potion 能获得药水，槽满时给出提示', () => {
  const run = mkRun();
  const n1 = applyRunEffects(data, run, [{ op: 'grant_potion', rarity: 'common' }], new Rng(5));
  assert.ok(n1.join('').includes('获得药水'), `实际: ${n1.join('、')}`);
  applyRunEffects(data, run, [{ op: 'grant_potion', rarity: 'common' }], new Rng(6));
  applyRunEffects(data, run, [{ op: 'grant_potion', rarity: 'common' }], new Rng(7));
  const n4 = applyRunEffects(data, run, [{ op: 'grant_potion', rarity: 'common' }], new Rng(8));
  assert.ok(n4.join('').includes('已满'), `槽满应提示，实际: ${n4.join('、')}`);
});

// ─────────────── 战斗外使用 ───────────────
test('usePotionOutOfCombat：仙果汁可用（+5 上限并回血）', () => {
  const run = mkRun();
  run.hp = 40;
  run.potions.push('potion_fruit_juice');
  const beforeMax = run.maxHp;
  assert.equal(usePotionOutOfCombat(data, run, new Rng(1), 'potion_fruit_juice'), true);
  assert.equal(run.maxHp, beforeMax + 5);
  assert.equal(run.potions.length, 0, '使用后应消耗');
});

test('usePotionOutOfCombat：战斗专用药水在战斗外不能用（双向一致性）', () => {
  // v134 起回血类（回春露/九转还魂丹/保命丹/仙果汁）标了 out_of_combat，可在战斗外喝；
  // 这里用「赤炎符」验证战斗专用药水仍然不能在战斗外使用。
  const run = mkRun();
  run.potions.push('potion_fire');
  assert.equal(usePotionOutOfCombat(data, run, new Rng(1), 'potion_fire'), false);
  assert.equal(run.potions.length, 1, '失败时不应消耗');
});

test('usePotionOutOfCombat：回血类药水在战斗外可以使用（v134）', () => {
  const run = mkRun();
  run.hp = 20;
  run.potions.push('potion_heal_small');
  assert.equal(usePotionOutOfCombat(data, run, new Rng(1), 'potion_heal_small'), true);
  assert.ok(run.hp > 20, '应回复生命');
  assert.equal(run.potions.length, 0, '成功后药水被消耗');
});

test('usePotionOutOfCombat：背包里没有的药水返回 false', () => {
  const run = mkRun();
  assert.equal(usePotionOutOfCombat(data, run, new Rng(1), 'potion_fruit_juice'), false);
});

// ─────────────── 战斗内使用 ───────────────
test('usePotionInBattle：格挡药水真的加格挡', () => {
  const st = mkState(40);
  const r = usePotionInBattle(data, st, new Rng(1), 'potion_block', tracker());
  assert.equal(r.ok, true);
  assert.equal(st.player.block, 12);
});

test('usePotionInBattle：治疗药水回血但不超过上限', () => {
  const st = mkState(40);
  st.player.maxHp = 45;
  usePotionInBattle(data, st, new Rng(1), 'potion_heal_small', tracker());
  assert.equal(st.player.hp, 45, '应被上限截断');
});

test('usePotionInBattle：敌方目标药水缺目标时失败，给目标时造成伤害', () => {
  const e = mkEnemy('e1', 40);
  const st = mkState(50, [e]);
  const bad = usePotionInBattle(data, st, new Rng(1), 'potion_fire', tracker(), null);
  assert.equal(bad.ok, false);
  assert.equal(e.hp, 40, '失败不应扣血');
  const ok = usePotionInBattle(data, st, new Rng(1), 'potion_fire', tracker(), e);
  assert.equal(ok.ok, true);
  assert.equal(e.hp, 20, '火焰药水 20 伤');
});

test('usePotionInBattle：全体药水命中所有敌人', () => {
  const a = mkEnemy('a', 40); const b = mkEnemy('b', 40);
  const st = mkState(50, [a, b]);
  usePotionInBattle(data, st, new Rng(1), 'potion_aggression', tracker());
  assert.equal(a.hp, 30, '爆炸安瓿：全体 10 伤'); assert.equal(b.hp, 30);
  // 束缚链：全体力量 -7
  const c = mkEnemy('c', 40); const d = mkEnemy('d', 40);
  const st2 = mkState(50, [c, d]);
  usePotionInBattle(data, st2, new Rng(1), 'potion_thunder', tracker());
  assert.equal(c.statuses.get('strength') ?? 0, -7, '束缚链减力量');
  assert.equal(d.statuses.get('strength') ?? 0, -7);
});

test('usePotionInBattle：未知药水与已结束战斗都拒绝', () => {
  const st = mkState(50);
  assert.equal(usePotionInBattle(data, st, new Rng(1), 'potion_not_exist', tracker()).ok, false);
  st.phase = 'victory';
  assert.equal(usePotionInBattle(data, st, new Rng(1), 'potion_block', tracker()).ok, false);
});

test('usePotionInBattle：药水不会触发"打出卡牌"计数', () => {
  const st = mkState(50);
  usePotionInBattle(data, st, new Rng(1), 'potion_block', tracker());
  assert.equal(st.cardsPlayedThisTurn, 0);
  assert.equal(st.energy, 3, '药水不消耗能量');
});

// ─────────────── 商店 ───────────────
test('buildShop：货架含 3 瓶药水，价格落在规则区间', () => {
  const run = mkRun(11);
  const shop = buildShop(data, run, new Rng(11));
  const potions = shop.filter((i) => i.kind === 'potion');
  assert.equal(potions.length, 3, `应有 3 瓶，实际 ${potions.length}`);
  const prices = data.balance.shop.prices as Record<string, number[]>;
  for (const it of potions) {
    const def = data.potions.get(it.id)!;
    const [lo, hi] = prices[`potion_${def.rarity}`]!;
    assert.ok(it.price >= lo! && it.price <= hi!, `${it.id} 价格 ${it.price} 不在 [${lo},${hi}]`);
  }
});

test('buyFromShop：能买药水；槽满时拒绝并退款', () => {
  const run = mkRun(12);
  run.gold = 5000;
  const shop = buildShop(data, run, new Rng(12));
  const item = shop.find((i) => i.kind === 'potion')!;
  const goldBefore = run.gold;
  const r1 = buyFromShop(data, run, item, new Rng(12));
  assert.equal(r1.ok, true, r1.msg);
  assert.equal(run.potions.length, 1);
  assert.equal(run.gold, goldBefore - item.price);

  // 塞满槽位后再买应失败并退款（v156：基础槽 3 格）
  while (run.potions.length < run.potionSlots) grantPotion(data, run, new Rng(1), 'common');
  const item2 = shop.filter((i) => i.kind === 'potion' && !i.sold)[0]!;
  const gold2 = run.gold;
  const r2 = buyFromShop(data, run, item2, new Rng(13));
  assert.equal(r2.ok, false);
  assert.equal(run.gold, gold2, '失败必须退还金币');
  assert.equal(item2.sold, false, '失败不应标记为已售出');
});

// ─────────────── 掉落 ───────────────
test('finishBattle：药水掉落概率逐场递增，掉落后重置', () => {
  const run = mkRun(21);
  const rng = new Rng(21);
  const base = data.balance.potions.drop_chance_base as number;
  assert.equal(run.potionDropChance, base, '初始应为基础概率');
  let sawIncrease = false;
  let sawReset = false;
  for (let i = 0; i < 40; i++) {
    const before = run.potionDropChance;
    run.potions.length = 0;            // 保证槽位不阻塞掉落判定
    run.currentType = 'battle';
    finishBattle(data, run, rng, true, run.hp);
    const after = run.potionDropChance;
    if (after > before) sawIncrease = true;
    if (after === base && before > base) sawReset = true;
  }
  assert.ok(sawIncrease, '未掉落时概率应递增');
  assert.ok(sawReset, '掉落后概率应重置');
  assert.ok(run.potionDropChance >= base && run.potionDropChance <= 100);
});

test('finishBattle：多场战斗后确实会掉出药水', () => {
  const run = mkRun(31);
  const rng = new Rng(31);
  let got = false;
  for (let i = 0; i < 30 && !got; i++) {
    run.currentType = 'battle';
    run.lastPotion = null;
    finishBattle(data, run, rng, true, run.hp);
    if (run.lastPotion) got = true;   // v156：掉落药水先挂起、由玩家在奖励界面拾取
  }
  assert.equal(got, true, '30 场战斗内应至少掉 1 瓶药水');
});
