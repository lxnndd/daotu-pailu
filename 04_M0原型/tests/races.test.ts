// v1.1.0 八大种族 142 张随从牌 + 20 项随从特效 + 7 组种族羁绊 + 魔神绝对唯一 单元测试
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, makeCard, makeSummon, computeCost, addStatus, getStatus } from '../src/core/state.ts';
import { createRun, addCardToRunDeck, hasAbsoluteUniqueInDeck, cardPoolOf, rollCardChoices } from '../src/core/run.ts';
import { playCard, choosePendingCard, processDeathrattles, runEffects } from '../src/core/effects.ts';
import { startBattle, startPlayerTurn, endPlayerTurn, summonPhase, minionAttack, newTracker } from '../src/core/engine.ts';
import { applyDamage, computeAttackDamage } from '../src/core/damage.ts';
import { executeMove } from '../src/core/enemyAI.ts';
import { createPvpBattle, applyAction, toView } from '../src/pvp/battle.ts';
import { activeRaceSynergies } from '../src/core/races.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState } from '../src/core/types.ts';

const data = loadGameData();
const REGULAR_RACES = ['mech', 'nature', 'human', 'undead', 'dragon', 'elemental', 'demon'];
const basicAtk = [...data.cards.values()].find((c) => c.class === 'sword' && c.type === 'attack' && c.rarity === 'basic')!;
const basicAtkId = basicAtk.id;
const basicAtkDmg = Number((basicAtk.effects as any[]).find((e) => e.op === 'damage')?.amount ?? 6);
const basicSklId = [...data.cards.values()].find((c) => c.class === 'sword' && c.type === 'skill' && c.rarity === 'basic')!.id;

function mkStartedBattle(cardIds: string[], seed = 101, enemyId = 'act1_ooze') {
  const rng = new Rng(seed);
  const tracker = newTracker();
  const st = createBattle(data, { classId: 'sword', enemyIds: [enemyId], seed, rng });
  st.relics = [];
  st.drawPile = cardIds.map((id) => makeCard(id));
  st.hand = [];
  st.discardPile = [];
  startBattle(data, st, rng, tracker);
  return { st, rng, tracker };
}

test('数据总量：142 张随从牌 = 7 大常规种族 × 10 + 72 柱十费绝对唯一魔神', () => {
  const allMinions = [...data.cards.values()].filter((c) => c.type === 'minion' && c.class === 'minion');
  assert.equal(allMinions.length, 142, `期望 142 张随从牌，实际 ${allMinions.length}`);

  for (const r of REGULAR_RACES) {
    const sub = allMinions.filter((c) => c.race === r);
    assert.equal(sub.length, 10, `种族 ${r} 应有 10 张，实际 ${sub.length}`);
  }

  const dgs = allMinions.filter((c) => c.race === 'demongod');
  assert.equal(dgs.length, 72, `魔神应有 72 柱，实际 ${dgs.length}`);
  for (const c of dgs) {
    assert.equal(c.cost, 10, `${c.id} 费用应为 10`);
    assert.equal(c.rarity, 'rare', `${c.id} 稀有度应为 rare`);
    assert.ok(c.keywords?.includes('absolute_unique'), `${c.id} 缺少 absolute_unique`);
    assert.ok(c.keywords?.includes('exhaust'), `${c.id} 缺少 exhaust`);
    assert.ok(c.keywords?.includes('retain'), `${c.id} 缺少 retain`);
  }
  assert.equal(data.cards.get('summon_mech_bunny')?.cost, 2, '机械蹦蹦兔应填补机械 2 费空档');
  assert.equal(data.cards.get('summon_chaos_smith')?.cost, 3, '混乱的机械工匠应填补机械 3 费空档');
});

test('冒烟：所有 142 张随从牌的战吼/回合钩子/死歌无未实现 op', () => {
  const tracker = newTracker();
  const rng = new Rng(202);
  const allMinions = [...data.cards.values()].filter((c) => c.type === 'minion' && c.class === 'minion');
  for (const cardDef of allMinions) {
    const st = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed: 202, rng });
    st.hand = [makeCard(basicAtkId), makeCard(basicSklId)];
    st.discardPile = [makeCard(basicAtkId)];
    st.exhaustPile = [makeCard(basicSklId)];
    st.drawPile = [makeCard(basicAtkId), makeCard(basicSklId)];
    const enemy = st.enemies[0]!;
    enemy.block = 10;
    addStatus(enemy, 'poison', 3);
    addStatus(enemy, 'burn', 3);
    addStatus(enemy, 'bleed', 3);
    addStatus(enemy, 'strength', 2);

    const ctx = { data, state: st, rng, self: st.player, cardTarget: enemy, source: 'card', tracker } as never;
    const sumDef = data.summons.get(cardDef.id);
    assert.ok(sumDef, `缺少召唤物定义 ${cardDef.id}`);
    if (cardDef.effects?.length) runEffects(ctx, cardDef.effects as never);
    if (sumDef!.on_turn_start?.length) runEffects(ctx, sumDef!.on_turn_start as never);
    if (sumDef!.on_turn_end?.length) runEffects(ctx, sumDef!.on_turn_end as never);
    if (sumDef!.deathrattle?.length) runEffects(ctx, sumDef!.deathrattle as never);
  }
  assert.deepEqual([...tracker.unimplemented], [], `发现未实现 op: ${[...tracker.unimplemented].join(', ')}`);
});

test('绝对唯一限 1 张：卡组、奖励池、PvP 建队均禁止携带第 2 张魔神', () => {
  const rng = new Rng(303);
  const run = createRun(data, { classId: 'sword', seed: 303, rng, ascension: 0 });
  const dgs = [...data.cards.values()].filter((c) => c.race === 'demongod').map((c) => c.id);
  assert.ok(addCardToRunDeck(data, run, dgs[0]!), '第 1 张魔神应成功加入');
  assert.equal(hasAbsoluteUniqueInDeck(data, run.deck), true);
  assert.equal(addCardToRunDeck(data, run, dgs[1]!), false, '第 2 张魔神必须被拒绝');
  assert.equal(cardPoolOf(data, run, 'minion').some((c) => c.race === 'demongod'), false, '已有魔神后随从池不再出现魔神');

  // PvP 也只保留第 1 张魔神
  const deckA = [dgs[0]!, dgs[1]!, ...Array(28).fill(basicAtkId)];
  const pvp = createPvpBattle(data, {
    seed: 303,
    players: [
      { classId: 'sword', deckCardIds: deckA },
      { classId: 'sword', deckCardIds: Array(30).fill(basicAtkId) },
    ],
  });
  const s0Cards = [...pvp.sides[0].state.hand, ...pvp.sides[0].state.drawPile].filter(
    (c) => data.cards.get(c.defId)?.race === 'demongod',
  );
  assert.equal(s0Cards.length, 1, 'PvP 只能保留 1 张魔神');

  // 70/30 rare split sanity: without Demon God in deck, Boss rare pool picks both regular rares and demongods
  let regRare = 0;
  let dgRare = 0;
  for (let i = 0; i < 60; i++) {
    const r2 = new Rng(1000 + i);
    const run2 = createRun(data, { classId: 'sword', seed: 1000 + i, rng: r2, ascension: 0 });
    const picks = rollCardChoices(data, run2, r2, 'boss');
    const slot4 = data.cards.get(picks[3]!);
    if (slot4?.rarity === 'rare') {
      if (slot4.race === 'demongod') dgRare++;
      else regRare++;
    }
  }
  assert.ok(regRare > dgRare && regRare > 0 && dgRare > 0, `期望常规稀有显著多于魔神(70/30)，实际 常规=${regRare}, 魔神=${dgRare}`);
});

test('核心词条：遁形(evade) / 迷失(confuse) / 屏蔽(shield_break) / 智慧(wisdom) / 鉴宝(appraise) / 酿酒(brew) / 连携(coop)', () => {
  // 1) evade + confuse + shield_break
  const dgs = [...data.cards.values()].filter((c) => c.race === 'demongod');
  const dragonWise = [...data.cards.values()].find((c) => (data.summons.get(c.id)?.wisdom ?? 0) > 0)!;
  const demonConfuse = [...data.cards.values()].find((c) => data.summons.get(c.id)?.keywords?.includes('confuse'))!;
  const evadeUnit = [...data.cards.values()].find((c) => c.race !== 'demongod' && data.summons.get(c.id)?.keywords?.includes('evade'))!;
  const sbUnit = [...data.cards.values()].find((c) => c.race !== 'demongod' && data.summons.get(c.id)?.keywords?.includes('shield_break'))!;
  const appraiseUnit = [...data.cards.values()].find((c) => c.race !== 'demongod' && data.summons.get(c.id)?.keywords?.includes('appraise'))!;
  const brewUnit = [...data.cards.values()].find((c) => c.race !== 'demongod' && data.summons.get(c.id)?.keywords?.includes('brew'))!;
  const coopUnit = [...data.cards.values()].find((c) => c.race !== 'demongod' && c.id !== brewUnit.id && data.summons.get(c.id)?.keywords?.includes('coop'))!;

  // evade: negates first 2 normal physical attacks, 3rd hits normally; piercing bypasses evade
  const { st, rng, tracker } = mkStartedBattle(Array(10).fill(basicAtkId), 404);
  const foe = st.enemies[0]!;
  addStatus(foe, 'strength', 5);
  const ev = makeSummon(data, evadeUnit.id);
  const hp0 = ev.hp;
  assert.equal(ev.evadeCharges, 2, '遁形初始应有 2 次免疫充能');
  applyDamage(data, st, ev as never, 12, { isAttack: true, attacker: foe });
  assert.equal(ev.hp, hp0, '遁形第 1 次应免疫常规物理攻击');
  assert.equal(ev.evadeCharges, 1);
  applyDamage(data, st, ev as never, 12, { isAttack: true, attacker: foe });
  assert.equal(ev.hp, hp0, '遁形第 2 次应免疫常规物理攻击');
  assert.equal(ev.evadeCharges, 0);
  applyDamage(data, st, ev as never, 3, { isAttack: true, attacker: foe });
  assert.equal(ev.hp, hp0 - 3, '遁形耗尽 2 次后第 3 次攻击应命中');
  const evPierce = makeSummon(data, evadeUnit.id);
  const php0 = evPierce.hp;
  applyDamage(data, st, evPierce as never, 2, { isAttack: true, ignoreBlock: true, attacker: foe });
  assert.equal(evPierce.hp, php0 - 2, '遁形不能免疫无视格挡的伤害');

  // confuse: applies 1 stack of confused
  foe.statuses.delete('confused');
  const cf = makeSummon(data, demonConfuse.id);
  applyDamage(data, st, cf as never, 1, { isAttack: true, attacker: foe });
  assert.equal(getStatus(foe, 'confused'), 1, '迷失应给攻击者挂上 1 层迷失');

  // shield_break: on startPlayerTurn strips up to 2 stacks of a random enemy buff (no permanent zeroing)
  st.summons.push(makeSummon(data, sbUnit.id));
  const dmgNormal = computeAttackDamage({ data, attacker: foe, defender: st.player, base: 10, state: st });
  assert.equal(dmgNormal, 15, '屏蔽不再被动将敌方常驻力量清零');
  startPlayerTurn(data, st, rng, tracker);
  assert.equal(getStatus(foe, 'strength'), 3, '屏蔽回合开始应随机清除敌方增益最多 2 层 (5 → 3)');

  // confuse 50% miss only (no self-hit) across seeds
  let skipped = 0; let hitPlayer = 0; let selfHit = 0;
  for (let s = 0; s < 30; s++) {
    const r = new Rng(500 + s);
    const t = newTracker();
    const stC = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed: 500 + s, rng: r });
    startBattle(data, stC, r, t);
    const eC = stC.enemies[0]!;
    addStatus(eC, 'confused', 1);
    const defE = data.enemies.get(eC.defId)!;
    const atkMove = defE.moves.find((m) => (m.damage ?? 0) > 0);
    if (atkMove) {
      eC.nextMoveId = atkMove.id;
      const pBefore = stC.player.hp;
      const eBefore = eC.hp;
      executeMove(data, stC, r, eC, t);
      if (eC.hp < eBefore) selfHit++;
      else if (stC.player.hp < pBefore || stC.player.block > 0) hitPlayer++;
      else skipped++;
    }
  }
  assert.equal(selfHit, 0, '迷失取消高额反伤，不应误伤自身');
  assert.ok(skipped > 0 && hitPlayer > 0, `迷失应仅在正常攻击(${hitPlayer})与落空(${skipped})间触发`);

  // wisdom reduces hand cost with min cost 1 (0-cost stays 0)
  const wSum = makeSummon(data, dragonWise.id);
  const wVal = data.summons.get(dragonWise.id)!.wisdom!;
  st.summons.push(wSum);
  const cost2Card = [...data.cards.values()].find((c) => c.cost === 2 && !c.race)!;
  const cost0Card = [...data.cards.values()].find((c) => c.cost === 0 && !c.race)!;
  assert.equal(computeCost(data, makeCard(basicAtkId), st), 1, '1 费牌在智慧光环下最低仍为 1 费');
  assert.equal(computeCost(data, makeCard(cost2Card.id), st), Math.max(1, 2 - wVal), '2 费牌智慧减费最低降至 1 费');
  if (cost0Card) assert.equal(computeCost(data, makeCard(cost0Card.id), st), 0, '原本 0 费的牌保持 0 费');

  // brew pushes potionsGranted + coop fires on attack card + appraise opens pendingCardChoose
  const { st: st2, rng: rng2, tracker: tr2 } = mkStartedBattle([basicAtkId, brewUnit.id, coopUnit.id, ...Array(7).fill(basicAtkId)], 606);
  st2.energy = 30;
  st2.hand = [makeCard(brewUnit.id), makeCard(coopUnit.id), makeCard(basicAtkId), makeCard(appraiseUnit.id)];
  const p0 = (st2.potionsGranted ?? []).length;
  playCard(data, st2, rng2, st2.hand.find((c) => c.defId === brewUnit.id)!, null, tr2);
  assert.ok((st2.potionsGranted ?? []).length > p0, '酿酒应往 potionsGranted 补充药水');

  const foeHpBefore = st2.enemies[0]!.hp;
  playCard(data, st2, rng2, st2.hand.find((c) => c.defId === coopUnit.id)!, st2.enemies[0]!, tr2);
  const atkCard = st2.hand.find((c) => c.defId === basicAtkId)!;
  const coopAtk = st2.summons.find((s) => s.defId === coopUnit.id)!.atk;
  playCard(data, st2, rng2, atkCard, st2.enemies[0]!, tr2);
  assert.ok(st2.enemies[0]!.hp <= foeHpBefore - basicAtkDmg - coopAtk, '连携随从应在攻击牌打出后协同攻击一次');

  playCard(data, st2, rng2, st2.hand.find((c) => c.defId === appraiseUnit.id)!, null, tr2);
  st2.pendingCardChoose = null;
  startPlayerTurn(data, st2, rng2, tr2);
  assert.ok(st2.pendingCardChoose && st2.pendingCardChoose.free && st2.pendingCardChoose.exhaustOnPlay, '鉴宝应在回合开始提供免费带消耗的发现');
  const chosenId = st2.pendingCardChoose!.choices[0]!;
  assert.ok(choosePendingCard(data, st2, rng2, chosenId));
  const pickedInst = st2.hand[st2.hand.length - 1]!;
  assert.equal(pickedInst.exhaust, true, '鉴宝发现的卡牌应带有消耗标记');

  assert.ok(dgs.length === 72);
});

test('七大常规种族 2/3/5 阶羁绊正确生效', () => {
  const byRace = (r: string) => [...data.cards.values()].filter((c) => c.race === r).map((c) => c.id);
  assert.equal(activeRaceSynergies(data, byRace('mech').slice(0, 5))[0]?.activeTier, 5);

  // mech 2/3/5: start +6 block, end-turn +1/+1, summon gains divine_shield
  {
    const mechIds = byRace('mech').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...mechIds, basicAtkId, basicAtkId], 701);
    assert.ok(st.player.block >= 6, '机械(2)开场应获 6 点格挡');
    st.energy = 10;
    const mc = makeCard(mechIds[0]!);
    st.hand.push(mc);
    playCard(data, st, rng, mc, null, tracker);
    const m = st.summons[st.summons.length - 1]!;
    assert.ok(m.grantedKeywords?.includes('divine_shield'), '机械(5)新召唤机械获得金身');
    const atk0 = m.atk;
    summonPhase(data, st, rng, tracker);
    assert.equal(m.atk, atk0 + 1, '机械(3)回合末存活机械 +1/+1');
  }

  // nature 2/3/5: +2 Dex & potion at start, +2 HP turn start, +2/+2 summon
  {
    const natIds = byRace('nature').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...natIds, ...Array(5).fill(basicAtkId)], 702);
    assert.equal(getStatus(st.player, 'dexterity'), 2, '自然(5)开场 +2 敏捷');
    assert.ok((st.potionsGranted ?? []).length >= 1, '自然(5)开场补充药水');
    st.player.hp = st.player.maxHp - 5;
    startPlayerTurn(data, st, rng, tracker);
    assert.equal(st.player.hp, st.player.maxHp - 3, '自然(2)回合开始回复 2 生命');
    st.energy = 10;
    const nc = makeCard(natIds[0]!);
    st.hand.push(nc);
    playCard(data, st, rng, nc, null, tracker);
    const ns = st.summons[st.summons.length - 1]!;
    assert.equal(ns.atk, data.summons.get(natIds[0]!)!.atk! + 2, '自然(5)新召唤自然随从 +2/+2');
  }

  // human 2/3/5: +2 Str start, all humans have coop, first trigger draws 1 & +1 energy
  {
    const humIds = byRace('human').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...humIds, ...Array(5).fill(basicAtkId)], 703);
    assert.equal(getStatus(st.player, 'strength'), 2, '人类(2)开场 +2 力量');
    st.energy = 10;
    const h0 = makeCard(humIds[0]!);
    st.hand = [h0, makeCard(basicAtkId)];
    const handBefore = st.hand.length;
    const engBefore = st.energy;
    playCard(data, st, rng, h0, null, tracker);
    assert.ok(st.humanSynergyUsedTurn, '人类(5)每回合首次触发应记录');
    assert.equal(st.energy, engBefore - computeCost(data, h0, st) + 1, '人类(5)触发返还 1 能量');
    assert.ok(st.hand.length >= handBefore, '人类(5)触发后额外抽 1 张牌');
  }

  // undead 2/3/5: 4 AoE on minion death, first undead auto-reborn, heal 3 HP on death
  {
    const undIds = byRace('undead').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...undIds, ...Array(5).fill(basicAtkId)], 704);
    st.player.hp = st.player.maxHp - 10;
    const noRebornId = undIds.find((id) => !data.summons.get(id)?.keywords?.includes('reborn'))!;
    const u0 = makeSummon(data, noRebornId);
    const u1 = makeSummon(data, noRebornId);
    st.summons.push(u0, u1);
    const eHp0 = st.enemies[0]!.hp;
    u0.hp = 0;
    applyDamage(data, st, st.player, 1, { isAttack: true });
    processDeathrattles({ data, state: st, rng, self: st.player, cardTarget: null, source: 'status', tracker } as never);
    assert.ok(st.summons.some((x) => x.uid === u0.uid && x.hp === x.maxHp), '亡灵(3)首个阵亡亡灵自动满血复活');
    u1.hp = 0;
    applyDamage(data, st, st.player, 1, { isAttack: true });
    const hpBeforeDeath = st.player.hp;
    processDeathrattles({ data, state: st, rng, self: st.player, cardTarget: null, source: 'status', tracker } as never);
    assert.ok(st.enemies[0]!.hp <= eHp0 - 4, '亡灵(2)亡灵阵亡对敌全体造成 4 伤');
    assert.equal(st.player.hp, hpBeforeDeath + 3, '亡灵(5)随从阵亡回 3 血');
  }

  // dragon 2/3/5: dragons cost -1 (min 1), +2 burn on hit, fetch 1 dragon at start + +3/+3 & divine_shield
  {
    const drgIds = byRace('dragon').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...drgIds, ...Array(5).fill(basicAtkId)], 705);
    assert.ok(st.hand.some((c) => data.cards.get(c.defId)?.race === 'dragon'), '龙族(5)开场从抽牌堆检索 1 张龙族牌');
    const dc = st.hand.find((c) => data.cards.get(c.defId)?.race === 'dragon')!;
    const baseCost = Number(data.cards.get(dc.defId)!.cost);
    assert.equal(computeCost(data, dc, st), baseCost <= 1 ? baseCost : baseCost - 1, '龙族(2)龙牌费用 -1(最低1)');
    st.energy = 10;
    playCard(data, st, rng, dc, null, tracker);
    const ds = st.summons[st.summons.length - 1]!;
    assert.ok(ds.grantedKeywords?.includes('divine_shield'), '龙族(5)新上场龙族获金身');
    assert.equal(ds.atk, data.summons.get(dc.defId)!.atk! + 3, '龙族(5)新上场龙族 +3/+3');
    ds.canAttack = true;
    minionAttack(data, st, rng, tracker, ds.uid, st.enemies[0]!.id);
    assert.ok(getStatus(st.enemies[0]!, 'burn') >= 2, '龙族(3)龙随从攻击附带 +2 灼烧');
  }

  // elemental 2/3/5: +1 energy turn start if alive elemental, first skill/power -1 cost, end turn +5 block + 2 burn + 1 weak
  {
    const eleIds = byRace('elemental').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...eleIds, basicSklId, basicSklId, basicAtkId, basicAtkId, basicAtkId], 706);
    st.summons.push(makeSummon(data, eleIds[0]!));
    startPlayerTurn(data, st, rng, tracker);
    assert.equal(st.energy, st.energyMax + 1, '元素(2)场上有元素随从回合开始 +1 能量');
    const defCard = makeCard(basicSklId);
    assert.equal(computeCost(data, defCard, st), Math.max(0, Number(data.cards.get(basicSklId)!.cost) - 1), '元素(3)每回合首张技能/能力牌 -1 费');
    summonPhase(data, st, rng, tracker);
    assert.ok(st.player.block >= 5, '元素(5)回合末有元素随从 +5 格挡');
    assert.ok(getStatus(st.enemies[0]!, 'burn') >= 2 && getStatus(st.enemies[0]!, 'weak') >= 1, '元素(5)回合末挂 2 灼烧 1 虚弱');
  }

  // demon 2/3/5: +1 str on card self hp loss, demon lifesteal, start -5 hp +4 str & demon summon +3/+2 rush
  {
    const demIds = byRace('demon').slice(0, 5);
    const { st, rng, tracker } = mkStartedBattle([...demIds, ...Array(5).fill(basicAtkId)], 707);
    assert.equal(st.player.hp, st.player.maxHp - 5, '恶魔(5)开场失去 5 生命');
    assert.equal(getStatus(st.player, 'strength'), 4, '恶魔(5)开场 +4 力量');
    st.energy = 10;
    const dm = makeCard(demIds[0]!);
    st.hand.push(dm);
    playCard(data, st, rng, dm, null, tracker);
    const ds = st.summons[st.summons.length - 1]!;
    assert.equal(ds.canAttack, true, '恶魔(5)新召唤恶魔获得突袭并可立刻攻击');
    assert.equal(ds.atk, data.summons.get(demIds[0]!)!.atk! + 3, '恶魔(5)新召唤恶魔 +3/+2');
    const hpBeforeHit = st.player.hp;
    minionAttack(data, st, rng, tracker, ds.uid, st.enemies[0]!.id);
    assert.ok(st.player.hp > hpBeforeHit, '恶魔(3)所有恶魔获得吸血');
    const strBeforeLoss = getStatus(st.player, 'strength');
    runEffects(
      { data, state: st, rng, self: st.player, cardTarget: null, source: 'card', tracker } as never,
      [{ op: 'lose_hp', amount: 2, target: 'self' }] as never,
    );
    assert.equal(getStatus(st.player, 'strength'), strBeforeLoss + 1, '恶魔(2)卡牌自伤额外 +1 力量');
  }
});

test('PvP 视图暴露种族计数与运行时赋予关键词，且迷失状态三态生效', () => {
  const mechCards = [...data.cards.values()]
    .filter((c) => c.type === 'minion' && c.race === 'mech')
    .slice(0, 5)
    .map((c) => c.id);
  assert.equal(mechCards.length, 5);
  const deckA = [...mechCards, ...Array(10).fill(basicAtkId)];
  const deckB = Array(15).fill(basicAtkId);

  const pvp = createPvpBattle(data, {
    seed: 909,
    players: [
      { classId: 'sword', deckCardIds: deckA, upgraded: true },
      { classId: 'body', deckCardIds: deckB, upgraded: true },
    ],
  });
  const view0 = toView(pvp, 0);
  assert.equal(view0.me.raceCounts.mech, 5, 'toView(pvp, 0).me.raceCounts 应统计 5 张机械牌');
  assert.equal(view0.foe.raceCounts.mech ?? 0, 0, '对手牌组不含机械牌');

  // 让 seat 0 手动放上一张机械随从并检查 grantedKeywords
  const mechId = mechCards[0]!;
  const st0 = pvp.sides[0].state;
  st0.energy = 10;
  st0.hand = [makeCard(mechId)];
  const playRes = applyAction(pvp, 0, { type: 'play_card', handIndex: 0, targetId: null });
  assert.equal(playRes.ok, true);
  const viewAfterSummon = toView(pvp, 0);
  assert.ok(viewAfterSummon.me.summons.length >= 1, '召唤机械后场上应有随从');
  assert.ok(
    viewAfterSummon.me.summons[0]!.grantedKeywords.includes('divine_shield'),
    '机械(5)羁绊下 PvP 视图召唤物应暴露 divine_shield',
  );

  // 测试 PvP confused(迷失) 在攻击牌与随从攻击时仅触发 normal / miss 两种分支（无高额自伤）
  const atkOutcomes = new Set<string>();
  const minionOutcomes = new Set<string>();
  for (let seed = 1; seed <= 40 && (atkOutcomes.size < 2 || minionOutcomes.size < 2); seed++) {
    const pAtk = createPvpBattle(data, {
      seed,
      players: [
        { classId: 'sword', deckCardIds: Array(15).fill(basicAtkId), upgraded: false },
        { classId: 'body', deckCardIds: Array(15).fill(basicAtkId), upgraded: false },
      ],
    });
    const sa = pAtk.sides[0].state;
    const sb = pAtk.sides[1].state;
    addStatus(sa.player, 'confused', 1);
    sa.energy = 5;
    sa.hand = [makeCard(basicAtkId)];
    const self0 = sa.player.hp;
    const foe0 = sb.player.hp;
    const resA = applyAction(pAtk, 0, { type: 'play_card', handIndex: 0, targetId: 'foe_player' });
    assert.equal(resA.ok, true);
    assert.equal(sa.player.hp, self0, 'PvP 迷失不应误伤自己');
    if (sb.player.hp < foe0) atkOutcomes.add('normal');
    else atkOutcomes.add('miss');

    const pMin = createPvpBattle(data, {
      seed: seed + 100,
      players: [
        { classId: 'sword', deckCardIds: Array(15).fill(basicAtkId), upgraded: false },
        { classId: 'body', deckCardIds: Array(15).fill(basicAtkId), upgraded: false },
      ],
    });
    const sm0 = pMin.sides[0].state;
    const sm1 = pMin.sides[1].state;
    addStatus(sm0.player, 'confused', 1);
    const m = makeSummon(data, mechId);
    m.canAttack = true;
    m.hasAttacked = false;
    sm0.summons.push(m);
    const ms0 = sm0.player.hp;
    const mf0 = sm1.player.hp;
    const resM = applyAction(pMin, 0, { type: 'minion_attack', uid: m.uid, targetId: 'foe_player' });
    assert.equal(resM.ok, true);
    assert.equal(sm0.player.hp, ms0, 'PvP 随从迷失不应误伤自己');
    if (sm1.player.hp < mf0) minionOutcomes.add('normal');
    else minionOutcomes.add('miss');
  }
  assert.equal(atkOutcomes.size, 2, `攻击牌迷失应触发 normal 与 miss 两种分支，实际: ${[...atkOutcomes].join(',')}`);
  assert.equal(minionOutcomes.size, 2, `随从攻击迷失应触发 normal 与 miss 两种分支，实际: ${[...minionOutcomes].join(',')}`);
});

test('魔神保留每回合费用 -1（最低 6 费）与战后同族随从抽卡权重倾斜', () => {
  const dgId = [...data.cards.values()].find((c) => c.race === 'demongod')!.id;
  const { st, rng, tracker } = mkStartedBattle(Array(10).fill(basicAtkId), 808);
  const dgCard = makeCard(dgId);
  st.hand = [dgCard];
  assert.equal(computeCost(data, dgCard, st), 10, '魔神初始费用为 10');
  for (const expectedCost of [9, 8, 7, 6, 6]) {
    endPlayerTurn(data, st, rng, tracker);
    assert.ok(st.hand.includes(dgCard), '魔神带保留词条，回合末不应被弃掉');
    assert.equal(computeCost(data, dgCard, st), expectedCost, `保留后费用应变为 ${expectedCost}`);
    st.hand = [dgCard];
  }

  // 对比无同族 vs 已有 3 张龙族时，第 4 格出现龙族随从的比例明显提高
  const dragonIds = [...data.cards.values()].filter((c) => c.race === 'dragon').slice(0, 3).map((c) => c.id);
  const rollDragonCount = (seedDeck: string[]) => {
    let hits = 0;
    for (let i = 0; i < 120; i++) {
      const r = new Rng(2000 + i);
      const run = createRun(data, { classId: 'sword', seed: 2000 + i, rng: r, ascension: 0 });
      run.deck = [...seedDeck];
      const picks = rollCardChoices(data, run, r, 'normal');
      if (data.cards.get(picks[3]!)?.race === 'dragon') hits++;
    }
    return hits;
  };
  const baseHits = rollDragonCount([]);
  const boostedHits = rollDragonCount(dragonIds);
  assert.ok(boostedHits > baseHits, `已有 3 张龙族后抽出龙族次数(${boostedHits}/120)应高于基线(${baseHits}/120)`);
});
