// 效果分发主入口与出牌/药水/待办选牌调度

import type {
  GameData, BattleState, Effect, EffectResult, Combatant, EnemyInstance, CardInstance,
} from '../types.ts';
import type { Rng } from '../rng.ts';
import {
  getStatus, makeCard, makeSummon, computeCost,
  drawCards, effectsOf, checkBattleEnd, cardKeywords, canUpgradeInstance,
} from '../state.ts';
import { applyDamage } from '../damage.ts';
import { minionHasKeyword } from '../races.ts';
import {
  type EffectContext,
  EFFECT_MAX_DEPTH, registerEffectRuntime, runEffects,
  numPassive, boolPassive, countUnits, minionCap, aliveEnemies,
} from './helpers.ts';
import {
  triggerStatuses, executeMinionStrike, spreadPoisonOnDeaths,
  onPlayerExhausts, fireRelicTrigger, fireCountTriggers, tryRevive,
} from './hooks.ts';
import { execCombatOp } from './ops-combat.ts';
import { execSummonOp } from './ops-summon.ts';
import { execCardOp, addPendingPick } from './ops-cards.ts';

export interface PlayCardResult {
  ok: boolean;
  error?: string;
  energySpent: number;
}

/** 单条效果执行（先分发战斗类 op，再分发卡牌类 op） */
export function executeOne(ctx: EffectContext, e: Effect, depth: number): void {
  if (depth > EFFECT_MAX_DEPTH) {
    ctx.tracker.warnings.push(`效果嵌套超过 ${EFFECT_MAX_DEPTH} 层，已中止（op=${e.op}）`);
    return;
  }
  if (execCombatOp(ctx, e, depth)) return;
  if (execSummonOp(ctx, e, depth)) return;
  if (execCardOp(ctx, e, depth)) return;
  ctx.tracker.unimplemented.add(e.op);
}

/** 战斗内使用药水 */
export function usePotionInBattle(
  data: GameData,
  state: BattleState,
  rng: Rng,
  potionId: string,
  tracker: { unimplemented: Set<string>; warnings: string[] },
  target: Combatant | null = null,
): EffectResult {
  const def = data.potions.get(potionId);
  if (!def) return { ok: false, error: `未知药水 ${potionId}` };
  if (state.phase === 'victory' || state.phase === 'defeat') return { ok: false, error: '战斗已结束' };
  if (def.target === 'single_enemy' && (!target || target.hp <= 0)) {
    return { ok: false, error: '需要选择一个存活目标' };
  }
  const ctx: EffectContext = {
    data, state, rng,
    self: state.player,
    cardTarget: target,
    source: 'relic',
    tracker,
  };
  runEffects(ctx, def.effects);
  state.log.push(`使用药水「${def.zh}」`);
  fireRelicTrigger(ctx, 'on_use_potion');
  if (state.player.hp <= 0) tryRevive(ctx);
  checkBattleEnd(state);
  return { ok: true };
}

/** 待办选择的总张数（0 表示无待办） */
export function pendingPickCount(state: BattleState): number {
  const p = state.pendingPick;
  return p ? p.discard + p.exhaust + (p.returnTop ?? 0) + (p.anyDiscard ? 1 : 0) : 0;
}

/** 结算「从候选牌里选 1 张加入手牌」 */
export function choosePendingCard(
  data: GameData,
  state: BattleState,
  _rng: Rng,
  cardId: string,
): boolean {
  const pc = state.pendingCardChoose;
  if (!pc || !pc.choices.includes(cardId)) return false;
  let made: CardInstance | null = null;
  if (pc.fromDrawPile) {
    const idx = state.drawPile.findIndex((c) => c.defId === cardId);
    if (idx >= 0) {
      made = state.drawPile.splice(idx, 1)[0]!;
    }
  }
  if (!made) made = makeCard(cardId);
  if (pc.upgraded && canUpgradeInstance(data, made)) made.upgraded = true;
  if (pc.freeTurn) {
    made.turnCost = 0;
    made.freeThisTurn = true;
  } else if (pc.free) {
    made.costOverride = 0;
  }
  if (pc.retain) made.retain = true;
  if (pc.exhaustOnPlay) made.exhaust = true;
  state.hand.push(made);
  state.pendingCardChoose = null;
  state.log.push(`选择了「${data.cards.get(cardId)?.zh ?? cardId}」加入手牌`);
  return true;
}

/** 由玩家或机器人指定处理手中某张牌 */
export function pickFromHand(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: CardInstance,
): 'discard' | 'exhaust' | 'return_top' | null {
  const p = state.pendingPick;
  if (!p) return null;
  const idx = state.hand.findIndex((c) => c.uid === card.uid);
  if (idx < 0) return null;
  const flags = data.cards.get(card.defId)?.flags;
  const discCtx: EffectContext = {
    data, state, rng, self: state.player, cardTarget: null, source: 'status',
    tracker: { unimplemented: new Set(), warnings: [] },
  };
  if (p.exhaust > 0 && !flags?.cannot_exhaust) {
    state.hand.splice(idx, 1);
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = card.defId;
    p.exhaust -= 1;
    onPlayerExhausts(data, state, rng, 1);
    if (p.discard + p.exhaust + (p.returnTop ?? 0) <= 0 && p.anyDiscard === undefined) state.pendingPick = null;
    return 'exhaust';
  }
  if (p.discard > 0 && !flags?.cannot_discard) {
    state.hand.splice(idx, 1);
    state.discardPile.push(card);
    p.discard -= 1;
    fireRelicTrigger(discCtx, 'on_discard');
    if (p.discard + p.exhaust + (p.returnTop ?? 0) <= 0 && p.anyDiscard === undefined) state.pendingPick = null;
    return 'discard';
  }
  if ((p.returnTop ?? 0) > 0) {
    state.hand.splice(idx, 1);
    state.drawPile.push(card);
    p.returnTop = (p.returnTop ?? 0) - 1;
    state.log.push(`深谋远虑：${card.defId} 被放回抽牌堆顶`);
    if (p.returnTop <= 0 && p.discard + p.exhaust <= 0 && p.anyDiscard === undefined) state.pendingPick = null;
    return 'return_top';
  }
  if ((p.anyDiscard ?? 0) > 0 && !flags?.cannot_discard) {
    state.hand.splice(idx, 1);
    state.discardPile.push(card);
    p.anyDiscard = (p.anyDiscard ?? 0) - 1;
    p.drawAfter = (p.drawAfter ?? 0) + 1;
    fireRelicTrigger(discCtx, 'on_discard');
    return 'discard';
  }
  return null;
}

/** 赌博筹码：玩家点「完成」时抽回等量牌 */
export function finishAnyDiscard(data: GameData, state: BattleState, rng: Rng): boolean {
  const p = state.pendingPick;
  if (!p || p.anyDiscard === undefined) return false;
  const n = p.drawAfter ?? 0;
  state.pendingPick = null;
  if (n > 0) {
    drawCards(data, state, n, rng);
    state.log.push(`赌博筹码：弃掉 ${n} 张，抽 ${n} 张`);
  }
  return true;
}

/** 把 applyDamage 攒下的玩家/敌人受伤事件在安全时机派发给状态 */
export function flushHpLossTriggers(
  data: GameData,
  state: BattleState,
  rng: Rng,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): void {
  const n = state.pendingHpLossTriggers ?? 0;
  const attacked = state.pendingAttackTriggers ?? 0;
  const attacker = state.pendingAttacker ?? null;
  const enemyHurt = state.pendingEnemyHurt ?? [];
  if (n <= 0 && attacked <= 0 && enemyHurt.length === 0) return;
  state.pendingHpLossTriggers = 0;
  state.pendingAttackTriggers = 0;
  state.pendingAttacker = null;
  state.pendingEnemyHurt = [];
  for (const id of enemyHurt) {
    const foe = state.enemies.find((x) => x.id === id && x.hp > 0);
    if (!foe) continue;
    const ectx: EffectContext = { data, state, rng, self: foe, cardTarget: null, source: 'status', tracker };
    triggerStatuses(ectx, foe, 'owner_hurt');
  }
  if (n > 0) {
    const ctx: EffectContext = { data, state, rng, self: state.player, cardTarget: null, source: 'status', tracker };
    for (let i = 0; i < n; i++) triggerStatuses(ctx, state.player, 'owner_loses_hp');
  }
  if (attacked > 0) {
    const actx: EffectContext = {
      data, state, rng, self: state.player, cardTarget: null,
      attacker: attacker ?? undefined, source: 'status', tracker,
    };
    for (let i = 0; i < attacked; i++) triggerStatuses(actx, state.player, 'owner_attacked');
  }
}

/** 不扣费地「打出」一张牌 */
export function playCardWithoutCost(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: CardInstance,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): void {
  const def = data.cards.get(card.defId);
  if (!def || def.unplayable) {
    if (def) state.discardPile.push(card);
    return;
  }
  const alive = aliveEnemies(state);
  const target = alive.length ? alive[rng.int(0, alive.length - 1)]! : null;
  const ctx: EffectContext = {
    data, state, rng, self: state.player, cardTarget: target, source: 'card',
    cardId: def.id, cardUpgraded: card.upgraded, cardInst: card, tracker,
  };
  (state as BattleState & { __lastKill?: boolean }).__lastKill = false;
  state.lastPlayedCardId = def.id;
  state.lastPlayedCost = 0;
  state.cardsPlayedThisTurn++;
  state.cardsPlayedThisCombat++;
  if (def.type === 'attack') { state.attacksPlayedThisTurn++; state.attacksPlayedThisCombat++; }
  if (def.type === 'skill') { state.skillsPlayedThisTurn++; state.skillsPlayedThisCombat++; }
  if (def.type === 'power') state.powersPlayedThisTurn = (state.powersPlayedThisTurn ?? 0) + 1;
  if (def.type === 'minion' && countUnits(state, 'minion') < minionCap(state)) {
    const inst = makeSummon(data, def.id);
    if (card.upgraded) {
      inst.maxHp = def.upgrade?.hp ?? inst.maxHp;
      inst.hp = inst.maxHp;
      inst.atk = def.upgrade?.atk ?? inst.atk;
    }
    state.summons.push(inst);
    (ctx as { summonedUid?: number }).summonedUid = inst.uid;
    state.log.push(`随从上场：${def.id}`);
    triggerStatuses(ctx, state.player, 'owner_summons');
  }
  const cardEffs = effectsOf(data, card);
  runEffects(ctx, cardEffs);
  if (def.type === 'power') {
    state.exhaustPile.push(card);
  } else if (cardKeywords(def, card.upgraded).includes('exhaust')
    || cardEffs.some((e) => e.op === 'exhaust' && e.target === 'self')) {
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = def.id;
    onPlayerExhausts(data, state, rng, 1);
  } else {
    state.discardPile.push(card);
  }
  if (state.player.hp <= 0) tryRevive(ctx);
  flushHpLossTriggers(data, state, rng, tracker);
  checkBattleEnd(state);
}

/** 正常打出手中一张牌 */
export function playCard(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: CardInstance,
  target: Combatant | null,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): PlayCardResult {
  const def = data.cards.get(card.defId);
  if (!def) return { ok: false, error: `未知卡牌 ${card.defId}`, energySpent: 0 };
  const canPlayStatus = def.type === 'status' && boolPassive(state, 'playable_status');
  if (def.unplayable && !canPlayStatus) return { ok: false, error: `${def.id} 不可打出`, energySpent: 0 };
  if (def.type === 'attack' && getStatus(state.player, 'entangle') > 0) {
    return { ok: false, error: '缠绕状态本回合不能打出攻击牌', energySpent: 0 };
  }
  if ((state.cardPlayLimit ?? 0) > 0 && state.cardsPlayedThisTurn >= state.cardPlayLimit) {
    return { ok: false, error: `本回合最多打出 ${state.cardPlayLimit} 张牌`, energySpent: 0 };
  }
  const playCond = (def as { play_condition?: { type?: string } }).play_condition;
  if (playCond?.type === 'lost_hp_last_turn' && (state.lostHpLastTurn ?? 0) <= 0) {
    return { ok: false, error: '逆鳞：上回合没有失去生命，无法打出', energySpent: 0 };
  }
  if (state.pendingPick) return { ok: false, error: `请先选择要处理的 ${pendingPickCount(state)} 张牌`, energySpent: 0 };
  if (state.pendingCardChoose) return { ok: false, error: '请先完成选牌', energySpent: 0 };

  const cost0 = computeCost(data, card, state);
  let cost = cost0;
  const powerPlus = numPassive(state, 'power_cost_plus');
  if (powerPlus > 0 && def.type === 'power' && cost0 >= 0) cost = cost0 + powerPlus;
  const nthFree = numPassive(state, 'nth_card_free');
  if (nthFree > 0 && cost >= 0 && state.cardsPlayedThisTurn + 1 === nthFree) cost = 0;
  const isX = def.cost === 'X';
  let energySpent = cost;

  if (isX) {
    energySpent = state.energy;
  } else if (state.energy < cost) {
    return { ok: false, error: `能量不足（需要 ${cost}，剩余 ${state.energy}）`, energySpent: 0 };
  }
  if (def.target === 'single_enemy' && (!target || target.hp <= 0)) {
    return { ok: false, error: '需要选择一个存活目标', energySpent: 0 };
  }
  if (def.type === 'minion' && countUnits(state, 'minion') >= minionCap(state)) {
    return { ok: false, error: '随从区已满', energySpent: 0 };
  }

  state.energy -= energySpent;
  (state as BattleState & { __lastKill?: boolean }).__lastKill = false;
  (card as CardInstance & { __returningToHand?: boolean }).__returningToHand = false;
  if (cost0 > 0 && (def.type === 'skill' || def.type === 'power') && (state.raceCounts?.elemental ?? 0) >= 3 && !state.elementalDiscountUsedTurn) {
    state.elementalDiscountUsedTurn = true;
  }
  let overloadCost = Number((def as { overload?: number }).overload ?? 0);
  if (overloadCost > 0 && def.race === 'mech' && (state.raceCounts?.mech ?? 0) >= 5) {
    overloadCost = Math.max(0, overloadCost - 1);
  }
  if (overloadCost > 0) state.overloadNextTurn = (state.overloadNextTurn ?? 0) + overloadCost;
  state.lastPlayedCost = energySpent;
  state.lastPlayedCardId = def.id;
  const idx = state.hand.findIndex((c) => c.uid === card.uid);
  if (idx >= 0) state.hand.splice(idx, 1);

  state.cardsPlayedThisTurn++;
  state.cardsPlayedThisCombat++;
  if (def.type === 'attack') { state.attacksPlayedThisTurn++; state.attacksPlayedThisCombat++; }
  if (def.type === 'skill') { state.skillsPlayedThisTurn++; state.skillsPlayedThisCombat++; }
  if (def.type === 'power') state.powersPlayedThisTurn = (state.powersPlayedThisTurn ?? 0) + 1;

  const ctx: EffectContext = {
    data, state, rng,
    self: state.player,
    cardTarget: target,
    source: 'card',
    perEnergy: isX ? energySpent : undefined,
    cardId: def.id,
    cardUpgraded: card.upgraded,
    cardInst: card,
    enchantAtk: (() => {
      let atk = card.enchant?.type === 'sharp' ? card.enchant.value : 0;
      if (card.enchant?.type === 'vigorous' && !state.relicCounters.has('__vig_' + card.uid)) {
        state.relicCounters.set('__vig_' + card.uid, 1);
        atk += card.enchant.value;
      }
      return atk || undefined;
    })(),
    enchantBlock: card.enchant?.type === 'nimble' ? card.enchant.value : undefined,
    tracker,
  };

  fireCountTriggers(ctx);
  if (!isX && cost === 0) fireRelicTrigger(ctx, 'on_zero_cost_played');

  if (def.type === 'attack') {
    if (state.attacksPlayedThisTurn === 1) {
      triggerStatuses(ctx, state.player, 'owner_plays_attack_first_each_turn');
    }
    triggerStatuses(ctx, state.player, 'owner_plays_attack');
    fireRelicTrigger(ctx, 'on_attack_played');
  }
  if (def.type === 'power') {
    triggerStatuses(ctx, state.player, 'owner_plays_power');
    fireRelicTrigger(ctx, 'on_play_power');
  }

  const before = state.enemies.map((e) => e.hp);
  if (def.type === 'minion') {
    const inst = makeSummon(data, def.id);
    if (card.upgraded) {
      inst.maxHp = def.upgrade?.hp ?? inst.maxHp;
      inst.hp = inst.maxHp;
      inst.atk = def.upgrade?.atk ?? inst.atk;
    }
    const rc = state.raceCounts ?? {};
    const race = def.race ?? inst.race;
    if (race === 'mech' && (rc.mech ?? 0) >= 5) {
      inst.grantedKeywords = [...(inst.grantedKeywords ?? []), 'divine_shield'];
    }
    if (race === 'nature' && (rc.nature ?? 0) >= 5) {
      inst.atk += 2; inst.maxHp += 2; inst.hp += 2;
    }
    if (race === 'dragon' && (rc.dragon ?? 0) >= 5) {
      inst.atk += 3; inst.maxHp += 3; inst.hp += 3;
      inst.grantedKeywords = [...(inst.grantedKeywords ?? []), 'divine_shield'];
    }
    if (race === 'demon' && (rc.demon ?? 0) >= 5) {
      inst.atk += 3; inst.maxHp += 2; inst.hp += 2;
      inst.grantedKeywords = [...(inst.grantedKeywords ?? []), 'rush'];
      inst.canAttack = true;
    }
    if (def.id === 'summon_mech_bunny') {
      const prior = state.mechBunniesPlayed ?? 0;
      if (prior > 0) {
        inst.atk += prior * 2;
        inst.maxHp += prior * 2;
        inst.hp += prior * 2;
        state.log.push(`机械蹦蹦兔：已打出 ${prior} 张，本次上场额外 +${prior * 2}/+${prior * 2}`);
      }
      state.mechBunniesPlayed = prior + 1;
    }
    state.summons.push(inst);
    (ctx as { summonedUid?: number }).summonedUid = inst.uid;
    state.log.push(`随从上场：${def.id}`);
    if (minionHasKeyword(data, state, inst, 'brew') && !state.relicPassives?.no_potion) {
      const pool = [...data.potions.values()];
      if (pool.length) {
        const pick = pool[rng.int(0, pool.length - 1)]!;
        state.potionsGranted = state.potionsGranted ?? [];
        state.potionsGranted.push(pick.id);
        state.log.push(`酿酒：获得「${pick.zh}」`);
      }
    }
    if (race === 'human' && (rc.human ?? 0) >= 5 && !state.humanSynergyUsedTurn) {
      state.humanSynergyUsedTurn = true;
      drawCards(data, state, 1, rng);
      state.energy += 1;
      state.log.push('人类羁绊(5)：首次协同抽 1 张牌并 +1 能量');
    }
    triggerStatuses(ctx, state.player, 'owner_summons');
  }

  const playInst = state.relics.includes('relic_razor_tooth') && (def.type === 'attack' || def.type === 'skill')
    ? { ...card, upgraded: true }
    : card;
  const ensureLiveTarget = () => {
    if (ctx.cardTarget && ctx.cardTarget.hp <= 0) {
      const alive = aliveEnemies(state);
      ctx.cardTarget = alive.length ? alive[0]! : null;
    }
  };
  runEffects(ctx, effectsOf(data, playInst));
  if (card.enchant?.type === 'glam' && !card.glamUsed) {
    card.glamUsed = true;
    ensureLiveTarget();
    state.log.push(`华彩：${def.id} 重放一次`);
    runEffects(ctx, effectsOf(data, playInst));
  }
  if (card.enchant?.type === 'replay') {
    const n = Math.max(1, card.enchant.value ?? 2);
    state.log.push(`重放：${def.id} 额外结算 ${n} 次`);
    for (let i = 0; i < n; i++) {
      ensureLiveTarget();
      runEffects(ctx, effectsOf(data, playInst));
    }
  }
  if (def.type === 'attack') {
    for (const s of [...state.summons]) {
      if (s.hp <= 0 || s.kind !== 'minion') continue;
      if (!minionHasKeyword(data, state, s, 'coop')) continue;
      const alive = aliveEnemies(state);
      if (!alive.length) break;
      const strikeTarget = (target && target.hp > 0 && 'defId' in target && alive.includes(target as EnemyInstance))
        ? (target as EnemyInstance)
        : rng.pick(alive);
      executeMinionStrike(data, state, rng, tracker, s, strikeTarget);
      if ((s.race ?? data.summons.get(s.defId)?.race) === 'human' && (state.raceCounts?.human ?? 0) >= 5 && !state.humanSynergyUsedTurn) {
        state.humanSynergyUsedTurn = true;
        drawCards(data, state, 1, rng);
        state.energy += 1;
        state.log.push('人类羁绊(5)：首次连携抽 1 张牌并 +1 能量');
      }
    }
  }
  if (card.enchant?.type === 'swift' && !card.swiftUsed) {
    card.swiftUsed = true;
    const n = Math.max(1, card.enchant.value ?? 1);
    drawCards(data, state, n, rng);
    state.log.push(`迅捷：第一次打出 ${def.id}，抽 ${n} 张牌`);
  }
  {
    const pan = getStatus(state.player, 'panache');
    if (pan > 0 && state.cardsPlayedThisTurn > 0 && state.cardsPlayedThisTurn % 5 === 0) {
      state.log.push('神气制胜：本回合第 ' + state.cardsPlayedThisTurn + ' 张牌，对所有敌人造成 ' + pan + ' 点伤害');
      for (const e of aliveEnemies(state)) applyDamage(data, state, e, pan, { ignoreBlock: false });
      checkBattleEnd(state);
    }
  }
  if (def.type === 'attack' && getStatus(state.player, 'calamity') > 0) {
    const pool = [...data.cards.values()].filter((c) => c.type === 'attack' && c.class !== 'special' && c.rarity !== 'basic');
    if (pool.length) {
      const pick = pool[rng.int(0, pool.length - 1)]!;
      state.hand.push(makeCard(pick.id));
      state.log.push('劫难：将「' + pick.zh + '」加入手牌');
    }
  }
  if (def.type === 'attack' && (state.player.statuses.get('vigor') ?? 0) > 0) {
    state.player.statuses.set('vigor', 0);
  }
  if (boolPassive(state, 'multihit_first_card') && state.cardsPlayedThisCombat === 1 && def.type !== 'power') {
    ensureLiveTarget();
    state.log.push('投斧：本场第一张牌额外结算一次');
    runEffects(ctx, effectsOf(data, playInst));
  }
  // 延迟到卡牌主体效果结算后再触发 on_card_played（确保「心神不宁」等 hand_empty 牌不被不休陀螺提前抽牌破坏）
  fireRelicTrigger(ctx, 'on_card_played');

  const after = state.enemies.map((e) => e.hp);
  const killed = after.some((hp, i) => hp <= 0 && before[i]! > 0);
  (state as BattleState & { __lastKill?: boolean }).__lastKill = killed;
  if (killed) {
    for (const e of effectsOf(data, playInst)) {
      if (e.op === 'kill_gold') state.gold = (state.gold ?? 0) + Number(e.amount ?? 0);
    }
    state.killsThisCombat++;
    fireRelicTrigger(ctx, 'on_kill');
    triggerStatuses(ctx, state.player, 'owner_kill');
    spreadPoisonOnDeaths(state, before);
  }

  const cardExhausts = def.type === 'power'
    || (def.type === 'status' && canPlayStatus)
    || card.exhaust === true
    || cardKeywords(def, playInst.upgraded).includes('exhaust')
    || effectsOf(data, playInst).some((e) => e.op === 'exhaust' && e.target === 'self');
  if (!cardExhausts && getStatus(state.player, 'nostalgia') > 0 && !state.nostalgiaUsedThisTurn
    && (def.type === 'attack' || def.type === 'skill')) {
    state.nostalgiaUsedThisTurn = true;
    state.drawPile.push(card);
    state.log.push(`怀旧：${def.id} 被置于抽牌堆顶部`);
    if (state.player.hp <= 0) tryRevive(ctx);
    flushHpLossTriggers(data, state, rng, tracker);
    checkBattleEnd(state);
    if (state.phase === 'victory' || state.phase === 'defeat') {
      state.pendingPick = null; state.pendingCardChoose = null;
    }
    return { ok: true, energySpent };
  }
  if ((card as CardInstance & { __returningToHand?: boolean }).__returningToHand) {
    (card as CardInstance & { __returningToHand?: boolean }).__returningToHand = false;
  } else if (def.type === 'power' || (def.type === 'status' && canPlayStatus)) {
    state.exhaustPile.push(card);
  } else if (cardExhausts) {
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = def.id;
    onPlayerExhausts(data, state, rng, 1);
  } else {
    state.discardPile.push(card);
  }

  if (state.player.hp <= 0) tryRevive(ctx);
  flushHpLossTriggers(data, state, rng, tracker);
  checkBattleEnd(state);
  if (state.phase === 'victory' || state.phase === 'defeat') {
    state.pendingPick = null;
    state.pendingCardChoose = null;
  }

  return { ok: true, energySpent };
}

registerEffectRuntime(executeOne, playCardWithoutCost, playCard);
