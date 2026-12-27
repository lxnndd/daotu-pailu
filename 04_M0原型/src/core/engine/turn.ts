// 回合状态机：追踪器、状态结算/衰减、战斗开始、玩家回合起止

import type { GameData, BattleState, Combatant, EnemyInstance, SummonInstance } from '../types.ts';
import type { Rng } from '../rng.ts';
import { getStatus, addStatus, setStatus, drawCards, makeCard, checkBattleEnd, cardKeywords, canUpgradeInstance } from '../state.ts';
import { applyDamage, gainBlock } from '../damage.ts';
import {
  runEffects, fireRelicTrigger, tryRevive, pendingPickCount, triggerStatuses, onPlayerExhausts,
  collectRelicPassives, passiveOf, flushHpLossTriggers, playCardWithoutCost, type EffectContext,
} from '../effects.ts';
import { rollNextMove } from '../enemyAI.ts';
import { countDeckRaces, minionHasKeyword } from '../races.ts';
import { summonPhase } from './phases.ts';

export interface Tracker {
  unimplemented: Set<string>;
  warnings: string[];
}

export function triggerShieldBreak(
  data: GameData, state: BattleState, rng: Rng, unitName: string,
): number {
  const candidates: { enemy: EnemyInstance; statusId: string; stacks: number }[] = [];
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    for (const [sid, stks] of e.statuses.entries()) {
      if (stks > 0 && data.statuses.get(sid)?.is_debuff === false) {
        candidates.push({ enemy: e, statusId: sid, stacks: stks });
      }
    }
  }
  if (!candidates.length) return 0;
  const pick = rng.pick(candidates);
  const removed = Math.min(2, pick.stacks);
  const left = pick.stacks - removed;
  setStatus(pick.enemy, pick.statusId, left);
  const statusZh = data.statuses.get(pick.statusId)?.zh ?? pick.statusId;
  state.log.push(`「${unitName}」屏蔽：清除了敌方 ${removed} 层「${statusZh}」`);
  return removed;
}

export function newTracker(): Tracker {
  return { unimplemented: new Set(), warnings: [] };
}

export function baseCtx(data: GameData, state: BattleState, rng: Rng, self: Combatant, tracker: Tracker): EffectContext {
  return { data, state, rng, self, cardTarget: null, source: 'status', tracker };
}

/** 回合末 DoT 结算（中毒/流血/灼烧等由 statuses.json 的 trigger 定义） */
export function resolveDot(ctx: EffectContext, holder: Combatant, timing = 'owner_turn_end'): void {
  for (const [id, stacks] of [...holder.statuses.entries()]) {
    if (stacks <= 0) continue;
    const def = ctx.data.statuses.get(id);
    if (!def?.trigger || def.trigger.on !== timing) continue;
    for (const e of def.trigger.effects) {
      if (e.op === 'lose_hp') {
        let amount = typeof e.amount_from === 'string'
          ? getStatus(holder, (e.amount_from as string).replace('self.', ''))
          : (e.amount as number) ?? 0;
        if (id === 'poison' && holder !== ctx.state.player) {
          const amp = getStatus(ctx.state.player, 'poison_amp');
          if (amp > 0) amount = Math.floor(amount * (1 + amp / 100));
          const dotAmp = getStatus(ctx.state.player, 'dot_amp');
          if (dotAmp > 0) amount = Math.floor(amount * (1 + dotAmp / 100));
          if (getStatus(ctx.state.player, 'poison_no_decay_double') > 0) amount *= 2;
        }
        if (id === 'burn' && holder !== ctx.state.player) {
          amount += getStatus(ctx.state.player, 'burn_amp');
        }
        if (amount > 0) {
          applyDamage(ctx.data, ctx.state, holder, amount, { ignoreBlock: true });
          if (id === 'poison' && holder !== ctx.state.player) {
            for (const u of ctx.state.summons) {
              if (u.hp > 0 && u.defId === 'summon_rusty_shield') {
                u.maxHp += stacks;
                u.hp += stacks;
                ctx.state.log.push(`「生锈的叹息之盾」吸收中毒，生命 +${stacks}`);
              }
            }
          }
        }
      } else if (e.op === 'damage') {
        let amount = typeof e.amount_from === 'string'
          ? getStatus(holder, (e.amount_from as string).replace('self.', ''))
          : (e.amount as number) ?? 0;
        if (typeof (e as { multiplier?: number }).multiplier === 'number') amount *= (e as { multiplier: number }).multiplier;
        if (id === 'burn' && holder !== ctx.state.player) amount += getStatus(ctx.state.player, 'burn_amp');
        if ((id === 'burn' || id === 'poison') && holder !== ctx.state.player) {
          const dotAmp = getStatus(ctx.state.player, 'dot_amp');
          if (dotAmp > 0) amount = Math.ceil(amount * (1 + dotAmp / 100));
        }
        if (amount > 0) applyDamage(ctx.data, ctx.state, holder, amount, { ignoreBlock: !!(e as { ignore_block?: boolean }).ignore_block });
      }
    }
  }
}

/** 状态衰减 */
export function decayStatuses(data: GameData, holder: Combatant | SummonInstance, state?: BattleState): void {
  for (const [id, stacks] of [...holder.statuses.entries()]) {
    const def = data.statuses.get(id);
    if (!def) continue;
    if (id === 'burn' && state && holder !== state.player && getStatus(state.player, 'burn_no_decay') > 0) {
      continue;
    }
    if (id === 'poison' && state && holder !== state.player && getStatus(state.player, 'poison_no_decay_double') > 0) {
      continue;
    }
    if (id === 'confused' && state && (holder as { __confusedAppliedTurn?: number }).__confusedAppliedTurn === state.turn) {
      continue;
    }
    if (def.decay === 'turn_end_decrement') {
      setStatus(holder, id, stacks - 1);
    } else if (def.decay === 'turn_end_clear') {
      holder.statuses.delete(id);
    }
  }
}

// ─────────────── 战斗开始 ───────────────
export function startBattle(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'battle_start';
  const foeNames = state.enemies.map((e) => data.enemies.get(e.defId)?.zh ?? e.defId).join('、');
  if (foeNames) state.log.push(`⚔ 战斗开始：遭遇 ${foeNames}`);
  state.relicPassives = collectRelicPassives(data, state.relics);
  if (state.relics.includes('relic_paels_legion')) state.legionReady = true;
  if (passiveOf(state, 'ethereal_basics') === true) {
    for (const c of [...state.drawPile, ...state.discardPile, ...state.hand]) {
      const d = data.cards.get(c.defId);
      if (d?.rarity === 'basic') c.ethereal = true;
    }
  }
  const rr = (state as {
    __run?: { teaDiscourtesy?: boolean; giryaStrength?: number; eliteBuffStrength?: number };
  }).__run;
  if (rr) {
    if (rr.teaDiscourtesy) {
      for (let i = 0; i < 2; i++) state.drawPile.push(makeCard('status_dazed'));
      state.log.push('无礼之茶：洗入 2 张「晕眩」');
    }
    if (rr.giryaStrength) {
      addStatus(state.player, 'strength', rr.giryaStrength);
      state.log.push(`壶铃：累计力量 +${rr.giryaStrength}`);
    }
    if (rr.eliteBuffStrength && state.enemies.some((e) => e.kind === 'elite')) {
      for (const e of state.enemies) addStatus(e, 'strength', rr.eliteBuffStrength);
      state.log.push(`诅咒水壶：本幕精英获得 ${rr.eliteBuffStrength} 点力量`);
    }
  }
  if (!(state as { __lockRaceCounts?: boolean }).__lockRaceCounts) {
    const deckIds = [...state.hand, ...state.drawPile, ...state.discardPile].map((c) => c.defId);
    state.raceCounts = countDeckRaces(data, deckIds);
  }
  const rc = state.raceCounts ?? {};
  if ((rc.nature ?? 0) >= 5) {
    addStatus(state.player, 'dexterity', 2);
    if (!state.relicPassives?.no_potion) {
      const pool = [...data.potions.values()];
      if (pool.length) {
        const pick = pool[rng.int(0, pool.length - 1)]!;
        state.potionsGranted = state.potionsGranted ?? [];
        state.potionsGranted.push(pick.id);
      }
    }
    state.log.push('自然羁绊(5)：开场 +2 敏捷并补充 1 瓶药水');
  }
  if ((rc.human ?? 0) >= 2) {
    addStatus(state.player, 'strength', 2);
    state.log.push('人类羁绊(2)：开场 +2 力量');
  }
  if ((rc.demon ?? 0) >= 5) {
    state.player.hp = Math.max(1, state.player.hp - 5);
    addStatus(state.player, 'strength', 4);
    state.log.push('恶魔羁绊(5)：开场失去 5 生命并获得 4 力量');
  }
  for (const e of state.enemies) {
    e.nextMoveId = rollNextMove(data, state, e, rng);
  }
  startPlayerTurn(data, state, rng, tracker);
  if ((rc.mech ?? 0) >= 2) {
    gainBlock(data, state, 6, false);
    state.log.push('机械羁绊(2)：开场 +6 格挡');
  }
  if ((rc.dragon ?? 0) >= 5) {
    const idx = state.drawPile.findIndex((c) => data.cards.get(c.defId)?.race === 'dragon');
    if (idx >= 0 && state.hand.length < 10) {
      const [picked] = state.drawPile.splice(idx, 1);
      if (picked) state.hand.push(picked);
      state.log.push('龙族羁绊(5)：从抽牌堆检索 1 张龙族牌加入手牌');
    }
  }
  const prevPhase = state.phase;
  state.phase = 'battle_start';
  fireRelicTrigger(baseCtx(data, state, rng, state.player, tracker), 'combat_start');
  checkBattleEnd(state);
  if (state.phase === 'battle_start') state.phase = prevPhase;
}

// ─────────────── 玩家回合开始 ───────────────
export function startPlayerTurn(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.turn++;
  state.phase = 'player_turn_start';
  for (const id of [...state.player.statuses.keys()]) {
    if (id === 'posture') continue;
    const dec = data.statuses.get(id)?.decay;
    if (dec === 'turn_start_clear') state.player.statuses.delete(id);
    else if (dec === 'turn_start_decrement') setStatus(state.player, id, getStatus(state.player, id) - 1);
  }
  state.exhaustEnergyThisTurn = 0;
  (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn = false;
  if ((state.legionSleep ?? 0) > 0) {
    state.legionSleep = (state.legionSleep ?? 0) - 1;
    if (state.legionSleep === 0) state.legionReady = true;
  }
  state.nostalgiaUsedThisTurn = false;
  state.humanSynergyUsedTurn = false;
  state.elementalDiscountUsedTurn = false;
  if ((state.raceCounts?.nature ?? 0) >= 2 && state.player.hp > 0 && state.player.hp < state.player.maxHp) {
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
    state.log.push('自然羁绊(2)：回合开始回复 2 生命');
  }
  if (getStatus(state.player, 'no_card_block') > 0) {
    setStatus(state.player, 'no_card_block', getStatus(state.player, 'no_card_block') - 1);
  }
  if (state.returnToHandNextTurn?.length) {
    for (const item of state.returnToHandNextTurn) {
      state.hand.push(typeof item === 'string' ? makeCard(item) : item);
    }
    state.log.push('回手：下回合取回了牌');
    state.returnToHandNextTurn = [];
  }
  {
    const rb = getStatus(state.player, 'rolling_boulder');
    if (rb > 0) {
      for (const e of [...state.enemies]) {
        if (e.hp > 0) applyDamage(data, state, e, rb, { ignoreBlock: false });
      }
      addStatus(state.player, 'rolling_boulder', 5);
      state.log.push('滚石：对所有敌人造成 ' + rb + ' 点伤害（下次 ' + (rb + 5) + '）');
      checkBattleEnd(state);
      if (state.phase === 'victory' || state.phase === 'defeat') return;
    }
  }
  const prep = getStatus(state.player, 'prep_time');
  if (prep > 0) addStatus(state.player, 'vigor', prep);
  state.lostHpLastTurn = state.lostHpThisTurn ?? 0;
  state.lostHpThisTurn = 0;
  state.lastTurnCardsPlayed = state.cardsPlayedThisTurn ?? 0;
  state.lastTurnAttacksPlayed = state.attacksPlayedThisTurn ?? 0;

  const posture = getStatus(state.player, 'posture');
  if (getStatus(state.player, 'barricade') <= 0 && posture <= 0) {
    const retain = Number(passiveOf(state, 'block_retain') || 0);
    state.player.block = retain > 0 ? Math.min(state.player.block, retain) : 0;
  }
  if (posture > 0) setStatus(state.player, 'posture', 0);

  const ramp = state.energyStart + (state.turn - 1) * state.energyGrowth;
  state.energyMax = Math.min(state.energyCap, ramp);
  const keepEnergy = passiveOf(state, 'energy_retain') === true || state.relics.includes('relic_ice_cream');
  const carry = keepEnergy ? (state.carryEnergy ?? 0) : 0;
  state.energy = state.energyMax + getStatus(state.player, 'energy_cap_up') + carry;
  state.carryEnergy = 0;
  state.log.push(`── 第 ${state.turn} 回合开始（真元 ${state.energy}/${state.energyMax}）──`);
  if ((state.nextTurnEnergyBonus ?? 0) > 0) {
    state.energy += state.nextTurnEnergyBonus!;
    state.log.push(`额外能量：+${state.nextTurnEnergyBonus}`);
    state.nextTurnEnergyBonus = 0;
  }
  if ((state.overloadNextTurn ?? 0) > 0) {
    const lock = Math.min(state.energy, state.overloadNextTurn ?? 0);
    state.energy -= lock;
    state.overloadNextTurn = 0;
    state.log.push(`超限：本回合锁定 ${lock} 点能量`);
  }
  const hasWarMachine = state.summons.some((u) => u.hp > 0 && u.defId === 'summon_war_machine');
  const hasAliveElemental = state.summons.some(
    (u) => u.hp > 0 && u.kind === 'minion' && (u.race ?? data.summons.get(u.defId)?.race) === 'elemental',
  );
  if ((state.raceCounts?.elemental ?? 0) >= 2 && hasAliveElemental) {
    state.energy += 1;
    state.log.push('元素羁绊(2)：场上存在元素随从，额外 +1 能量');
  }
  for (const unit of state.summons) {
    if (unit.hp <= 0 || unit.kind !== 'minion') continue;
    const ud = data.summons.get(unit.defId);
    if (!ud) continue;
    if (ud.action.type === 'energy') {
      const amt = ud.action.amount ?? 1;
      state.energy += amt;
      state.log.push(`「${ud.zh}」提供 ${amt} 点能量`);
    } else if (ud.action.type === 'random_buff') {
      const st = rng.int(0, 1) === 0 ? 'strength' : 'dexterity';
      const stacks = ud.action.stacks ?? 1;
      addStatus(state.player, st, stacks);
      state.log.push(`「${ud.zh}」：获得 ${stacks} 层${st === 'strength' ? '力量' : '敏捷'}`);
    } else if (unit.defId === 'summon_mark999' && hasWarMachine) {
      gainBlock(data, state, 12);
      state.log.push('「马克999」与战争机器共鸣：获得 12 点格挡');
    }
    if (minionHasKeyword(data, state, unit, 'shield_break')) {
      triggerShieldBreak(data, state, rng, ud.zh);
    }
    if (ud.on_turn_start?.length) {
      const sCtx: EffectContext & { summonedUid?: number } = {
        data, state, rng, self: state.player, cardTarget: null, source: 'summon', tracker, summonedUid: unit.uid,
      };
      runEffects(sCtx, ud.on_turn_start as never);
    }
  }

  const allPileCards = [...state.hand, ...state.drawPile, ...state.discardPile];
  const hasPileCard = (id: string) => allPileCards.some((c) => c.defId === id);
  if (hasPileCard('status_waste_away')) state.energy = Math.max(0, state.energy - 1);
  state.statusDrawPenalty = hasPileCard('status_mind_rot') ? 1 : 0;
  const passiveCardCap = Number(passiveOf(state, 'max_cards_per_turn') || 0);
  const slothCap = hasPileCard('status_sloth') ? 3 : 0;
  state.cardPlayLimit = slothCap > 0 && passiveCardCap > 0 ? Math.min(slothCap, passiveCardCap) : (slothCap || passiveCardCap);

  if (state.delayed?.length) {
    const fire: number[] = [];
    for (const d of state.delayed) { d.turns--; if (d.turns <= 0) fire.push(d.amount); }
    state.delayed = state.delayed.filter((d) => d.turns > 0);
    for (const amt of fire) {
      for (const e of state.enemies) {
        if (e.hp > 0) applyDamage(data, state, e, amt, { ignoreBlock: true });
      }
      state.log.push(`延迟伤害爆发：全体 ${amt} 点`);
    }
    checkBattleEnd(state);
    if (state.phase === 'victory' || state.phase === 'defeat') return;
  }

  for (const s of state.summons) {
    if (s.kind !== 'minion') continue;
    s.hasAttacked = false;
    s.canAttack = true;
  }

  state.cardsPlayedThisTurn = 0;
  state.attacksPlayedThisTurn = 0;
  state.skillsPlayedThisTurn = 0;
  state.powersPlayedThisTurn = 0;
  state.gainedBlockThisTurn = 0;
  for (const c of state.hand) {
    if (c.freeThisTurn) { c.freeThisTurn = false; c.turnCost = null; c.costOverride = null; }
  }
  for (const pile of [state.drawPile, state.discardPile, state.exhaustPile]) {
    for (const c of pile) if (c.turnCost !== null && c.turnCost !== undefined) c.turnCost = null;
  }
  state.relicUsedThisTurn.clear();
  (state as BattleState & { __blockBonusUsed?: boolean }).__blockBonusUsed = false;
  (state as BattleState & { __lastKill?: boolean }).__lastKill = false;

  const ctx = baseCtx(data, state, rng, state.player, tracker);
  triggerStatuses(ctx, state.player, 'owner_turn_start');
  flushHpLossTriggers(data, state, rng, tracker);
  if (state.player.hp <= 0) tryRevive(ctx);
  checkBattleEnd(state);
  if (state.phase === 'victory' || state.phase === 'defeat') return;
  fireRelicTrigger(ctx, 'turn_start');
  if (state.player.hp <= 0) tryRevive(ctx);
  checkBattleEnd(state);
  if (state.phase === 'victory' || state.phase === 'defeat') return;

  const drawPenalty = Number(passiveOf(state, 'draw_per_combat_minus') || 0);
  const bonusDraw = state.nextTurnDrawBonus ?? 0;
  state.nextTurnDrawBonus = 0;
  let drawCount = state.drawPerTurn - getStatus(state.player, 'no_draw') - (state.statusDrawPenalty ?? 0) - drawPenalty + bonusDraw;
  if (state.turn === 1 && passiveOf(state, 'first_turn_skip') === true) {
    state.energy = 0;
    drawCount = 0;
    state.log.push('低语耳环：第一回合被瓦库接管');
  }
  if (state.turn === 1) {
    const isInnate = (c: { defId: string; upgraded?: boolean }) => {
      const d = data.cards.get(c.defId);
      if (!d) return false;
      return cardKeywords(d, c.upgraded).includes('innate');
    };
    const innateCards = state.drawPile.filter(isInnate);
    if (innateCards.length) {
      const set = new Set(innateCards);
      state.drawPile = state.drawPile.filter((c) => !set.has(c));
      state.drawPile.push(...innateCards);
      state.log.push(`固有：${innateCards.length} 张固有牌进入起始手牌`);
    }
  }
  drawCards(data, state, Math.max(0, drawCount), rng);
  setStatus(state.player, 'no_draw', 0);
  const boneTea = (state as { __run?: { boneTea?: boolean } }).__run?.boneTea === true;
  if (state.turn === 1 && (state.relics.includes('relic_bellows') || boneTea)) {
    for (const c of state.hand) if (canUpgradeInstance(data, c)) c.upgraded = true;
    state.log.push(boneTea ? '骨茶：初始手牌全部升级' : '风箱：本场初次抽到的手牌全部升级');
  }
  if ((state.nextTurnBlock ?? 0) > 0) {
    gainBlock(data, state, state.nextTurnBlock!, false);
    state.log.push(`自成型黏土：获得 ${state.nextTurnBlock} 点格挡`);
    state.nextTurnBlock = 0;
  }
  if (getStatus(state.player, 'entropy') > 0 && state.hand.length) {
    const idx = rng.int(0, state.hand.length - 1);
    const pool = [...data.cards.values()].filter((c) => c.class !== 'special' && c.rarity !== 'basic'
      && c.type !== 'status' && c.type !== 'curse' && (c.class === state.classId || c.class === 'neutral'));
    if (pool.length) {
      const pick = pool[rng.int(0, pool.length - 1)]!;
      state.hand[idx] = makeCard(pick.id);
      state.log.push('熵：变化了 1 张手牌');
    }
  }
  if (getStatus(state.player, 'mayhem') > 0) {
    if (!state.drawPile.length && state.discardPile.length) {
      state.drawPile = state.discardPile.splice(0);
      rng.shuffle(state.drawPile);
      (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn = true;
    }
    if (state.drawPile.length) {
      const card = state.drawPile.pop()!;
      state.log.push('乱战：打出抽牌堆顶部的牌');
      playCardWithoutCost(data, state, rng, card, tracker);
      if (state.player.hp <= 0) tryRevive(ctx);
      checkBattleEnd(state);
      if (state.phase === 'victory' || state.phase === 'defeat') return;
    }
  }
  if (!state.pendingCardChoose && state.summons.some((u) => u.hp > 0 && u.kind === 'minion' && minionHasKeyword(data, state, u, 'appraise'))) {
    let pool = [...data.cards.values()].filter(
      (c) => c.class !== 'special' && c.type !== 'curse' && c.type !== 'status'
        && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod',
    );
    const picks: string[] = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const p = rng.pick(pool);
      picks.push(p.id);
      pool = pool.filter((c) => c.id !== p.id);
    }
    if (picks.length) {
      state.pendingCardChoose = { choices: picks, free: true, exhaustOnPlay: true };
      state.log.push(`鉴宝：请从 ${picks.length} 张候选中选择 1 张（免费且消耗）`);
    }
  }

  state.phase = 'player_action';
}

// ─────────────── 玩家回合结束 ───────────────
export function endPlayerTurn(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  if (state.pendingPick) {
    state.log.push(`还有 ${pendingPickCount(state)} 张牌未选择，无法结束回合`);
    return;
  }
  if (state.pendingCardChoose) {
    state.log.push('还有一张候选牌未选择，无法结束回合');
    return;
  }
  if (state.relics.includes('relic_paels_eye') && state.cardsPlayedThisTurn === 0
    && !state.relicCounters.has('__paels_eye')) {
    state.relicCounters.set('__paels_eye', 1);
    const discarded = state.hand.length;
    for (const c of state.hand) state.exhaustPile.push(c);
    state.hand = [];
    state.cardsExhaustedThisCombat = (state.cardsExhaustedThisCombat ?? 0) + discarded;
    fireRelicTrigger(baseCtx(data, state, rng, state.player, tracker), 'on_exhaust');
    state.log.push(`佩尔之眼：空过回合，消耗 ${discarded} 张手牌并获得一个额外回合`);
    startPlayerTurn(data, state, rng, tracker);
    return;
  }
  if (state.pendingExtraTurn) {
    state.pendingExtraTurn = false;
    state.log.push('龙涎香：额外回合');
    startPlayerTurn(data, state, rng, tracker);
    return;
  }
  state.phase = 'player_turn_end';
  const ctx = baseCtx(data, state, rng, state.player, tracker);

  resolveDot(ctx, state.player);
  flushHpLossTriggers(data, state, rng, tracker);
  tryRevive(ctx);
  triggerStatuses(ctx, state.player, 'owner_turn_end');
  fireRelicTrigger(ctx, 'turn_end');
  if (state.relics.includes('relic_the_abacus') && (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn) {
    gainBlock(data, state, 6);
    state.log.push('算盘：本回合洗过牌，获得 6 点格挡');
  }

  let etherealExhausted = 0;
  for (const card of [...state.hand]) {
    const def = data.cards.get(card.defId);
    if (!def) continue;
    for (const e of def.effects) {
      if (e.op === 'turn_end_self_damage') {
        applyDamage(data, state, state.player, (e.amount as number) ?? 0, {});
      } else if (e.op === 'self_damage_if_in_hand_at_turn_end') {
        applyDamage(data, state, state.player, (e.amount as number) ?? 0, { ignoreBlock: true });
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'lose_energy_if_in_hand_at_turn_end') {
        state.energy = Math.max(0, state.energy - ((e.amount as number) ?? 0));
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'discard_self_at_turn_end') {
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'status_if_in_hand_at_turn_end') {
        addStatus(state.player, String(e.status), (e.stacks as number) ?? 1);
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'damage_per_hand_at_turn_end') {
        const n = state.hand.length * ((e.amount as number) ?? 1);
        applyDamage(data, state, state.player, n, { ignoreBlock: true });
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      }
    }
    if (cardKeywords(def, card.upgraded).includes('ethereal') || card.ethereal) {
      const idx = state.hand.indexOf(card);
      if (idx >= 0) {
        state.hand.splice(idx, 1);
        state.exhaustPile.push(card);
        state.lastExhaustedCardId = def.id;
        etherealExhausted++;
        state.log.push(`虚无：${def.id} 被消耗`);
      }
    }
  }
  if (etherealExhausted > 0) onPlayerExhausts(data, state, rng, etherealExhausted);

  tryRevive(ctx);

  const keep: typeof state.hand = [];
  const retainAll = getStatus(state.player, 'retain_hand') > 0 || getStatus(state.player, 'retain_this_turn') > 0;
  let discardedAtTurnEnd = 0;
  for (const card of state.hand) {
    const def = data.cards.get(card.defId);
    if (retainAll || (def && cardKeywords(def, card.upgraded).includes('retain')) || card.retain) {
      if (def?.race === 'demongod' && (card.retainCostDiscount ?? 0) < 4) {
        card.retainCostDiscount = (card.retainCostDiscount ?? 0) + 1;
        state.log.push(`保留：${def.zh} 费用 -1（当前 ${Math.max(6, Number(def.cost) - card.retainCostDiscount)} 费）`);
      }
      if (def?.flags?.retain_grow_dmg) {
        const inc = card.upgraded && def.flags.retain_grow_dmg_up ? Number(def.flags.retain_grow_dmg_up) : Number(def.flags.retain_grow_dmg);
        card.retainDamageBonus = (card.retainDamageBonus ?? 0) + inc;
      }
      if (def?.flags?.retain_grow_blk) {
        const inc = card.upgraded && def.flags.retain_grow_blk_up ? Number(def.flags.retain_grow_blk_up) : Number(def.flags.retain_grow_blk);
        card.retainBlockBonus = (card.retainBlockBonus ?? 0) + inc;
      }
      if (def?.flags?.retain_grow_cost) {
        card.retainCostDiscount = (card.retainCostDiscount ?? 0) + 1;
      }
      const rgp = getStatus(state.player, 'retain_grow_power');
      if (rgp > 0) {
        card.retainDamageBonus = (card.retainDamageBonus ?? 0) + rgp;
        card.retainBlockBonus = (card.retainBlockBonus ?? 0) + rgp;
      }
      keep.push(card);
    } else { state.discardPile.push(card); discardedAtTurnEnd++; }
  }
  state.hand = keep;
  for (let i = 0; i < discardedAtTurnEnd; i++) fireRelicTrigger(ctx, 'on_discard');

  const plating = getStatus(state.player, 'plating');
  if (plating > 0) {
    gainBlock(data, state, plating, false);
    setStatus(state.player, 'plating', plating - 1);
    state.log.push(`覆甲：获得 ${plating} 点格挡（剩余 ${plating - 1} 层）`);
  }

  if (passiveOf(state, 'energy_retain') === true || state.relics.includes('relic_ice_cream')) {
    state.carryEnergy = state.energy;
  }
  state.lastTurnEnergyLeft = state.energy;

  decayStatuses(data, state.player, state);
  summonPhase(data, state, rng, tracker);
}
