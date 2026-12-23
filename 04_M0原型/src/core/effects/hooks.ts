// 效果解释器触发钩子与遗物总线：状态时机、符/随从/亡语、玩家钩子、遗物触发、复活

import type {
  GameData, BattleState, Effect, Combatant, EnemyInstance,
  RelicDef, SummonInstance,
} from '../types.ts';
import type { Rng } from '../rng.ts';
import {
  getStatus, addStatus, drawCards, checkBattleEnd,
} from '../state.ts';
import { computeAttackDamage, applyDamage, gainBlock } from '../damage.ts';
import { minionHasKeyword, sumBoardPassive } from '../races.ts';
import {
  type EffectContext, type RelicWhen,
  runEffects, stateEnded, aliveEnemies,
} from './helpers.ts';

/** DoT 类状态由 resolveDot 统一结算，此处跳过以免重复结算（bleed 触发时机是 damaged_by_attack，不在此列） */
export const DOT_STATUS_IDS = new Set(['poison', 'burn']);

/** 派发一次「状态持有者身上某个时机」的触发 */
export function triggerStatuses(
  ctx: EffectContext,
  holder: Combatant | SummonInstance,
  timing: string,
): void {
  for (const [id, stacks] of [...holder.statuses.entries()]) {
    if (stacks <= 0) continue;
    if (DOT_STATUS_IDS.has(id)) continue;
    const def = ctx.data.statuses.get(id);
    if (!def?.trigger || def.trigger.on !== timing) continue;
    const sub: EffectContext = { ...ctx, self: holder as Combatant };
    runEffects(sub, def.trigger.effects);
  }
}

/** 触发一次符的效果（号令 / 万符齐发 / 回合末自动结算共用） */
export function runRuneAction(ctx: EffectContext, s: SummonInstance): void {
  const def = ctx.data.summons.get(s.defId);
  if (!def) return;
  const { data, state, rng } = ctx;
  const player = state.player;
  const boost = getStatus(player, 'summon_boost');
  const swift = getStatus(player, 'summon_swift');
  const kindBonus = getStatus(player, 'summon_kind_bonus');
  const kinds = new Set(state.summons.filter((x) => x.hp > 0).map((x) => x.defId)).size;
  const strength = getStatus(s, 'strength');
  const runeBonus = getStatus(player, 'rune_damage_bonus');
  const act = def.action as {
    type?: string; damage?: number; target?: string; status?: string;
    stacks?: number; amount?: number; effects?: Effect[];
  };
  if (act.type === 'charge') {
    runEffects(ctx, act.effects ?? []);
    const tamp = getStatus(player, 'thunder_amp');
    if (tamp > 0) {
      for (const foe of aliveEnemies(state)) {
        applyDamage(data, state, foe, tamp, { ignoreBlock: false });
      }
      checkBattleEnd(state);
    }
    return;
  }
  if (act.type === 'attack') {
    const times = def.keywords?.includes('windfury') || def.keywords?.includes('multi') ? 2 : 1;
    for (let i = 0; i < times; i++) {
      const alive = aliveEnemies(state);
      if (!alive.length) break;
      const targets = act.target === 'all_enemies' ? alive : [rng.pick(alive)];
      for (const t of targets) {
        const base = (act.damage ?? 0) + boost + strength + kindBonus * kinds + runeBonus + (swift > 0 && i === 0 ? swift : 0);
        if (base > 0) applyDamage(data, state, t, base, { isAttack: true });
      }
    }
    return;
  }
  if (act.type === 'buff' && act.status) { addStatus(player, act.status, act.stacks ?? 1); return; }
  if (act.type === 'heal') { player.hp = Math.min(player.maxHp, player.hp + (act.amount ?? 0)); return; }
  if (act.type === 'block') { gainBlock(data, state, act.amount ?? 0); return; }
  if (act.type === 'energy') {
    const n = act.amount ?? 1;
    state.energy += n;
    state.log.push(`「${def.zh}」提供 ${n} 点费用`);
    return;
  }
  if (act.type === 'random_buff') {
    const st = rng.pick(['strength', 'dexterity']);
    addStatus(player, st, act.stacks ?? 1);
  }
}

/** 结算本回合阵亡随从的亡语 */
export function processDeathrattles(ctx: EffectContext): void {
  const { data, state } = ctx;
  const list = state.pendingDeathrattles ?? [];
  if (!list.length) return;
  state.pendingDeathrattles = [];
  const undeadCount = state.raceCounts?.undead ?? 0;
  for (const defId of list) {
    const def = data.summons.get(defId);
    const isUndead = def?.race === 'undead';
    triggerStatuses(ctx, state.player, 'summon_dies');
    if (isUndead && undeadCount >= 2) {
      for (const enemy of aliveEnemies(state)) {
        applyDamage(data, state, enemy, 4, { ignoreBlock: false });
      }
      state.log.push('亡灵羁绊(2)：亡灵随从阵亡对全体敌人造成 4 点伤害');
    }
    if (isUndead && undeadCount >= 5) {
      const healAmt = Math.min(3, Math.max(0, state.player.maxHp - state.player.hp));
      if (healAmt > 0) state.player.hp += healAmt;
    }
    if (!def?.deathrattle) continue;
    state.log.push(`亡语触发：${def.zh}`);
    runEffects(ctx, def.deathrattle as Effect[]);
    if (isUndead && undeadCount >= 5) {
      state.log.push(`亡灵羁绊(5)：${def.zh} 亡语额外触发一次`);
      runEffects(ctx, def.deathrattle as Effect[]);
    }
  }
}

/** 随从单次攻击命中结算（供手操攻击与连携复用） */
export function executeMinionStrike(
  data: GameData,
  state: BattleState,
  _rng: Rng,
  _tracker: { unimplemented: Set<string>; warnings: string[] },
  s: SummonInstance,
  enemy: EnemyInstance,
): number {
  const def = data.summons.get(s.defId);
  if (!def || enemy.hp <= 0) return 0;
  const strength = getStatus(s, 'strength');
  const boost = getStatus(state.player, 'summon_boost');
  const swift = !s.hasAttacked ? getStatus(state.player, 'summon_swift') : 0;
  const kindBonus = getStatus(state.player, 'summon_kind_bonus');
  const kinds = kindBonus > 0 ? new Set(state.summons.filter((x) => x.hp > 0).map((x) => x.defId)).size : 0;
  const dmg = Math.max(1, s.atk + strength + boost + swift + kindBonus * kinds);
  const hpLost = applyDamage(data, state, enemy, dmg, { isAttack: true, attacker: s as unknown as Combatant });
  const enemyDef = data.enemies.get(enemy.defId);
  state.log.push(`随从「${def.zh}」攻击「${enemyDef?.zh ?? enemy.defId}」，造成 ${dmg} 点伤害`);

  if (hpLost > 0 && (minionHasKeyword(data, state, s, 'lifesteal') || getStatus(state.player, 'summon_lifesteal') > 0)) {
    const beforeHp = state.player.hp;
    state.player.hp = Math.min(state.player.maxHp, beforeHp + hpLost);
    onPlayerHealed({ data, state, rng: _rng, self: state.player, cardTarget: null, source: 'status', tracker: _tracker }, hpLost, state.player.hp - beforeHp);
    state.log.push(`吸血：回复 ${hpLost} 点生命`);
  }

  if (enemy.hp > 0) {
    const race = s.race ?? def.race;
    const nature3 = (state.raceCounts?.nature ?? 0) >= 3 && race === 'nature';
    const dragon3 = (state.raceCounts?.dragon ?? 0) >= 3 && race === 'dragon';
    const bleed = (def.on_hit_bleed ?? 0) + (nature3 && (def.on_hit_bleed ?? 0) > 0 ? 1 : 0);
    const poison = (def.on_hit_poison ?? 0) + (nature3 && (def.on_hit_poison ?? 0) > 0 ? 1 : 0);
    const burn = (def.on_hit_burn ?? 0) + (dragon3 ? 2 : 0);
    if (bleed > 0) addStatus(enemy, 'bleed', bleed);
    if (poison > 0) addStatus(enemy, 'poison', poison);
    if (burn > 0) addStatus(enemy, 'burn', burn);
  }
  return hpLost;
}

/** 丹修「毒体」：中毒的敌人死亡时，其中毒层数扩散给其他敌人 */
export function spreadPoisonOnDeaths(state: BattleState, before: number[]): void {
  const stacks = getStatus(state.player, 'poison_death_spread');
  if (stacks <= 0) return;
  state.enemies.forEach((e, i) => {
    if (e.hp > 0 || (before[i] ?? 0) <= 0) return;
    const p = getStatus(e, 'poison');
    if (p <= 0) return;
    for (const o of state.enemies) {
      if (o !== e && o.hp > 0) addStatus(o, 'poison', p * stacks);
    }
  });
}

/** 治疗联动钩子 */
export function onPlayerHealed(ctx: EffectContext, rawAmount: number, actualGained: number): void {
  const { data, state } = ctx;
  if (rawAmount <= 0) return;
  const bonus = getStatus(state.player, 'heal_bonus');
  if (bonus > 0) {
    const alive = aliveEnemies(state);
    if (alive.length) {
      const foe = ctx.rng.pick(alive);
      applyDamage(data, state, foe, rawAmount, { ignoreBlock: false });
      state.log.push(`药王真经：回血引动药力，对敌人造成 ${rawAmount} 点伤害`);
      checkBattleEnd(state);
    }
  }
  const hts = getStatus(state.player, 'heal_to_strength');
  if (hts > 0) {
    addStatus(state.player, 'strength', hts);
    state.log.push(`锻骨经：回血获得 ${hts} 点力量`);
  }
  const otb = getStatus(state.player, 'overheal_to_block');
  if (otb > 0) {
    const excess = Math.max(0, rawAmount - actualGained);
    const blk = excess + otb;
    grantPlayerBlock(ctx, blk);
    state.log.push(`噬魂铠：回血转化 ${blk} 点格挡`);
  }
}

/** 执行多段攻击伤害结算 */
export function dealAttackDamage(
  ctx: EffectContext,
  target: Combatant,
  base: number,
  times = 1,
  lifesteal = false,
  noStrength = false,
  ignoreBlock = false,
): number {
  let totalHp = 0;
  const P = ctx.state.relicPassives;
  let relicFlat = 0;
  if (P) {
    relicFlat += P.attack_flat ?? 0;
    if (ctx.cardUpgraded) relicFlat += P.attack_flat_upgraded ?? 0;
    const strikeFlat = P.strike_flat ?? 0;
    if (strikeFlat > 0 && ctx.cardId) {
      const def = ctx.data.cards.get(ctx.cardId);
      if (def?.tags?.includes('strike')) relicFlat += strikeFlat;
    }
  }
  if (ctx.cardInst?.retainDamageBonus) relicFlat += ctx.cardInst.retainDamageBonus;
  if (ctx.cardId === 'special_flying_sword') {
    const fsb = getStatus(ctx.state.player, 'flying_sword_bonus');
    if (fsb > 0) relicFlat += fsb;
  }
  if (ctx.state.relics.includes('relic_akabeko') && !ctx.state.relicCounters.has('__akabeko')) {
    ctx.state.relicCounters.set('__akabeko', 1);
    relicFlat += 8;
  }
  for (let i = 0; i < times; i++) {
    if (target.hp <= 0) break;
    const bonus = getStatus(ctx.self, 'attack_bonus_turn');
    let pct = ctx.firstAttackUsed ? 0 : getStatus(ctx.self, 'first_attack_bonus');
    if (ctx.state.attacksPlayedThisTurn === 1) pct += getStatus(ctx.self, 'first_attack_bonus_hp_cost');
    if (pct > 0) ctx.firstAttackUsed = true;
    let dmg = computeAttackDamage({
      data: ctx.data, attacker: ctx.self, defender: target,
      base: base + bonus, flatBonus: relicFlat, pctBonus: pct, relics: ctx.state.relics,
      noStrength, state: ctx.state,
    });
    const bootMin = P?.boot_min ?? 0;
    if (bootMin > 0 && dmg > 0 && dmg < bootMin) dmg = bootMin;
    if (P?.pen_nib && ctx.state.attacksPlayedThisCombat > 0 && ctx.state.attacksPlayedThisCombat % 10 === 0) {
      dmg *= 2;
    }
    const hpBefore = target.hp;
    const lost = applyDamage(ctx.data, ctx.state, target, dmg, { isAttack: true, ignoreBlock });
    if (target !== ctx.state.player && hpBefore > 0 && target.hp <= 0) {
      (ctx.state as BattleState & { __lastKill?: boolean }).__lastKill = true;
    }
    if (lost > 0 && target !== ctx.state.player) {
      triggerStatuses({ ...ctx, attacker: ctx.self, cardTarget: target }, target, 'damaged_by_attack');
    }
    totalHp += lost;
  }
  if (ctx.self === ctx.state.player && target !== ctx.state.player && target.hp > 0) {
    const boa = getStatus(ctx.state.player, 'bleed_on_attack');
    if (boa > 0) addStatus(target, 'bleed', boa);
  }
  if (lifesteal && totalHp > 0) {
    const beforeHp = ctx.state.player.hp;
    ctx.state.player.hp = Math.min(ctx.state.player.maxHp, beforeHp + totalHp);
    onPlayerHealed(ctx, totalHp, ctx.state.player.hp - beforeHp);
  }
  return totalHp;
}

/** 玩家获得格挡及触发联动 */
export function onPlayerGainsBlock(ctx: EffectContext, amount: number): void {
  const { state } = ctx;
  // damage_on_block 与 heal_on_block 由 statuses.json owner_gains_block 统一触发，此处不再重复硬编码
  triggerStatuses(ctx, state.player, 'owner_gains_block');
  const spb = getStatus(state.player, 'strength_per_block');
  if (spb > 0 && amount >= 10) addStatus(state.player, 'strength', Math.floor(amount / 10) * spb);
  const first = getStatus(state.player, 'block_bonus_first');
  const extState = state as BattleState & { __blockBonusUsed?: boolean };
  if (first > 0 && !extState.__blockBonusUsed) {
    extState.__blockBonusUsed = true;
    state.player.block += first;
  }
}

/** 为玩家增加格挡并派发获得格挡钩子（所有 block 类原语统一复用） */
export function grantPlayerBlock(ctx: EffectContext, amount: number): void {
  gainBlock(ctx.data, ctx.state, amount);
  onPlayerGainsBlock(ctx, amount);
}

/** 玩家失去生命时的触发钩子 */
export function onPlayerLosesHp(ctx: EffectContext, lost: number): void {
  const { data, state } = ctx;
  if (lost <= 0) return;
  if (ctx.source === 'card' && (state.raceCounts?.demon ?? 0) >= 2) {
    addStatus(state.player, 'strength', 1);
    state.log.push('恶魔羁绊(2)：卡牌自伤获得 1 点力量');
  }
  const lossAoe = sumBoardPassive(data, state, 'on_self_hp_loss_aoe');
  if (lossAoe > 0) {
    for (const enemy of aliveEnemies(state)) {
      applyDamage(data, state, enemy, lossAoe, { ignoreBlock: false });
    }
    state.log.push(`魔神反噬：对全体敌人造成 ${lossAoe} 点伤害`);
  }
  // 清零已在本钩子内同步派发的失血计数，避免 flushHpLossTriggers 重复触发造成血溅 3× 伤
  if ((state.pendingHpLossTriggers ?? 0) > 0) state.pendingHpLossTriggers = Math.max(0, (state.pendingHpLossTriggers ?? 0) - 1);
  triggerStatuses(ctx, state.player, 'owner_loses_hp');
  state.lostHpThisTurn = (state.lostHpThisTurn ?? 0) + lost;
  triggerStatuses(ctx, state.player, 'owner_hurt');
  const madness = getStatus(state.player, 'strength_on_self_damage');
  if (madness > 0) addStatus(state.player, 'strength', Math.floor(lost / 5) * madness);
  for (const relicId of state.relics) {
    const relic = ctx.data.relics.get(relicId);
    if (relic?.trigger !== 'on_lose_hp') continue;
    for (const e of relic.effects) {
      if (e.op === 'block' && e.amount_from_lost_hp === true) {
        const mult = Number(e.multiplier ?? 2);
        gainBlock(ctx.data, state, lost * mult, false);
      }
    }
  }
  fireRelicTrigger(ctx, 'on_lose_hp');
  if (state.relics.includes('relic_demon_tongue') && !state.relicUsedThisTurn.has('relic_demon_tongue')
    && state.player.hp > 0) {
    state.relicUsedThisTurn.add('relic_demon_tongue');
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + lost);
    state.log.push('恶魔之舌：回复等量生命');
  }
}

/** 消耗牌时的连锁效果 */
export function onPlayerExhausts(data: GameData, state: BattleState, rng: Rng, count: number): void {
  if (count <= 0) return;
  state.cardsExhaustedThisCombat = (state.cardsExhaustedThisCombat ?? 0) + count;
  const lightCtx: EffectContext = {
    data, state, rng, self: state.player, cardTarget: null, source: 'status',
    tracker: { unimplemented: new Set(), warnings: [] },
  };
  for (let i = 0; i < count; i++) {
    fireRelicTrigger(lightCtx, 'on_exhaust');
    // exhaust_draw/block/poison/burn/energy 均由 statuses.json owner_exhausts 统一触发（不再双倍硬编码）
    const enBefore = state.energy;
    triggerStatuses(lightCtx, state.player, 'owner_exhausts');
    const enGained = Math.max(0, state.energy - enBefore);
    if (enGained > 0 && getStatus(state.player, 'exhaust_energy') > 0) {
      const used = state.exhaustEnergyThisTurn ?? 0;
      const cap = 2;
      const allowed = Math.max(0, cap - used);
      if (enGained > allowed) {
        state.energy = enBefore + allowed;
      }
      state.exhaustEnergyThisTurn = used + Math.min(enGained, allowed);
    }
  }
  fireCountTriggers(lightCtx);
}

function relicPerTurn(relic: RelicDef): boolean {
  return (relic.limit as { per_turn?: boolean } | undefined)?.per_turn === true;
}

function relicConditionOk(
  data: GameData,
  state: BattleState,
  relic: RelicDef,
  override?: Record<string, unknown>,
): boolean {
  const cond = (override ?? relic.condition) as { type?: string; value?: unknown } | undefined;
  if (!cond?.type) return true;
  const numCond = (d: number): number => (typeof cond.value === 'number' ? cond.value : d);
  switch (cond.type) {
    case 'enemy_is_elite':
      return state.enemies.some((e) => e.kind === 'elite');
    case 'enemy_is_elite_or_boss':
      return state.enemies.some((e) => e.kind !== 'normal' && e.hp > 0);
    case 'turn_number_at_most':
      return state.turn <= numCond(1);
    case 'turn_number_at_least':
      return state.turn >= numCond(1);
    case 'turn_number':
      return state.turn === numCond(1);
    case 'enemy_is_boss':
      return state.enemies.some((e) => e.kind === 'boss' && e.hp > 0);
    case 'block_at_most':
      return state.player.block <= numCond(0);
    case 'block_at_least':
      return state.player.block >= numCond(10);
    case 'last_turn_cards_at_most':
    case 'last_turn_attacks_at_most':
      if (state.turn <= 1) return false;
      return cond.type === 'last_turn_cards_at_most'
        ? Number(state.lastTurnCardsPlayed ?? 0) <= numCond(3)
        : Number(state.lastTurnAttacksPlayed ?? 0) <= numCond(0);
    case 'card_type': {
      const id = state.lastExhaustedCardId ?? state.lastPlayedCardId;
      const def = id ? data.cards.get(id) : undefined;
      return def?.type === cond.value;
    }
    case 'card_type_first_this_turn': {
      const curType = state.lastPlayedCardId ? data.cards.get(state.lastPlayedCardId)?.type : undefined;
      if (cond.value === 'attack') return curType === 'attack' && state.attacksPlayedThisTurn === 1;
      if (cond.value === 'skill') return curType === 'skill' && state.skillsPlayedThisTurn === 1;
      if (cond.value === 'power') return curType === 'power' && (state.powersPlayedThisTurn ?? 0) === 1;
      return false;
    }
    case 'last_turn_energy_at_least':
      if (state.turn <= 1) return false;
      return Number(state.lastTurnEnergyLeft ?? 0) >= numCond(1);
    case 'turn_number_mod':
      return state.turn % numCond(3) === 0;
    case 'hp_below_pct':
      return state.player.hp * 100 <= state.player.maxHp * numCond(50);
    case 'hp_at_least_pct':
      return state.player.hp * 100 >= state.player.maxHp * numCond(50);
    case 'no_attack_this_turn':
      return state.attacksPlayedThisTurn === 0;
    case 'attacks_played_at_most':
      return state.attacksPlayedThisTurn <= numCond(3);
    case 'cards_played_at_most':
      return state.cardsPlayedThisTurn <= numCond(3);
    case 'hand_empty':
      return state.hand.length === 0;
    case 'hand_at_least':
      return state.hand.length >= numCond(1);
    case 'no_potion':
      return Number(state.potionCount ?? 0) === 0;
    case 'cards_in_hand_at_most':
      return state.hand.length <= numCond(0);
    case 'card_cost_at_least':
      return Number(state.lastPlayedCost ?? 0) >= numCond(2);
    case 'card_id':
      return state.lastPlayedCardId === cond.value;
    case 'after_rest':
      return (state as BattleState & { __afterRest?: boolean }).__afterRest === true;
    default:
      return true;
  }
}

function onceUsed(state: BattleState, key: string): boolean {
  return state.relicCounters.has(`__once:${key}`);
}

/** 派发一次遗物时机 */
export function fireRelicTrigger(ctx: EffectContext, when: RelicWhen): void {
  const { data, state } = ctx;
  if (stateEnded(state)) return;
  if (when === 'on_death') return;
  for (const relicId of state.relics) {
    const relic = data.relics.get(relicId);
    if (!relic) continue;
    if (relic.id === 'relic_pumpkin_candle'
      && (state as BattleState & { __run?: { pumpkinExpired?: boolean } }).__run?.pumpkinExpired) continue;

    if (relic.trigger === when && relicConditionOk(data, state, relic)) {
      let effects = relic.effects;
      if (when === 'on_lose_hp') {
        effects = effects.filter((e) => !(e.op === 'block' && e.amount_from_lost_hp === true));
      }
      const lim = relic.limit as { per_turn?: boolean; once_per_combat?: boolean } | undefined;
      const blocked = (relicPerTurn(relic) && state.relicUsedThisTurn.has(relicId))
        || (lim?.once_per_combat === true && onceUsed(state, `${relicId}:${when}`));
      if (!blocked && effects.length) {
        runEffects(ctx, effects, 1);
        if (relicPerTurn(relic)) state.relicUsedThisTurn.add(relicId);
        if (lim?.once_per_combat === true) state.relicCounters.set(`__once:${relicId}:${when}`, 1);
      }
    }

    const extras = relic.extra_triggers ?? [];
    for (let ei = 0; ei < extras.length; ei++) {
      const extra = extras[ei]!;
      if (extra.trigger !== when) continue;
      if (!relicConditionOk(data, state, relic, extra.condition)) continue;
      const key = `${relicId}:${when}:${ei}`;
      if (extra.limit?.per_turn === true && state.relicUsedThisTurn.has(key)) continue;
      if (extra.limit?.once_per_combat === true && onceUsed(state, key)) continue;
      if (!extra.effects?.length) continue;
      runEffects(ctx, extra.effects, 1);
      if (extra.limit?.per_turn === true) state.relicUsedThisTurn.add(key);
      if (extra.limit?.once_per_combat === true) state.relicCounters.set(`__once:${key}`, 1);
    }
  }
}

const COUNT_FIELD: Record<string, keyof BattleState> = {
  cards_played: 'cardsPlayedThisCombat',
  attacks_played: 'attacksPlayedThisCombat',
  skills_played: 'skillsPlayedThisCombat',
  cards_exhausted: 'cardsExhaustedThisCombat',
};

const TURN_COUNT_FIELD: Record<string, keyof BattleState> = {
  cards_played: 'cardsPlayedThisTurn',
  attacks_played: 'attacksPlayedThisTurn',
  skills_played: 'skillsPlayedThisTurn',
};

/** 计数类遗物触发 */
export function fireCountTriggers(ctx: EffectContext): void {
  const { data, state } = ctx;
  if (stateEnded(state)) return;
  for (const relicId of state.relics) {
    const relic = data.relics.get(relicId);
    if (!relic || relic.trigger !== 'count_trigger') continue;
    const cfg = relic.count as { what?: string; every?: number; per?: string } | undefined;
    const perTurn = cfg?.per === 'turn';
    const field = cfg?.what ? (perTurn ? TURN_COUNT_FIELD[cfg.what] : COUNT_FIELD[cfg.what]) : undefined;
    const every = cfg?.every ?? 0;
    if (!field || every <= 0) continue;
    const cur = Number(state[field] ?? 0);
    let last: number;
    if (perTurn) {
      const turnMark = state.relicCounters.get(`__turnof:${relicId}`);
      if (turnMark !== state.turn) {
        last = 0;
        state.relicCounters.set(relicId, 0);
        state.relicCounters.set(`__turnof:${relicId}`, state.turn);
      } else {
        last = state.relicCounters.get(relicId) ?? 0;
      }
    } else {
      last = state.relicCounters.get(relicId) ?? 0;
    }
    if (cur - last < every) continue;
    const times = Math.floor((cur - last) / every);
    state.relicCounters.set(relicId, last + times * every);
    for (let i = 0; i < times; i++) {
      if (stateEnded(state)) break;
      runEffects(ctx, relic.effects, 1);
    }
  }
}

/** 死亡时复活（死愿/不死身 → 瓶中仙 → 遗物复活） */
export function tryRevive(ctx: EffectContext): boolean {
  const { data, state } = ctx;
  if (state.player.hp > 0) return false;
  // 1) 战斗状态复活（死愿/不死身）
  if (!state.reviveUsed) {
    const wish = getStatus(state.player, 'revive_with_strength');
    const once = getStatus(state.player, 'revive_once');
    if (wish > 0 || once > 0) {
      const pct = (wish > 0 ? wish : once) || 50;
      state.player.hp = Math.max(1, Math.floor((state.player.maxHp * pct) / 100));
      state.player.block = 0;
      if (wish > 0) addStatus(state.player, 'strength', 5);
      state.reviveUsed = true;
      state.log.push(wish > 0 ? `死愿生效：以 ${pct}% 生命复活，力量 +5` : `不死身生效：以 ${pct}% 生命复活`);
      return true;
    }
  }
  // 2) 瓶中仙（potion_fairy）：致死自动消耗 1 瓶，回复 30% 最大生命（不占遗物复活标记）
  if (Array.isArray(state.potions)) {
    const fi = state.potions.indexOf('potion_fairy');
    if (fi >= 0) {
      state.potions.splice(fi, 1);
      state.potionsAutoUsed = state.potionsAutoUsed ?? [];
      state.potionsAutoUsed.push('potion_fairy');
      state.potionCount = state.potions.length;
      const healHp = Math.max(1, Math.floor(state.player.maxHp * 0.3));
      state.player.hp = healHp;
      state.player.block = 0;
      state.log.push(`瓶中仙生效：自动消耗并回复 ${healHp} 点生命`);
      return true;
    }
  }
  if (state.reviveUsed || !state.reviveAllowed) return false;
  let relic: RelicDef | undefined;
  let pct = 50;
  for (const relicId of state.relics) {
    const r = data.relics.get(relicId);
    if (!r || r.trigger !== 'on_death') continue;
    const rev = r.effects.find((e) => e.op === 'revive');
    if (!rev) continue;
    relic = r;
    pct = typeof rev.hp_pct === 'number' ? rev.hp_pct : 50;
    break;
  }
  if (!relic) return false;
  state.player.hp = Math.max(1, Math.floor((state.player.maxHp * pct) / 100));
  state.player.block = 0;
  state.reviveUsed = true;
  return true;
}
