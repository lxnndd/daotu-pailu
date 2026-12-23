// 自动对局机器人：局面评估、目标选择、喝药决策与伤害估算

import type { GameData, BattleState, CardInstance, Combatant, EnemyInstance, AscMods } from '../../core/types.ts';
import type { Rng } from '../../core/rng.ts';
import { computeCost, effectsOf, getStatus } from '../../core/state.ts';
import { usePotionInBattle } from '../../core/effects.ts';
import { isOver, type Tracker } from '../../core/engine.ts';

export interface BattleOptions {
  classId: string;
  enemyIds: string[];
  seed: number;
  rng: Rng;
  strategy?: 'greedy' | 'random' | 'defensive';
  extraCards?: number;
  extraCardIds?: string[];
  deckCardIds?: string[];
  upgradedIds?: string[];
  startHp?: number;
  maxHp?: number;
  relicIds?: string[];
  ascension?: AscMods;
  reviveAllowed?: boolean;
  potionIds?: string[];
  startGold?: number;
  potionCount?: number;
  pumpkinExpired?: boolean;
  enchants?: { id: string; type: 'sharp' | 'nimble'; value: number }[];
  afterRest?: boolean;
  teaDiscourtesy?: boolean;
  boneTea?: boolean;
  giryaStrength?: number;
  eliteBuffStrength?: number;
}

export interface BattleResult {
  victory: boolean;
  turns: number;
  hpLeft: number;
  maxHp: number;
  cardsPlayed: number;
  reviveUsed: boolean;
  potionsUsed: string[];
  goldLeft?: number;
  potionsGranted?: string[];
  tracker: Tracker;
}

/** 可打出的卡（按当前能量与禁用状态过滤） */
export function playableCards(data: GameData, state: BattleState): CardInstance[] {
  return state.hand.filter((c) => {
    const def = data.cards.get(c.defId);
    if (!def || def.unplayable) return false;
    if (getStatus(state.player, 'entangle') > 0 && def.type === 'attack') return false;
    const cost = computeCost(data, c);
    if (cost === -1) return true;
    return state.energy >= cost;
  });
}

/** 从敌人当前意图估算下回合将承受的总伤害 */
export function incomingDamage(data: GameData, state: BattleState): number {
  let total = 0;
  const pVuln = getStatus(state.player, 'vulnerable') > 0 ? 1.5 : 1;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const def = data.enemies.get(e.defId);
    if (!def) continue;
    const move = def.moves.find((m) => m.id === e.nextMoveId);
    if (!move || !move.damage) continue;
    const str = getStatus(e, 'strength');
    const weak = getStatus(e, 'weak') > 0 ? 0.75 : 1;
    const perHit = Math.max(0, Math.floor((move.damage + str) * weak * pVuln));
    total += perHit * (move.times ?? 1);
  }
  const tauntEhp = state.summons.reduce((sum, s) => {
    if (s.hp <= 0 || s.kind === 'rune') return sum;
    const tags = data.summons.get(s.defId)?.tags ?? [];
    if (tags.includes('taunt') || getStatus(s, 'taunt') > 0) return sum + s.hp + s.block;
    return sum;
  }, 0);
  return Math.max(0, total - tauntEhp);
}

function botEnemyThreat(e: EnemyInstance, data?: GameData): number {
  if (!data) return 0;
  const def = data.enemies.get(e.defId);
  const move = def?.moves.find((m) => m.id === e.nextMoveId);
  if (!move || !move.damage) return 0;
  const str = getStatus(e, 'strength');
  const weak = getStatus(e, 'weak') > 0 ? 0.75 : 1;
  return Math.max(0, Math.floor((move.damage + str) * weak)) * (move.times ?? 1);
}

/** 选择目标：优先斩杀高威胁敌人，否则集火高威胁/低血敌人 */
export function chooseTarget(state: BattleState, damage = 0, data?: GameData): EnemyInstance | null {
  const alive = state.enemies.filter((e) => e.hp > 0);
  if (!alive.length) return null;
  if (damage > 0) {
    const killable = alive.filter((e) => e.hp + e.block <= damage);
    if (killable.length) {
      return killable.reduce((a, b) => {
        const ta = botEnemyThreat(a, data);
        const tb = botEnemyThreat(b, data);
        if (tb !== ta) return tb > ta ? b : a;
        return b.hp < a.hp ? b : a;
      });
    }
  }
  return alive.reduce((a, b) => {
    const sa = botEnemyThreat(a, data) * 2.5 + (getStatus(a, 'vulnerable') > 0 ? 12 : 0) - a.hp * 0.25;
    const sb = botEnemyThreat(b, data) * 2.5 + (getStatus(b, 'vulnerable') > 0 ? 12 : 0) - b.hp * 0.25;
    return sb > sa ? b : a;
  });
}

/** 智能喝药 */
export function maybeDrinkPotion(
  data: GameData, state: BattleState, rng: Rng,
  potions: string[], used: string[], tracker: Tracker,
): boolean {
  if (isOver(state) || !potions.length) return false;
  const isBossOrElite = state.enemies.some((e) => {
    if (e.hp <= 0) return false;
    const k = data.enemies.get(e.defId)?.kind;
    return k === 'boss' || k === 'elite';
  });
  let drankAny = false;
  for (let pass = 0; pass < 2 && potions.length && !isOver(state); pass++) {
    const hpPct = state.player.hp / state.player.maxHp;
    const threat = incomingDamage(data, state);
    const needDef = Math.max(0, threat - state.player.block);
    const urgent = hpPct < (isBossOrElite ? 0.62 : 0.48) || (needDef > 0 && needDef >= state.player.hp * 0.45);
    const aliveEnemyHp = state.enemies.reduce((s, e) => s + (e.hp > 0 ? e.hp + e.block : 0), 0);
    const wantOffense = (isBossOrElite && state.turn <= 4 && aliveEnemyHp > 25) || urgent;

    let pick: string | undefined;
    const hasOp = (d: any, ops: string[]) => (d.effects ?? []).some((e: { op?: string }) => ops.includes(String(e.op)));
    if (urgent) {
      pick = potions.find((id) => {
        const d = data.potions.get(id);
        return d && d.target !== 'single_enemy' && hasOp(d, ['block', 'heal', 'max_hp', 'cleanse', 'heal_pct_max']);
      });
    }
    if (!pick && wantOffense) {
      pick = potions.find((id) => {
        const d = data.potions.get(id);
        if (!d) return false;
        return hasOp(d, ['gain_energy', 'draw', 'apply_status', 'damage', 'summon', 'upgrade_card']);
      });
    }
    if (!pick) break;
    const def = data.potions.get(pick);
    const tgt = def?.target === 'single_enemy' ? chooseTarget(state, 20, data) : null;
    if (def?.target === 'single_enemy' && !tgt) break;
    const r = usePotionInBattle(data, state, rng, pick, tracker, tgt as Combatant | null);
    if (!r.ok) break;
    used.push(pick);
    const idx = potions.indexOf(pick);
    if (idx >= 0) potions.splice(idx, 1);
    drankAny = true;
  }
  return drankAny;
}

export function botEvalCond(state: BattleState, cond: any, target: EnemyInstance | null): boolean {
  if (!cond) return true;
  const t = String(cond.type ?? '');
  if (t === 'summon_count') {
    const cnt = state.summons.filter((s) => s.hp > 0).length;
    if (cond.min !== undefined && cnt < cond.min) return false;
    if (cond.max !== undefined && cnt > cond.max) return false;
    return true;
  }
  if (t === 'self_hp_below_pct') {
    return (state.player.hp / Math.max(1, state.player.maxHp)) * 100 < (cond.value ?? 50);
  }
  if (t === 'has_status') {
    const who = cond.target === 'self' ? state.player : target;
    return !!who && getStatus(who, String(cond.status_id ?? cond.status ?? '')) >= (cond.min_stacks ?? 1);
  }
  if (t === 'block_at_least') {
    return state.player.block >= (cond.value ?? 1);
  }
  if (t === 'played_attack_this_turn' || t === 'attacks_played' || t === 'cards_played_this_turn') {
    const n = cond.card_type === 'attack' || t !== 'cards_played_this_turn' ? state.attacksPlayedThisTurn : state.cardsPlayedThisTurn;
    return n >= (cond.min ?? 1);
  }
  if (t === 'has_minion') return state.summons.some((s) => s.kind === 'minion' && s.hp > 0);
  if (t === 'distinct_rune_kinds') return new Set(state.summons.filter((s) => s.kind === 'rune' && s.hp > 0).map((s) => s.defId)).size >= (cond.min ?? 1);
  if (t === 'played_skill_this_turn') return state.skillsPlayedThisTurn >= (cond.min ?? 1);
  if (t === 'no_hp_lost_last_turn') return !(state.lostHpLastTurn > 0);
  if (t === 'self_hp_at_least_pct') return (state.player.hp / Math.max(1, state.player.maxHp)) * 100 >= (cond.value ?? 50);
  if (t === 'has_rune') return state.summons.some((s) => s.kind === 'rune' && s.hp > 0);
  if (t === 'has_curse_in_hand') return state.hand.some((ci) => state.hand.length > 0 && ci.defId.startsWith('curse_'));
  return true;
}

export function estimateDamage(data: GameData, state: BattleState, card: CardInstance, tgt: EnemyInstance | null = null): number {
  const strength = getStatus(state.player, 'strength');
  const t = tgt ?? chooseTarget(state, 0, data);
  let dmg = 0;
  const walk = (fx: any[]) => {
    for (const e of fx) {
      if (e.op === 'damage') {
        const times = e.times ?? 1;
        const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
        dmg += ((e.amount ?? 0) + strength) * times * mult;
      } else if (e.op === 'damage_from_block') {
        dmg += state.player.block * (e.multiplier ?? 1);
      } else if (e.op === 'damage_per_status') {
        if (t) dmg += getStatus(t, e.status) * (e.multiplier ?? 1);
      } else if (e.op === 'damage_per_summon') {
        dmg += state.summons.filter((s) => s.hp > 0).length * (e.amount ?? 0);
      } else if (e.op === 'damage_per_distinct_summon') {
        const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
        const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
        dmg += ((e.amount ?? 0) + kinds * (e.bonus ?? 0)) * mult;
      } else if (e.op === 'command_minions_attack') {
        const ms = state.summons.filter((s) => s.kind === 'minion' && s.hp > 0);
        dmg += ms.reduce((sum, s) => sum + (s.atk ?? 0) + (e.bonus_atk ?? 0), 0);
      } else if (e.op === 'damage_from_max_hp') {
        dmg += Math.floor(state.player.maxHp * ((e.pct ?? 20) / 100));
      } else if (e.op === 'damage_per_debuff') {
        if (t) {
          const kinds = [...t.statuses.entries()].filter(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff).length;
          const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
          dmg += ((e.amount ?? 0) + kinds * (e.bonus ?? 0)) * mult;
        }
      } else if (e.op === 'bonus_per_potion' && e.mode !== 'block') {
        const pc = Number(state.potionCount ?? 0) + (state.potionsGranted?.length ?? 0);
        dmg += (e.base ?? 0) + pc * (e.per_potion ?? 0);
      } else if (e.op === 'damage_from_status') {
        dmg += getStatus(state.player, e.status) * (e.multiplier ?? 1);
      } else if (e.op === 'damage_per_block') {
        dmg += Math.floor(state.player.block / (e.per ?? 5)) * (e.amount ?? 0);
      } else if (e.op === 'damage_random_range') {
        dmg += ((e.min ?? 1) + (e.max ?? 1)) / 2;
      } else if (e.op === 'damage_from_curse_count' || e.op === 'damage_per_curse') {
        const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
        const curses = all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
        const mult = e.target === 'all_enemies' ? state.enemies.filter((x) => x.hp > 0).length : 1;
        dmg += curses * (e.amount ?? 0) * mult;
      } else if (e.op === 'sacrifice_summon') {
        const alive = state.summons.filter((s) => s.hp > 0 && s.kind !== 'rune');
        if (e.damage_from_hp && alive.length) dmg += alive[0]!.hp;
      } else if (e.op === 'exhaust_hand_deal_damage') {
        dmg += state.hand.length * (e.damage_per_card ?? 0);
      } else if (e.op === 'conditional') {
        walk(botEvalCond(state, e.if, t) ? (e.then ?? []) : (e.else ?? []));
      } else if (e.op === 'repeat' || e.op === 'scale') {
        const times = e.op === 'repeat' ? ((e.times as number) ?? 1) : 1;
        for (let i = 0; i < times; i++) walk(e.effects ?? []);
      }
    }
  };
  walk(effectsOf(data, card));
  return dmg;
}

export function botCurseCount(data: GameData, state: BattleState): number {
  const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
  return all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
}
