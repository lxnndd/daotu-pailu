// 自动对局机器人：卡牌启发式评分与同回合连招上下文

import type { GameData, BattleState, CardInstance, EnemyInstance } from '../../core/types.ts';
import { computeCost, effectsOf, getStatus } from '../../core/state.ts';
import { countUnits } from '../../core/effects.ts';
import {
  playableCards, chooseTarget, botEvalCond, estimateDamage, botCurseCount,
} from './eval.ts';

export interface ScoreCtx {
  hp: number;
  hpPct: number;
  lethalThreat: boolean;
  needBlock: boolean;
  strategy: string;
  target: EnemyInstance | null;
  cardType: string;
  depth: number;
}

export interface HandCtx {
  lethalThisTurn: boolean;
  hasOtherAttack: boolean;
  hasOtherBlock: boolean;
  hasOtherDot: boolean;
  hasOtherSummon: boolean;
  hasBlockPayoff: boolean;
  hasDotPayoff: boolean;
  hasRunePayoff: boolean;
}

function scoreExtra(data: GameData, state: BattleState, e: any, ec: ScoreCtx): number {
  const bm = ec.lethalThreat ? 2.0 : ec.needBlock ? 1.45 : ec.strategy === 'defensive' ? 1.2 : 0.7;
  const sub = (fx: any[], factor = 1): number => {
    if (ec.depth >= 4) return 0;
    const inner: ScoreCtx = { ...ec, depth: ec.depth + 1 };
    let s = 0;
    for (const x of fx ?? []) s += scoreExtra(data, state, x, inner);
    return s * factor;
  };
  switch (e.op) {
    case 'damage': {
      const times = (e.times as number) ?? 1;
      const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
      const baseAmt = e.amount_from_hp_lost
        ? Math.floor((state.player.maxHp - ec.hp) * (e.amount_from_hp_lost as number))
        : ((e.amount as number) ?? 0);
      return baseAmt * times * mult;
    }
    case 'block': {
      const base = typeof e.amount_from === 'string'
        ? getStatus(state.player, String(e.amount_from).replace('self.', ''))
        : ((e.amount as number) ?? 0);
      return base * bm;
    }
    case 'block_from_stat': {
      const cur = e.stat === 'current_block'
        ? state.player.block
        : getStatus(state.player, String(e.stat ?? 'current_block').replace('current_', ''));
      return (Math.floor(cur * ((e.multiplier as number) ?? 0.5)) + ((e.flat as number) ?? 0)) * bm;
    }
    case 'block_from_hp_lost':
      return Math.floor((state.player.maxHp - ec.hp) * ((e.ratio as number) ?? 0.5)) * bm;
    case 'apply_status': {
      const id = String(e.status);
      const stacks = (e.stacks as number) ?? 1;
      const sdef = data.statuses.get(id);
      if (id === 'vulnerable' || id === 'weak' || id === 'frail') return stacks * 5;
      if (id === 'poison' || id === 'burn' || id === 'bleed') {
        const already = ec.target ? getStatus(ec.target, id) : 0;
        return stacks * (already > 0 ? 7 : 5);
      }
      if (sdef?.is_debuff) return stacks * 4;
      if (ec.cardType === 'power') return stacks * (stacks >= 3 ? 12 : 9);
      return stacks * 6;
    }
    case 'draw': return ((e.count as number) ?? 0) * 6;
    case 'gain_energy': return ((e.amount as number) ?? 0) * 10;
    case 'heal':
    case 'heal_pct_hp_lost': {
      const amt = e.op === 'heal'
        ? ((e.amount as number) ?? 0)
        : ((state.player.maxHp - ec.hp) * ((e.pct as number) ?? 50)) / 100;
      return ec.hpPct < 0.5 ? amt * 2.0 : ec.hpPct < 0.8 ? amt * 0.6 : 0;
    }
    case 'summon': return 14 * ((e.count as number) ?? 1);
    case 'damage_from_block': return state.player.block * ((e.multiplier as number) ?? 1) * 1.1;
    case 'damage_per_summon':
      return state.summons.filter((s) => s.hp > 0).length * ((e.amount as number) ?? 0) * 1.3;
    case 'damage_per_status': {
      const stacks = ec.target ? getStatus(ec.target, String(e.status)) : 0;
      return stacks * ((e.multiplier as number) ?? 1) * (stacks > 0 ? 1.6 : 0);
    }
    case 'damage_from_curse_count':
    case 'damage_per_curse': {
      const cc = botCurseCount(data, state);
      const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
      return cc * ((e.amount as number) ?? 5) * mult * 1.1;
    }
    case 'block_per_curse':
      return botCurseCount(data, state) * ((e.amount as number) ?? 3) * bm;
    case 'max_hp_per_curse':
      return botCurseCount(data, state) * ((e.amount as number) ?? 5) * 0.7;
    case 'self_damage_to_strength': {
      const selfDmgInHand = state.hand.filter((c) => effectsOf(data, c).some((x: any) => x.op === 'lose_hp')).length;
      return ((e.amount as number) ?? 1) * (6 + selfDmgInHand * 5);
    }
    case 'double_block': return state.player.block * (ec.lethalThreat ? 1.5 : 0.8);
    case 'lose_hp':
    case 'lose_half_current_hp': {
      const amt = e.op === 'lose_hp' ? ((e.amount as number) ?? 0) : ec.hp / 2;
      const hasSeal = state.relics.includes('basic_demon_seal') && ec.hpPct > 0.30;
      const rawPen = ec.hpPct > 0.65 ? 0.8 : ec.hpPct > 0.4 ? 2.5 : 12;
      const pen = hasSeal ? rawPen * 0.4 : rawPen;
      const sealBonus = (hasSeal && e.op === 'lose_hp') ? amt * 3 * Math.min(bm, 1.0) * 0.55 : 0;
      return -amt * pen + sealBonus;
    }
    case 'max_hp': return ((e.amount as number) ?? 0) * 0.5;
    case 'exhaust': return e.target === 'self' ? -2 : 0;
    case 'refresh_rune':
    case 'refresh_all_runes': {
      const runes = state.summons.filter((s) => s.hp > 0 && s.kind === 'rune').length;
      if (!runes) return -10;
      return e.op === 'refresh_all_runes' ? runes * 9 : 10;
    }
    case 'trigger_rune':
    case 'trigger_all_runes': {
      const runes = state.summons.filter((s) => s.hp > 0 && s.kind === 'rune').length;
      if (!runes) return -12;
      return e.op === 'trigger_all_runes' ? runes * 14 : 13;
    }
    case 'hasten_charge': {
      const chargers = state.summons.filter(
        (s) => s.hp > 0 && (s.defId === 'summon_thunder_seal' || s.defId === 'summon_charging_seal'),
      ).length;
      return chargers > 0 ? chargers * ((e.amount as number) ?? 1) * 16 : -10;
    }
    case 'destroy_random_rune':
      return state.summons.some((s) => s.hp > 0 && s.kind === 'rune') ? -4 : 0;
    case 'reduce_summon_slot':
      return state.summons.some((s) => s.hp > 0 && s.kind === 'rune') ? -10 : 0;
    case 'repeat': {
      const times = (e.times as number) ?? (e.times_from ? 2 : 1);
      return sub((e.effects as any[]) ?? [], times);
    }
    case 'scale': return sub((e.effects as any[]) ?? [], 0.6);
    case 'on_kill': return sub((e.effects as any[]) ?? [], 0.45);
    case 'conditional': {
      const active = botEvalCond(state, e.if, ec.target);
      const branch = active ? (e.then as any[]) : (e.else as any[]);
      return branch?.length ? sub(branch) : 0;
    }
    case 'discard': {
      const n = e.mode === 'all' ? state.hand.length : ((e.count as number) ?? 1);
      return -n * 2;
    }
    case 'cleanse': {
      let n = 0;
      for (const [id, st] of state.player.statuses) {
        if ((st as number) > 0 && data.statuses.get(id)?.is_debuff) n += st as number;
      }
      return n * 3;
    }
    case 'remove_status': return 0;
    case 'double_status': {
      const id = String(e.status);
      const cur = ec.target ? getStatus(ec.target, id) : 0;
      if (cur <= 0) return 0;
      let per = 4;
      if (id === 'vulnerable' || id === 'weak' || id === 'frail') per = 5;
      else if (id === 'poison' || id === 'burn' || id === 'bleed') per = 6;
      else if (!data.statuses.get(id)?.is_debuff) per = 6;
      return cur * per;
    }
    case 'damage_from_status':
      return getStatus(state.player, String(e.status)) * ((e.multiplier as number) ?? 1) * 1.1;
    case 'damage_per_block': {
      const per = (e.per as number) ?? 5;
      return Math.floor(state.player.block / per) * ((e.amount as number) ?? 0) * 1.1;
    }
    case 'damage_random_range':
      return ((((e.min as number) ?? 1) + ((e.max as number) ?? 1)) / 2) * 1.1;
    case 'exhaust_hand_deal_damage': {
      const n = state.hand.length;
      if (n > 3) return 0;
      return n * ((e.damage_per_card as number) ?? 0) * 1.1 - n * 8;
    }
    case 'exhaust_hand_of_type_block': {
      const n = state.hand.filter((c) => data.cards.get(c.defId)?.type !== 'attack').length;
      return n * ((e.block_per_card as number) ?? 0) * bm;
    }
    case 'sacrifice_summon': {
      const alive = state.summons.filter((s) => s.hp > 0 && s.kind !== 'rune');
      if (!alive.length) return -5;
      const vhp = alive[0]!.hp;
      return e.damage_from_hp ? vhp * 1.1 : -vhp * 0.6;
    }
    case 'summon_random': return 12 * ((e.count as number) ?? 1);
    case 'summons_act_now': return state.summons.filter((s) => s.hp > 0).length * 8;
    case 'heal_summons':
      return state.summons.filter((s) => s.hp > 0).length * ((e.amount as number) ?? 0) * 0.4;
    case 'buff_summons':
      return state.summons.filter((s) => s.hp > 0).length * ((e.stacks as number) ?? 1) * 5;
    case 'reclaim':
      return Math.min((e.count as number) ?? 1, state.exhaustPile.length) * 8;
    case 'add_card':
      return ((e.count as number) ?? 1) * (e.card_id === 'special_flying_sword' ? 6 : 8);
    case 'damage_per_distinct_summon': {
      const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
      const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
      return (((e.amount as number) ?? 0) + kinds * ((e.bonus as number) ?? 0)) * mult * 1.1;
    }
    case 'block_per_distinct_summon': {
      const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
      return (((e.amount as number) ?? 0) + kinds * ((e.bonus as number) ?? 0)) * bm;
    }
    case 'command_minions_attack': {
      const ms = state.summons.filter((s) => s.kind === 'minion' && s.hp > 0);
      if (!ms.length) return e.fallback ? sub((e.fallback as any[]) ?? []) : -8;
      return ms.reduce((sum, s) => sum + (s.atk ?? 0) + ((e.bonus_atk as number) ?? 0), 0) * 1.2;
    }
    case 'reduce_minion_hand_cost': {
      const hasMinionCard = [...state.hand, ...state.drawPile].some((c) => data.cards.get(c.defId)?.type === 'minion');
      return hasMinionCard ? ((e.amount as number) ?? 2) * 5 + 6 : (e.fallback ? sub((e.fallback as any[]) ?? []) : 0);
    }
    case 'damage_from_max_hp':
      return Math.floor(state.player.maxHp * (((e.pct as number) ?? 20) / 100)) * 1.1;
    case 'extend_debuffs': {
      const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
      return ((e.amount as number) ?? 1) * 4 * mult;
    }
    case 'bonus_per_potion': {
      const pc = Number(state.potionCount ?? 0) + (state.potionsGranted?.length ?? 0);
      const val = ((e.base as number) ?? 0) + pc * ((e.per_potion as number) ?? 0);
      return e.mode === 'block' ? val * bm : val * 1.1;
    }
    case 'trigger_dot_once': {
      const kind = String(e.kind ?? 'burn');
      const mult = kind === 'burn' ? 2 : 1;
      let tot = 0;
      for (const foe of state.enemies) {
        if (foe.hp > 0) tot += getStatus(foe, kind) * mult * ((e.times as number) ?? 1);
      }
      return tot * 1.1;
    }
    case 'reduce_hand_cost':
      return Math.max(1, state.hand.length - 1) * ((e.amount as number) ?? 1) * (e.this_turn ? 3.5 : 5);
    case 'buff_minion':
    case 'buff_all_summons': {
      const ms = state.summons.filter((s) => s.kind === 'minion' && s.hp > 0).length;
      if (!ms) return -8;
      return ms * (((e.atk as number) ?? 0) * 3 + ((e.hp as number) ?? 0) * 1.5);
    }
    case 'ready_minion':
      return state.summons.filter((s) => s.kind === 'minion' && s.hp > 0).length * 7;
    case 'exhaust_status_and_curses':
      return state.hand.filter((c) => { const t = data.cards.get(c.defId)?.type; return t === 'status' || t === 'curse'; }).length * 7;
    case 'damage_per_debuff': {
      const kinds = ec.target ? [...ec.target.statuses.entries()].filter(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff).length : 0;
      const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
      return (((e.amount as number) ?? 0) + kinds * ((e.bonus as number) ?? 0)) * mult * 1.1;
    }
    case 'add_random_card': return 9;
    case 'copy_card_in_hand': return state.hand.length > 0 ? 7 : 0;
    case 'upgrade_card': {
      const all = e.scope === 'all' || e.target === 'hand';
      return (all ? Math.max(1, state.hand.length) : 1) * 4;
    }
    case 'discover': return 9;
    case 'block_per_unused_energy': return state.energy * ((e.amount as number) ?? 0) * bm;
    case 'gain_gold': return 0;
    case 'cost_zero_if_only_card':
    case 'cost_reduction_if_no_summons':
    case 'turn_end_self_damage':
    case 'discard_self_at_turn_end':
    case 'lose_energy_if_in_hand_at_turn_end':
    case 'self_damage_if_in_hand_at_turn_end':
    case 'reduce_draw_this_combat':
      return 0;
    default:
      return 1;
  }
}

function buildHandCtx(data: GameData, state: BattleState, self: CardInstance, target: EnemyInstance | null): HandCtx {
  const playable = playableCards(data, state).filter((c) => c !== self);
  const opsOf = (c: CardInstance) => effectsOf(data, c);
  const alive = state.enemies.filter((x) => x.hp > 0);
  let totalAtkDmg = 0;
  let energyLeft = state.energy;
  const allPlayable = playableCards(data, state)
    .map((c) => ({ c, d: estimateDamage(data, state, c, target), cost: Math.max(0, computeCost(data, c)) }))
    .sort((a, b) => (b.d / Math.max(0.5, b.cost)) - (a.d / Math.max(0.5, a.cost)));
  for (const x of allPlayable) {
    if (x.d <= 0) continue;
    if (x.cost <= energyLeft) { totalAtkDmg += x.d; energyLeft -= x.cost; }
  }
  const lethalThisTurn = alive.length === 1 && totalAtkDmg >= alive[0]!.hp + alive[0]!.block;
  return {
    lethalThisTurn,
    hasOtherAttack: playable.some((c) => data.cards.get(c.defId)?.type === 'attack' && estimateDamage(data, state, c, target) > 0),
    hasOtherBlock: playable.some((c) => opsOf(c).some((e: any) => e.op === 'block')),
    hasOtherDot: playable.some((c) => opsOf(c).some((e: any) => e.op === 'apply_status' && (e.status === 'poison' || e.status === 'burn'))),
    hasOtherSummon: playable.some((c) => opsOf(c).some((e: any) => e.op === 'summon' || e.op === 'summon_random')),
    hasBlockPayoff: playable.some((c) => opsOf(c).some((e: any) => e.op === 'damage_from_block' || e.op === 'damage_per_block' || e.op === 'double_block')),
    hasDotPayoff: playable.some((c) => opsOf(c).some((e: any) => e.op === 'double_status' || e.op === 'damage_per_status')),
    hasRunePayoff: playable.some((c) => opsOf(c).some((e: any) => ['trigger_rune', 'trigger_all_runes', 'refresh_rune', 'hasten_charge'].includes(e.op))),
  };
}

/** 打分：越高越优先打出 */
export function scoreCard(
  data: GameData, state: BattleState, card: CardInstance, strategy: string, incoming: number,
): number {
  const def = data.cards.get(card.defId)!;
  const fx = effectsOf(data, card);
  const hp = state.player.hp;
  const hpPct = hp / state.player.maxHp;
  const lethalThreat = incoming > state.player.block + hp * 0.3;
  const target = chooseTarget(state, 0, data);
  const estDmg = estimateDamage(data, state, card, target);
  const canKill = target ? estDmg >= target.hp + target.block : false;
  const ec: ScoreCtx = {
    hp, hpPct, lethalThreat, needBlock: incoming > state.player.block, strategy, target, cardType: def.type, depth: 0,
  };

  let score = 0;
  if (def.type === 'minion') {
    const atk = (card.upgraded && def.upgrade?.atk != null) ? def.upgrade.atk : (def.atk ?? 0);
    const mhp = (card.upgraded && def.upgrade?.hp != null) ? def.upgrade.hp : (def.hp ?? 0);
    const tag = (t: string) => (def.tags ?? []).includes(t);
    const taunt = tag('taunt');
    const immediate = tag('charge') || tag('rush');
    score += atk * 3 * (immediate ? 1.25 : 1);
    score += mhp * (taunt ? (lethalThreat ? 0.9 : 0.5) : 0.35);
    if (tag('lifesteal')) score += atk * 1.2;
    if (lethalThreat && taunt) score += 18;
    if (countUnits(state, 'minion') >= state.summonLimit) score = -1;
    return score;
  }

  let hasPureBlock = false;
  let hasDmg = false;
  for (const e of fx) {
    switch (e.op) {
      case 'damage': {
        hasDmg = true;
        const times = (e.times as number) ?? 1;
        const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
        const baseAmt = e.amount_from_hp_lost
          ? Math.floor((state.player.maxHp - hp) * (e.amount_from_hp_lost as number))
          : ((e.amount as number) ?? 0);
        score += baseAmt * times * mult;
        break;
      }
      case 'block':
      case 'block_from_stat':
      case 'block_from_hp_lost': {
        if (e.op === 'block') hasPureBlock = true;
        const base = e.op === 'block'
          ? ((e.amount as number) ?? 0)
          : (e.op === 'block_from_stat' ? state.player.block * ((e.multiplier as number) ?? 0.5) + 5
            : (state.player.maxHp - hp) * ((e.ratio as number) ?? 0.5));
        score += base * (lethalThreat ? 2.0 : ec.needBlock ? 1.5 : (strategy === 'defensive' ? 1.2 : 0.75));
        break;
      }
      case 'double_block':
        score += state.player.block * (lethalThreat ? 1.5 : 0.8);
        break;
      case 'apply_status': {
        const id = String(e.status);
        const stacks = (e.stacks as number) ?? 1;
        const sdef = data.statuses.get(id);
        if (!sdef) break;
        if (id === 'vulnerable' || id === 'weak' || id === 'frail') score += stacks * 5;
        else if (id === 'poison' || id === 'burn' || id === 'bleed') {
          const already = target ? getStatus(target, id) : 0;
          score += stacks * (already > 0 ? 7 : 5);
        } else if (sdef.is_debuff) score += stacks * 4;
        else if (def.type === 'power') score += stacks * (stacks >= 3 ? 12 : 9);
        else score += stacks * 6;
        break;
      }
      case 'draw':
        score += ((e.count as number) ?? 0) * 6;
        break;
      case 'gain_energy':
        score += ((e.amount as number) ?? 0) * 10;
        break;
      case 'heal':
      case 'heal_pct_hp_lost': {
        const amt = e.op === 'heal'
          ? ((e.amount as number) ?? 0)
          : (state.player.maxHp - hp) * ((e.pct as number) ?? 50) / 100;
        score += hpPct < 0.5 ? amt * 2.0 : hpPct < 0.8 ? amt * 0.6 : 0;
        break;
      }
      case 'summon':
        score += 14 * ((e.count as number) ?? 1);
        break;
      case 'damage_from_block':
        hasDmg = true;
        score += state.player.block * ((e.multiplier as number) ?? 1) * 1.1;
        break;
      case 'damage_per_summon':
        hasDmg = true;
        score += state.summons.filter((s) => s.hp > 0).length * ((e.amount as number) ?? 0) * 1.3;
        break;
      case 'damage_per_status': {
        hasDmg = true;
        const stacks = target ? getStatus(target, String(e.status)) : 0;
        score += stacks * ((e.multiplier as number) ?? 1) * (stacks > 0 ? 1.6 : 0);
        break;
      }
      case 'lose_hp':
      case 'lose_half_current_hp': {
        const amt = e.op === 'lose_hp' ? ((e.amount as number) ?? 0) : hp / 2;
        const hasSeal = state.relics.includes('basic_demon_seal') && hpPct > 0.30;
        const rawPen = hpPct > 0.65 ? 0.8 : hpPct > 0.4 ? 2.5 : 12;
        const pen = hasSeal ? rawPen * 0.4 : rawPen;
        const sealBonus = (hasSeal && e.op === 'lose_hp') ? amt * 3 * (ec.needBlock ? 1.1 : 0.65) : 0;
        score -= amt * pen;
        score += sealBonus;
        break;
      }
      case 'conditional': {
        score += scoreExtra(data, state, e, ec);
        break;
      }
      case 'exhaust':
        if (e.target === 'self') score -= 2;
        break;
      case 'max_hp':
        score += ((e.amount as number) ?? 0) * 0.5;
        break;
      default:
        score += scoreExtra(data, state, e, ec);
    }
  }

  const lowHpPowers = ['damage_amp_low_hp', 'revive_once', 'revive_with_strength', 'half_damage_low_hp'];
  if (fx.some((e) => e.op === 'apply_status' && lowHpPowers.includes(String(e.status)))) {
    score += hpPct < 0.5 ? 20 : 6;
  }
  if (fx.some((e) => e.op === 'damage_from_block') && state.player.block >= 8) score *= 1.2;

  const cost = computeCost(data, card);
  const hctx = buildHandCtx(data, state, card, target);
  const hasRetainBlk = getStatus(state.player, 'block_retain') > 0 || hctx.hasBlockPayoff;

  if (hctx.lethalThisTurn && estDmg > 0) {
    score += 32;
  } else if (hctx.lethalThisTurn && hasPureBlock && !hasDmg) {
    score *= 0.1;
  } else if (hasPureBlock && !hasDmg && !ec.needBlock && !hasRetainBlk) {
    score *= 0.12;
  }

  if (fx.some((e) => e.op === 'gain_energy') && score > 0) score += 18;
  if (fx.some((e) => e.op === 'draw') && state.energy >= 2 && state.hand.length < 8 && score > 0) score += 10;
  if (hctx.hasOtherAttack && fx.some((e) => e.op === 'apply_status' && (e.status === 'vulnerable' || e.status === 'strength'))) score += 14;
  if (incoming > state.player.block && fx.some((e) => e.op === 'apply_status' && e.status === 'weak')) score += 10;
  if (hctx.hasBlockPayoff && hasPureBlock) score += 14;
  if (hctx.hasOtherBlock && fx.some((e) => e.op === 'damage_from_block' || e.op === 'double_block')) score -= 10;
  if (hctx.hasDotPayoff && fx.some((e) => e.op === 'apply_status' && (e.status === 'poison' || e.status === 'burn'))) score += 14;
  if (hctx.hasOtherDot && fx.some((e) => e.op === 'double_status')) score -= 12;
  if (hctx.hasRunePayoff && fx.some((e) => e.op === 'summon' || e.op === 'summon_random')) score += 12;
  if (hctx.hasOtherSummon && fx.some((e) => ['trigger_rune', 'trigger_all_runes', 'refresh_rune', 'hasten_charge'].includes(e.op))) score -= 8;
  if (def.type === 'power' && state.turn <= 3 && !lethalThreat && !hctx.lethalThisTurn && score > 0) score += 10;

  if (canKill) score += 40 + estDmg;
  if (cost > 0) score *= 1 + cost * 0.05;

  return score;
}
