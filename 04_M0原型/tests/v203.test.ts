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

test('巨符：有召唤物时伤害为 0，无召唤物时造成 24 点伤害', () => {
  const { state, rng, tracker } = mkBattle('talisman', 201);
  const enemy = state.enemies[0]!;
  enemy.hp = 100;
  state.energy = 10;
  state.summons.push(makeSummon(data, 'summon_wally'));
  const c1 = makeCard('talisman_bigseal');
  state.hand = [c1];
  playCard(data, state, rng, c1, enemy, tracker);
  assert.equal(enemy.hp, 100, '有召唤物时巨符不应造成伤害');

  state.summons = [];
  const c2 = makeCard('talisman_bigseal');
  state.hand = [c2];
  playCard(data, state, rng, c2, enemy, tracker);
  assert.equal(enemy.hp, 76, '无召唤物时巨符应造成 24 点伤害');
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

  // 机械蹦蹦兔：第 1 张 1/1，第 2 张 3/3
  const b1 = makeCard('summon_mech_bunny');
  const b2 = makeCard('summon_mech_bunny');
  state.hand = [b1, b2];
  playCard(data, state, rng, b1, null, tracker);
  playCard(data, state, rng, b2, null, tracker);
  const bunnies = state.summons.filter((s) => s.defId === 'summon_mech_bunny');
  assert.equal(bunnies[0]!.atk, 1);
  assert.equal(bunnies[1]!.atk, 3);
  assert.equal(bunnies[1]!.hp, 3);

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
