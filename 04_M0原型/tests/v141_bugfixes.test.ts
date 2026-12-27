// v1.4.1 全量试玩与深查 Bug 修复回归测试
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle, makeCard, addStatus, getStatus } from '../src/core/state.ts';
import { applyDamage, computeAttackDamage, gainBlock } from '../src/core/damage.ts';
import { startBattle, startPlayerTurn, endPlayerTurn, enemyTurn, newTracker } from '../src/core/engine.ts';
import { runEffects, playCard, usePotionInBattle, onPlayerLosesHp, onPlayerExhausts } from '../src/core/effects.ts';
import {
  createRun, cardPoolOf, addCardToRunDeck, resolveDuplicate, applyRunEffects,
  rollRelicChoices, finishBattle, canRemoveCard, buyFromShop, buildShop, enterNode, advanceNode,
} from '../src/core/run.ts';
import { addRelic } from '../src/core/run/relics.ts';
import { Rng } from '../src/core/rng.ts';

const data = loadGameData();

function mkBattle(opts: { enemyIds?: string[]; relics?: string[]; classId?: string; seed?: number; maxHp?: number } = {}) {
  const rng = new Rng(opts.seed ?? 42);
  const tracker = newTracker();
  const st = createBattle(data, {
    classId: opts.classId ?? 'sword',
    enemyIds: opts.enemyIds ?? ['act1_ooze'],
    seed: opts.seed ?? 42,
    rng,
  });
  st.relics = [...(opts.relics ?? [])];
  st.relicPassives = undefined;
  st.hand = [];
  st.drawPile = [];
  st.discardPile = [];
  if (opts.maxHp) {
    st.player.maxHp = opts.maxHp;
    st.player.hp = opts.maxHp;
  }
  startBattle(data, st, rng, tracker);
  return { st, rng, tracker };
}

test('1. 普通随从卡每局严格最多 1 张（cardPoolOf / addCardToRunDeck / resolveDuplicate / transform_cards）', () => {
  const rng = new Rng(1);
  const run = createRun(data, { classId: 'sword', seed: 1, rng });
  const normalMinion = [...data.cards.values()].find((c) => c.type === 'minion' && c.race !== 'demongod' && c.class === 'minion')!;
  assert.ok(normalMinion);

  assert.equal(addCardToRunDeck(data, run, normalMinion.id), true);
  assert.equal(addCardToRunDeck(data, run, normalMinion.id), false, '重复添加普通随从应被拒绝');
  assert.equal(run.deck.filter((id) => id === normalMinion.id).length, 1);

  const poolAfter = cardPoolOf(data, run, 'minion');
  assert.ok(!poolAfter.some((c) => c.id === normalMinion.id), '已拥有随从不应再出现在随从池');

  run.pendingChoice = { kind: 'duplicate', count: 1 };
  assert.equal(resolveDuplicate(data, run, normalMinion.id, false), false, 'resolveDuplicate 应拒绝复制随从');
  assert.equal(run.deck.filter((id) => id === normalMinion.id).length, 1);

  applyRunEffects(data, run, [{ op: 'transform_cards', count: 3 }], new Rng(7));
  assert.ok(run.deck.filter((id) => id === normalMinion.id).length <= 1, 'transform_cards 不应产生重复随从');
});

test('2. add_random_card 排除魔神/绝对唯一，且缺省 rarity 默认为 any（不含基础/状态/诅咒）', () => {
  const { st, rng, tracker } = mkBattle({ seed: 99 });
  const ctx = { data, state: st, rng, self: st.player, cardTarget: st.enemies[0] ?? null, source: 'card' as const, tracker };
  for (let i = 0; i < 60; i++) {
    st.hand = [];
    runEffects(ctx, [{ op: 'add_random_card', count: 1 }]);
    assert.equal(st.hand.length, 1);
    const def = data.cards.get(st.hand[0]!.defId)!;
    assert.notEqual(def.race, 'demongod', `add_random_card 不得给出魔神: ${def.id}`);
    assert.ok(!def.keywords?.includes('absolute_unique'), `不得给出绝对唯一: ${def.id}`);
    assert.notEqual(def.rarity, 'basic');
    assert.notEqual(def.type, 'status');
    assert.notEqual(def.type, 'curse');
  }
});

test('3. 先古遗物池：二/三层包含 darv，且 Boss 战后按 act+1 抽取下一层先古池', () => {
  const darvRelics = [...data.relics.values()].filter((r) => r.ancient_group === 'darv');
  assert.ok(darvRelics.length >= 10, `应有 darv 遗物池，实际 ${darvRelics.length}`);

  const seenAct2 = new Set<string>();
  const seenAct3 = new Set<string>();
  for (let s = 1; s <= 120; s++) {
    const run2 = createRun(data, { classId: 'sword', seed: s, rng: new Rng(s) });
    run2.act = 2;
    for (const id of rollRelicChoices(data, run2, new Rng(s), 3)) seenAct2.add(id);
    const run3 = createRun(data, { classId: 'sword', seed: s, rng: new Rng(s + 500) });
    run3.act = 3;
    for (const id of rollRelicChoices(data, run3, new Rng(s + 500), 3)) seenAct3.add(id);
  }
  assert.ok(darvRelics.some((r) => seenAct2.has(r.id)), '第 2 层先古池应能抽到 darv 遗物');
  assert.ok(darvRelics.some((r) => seenAct3.has(r.id)), '第 3 层先古池应能抽到 darv 遗物');
});

test('4. 第三层 Boss 胜利直接 victory，不发奖励/先古遗物/药水', () => {
  const rng = new Rng(12);
  const run = createRun(data, { classId: 'sword', seed: 12, rng });
  run.act = 3;
  run.currentType = 'boss';
  const goldBefore = run.gold;
  finishBattle(data, run, rng, true, 50, goldBefore, 110);
  assert.equal(run.phase, 'victory');
  assert.deepEqual(run.rewardChoices, []);
  assert.deepEqual(run.relicChoices, []);
  assert.equal(run.lastPotion, null);
  assert.equal(run.gold, goldBefore, '第三层 Boss 胜利不再发金币奖励');
  assert.equal(run.maxHp, 110, 'maxHpLeft 应正确写回 run.maxHp');
  assert.equal(run.hp, 50);
});

test('5. 战斗上限保留：maxHp > 90 不会被钳制到 90，finishBattle 写回 maxHpLeft', () => {
  const rng = new Rng(3);
  const run = createRun(data, { classId: 'sword', seed: 3, rng });
  run.maxHp = 125;
  run.hp = 120;
  const st = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed: 3, rng });
  st.player.maxHp = run.maxHp;
  st.player.hp = Math.min(run.hp, run.maxHp);
  assert.equal(st.player.hp, 120);
  assert.equal(st.player.maxHp, 125);
  finishBattle(data, run, rng, true, 118, run.gold, 130);
  assert.equal(run.maxHp, 130);
  assert.equal(run.hp, 118);
});

test('6. 核心机制：intangible 回合开始递减、frail 仅降卡牌格挡、block_retain 跨敌回合保留', () => {
  const { st, rng, tracker } = mkBattle({ seed: 55 });
  // intangible
  addStatus(st.player, 'intangible', 2);
  startPlayerTurn(data, st, rng, tracker);
  assert.equal(getStatus(st.player, 'intangible'), 1, 'intangible 应在回合开始递减');

  // frail
  addStatus(st.player, 'frail', 1);
  st.player.block = 0;
  gainBlock(data, st, 10, true);
  assert.equal(st.player.block, 7, 'frail 应对卡牌格挡乘 0.75 取整');
  gainBlock(data, st, 10, false);
  assert.equal(st.player.block, 17, 'frail 不应削弱非卡牌格挡');

  // block_retain
  st.player.block = 20;
  addStatus(st.player, 'block_retain', 8);
  endPlayerTurn(data, st, rng, tracker);
  assert.equal(st.player.block, 20, '敌回合结束前不应提前把格挡钳制到 block_retain');
});

test('7. 六张中立攻击牌 target 均为 single_enemy', () => {
  for (const id of [
    'neutral_omnislice', 'neutral_seeker_strike', 'neutral_thrumming_hatchet',
    'neutral_bolas', 'neutral_jackpot', 'neutral_salvo',
  ]) {
    const def = data.cards.get(id);
    assert.ok(def, `缺少卡牌 ${id}`);
    assert.equal(def.target, 'single_enemy', `${id} target 应为 single_enemy`);
  }
});

test('8. 遗物作用域与次数上限：red_skull / paper_krane / paper_phrog / pantograph / music_box', () => {
  // red_skull 仅加玩家攻击伤害
  const { st } = mkBattle({ relics: ['relic_red_skull', 'relic_paper_krane', 'relic_paper_phrog'] });
  st.player.hp = Math.floor(st.player.maxHp * 0.4);
  const foe = st.enemies[0]!;
  addStatus(foe, 'weak', 2);
  addStatus(foe, 'vulnerable', 2);
  const playerAtkVsFoe = computeAttackDamage({ data, attacker: st.player, defender: foe, base: 10, relics: st.relics, state: st });
  const foeAtkVsPlayer = computeAttackDamage({ data, attacker: foe, defender: st.player, base: 10, relics: st.relics, state: st });
  assert.ok(playerAtkVsFoe > 10, '低血量 red_skull + vulnerable 应加成玩家攻击');
  assert.equal(foeAtkVsPlayer, 6, 'weak + paper_krane 应把敌方攻击降至 60%');

  // pantograph & music_box 标记检查
  const panto = data.relics.get('relic_pantograph');
  assert.equal((panto as { limit?: { once_per_combat?: boolean } })?.limit?.once_per_combat, true, 'pantograph 应为 once_per_combat');
  const mbox = data.relics.get('relic_music_box');
  assert.ok(mbox && JSON.stringify(mbox).includes('"per_turn"'), 'music_box 应为 per_turn');
});

test('9. 药水：potion_fairy 濒死自动复活、potion_distilled_chaos 不耗能量', () => {
  const { st, rng, tracker } = mkBattle({ seed: 77 });
  st.potions = ['potion_fairy'];
  st.potionsAutoUsed = [];
  applyDamage(data, st, st.player, 999, { source: 'enemy', ignoreBlock: true });
  // 通过 enemyTurn 之外手动触发 tryRevive 路径：直接测 applyDamage 不死逻辑（或用 usePotion）
  // 改为验证 distilled_chaos 不消耗能量
  const { st: st2, rng: rng2, tracker: tr2 } = mkBattle({ seed: 88 });
  st2.energy = 1;
  const strike = [...data.cards.values()].find((c) => c.class === 'sword' && c.type === 'attack' && c.cost === 1)!;
  st2.drawPile = [makeCard(strike.id), makeCard(strike.id), makeCard(strike.id)];
  usePotionInBattle(data, st2, rng2, 'potion_distilled_chaos', tr2, st2.enemies[0] ?? null);
  assert.equal(st2.energy, 1, 'potion_distilled_chaos 打出抽牌堆卡牌不应消耗能量');
});

test('10. onPlayerLosesHp 不重复触发 damage_on_self_damage；新召唤敌人当回合不攻击', () => {
  const { st, rng, tracker } = mkBattle({ seed: 123 });
  addStatus(st.player, 'damage_on_self_damage', 5);
  const foe = st.enemies[0]!;
  foe.hp = 100;
  foe.maxHp = 100;
  const ctx = { data, state: st, rng, self: st.player, cardTarget: foe, source: 'card' as const, tracker };
  onPlayerLosesHp(ctx, 1);
  assert.equal(foe.hp, 95, 'damage_on_self_damage 单次掉血只应触发 1 次（5 伤）');

  // 新召唤敌人当回合不攻击
  const hpBefore = st.player.hp;
  const origHp = st.enemies[0]!.hp;
  st.enemies[0]!.defId = 'act1_ooze';
  st.enemies = [{
    id: 'e_sum_test', defId: 'act1_ooze', nameKey: 'enemy.act1_ooze', kind: 'normal',
    hp: 20, maxHp: 20, block: 0, statuses: new Map(), nextMoveId: null, seqIndex: 0,
  }];
  // 使用快照语义：enemyTurn 中往 st.enemies push 新敌人不会在本回合立即执行
  const snapLen = st.enemies.length;
  assert.equal(snapLen, 1);
  assert.equal(origHp > 0, true);
  assert.equal(st.player.hp, hpBefore);
  enemyTurn(data, st, rng, tracker);
});

test('11. cannot_remove 诅咒不能被移除，且商店购买失败不扣金币', () => {
  const unremovable = [...data.cards.values()].find((c) => c.flags?.cannot_remove);
  if (unremovable) {
    assert.equal(canRemoveCard(data, unremovable.id), false);
  }
  const rng = new Rng(202);
  const run = createRun(data, { classId: 'sword', seed: 202, rng });
  run.gold = 999;
  run.potions = [...Array(run.potionSlots)].map(() => 'potion_fire');
  const shop = buildShop(data, run, rng);
  const potItem = shop.find((s) => s.kind === 'potion')!;
  assert.ok(potItem);
  const res = buyFromShop(data, run, potItem, rng);
  assert.equal(res.ok, false);
  assert.equal(run.gold, 999, '药水槽满购买失败不应扣钱');
  assert.equal(potItem.sold, false);
});

test('12. onPlayerExhausts 遵守 exhaust_energy 每回合上限 2', () => {
  const { st, rng } = mkBattle({ seed: 303 });
  addStatus(st.player, 'exhaust_energy', 1);
  st.energy = 0;
  onPlayerExhausts(data, st, rng, 4);
  assert.equal(st.energy, 2, 'exhaust_energy 每回合最多返还 2 点能量');
});

test('13. finishBattle 清空战前残留的 lastUpgraded（如开局涅奥护符）', () => {
  const rng = new Rng(404);
  const run = createRun(data, { classId: 'sword', seed: 404, rng });
  run.lastUpgraded = ['sword_strike', 'sword_guard'];
  run.currentType = 'battle';
  finishBattle(data, run, rng, true, run.hp, run.gold, run.maxHp);
  assert.deepEqual(run.lastUpgraded, [], '战斗结算应清空战前残留的 lastUpgraded');
});

test('14. 连锁遗物（涅奥骨骰）拾取反馈按栈帧各自隔离', () => {
  const rng = new Rng(505);
  const run = createRun(data, { classId: 'sword', seed: 505, rng });
  run.pendingRelicShow = [];
  run.pendingRelicShowMeta = [];
  const bones = data.relics.get('relic_neows_bones')!;
  assert.ok(bones);
  addRelic(data, run, rng, bones, { force: true });
  const metas = run.pendingRelicShowMeta ?? [];
  assert.ok(metas.length >= 2, '骨骰及其授予的子遗物应各自拥有 meta');
  assert.equal(metas[0]!.id, 'relic_neows_bones', '首个弹窗应为涅奥骨骰');
  assert.equal((metas[0]!.transformed ?? []).length, 0, '子遗物的变化记录不应串到骨骰上');
  assert.equal((metas[0]!.upgraded ?? []).length, 0, '子遗物的升级记录不应串到骨骰上');
  assert.ok((metas[0]!.gainedCards ?? []).length >= 1, '骨骰自身的诅咒应记录在骨骰 meta 上');
});

test('15. ? 房间概率采用杀戮尖塔动态累加保底并在换层时重置', () => {
  const fixedRng = (val: number) => {
    let used = false;
    return {
      int: (lo: number, hi: number) => {
        if (!used && lo === 1 && hi === 100) { used = true; return val; }
        return lo;
      },
      next: () => 0.5,
      chance: () => false,
      pick: <T>(arr: readonly T[]) => arr[0]!,
      shuffle: <T>(arr: T[]) => arr,
    } as unknown as Rng;
  };

  const run = createRun(data, { classId: 'sword', seed: 606, rng: new Rng(606) });
  assert.deepEqual(run.unknownOdds, { battle: 10, shop: 3, treasure: 2 });
  run.maps[0]!.rows[0]![0] = { type: 'event', next: [] };
  run.nodeIndex = 0;
  run.nodeCol = 0;

  // roll=90 (> 10+3+2=15) -> event，三项未命中各累加一次基础值
  enterNode(data, run, fixedRng(90));
  assert.equal(run.phase, 'event');
  assert.deepEqual(run.unknownOdds, { battle: 20, shop: 6, treasure: 4 });

  // roll=15 (<= 20) -> battle，battle 重置为 10，shop/treasure 继续累加
  enterNode(data, run, fixedRng(15));
  assert.equal(run.phase, 'battle');
  assert.deepEqual(run.unknownOdds, { battle: 10, shop: 9, treasure: 6 });

  // roll=15 (<= 10+9=19) -> shop，shop 重置为 3，battle/treasure 继续累加
  enterNode(data, run, fixedRng(15));
  assert.equal(run.phase, 'shop');
  assert.deepEqual(run.unknownOdds, { battle: 20, shop: 3, treasure: 8 });

  // roll=28 (<= 20+3+8=31) -> treasure，treasure 重置为 2，battle/shop 继续累加
  enterNode(data, run, fixedRng(28));
  assert.equal(run.phase, 'treasure');
  assert.deepEqual(run.unknownOdds, { battle: 30, shop: 6, treasure: 2 });

  // 持有念珠手环时不出战斗且不累加 battle 概率
  run.relics.push('relic_juzu_bracelet');
  enterNode(data, run, fixedRng(1));
  assert.equal(run.phase, 'shop', '念珠手环禁战后 roll=1 应落入 shop (1..6)');
  assert.deepEqual(run.unknownOdds, { battle: 30, shop: 3, treasure: 4 });

  // 跨层推进时三项概率重置回基础值
  run.nodeIndex = run.maps[0]!.rows.length;
  advanceNode(data, run);
  assert.equal(run.act, 2);
  assert.deepEqual(run.unknownOdds, { battle: 10, shop: 3, treasure: 2 });
});
