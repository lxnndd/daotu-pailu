// 效果解释器公共辅助：上下文类型、运行时回调注册、被动收集、目标与条件求值

import type {
  GameData, BattleState, Effect, Combatant, EnemyInstance,
  RelicPassives, SummonInstance,
} from '../types.ts';
import type { Rng } from '../rng.ts';
import { getStatus, addStatus } from '../state.ts';

export interface EffectContext {
  data: GameData;
  state: BattleState;
  rng: Rng;
  /** 效果发起者（一般是玩家） */
  self: Combatant;
  /** 卡牌选中的单体目标；无目标时为 null */
  cardTarget: Combatant | null;
  /** STS2 附魔加成：本张攻击牌额外伤害（锋利） */
  enchantAtk?: number;
  /** STS2 附魔加成：本张格挡牌额外格挡（伶俐） */
  enchantBlock?: number;
  /** 造成本次伤害的敌人（只有敌方行动时才有），供 thorns 的 target: 'attacker' 解析 */
  attacker?: Combatant;
  source: 'card' | 'enemy' | 'status' | 'summon' | 'relic';
  /** X 费卡实际消耗的能量 */
  perEnergy?: number;
  /** 本回合是否已用过首次攻击加成 */
  firstAttackUsed?: boolean;
  /** 正在打出的卡牌 id */
  cardId?: string;
  /** 正在打出的卡牌是否已升级 */
  cardUpgraded?: boolean;
  /** 正在打出的卡牌实例（用于保留永久成长伤害/格挡） */
  cardInst?: import('../types.ts').CardInstance;
  /** 全局未实现 op 收集器 */
  tracker: { unimplemented: Set<string>; warnings: string[] };
}

/** 战斗内可触发的遗物时机 */
export type RelicWhen =
  | 'combat_start'
  | 'turn_start'
  | 'turn_end'
  | 'on_hurt'
  | 'on_kill'
  | 'on_lose_hp'
  | 'on_play_power'
  | 'on_exhaust'
  | 'on_discard'
  | 'on_death'
  | 'on_zero_cost_played'
  | 'on_card_played'
  | 'on_attack_played'
  | 'on_use_potion'
  | 'count_trigger';

export const EFFECT_MAX_DEPTH = 12;

type ExecOneFn = (ctx: EffectContext, e: Effect, depth: number) => void;
type PlayNoCostFn = (
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: import('../types.ts').CardInstance,
  tracker: { unimplemented: Set<string>; warnings: string[] },
) => void;
type PlayCardFn = (
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: import('../types.ts').CardInstance,
  target: Combatant | null,
  tracker: { unimplemented: Set<string>; warnings: string[] },
) => { ok: boolean; error?: string; energySpent: number };

let _execOne: ExecOneFn | null = null;
let _playNoCost: PlayNoCostFn | null = null;
let _playCard: PlayCardFn | null = null;

/** 由 play.ts 在模块初始化时注册执行入口，消除 helpers/hooks/ops 与 play 间的循环依赖 */
export function registerEffectRuntime(
  execOne: ExecOneFn,
  playNoCost: PlayNoCostFn,
  playCardFn: PlayCardFn,
): void {
  _execOne = execOne;
  _playNoCost = playNoCost;
  _playCard = playCardFn;
}

export function execOneDeferred(ctx: EffectContext, e: Effect, depth: number): void {
  if (_execOne) _execOne(ctx, e, depth);
}

export function playWithoutCostDeferred(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: import('../types.ts').CardInstance,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): void {
  if (_playNoCost) _playNoCost(data, state, rng, card, tracker);
}

export function playCardDeferred(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: import('../types.ts').CardInstance,
  target: Combatant | null,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): { ok: boolean; error?: string; energySpent: number } {
  if (!_playCard) return { ok: false, error: 'runtime not initialized', energySpent: 0 };
  return _playCard(data, state, rng, card, target, tracker);
}

/** 读取 Effect 数值字段，缺失时返回默认值 */
export function effNum(e: Effect, k: string, dflt = 0): number {
  const v = e[k];
  return typeof v === 'number' ? v : dflt;
}

/** 读取 Effect 上的 'self.<status>' 或固定数值 */
export function effNumOrSelfStatus(ctx: EffectContext, e: Effect, key: string, fromKey: string, dflt = 0): number {
  const from = e[fromKey];
  if (typeof from === 'string') return getStatus(ctx.self, from.replace('self.', ''));
  return effNum(e, key, dflt);
}

export function stateEnded(state: BattleState): boolean {
  return state.phase === 'victory' || state.phase === 'defeat' || state.player.hp <= 0;
}

/** 批量执行效果列表 */
export function runEffects(ctx: EffectContext, effects: Effect[], depth = 0): void {
  for (const e of effects) {
    if (stateEnded(ctx.state)) break;
    execOneDeferred(ctx, e, depth);
  }
}

/**
 * 把一组遗物的常驻被动合并成一份。数值类默认相加，
 * `*_mul` / `shop_discount` 相乘，`max_cards_per_turn` / `block_retain` 取最小，布尔取或。
 */
export function collectRelicPassives(data: GameData, relicIds: string[]): RelicPassives {
  const out: Record<string, number | boolean> = {};
  for (const id of relicIds) {
    const p = data.relics.get(id)?.passives;
    if (!p) continue;
    for (const k of Object.keys(p)) {
      const v = (p as Record<string, number | boolean | undefined>)[k];
      if (v === undefined) continue;
      if (typeof v === 'boolean') {
        out[k] = (out[k] as boolean | undefined) === true || v;
      } else if (k.endsWith('_mul') || k === 'shop_discount') {
        out[k] = ((out[k] as number | undefined) ?? 1) * v;
      } else if (k === 'max_cards_per_turn' || k === 'block_retain') {
        out[k] = out[k] === undefined ? v : Math.min(out[k] as number, v);
      } else {
        out[k] = ((out[k] as number | undefined) ?? 0) + v;
      }
    }
  }
  return out as RelicPassives;
}

/** 读一项战斗内被动 */
export function passiveOf(state: BattleState, key: keyof RelicPassives): number | boolean {
  const v = (state.relicPassives as Record<string, number | boolean> | undefined)?.[key as string];
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v;
  return 0;
}

/** 数值型被动 */
export function numPassive(state: BattleState, key: keyof RelicPassives): number {
  const v = passiveOf(state, key);
  return typeof v === 'number' ? v : 0;
}

/** 布尔型被动 */
export function boolPassive(state: BattleState, key: keyof RelicPassives): boolean {
  return passiveOf(state, key) === true;
}

/** 场上存活单位计数（随从与符分开占位） */
export function countUnits(state: BattleState, kind: 'minion' | 'rune'): number {
  return state.summons.filter((s) => s.hp > 0 && s.kind === kind).length;
}

/** 随从站场上限 */
export function minionCap(state: BattleState): number {
  return state.summonLimit + getStatus(state.player, 'summon_limit_up');
}

/** 强化牌的目标选择（mode === 'all' 选全部存活随从，否则挑攻击最高者） */
export function pickMinions(state: BattleState, mode: unknown): SummonInstance[] {
  const alive = state.summons.filter((s) => s.hp > 0 && s.kind === 'minion');
  if (alive.length === 0) return [];
  if (mode === 'all') return alive;
  return [alive.reduce((a, b) => ((b.atk ?? 0) > (a.atk ?? 0) ? b : a))];
}

/** 符的站场上限 */
export function runeCap(state: BattleState): number {
  return (state.runeLimit ?? 3) + getStatus(state.player, 'summon_limit_up');
}

/** 按单位定义挑选随从或符的站场上限 */
export function summonCapFor(state: BattleState, defId: string, data: GameData): number {
  const def = data.summons.get(defId);
  return def?.kind === 'rune' ? runeCap(state) : minionCap(state);
}

export function aliveEnemies(state: BattleState): EnemyInstance[] {
  return state.enemies.filter((e) => e.hp > 0);
}

/** 当前战斗中（手牌/抽牌堆/弃牌堆/消耗堆）的诅咒张数 */
export function countCurses(data: GameData, state: BattleState): number {
  const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
  return all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
}

/** 「每有 1 个诅咒就获得 X」类一次性派生能力 */
export const DERIVED_STATUS: Record<string, (state: BattleState, curses: number, per: number) => void> = {
  strength_per_curse: (state, curses, per) => {
    addStatus(state.player, 'strength', curses * per);
    state.log.push(`魔障：${curses} 个诅咒 → 力量 +${curses * per}`);
  },
  maxhp_and_strength_per_curse: (state, curses, per) => {
    addStatus(state.player, 'strength', curses * per);
    state.player.maxHp += curses * per;
    state.log.push(`魔道永昌：${curses} 个诅咒 → 最大生命 +${curses * per}、力量 +${curses * per}`);
  },
};

export function resolveTargets(ctx: EffectContext, target: unknown): Combatant[] {
  const { state } = ctx;
  switch (target) {
    case 'self':
      return [ctx.self];
    case 'player':
      return state.player.hp > 0 ? [state.player] : [];
    case 'target':
    case 'single_enemy':
      return ctx.cardTarget && ctx.cardTarget.hp > 0 ? [ctx.cardTarget] : [];
    case 'all_enemies':
      return aliveEnemies(state);
    case 'random_enemy': {
      const list = aliveEnemies(state);
      return list.length ? [ctx.rng.pick(list)] : [];
    }
    case 'attacker':
      if (ctx.attacker && ctx.attacker !== ctx.self) return [ctx.attacker];
      return ctx.cardTarget && ctx.cardTarget !== ctx.self ? [ctx.cardTarget] : [];
    case 'none':
    default:
      return [];
  }
}

export function evalCondition(ctx: EffectContext, cond: unknown): boolean {
  const { data, state } = ctx;
  if (!cond) return true;
  const c = cond as Record<string, unknown>;
  const numVal = (k: string, d: number): number => (typeof c[k] === 'number' ? (c[k] as number) : d);
  switch (c.type) {
    case 'cards_played_this_turn': {
      const n = c.card_type === 'attack' ? state.attacksPlayedThisTurn : state.cardsPlayedThisTurn;
      if (typeof c.max === 'number' && n > c.max) return false;
      return n >= numVal('min', 1);
    }
    case 'self_hp_below_pct':
      return state.player.hp * 100 <= state.player.maxHp * numVal('value', 50);
    case 'target_hp_below_pct': {
      const t = ctx.cardTarget;
      return !!t && t.hp * 100 <= t.maxHp * numVal('value', 50);
    }
    case 'has_status': {
      const who = ctx.cardTarget ?? ctx.self;
      const sid = String(c.status_id ?? c.status ?? '');
      const need = typeof c.min_stacks === 'number' ? c.min_stacks : numVal('min', 1);
      return getStatus(who, sid) >= need;
    }
    case 'has_any_debuff': {
      const who = (c.target === 'target' ? ctx.cardTarget : ctx.self) ?? ctx.self;
      return [...who.statuses.entries()].some(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff);
    }
    case 'lost_hp_last_turn':
      return (state.lostHpLastTurn ?? 0) >= numVal('min', 1);
    case 'summon_count': {
      const n = state.summons.filter((s) => s.hp > 0).length;
      if (typeof c.max === 'number' && n > c.max) return false;
      return n >= numVal('min', 1);
    }
    case 'energy_left':
      return state.energy >= numVal('min', 0);
    case 'is_first_turn':
      return state.turn === 1;
    case 'target_is_elite_or_boss':
      return !!ctx.cardTarget && (ctx.cardTarget as EnemyInstance).kind !== 'normal';
    case 'enemy_is_elite':
      return state.enemies.some((e) => e.kind !== 'normal' && e.hp > 0);
    case 'turn_number_at_most':
      return state.turn <= numVal('value', 1);
    case 'block_at_least':
      return state.player.block >= (typeof c.value === 'number' ? c.value : numVal('min', 10));
    case 'cards_in_hand':
      return state.hand.length >= numVal('min', 1);
    case 'hand_empty':
      return state.hand.length === 0;
    case 'no_attack_in_hand':
      return !state.hand.some((ci) => data.cards.get(ci.defId)?.type === 'attack');
    case 'cards_in_deck_with_tag': {
      const tag = String(c.tag ?? '');
      const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
      return all.some((ci) => data.cards.get(ci.defId)?.tags?.includes(tag));
    }
    case 'has_rune':
      return state.summons.some((s) => s.kind === 'rune' && s.hp > 0);
    case 'has_curse_in_hand':
      return state.hand.some((ci) => data.cards.get(ci.defId)?.type === 'curse');
    case 'has_minion':
      return state.summons.some((s) => s.kind === 'minion' && s.hp > 0);
    case 'distinct_rune_kinds':
      return new Set(state.summons.filter((s) => s.kind === 'rune' && s.hp > 0).map((s) => s.defId)).size >= numVal('min', 1);
    case 'played_skill_this_turn':
      return state.skillsPlayedThisTurn >= numVal('min', 1);
    case 'played_attack_this_turn':
      return state.attacksPlayedThisTurn >= numVal('min', 1);
    case 'no_hp_lost_last_turn':
      return !(state.lostHpLastTurn > 0);
    case 'self_hp_at_least_pct':
      return state.player.hp * 100 >= state.player.maxHp * numVal('value', 50);
    default:
      ctx.tracker.warnings.push(`未实现的条件: ${String(c.type)}`);
      return false;
  }
}

/** 取条件型数值（用于 scale / repeat 的动态次数） */
export function evalCount(ctx: EffectContext, spec: Record<string, unknown>): number {
  const { state, data } = ctx;
  const numSpec = (k: string, d: number): number => (typeof spec[k] === 'number' ? (spec[k] as number) : d);
  switch (spec.type) {
    case 'per_energy':
      return Math.max(1, ctx.perEnergy ?? 1);
    case 'cards_played_this_turn': {
      const n = spec.card_type === 'attack' ? state.attacksPlayedThisTurn : state.cardsPlayedThisTurn;
      return Math.min(numSpec('max', 99), Math.max(numSpec('min', 0), n));
    }
    case 'cards_in_hand':
      return Math.min(numSpec('max', 99), Math.max(numSpec('min', 0), state.hand.length));
    case 'summon_count':
      return state.summons.filter((s) => s.hp > 0).length;
    case 'cards_in_deck_with_tag': {
      const tag = String(spec.tag ?? '');
      const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
      return all.filter((ci) => data.cards.get(ci.defId)?.tags?.includes(tag)).length;
    }
    case 'curse_count':
      return countCurses(data, state);
    default:
      ctx.tracker.warnings.push(`未实现的计数条件: ${String(spec.type)}`);
      return 0;
  }
}
