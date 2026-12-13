// v203 回归：7 处 Bug 修复验证
// 1) 巨符无召唤物条件  2) 撞山/巨石压顶 block_at_least  3) 不死身复活生效
// 4) 敌人打随从走 applyDamage（金身/复活/死歌）  5) 机械随从设定对齐
// 6) PvP 手牌费用显示 costOverride/turnCost  7) PvP 非当前回合认输判负方正确
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, makeCard, makeSummon, addStatus, getStatus } from '../src/core/state.ts';
import { startBattle, startPlayerTurn, enemyTurn, newTracker } from '../src/core/engine.ts';
import { playCard } from '../src/core/effects.ts';
import { createPvpBattle, applyAction, toView } from '../src/pvp/battle.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

function mkBattle(classId = 'sword', seed = 101) {
  const rng = new Rng(seed);
  const state = createBattle(data, { classId, enemyIds: ['act1_ooze'], seed, rng, reviveAllowed: false });
  const tracker = newTracker();
  startBattle(data, state, rng, tracker);
  return { state, rng, tracker };
}

test('巨符：有符时引爆造成 28 点伤害，无符时造成 14 点伤害', () => {
  const { state, rng, tracker } = mkBattle('talisman', 201);
  const enemy = state.enemies[0]!;
  enemy.hp = 100;
  state.energy = 10;
  state.summons = [makeSummon(data, 'summon_frost_rune')];
  const c1 = makeCard('talisman_bigseal');
  state.hand = [c1];
  playCard(data, state, rng, c1, enemy, tracker);
  assert.equal(state.summons.filter((s) => s.kind === 'rune').length, 0, '巨符应引爆场上的符');
  assert.equal(enemy.hp, 72, '有符时巨符引爆应造成 28 点伤害');

  state.summons = [];
  const c2 = makeCard('talisman_bigseal');
  state.hand = [c2];
  playCard(data, state, rng, c2, enemy, tracker);
  assert.equal(enemy.hp, 58, '无符时巨符应造成 14 点保底伤害');
});

test('撞山：只要有 >=1 点格挡就造成 7 点伤害，无格挡造成 5 点', () => {
  const { state, rng, tracker } = mkBattle('body', 202);
  const enemy = state.enemies[0]!;
  enemy.hp = 100;
  state.energy = 10;
  state.player.block = 1;
  const c1 = makeCard('body_ram');
  state.hand = [c1];
  playCard(data, state, rng, c1, enemy, tracker);
  assert.equal(enemy.hp, 93, '有 1 点格挡时撞山应造成 7 点伤害');

  state.player.block = 0;
  const c2 = makeCard('body_ram');
  state.hand = [c2];
  playCard(data, state, rng, c2, enemy, tracker);
  assert.equal(enemy.hp, 88, '无格挡时撞山应造成 5 点伤害');
});

test('不死身：打出后挂 revive_once，致死时以 50% 生命复活', () => {
  const { state, rng, tracker } = mkBattle('body', 203);
  state.energy = 10;
  const undying = makeCard('body_undying');
  state.hand = [undying];
  const r = playCard(data, state, rng, undying, null, tracker);
  assert.equal(r.ok, true);
  assert.equal(getStatus(state.player, 'revive_once'), 50);

  state.player.hp = 1;
  state.player.block = 0;
  const selfHurt = makeCard('demon_bloodprice');
  state.hand = [selfHurt];
  playCard(data, state, rng, selfHurt, null, tracker);
  assert.equal(state.player.hp, Math.floor(state.player.maxHp * 0.5));
  assert.notEqual(state.phase, 'defeat');
});

test('敌人攻击嘲讽随从：触发金身抵消与死歌触发敌方中毒', () => {
  const { state, rng, tracker } = mkBattle('alchemy', 204);
  const enemy = state.enemies[0]!;
  enemy.hp = 50;
  // 清除丹修起始遗物开局给的毒，保证测试层数确定
  enemy.statuses.delete('poison');
  addStatus(enemy, 'poison', 6);
  // 强制敌人使用带伤害的招式
  const atkMove = data.enemies.get(enemy.defId)!.moves.find((m) => (m.damage ?? 0) > 0)!;
  enemy.nextMoveId = atkMove.id;

  const shield = makeSummon(data, 'summon_rusty_shield');
  shield.hp = 1;
  shield.maxHp = 1;
  state.summons = [shield];

  // 第一击被金身抵消（先结算敌方中毒 6 点，叹息之盾血量 +6 变成 7，然后敌人打它被金身抵消）
  enemyTurn(data, state, rng, tracker);
  assert.equal(shield.shieldUsed, true, '敌人攻击嘲讽随从应消耗金身');
  assert.equal(shield.hp, 7, '中毒触发后叹息之盾应加等量血量且金身抵消伤害');

  // 第二击直接击杀叹息之盾 → 死歌触发敌方中毒一次
  shield.hp = 1;
  addStatus(enemy, 'poison', 5);
  const hpBeforeDeathrattle = enemy.hp;
  enemy.nextMoveId = atkMove.id;
  enemyTurn(data, state, rng, tracker);
  // 回合开始毒掉一次 + 死歌再触发一次，合计应掉两次中毒伤害
  assert.ok(hpBeforeDeathrattle - enemy.hp >= 11, `死歌应额外触发中毒，实际掉血 ${hpBeforeDeathrattle - enemy.hp}`);
});

test('机械随从：阿尔法狗不给自己加身材；蹦蹦兔越用越大；马克999+战争机器每回合+12格挡', () => {
  const { state, rng, tracker } = mkBattle('sword', 205);
  state.energy = 20;
  const wally = makeSummon(data, 'summon_wally');
  state.summons = [wally];
  const alphaCard = makeCard('summon_alphago');
  state.hand = [alphaCard];
  playCard(data, state, rng, alphaCard, null, tracker);
  const alpha = state.summons.find((s) => s.defId === 'summon_alphago')!;
  assert.equal(alpha.atk, 4, '阿尔法狗战吼不应给自己加攻');
  assert.equal(wally.atk, 5, '阿尔法狗战吼应给其他机械 +4/+4');

  // 机械蹦蹦兔：第 1 张 2/2，第 2 张 4/4
  const b1 = makeCard('summon_mech_bunny');
  const b2 = makeCard('summon_mech_bunny');
  state.hand = [b1, b2];
  playCard(data, state, rng, b1, null, tracker);
  playCard(data, state, rng, b2, null, tracker);
  const bunnies = state.summons.filter((s) => s.defId === 'summon_mech_bunny');
  assert.equal(bunnies[0]!.atk, 2);
  assert.equal(bunnies[1]!.atk, 4);
  assert.equal(bunnies[1]!.hp, 4);

  // 马克999 + 战争机器在场 → 回合开始 +12 格挡
  state.summons = [makeSummon(data, 'summon_mark999'), makeSummon(data, 'summon_war_machine')];
  state.player.block = 0;
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(state.player.block, 12);
});

test('PvP：手牌视图费用反映 costOverride/turnCost，且非当前回合认输判认输方负', () => {
  const deck = Array.from({ length: 30 }, () => 'sword_strike');
  const pvp = createPvpBattle(data, {
    seed: 206,
    players: [
      { classId: 'sword', deckCardIds: deck, upgraded: false },
      { classId: 'sword', deckCardIds: deck, upgraded: false },
    ],
  });
  pvp.sides[0].state.hand[0]!.turnCost = 0;
  const v0 = toView(pvp, 0);
  assert.equal(v0.me.hand[0]!.cost, 0, 'PvP 视图应读取 turnCost');

  // 当前是 seat 0 的回合，seat 1 认输 → seat 0 胜
  assert.equal(pvp.active, 0);
  const r = applyAction(pvp, 1, { type: 'concede' });
  assert.equal(r.ok, true);
  assert.equal(pvp.phase, 'finished');
  assert.equal(pvp.winner, 0, 'seat 1 认输应判 seat 0 胜');
});

test('v1.3.5 五职业流派收口与严格 35 张同卡数校验', () => {
  for (const cls of ['sword', 'talisman', 'alchemy', 'body', 'demon']) {
    const cnt = [...data.cards.values()].filter((c) => c.class === cls).length;
    assert.equal(cnt, 35, `职业 ${cls} 卡牌数应严格为 35，实际 ${cnt}`);
  }

  // 1) 符修：祭符 + 缚灵引爆符触发力量与格挡
  {
    const { state, rng, tracker } = mkBattle('talisman', 301);
    const enemy = state.enemies[0]!;
    enemy.hp = 100;
    state.energy = 10;
    state.summons = [makeSummon(data, 'summon_frost_rune')];
    state.player.block = 0;
    const sac = makeCard('talisman_sacrifice_slot');
    const bind = makeCard('talisman_bind');
    state.hand = [sac, bind];
    playCard(data, state, rng, sac, null, tracker);
    playCard(data, state, rng, bind, null, tracker);
    assert.equal(getStatus(state.player, 'strength'), 1, '祭符引爆符后应 +1 力量');
    assert.equal(state.player.block, 9, '祭符(4) + 缚灵引爆符(5) 应累计 +9 格挡');
    assert.equal(getStatus(enemy, 'vulnerable'), 2, '缚灵引爆符后应上 2 层易伤');
  }

  // 2) 丹修：药王真经 + 提取（回血转伤 + 去减益抽牌）
  {
    const { state, rng, tracker } = mkBattle('alchemy', 302);
    const enemy = state.enemies[0]!;
    enemy.hp = 100;
    state.energy = 10;
    state.player.hp = 60;
    addStatus(state.player, 'weak', 1);
    const canon = makeCard('alchemy_canon');
    const ext = makeCard('alchemy_extract');
    state.hand = [canon, ext];
    playCard(data, state, rng, canon, null, tracker);
    playCard(data, state, rng, ext, null, tracker);
    assert.equal(getStatus(state.player, 'weak'), 0, '提取应移除 1 个减益');
    assert.equal(state.player.hp, 65, '提取(3) + 药王真经(+2) 应回复 5 点生命');
    assert.equal(enemy.hp, 95, '药王真经应将 5 点回血转为 5 点随机敌方伤害');
  }

  // 3) 剑修：蓄力斩（+6格挡 +10活力）与降维打击（首张攻击翻倍）
  {
    const { state, rng, tracker } = mkBattle('sword', 303);
    const enemy = state.enemies[0]!;
    enemy.hp = 100;
    state.energy = 10;
    state.player.block = 0;
    state.player.statuses.clear();
    const charge = makeCard('sword_charge');
    const ex1 = makeCard('sword_execute');
    const ex2 = makeCard('sword_execute');
    state.hand = [charge, ex1, ex2];
    playCard(data, state, rng, charge, null, tracker);
    assert.equal(state.player.block, 8, '蓄力斩应获得 8 点格挡');
    assert.equal(getStatus(state.player, 'vigor'), 6, '蓄力斩应挂 6 层活力');
    playCard(data, state, rng, ex1, enemy, tracker);
    assert.equal(enemy.hp, 100 - 26, '第 1 张降维打击(20) + 蓄力活力(6) = 26 伤');
    playCard(data, state, rng, ex2, enemy, tracker);
    assert.equal(enemy.hp, 100 - 26 - 10, '第 2 张降维打击不再翻倍，造成 10 伤');
  }

  // 4) 体修：苦修 + 万夫莫敌（荆棘转 AoE 伤害）
  {
    const { state, rng, tracker } = mkBattle('body', 304);
    const enemy = state.enemies[0]!;
    enemy.hp = 100;
    state.energy = 10;
    state.player.statuses.clear();
    const asc = makeCard('body_ascetic');
    const inv = makeCard('body_invincible');
    state.hand = [asc, inv];
    playCard(data, state, rng, asc, null, tracker);
    assert.equal(getStatus(state.player, 'thorns'), 3, '苦修应获得 3 层荆棘');
    assert.equal(enemy.hp, 94, '苦修应立刻造成 2×3=6 点伤害');
    playCard(data, state, rng, inv, null, tracker);
    startPlayerTurn(data, state, rng, tracker);
    assert.equal(enemy.hp, 94 - (3 + 3), '万夫莫敌回合开始应造成 3 + 3 点伤害');
  }

  // 5) 魔修：魔咒无诅咒塞弃牌堆/有诅咒回能 + 蚀命弃诅咒抽牌增伤
  {
    const { state, rng, tracker } = mkBattle('demon', 305);
    const enemy = state.enemies[0]!;
    enemy.hp = 100;
    state.energy = 5;
    state.drawPile = [makeCard('demon_claw'), makeCard('demon_claw'), makeCard('demon_claw'), makeCard('demon_claw')];
    state.discardPile = [];
    const cNo = makeCard('demon_curse');
    state.hand = [cNo];
    playCard(data, state, rng, cNo, null, tracker);
    assert.ok(state.discardPile.some((x) => x.defId === 'curse_obsession'), '手中无诅咒时魔咒应向弃牌堆加诅咒');

    state.hand = [makeCard('demon_curse'), makeCard('curse_obsession')];
    const e0 = state.energy;
    playCard(data, state, rng, state.hand[0]!, null, tracker);
    assert.equal(state.energy, e0 - 1 + 1, '手中有诅咒时魔咒应返还 1 点能量');

    state.hand = [makeCard('demon_erode'), makeCard('curse_obsession'), makeCard('curse_obsession')];
    const er = state.hand[0]!;
    playCard(data, state, rng, er, enemy, tracker);
    assert.equal(enemy.hp, 100 - 11 - 16, '蚀命弃掉 2 张诅咒应造成 11 + 16 点伤害');
    assert.equal(state.hand.length, 2, '蚀命弃掉 2 张诅咒后应抽回 2 张牌');
  }
});
