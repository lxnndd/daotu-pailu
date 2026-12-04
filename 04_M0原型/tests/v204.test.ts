// v204 回归：对照杀戮尖塔 2 复查卡牌升级机制、数据对齐与描述生成
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, makeCard, computeCost, addStatus, getStatus } from '../src/core/state.ts';
import { startBattle, startPlayerTurn, endPlayerTurn, newTracker } from '../src/core/engine.ts';
import { playCard, choosePendingCard, executeOne } from '../src/core/effects.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

function mkBattle(seed = 301) {
  const rng = new Rng(seed);
  const state = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed, rng, reviveAllowed: false });
  const tracker = newTracker();
  startBattle(data, state, rng, tracker);
  state.energy = 20;
  return { state, rng, tracker };
}

test('升级移除消耗：发现/深谋远虑/秘密技法/秘密武器/延伸升级后进弃牌堆，基础进消耗堆', () => {
  const cases: { id: string; needPickClear?: boolean }[] = [
    { id: 'neutral_discovery', needPickClear: true },
    { id: 'neutral_thinking_ahead', needPickClear: true },
    { id: 'neutral_secret_technique', needPickClear: true },
    { id: 'neutral_secret_weapon', needPickClear: true },
    { id: 'neutral_prolong' },
  ];
  for (const tc of cases) {
    // 基础版 -> 消耗堆
    const b0 = mkBattle(302);
    b0.state.drawPile = [makeCard('sword_strike'), makeCard('sword_guard')];
    const c0 = makeCard(tc.id, false);
    b0.state.hand = [c0];
    const r0 = playCard(data, b0.state, b0.rng, c0, null, b0.tracker);
    assert.equal(r0.ok, true, `${tc.id} 基础应打出成功`);
    assert.ok(b0.state.exhaustPile.some((x) => x.uid === c0.uid), `${tc.id} 基础打出后应进消耗堆`);
    assert.equal(b0.state.discardPile.some((x) => x.uid === c0.uid), false);

    // 升级版 -> 弃牌堆
    const b1 = mkBattle(303);
    b1.state.drawPile = [makeCard('sword_strike'), makeCard('sword_guard')];
    const c1 = makeCard(tc.id, true);
    b1.state.hand = [c1];
    const r1 = playCard(data, b1.state, b1.rng, c1, null, b1.tracker);
    assert.equal(r1.ok, true, `${tc.id}+ 应打出成功`);
    assert.ok(b1.state.discardPile.some((x) => x.uid === c1.uid), `${tc.id}+ 升级移除消耗后应进弃牌堆`);
    assert.equal(b1.state.exhaustPile.some((x) => x.uid === c1.uid), false);
  }
});

test('灵体：基础带虚无回合末消耗，升级后移除虚无不消耗', () => {
  const b0 = mkBattle(304);
  const c0 = makeCard('special_apparition', false);
  b0.state.hand = [c0];
  endPlayerTurn(data, b0.state, b0.rng, b0.tracker);
  assert.ok(b0.state.exhaustPile.some((x) => x.uid === c0.uid), '灵体基础应在回合末因虚无被消耗');

  const b1 = mkBattle(305);
  const c1 = makeCard('special_apparition', true);
  b1.state.hand = [c1];
  endPlayerTurn(data, b1.state, b1.rng, b1.tracker);
  assert.equal(b1.state.exhaustPile.some((x) => x.uid === c1.uid), false, '灵体+ 不再带虚无');
  assert.ok(b1.state.discardPile.some((x) => x.uid === c1.uid), '灵体+ 回合末应进入弃牌堆');
});

test('保留关键词仅升级后生效：金斧/潦草急就/天选/许愿基础弃掉、升级保留；均衡/箭雨自身不保留', () => {
  for (const id of ['neutral_gold_axe', 'neutral_scrawl', 'neutral_anointed', 'special_wish']) {
    const b0 = mkBattle(306);
    const c0 = makeCard(id, false);
    b0.state.hand = [c0];
    endPlayerTurn(data, b0.state, b0.rng, b0.tracker);
    assert.ok(b0.state.discardPile.some((x) => x.uid === c0.uid), `${id} 未升级不应保留`);

    const b1 = mkBattle(307);
    const c1 = makeCard(id, true);
    b1.state.hand = [c1];
    endPlayerTurn(data, b1.state, b1.rng, b1.tracker);
    assert.ok(b1.state.hand.some((x) => x.uid === c1.uid), `${id}+ 升级后应保留在手中`);
  }

  for (const id of ['neutral_equilibrium', 'neutral_salvo']) {
    const b = mkBattle(308);
    const c = makeCard(id, false);
    b.state.hand = [c];
    endPlayerTurn(data, b.state, b.rng, b.tracker);
    assert.ok(b.state.discardPile.some((x) => x.uid === c.uid), `${id} 本身不带保留，未打出会进弃牌堆`);
  }
});

test('熵+ 获得固有：仅升级版首回合必定在起始手牌中', () => {
  const rng = new Rng(309);
  const st = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed: 309, rng });
  const entPlus = makeCard('neutral_entropy', true);
  // 把熵+ 压到抽牌堆最底（正常抽 5 张不可能抽到）
  st.drawPile = [entPlus, ...Array.from({ length: 12 }, () => makeCard('sword_strike'))];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((x) => x.uid === entPlus.uid), '熵+ 固有应在首回合进入手牌');

  const rng0 = new Rng(309);
  const st0 = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed: 309, rng: rng0 });
  const ent0 = makeCard('neutral_entropy', false);
  st0.drawPile = [ent0, ...Array.from({ length: 12 }, () => makeCard('sword_strike'))];
  startBattle(data, st0, rng0, newTracker());
  assert.equal(st0.hand.some((x) => x.uid === ent0.uid), false, '未升级熵不应固有提前进手');
});

test('飞溅：基础不消耗，升级版发现的牌加入手牌时已升级', () => {
  const b0 = mkBattle(310);
  const s0 = makeCard('neutral_splash', false);
  b0.state.hand = [s0];
  playCard(data, b0.state, b0.rng, s0, null, b0.tracker);
  assert.ok(b0.state.discardPile.some((x) => x.uid === s0.uid), '飞溅基础不消耗');
  assert.equal(b0.state.exhaustPile.some((x) => x.uid === s0.uid), false);

  const b1 = mkBattle(311);
  const s1 = makeCard('neutral_splash', true);
  b1.state.hand = [s1];
  playCard(data, b1.state, b1.rng, s1, null, b1.tracker);
  const pc = b1.state.pendingCardChoose!;
  assert.equal(pc.upgraded, true);
  choosePendingCard(data, b1.state, b1.rng, pc.choices[0]!);
  const gained = b1.state.hand[b1.state.hand.length - 1]!;
  assert.equal(gained.upgraded, true, '飞溅+ 选中的牌应已升级');
});

test('延伸：下回合获得等同当前格挡的格挡', () => {
  const { state, rng, tracker } = mkBattle(312);
  state.player.block = 14;
  const p = makeCard('neutral_prolong', false);
  state.hand = [p];
  playCard(data, state, rng, p, null, tracker);
  assert.equal(state.nextTurnBlock, 14);
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(state.player.block, 14);
});

test('开悟：基础只本回合降费且不升高 0 费牌；升级版整场战斗降为 1 费', () => {
  const b0 = mkBattle(313);
  const heavy0 = makeCard('sword_double'); // 4 费
  const zero0 = makeCard('sword_shadow'); // 0 费
  const enl0 = makeCard('special_enlightenment', false);
  b0.state.hand = [enl0, heavy0, zero0];
  playCard(data, b0.state, b0.rng, enl0, null, b0.tracker);
  assert.equal(computeCost(data, heavy0), 1);
  assert.equal(computeCost(data, zero0), 0, '0 费牌不应涨成 1 费');
  startPlayerTurn(data, b0.state, b0.rng, b0.tracker);
  assert.equal(computeCost(data, heavy0), 4, '基础开悟下回合恢复原费');

  const b1 = mkBattle(314);
  const heavy1 = makeCard('sword_double');
  const zero1 = makeCard('sword_shadow');
  const enl1 = makeCard('special_enlightenment', true);
  b1.state.hand = [enl1, heavy1, zero1];
  playCard(data, b1.state, b1.rng, enl1, null, b1.tracker);
  assert.equal(computeCost(data, heavy1), 1);
  assert.equal(computeCost(data, zero1), 0);
  startPlayerTurn(data, b1.state, b1.rng, b1.tracker);
  assert.equal(computeCost(data, heavy1), 1, '开悟+ 整场保持 1 费');
});

test('放松 / 放松+：下回合额外抽牌并获得额外能量，且自身消耗', () => {
  const { state, rng, tracker } = mkBattle(315);
  const rel = makeCard('special_relax', true);
  state.hand = [rel];
  state.drawPile = Array.from({ length: 12 }, () => makeCard('sword_strike'));
  playCard(data, state, rng, rel, null, tracker);
  assert.ok(state.exhaustPile.some((x) => x.uid === rel.uid), '放松+ 应消耗');
  assert.equal(state.nextTurnDrawBonus, 3);
  assert.equal(state.nextTurnEnergyBonus, 3);
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(state.hand.length, 8, '下回合应抽 5 + 3 = 8 张');
  assert.equal(state.energy, state.energyMax + 3, '下回合应多 3 点能量');
});

test('神化与风箱：批量升级跳过诅咒、状态与随从牌', () => {
  const rng = new Rng(316);
  const st = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed: 316, rng });
  st.relics = ['relic_bellows'];
  const s1 = makeCard('sword_strike');
  const m1 = makeCard('summon_wally');
  const c1 = makeCard('curse_obsession');
  const st1 = makeCard('status_burn');
  st.drawPile = [s1, m1, c1, st1];
  startBattle(data, st, rng, newTracker());
  assert.equal(s1.upgraded, true);
  assert.equal(m1.upgraded, false, '风箱不应升级随从牌');
  assert.equal(c1.upgraded, false, '风箱不应升级诅咒牌');
  assert.equal(st1.upgraded, false, '风箱不应升级状态牌');

  const st2 = mkBattle(317).state;
  const s2 = makeCard('sword_guard');
  const m2 = makeCard('summon_wally');
  const c2 = makeCard('curse_obsession');
  const st3 = makeCard('status_burn');
  st2.hand = [s2, m2, c2, st3];
  st2.drawPile = [];
  st2.discardPile = [];
  executeOne({ data, state: st2, rng: new Rng(317), self: st2.player, cardTarget: null, source: 'card', tracker: newTracker() }, { op: 'upgrade_all_cards' }, 0);
  assert.equal(s2.upgraded, true);
  assert.equal(m2.upgraded, false, '神化不应升级随从牌');
  assert.equal(c2.upgraded, false, '神化不应升级诅咒牌');
  assert.equal(st3.upgraded, false, '神化不应升级状态牌');
});

test('毒体+：2 层毒体在中毒敌人死亡时向其他敌人扩散 2 倍中毒层数', () => {
  const rng = new Rng(318);
  const state = createBattle(data, { classId: 'alchemy', enemyIds: ['act1_ooze_small', 'act1_ooze_small'], seed: 318, rng });
  const tracker = newTracker();
  startBattle(data, state, rng, tracker);
  state.energy = 20;
  const tox = makeCard('alchemy_toxinbody', true);
  state.hand = [tox];
  playCard(data, state, rng, tox, null, tracker);
  assert.equal(getStatus(state.player, 'poison_death_spread'), 2);

  const [e0, e1] = state.enemies;
  e0!.hp = 1;
  e0!.statuses.set('poison', 4);
  e1!.hp = 50;
  e1!.statuses.delete('poison');
  const atk = makeCard('alchemy_toss');
  state.hand = [atk];
  playCard(data, state, rng, atk, e0!, tracker);
  assert.equal(getStatus(e1!, 'poison'), 8, '4 层中毒 × 2 倍应扩散 8 层');
});

test('全卡库升级完整性与描述一致性断言', () => {
  for (const c of data.cards.values()) {
    if (c.type === 'status' || c.type === 'curse' || c.type === 'minion' || c.unplayable) continue;
    assert.ok(c.upgrade, `${c.id} 必须有 upgrade 定义`);
    const desc = data.i18n[c.desc_key];
    const descUp = data.i18n[`${c.desc_key}_upgraded`];
    assert.ok(descUp, `${c.id} 缺少 desc_upgraded 文案`);
    const u = c.upgrade!;
    const pureCostChange = u.cost !== undefined && u.cost !== c.cost
      && (!u.effects || JSON.stringify(u.effects) === JSON.stringify(c.effects))
      && (u.keywords === undefined || JSON.stringify(u.keywords) === JSON.stringify(c.keywords ?? []));
    if (!pureCostChange) {
      assert.notEqual(descUp, desc, `${c.id} 非纯降费升级的描述不能与基础相同`);
    }
  }
});
