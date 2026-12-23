// 战斗/伤害/格挡/状态/资源/缩放/控制流原语执行器

import type {
  GameData, BattleState, Effect,
} from '../types.ts';
import {
  getStatus, addStatus, setStatus, checkBattleEnd,
} from '../state.ts';
import { applyDamage } from '../damage.ts';
import { hasBoardPassive } from '../races.ts';
import {
  type EffectContext,
  EFFECT_MAX_DEPTH, effNum, effNumOrSelfStatus, runEffects,
  numPassive, boolPassive, aliveEnemies, countCurses, DERIVED_STATUS,
  resolveTargets, evalCondition, evalCount,
} from './helpers.ts';
import {
  onPlayerHealed, dealAttackDamage,
  grantPlayerBlock, onPlayerGainsBlock, onPlayerLosesHp,
} from './hooks.ts';

function calcDotTickDamage(data: GameData, state: BattleState, kind: string, stacks: number): number {
  const mult = kind === 'burn' ? 2 : 1;
  let dmg = stacks * mult;
  if (kind === 'poison') {
    const amp = getStatus(state.player, 'poison_amp');
    if (amp > 0) dmg = Math.floor(dmg * (1 + amp / 100));
    if (getStatus(state.player, 'poison_no_decay_double') > 0) dmg *= 2;
  } else if (kind === 'burn') {
    dmg += getStatus(state.player, 'burn_amp');
  }
  if (kind === 'burn' || kind === 'poison') {
    const dotAmp = getStatus(state.player, 'dot_amp');
    if (dotAmp > 0) dmg = Math.ceil(dmg * (1 + dotAmp / 100));
  }
  return dmg;
}

function grantBattlePotion(ctx: EffectContext, count: number, respectNoPotion: boolean, tag: string): void {
  const { data, state } = ctx;
  if (respectNoPotion && state.relicPassives?.no_potion) return;
  const pool = [...data.potions.values()];
  if (!pool.length) return;
  state.potionsGranted = state.potionsGranted ?? [];
  for (let i = 0; i < count; i++) {
    const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
    state.potionsGranted.push(pick.id);
    state.log.push(`${tag}「${pick.zh}」`);
  }
}

export function execCombatOp(ctx: EffectContext, e: Effect, depth: number): boolean {
  const { data, state } = ctx;

  switch (e.op) {
    // ── 输出与自伤 ──
    case 'damage': {
      const targets = resolveTargets(ctx, e.target);
      if (targets.length === 0) break;
      let times = effNum(e, 'times', 1);
      if (typeof e.times_from === 'string') {
        const src = String(e.times_from);
        const baseCount = src === 'attacks_played_this_turn' ? state.attacksPlayedThisTurn
          : src === 'cards_played_this_turn' ? state.cardsPlayedThisTurn : 0;
        times = Math.max(1, Math.min(effNum(e, 'times_cap', 99), baseCount + effNum(e, 'times_bonus', 0)));
      }
      let base = effNum(e, 'amount');
      base += ctx.enchantAtk ?? 0;
      if (ctx.perEnergy !== undefined) base += numPassive(state, 'x_cost_bonus');
      if (ctx.source === 'card' && state.lastPlayedCardId === 'neutral_maul') {
        base += getStatus(state.player, 'maul_bonus');
      }
      if (typeof e.amount_from === 'string') {
        if (e.amount_from === 'draw_pile') {
          base = state.drawPile.length * effNum(e, 'multiplier', 1);
        } else {
          base = getStatus(ctx.self, e.amount_from.replace('self.', '')) * effNum(e, 'multiplier', 1);
        }
      }
      if (typeof e.amount_from_hp_lost === 'number') {
        base = Math.min(effNum(e, 'cap', 9999), Math.floor((state.player.maxHp - state.player.hp) * e.amount_from_hp_lost));
      }
      if (e.amount_from_turn) base = state.turn;
      let noStrength = false;
      if (e.per_energy) {
        const xm = Math.max(0, ctx.perEnergy ?? 0);
        if (xm <= 0) break;
        times = xm;
      }
      for (const t of targets) dealAttackDamage(ctx, t, base, times, !!e.lifesteal, noStrength, !!e.ignore_block);
      break;
    }
    case 'damage_random_range': {
      const t = resolveTargets(ctx, e.target)[0];
      if (t) dealAttackDamage(ctx, t, ctx.rng.int(effNum(e, 'min', 1), effNum(e, 'max', 1)));
      break;
    }
    case 'lose_hp': {
      for (const t of resolveTargets(ctx, e.target)) {
        if (t === state.player && hasBoardPassive(data, state, 'no_self_hp_loss')) {
          state.log.push('魔神庇护：免疫了自伤生命流失');
          continue;
        }
        const amt = effNumOrSelfStatus(ctx, e, 'amount', 'amount_from', 0);
        const lost = applyDamage(data, state, t, amt, { ignoreBlock: !!e.ignore_block });
        if (t === state.player && lost > 0) onPlayerLosesHp(ctx, lost);
      }
      break;
    }
    case 'lose_half_current_hp': {
      const lost = Math.floor(state.player.hp / 2);
      state.player.hp -= lost;
      onPlayerLosesHp(ctx, lost);
      break;
    }

    // ── 治疗与生命上限 ──
    case 'heal': {
      for (const t of resolveTargets(ctx, e.target)) {
        if (e.condition && !evalCondition(ctx, e.condition)) continue;
        const amount = effNumOrSelfStatus(ctx, e, 'amount', 'amount_from', 0);
        const bonus = t === state.player ? getStatus(state.player, 'heal_bonus') : 0;
        const rawHeal = Math.max(0, amount + bonus);
        const beforeHp = t.hp;
        t.hp = Math.min(t.maxHp, beforeHp + rawHeal);
        if (t === state.player && rawHeal > 0) {
          onPlayerHealed(ctx, rawHeal, t.hp - beforeHp);
        }
      }
      break;
    }
    case 'heal_pct_hp_lost': {
      const amount = Math.floor((state.player.maxHp - state.player.hp) * (effNum(e, 'pct', 50) / 100));
      const beforeHp = state.player.hp;
      state.player.hp = Math.min(state.player.maxHp, beforeHp + amount);
      if (amount > 0) onPlayerHealed(ctx, amount, state.player.hp - beforeHp);
      break;
    }
    case 'heal_pct_max': {
      const amt = Math.ceil(state.player.maxHp * (effNum(e, 'pct', 50) / 100));
      const beforeHp = state.player.hp;
      state.player.hp = Math.min(state.player.maxHp, beforeHp + amt);
      if (amt > 0) onPlayerHealed(ctx, amt, state.player.hp - beforeHp);
      break;
    }
    case 'heal_from_block': {
      const n = state.player.block;
      if (n > 0) {
        const beforeHp = state.player.hp;
        state.player.hp = Math.min(state.player.maxHp, beforeHp + n);
        onPlayerHealed(ctx, n, state.player.hp - beforeHp);
      }
      break;
    }
    case 'max_hp': {
      state.player.maxHp += effNum(e, 'amount');
      if (state.player.hp > state.player.maxHp) state.player.hp = state.player.maxHp;
      break;
    }
    case 'max_hp_per_curse': {
      const n = countCurses(data, state) * effNum(e, 'amount', 0);
      if (n > 0) { state.player.maxHp += n; state.player.hp += n; }
      break;
    }
    case 'extra_turn': {
      state.pendingExtraTurn = true;
      state.log.push('额外回合：本回合结束后还会有一个玩家回合');
      break;
    }

    // ── 防御与格挡 ──
    case 'block': {
      let amount = effNumOrSelfStatus(ctx, e, 'amount', 'amount_from', 0);
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      amount += ctx.enchantBlock ?? 0;
      if (ctx.self === state.player && ctx.cardInst?.retainBlockBonus) amount += ctx.cardInst.retainBlockBonus;
      if (ctx.source === 'card' && getStatus(state.player, 'no_card_block') > 0) {
        state.log.push('应急按钮：本回合无法从卡牌获得格挡');
        break;
      }
      if (ctx.self === state.player && ctx.source === 'card' && state.lastPlayedCardId) {
        const fasten = getStatus(state.player, 'defense_block_bonus');
        const playedDef = data.cards.get(state.lastPlayedCardId);
        if (fasten > 0 && playedDef?.tags?.includes('defense')) amount += fasten;
      }
      if (ctx.perEnergy !== undefined) amount += numPassive(state, 'x_cost_bonus');
      if (ctx.source === 'card' && boolPassive(state, 'first_block_double') && !state.relicCounters.has('__first_block_used')) {
        state.relicCounters.set('__first_block_used', 1);
        amount *= 2;
        state.log.push('臂甲：本场第一次获得格挡翻倍');
      }
      if (ctx.source === 'card' && state.relics.includes('relic_paels_legion') && state.legionReady) {
        state.legionReady = false;
        state.legionSleep = 2;
        amount *= 2;
        state.log.push('佩尔的士兵：本张牌格挡翻倍，然后休眠 2 回合');
      }
      grantPlayerBlock(ctx, amount);
      break;
    }
    case 'block_from_stat': {
      const stat = getStatus(ctx.self, String(e.stat ?? 'current_block').replace('current_', ''));
      const cur = e.stat === 'current_block' ? state.player.block : stat;
      const amount = Math.floor(cur * effNum(e, 'multiplier', 0.5)) + effNum(e, 'flat', 0);
      grantPlayerBlock(ctx, amount);
      break;
    }
    case 'block_from_hp_lost': {
      const amount = Math.floor((state.player.maxHp - state.player.hp) * effNum(e, 'ratio', 0.5));
      grantPlayerBlock(ctx, amount);
      break;
    }
    case 'block_per_unused_energy': {
      const amount = state.energy * effNum(e, 'amount', 0);
      if (amount > 0) grantPlayerBlock(ctx, amount);
      break;
    }
    case 'double_block': {
      const add = state.player.block;
      if (add > 0) {
        state.player.block += add;
        onPlayerGainsBlock(ctx, add);
      }
      break;
    }
    case 'block_next_turn': {
      const n = e.from_current_block ? state.player.block : effNum(e, 'amount', 3);
      if (n > 0) state.nextTurnBlock = (state.nextTurnBlock ?? 0) + n;
      break;
    }
    case 'block_per_curse': {
      const n = countCurses(data, state) * effNum(e, 'amount', 0);
      if (n > 0) grantPlayerBlock(ctx, n);
      break;
    }
    case 'block_per_hand': {
      const n = state.hand.length * effNum(e, 'amount', 1);
      if (n > 0) grantPlayerBlock(ctx, n);
      break;
    }
    case 'block_per_distinct_summon': {
      const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
      const blk = effNum(e, 'amount', 0) + kinds * effNum(e, 'bonus', 0);
      if (blk > 0) grantPlayerBlock(ctx, blk);
      break;
    }

    // ── 状态操作 ──
    case 'apply_status': {
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      const id = String(e.status);
      let baseStacks = effNumOrSelfStatus(ctx, e, 'stacks', 'stacks_from', 0);
      if (baseStacks <= 0) break;
      if (e.negative) baseStacks = -baseStacks;
      for (const t of resolveTargets(ctx, e.target)) {
        let stacks = baseStacks;
        const def = data.statuses.get(id);
        if (def?.is_debuff && t === state.player && hasBoardPassive(data, state, 'immune_debuff')) {
          state.log.push(`魔神庇护抵消了负面效果 ${id}`);
          continue;
        }
        if (def?.is_debuff && t === state.player && getStatus(state.player, 'artifact') > 0) {
          addStatus(state.player, 'artifact', -1);
          state.log.push(`人工制品抵消了 ${id}`);
          continue;
        }
        const derived = DERIVED_STATUS[id];
        if (derived && t === state.player) {
          const n = countCurses(data, state);
          if (n > 0) derived(state, n, stacks);
          continue;
        }
        if (id === 'poison' && t !== state.player) {
          const eb = numPassive(state, 'envenom_bonus');
          if (eb > 0) stacks += eb;
        }
        if (id === 'strength' && stacks > 0 && t === state.player && state.relics.includes('relic_ruined_helmet')
          && !state.relicCounters.has('__ruined_helmet')) {
          state.relicCounters.set('__ruined_helmet', 1);
          stacks *= 2;
          state.log.push('损毁头盔：本场首次获得力量翻倍');
        }
        if (id !== 'strength' && stacks > 0 && t !== state.player && def?.is_debuff
          && state.relics.includes('relic_unsettling_lamp') && !state.relicCounters.has('__unsettling_lamp')) {
          state.relicCounters.set('__unsettling_lamp', 1);
          stacks *= 2;
          state.log.push('不安油灯：本场首次施加负面状态翻倍');
        }
        addStatus(t, id, stacks);
      }
      break;
    }
    case 'cleanse':
    case 'remove_all_debuffs': {
      const targets = e.op === 'remove_all_debuffs' && !e.target
        ? [state.player]
        : resolveTargets(ctx, e.target);
      for (const t of targets) {
        for (const [id] of [...t.statuses.entries()]) {
          if (data.statuses.get(id)?.is_debuff) setStatus(t, id, 0);
        }
      }
      break;
    }
    case 'remove_one_debuff': {
      const db = [...state.player.statuses.entries()].filter(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff);
      if (db.length) setStatus(state.player, db[0]![0], 0);
      break;
    }
    case 'remove_status': {
      const sid = String(e.status);
      for (const t of resolveTargets(ctx, e.target)) setStatus(t, sid, 0);
      break;
    }
    case 'double_status': {
      const id = String(e.status);
      for (const t of resolveTargets(ctx, e.target)) {
        const cur = getStatus(t, id);
        if (cur > 0) addStatus(t, id, cur);
      }
      break;
    }
    case 'temp_strength': {
      const n = effNum(e, 'amount');
      if (n > 0) {
        addStatus(state.player, 'strength', n);
        addStatus(state.player, 'temp_strength', n);
      }
      break;
    }
    case 'retaliate_next': {
      const n = effNum(e, 'amount');
      if (n > 0) addStatus(state.player, 'retaliate_next', n);
      break;
    }
    case 'self_damage_to_strength': {
      const n = effNum(e, 'amount', 1);
      if (n > 0) addStatus(state.player, 'rage_on_hurt_turn', n);
      break;
    }
    case 'strength_from_block': {
      const n = Math.floor(state.player.block / 5);
      if (n > 0) {
        addStatus(state.player, 'strength', n);
        addStatus(state.player, 'temp_strength', n);
      }
      break;
    }
    case 'retaliate_on_hurt': {
      const n = effNum(e, 'amount', 0);
      if (n > 0) addStatus(state.player, 'retaliate_on_hurt', n);
      break;
    }
    case 'strip_enemy_buffs': {
      for (const enemy of aliveEnemies(state)) {
        for (const [k, v] of [...enemy.statuses.entries()]) {
          if (v > 0 && data.statuses.get(k)?.is_debuff === false) enemy.statuses.delete(k);
        }
      }
      state.log.push('清除了所有敌方增益效果');
      break;
    }
    case 'strip_enemy_block': {
      for (const enemy of aliveEnemies(state)) enemy.block = 0;
      state.log.push('清除了所有敌方格挡');
      break;
    }
    case 'extend_debuffs': {
      const amt = Math.max(1, effNum(e, 'amount', 1));
      for (const t of resolveTargets(ctx, e.target)) {
        for (const [id, st] of [...t.statuses.entries()]) {
          if (st > 0 && data.statuses.get(id)?.is_debuff) addStatus(t, id, amt);
        }
      }
      break;
    }

    // ── 能量 / 金币 / 药水 / 下回合资源 ──
    case 'gain_energy': {
      const amount = effNumOrSelfStatus(ctx, e, 'amount', 'amount_from', 0);
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      state.energy += amount;
      break;
    }
    case 'gain_gold': {
      const amt = effNum(e, 'amount');
      state.gold = (state.gold ?? 0) + amt;
      state.log.push(`获得 ${amt} 金币`);
      break;
    }
    case 'exchange_gold_for_energy': {
      const cost = effNum(e, 'gold', 5);
      const gain = effNum(e, 'energy', 1);
      if ((state.gold ?? 0) >= cost) {
        state.gold = (state.gold ?? 0) - cost;
        state.energy += gain;
        state.log.push(`黄金印：花费 ${cost} 金币获得 ${gain} 点能量`);
      }
      break;
    }
    case 'grant_potion_battle':
      grantBattlePotion(ctx, 1, false, '炼制药水：获得');
      break;
    case 'gain_random_potion':
      grantBattlePotion(ctx, Math.max(1, effNum(e, 'count', 1)), true, '获得随机药水');
      break;
    case 'next_turn_draw':
      state.nextTurnDrawBonus = (state.nextTurnDrawBonus ?? 0) + Math.max(1, effNum(e, 'count', 1));
      break;
    case 'next_turn_energy':
      state.nextTurnEnergyBonus = (state.nextTurnEnergyBonus ?? 0) + Math.max(1, effNum(e, 'amount', 1));
      break;
    case 'next_turn_bonus': {
      const eng = effNum(e, 'energy', 0);
      const drw = effNum(e, 'draw', 0);
      if (eng > 0) state.nextTurnEnergyBonus = (state.nextTurnEnergyBonus ?? 0) + eng;
      if (drw > 0) state.nextTurnDrawBonus = (state.nextTurnDrawBonus ?? 0) + drw;
      break;
    }

    // ── 缩放伤害与 DoT ──
    case 'damage_from_thorns': {
      const dmg = effNum(e, 'amount_base', 0) + getStatus(ctx.self, 'thorns') * effNum(e, 'multiplier', 1);
      if (dmg <= 0) break;
      for (const t of resolveTargets(ctx, e.target)) {
        if (t.hp > 0) applyDamage(data, state, t, dmg, { ignoreBlock: false });
      }
      checkBattleEnd(state);
      break;
    }
    case 'damage_from_block': {
      const base = Math.floor(state.player.block * effNum(e, 'multiplier', 1));
      for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      if (e.consume === true && state.player.block > 0) {
        state.log.push(`消耗了 ${state.player.block} 点格挡`);
        state.player.block = 0;
      }
      break;
    }
    case 'damage_from_status': {
      const stacks = getStatus(ctx.self, String(e.status));
      const base = Math.floor(stacks * effNum(e, 'multiplier', 1));
      for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'damage_per_block': {
      const extra = Math.floor(state.player.block / effNum(e, 'per', 5)) * effNum(e, 'amount', 0);
      if (extra > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, extra);
      break;
    }
    case 'damage_per_curse':
    case 'damage_from_curse_count': {
      const base = countCurses(data, state) * effNum(e, 'amount', 0);
      if (base > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'damage_per_cards_played': {
      const n = state.cardsPlayedThisCombat * effNum(e, 'amount', 1);
      if (n > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, n);
      break;
    }
    case 'damage_per_debuff': {
      let bonusPer = effNum(e, 'bonus', 0);
      if (typeof e.bonus_from === 'string' && e.bonus_from.startsWith('self.')) {
        bonusPer += getStatus(ctx.self, e.bonus_from.slice(5));
      }
      for (const t of resolveTargets(ctx, e.target)) {
        const kinds = [...t.statuses.entries()]
          .filter(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff).length;
        const base = effNum(e, 'amount', 0) + kinds * bonusPer;
        if (base > 0) dealAttackDamage(ctx, t, base);
      }
      break;
    }
    case 'damage_per_summon': {
      const n = state.summons.filter((s) => s.hp > 0).length;
      const base = n * effNum(e, 'amount', 0);
      if (base > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'damage_per_status': {
      for (const t of resolveTargets(ctx, e.target)) {
        const stacks = getStatus(t, String(e.status));
        const base = Math.floor(stacks * effNum(e, 'multiplier', 1));
        if (base > 0) dealAttackDamage(ctx, t, base);
      }
      break;
    }
    case 'damage_per_distinct_summon': {
      const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
      const dmg = effNum(e, 'amount', 0) + kinds * effNum(e, 'bonus', 0);
      if (dmg > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, dmg);
      break;
    }
    case 'damage_from_max_hp': {
      const dmg = Math.floor(state.player.maxHp * (effNum(e, 'pct', 20) / 100));
      if (dmg > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, dmg);
      break;
    }
    case 'attack_damage_aoe': {
      const t0 = ctx.cardTarget && ctx.cardTarget.hp > 0 ? ctx.cardTarget : aliveEnemies(state)[0];
      if (!t0) break;
      const base = effNum(e, 'amount', 0);
      if (base > 0) {
        const before = t0.hp;
        dealAttackDamage(ctx, t0, base);
        const dealt = before - t0.hp;
        if (dealt > 0) {
          for (const other of state.enemies) {
            if (other !== t0 && other.hp > 0) applyDamage(data, state, other, dealt, { ignoreBlock: true });
          }
        }
      }
      break;
    }
    case 'damage_then_block': {
      const t1 = ctx.cardTarget;
      if (!t1) break;
      const before = t1.hp;
      dealAttackDamage(ctx, t1, effNum(e, 'amount', 0));
      const dealt = before - t1.hp;
      if (dealt > 0) grantPlayerBlock(ctx, dealt);
      break;
    }
    case 'delay_damage': {
      const turns = effNum(e, 'turns', 3);
      const amount = effNum(e, 'amount', 40);
      state.delayed.push({ turns, amount });
      state.log.push(`延迟伤害：${turns} 回合后对全体造成 ${amount} 点伤害`);
      break;
    }
    case 'bonus_per_potion': {
      const pCount = Number(state.potionCount || 0) + (state.potionsGranted ? state.potionsGranted.length : 0);
      const val = effNum(e, 'base', 0) + pCount * effNum(e, 'per_potion', 0);
      if (e.mode === 'block') {
        if (val > 0) grantPlayerBlock(ctx, val);
      } else if (val > 0) {
        for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, val);
      }
      break;
    }
    case 'trigger_poison_once': {
      for (const t of resolveTargets(ctx, e.target)) {
        const p = getStatus(t, 'poison');
        if (p <= 0) continue;
        const amount = calcDotTickDamage(data, state, 'poison', p);
        applyDamage(data, state, t, amount, { ignoreBlock: true });
        if (getStatus(state.player, 'poison_no_decay_double') <= 0) setStatus(t, 'poison', p - 1);
        state.log.push(`生锈的叹息之盾：触发「${t.id}」中毒，造成 ${amount} 点伤害`);
      }
      break;
    }
    case 'trigger_dot_once': {
      const kind = String(e.kind ?? 'poison');
      const times = Math.max(1, effNum(e, 'times', 1));
      const statusDef = data.statuses.get(kind);
      const ignoreBlock = kind === 'poison' || kind === 'bleed'
        || !!statusDef?.trigger?.effects?.some((fx) => Boolean(fx.ignore_block) || fx.op === 'lose_hp');
      for (let i = 0; i < times; i++) {
        for (const enemy of aliveEnemies(state)) {
          const stacks = getStatus(enemy, kind);
          if (stacks <= 0) continue;
          applyDamage(data, state, enemy, calcDotTickDamage(data, state, kind, stacks), { ignoreBlock });
        }
      }
      state.log.push(`立即结算 ${kind} ${times} 次`);
      break;
    }
    case 'detonate_poison': {
      for (const t of resolveTargets(ctx, e.target)) {
        const p = getStatus(t, 'poison');
        if (p <= 0) continue;
        const total = Math.floor((p * (p + 1)) / 2);
        applyDamage(data, state, t, total, { ignoreBlock: true });
        setStatus(t, 'poison', 0);
        state.log.push(`助毒：结算 ${p} 层中毒，共 ${total} 点伤害`);
      }
      break;
    }
    case 'transfer_poison': {
      const t0 = ctx.cardTarget;
      if (!t0) break;
      const p = getStatus(t0, 'poison');
      const n = Math.min(p, effNum(e, 'amount', 4));
      if (n <= 0) break;
      const others = state.enemies.filter((foe) => foe !== t0 && foe.hp > 0);
      if (!others.length) break;
      setStatus(t0, 'poison', p - n);
      addStatus(ctx.rng.pick(others), 'poison', n);
      break;
    }

    // ── 控制流与特判占位 ──
    case 'conditional': {
      const branch = evalCondition(ctx, e.if) ? e.then : e.else;
      if (Array.isArray(branch)) runEffects(ctx, branch as Effect[], depth + 1);
      break;
    }
    case 'repeat': {
      let times = effNum(e, 'times', 1);
      if (e.times_from) times = evalCount(ctx, e.times_from as Record<string, unknown>);
      for (let i = 0; i < times; i++) {
        if (depth + 1 > EFFECT_MAX_DEPTH) break;
        runEffects(ctx, (e.effects as Effect[]) ?? [], depth + 1);
      }
      break;
    }
    case 'scale': {
      const n = evalCount(ctx, e.per as Record<string, unknown>);
      if (n > 0) runEffects(ctx, (e.effects as Effect[]) ?? [], depth + 1);
      break;
    }
    case 'on_kill':
      if ((state as BattleState & { __lastKill?: boolean }).__lastKill) {
        runEffects(ctx, (e.effects as Effect[]) ?? [], depth + 1);
      }
      break;
    case 'revive':
      break;

    default:
      return false;
  }
  return true;
}
