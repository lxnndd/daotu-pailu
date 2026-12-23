// v35 遗物忠实化回归测试：常驻被动 / 负面半句 / 常驻攻击加成 / 首次触发类机制。
//
// 为什么需要它：这一批遗物全部是「描述里写着效果、但引擎里从没实现过」的条目
// （打击木偶 +3 伤害、灵体外质禁金币、坚固钳子保留格挡……）。
// 只改数据不改引擎的话，卡面会写着「忠实」而实际毫无作用 —— 比标「近似」更糟。
// 所以每条新机制都用「真打一场」的方式钉死。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, gainGold, grantPotion, restHeal, restCook, pendingCardRewardCount, takeCardRewardPick, takePackChoice, rollCardRewardChoices, resolveRemove, finishBattle, rerollReward, sacrificeReward, applyEventOption, resolveEventBattle, takeRelicChoice } from '../src/core/run.ts';
import { createBattle, makeCard, getStatus, drawCards } from '../src/core/state.ts';
import { startBattle, startPlayerTurn, endPlayerTurn, enemyTurn, newTracker } from '../src/core/engine.ts';
import { playCard, executeOne, choosePendingCard, pickFromHand, finishAnyDiscard, usePotionInBattle } from '../src/core/effects.ts';
import { applyRunEnchants } from '../src/sim/bot.ts';
import { applyDamage } from '../src/core/damage.ts';

const data = loadGameData();

function openBattle(relics: string[], seed = 20260201) {
  const rng = new Rng(seed);
  const run = createRun(data, { classId: 'sword', seed, ascension: 0, rng });
  const state = createBattle(data, {
    classId: 'sword',
    enemyIds: ['act1_ooze'],
    seed,
    rng,
    ascension: run.mods,
    reviveAllowed: true,
  } as never);
  state.relics = [...relics];
  startBattle(data, state, rng, newTracker());
  return { state, run, rng, tracker: newTracker() };
}

/** 打出一张牌，返回对敌人的实际伤害 */
function hitWith(state: any, rng: Rng, tracker: any, cardId: string, upgraded = false): number {
  const card = makeCard(cardId, upgraded);
  state.hand = [card];
  state.energy = 99;
  const enemy = state.enemies[0]!;
  const before = enemy.hp;
  playCard(data, state, rng, card, enemy, tracker);
  return before - enemy.hp;
}

test('打击木偶：打击类牌额外 +3 伤害', () => {
  const plain = openBattle([]);
  const dmg0 = hitWith(plain.state, plain.rng, plain.tracker, 'sword_strike');
  const buffed = openBattle(['relic_strike_dummy']);
  const dmg1 = hitWith(buffed.state, buffed.rng, buffed.tracker, 'sword_strike');
  assert.equal(dmg1 - dmg0, 3, `打击木偶应 +3 伤害（无遗物 ${dmg0}，有遗物 ${dmg1}）`);
});

test('打击木偶？？？：打击类牌额外 +1 伤害', () => {
  const plain = openBattle([]);
  const dmg0 = hitWith(plain.state, plain.rng, plain.tracker, 'sword_strike');
  const buffed = openBattle(['relic_strike_dummy_fake']);
  const dmg1 = hitWith(buffed.state, buffed.rng, buffed.tracker, 'sword_strike');
  assert.equal(dmg1 - dmg0, 1, `打击木偶？？？应 +1 伤害（无遗物 ${dmg0}，有遗物 ${dmg1}）`);
});

test('微型大炮：已升级的攻击牌额外 +3 伤害', () => {
  const plain = openBattle([]);
  const dmg0 = hitWith(plain.state, plain.rng, plain.tracker, 'sword_strike', true);
  const buffed = openBattle(['relic_miniature_cannon']);
  const dmg1 = hitWith(buffed.state, buffed.rng, buffed.tracker, 'sword_strike', true);
  assert.equal(dmg1 - dmg0, 3, `微型大炮应 +3 伤害（无遗物 ${dmg0}，有遗物 ${dmg1}）`);
});

test('异蛇头骨：对敌人施加中毒时额外 +1 层', () => {
  for (const [relics, want] of [[[], 3], [['relic_snecko_skull'], 4]] as const) {
    const { state, rng } = openBattle([...relics]);
    const enemy = state.enemies[0]!;
    const ctx = {
      data, state, rng, self: state.player, cardTarget: enemy,
      source: 'card' as const, cardId: 'sword_strike', tracker: newTracker(),
    };
    executeOne(ctx as never, { op: 'apply_status', status: 'poison', stacks: 3, target: 'target' }, 0);
    assert.equal(enemy.statuses.get('poison') ?? 0, want, `遗物 ${relics.join(',')} 下应为 ${want} 层`);
  }
});

test('圆顶礼帽：金币获取 +25%', () => {
  const rng = new Rng(1);
  const run = createRun(data, { classId: 'sword', seed: 1, ascension: 0, rng });
  const before = run.gold;
  assert.equal(gainGold(data, run, 100), 100, '没有遗物时应原样获得 100');
  run.relics.push('relic_bowler_hat');
  assert.equal(gainGold(data, run, 100), 125, '圆顶礼帽应让 100 金币变 125');
  assert.equal(run.gold, before + 225);
});

test('灵体外质：不能再获得金币', () => {
  const rng = new Rng(1);
  const run = createRun(data, { classId: 'sword', seed: 1, ascension: 0, rng });
  run.relics.push('relic_ectoplasm');
  const before = run.gold;
  assert.equal(gainGold(data, run, 50), 0);
  assert.equal(run.gold, before);
});

test('添水：不能再获得药水', () => {
  const rng = new Rng(1);
  const run = createRun(data, { classId: 'sword', seed: 1, ascension: 0, rng });
  run.potions = [];
  assert.ok(grantPotion(data, run, rng), '没有添水时应能获得药水');
  run.potions = [];
  run.relics.push('relic_sozu');
  assert.equal(grantPotion(data, run, rng), null, '添水后不能再获得药水');
});

test('皇家枕头：休息时额外回复 15 点生命', () => {
  const rng = new Rng(1);
  const run = createRun(data, { classId: 'sword', seed: 1, ascension: 0, rng });
  run.hp = 10;
  const healed0 = restHeal(data, run);
  const run2 = createRun(data, { classId: 'sword', seed: 1, ascension: 0, rng: new Rng(2) });
  run2.hp = 10;
  run2.relics.push('relic_regal_pillow');
  const healed1 = restHeal(data, run2);
  assert.equal(healed1 - healed0, 15, `皇家枕头应额外回 15（无 ${healed0}，有 ${healed1}）`);
});

test('坚固钳子：最多 10 点格挡跨回合保留', () => {
  const { state, rng } = openBattle(['relic_sturdy_clamp']);
  state.player.block = 25;
  startPlayerTurn(data, state, rng, newTracker());
  assert.equal(state.player.block, 10, `坚固钳子应保留 10 点格挡，实际 ${state.player.block}`);
});

test('冰淇淋：能量跨回合保留', () => {
  const { state, rng } = openBattle(['relic_ice_cream']);
  state.energy = 2; // 本回合结束时剩余 2 点能量
  endPlayerTurn(data, state, rng, newTracker());
  startPlayerTurn(data, state, rng, newTracker());
  assert.ok(state.energy >= 2, `冰淇淋应让下回合至少继承 2 点能量，实际 ${state.energy}`);
});

test('天鹅绒颈圈：每回合最多打出 6 张牌', () => {
  const { state, rng } = openBattle(['relic_velvet_choker']);
  assert.equal(state.cardPlayLimit, 6, `天鹅绒颈圈应把出牌上限设为 6，实际 ${state.cardPlayLimit}`);
  state.energy = 99;
  state.cardsPlayedThisTurn = 6;
  const card = makeCard('sword_strike');
  state.hand = [card];
  const r = playCard(data, state, rng, card, state.enemies[0]!, newTracker());
  assert.equal(r.ok, false, '超过出牌上限后应拒绝出牌');
});

test('骇人头盔：打出耗能 ≥2 的牌获得 4 点格挡', () => {
  const { state, rng } = openBattle(['relic_intimidating_helmet']);
  const card = makeCard('sword_strike');
  card.costOverride = 2; // 强行让这张牌耗能 2
  state.hand = [card];
  state.energy = 99;
  state.player.block = 0;
  playCard(data, state, rng, card, state.enemies[0]!, newTracker());
  assert.ok(state.player.block >= 4, `应获得至少 4 点格挡，实际 ${state.player.block}`);
});

test('遗物描述不再出现「近似：忠实：」双重前缀', () => {
  for (const r of data.relics.values()) {
    assert.ok(
      !String(r.zh_desc).includes('近似：忠实'),
      `遗物 ${r.id} 的描述仍有双重前缀：${r.zh_desc}`,
    );
  }
});

test('已有忠实遗物数量不低于 150（防止回退）', () => {
  const faithful = [...data.relics.values()].filter((r) => !r.note || String(r.note).startsWith('忠实'));
  assert.ok(faithful.length >= 150, `忠实遗物 ${faithful.length} 件，低于 150 说明数据回退`);
});

test('赤牛：本场第一张攻击牌额外 +8 伤害', () => {
  const plain = openBattle([]);
  const dmg0 = hitWith(plain.state, plain.rng, plain.tracker, 'sword_strike');
  const buffed = openBattle(['relic_akabeko']);
  const dmg1 = hitWith(buffed.state, buffed.rng, buffed.tracker, 'sword_strike');
  assert.equal(dmg1 - dmg0, 8, `赤牛首张攻击应 +8（无 ${dmg0}，有 ${dmg1}）`);
});

test('腰带扣：没有药水时格挡 +2', () => {
  const plain = openBattle([]);
  const card0 = makeCard('sword_guard');
  plain.state.hand = [card0];
  plain.state.energy = 99;
  plain.state.player.block = 0;
  playCard(data, plain.state, plain.rng, card0, null, newTracker());
  const block0 = plain.state.player.block;

  const buffed = openBattle(['relic_belt_buckle']);
  buffed.state.potions = new Set();
  const card1 = makeCard('sword_guard');
  buffed.state.hand = [card1];
  buffed.state.energy = 99;
  buffed.state.player.block = 0;
  playCard(data, buffed.state, buffed.rng, card1, null, newTracker());
  assert.equal(buffed.state.player.block - block0, 2, `腰带扣应 +2 格挡（无 ${block0}，有 ${buffed.state.player.block}）`);
});

test('投斧：本场第一张牌额外结算一次', () => {
  const plain = openBattle([]);
  const dmg0 = hitWith(plain.state, plain.rng, plain.tracker, 'sword_strike');
  const buffed = openBattle(['relic_throwing_axe']);
  const dmg1 = hitWith(buffed.state, buffed.rng, buffed.tracker, 'sword_strike');
  assert.equal(dmg1, dmg0 * 2, `投斧应让首张牌结算两次（无 ${dmg0}，有 ${dmg1}）`);
});

test('古茶具套装：休息后的下一场战斗 +2 能量', () => {
  const rng = new Rng(20260301);
  const run = createRun(data, { classId: 'sword', seed: 20260301, ascension: 0, rng });
  const state = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 20260301, rng, ascension: run.mods, reviveAllowed: true,
  } as never);
  state.relics = ['relic_venerable_tea_set'];
  (state as { __afterRest?: boolean }).__afterRest = true;
  startBattle(data, state, rng, newTracker());
  // 第 1 回合的起始能量 = 法力曲线起点（3）+ 茶的 2
  assert.ok(state.energy >= 5, `休息后首回合应有至少 5 点能量，实际 ${state.energy}`);
});

test('卡牌奖励队列：挂起三组候选，逐组选 1 张加入牌组', () => {
  const rng = new Rng(20260401);
  const run = createRun(data, { classId: 'sword', seed: 20260401, ascension: 0, rng });
  const before = run.deck.length;
  run.pendingCardRewards = [
    { choices: ['sword_strike', 'sword_guard', 'sword_thrust'] },
    { choices: ['sword_strike', 'sword_guard'] },
  ];
  assert.equal(pendingCardRewardCount(run), 2);
  assert.equal(takeCardRewardPick(data, run, 'sword_guard'), true);
  assert.equal(run.deck.length, before + 1);
  assert.equal(pendingCardRewardCount(run), 1);
  assert.equal(takeCardRewardPick(data, run, 'sword_strike'), true);
  assert.equal(pendingCardRewardCount(run), 0);
  // 队列空后再选应失败
  assert.equal(takeCardRewardPick(data, run, 'sword_strike'), false);
});

test('卷轴箱：两包各 3 张，选一包整包加入牌组', () => {
  const rng = new Rng(20260403);
  const run = createRun(data, { classId: 'sword', seed: 20260403, ascension: 0, rng });
  run.pendingPacks = {
    packs: [
      ['sword_strike', 'sword_guard', 'sword_thrust'],
      ['sword_breath', 'sword_heart', 'sword_dragon'],
    ],
  };
  const before = run.deck.length;
  const got = takePackChoice(data, run, 1);
  assert.deepEqual(got, ['sword_breath', 'sword_heart', 'sword_dragon']);
  assert.equal(run.deck.length, before + 3, '整包 3 张都进牌组');
  assert.equal(run.pendingPacks, null, '选完清空待办');
  // 清空后再选不报错、不加牌
  const after = run.deck.length;
  assert.deepEqual(takePackChoice(data, run, 0), []);
  assert.equal(run.deck.length, after);
});

test('rollCardRewardChoices：稀有度过滤与候选去重', () => {
  const rng = new Rng(20260402);
  const run = createRun(data, { classId: 'sword', seed: 20260402, ascension: 0, rng });
  const rare = rollCardRewardChoices(data, run, rng, 'rare', 3);
  assert.ok(rare.length >= 1, '稀有奖励候选不应为空');
  for (const id of rare) assert.equal(data.cards.get(id)?.rarity, 'rare', `候选 ${id} 应为稀有`);
  assert.equal(new Set(rare).size, rare.length, '候选不应重复');
  const colorless = rollCardRewardChoices(data, run, rng, 'colorless', 3);
  for (const id of colorless) assert.equal(data.cards.get(id)?.class, 'neutral', `候选 ${id} 应为无色/中立`);
});

test('佩尔之牙：移除的牌在战斗结束后返还 1 张（已升级）', () => {
  const rng = new Rng(20260501);
  const run = createRun(data, { classId: 'sword', seed: 20260501, ascension: 0, rng });
  run.relics.push('relic_paels_tooth');
  const deckBefore = run.deck.length;
  run.pendingChoice = { kind: 'remove', count: 1, source: 'paels_tooth' } as never;
  assert.equal(resolveRemove(data, run, 'sword_strike'), true, '应能移除一张剑击');
  assert.equal(run.deck.length, deckBefore - 1);
  assert.deepEqual(run.flags?.paelsToothRemoved, ['sword_strike']);
  run.currentType = 'battle';
  finishBattle(data, run, rng, true, run.hp);
  assert.equal(run.deck.length, deckBefore, '战斗结束后应返还 1 张');
  assert.ok(run.upgraded.includes('sword_strike'), '返还的牌应为已升级');
});

test('玩具盒：每 3 场战斗融化一件蜡制遗物', () => {
  const rng = new Rng(20260502);
  const run = createRun(data, { classId: 'sword', seed: 20260502, ascension: 0, rng });
  run.flags = run.flags ?? {};
  run.flags.waxRelicIds = ['relic_anchor', 'relic_vajra'];
  run.relics.push('relic_anchor', 'relic_vajra');
  run.currentType = 'battle';
  finishBattle(data, run, rng, true, run.hp); // 第 1 场：不融化
  assert.equal((run.flags.waxRelicIds as string[]).length, 2);
  finishBattle(data, run, rng, true, run.hp); // 第 2 场：不融化
  finishBattle(data, run, rng, true, run.hp); // 第 3 场：融化最左一件
  assert.equal((run.flags.waxRelicIds as string[]).length, 1, '第 3 场应融化一件');
  assert.ok(!run.relics.includes('relic_anchor'), '最左一件（锚）应被移除');
  assert.ok(run.relics.includes('relic_vajra'));
});

test('工具箱：战斗内从 3 张无色牌里选 1 张加入手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'relic' as const, tracker };
  executeOne(ctx as never, { op: 'card_choose', kind: 'colorless', count: 3 }, 0);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length >= 2, '应挂起候选牌');
  for (const id of pc!.choices) assert.equal(data.cards.get(id)?.class, 'neutral', `候选 ${id} 应为无色/中立`);
  // 待选时不能出牌
  const card = makeCard('sword_strike');
  state.hand = [card];
  state.energy = 99;
  const blocked = playCard(data, state, rng, card, state.enemies[0]!, tracker);
  assert.equal(blocked.ok, false, '有候选待选时不能出牌');
  // 选第一张
  const handBefore = state.hand.length;
  assert.equal(choosePendingCard(data, state, rng, pc!.choices[0]!), true);
  assert.equal(state.pendingCardChoose, null);
  assert.equal(state.hand.length, handBefore + 1);
});

test('黄金印：回合开始花 5 金币换 1 能量，战斗结束回写金币', () => {
  const rng = new Rng(20260503);
  const run = createRun(data, { classId: 'sword', seed: 20260503, ascension: 0, rng });
  const state = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 20260503, rng, ascension: run.mods, reviveAllowed: true,
  } as never);
  state.relics = ['relic_seal_of_gold'];
  state.gold = 10;
  startBattle(data, state, rng, newTracker());
  // 第 1 回合：能量 3 + 黄金印换的 1
  assert.equal(state.gold, 5, `应扣掉 5 金币，实际 ${state.gold}`);
  assert.ok(state.energy >= 4, `应多获得 1 点能量，实际 ${state.energy}`);
  // 金币回写（回写发生在战斗奖励金币之前，所以最终 run.gold = 5 + 战斗奖励）
  run.currentType = 'battle';
  finishBattle(data, run, rng, true, run.hp, state.gold);
  assert.ok(run.gold >= 5, `战斗内剩余金币应回写到 run（实际 ${run.gold}）`);
});

test('持久附魔：run.enchants 挂到战斗实例上并吃到加伤', () => {
  const plain = openBattle([]);
  const dmg0 = hitWith(plain.state, plain.rng, plain.tracker, 'sword_strike');

  const buffed = openBattle([]);
  applyRunEnchants(buffed.state, [{ id: 'sword_strike', type: 'sharp', value: 3 }]);
  const all = [...buffed.state.hand, ...buffed.state.drawPile, ...buffed.state.discardPile];
  const inst = all.find((c) => c.enchant);
  assert.ok(inst, '应有一张牌获得附魔');
  assert.equal(inst!.defId, 'sword_strike', '附魔应挂到剑击上');
  assert.equal(inst!.enchant?.type, 'sharp', '附魔类型应为锋利');
  // 用这张已附魔的实例直接打出
  buffed.state.hand = [inst!];
  buffed.state.energy = 99;
  const enemy = buffed.state.enemies[0]!;
  const before = enemy.hp;
  playCard(data, buffed.state, buffed.rng, inst!, enemy, newTracker());
  const dmg1 = before - enemy.hp;
  assert.equal(dmg1 - dmg0, 3, `锋利 3 应 +3 伤害（无 ${dmg0}，有 ${dmg1}）`);
});

test('选择悖论：选中的牌带「保留」，回合结束不弃', () => {
  const { state, rng, tracker } = openBattle([]);
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'relic' as const, tracker };
  executeOne(ctx as never, { op: 'card_choose', kind: 'any', count: 5, retain: true }, 0);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length >= 2, '应挂起 5 张候选');
  assert.equal(pc!.retain, true, '待选应带保留标记');
  assert.equal(choosePendingCard(data, state, rng, pc!.choices[0]!), true);
  const picked = state.hand.find((c) => c.retain);
  assert.ok(picked, '选中的牌应带保留标记');
  // 只留这张，结束回合后它仍在手中
  state.hand = [picked!];
  endPlayerTurn(data, state, rng, newTracker());
  assert.ok(state.hand.some((c) => c.uid === picked!.uid), '保留牌应留在手中');
});

test('烦人机关盒：随机 1 张牌加入手牌且仅本回合免费', () => {
  const { state, rng, tracker } = openBattle([]);
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'relic' as const, tracker };
  const before = state.hand.length;
  executeOne(ctx as never, { op: 'add_random_card', count: 1, to: 'hand', freeTurn: true }, 0);
  assert.equal(state.hand.length, before + 1);
  const added = state.hand[state.hand.length - 1]!;
  assert.equal(added.freeThisTurn, true, '新牌应标记「本回合免费」');
  assert.equal(added.turnCost, 0, '新牌本回合费用应为 0');
});

test('浮木：每场卡牌奖励可重掷 1 次', () => {
  const rng = new Rng(20260601);
  const run = createRun(data, { classId: 'sword', seed: 20260601, ascension: 0, rng });
  run.relics.push('relic_driftwood');
  run.currentType = 'battle';
  finishBattle(data, run, rng, true, run.hp);
  assert.equal(Number(run.flags?.driftwoodRerolls ?? 0), 1, '战斗胜利后应有 1 次重掷');
  assert.equal(rerollReward(data, run, rng), true, '第一次重掷应成功');
  assert.equal(Number(run.flags?.driftwoodRerolls ?? 0), 0, '重掷后次数应耗尽');
  assert.equal(rerollReward(data, run, rng), false, '次数耗尽后不能再重掷');
});

test('佩尔之眼：空过回合消耗手牌并获得额外回合', () => {
  const { state, rng } = openBattle(['relic_paels_eye']);
  const hp0 = state.player.hp;
  const enemyHp = state.enemies[0]!.hp;
  const handCount = state.hand.length;
  const exhaust0 = state.exhaustPile.length;
  assert.ok(handCount > 0, '起手应有牌');
  state.energy = 0; // 不出牌
  endPlayerTurn(data, state, rng, newTracker());
  assert.equal(state.turn, 2, `应获得额外回合（回合数应变 2，实际 ${state.turn}）`);
  assert.equal(state.exhaustPile.length, exhaust0 + handCount, '空过时应消耗全部手牌');
  assert.equal(state.player.hp, hp0, '额外回合不应让敌人行动');
  assert.equal(state.enemies[0]!.hp, enemyHp, '敌人血量不应变化');
});

test('赌博筹码：弃任意张牌后抽等量', () => {
  const { state, rng, tracker } = openBattle([]);
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'relic' as const, tracker };
  executeOne(ctx as never, { op: 'discard_any_draw' }, 0);
  assert.ok(state.pendingPick && (state.pendingPick.anyDiscard ?? 0) > 0, '应挂起「弃任意张」待办');
  const victim = state.hand[0]!;
  assert.equal(pickFromHand(data, state, rng, victim), 'discard', '应能弃掉一张');
  assert.equal(state.pendingPick!.drawAfter, 1, '应记录已弃 1 张');
  assert.equal(finishAnyDiscard(data, state, rng), true, '完成后应结算');
  assert.equal(state.pendingPick, null, '待办应清空');
  assert.ok(state.discardPile.some((c) => c.uid === victim.uid), '被弃的牌应进弃牌堆');
});

test('佩尔的士兵：就绪时下一张牌格挡翻倍，然后休眠', () => {
  const { state, rng, tracker } = openBattle(['relic_paels_legion']);
  // 第一张防御牌：格挡翻倍
  const g1 = makeCard('sword_guard');
  state.hand = [g1];
  state.energy = 99;
  state.player.block = 0;
  playCard(data, state, rng, g1, null, tracker);
  const b1 = state.player.block;
  // 第二张防御牌：休眠中，不翻倍
  const g2 = makeCard('sword_guard');
  state.hand = [g2];
  state.player.block = 0;
  playCard(data, state, rng, g2, null, tracker);
  const b2 = state.player.block;
  assert.equal(b1, b2 * 2, `就绪时应翻倍（第一张 ${b1}，第二张 ${b2}）`);
  assert.equal(state.legionReady, false, '翻倍后应休眠');
  assert.equal(state.legionSleep, 2, '休眠应为 2 回合');
});

test('佩尔之翼：献祭 2 次卡牌奖励换 1 件遗物', () => {
  const rng = new Rng(20260701);
  const run = createRun(data, { classId: 'sword', seed: 20260701, ascension: 0, rng });
  run.relics.push('relic_paels_wing');
  run.rewardChoices = ['sword_strike'];
  assert.equal(sacrificeReward(data, run, rng), true, '第 1 次献祭应成功');
  assert.equal(run.rewardChoices.length, 0, '献祭后本次奖励清空');
  assert.equal(Number(run.flags?.paelsWing ?? 0), 1, '应记录 1 次献祭');
  const relics0 = run.relics.length;
  run.rewardChoices = ['sword_guard'];
  assert.equal(sacrificeReward(data, run, rng), true, '第 2 次献祭应成功');
  assert.equal(Number(run.flags?.paelsWing ?? 0), 0, '满 2 次后计数归零');
  assert.ok(run.relics.length > relics0, '第 2 次献祭应获得 1 件遗物');
});

test('切肉刀：休息烹饪删除 2 张牌并 +5 最大生命', () => {
  const rng = new Rng(20260801);
  const run = createRun(data, { classId: 'sword', seed: 20260801, ascension: 0, rng });
  run.relics.push('relic_meat_cleaver');
  const hp0 = run.maxHp;
  const deck0 = run.deck.length;
  assert.equal(restCook(data, run), true, '应挂起烹饪待办（删除 2 张）');
  assert.equal(Number(run.flags?.cookRemaining), 2, '应记录需删除 2 张');
  assert.equal(resolveRemove(data, run, 'sword_strike'), true, '第 1 张应能删除');
  assert.equal(run.maxHp, hp0, '只删 1 张时还不加最大生命');
  assert.equal(resolveRemove(data, run, 'sword_guard'), true, '第 2 张应能删除');
  assert.equal(run.maxHp, hp0 + 5, '删满 2 张后 +5 最大生命');
  assert.equal(Number(run.flags?.cookRemaining), 0, '烹饪计数应清零');
  assert.equal(run.deck.length, deck0 - 2);
});

// ─────────── v48 造牌批：新增 special 牌 / 无相状态 / 遗物指向 ───────────
test('造牌批：神化升级本场所有牌', () => {
  const { state, rng, tracker } = openBattle([]);
  state.hand = [makeCard('sword_strike'), makeCard('sword_guard')];
  state.drawPile = [makeCard('sword_thrust')];
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'card' as const, tracker };
  executeOne(ctx as never, { op: 'upgrade_all_cards' }, 0);
  assert.ok(state.hand.every((c) => c.upgraded), '手牌应全部升级');
  assert.ok(state.drawPile.every((c) => c.upgraded), '抽牌堆应全部升级');
});

// v57：忍术卷轴/小刀/螺线飞镖已按用户决定删除，对应测试一并移除。

test('造牌批：无相把受到的伤害降为 1', () => {
  const { state, rng, tracker } = openBattle([]);
  const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'card' as const, tracker };
  executeOne(ctx as never, { op: 'apply_status', status: 'intangible', stacks: 1, target: 'self' }, 0);
  assert.equal(getStatus(state.player, 'intangible'), 1);
  const hp0 = state.player.hp;
  executeOne(ctx as never, { op: 'lose_hp', amount: 20, target: 'self', ignore_block: true }, 0);
  assert.equal(state.player.hp, hp0 - 1, '无相状态下 20 点伤害应降为 1');
});

test('造牌批：放松给格挡并在下回合多抽 2 张', () => {
  const { state, rng, tracker } = openBattle([]);
  const relax = makeCard('special_relax');
  state.hand = [relax];
  state.energy = 99;
  playCard(data, state, rng, relax, null, tracker);
  assert.ok(state.player.block >= 15, '放松应给 15 格挡');
  assert.equal(state.nextTurnDrawBonus, 2, '应记录下回合多抽 2 张');
});

test('造牌批：遗物映射指向新牌（珠宝盒→神化 / 尘封魔典→先古牌池）', () => {
  assert.equal(data.relics.get('relic_jewelry_box')?.effects[0]?.card_id, 'special_apotheosis');
  assert.ok(data.cards.has('special_apotheosis'));
  // v56：忍术卷轴已按用户决定删除（小刀伤害问题无法复现）
  assert.equal(data.relics.get('relic_ninja_scroll'), undefined);
  const tome = data.relics.get('relic_dusty_tome')?.effects[0];
  assert.ok(Array.isArray(tome?.card_ids) && (tome!.card_ids as string[]).length === 4, '尘封魔典应从 4 张先古牌中随机');
});

// ─────────── v50 用户口径修正：眩晕 / 切肉刀 / 龙涎香 / 遗物描述 ───────────
test('眩晕状态：被眩晕的敌人跳过下回合行动', () => {
  const { state, rng } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.statuses.set('stun', 1);
  const hp0 = state.player.hp;
  enemyTurn(data, state, rng, newTracker());
  assert.equal(state.player.hp, hp0, '眩晕敌人不应造成伤害');
  assert.equal(enemy.statuses.get('stun') ?? 0, 0, '眩晕层数应被消耗');
});

test('龙涎香：回复 50% 最大生命并请求额外回合', () => {
  const { state, rng } = openBattle([]);
  state.player.hp = 10;
  const res = usePotionInBattle(data, state, rng, 'potion_ambergris', newTracker());
  assert.equal(res.ok, true, '药水应可使用');
  assert.ok(state.player.hp >= Math.ceil(state.player.maxHp * 0.5), `应回复到 50% 最大生命，实际 ${state.player.hp}`);
  assert.equal(state.pendingExtraTurn, true, '应请求额外回合');
});

test('额外回合：结束回合后直接开新的玩家回合并清标记', () => {
  const { state, rng } = openBattle([]);
  state.pendingExtraTurn = true;
  const turn0 = state.turn;
  endPlayerTurn(data, state, rng, newTracker());
  assert.equal(state.pendingExtraTurn, false, '标记应被消费');
  assert.equal(state.turn, turn0 + 1, '应直接进入新的玩家回合');
});

test('遗物描述：所有遗物都有实际描述（不再只有名字）', () => {
  const missing: string[] = [];
  for (const r of data.relics.values()) {
    const desc = data.i18n[`relic.${r.id}.desc`];
    if (!desc || desc === r.zh) missing.push(r.id);
  }
  assert.deepEqual(missing, [], `以下遗物只有名字没有描述：${missing.slice(0, 8).join(', ')}`);
});

// ─────────── v58：官方附魔「迅捷 / 华彩」───────────
test('迅捷附魔：第一次打出时抽 X 张牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('sword_strike');
  c.enchant = { type: 'swift', value: 2 };
  state.hand = [c];
  state.drawPile = [makeCard('sword_guard'), makeCard('sword_guard'), makeCard('sword_guard')];
  state.energy = 99;
  const hand0 = state.hand.length;
  playCard(data, state, rng, c, state.enemies[0]!, tracker);
  assert.equal(state.hand.length, hand0 - 1 + 2, '第一次打出应抽 2 张');
  assert.equal(c.swiftUsed, true, '应标记已触发');
});

test('华彩附魔：每场战斗可重放一次（伤害翻倍）', () => {
  const a = openBattle([]);
  const c = makeCard('sword_strike');
  c.enchant = { type: 'glam', value: 1 };
  a.state.hand = [c];
  a.state.energy = 99;
  const e1 = a.state.enemies[0]!;
  const hp1 = e1.hp;
  playCard(data, a.state, a.rng, c, e1, a.tracker);
  const dmg = hp1 - e1.hp;

  const b = openBattle([]);
  const c2 = makeCard('sword_strike');
  b.state.hand = [c2];
  b.state.energy = 99;
  const e2 = b.state.enemies[0]!;
  const hp2 = e2.hp;
  playCard(data, b.state, b.rng, c2, e2, b.tracker);
  assert.equal(dmg, (hp2 - e2.hp) * 2, `华彩应重放一次（无附魔 ${hp2 - e2.hp}，有 ${dmg}）`);
  assert.equal(c.glamUsed, true, '应标记已重放');
});

// ─────────── v61：中立牌 A 级第一批（勒紧/永恒铠甲/准备时间）───────────
test('勒紧：本场战斗防御牌额外 4 点格挡', () => {
  const a = openBattle([]);
  a.state.player.statuses.set('defense_block_bonus', 4);
  const g = makeCard('sword_guard');
  a.state.hand = [g];
  a.state.energy = 99;
  a.state.player.block = 0;
  playCard(data, a.state, a.rng, g, null, a.tracker);
  const withFasten = a.state.player.block;

  const b = openBattle([]);
  const g2 = makeCard('sword_guard');
  b.state.hand = [g2];
  b.state.energy = 99;
  b.state.player.block = 0;
  playCard(data, b.state, b.rng, g2, null, b.tracker);
  assert.equal(withFasten - b.state.player.block, 4, `勒紧应 +4 格挡（无 ${b.state.player.block}，有 ${withFasten}）`);
});

test('永恒铠甲：回合结束获得 9 格挡并递减 1 层', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('plating', 9);
  state.player.block = 0;
  endPlayerTurn(data, state, rng, tracker);
  assert.ok(state.player.block >= 9, `覆甲应给 9 格挡，实际 ${state.player.block}`);
  assert.equal(getStatus(state.player, 'plating'), 8, '覆甲应递减 1 层');
});

test('准备时间：每回合开始获得活力，下一张攻击牌 +N 伤害', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('prep_time', 4);
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(getStatus(state.player, 'vigor'), 4, '回合开始应获得 4 点活力');
  // 攻击牌伤害 +4
  const c = makeCard('sword_strike');
  state.hand = [c];
  state.energy = 99;
  const enemy = state.enemies[0]!;
  const hp0 = enemy.hp;
  playCard(data, state, rng, c, enemy, tracker);
  const dmg = hp0 - enemy.hp;
  assert.equal(getStatus(state.player, 'vigor'), 0, '打出攻击牌后活力应清空');
  assert.ok(dmg > 6, `剑击基础 6，带活力应更高，实际 ${dmg}`);
});

// ─────────── v62：中立牌 A 级第二批 ───────────
test('神气制胜：每回合第 5 张牌触发一次 AoE 10', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('panache', 10);
  state.energy = 99;
  const hp0 = enemy.hp;
  for (let i = 0; i < 5; i++) {
    const c = makeCard('sword_strike');
    state.hand = [c];
    playCard(data, state, rng, c, enemy, tracker);
  }
  const dmg = hp0 - enemy.hp;
  assert.equal(dmg, 5 * 6 + 10, `5 张剑击 + 神气制胜 10，应 40，实际 ${dmg}`);
});

test('滚石：每回合开始 AoE 5 并递增到 10', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('rolling_boulder', 5);
  const hp0 = enemy.hp;
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(hp0 - enemy.hp, 5, '回合开始应造成 5 点');
  assert.equal(getStatus(state.player, 'rolling_boulder'), 10, '应递增到 10');
});

test('劫难：打出攻击牌后加一张随机攻击牌到手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('calamity', 1);
  const before = state.hand.length;
  const c = makeCard('sword_strike');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, state.enemies[0]!, tracker);
  // 打出后手牌 = 原 1 - 1 + 1（劫难）= 1
  assert.equal(state.hand.length, 1, '劫难应补 1 张攻击牌');
  assert.equal(data.cards.get(state.hand[0]!.defId)?.type, 'attack');
});

test('连射：X 费命中 X 次（能量 3 → 30 伤）', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.energy = 3;
  const c = makeCard('neutral_volley');
  state.hand = [c];
  const hp0 = enemy.hp;
  playCard(data, state, rng, c, null, tracker);
  assert.equal(hp0 - enemy.hp, 30, `X=3 应造成 30 伤害，实际 ${hp0 - enemy.hp}`);
});

test('撕咬：本场所有撕咬递增 +2', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.energy = 99;
  const m1 = makeCard('neutral_maul');
  state.hand = [m1];
  let hp0 = enemy.hp;
  playCard(data, state, rng, m1, enemy, tracker);
  const dmg1 = hp0 - enemy.hp;
  const m2 = makeCard('neutral_maul');
  state.hand = [m2];
  hp0 = enemy.hp;
  playCard(data, state, rng, m2, enemy, tracker);
  const dmg2 = hp0 - enemy.hp;
  assert.equal(dmg1, 10, '第一张撕咬 5×2=10');
  assert.equal(dmg2, 12, '第二张撕咬 (5+1)×2=12（官方 +1）');
});

// ─────────── v63：中立牌 A 级最后三张 ───────────
test('狠揍：从弃牌堆随机打出 3 张攻击牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.discardPile = [makeCard('sword_strike'), makeCard('sword_strike'), makeCard('sword_strike')];
  state.hand = [makeCard('neutral_beat_down')];
  state.energy = 99;
  const hp0 = enemy.hp;
  playCard(data, state, rng, state.hand[0]!, null, tracker);
  assert.equal(hp0 - enemy.hp, 18, `3 张剑击应造成 18 伤害，实际 ${hp0 - enemy.hp}`);
  assert.equal(state.discardPile.filter((c) => c.defId === 'sword_strike').length, 3, '打出的牌应回到弃牌堆');
});

test('乱战：每回合开始打出抽牌堆顶部的牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('mayhem', 1);
  state.drawPerTurn = 0;
  state.drawPile = [makeCard('sword_strike')];
  const hp0 = enemy.hp;
  startPlayerTurn(data, state, rng, tracker);
  assert.ok(hp0 - enemy.hp >= 6, `乱战应打出顶部剑击（掉血 ${hp0 - enemy.hp}）`);
});

test('未掘宝石：抽牌堆随机牌获得重放 2，打出结算 3 次', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 500;
  enemy.maxHp = 500;
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_guard')];
  const gem = makeCard('neutral_hidden_gem');
  state.hand = [gem];
  state.energy = 99;
  playCard(data, state, rng, gem, null, tracker);
  const enchanted = state.drawPile.find((c) => c.enchant?.type === 'replay');
  assert.ok(enchanted, '抽牌堆里应有一张牌获得重放');
  assert.equal(enchanted!.enchant?.value, 2);
  // 把这张牌抽出并打出：应结算 3 次（1 次 + 重放 2）
  state.hand = [enchanted!];
  state.drawPile = [];
  const hp0 = enemy.hp;
  playCard(data, state, rng, enchanted!, enemy, tracker);
  const dmg = hp0 - enemy.hp;
  if (enchanted!.defId === 'sword_strike') {
    assert.equal(dmg, 6 * 3, `重放 2 应结算 3 次（实际 ${dmg}）`);
  } else {
    assert.ok(state.player.block >= 5 * 3, '防御牌重放 2 应 3 次格挡');
  }
});

// ─────────── v64：中立牌 B 级第一批 ───────────
test('横祸：随机打出抽牌堆的 2 张牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  state.hand = [makeCard('neutral_catastrophe')];
  state.energy = 99;
  const hp0 = enemy.hp;
  playCard(data, state, rng, state.hand[0]!, null, tracker);
  assert.equal(hp0 - enemy.hp, 12, `应随机打出 2 张剑击（12 伤），实际 ${hp0 - enemy.hp}`);
  assert.equal(state.drawPile.length, 0, '抽牌堆应被清空');
});

test('贪婪之手：斩杀时获得 20 金币', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 5;
  enemy.maxHp = 40;
  state.gold = 0;
  const c = makeCard('neutral_hand_of_greed');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  assert.equal(state.gold, 20, `斩杀应 +20 金币，实际 ${state.gold}`);
});

test('均衡：获得格挡并本回合保留手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_equilibrium');
  state.hand = [c, makeCard('sword_guard')];
  state.energy = 99;
  state.player.block = 0;
  playCard(data, state, rng, c, null, tracker);
  assert.ok(state.player.block >= 13, `均衡应给 13 格挡，实际 ${state.player.block}`);
  assert.equal(getStatus(state.player, 'retain_this_turn'), 1);
  endPlayerTurn(data, state, rng, tracker);
  assert.ok(state.hand.length > 0, '本回合应保留手牌');
});

test('箭雨：造成 12 伤害并保留手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_salvo');
  state.hand = [c];
  state.energy = 99;
  const hp0 = enemy.hp;
  playCard(data, state, rng, c, enemy, tracker);
  assert.equal(hp0 - enemy.hp, 12);
  assert.equal(getStatus(state.player, 'retain_this_turn'), 1);
});

// ─────────── v66：中立牌 B 级第二批 ───────────
test('发现：3 张候选、本回合免费', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_discovery');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length === 3, '应产生 3 张候选');
  assert.equal(pc.freeTurn, true, '候选牌本回合免费');
  choosePendingCard(data, state, rng, pc.choices[0]!);
  const picked = state.hand[state.hand.length - 1]!;
  assert.equal(picked.turnCost, 0, '选中的牌本回合费用应为 0');
  assert.equal(picked.freeThisTurn, true, '选中的牌应标记本回合免费');
});

test('飞溅：候选限定其他职业攻击牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_splash');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length === 3);
  for (const id of pc!.choices) {
    const d = data.cards.get(id)!;
    assert.equal(d.type, 'attack', '候选应为攻击牌');
    assert.notEqual(d.class, 'sword', '候选应为其他职业');
    assert.notEqual(d.class, 'neutral');
  }
});

test('探寻打击：候选来自抽牌堆', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_guard'), makeCard('sword_thrust')];
  const c = makeCard('neutral_seeker_strike');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length === 3);
  for (const id of pc!.choices) assert.ok(state.drawPile.some((x) => x.defId === id), `候选 ${id} 应来自抽牌堆`);
});

test('花样百出：加入无色牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_jack_of_all_trades');
  state.hand = [c];
  state.energy = 99;
  const before = state.hand.length;
  playCard(data, state, rng, c, null, tracker);
  // 自己消耗后手牌应为 before-1+1
  assert.equal(state.hand.length, before, '应加入 1 张牌');
  const added = state.hand[state.hand.length - 1]!;
  assert.equal(data.cards.get(added.defId)?.class, 'neutral', '应为无色牌');
});

test('大奖：加入的 3 张牌都是 0 费', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_jackpot');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  const added = state.hand.slice(-3);
  assert.equal(added.length, 3, '应加入 3 张');
  for (const x of added) assert.equal(data.cards.get(x.defId)?.cost, 0, `${x.defId} 应为 0 费`);
});

test('秘密技法：候选限定技能牌且来自抽牌堆', () => {
  const { state, rng, tracker } = openBattle([]);
  state.drawPile = [makeCard('sword_guard'), makeCard('sword_charge'), makeCard('sword_guard')];
  const c = makeCard('neutral_secret_technique');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length >= 1);
  for (const id of pc!.choices) assert.equal(data.cards.get(id)?.type, 'skill');
});

// ─────────── v67：中立牌 B 级第三批 ───────────
test('怀旧：每回合首张攻击/技能牌置于抽牌堆顶', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('nostalgia', 1);
  state.nostalgiaUsedThisTurn = false;
  state.drawPile = [];
  state.discardPile = [];
  const c = makeCard('sword_strike');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  assert.ok(state.drawPile.some((x) => x.uid === c.uid), '第一张攻击牌应在抽牌堆');
  assert.equal(state.discardPile.length, 0, '不应进弃牌堆');
  assert.equal(state.nostalgiaUsedThisTurn, true);
});

test('孤注一掷：受到未格挡攻击伤害立刻死亡', () => {
  const { state } = openBattle([]);
  state.player.hp = 40;
  state.player.block = 0;
  state.player.statuses.set('gambit', 1);
  applyDamage(data, state, state.player, 5, { isAttack: true });
  assert.equal(state.player.hp, 0, '应立刻死亡');
});

test('应急按钮：2 回合内无法从卡牌获得格挡', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('no_card_block', 2);
  state.player.block = 0;
  const g = makeCard('sword_guard');
  state.hand = [g];
  state.energy = 99;
  playCard(data, state, rng, g, null, tracker);
  assert.equal(state.player.block, 0, '禁格挡期间不应获得格挡');
});

test('深谋远虑：抽 2 张并把 1 张手牌放回抽牌堆顶', () => {
  const { state, rng, tracker } = openBattle([]);
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  const c = makeCard('neutral_thinking_ahead');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  assert.ok(state.pendingPick && state.pendingPick.returnTop === 1, '应挂起放回牌堆顶的待办');
  const victim = state.hand[0]!;
  const dc = state.drawPile.length;
  pickFromHand(data, state, rng, victim);
  assert.equal(state.drawPile.length, dc + 1, '应放回抽牌堆');
  assert.equal(state.pendingPick, null);
});

test('熵：回合开始变化 1 张手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('entropy', 1);
  state.hand = [makeCard('sword_strike'), makeCard('sword_strike')];
  startPlayerTurn(data, state, rng, tracker);
  assert.ok((state.log || []).some((l) => String(l).includes('熵')), '应记录熵的变化');
});

test('计策：洗牌时从抽牌堆随机 3 张选 1', () => {
  const { state, rng } = openBattle([]);
  state.player.statuses.set('stratagem', 1);
  state.drawPile = [];
  state.discardPile = [makeCard('sword_strike'), makeCard('sword_guard'), makeCard('sword_thrust')];
  // 触发抽牌（drawPile 空 → 洗牌）
  drawCards(data, state, 1, rng);
  assert.ok(state.pendingCardChoose && state.pendingCardChoose.choices.length >= 1, '洗牌应产生候选');
});

// ─────────── v68：B 级最后三张 ───────────
test('炼制药水：战斗内获得 1 瓶随机药水', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_alchemize');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  assert.ok((state.potionsGranted ?? []).length === 1, `应获得 1 瓶药水，实际 ${(state.potionsGranted ?? []).length}`);
  assert.ok(data.potions.has(state.potionsGranted![0]!));
});

test('无休手斧：下回合开始回到手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_thrumming_hatchet');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  assert.ok((state.returnToHandNextTurn ?? []).some((x) => (typeof x === 'string' ? x : x.defId) === 'neutral_thrumming_hatchet'), '应记录回手');
  startPlayerTurn(data, state, rng, tracker);
  assert.ok(state.hand.some((x) => x.defId === 'neutral_thrumming_hatchet'), '下回合应回到手牌');
});

test('流星锤：下回合开始回到手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_bolas');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  startPlayerTurn(data, state, rng, tracker);
  assert.ok(state.hand.some((x) => x.defId === 'neutral_bolas'), '下回合应回到手牌');
});

// ─────────── v69：事件触发战斗 ───────────
test('事件战斗：选项挂起战斗，胜利后 onWin 结算', () => {
  const rng = new Rng(20261023);
  const run = createRun(data, { classId: 'sword', seed: 20261023, ascension: 0, rng });
  const events = (data as { events?: { id: string; options: { battle?: unknown; [k: string]: unknown }[] }[] }).events ?? [];
  const ev = events.find((e) => e.id === 'sts2_battleworn_dummy');
  assert.ok(ev, '应有训练假人事件');
  const opt = ev.options.find((o) => o.battle) as never;
  assert.ok(opt, '训练假人应有带 battle 的选项');
  const potions0 = run.potions.length;
  applyEventOption(data, run, opt, rng);
  assert.ok(run.pendingEventBattle, '应挂起事件战斗');
  assert.equal(run.phase, 'battle');
  const text = resolveEventBattle(data, run, rng, true);
  assert.equal(run.pendingEventBattle, null, '结算后应清空');
  assert.equal(run.phase, 'event_result');
  assert.ok(typeof text === 'string' && text.length > 0, '应返回事件结果文案');
  assert.ok(run.potions.length > potions0, '胜利 onWin 应获得药水');
});

// ─────────── v75：拾取不触发战斗类遗物 / 涅奥的牺牲归属 ───────────
test('钓鱼竿：拾取时不立刻升级（只在每 3 场普通战斗胜利后升级）', () => {
  const rng = new Rng(7575);
  const run = createRun(data, { classId: 'sword', seed: 7575, ascension: 0, rng });
  const before = [...run.upgraded];
  run.relicChoices = ['relic_fishing_rod'];
  const ok = takeRelicChoice(data, run, rng, 'relic_fishing_rod');
  assert.ok(ok, '应成功选择钓鱼竿');
  assert.ok(run.relics.includes('relic_fishing_rod'), '应获得钓鱼竿');
  assert.deepEqual(run.upgraded, before, '拾取时不应升级任何牌');
});

test('涅奥的牺牲：归入涅奥诅咒池，不会出现在普通随机池', () => {
  const sac = data.relics.get('relic_neows_sacrifice');
  assert.ok(sac, '数据里应有涅奥的牺牲');
  assert.equal(sac.ancient_group, 'neow_curse');
  assert.equal(sac.ancient_act, 1);
});

// ─────────── v77：涅奥骨骰（先古）───────────
test('涅奥骨骰：拾取时获得 2 件随机涅奥遗物 + 1 张随机诅咒', () => {
  const rng = new Rng(7777);
  const run = createRun(data, { classId: 'sword', seed: 7777, ascension: 0, rng });
  const deckBefore = run.deck.length;
  const relicsBefore = run.relics.length;
  run.relicChoices = ['relic_neows_bones'];
  const ok = takeRelicChoice(data, run, rng, 'relic_neows_bones');
  assert.ok(ok, '应成功获得涅奥骨骰');
  const gained = run.relics.slice(relicsBefore);
  assert.equal(gained.length, 3, `应获得骨骰本体 + 2 件涅奥遗物，实际 ${gained.length}`);
  for (const id of gained.slice(1)) {
    const r = data.relics.get(id);
    assert.ok(r && r.ancient_group, `额外遗物 ${id} 应来自涅奥池`);
  }
  assert.ok(run.deck.length === deckBefore + 1, '应加入 1 张随机诅咒');
});

// ─────────── v80：固有（Innate）───────────
test('固有：牌组中的固有牌开局必在起始手牌', () => {
  const rng = new Rng(8080);
  const run = createRun(data, { classId: 'sword', seed: 8080, ascension: 0, rng });
  run.deck.push('sword_condemn');
  const st = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 8080, rng, ascension: 0, reviveAllowed: true,
  });
  st.drawPile = run.deck.map((id) => makeCard(id, false));
  st.hand = []; st.discardPile = []; st.exhaustPile = [];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((c) => c.defId === 'sword_condemn'), '固有牌应在起始手牌中');
});

test('固有：固有诅咒（执念·缠身）开局必在起始手牌', () => {
  const rng = new Rng(8081);
  const st = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 8081, rng, ascension: 0, reviveAllowed: true,
  });
  st.drawPile = [makeCard('curse_writhe'), ...Array.from({ length: 10 }, () => makeCard('sword_strike'))];
  st.hand = []; st.discardPile = []; st.exhaustPile = [];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((c) => c.defId === 'curse_writhe'), '固有诅咒应在起始手牌');
  assert.ok((st.log ?? []).some((l) => String(l).includes('固有')), '应记录固有提示');
});

// ─────────── v83：孤注一掷判定 ───────────
test('孤注一掷：0 点伤害不会触发死亡', () => {
  const { state } = openBattle([]);
  state.player.hp = 40;
  state.player.block = 0;
  state.player.statuses.set('gambit', 1);
  applyDamage(data, state, state.player, 0, { isAttack: true });
  assert.equal(state.player.hp, 40, '0 伤害不应触发即死');
});

test('孤注一掷：完全被格挡的攻击伤害不会触发死亡', () => {
  const { state } = openBattle([]);
  state.player.hp = 40;
  state.player.block = 20;
  state.player.statuses.set('gambit', 1);
  applyDamage(data, state, state.player, 5, { isAttack: true });
  assert.equal(state.player.hp, 40, '全部格挡后没有掉血，不应死亡');
  assert.equal(state.player.block, 15);
});
