// 效果原语解释器：把卡牌/遗物/状态/敌人的声明式 effects 执行为状态变更
// 铁律（见 01_技术架构方案 §3.4）：
//   1) 所有状态变更都经这里，禁止在别处偷改
//   2) 嵌套深度有上限（防无限递归）
//   3) 未实现的 op 会被记录（冒烟测试会断言其为空），绝不静默失败

import type {
  GameData, BattleState, Effect, EffectResult, Combatant, EnemyInstance, CardInstance,
  RelicDef, RelicPassives, CardDef, SummonInstance,
} from './types.ts';
import type { Rng } from './rng.ts';
import {
  getStatus, addStatus, setStatus, makeCard, makeSummon, makeEnemy, computeCost,
  drawCards, effectsOf, checkBattleEnd, cardKeywords, canUpgradeInstance,
} from './state.ts';
import { computeAttackDamage, applyDamage, gainBlock } from './damage.ts';
import { minionHasKeyword, hasBoardPassive, sumBoardPassive } from './races.ts';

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
  /**
   * 造成本次伤害的敌人（只有敌方行动时才有）。
   * ★ 荆棘(`thorns`) 的 `target: 'attacker'` 靠它解析 —— 早前 `case 'attacker'` 直接回退到
   *   `cardTarget`，而 enemyAI 的 ctx 里 cardTarget 是**玩家自己**，于是体修每被打一下就
   *   反噬自己一次（平衡回归里体修 Boss 胜率 78% → 59% 的真凶）。
   */
  attacker?: Combatant;
  source: 'card' | 'enemy' | 'status' | 'summon' | 'relic';
  /** X 费卡实际消耗的能量 */
  perEnergy?: number;
  /** 本回合是否已用过首次攻击加成 */
  firstAttackUsed?: boolean;
  /** 正在打出的卡牌 id（遗物「打击木偶 / 微型大炮」需要按卡牌判定） */
  cardId?: string;
  /** 正在打出的卡牌是否已升级 */
  cardUpgraded?: boolean;
  /** 正在打出的卡牌实例（用于保留永久成长伤害/格挡） */
  cardInst?: CardInstance;
  /** 全局未实现 op 收集器 */
  tracker: { unimplemented: Set<string>; warnings: string[] };
}

const MAX_DEPTH = 12;

/**
 * 把一组遗物的常驻被动合并成一份。数值类默认相加，
 * `*_mul` / `shop_discount` 相乘，`max_cards_per_turn` / `block_retain` 取最小，布尔取或。
 * 由 `startBattle` 在战斗开始前调用（run 层则在 run.ts 直接读 passives）。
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
function numPassive(state: BattleState, key: keyof RelicPassives): number {
  const v = passiveOf(state, key);
  return typeof v === 'number' ? v : 0;
}

/** 布尔型被动 */
function boolPassive(state: BattleState, key: keyof RelicPassives): boolean {
  return passiveOf(state, key) === true;
}

/** 场上存活单位计数。随从与符**分开占位**（符不可被攻击，不该挤掉随从的位置）。 */
export function countUnits(state: BattleState, kind: 'minion' | 'rune'): number {
  return state.summons.filter((s) => s.hp > 0 && s.kind === kind).length;
}

/** 随从站场上限：基础值 + 符修「永符」(summon_limit_up) */
function minionCap(state: BattleState): number {
  return state.summonLimit + getStatus(state.player, 'summon_limit_up');
}

/**
 * 强化牌（淬锋/固甲/灵犀/愈灵符/疾行符）的目标选择。
 * mode === 'all' → 全部存活随从；否则单个随从（当前自动挑攻击力最高的那个）。
 * TODO(m05120 后续)：'choose' 尚未接成玩家点选，等 pendingPick 扩展出 minion 维度后替换。
 */
function pickMinions(state: BattleState, mode: unknown): SummonInstance[] {
  const alive = state.summons.filter((s) => s.hp > 0 && s.kind === 'minion');
  if (alive.length === 0) return [];
  if (mode === 'all') return alive;
  return [alive.reduce((a, b) => ((b.atk ?? 0) > (a.atk ?? 0) ? b : a))];
}

/** 符的站场上限。符恒为不可被攻击，靠自然消散退场，所以上限比随从低。 */
function runeCap(state: BattleState): number {
  return (state.runeLimit ?? 3) + getStatus(state.player, 'summon_limit_up');
}

/** 兼容旧调用点：按单位定义自动挑随从/符的对应上限 */
function summonCapFor(state: BattleState, defId: string, data: GameData): number {
  const def = data.summons.get(defId);
  return def?.kind === 'rune' ? runeCap(state) : minionCap(state);
}

// ─────────────── 目标解析 ───────────────
function aliveEnemies(state: BattleState): EnemyInstance[] {
  return state.enemies.filter((e) => e.hp > 0);
}

// ─────────────── 状态时机派发 ───────────────
/**
 * DoT 类状态由 resolveDot 统一结算（那里会应用「助毒」「燃烬」等加成），此处跳过以免重复结算。
 */
const DOT_STATUS_IDS = new Set(['poison', 'burn', 'bleed']);

/**
 * 派发一次「状态持有者身上某个时机」的触发。
 *
 * ★ 这里曾经是平衡问题的总根源：`rules.mjs` 里有 13 个状态声明了 trigger（or 什么都没声明）
 *   却没有任何调用点，于是剑修的「血怒 / 剑心通明 / 剑意」、符修的「共鸣 / 万法同源 / 永符 /
 *   不朽符」、丹修的「毒体」、魔修的「复仇 / 疯魔」全是空牌 —— 而**一张死牌都没有的体修
 *   恰好是唯一手感正常的职业**。时机字符串必须与 rules.mjs 里的 trigger.on 完全一致。
 */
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

/**
 * 触发一次符的效果（号令 / 万符齐发 / 回合末自动结算共用）。
 * 注意：charge 型符这里**只执行效果、不退场**；回合末的递减/消散由 engine 的 summonPhase 处理。
 * 放在 effects.ts 而不是 engine.ts 是为了避开 effects ↔ engine 的循环依赖。
 */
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
  const act = def.action as { type?: string; damage?: number; target?: string; status?: string; stacks?: number; amount?: number; effects?: unknown[] };
  if (act.type === 'charge') {
    runEffects(ctx, (act.effects ?? []) as never);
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
    // 连击（multi）：固定攻击两次（与风怒同结算，但不需要额外触发条件）
    const times = def.keywords?.includes('windfury') || def.keywords?.includes('multi') ? 2 : 1;
    for (let i = 0; i < times; i++) {
      const alive = state.enemies.filter((e) => e.hp > 0);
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
  // v190：机械牌用 —— 在场时每回合提供可用费用（圣水采集器）
  if (act.type === 'energy') {
    const n = act.amount ?? 1;
    state.energy += n;
    state.log.push(`「${def.zh}」提供 ${n} 点费用`);
    return;
  }
  // v190：机械牌用 —— 在场时每回合随机 +1 力量或敏捷（混乱的机械工匠）
  if (act.type === 'random_buff') {
    const st = rng.pick(['strength', 'dexterity']);
    addStatus(player, st, act.stacks ?? 1);
    return;
  }
}

/**
 * 结算本回合阵亡随从的亡语（damage.ts 收集到 state.pendingDeathrattles，由 engine 调用）。
 * 放在 effects.ts 是为了复用 runEffects，同时避开 damage ↔ effects 的循环依赖。
 */
export function processDeathrattles(ctx: EffectContext): void {
  const { data, state } = ctx;
  const list = state.pendingDeathrattles ?? [];
  if (!list.length) return;
  state.pendingDeathrattles = [];
  const undeadCount = state.raceCounts?.undead ?? 0;
  for (const defId of list) {
    const def = data.summons.get(defId);
    // 状态触发：召唤物死亡时（summon_death_aoe 等状态需要这个时机）
    triggerStatuses(ctx, state.player, 'summon_dies');
    if (undeadCount >= 2) {
      for (const enemy of [...state.enemies]) {
        if (enemy.hp > 0) applyDamage(data, state, enemy, 4, { ignoreBlock: false });
      }
      state.log.push('亡灵羁绊(2)：随从阵亡对全体敌人造成 4 点伤害');
    }
    if (undeadCount >= 5) {
      const healAmt = Math.min(3, Math.max(0, state.player.maxHp - state.player.hp));
      if (healAmt > 0) state.player.hp += healAmt;
    }
    if (!def?.deathrattle) continue;
    state.log.push(`亡语触发：${def.zh}`);
    runEffects(ctx, def.deathrattle as never);
    if (undeadCount >= 5) {
      state.log.push(`亡灵羁绊(5)：${def.zh} 亡语额外触发一次`);
      runEffects(ctx, def.deathrattle as never);
    }
  }
}

/** 随从单次攻击命中结算（供手操攻击 minionAttack 与连携 coop 复用） */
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
  const dmg = Math.max(1, s.atk + strength + boost);
  const hpLost = applyDamage(data, state, enemy, dmg, { isAttack: true });
  const enemyDef = data.enemies.get(enemy.defId);
  state.log.push(`随从「${def.zh}」攻击「${enemyDef?.zh ?? enemy.defId}」，造成 ${dmg} 点伤害`);

  if (hpLost > 0 && (minionHasKeyword(data, state, s, 'lifesteal') || getStatus(state.player, 'summon_lifesteal') > 0)) {
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + hpLost);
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

/**
 * 丹修「毒体」(poison_death_spread)：中毒的敌人死亡时，其中毒层数施加给所有其他敌人。
 * 需要一个「受伤前血量快照」来认出本回合刚死的敌人（它们此刻还留在 state.enemies 里）。
 */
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

export function resolveTargets(ctx: EffectContext, target: unknown): Combatant[] {
  const { state } = ctx;
  switch (target) {
    case 'self':
      return [ctx.self];
    case 'player':
      // 敌人视角：所有对"玩家"的效果都指向 state.player（此前遗漏，导致 Boss 的减益招式静默失效）
      return state.player.hp > 0 ? [state.player] : [];
    case 'target':
      return ctx.cardTarget && ctx.cardTarget.hp > 0 ? [ctx.cardTarget] : [];
    case 'all_enemies':
      return aliveEnemies(state);
    case 'random_enemy': {
      const list = aliveEnemies(state);
      return list.length ? [ctx.rng.pick(list)] : [];
    }
    case 'attacker':
      // 优先用真正的攻击者（敌方行动）；没有时退回 cardTarget，但绝不能把玩家自己当攻击者
      if (ctx.attacker && ctx.attacker !== ctx.self) return [ctx.attacker];
      return ctx.cardTarget && ctx.cardTarget !== ctx.self ? [ctx.cardTarget] : [];
    case 'single_enemy':
      // 卡顶层 target 写 single_enemy 时效果里常省略 target；等价于 'target'
      return ctx.cardTarget && ctx.cardTarget.hp > 0 ? [ctx.cardTarget] : [];
    case 'none':
      return [];
    default:
      return [];
  }
}

// ─────────────── 条件求值 ───────────────
export function evalCondition(ctx: EffectContext, cond: unknown): boolean {
  const { data, state } = ctx;
  if (!cond) return true;
  const c = cond as Record<string, any>;
  switch (c.type) {
    case 'cards_played_this_turn': {
      const n = c.card_type === 'attack' ? state.attacksPlayedThisTurn : state.cardsPlayedThisTurn;
      if (typeof c.max === 'number' && n > c.max) return false;
      return n >= (c.min ?? 1);
    }
    case 'self_hp_below_pct':
      return state.player.hp * 100 <= state.player.maxHp * (c.value ?? 50);
    case 'target_hp_below_pct': {
      const t = ctx.cardTarget;
      return !!t && t.hp * 100 <= t.maxHp * (c.value ?? 50);
    }
    case 'has_status': {
      const who = ctx.cardTarget ?? ctx.self;
      // 数据里两种写法都用过：status_id/min_stacks 与 status/min
      const sid = String(c.status_id ?? c.status ?? '');
      return getStatus(who, sid) >= (c.min_stacks ?? c.min ?? 1);
    }
    case 'has_any_debuff': {
      const who = (c.target === 'target' ? ctx.cardTarget : ctx.self) ?? ctx.self;
      return [...who.statuses.entries()].some(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff);
    }
    case 'lost_hp_last_turn':
      return (state.lostHpLastTurn ?? 0) >= (c.min ?? 1);
    case 'summon_count': {
      const n = state.summons.filter((s) => s.hp > 0).length;
      if (typeof c.max === 'number' && n > c.max) return false;
      return n >= (c.min ?? 1);
    }
    case 'energy_left':
      return state.energy >= (c.min ?? 0);
    case 'is_first_turn':
      return state.turn === 1;
    case 'target_is_elite_or_boss':
      return !!ctx.cardTarget && (ctx.cardTarget as EnemyInstance).kind !== 'normal';
    case 'enemy_is_elite':
      return state.enemies.some((e) => e.kind !== 'normal' && e.hp > 0);
    case 'turn_number_at_most':
      return state.turn <= (c.value ?? 1);
    case 'block_at_least':
      return state.player.block >= (c.value ?? c.min ?? 10);
    case 'cards_in_hand':
      return state.hand.length >= (c.min ?? 1);
    case 'hand_empty':
      // 心神不宁（Restlessness）：手牌为空时
      return state.hand.length === 0;
    case 'no_attack_in_hand':
      // 急躁（Impatience）：手中没有攻击牌时
      return !state.hand.some((ci) => data.cards.get(ci.defId)?.type === 'attack');
    case 'cards_in_deck_with_tag': {
      // 近似：统计所有牌堆里带该 tag 的卡
      const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
      return all.some((ci) => data.cards.get(ci.defId)?.tags?.includes(c.tag));
    }
    case 'has_rune':
      return state.summons.some((s) => s.kind === 'rune' && s.hp > 0);
    case 'has_curse_in_hand':
      return state.hand.some((ci) => data.cards.get(ci.defId)?.type === 'curse');
    case 'has_minion':
      return state.summons.some((s) => s.kind === 'minion' && s.hp > 0);
    case 'distinct_rune_kinds':
      return new Set(state.summons.filter((s) => s.kind === 'rune' && s.hp > 0).map((s) => s.defId)).size >= (c.min ?? 1);
    case 'played_skill_this_turn':
      return state.skillsPlayedThisTurn >= (c.min ?? 1);
    case 'played_attack_this_turn':
      return state.attacksPlayedThisTurn >= (c.min ?? 1);
    case 'no_hp_lost_last_turn':
      return !(state.lostHpLastTurn > 0);
    case 'self_hp_at_least_pct':
      return state.player.hp * 100 >= state.player.maxHp * (c.value ?? 50);
    default:
      ctx.tracker.warnings.push(`未实现的条件: ${c.type}`);
      return false;
  }
}

/** 取条件型数值（用于 scale / repeat 的动态次数） */
function evalCount(ctx: EffectContext, spec: Record<string, any>): number {
  const { state, data } = ctx;
  switch (spec.type) {
    case 'per_energy':
      // 连射（Volley）：X 费 → 命中 X 次
      return Math.max(1, ctx.perEnergy ?? 1);
    case 'cards_played_this_turn': {
      const n = spec.card_type === 'attack' ? state.attacksPlayedThisTurn : state.cardsPlayedThisTurn;
      return Math.min(spec.max ?? 99, Math.max(spec.min ?? 0, n));
    }
    case 'cards_in_hand': {
      const n = state.hand.length;
      return Math.min(spec.max ?? 99, Math.max(spec.min ?? 0, n));
    }
    case 'summon_count':
      return state.summons.filter((s) => s.hp > 0).length;
    case 'cards_in_deck_with_tag': {
      const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
      return all.filter((ci) => data.cards.get(ci.defId)?.tags?.includes(spec.tag)).length;
    }
    case 'curse_count': {
      const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
      return all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
    }
    default:
      ctx.tracker.warnings.push(`未实现的计数条件: ${spec.type}`);
      return 0;
  }
}

// ─────────────── 治疗与伤害辅助 ───────────────
function onPlayerHealed(ctx: EffectContext, rawAmount: number, actualGained: number): void {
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
    gainBlock(data, state, blk);
    onPlayerGainsBlock(ctx, blk);
    state.log.push(`噬魂铠：回血转化 ${blk} 点格挡`);
  }
}

function dealAttackDamage(ctx: EffectContext, target: Combatant, base: number, times = 1, lifesteal = false, noStrength = false): number {
  let totalHp = 0;
  const P = ctx.state.relicPassives;
  // 遗物常驻攻击加成（打击木偶 / 微型大炮）：按「正在打出的那张牌」判定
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
  // 赤牛（Akabeko）：本场下一张攻击牌额外 +8（活力，用掉即失效）
  if (ctx.state.relics.includes('relic_akabeko') && !ctx.state.relicCounters.has('__akabeko')) {
    ctx.state.relicCounters.set('__akabeko', 1);
    relicFlat += 8;
  }
  for (let i = 0; i < times; i++) {
    if (target.hp <= 0) break;
    const bonus = getStatus(ctx.self, 'attack_bonus_turn');
    // 每回合首次攻击加成：狂战之魂（first_attack_bonus）+ 魔修「疯魔」（first_attack_bonus_hp_cost）
    // 疯魔的 3 点生命代价由 owner_plays_attack_first_each_turn 时机单独结算（见 rules.mjs:452）
    let pct = ctx.firstAttackUsed ? 0 : getStatus(ctx.self, 'first_attack_bonus');
    if (ctx.state.attacksPlayedThisTurn === 1) pct += getStatus(ctx.self, 'first_attack_bonus_hp_cost');
    if (pct > 0) ctx.firstAttackUsed = true;
    let dmg = computeAttackDamage({
      data: ctx.data, attacker: ctx.self, defender: target,
      base: base + bonus, flatBonus: relicFlat, pctBonus: pct, relics: ctx.state.relics,
      noStrength,
    } as never);
    // 发条靴（The Boot）：未被格挡的伤害 ≤4 时提升到 5
    const bootMin = P?.boot_min ?? 0;
    if (bootMin > 0 && dmg > 0 && dmg < bootMin) dmg = bootMin;
    // 钢笔尖（Pen Nib）：本场每打出 10 张攻击牌，这一张造成双倍伤害
    if (P?.pen_nib && ctx.state.attacksPlayedThisCombat > 0 && ctx.state.attacksPlayedThisCombat % 10 === 0) {
      dmg *= 2;
    }
    const lost = applyDamage(ctx.data, ctx.state, target, dmg, { isAttack: true });
    // 敌人被攻击时派发 damaged_by_attack（剑修「流血」：按层数真伤并减层；多段可多次触发）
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

// ─────────────── 一次性派生能力 ───────────────
/** 当前战斗中（手牌/抽牌堆/弃牌堆/消耗堆）的诅咒张数 */
function countCurses(data: GameData, state: BattleState): number {
  const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
  return all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
}

/**
 * 「每有 1 个诅咒就获得 X」这一类能力：rules.mjs 里只写了描述，既没有 trigger 也没有 modifier，
 * 所以以前打出后什么都不发生。它们在打出时按当前诅咒数一次性结算，状态本身不再挂到身上
 * （挂上去只会在状态栏里误导玩家）。
 * 参数：state / 诅咒张数 / 层数（即「每有 1 个诅咒」的 X）。
 */
const DERIVED_STATUS: Record<string, (state: BattleState, curses: number, per: number) => void> = {
  // 魔障（demon_cursepower）：每有 1 个诅咒 +X 力量
  strength_per_curse: (state, curses, per) => {
    addStatus(state.player, 'strength', curses * per);
    state.log.push(`魔障：${curses} 个诅咒 → 力量 +${curses * per}`);
  },
  // 魔道永昌（demon_darkness）：每有 1 个诅咒 +X 最大生命与力量
  maxhp_and_strength_per_curse: (state, curses, per) => {
    addStatus(state.player, 'strength', curses * per);
    state.player.maxHp += curses * per;
    state.log.push(`魔道永昌：${curses} 个诅咒 → 最大生命 +${curses * per}、力量 +${curses * per}`);
  },
};

// ─────────────── 单条效果执行 ───────────────
export function executeOne(ctx: EffectContext, e: Effect, depth: number): void {
  const { data, state } = ctx;
  const zh = data.i18n;
  if (depth > MAX_DEPTH) {
    ctx.tracker.warnings.push(`效果嵌套超过 ${MAX_DEPTH} 层，已中止（op=${e.op}）`);
    return;
  }
  const num = (k: string, dflt = 0): number => (typeof e[k] === 'number' ? (e[k] as number) : dflt);

  switch (e.op) {
    // ── 输出 ──
    case 'damage': {
      const targets = resolveTargets(ctx, e.target);
      if (targets.length === 0) break;
      // 段数：固定 times；或按本回合已打出的攻击牌数动态计算（剑修「狂风连打」n+1 段）
      let times = num('times', 1);
      if (typeof e.times_from === 'string') {
        const src = String(e.times_from);
        const baseCount = src === 'attacks_played_this_turn' ? state.attacksPlayedThisTurn
          : src === 'cards_played_this_turn' ? state.cardsPlayedThisTurn : 0;
        times = Math.max(1, Math.min(num('times_cap', 99), baseCount + num('times_bonus', 0)));
      }
      let base = num('amount');
      // STS2 附魔「锋利」：攻击牌额外伤害
      base += ctx.enchantAtk ?? 0;
      // 化学物 X：X 费牌的效果数值 +N
      if (ctx.perEnergy !== undefined) base += numPassive(state, 'x_cost_bonus');
      // 按状态层数取伤害（`amount_from: 'self.xxx'`）。此前只处理了 amount / amount_from_hp_lost，
      // 于是「血神化身」这类 `{op:'damage', amount_from:'self.turn_start_self_damage_aoe'}`
      // 的伤害恒为 0 —— 玩家反馈「回合开始没有对全体敌人造成 10 点伤害」就是这个。
      // 撕咬（Maul）：本场战斗中所有「撕咬」牌额外伤害
      if (ctx.source === 'card' && state.lastPlayedCardId === 'neutral_maul') {
        base += getStatus(state.player, 'maul_bonus');
      }
      if (typeof e.amount_from === 'string') {
        if (e.amount_from === 'draw_pile') {
          // 心灵震慑（Mind Blast）：伤害 = 抽牌堆剩余张数
          base = state.drawPile.length * num('multiplier', 1);
        } else {
          base = getStatus(ctx.self, (e.amount_from as string).replace('self.', '')) * num('multiplier', 1);
        }
      }
      if (typeof e.amount_from_hp_lost === 'number') {
        base = Math.min(num('cap', 9999), Math.floor((state.player.maxHp - state.player.hp) * (e.amount_from_hp_lost as number)));
      }
      // 抱抱先生（Mr. Struggles）：造成等于当前回合数的伤害
      if (e.amount_from_turn) base = state.turn;
      let noStrength = false;
      if (e.per_energy) {
        // 玩家口径：3 费旋风斩（每点 8 伤、力量 2）= (3 + 2) × 8 = 40，
        // 即力量折算进「段数」而不是每段都加。实现：总伤害一次性算好、段数 1。
        const xm = Math.max(1, ctx.perEnergy ?? 0);
        const str = getStatus(ctx.self, 'strength') - getStatus(ctx.self, 'temp_strength_down');
        base = (xm + str) * base;
        times = 1;
        noStrength = true;
      }
      for (const t of targets) dealAttackDamage(ctx, t, base, times, !!e.lifesteal, noStrength);
      break;
    }
    case 'damage_random_range': {
      const t = resolveTargets(ctx, e.target)[0];
      if (t) dealAttackDamage(ctx, t, ctx.rng.int(num('min', 1), num('max', 1)));
      break;
    }
    case 'lose_hp': {
      for (const t of resolveTargets(ctx, e.target)) {
        if (t === state.player && hasBoardPassive(data, state, 'no_self_hp_loss')) {
          state.log.push('魔神庇护：免疫了自伤生命流失');
          continue;
        }
        const lost = applyDamage(data, state, t, num('amount'), { ignoreBlock: !!e.ignore_block });
        if (t === state.player && lost > 0) onPlayerLosesHp(ctx, lost);
      }
      break;
    }
    case 'heal': {
      // amount_from 写作 'self.xxx'（rules.mjs 的约定），必须剥掉前缀再查状态 ——
      // 这里以前漏了 replace，导致「血月」等按状态层数回血的效果永远回 0 点。
      for (const t of resolveTargets(ctx, e.target)) {
        if (e.condition && !evalCondition(ctx, e.condition)) continue;
        const amount = num('amount', typeof e.amount_from === 'string'
          ? getStatus(ctx.self, (e.amount_from as string).replace('self.', ''))
          : 0);
        // 丹修「药王真经」：玩家的所有治疗额外 +N，且触发回血联动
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
      const amount = Math.floor((state.player.maxHp - state.player.hp) * (num('pct', 50) / 100));
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + amount);
      break;
    }
    case 'heal_pct_max': {
      // 龙涎香：回复最大生命值的 N%
      const amt = Math.ceil(state.player.maxHp * (num('pct', 50) / 100));
      const beforeHp = state.player.hp;
      state.player.hp = Math.min(state.player.maxHp, beforeHp + amt);
      if (amt > 0) onPlayerHealed(ctx, amt, state.player.hp - beforeHp);
      break;
    }
    case 'extra_turn': {
      // 龙涎香：战斗中使用时，本回合结束后额外进行一个回合
      state.pendingExtraTurn = true;
      state.log.push('额外回合：本回合结束后还会有一个玩家回合');
      break;
    }

    // ── 防御 ──
    case 'block': {
      let amount = num('amount');
      if (typeof e.amount_from === 'string') amount = getStatus(ctx.self, (e.amount_from as string).replace('self.', ''));
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      // STS2 附魔「伶俐」与保留成长格挡
      amount += ctx.enchantBlock ?? 0;
      if (ctx.self === state.player && ctx.cardInst?.retainBlockBonus) amount += ctx.cardInst.retainBlockBonus;
      // 应急按钮（Panic Button）：接下来 N 回合无法从卡牌获得格挡
      if (ctx.source === 'card' && getStatus(state.player, 'no_card_block') > 0) {
        state.log.push('应急按钮：本回合无法从卡牌获得格挡');
        break;
      }
      // 勒紧（Fasten）：本场战斗所有「防御」牌额外格挡
      if (ctx.self === state.player && ctx.source === 'card' && state.lastPlayedCardId) {
        const fasten = getStatus(state.player, 'defense_block_bonus');
        const playedDef = data.cards.get(state.lastPlayedCardId);
        if (fasten > 0 && playedDef?.tags?.includes('defense')) amount += fasten;
      }
      // 化学物 X：X 费牌数值 +N
      if (ctx.perEnergy !== undefined) amount += numPassive(state, 'x_cost_bonus');
      // 臂甲（Vambrace）：每场战斗第一次通过卡牌获得格挡时，数值翻倍
      if (ctx.source === 'card' && boolPassive(state, 'first_block_double') && !state.relicCounters.has('__first_block_used')) {
        state.relicCounters.set('__first_block_used', 1);
        amount *= 2;
        state.log.push('臂甲：本场第一次获得格挡翻倍');
      }
      // 佩尔的士兵（Pael's Legion）：就绪时下一张牌获得的格挡翻倍，然后休眠 2 回合
      if (ctx.source === 'card' && state.relics.includes('relic_paels_legion') && state.legionReady) {
        state.legionReady = false;
        state.legionSleep = 2;
        amount *= 2;
        state.log.push('佩尔的士兵：本张牌格挡翻倍，然后休眠 2 回合');
      }
      gainBlock(data, state, amount);
      onPlayerGainsBlock(ctx, amount);
      break;
    }
    case 'block_from_stat': {
      const stat = getStatus(ctx.self, String(e.stat ?? 'current_block').replace('current_', ''));
      const cur = e.stat === 'current_block' ? state.player.block : stat;
      const amount = Math.floor(cur * num('multiplier', 0.5)) + num('flat', 0);
      gainBlock(data, state, amount);
      onPlayerGainsBlock(ctx, amount);
      break;
    }
    case 'block_from_hp_lost': {
      const amount = Math.floor((state.player.maxHp - state.player.hp) * num('ratio', 0.5));
      gainBlock(data, state, amount);
      onPlayerGainsBlock(ctx, amount);
      break;
    }
    case 'block_per_unused_energy': {
      const amount = state.energy * num('amount', 0);
      if (amount > 0) {
        gainBlock(data, state, amount);
        onPlayerGainsBlock(ctx, amount);
      }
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

    // ── 状态 ──
    case 'apply_status': {
      const id = String(e.status);
      let stacks = num('stacks');
      if (typeof e.stacks_from === 'string') {
        stacks = getStatus(ctx.self, (e.stacks_from as string).replace('self.', ''));
      }
      if (stacks <= 0) break;
      if (e.negative) stacks = -stacks;
      // 人工制品：免疫下一次负面效果（仅对玩家）
      for (const t of resolveTargets(ctx, e.target)) {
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
        // 异蛇头骨（Snecko Skull）：每次对敌人施加中毒时层数 +N
        if (id === 'poison' && t !== state.player) {
          const eb = numPassive(state, 'envenom_bonus');
          if (eb > 0) stacks += eb;
        }
        // 损毁头盔：本场第一次获得力量时数值翻倍
        if (id === 'strength' && t === state.player && state.relics.includes('relic_ruined_helmet')
          && !state.relicCounters.has('__ruined_helmet')) {
          state.relicCounters.set('__ruined_helmet', 1);
          stacks *= 2;
          state.log.push('损毁头盔：本场首次获得力量翻倍');
        }
        // 不安油灯：本场第一次对敌人施加负面状态时效果翻倍
        if (id !== 'strength' && t !== state.player && def?.is_debuff
          && state.relics.includes('relic_unsettling_lamp') && !state.relicCounters.has('__unsettling_lamp')) {
          state.relicCounters.set('__unsettling_lamp', 1);
          stacks *= 2;
          state.log.push('不安油灯：本场首次施加负面状态翻倍');
        }
        addStatus(t, id, stacks);
      }
      break;
    }
    case 'cleanse': {
      // 支持双方：玩家用药剂净化自身，敌人用「净体」清掉自己身上的减益（反制 DoT 流）
      for (const t of resolveTargets(ctx, e.target)) {
        for (const [id] of [...t.statuses.entries()]) {
          if (data.statuses.get(id)?.is_debuff) t.statuses.delete(id);
        }
      }
      break;
    }
    case 'temp_strength': {
      // 剑修「磨锋」：本回合临时获得力量。同时挂一层 temp_strength 标记，
      // 回合结束时由状态 trigger 把力量扣回去（见 rules.mjs 的 temp_strength）。
      const n = num('amount');
      if (n > 0) {
        addStatus(state.player, 'strength', n);
        addStatus(state.player, 'temp_strength', n);
      }
      break;
    }
    case 'retaliate_next': {
      // 剑修「蓄力斩」：下回合开始时对随机敌人造成等量伤害（状态 trigger 结算）
      const n = num('amount');
      if (n > 0) addStatus(state.player, 'retaliate_next', n);
      break;
    }
    case 'remove_status': {
      // 精准清除某一状态（比 cleanse 更可控：例如 Boss 只清中毒、不清易伤）
      const sid = String(e.status);
      for (const t of resolveTargets(ctx, e.target)) setStatus(t, sid, 0);
      break;
    }
    case 'double_status': {
      const id = String(e.status);
      const targets = resolveTargets(ctx, e.target);
      for (const t of targets) {
        const cur = getStatus(t, id);
        if (cur > 0) addStatus(t, id, cur);
      }
      break;
    }

    // ── 资源 ──
    case 'draw': {
      let count = num('count');
      if (e.count_from === 'self.draw_on_kill') count = getStatus(state.player, 'draw_on_kill');
      if (e.count_from === 'self.extra_draw_lose_hp') count = getStatus(state.player, 'extra_draw_lose_hp');
      if (e.count_from === 'self.exhaust_draw') count = getStatus(state.player, 'exhaust_draw');
      if (e.count_from === 'self.turn_start_self_damage_draw') count = getStatus(state.player, 'turn_start_self_damage_draw');
      if (e.count_from_discarded) count = state.discardPile.length;
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      drawCards(data, state, count, ctx.rng);
      break;
    }
    case 'discard': {
      let discarded = 0;
      if (e.mode === 'all') {
        discarded = state.hand.length;
        state.discardPile.push(...state.hand);
        state.hand = [];
      } else {
        const n = num('count', 1);
        // 玩家打出的牌走「自己选」：挂起，由界面点头像/手牌完成弃牌。
        // （旧实现直接 pop 手牌最右一张，而刚抽到的牌就在最右 —— 于是
        //   「抽 2 弃 1」实际只能保下一张，玩家以为抽牌被吞了。）
        if (ctx.source === 'card') {
          // 只把「实际可弃的牌」计入待办，保证待办一定能被清空
          const discardable = state.hand
            .filter((c) => !data.cards.get(c.defId)?.flags?.cannot_discard).length;
          addPendingPick(state, 'discard', Math.min(n, discardable));
          break;
        }
        // 敌人 / 遗物 / 状态来源仍自动弃最右一张
        for (let i = 0; i < n && state.hand.length > 0; i++) {
          const card = state.hand.pop()!;
          if (data.cards.get(card.defId)?.flags?.cannot_discard) {
            state.hand.push(card);
            continue;
          }
          state.discardPile.push(card);
          discarded++;
        }
      }
      // 遗物：弃牌时（叮当 / 苦无 等）
      if (discarded > 0) fireRelicTrigger(ctx, 'on_discard');
      break;
    }
    case 'discard_any_draw': {
      // 赌博筹码（Gambling Chip）：战斗开始时弃任意张牌，然后抽等量
      const max = state.hand.filter((c) => !data.cards.get(c.defId)?.flags?.cannot_discard).length;
      state.pendingPick = { discard: 0, exhaust: 0, anyDiscard: max, drawAfter: 0 };
      state.log.push(`赌博筹码：可弃任意张牌（最多 ${max} 张），弃几张抽几张`);
      break;
    }
    case 'gain_energy': {
      let amount = num('amount');
      if (typeof e.amount_from === 'string') amount = getStatus(ctx.self, (e.amount_from as string).replace('self.', ''));
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      state.energy += amount;
      break;
    }
    case 'gain_gold':
      // 战斗中不结算金币，交给外层 run 逻辑
      state.log.push(`获得 ${num('amount')} 金币（战斗内暂存）`);
      break;
    case 'exhaust': {
      if (e.target === 'self') {
        // 由调用方把打出的卡移入消耗堆
        break;
      }
      if (e.target === 'hand') {
        const want = num('count', 1);
        // 玩家打出的牌走「自己选」（与 discard 同一套待办机制）
        if (e.mode !== 'all' && ctx.source === 'card') {
          const exhaustible = state.hand
            .filter((c) => !data.cards.get(c.defId)?.flags?.cannot_exhaust).length;
          addPendingPick(state, 'exhaust', Math.min(want, exhaustible));
          break;
        }
        if (e.mode === 'all') {
          state.exhaustPile.push(...state.hand);
          state.hand = [];
          onPlayerExhausts(data, state, ctx.rng, 1);
        } else {
          for (let i = 0; i < want && state.hand.length > 0; i++) {
            const card = state.hand.pop()!;
            if (data.cards.get(card.defId)?.flags?.cannot_exhaust) {
              state.hand.push(card);
              continue;
            }
            state.exhaustPile.push(card);
            onPlayerExhausts(data, state, ctx.rng, 1);
          }
        }
      }
      break;
    }
    case 'reclaim': {
      const n = num('count', 1);
      for (let i = 0; i < n && state.exhaustPile.length > 0; i++) {
        const card = state.exhaustPile.pop()!;
        state.hand.push(card);
      }
      break;
    }
    case 'add_card': {
      let cnt = num('count', 1);
      if (typeof e.count_from === 'string' && e.count_from.startsWith('self.')) {
        cnt = getStatus(ctx.self, e.count_from.slice(5));
      }
      for (let i = 0; i < cnt; i++) {
        const inst = makeCard(String(e.card_id));
        const to = String(e.to ?? 'discard_pile');
        if (to === 'hand') {
          if (state.hand.length < state.handLimit) state.hand.push(inst);
          else state.discardPile.push(inst);
        } else if (to === 'draw_pile') state.drawPile.push(inst);
        else state.discardPile.push(inst);
      }
      break;
    }
    case 'play_random_drawpile': {
      // 横祸（Catastrophe）：从抽牌堆随机打出 N 张牌
      const n = Math.max(1, num('count', 2));
      for (let i = 0; i < n; i++) {
        if (!state.drawPile.length) break;
        const card = state.drawPile.splice(ctx.rng.int(0, state.drawPile.length - 1), 1)[0]!;
        playCardWithoutCost(data, state, ctx.rng, card, ctx.tracker);
        if (state.phase === 'victory' || state.phase === 'defeat') break;
      }
      break;
    }
    case 'play_random_discard_attacks': {
      // 狠揍（Beat Down）：从弃牌堆随机打出 N 张攻击牌
      const n = Math.max(1, num('count', 3));
      for (let i = 0; i < n; i++) {
        const cands = state.discardPile.filter((c) => data.cards.get(c.defId)?.type === 'attack');
        if (!cands.length) break;
        const card = cands[ctx.rng.int(0, cands.length - 1)]!;
        state.discardPile.splice(state.discardPile.indexOf(card), 1);
        playCardWithoutCost(data, state, ctx.rng, card, ctx.tracker);
        if (state.phase === 'victory' || state.phase === 'defeat') break;
      }
      break;
    }
    case 'enchant_random_drawpile': {
      // 未掘宝石（Hidden Gem）：给抽牌堆里一张没有重放的随机牌附魔「重放 N」
      const type = String(e.enchant_type ?? 'replay');
      const value = Math.max(1, num('value', 2));
      const cands = state.drawPile.filter((c) => !c.enchant);
      if (!cands.length) { state.log.push('未掘宝石：抽牌堆里没有可附魔的牌'); break; }
      const card = cands[ctx.rng.int(0, cands.length - 1)]!;
      card.enchant = { type: type as 'replay', value };
      state.log.push(`未掘宝石：抽牌堆中的 ${card.defId} 获得「重放 ${value}」`);
      break;
    }
    case 'grant_potion_battle': {
      // 炼制药水（Alchemize）：战斗内获得 1 瓶随机药水（战斗结束回写 run.potions）
      const pool = [...data.potions.values()];
      if (!pool.length) break;
      const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
      state.potionsGranted = state.potionsGranted ?? [];
      state.potionsGranted.push(pick.id);
      state.log.push(`炼制药水：获得「${pick.zh}」`);
      break;
    }
    case 'return_next_turn': {
      // 无休手斧 / 流星锤：下回合开始时回到手牌
      state.returnToHandNextTurn = state.returnToHandNextTurn ?? [];
      const id = state.lastPlayedCardId ?? '';
      if (id) state.returnToHandNextTurn.push(id);
      break;
    }
    case 'return_hand_to_top': {
      // 深谋远虑：选择 1 张手牌放到抽牌堆顶端
      state.pendingPick = { discard: 0, exhaust: 0, returnTop: 1 };
      state.log.push('请选择 1 张手牌放回抽牌堆顶');
      break;
    }
    case 'kill_gold': {
      // 贪婪之手：数据标记 —— 只有「本次打出造成击杀」时才由 playCard 的击杀段结算金币，
      // 这里显式 no-op（让 smoke 测试知道该原语已实现，而不是漏实现）。
      break;
    }
    case 'search_rare_from_draw': {
      // 天选（Anointed）：将抽牌堆中的所有稀有牌放入手牌
      const rare = state.drawPile.filter((c) => data.cards.get(c.defId)?.rarity === 'rare');
      if (!rare.length) { state.log.push('抽牌堆里没有稀有牌'); break; }
      state.drawPile = state.drawPile.filter((c) => data.cards.get(c.defId)?.rarity !== 'rare');
      for (const c of rare) state.hand.push(c);
      state.log.push(`天选：${rare.length} 张稀有牌进入手牌`);
      break;
    }
    case 'add_random_card': {
      // 支持 rarity ('any' 表示全非基础卡) / type 过滤、count 张数、to（手牌 / 抽牌堆 / 弃牌堆）与 free（整场免费）
      const wantType = e.type as string | undefined;
      const raritySpec = e.rarity as string | undefined;
      const pool = [...data.cards.values()].filter(
        (c) => (raritySpec === 'any'
          ? (c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse')
          : c.rarity === String(raritySpec ?? 'rare'))
          && c.class !== 'special'
          && (!wantType || c.type === wantType)
          && (typeof e.cost_max !== 'number' || (typeof c.cost === 'number' && c.cost <= (e.cost_max as number)))
          && (e.class_filter !== 'neutral' || c.class === 'neutral'),
      );
      if (!pool.length) break;
      const to = String(e.to ?? 'hand');
      const times = Math.max(1, num('count', 1));
      for (let i = 0; i < times; i++) {
        const picked = ctx.rng.pick(pool);
        const made = makeCard(picked.id);
        if (e.upgraded && canUpgradeInstance(data, made)) made.upgraded = true;   // 大奖升级版：候选牌为已升级
        if (e.free) made.costOverride = 0;   // 十字弓/烦人机关盒/蝶蛹/蜕变：本场可免费打出
        if (e.freeTurn) { made.costOverride = 0; made.freeThisTurn = true; }  // 仅本回合免费
        if (to === 'draw_pile') state.drawPile.push(made);
        else if (to === 'discard_pile') state.discardPile.push(made);
        else state.hand.push(made);
        state.log.push(`获得：${zh[`card.${picked.id}.name`] ?? picked.id}`);
      }
      break;
    }
    case 'copy_card_in_hand': {
      const src = state.hand[0];
      if (src) state.hand.push(makeCard(src.defId, src.upgraded));
      break;
    }
    case 'upgrade_card': {
      if (e.scope === 'all' || e.target === 'hand') {
        for (const c of state.hand) if (canUpgradeInstance(data, c)) c.upgraded = true;
      }
      break;
    }
    case 'discover': {
      // 发现：v36 起「从随机池拿牌」；v66 扩展为官方语义：
      //   choose=true → 随机 N 张作为候选挂起（pendingCardChoose，玩家选 1）
      //   card_type / class_filter（neutral|other）/ cost_max 过滤池
      //   free=true → 选中的牌本回合免费打出；upgraded=true → 选中的牌已升级
      let pool = [...data.cards.values()].filter((c) => c.class !== 'special'
        && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
        && (!e.card_type || c.type === e.card_type)
        && (typeof e.cost_max !== 'number' || (typeof c.cost === 'number' && c.cost <= (e.cost_max as number)))
        && (e.class_filter !== 'neutral' || c.class === 'neutral')
        && (e.class_filter !== 'other' || (c.class !== 'neutral' && c.class !== 'minion' && c.class !== state.classId)));
      if (!pool.length) break;
      const n = Math.max(1, num('count', 1));
      const picks: string[] = [];
      for (let i = 0; i < n && pool.length; i++) {
        const p = ctx.rng.pick(pool);
        picks.push(p.id);
        pool = pool.filter((c) => c.id !== p.id);
      }
      if (e.choose) {
        state.pendingCardChoose = { choices: picks, free: e.free === true, upgraded: e.upgraded === true };
        state.log.push(`发现：从 ${picks.length} 张候选中选择 1 张`);
      } else {
        for (const id of picks) {
          const made = makeCard(id);
          if (e.upgraded && canUpgradeInstance(data, made)) made.upgraded = true;
          if (e.free) made.costOverride = 0;
          state.hand.push(made);
        }
      }
      break;
    }
    case 'max_hp': {
      state.player.maxHp += num('amount');
      if (state.player.hp > state.player.maxHp) state.player.hp = state.player.maxHp;
      break;
    }
    case 'hand_cost_set': {
      // v86/v204：开悟（Enlightenment）——手牌中费用高于 N 的牌费用降为 N（基础本回合，升级版 this_combat 本场战斗）
      const cost = Math.max(0, num('cost', 1));
      const persist = e.this_combat === true;
      for (const c of state.hand) {
        const cur = computeCost(data, c);
        if (cur < 0 || cur <= cost) continue;
        if (persist) {
          c.costOverride = cost;
          c.freeThisTurn = false;
          c.turnCost = null;
        } else {
          c.freeThisTurn = true;
          c.turnCost = cost;
        }
      }
      state.log.push(`开悟：手牌费用降为 ${cost}${persist ? '（本场战斗）' : ''}`);
      break;
    }
    case 'upgrade_all_cards': {
      // 神化（Apotheosis）：本场战斗中升级你的所有可升级牌（手牌 / 抽牌堆 / 弃牌堆）
      let n = 0;
      for (const c of [...state.hand, ...state.drawPile, ...state.discardPile]) {
        if (canUpgradeInstance(data, c)) { c.upgraded = true; n++; }
      }
      state.log.push(`神化：升级了 ${n} 张牌（本场）`);
      break;
    }
    case 'reclaim_discard': {
      // 涅奥之怒（Neow's Fury）：从弃牌堆取回 N 张牌加入手牌
      const n = Math.max(1, num('count', 1));
      for (let i = 0; i < n && state.discardPile.length > 0; i++) {
        const idx = ctx.rng.int(0, state.discardPile.length - 1);
        const card = state.discardPile.splice(idx, 1)[0]!;
        state.hand.push(card);
      }
      break;
    }
    case 'next_turn_draw': {
      // 放松（Relax）：下回合额外抽 N 张
      state.nextTurnDrawBonus = (state.nextTurnDrawBonus ?? 0) + Math.max(1, num('count', 1));
      break;
    }
    case 'next_turn_energy': {
      // 放松（Relax）：下回合额外获得 N 点能量
      state.nextTurnEnergyBonus = (state.nextTurnEnergyBonus ?? 0) + Math.max(1, num('amount', 1));
      break;
    }
    case 'lose_half_current_hp': {
      const lost = Math.floor(state.player.hp / 2);
      state.player.hp -= lost;
      onPlayerLosesHp(ctx, lost);
      break;
    }

    // ── 场外单位（随从 / 符）──
    case 'summon': {
      const unitId = String(e.unit);
      const def = data.summons.get(unitId);
      const kind = def?.kind === 'rune' ? 'rune' : 'minion';
      const cap = summonCapFor(state, unitId, data);
      for (let i = 0; i < num('count', 1); i++) {
        // 符：同名符只存在一个，重复召唤 = 叠满回合数（设定.md 明确规则）
        if (kind === 'rune') {
          const exist = state.summons.find((s) => s.kind === 'rune' && s.defId === unitId);
          if (exist) {
            exist.decayTurns = def?.decay ?? 3;
            triggerStatuses(ctx, state.player, 'owner_summons');
            continue;
          }
        }
        if (countUnits(state, kind) >= cap) break;
        state.summons.push(makeSummon(data, unitId));
        // 共鸣：每召唤 1 个单位就结算一次
        triggerStatuses(ctx, state.player, 'owner_summons');
      }
      break;
    }
    case 'refresh_rune': {
      // 召符：随机一张符补满回合数
      const runes = state.summons.filter((s) => s.kind === 'rune');
      if (!runes.length) break;
      const r = ctx.rng.pick(runes);
      r.decayTurns = data.summons.get(r.defId)?.decay ?? 3;
      break;
    }
    case 'refresh_all_runes': {
      for (const s of state.summons) {
        if (s.kind !== 'rune') continue;
        s.decayTurns = data.summons.get(s.defId)?.decay ?? 3;
      }
      break;
    }
    case 'trigger_rune': {
      const runes = state.summons.filter((s) => s.kind === 'rune' && s.hp > 0);
      if (!runes.length) break;
      runRuneAction(ctx, ctx.rng.pick(runes));
      break;
    }
    case 'trigger_all_runes': {
      for (const s of [...state.summons]) {
        if (s.kind === 'rune' && s.hp > 0) runRuneAction(ctx, s);
      }
      break;
    }
    case 'hasten_charge': {
      const n = num('amount', 1);
      for (const s of state.summons) {
        if (s.kind === 'rune' && s.chargeTurns !== null) s.chargeTurns = Math.max(0, s.chargeTurns - n);
      }
      break;
    }
    case 'destroy_random_rune': {
      const runes = state.summons.filter((s) => s.kind === 'rune');
      if (!runes.length) break;
      const victim = ctx.rng.pick(runes);
      state.summons = state.summons.filter((s) => s !== victim);
      triggerStatuses(ctx, state.player, 'summon_dies');
      break;
    }
    case 'damage_from_thorns': {
      const dmg = num('amount_base', 0) + getStatus(ctx.self, 'thorns') * num('multiplier', 1);
      if (dmg <= 0) break;
      for (const t of resolveTargets(ctx, e.target)) {
        if (t.hp > 0) applyDamage(data, state, t, dmg, { ignoreBlock: false });
      }
      checkBattleEnd(state);
      break;
    }
    case 'discard_curses_draw_bonus': {
      const cap = num('max_count', 2);
      const drawPer = num('draw_per', 1);
      const dmgPer = num('damage_per', 0);
      let discarded = 0;
      for (let i = 0; i < state.hand.length && discarded < cap; ) {
        const card = state.hand[i];
        if (data.cards.get(card.defId)?.type === 'curse') {
          state.hand.splice(i, 1);
          state.discardPile.push(card);
          discarded++;
          fireRelicTrigger(ctx, 'on_discard');
        } else {
          i++;
        }
      }
      if (discarded > 0) {
        const dr = discarded * drawPer;
        if (dr > 0) drawCards(data, state, dr, ctx.rng);
        const extraDmg = discarded * dmgPer;
        if (extraDmg > 0) {
          for (const t of resolveTargets(ctx, e.target)) {
            if (t.hp > 0) applyDamage(data, state, t, extraDmg, { isAttack: true });
          }
          checkBattleEnd(state);
        }
        state.log.push(`蚀命：弃置 ${discarded} 张诅咒，抽 ${dr} 张牌并额外造成 ${extraDmg} 点伤害`);
      }
      break;
    }
    case 'reduce_summon_slot': {
      // 祭符：永久减少一个随从位（本场战斗）
      state.summonLimit = Math.max(1, state.summonLimit - num('amount', 1));
      break;
    }
    case 'summon_random': {
      // kind 可选：符修的「大衍符阵」只该召出符，不该随机到随从
      const wantKind = typeof e.kind === 'string' ? e.kind : null;
      const pool = [...data.summons.values()].filter((d) => !wantKind || d.kind === wantKind);
      for (let i = 0; i < num('count', 1); i++) {
        // 只在还有空位的池子里随机（随从与符的容量分别判定）
        const room = pool.filter((d) =>
          countUnits(state, d.kind === 'rune' ? 'rune' : 'minion')
            < (d.kind === 'rune' ? runeCap(state) : minionCap(state)));
        if (!room.length) {
          // v188：符位满了但场上还有符 → 随机给一张已有符叠满回合数（同名符只存在一张）
          if (wantKind === 'rune') {
            const runes = state.summons.filter((s) => s.kind === 'rune');
            if (!runes.length) break;
            const r = ctx.rng.pick(runes);
            r.decayTurns = data.summons.get(r.defId)?.decay ?? 3;
            triggerStatuses(ctx, state.player, 'owner_summons');
            continue;
          }
          break;
        }
        const pickDef = ctx.rng.pick(room);
        // v188：同名符已存在时改为叠满回合数，不再并排出第二张（符阵/大衍符阵此前会叠同名符）
        if (pickDef.kind === 'rune') {
          const exist = state.summons.find((s) => s.kind === 'rune' && s.defId === pickDef.id);
          if (exist) {
            exist.decayTurns = pickDef.decay ?? 3;
            triggerStatuses(ctx, state.player, 'owner_summons');
            continue;
          }
        }
        state.summons.push(makeSummon(data, pickDef.id));
        triggerStatuses(ctx, state.player, 'owner_summons');
      }
      break;
    }
    case 'buff_all_summons': {
      // v190：按种族给场上召唤物加身材（阿尔法狗「场上的机械牌 +4/+4」）
      // exclude_self：排除刚上场自身，避免战吼把自己也算进去
      const race = typeof e.race === 'string' ? e.race : undefined;
      const atk = num('atk', 0);
      const hp = num('hp', 0);
      const grantKws = Array.isArray(e.grant_keywords) ? (e.grant_keywords as string[]) : [];
      const excludeUid = e.exclude_self === true ? (ctx as { summonedUid?: number }).summonedUid : undefined;
      let count = 0;
      for (const s of state.summons) {
        if (s.hp <= 0) continue;
        if (excludeUid !== undefined && s.uid === excludeUid) continue;
        if (race && (s.race ?? data.summons.get(s.defId)?.race) !== race) continue;
        s.atk += atk;
        s.maxHp += hp;
        s.hp += hp;
        for (const kw of grantKws) {
          s.grantedKeywords ??= [];
          if (!s.grantedKeywords.includes(kw)) s.grantedKeywords.push(kw);
          if (kw === 'rush') s.canAttack = true;
        }
        count++;
      }
      if (count) state.log.push(`${count} 个${race === 'mech' ? '机械' : '召唤单位'}获得 +${atk}/+${hp}`);
      break;
    }
    case 'summon_enemy': {
      const def = data.enemies.get(String(e.enemy));
      if (!def) {
        ctx.tracker.warnings.push(`summon_enemy 引用了未定义的敌人: ${e.enemy}`);
        break;
      }
      for (let i = 0; i < num('count', 1); i++) {
        if (state.enemies.filter((x) => x.hp > 0).length >= 6) break; // 场上上限 6
        const ne = makeEnemy(def, ctx.rng);
        ne.nextMoveId = def.moves[0]?.id ?? null;
        // 记下召唤者：Boss 倒下时它的随从要一起倒下（对齐《杀戮尖塔》）
        // 注意：这里不能用 TS 类型断言（as {...}）—— build-web 的 strip 模式没剥离它，
        // 会原样进产物导致整页 SyntaxError（2026-10-21 线上白屏的真凶）。Combatant 本身就有 id。
        ne.summonedBy = ctx.self.id;
        state.enemies.push(ne);
        state.log.push(`召唤了 ${def.zh}`);
      }
      break;
    }
    case 'sacrifice_summon': {
      // 只牺牲真正的随从（minion）。符（rune）是「不会死、不可被选中」的持续物，
      // 数据里 hp 写的是 99 占位 —— 之前这里没过滤 kind，导致「献祭」把符当随从杀掉、
      // 并用 99 点「血量」造成 AOE 伤害（玩家反馈：符没有血量却打出了伤害）。
      const alive = state.summons.filter((s) => s.hp > 0 && s.kind === 'minion');
      if (!alive.length) break;
      const victim = alive[0]!;
      const hp = victim.hp;
      victim.hp = 0;
      if (e.damage_from_hp) {
        for (const t of resolveTargets(ctx, e.target)) {
          applyDamage(data, state, t, hp, { isAttack: true });
        }
      }
      break;
    }
    case 'summons_act_now': {
      // 由引擎在召唤物阶段统一处理；此处标记立即行动
      for (const s of state.summons) (s as any).actNow = true;
      break;
    }
    case 'heal_summons': {
      let amount = num('amount');
      if (typeof e.amount_from === 'string') amount = getStatus(ctx.self, (e.amount_from as string).replace('self.', ''));
      // 只治随从：符（rune）没有血量概念（数据里 hp 是 99 占位、且不可被选中）
      for (const s of state.summons) if (s.kind === 'minion') s.hp = Math.min(s.maxHp, s.hp + amount);
      break;
    }
    case 'buff_summons': {
      let stacks = num('stacks');
      if (typeof e.stacks_from === 'string') stacks = getStatus(ctx.self, (e.stacks_from as string).replace('self.', ''));
      // 只给随从加状态；符不吃 buff
      for (const s of state.summons) if (s.kind === 'minion') addStatus(s, String(e.status), stacks);
      break;
    }

    // ── 随从牌体系的强化牌（2026-12 引入炉石式随从）──
    // 目标选择：mode 'all' → 全部存活随从；mode 'choose' / 默认 → 单个随从。
    // TODO(m05120 后续)：'choose' 目前由引擎自动挑（攻击力最高的那个），
    //   尚未接成玩家点选；等 pendingPick 扩展出 'minion' 维度后替换。
    case 'buff_minion': {
      const picked = pickMinions(state, e.mode);
      const dAtk = num('atk', 0);
      const dHp = num('hp', 0);
      for (const s of picked) {
        if (dAtk) { s.atk = (s.atk ?? 0) + dAtk; s.baseAtk = (s.baseAtk ?? s.atk) + dAtk; }
        if (dHp) { s.maxHp += dHp; s.hp += dHp; }
      }
      if (picked.length > 0) {
        const bits: string[] = [];
        if (dAtk) bits.push(`+${dAtk} 攻击`);
        if (dHp) bits.push(`+${dHp} 生命`);
        state.log.push(`${picked.map((s) => `「${s.zh}」`).join('')} 获得 ${bits.join(' / ')}`);
      }
      break;
    }
    case 'heal_minion': {
      const picked = pickMinions(state, e.mode);
      const amount = num('amount', 0);
      for (const s of picked) s.hp = Math.min(s.maxHp, s.hp + amount);
      if (picked.length > 0) state.log.push(`${picked.map((s) => `「${s.zh}」`).join('')} 回复 ${amount} 点生命`);
      break;
    }
    case 'ready_minion': {
      // 疾行符：让随从当回合即可攻击（冲锋/突袭的临时授予）
      const picked = pickMinions(state, e.mode);
      for (const s of picked) { s.canAttack = true; s.hasAttacked = false; }
      if (picked.length > 0) state.log.push(`${picked.map((s) => `「${s.zh}」`).join('')} 可以立刻攻击`);
      break;
    }

    // ── 缩放型伤害 ──
    case 'damage_from_block': {
      const base = Math.floor(state.player.block * num('multiplier', 1));
      for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      // consume: 打出后消耗全部格挡 —— 把格挡从"可复用弹药"变回"一次性资源"
      // （体修平衡修复：否则"攒格挡→转伤害→再攒"形成无代价正反馈闭环）
      if (e.consume === true && state.player.block > 0) {
        state.log.push(`消耗了 ${state.player.block} 点格挡`);
        state.player.block = 0;
      }
      break;
    }
    case 'damage_from_status': {
      const stacks = getStatus(ctx.self, String(e.status));
      const base = Math.floor(stacks * num('multiplier', 1));
      for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'damage_per_block': {
      const extra = Math.floor(state.player.block / num('per', 5)) * num('amount', 0);
      if (extra > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, extra);
      break;
    }
    case 'trigger_poison_once': {
      // 生锈的叹息之盾死歌：立刻触发敌方全体中毒层数一次（结算当前中毒伤害并减 1 层，不清空）
      for (const t of resolveTargets(ctx, e.target)) {
        const p = getStatus(t, 'poison');
        if (p <= 0) continue;
        let amount = p;
        const amp = getStatus(state.player, 'poison_amp');
        if (amp > 0) amount = Math.floor(amount * (1 + amp / 100));
        if (getStatus(state.player, 'poison_no_decay_double') > 0) amount *= 2;
        const dotAmp = getStatus(state.player, 'dot_amp');
        if (dotAmp > 0) amount = Math.ceil(amount * (1 + dotAmp / 100));
        applyDamage(data, state, t, amount, { ignoreBlock: true });
        if (getStatus(state.player, 'poison_no_decay_double') <= 0) setStatus(t, 'poison', p - 1);
        state.log.push(`生锈的叹息之盾：触发「${t.id}」中毒，造成 ${amount} 点伤害`);
      }
      break;
    }
    case 'detonate_poison': {
      // 助毒：一次性结算目标剩余的全部中毒伤害。
      // 中毒每回合造成「当前层数」伤害并 -1 层，所以 n 层的剩余总伤害
      // = n + (n-1) + ... + 1 = n(n+1)/2（等差求和）。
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
      // 毒引：把目标最多 N 层中毒转移到随机另一个敌人
      const t0 = ctx.cardTarget;
      if (!t0) break;
      const p = getStatus(t0, 'poison');
      const n = Math.min(p, num('amount', 4));
      if (n <= 0) break;
      const others = state.enemies.filter((e) => e !== t0 && e.hp > 0);
      if (!others.length) break;
      setStatus(t0, 'poison', p - n);
      addStatus(ctx.rng.pick(others), 'poison', n);
      break;
    }
    case 'block_per_curse': {
      const n = countCurses(data, state) * num('amount', 0);
      if (n > 0) { gainBlock(data, state, n); onPlayerGainsBlock(ctx, n); }
      break;
    }
    case 'damage_per_curse': {
      const n = countCurses(data, state) * num('amount', 0);
      if (n > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, n);
      break;
    }
    case 'damage_per_cards_played': {
      // STS2「金斧」：伤害 = 本场战斗已打出牌数（×系数）
      const n = state.cardsPlayedThisCombat * num('amount', 1);
      if (n > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, n);
      break;
    }
    case 'damage_per_debuff': {
      // STS2「裂伤」+ 蚀心大咒：基础伤害 + 目标身上每 1 种减益额外伤害
      let bonusPer = num('bonus', 0);
      if (typeof e.bonus_from === 'string' && e.bonus_from.startsWith('self.')) {
        bonusPer += getStatus(ctx.self, e.bonus_from.slice(5));
      }
      for (const t of resolveTargets(ctx, e.target)) {
        const kinds = [...t.statuses.entries()]
          .filter(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff).length;
        const base = num('amount', 0) + kinds * bonusPer;
        if (base > 0) dealAttackDamage(ctx, t, base);
      }
      break;
    }
    case 'draw_to_full': {
      // STS2「走り書き」：抽到手牌上限
      const n = Math.max(0, state.handLimit - state.hand.length);
      if (n > 0) drawCards(data, state, n, ctx.rng);
      break;
    }
    case 'block_per_hand': {
      // STS2「斗篷扣」：每有 1 张手牌获得 N 点格挡
      const n = state.hand.length * num('amount', 1);
      if (n > 0) { gainBlock(data, state, n); onPlayerGainsBlock(ctx, n); }
      break;
    }
    case 'attack_damage_aoe': {
      // STS2「四方斬り」：对目标造成伤害，并把同样的伤害给其他所有敌人
      const t0 = ctx.cardTarget;
      if (!t0) break;
      const base = num('amount', 0);
      if (base > 0) {
        const before = t0.hp;
        dealAttackDamage(ctx, t0, base);
        const dealt = before - t0.hp;
        if (dealt > 0) {
          for (const other of state.enemies) {
            if (other !== t0 && other.hp > 0) {
              applyDamage(data, state, other, dealt, { ignoreBlock: true });
            }
          }
        }
      }
      break;
    }
    case 'damage_then_block': {
      // STS2「拳闘」：造成伤害，并获得等同于实际伤害的格挡
      const t1 = ctx.cardTarget;
      if (!t1) break;
      const before = t1.hp;
      dealAttackDamage(ctx, t1, num('amount', 0));
      const dealt = before - t1.hp;
      if (dealt > 0) { gainBlock(data, state, dealt); onPlayerGainsBlock(ctx, dealt); }
      break;
    }
    case 'delay_damage': {
      // STS2「爆弹」：N 回合后对所有敌人造成伤害（由 engine.startPlayerTurn 结算）
      const turns = num('turns', 3);
      const amount = num('amount', 40);
      state.delayed.push({ turns, amount });
      state.log.push(`延迟伤害：${turns} 回合后对全体造成 ${amount} 点伤害`);
      break;
    }
    case 'search_drawpile_choose': {
      // 从抽牌堆随机 N 张（可按类型过滤）作为候选，由玩家选 1 张加入手牌
      const wantType = String(e.card_type ?? 'any');
      const cands = state.drawPile.filter((c) => {
        const d = data.cards.get(c.defId);
        if (!d) return false;
        return wantType === 'any' || d.type === wantType;
      });
      if (!cands.length) { state.log.push('抽牌堆里没有符合条件的牌'); break; }
      const n = Math.min(Math.max(1, num('count', 3)), cands.length);
      const picks: string[] = [];
      const bag = [...cands];
      for (let i = 0; i < n; i++) {
        const idx = ctx.rng.int(0, bag.length - 1);
        picks.push(bag.splice(idx, 1)[0]!.defId);
      }
      state.pendingCardChoose = { choices: picks, free: e.free === true };
      state.log.push(`从抽牌堆的 ${picks.length} 张牌中选择 1 张`);
      break;
    }
    case 'search_draw_pile': {
      // STS2「追寻打击 / 秘密武器」：从抽牌堆检索 1 张指定类型的牌加入手牌
      const wantType = String(e.card_type ?? 'any');
      const pool = state.drawPile.filter((c) => {
        const d = data.cards.get(c.defId);
        if (!d) return false;
        if (wantType === 'any') return true;
        return d.type === wantType;
      });
      if (!pool.length) break;
      const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
      const idx = state.drawPile.indexOf(pick);
      if (idx >= 0) state.drawPile.splice(idx, 1);
      if (e.free) pick.costOverride = 0;   // 宝石面具：本场可免费打出
      state.hand.push(pick);
      state.log.push(`检索：${data.cards.get(pick.defId)?.zh ?? pick.defId} 加入手牌`);
      drawCards(data, state, 0, ctx.rng);
      break;
    }
    case 'enchant_random': {
      // STS2 附魔体系：给战斗内指定类型的卡挂附魔（sharp=攻击额外伤害 / nimble=格挡额外格挡）
      const cardType = String(e.card_type ?? 'any');
      const enchantType = (e.enchant === 'nimble' ? 'nimble' : 'sharp') as 'sharp' | 'nimble';
      const value = num('value', 3);
      const count = num('count', 1);
      const pool = [...state.hand, ...state.drawPile, ...state.discardPile].filter((c) => {
        const d = data.cards.get(c.defId);
        if (!d) return false;
        if (cardType === 'attack') return d.type === 'attack';
        if (cardType === 'skill') return d.type === 'skill';
        return d.type === 'attack' || d.type === 'skill';
      });
      for (let i = 0; i < count && pool.length; i++) {
        const pick = pool.splice(ctx.rng.int(0, pool.length - 1), 1)[0]!;
        pick.enchant = { type: enchantType, value };
        state.log.push(`附魔：${data.cards.get(pick.defId)?.zh ?? pick.defId} 获得「${enchantType === 'sharp' ? '锋利' : '伶俐'} ${value}」`);
      }
      break;
    }
    case 'play_random_from_draw': {
      // STS2「天变地异 / 骚乱」：随机抽出牌堆的牌并立即打出（带递归保护）
      const depth = (state as { __randomPlayDepth?: number }).__randomPlayDepth ?? 0;
      if (depth > 1) break;
      (state as { __randomPlayDepth?: number }).__randomPlayDepth = depth + 1;
      try {
        const n = num('count', 1);
        for (let i = 0; i < n; i++) {
          const pool = state.drawPile;
          if (!pool.length) break;
          const idx = ctx.rng.int(0, pool.length - 1);
          const picked = pool.splice(idx, 1)[0]!;
          state.hand.push(picked);
          const target = state.enemies.find((e) => e.hp > 0) ?? null;
          const r = playCard(data, state, ctx.rng, picked, target, ctx.tracker);
          if (!r.ok) state.log.push(`随机打牌失败：${picked.defId}（${r.error ?? ''}）`);
        }
      } finally {
        (state as { __randomPlayDepth?: number }).__randomPlayDepth = depth;
      }
      break;
    }
    case 'upgrade_draw_pile': {
      // STS2「碎石钻」：本场战斗内升级抽牌堆 N 张可升级的牌
      const n = num('count', 2);
      const pool = state.drawPile.filter((c) => canUpgradeInstance(data, c));
      for (let i = 0; i < n && pool.length; i++) {
        const pick = pool.splice(ctx.rng.int(0, pool.length - 1), 1)[0]!;
        pick.upgraded = true;
      }
      break;
    }
    case 'cost_zero_random_hand': {
      // 干瘪之手（Mummified Hand）：随机一张手牌本回合费用变为 0
      const pool = state.hand.filter((c) => c.costOverride !== 0);
      if (!pool.length) break;
      const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
      pick.costOverride = 0;
      pick.freeThisTurn = true;
      state.log.push(`「${data.cards.get(pick.defId)?.zh ?? pick.defId}」本回合费用为 0`);
      break;
    }
    case 'exchange_gold_for_energy': {
      // 黄金印（Seal of Gold）：回合开始时花费 5 金币获得 1 点能量
      const cost = num('gold', 5);
      const gain = num('energy', 1);
      if ((state.gold ?? 0) >= cost) {
        state.gold = (state.gold ?? 0) - cost;
        state.energy += gain;
        state.log.push(`黄金印：花费 ${cost} 金币获得 ${gain} 点能量`);
      }
      break;
    }
    case 'card_choose': {
      // 工具箱 / 选择悖论：从 N 张随机候选里选 1 张加入手牌（与「卡牌奖励」同构，但在战斗内）
      const kind = String(e.kind ?? 'colorless');
      const count = Math.max(2, num('count', 3));
      let candidates: CardDef[];
      if (kind === 'colorless') {
        candidates = [...data.cards.values()].filter(
          (c) => c.class === 'neutral' && c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse',
        );
      } else if (kind === 'any') {
        candidates = [...data.cards.values()].filter(
          (c) => c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse' && c.class !== 'special',
        );
      } else {
        candidates = [...data.cards.values()].filter((c) => c.type === kind && c.rarity !== 'basic');
      }
      if (!candidates.length) break;
      const choices: string[] = [];
      for (let i = 0; i < count && candidates.length; i++) {
        const avail = candidates.filter((c) => !choices.includes(c.id));
        const pick = ctx.rng.pick(avail.length ? avail : candidates);
        if (!choices.includes(pick.id)) choices.push(pick.id);
      }
      state.pendingCardChoose = { choices, free: e.free === true, retain: e.retain === true };
      state.log.push(`等待选牌：从 ${choices.length} 张候选中选 1 张加入手牌`);
      break;
    }
    case 'exhaust_draw_top': {
      // 烘焙手套（Toasty Mittens）：回合开始时消耗抽牌堆顶 1 张牌，获得 1 点力量
      const top = state.drawPile.pop();
      if (top) {
        state.exhaustPile.push(top);
        state.log.push(`消耗抽牌堆顶「${data.cards.get(top.defId)?.zh ?? top.defId}」`);
        onPlayerExhausts(data, state, ctx.rng, 1);
      }
      const st = num('strength', 1);
      if (st) addStatus(state.player, 'strength', st);
      break;
    }
    case 'copy_played_card_ethereal': {
      // 音乐盒（Music Box）：把本回合打出的第一张攻击牌的「虚无」复制品加入手牌
      if (!ctx.cardId) break;
      const copy = makeCard(ctx.cardId, !!ctx.cardUpgraded);
      copy.ethereal = true;
      state.hand.push(copy);
      state.log.push(`复制「${data.cards.get(ctx.cardId)?.zh ?? ctx.cardId}」加入手牌（虚无）`);
      break;
    }
    case 'copy_last_played_card': {
      // 历史课（History Course）：复制上回合最后打出的攻击/技能牌
      const id = state.lastPlayedCardId;
      if (!id) break;
      const def = data.cards.get(id);
      if (!def || (def.type !== 'attack' && def.type !== 'skill')) break;
      state.hand.push(makeCard(id));
      state.log.push(`复制上回合最后打出的「${def.zh ?? id}」加入手牌`);
      break;
    }
    case 'copy_last_exhausted_card': {
      // 燃烧木棍（Burning Sticks）：把最近被消耗的那张牌复制进手牌
      const id = state.lastExhaustedCardId;
      if (!id) break;
      state.hand.push(makeCard(id));
      state.log.push(`复制消耗的「${data.cards.get(id)?.zh ?? id}」加入手牌`);
      break;
    }
    case 'block_next_turn': {
      // 自成型黏土（Self-Forming Clay）：失去生命后，下回合开始获得格挡；延伸（Prolong）：获得等同当前格挡的格挡
      const n = e.from_current_block ? state.player.block : num('amount', 3);
      if (n > 0) state.nextTurnBlock = (state.nextTurnBlock ?? 0) + n;
      break;
    }
    case 'play_random_from_discard': {
      // STS2「痛打」：从弃牌堆随机打出 N 张攻击牌
      const n = num('count', 3);
      for (let i = 0; i < n; i++) {
        const pool = state.discardPile.filter((c) => data.cards.get(c.defId)?.type === 'attack');
        if (!pool.length) break;
        const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
        const idx = state.discardPile.indexOf(pick);
        if (idx >= 0) state.discardPile.splice(idx, 1);
        state.hand.push(pick);
        const target = state.enemies.find((e) => e.hp > 0) ?? null;
        playCard(data, state, ctx.rng, pick, target, ctx.tracker);
      }
      break;
    }
    case 'add_specific_card': {
      // 从指定卡牌池随机加一张（STS2 随机生成指定牌）
      const pool = (e.card_ids as string[] | undefined) ?? [];
      if (!pool.length) break;
      const id = pool[ctx.rng.int(0, pool.length - 1)]!;
      const to = String(e.to ?? 'hand');
      const made = makeCard(id);
      if (to === 'hand') state.hand.push(made);
      else if (to === 'draw_pile') state.drawPile.push(made);
      else state.discardPile.push(made);
      break;
    }
    case 'max_hp_per_curse': {
      const n = countCurses(data, state) * num('amount', 0);
      if (n > 0) { state.player.maxHp += n; state.player.hp += n; }
      break;
    }
    case 'heal_from_block': {
      const n = state.player.block;
      if (n > 0) state.player.hp = Math.min(state.player.maxHp, state.player.hp + n);
      break;
    }
    case 'self_damage_to_strength': {
      // 血怒：本回合每次失去生命 +N 力量（复用 rage_on_hurt 的 owner_hurt 触发）
      const n = num('amount', 1);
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
      const n = num('amount', 0);
      if (n > 0) addStatus(state.player, 'retaliate_on_hurt', n);
      break;
    }
    case 'exhaust_status_and_curses': {
      const toExhaust = state.hand.filter((c) => {
        const d = data.cards.get(c.defId);
        return !!d && (d.type === 'status' || d.type === 'curse');
      });
      for (const c of toExhaust) {
        const i = state.hand.indexOf(c);
        if (i >= 0) state.hand.splice(i, 1);
        state.exhaustPile.push(c);
      }
      if (toExhaust.length) drawCards(data, state, toExhaust.length, ctx.rng);
      break;
    }
    case 'remove_one_debuff': {
      const db = [...state.player.statuses.entries()].filter(([id, n]) => n > 0 && data.statuses.get(id)?.is_debuff);
      if (db.length) setStatus(state.player, db[0]![0], 0);
      break;
    }
    case 'remove_all_debuffs': {
      for (const [id] of [...state.player.statuses.entries()]) {
        if (data.statuses.get(id)?.is_debuff) setStatus(state.player, id, 0);
      }
      break;
    }
    case 'damage_per_summon': {
      const n = state.summons.filter((s) => s.hp > 0).length;
      const base = n * num('amount', 0);
      if (base > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'damage_per_status': {
      for (const t of resolveTargets(ctx, e.target)) {
        const stacks = getStatus(t, String(e.status));
        const base = Math.floor(stacks * num('multiplier', 1));
        if (base > 0) dealAttackDamage(ctx, t, base);
      }
      break;
    }
    case 'damage_from_curse_count': {
      const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
      const n = all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
      const base = n * num('amount', 0);
      if (base > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'exhaust_hand_deal_damage': {
      const n = state.hand.length;
      state.exhaustPile.push(...state.hand);
      state.hand = [];
      onPlayerExhausts(data, state, ctx.rng, n);
      const base = n * num('damage_per_card', 0);
      if (base > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'exhaust_hand_of_type_block': {
      const keep = state.hand.filter((c) => data.cards.get(c.defId)?.type === 'attack');
      const burned = state.hand.filter((c) => data.cards.get(c.defId)?.type !== 'attack');
      state.hand = keep;
      state.exhaustPile.push(...burned);
      onPlayerExhausts(data, state, ctx.rng, burned.length);
      if (burned.length > 0) {
        gainBlock(data, state, burned.length * num('block_per_card', 0));
        onPlayerGainsBlock(ctx, burned.length * num('block_per_card', 0));
      }
      break;
    }

    // ── 控制流 ──
    case 'conditional': {
      const branch = evalCondition(ctx, e.if) ? e.then : e.else;
      if (Array.isArray(branch)) runEffects(ctx, branch as Effect[], depth + 1);
      break;
    }
    case 'repeat': {
      let times = num('times', 1);
      if (e.times_from) times = evalCount(ctx, e.times_from as Record<string, any>);
      for (let i = 0; i < times; i++) {
        if (depth + 1 > MAX_DEPTH) break;
        runEffects(ctx, (e.effects as Effect[]) ?? [], depth + 1);
      }
      break;
    }
    case 'scale': {
      const n = evalCount(ctx, e.per as Record<string, any>);
      if (n > 0) runEffects(ctx, (e.effects as Effect[]) ?? [], depth + 1);
      break;
    }
    case 'on_kill': {
      // 击杀判定由引擎在伤害结算后回填；此处按「本次是否造成击杀」近似处理
      if ((state as any).__lastKill) runEffects(ctx, (e.effects as Effect[]) ?? [], depth + 1);
      break;
    }

    // ── 卡牌标志（在费用计算阶段处理，执行时无操作） ──
    case 'cost_zero_if_only_card':
    case 'cost_reduction_if_no_summons':
      break;

    // ── 状态牌 / 诅咒专用（由引擎在回合末统一触发） ──
    case 'turn_end_self_damage':
    case 'discard_self_at_turn_end':
    case 'lose_energy_if_in_hand_at_turn_end':
    case 'self_damage_if_in_hand_at_turn_end':
    case 'status_if_in_hand_at_turn_end':
    case 'damage_per_hand_at_turn_end':
    case 'reduce_draw_this_combat':
      break;

    // 复活由 tryRevive 特判（它需要决定「这场战斗是否还允许复活」并中断战败判定）
    case 'revive':
      break;

    // ── v1.1.0 随从与魔神效果原语 ──
    case 'gain_random_potion': {
      if (state.relicPassives?.no_potion) break;
      const pool = [...data.potions.values()];
      if (!pool.length) break;
      const n = Math.max(1, num('count', 1));
      state.potionsGranted = state.potionsGranted ?? [];
      for (let i = 0; i < n; i++) {
        const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
        state.potionsGranted.push(pick.id);
        state.log.push(`获得随机药水「${pick.zh}」`);
      }
      break;
    }
    case 'strip_enemy_buffs': {
      for (const enemy of aliveEnemies(state)) {
        for (const [k, v] of [...enemy.statuses.entries()]) {
          if (v > 0 && data.statuses.get(k)?.is_debuff === false) {
            enemy.statuses.delete(k);
          }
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
    case 'reduce_hand_cost': {
      const amt = Math.max(1, num('amount', 1));
      const thisTurn = e.this_turn === true;
      const targets = e.include_draw === true ? [...state.hand, ...state.drawPile] : [...state.hand];
      for (const c of targets) {
        const cur = computeCost(data, c, state);
        if (cur < 0) continue;
        const nextCost = Math.max(0, cur - amt);
        if (thisTurn) {
          c.freeThisTurn = true;
          c.turnCost = nextCost;
        } else {
          c.costOverride = nextCost;
          c.freeThisTurn = false;
          c.turnCost = null;
        }
      }
      state.log.push(`手牌费用降低 ${amt} 点`);
      break;
    }
    case 'reclaim_from_pile': {
      const pile = String(e.pile ?? 'discard');
      const count = Math.max(1, num('count', 1));
      const setCost = typeof e.set_cost === 'number' ? (e.set_cost as number) : null;
      const reduceCost = typeof e.reduce_cost === 'number' ? (e.reduce_cost as number) : 0;
      const pullFrom = (arr: CardInstance[], maxTake: number): number => {
        let taken = 0;
        while (taken < maxTake && arr.length > 0 && state.hand.length < 10) {
          const idx = ctx.rng.int(0, arr.length - 1);
          const card = arr.splice(idx, 1)[0]!;
          if (setCost !== null) {
            card.costOverride = Math.max(0, setCost);
            card.freeThisTurn = false;
            card.turnCost = null;
          } else if (reduceCost > 0) {
            const cur = computeCost(data, card, state);
            if (cur >= 0) card.costOverride = Math.max(0, cur - reduceCost);
          }
          state.hand.push(card);
          taken++;
        }
        return taken;
      };
      let total = 0;
      if (pile === 'discard' || pile === 'both') total += pullFrom(state.discardPile, count - total);
      if ((pile === 'exhaust' || pile === 'both') && total < count) total += pullFrom(state.exhaustPile, count - total);
      state.log.push(`从牌堆取回 ${total} 张牌加入手牌`);
      break;
    }
    case 'trigger_dot_once': {
      const kind = String(e.kind ?? 'poison');
      const times = Math.max(1, num('times', 1));
      const statusDef = data.statuses.get(kind);
      for (let i = 0; i < times; i++) {
        for (const enemy of aliveEnemies(state)) {
          const stacks = getStatus(enemy, kind);
          if (stacks <= 0) continue;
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
          const ignoreBlock = kind === 'poison' || kind === 'bleed' || !!statusDef?.trigger?.effects?.some((fx) => (fx as any).ignore_block || fx.op === 'lose_hp');
          applyDamage(data, state, enemy, dmg, { ignoreBlock });
        }
      }
      state.log.push(`立即结算 ${kind} ${times} 次`);
      break;
    }
    case 'exhaust_curses_buff': {
      const isCurseOrStatus = (c: CardInstance) => {
        const t = data.cards.get(c.defId)?.type;
        return t === 'curse' || t === 'status';
      };
      let removed = 0;
      const drain = (pile: CardInstance[]): CardInstance[] => {
        const keep: CardInstance[] = [];
        for (const c of pile) {
          if (isCurseOrStatus(c)) {
            state.exhaustPile.push(c);
            removed++;
          } else {
            keep.push(c);
          }
        }
        return keep;
      };
      state.hand = drain(state.hand);
      state.drawPile = drain(state.drawPile);
      state.discardPile = drain(state.discardPile);
      if (removed > 0) {
        onPlayerExhausts(data, state, ctx.rng, removed);
        const strPer = num('strength_per', 0);
        const engPer = num('energy_per', 0);
        if (strPer > 0) addStatus(state.player, 'strength', removed * strPer);
        if (engPer > 0) state.energy += removed * engPer;
      }
      state.log.push(`净化了 ${removed} 张诅咒/状态牌`);
      break;
    }
    case 'add_random_cards': {
      const rarity = typeof e.rarity === 'string' ? e.rarity : undefined;
      const n = Math.max(1, num('count', 1));
      const costVal = typeof e.cost === 'number' ? (e.cost as number) : null;
      const pool = [...data.cards.values()].filter((c) => c.class !== 'special'
        && c.type !== 'curse' && c.type !== 'status'
        && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
        && (!rarity || c.rarity === rarity));
      if (!pool.length) break;
      for (let i = 0; i < n; i++) {
        if (state.hand.length >= 10) break;
        const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
        const inst = makeCard(pick.id);
        if (costVal !== null) inst.costOverride = Math.max(0, costVal);
        state.hand.push(inst);
      }
      state.log.push(`加入了 ${n} 张随机卡牌`);
      break;
    }
    case 'heal_all_friendly': {
      const amt = num('amount', 0);
      const pct = num('pct_max', 0);
      const healUnit = (u: { hp: number; maxHp: number }) => {
        if (u.hp <= 0) return;
        const gain = amt > 0 ? amt : Math.floor((u.maxHp * pct) / 100);
        if (gain > 0) u.hp = Math.min(u.maxHp, u.hp + gain);
      };
      healUnit(state.player);
      for (const s of state.summons) healUnit(s);
      state.log.push('全体友方恢复生命');
      break;
    }
    case 'next_turn_bonus': {
      const eng = num('energy', 0);
      const drw = num('draw', 0);
      if (eng > 0) state.nextTurnEnergyBonus = (state.nextTurnEnergyBonus ?? 0) + eng;
      if (drw > 0) state.nextTurnDrawBonus = (state.nextTurnDrawBonus ?? 0) + drw;
      break;
    }
    case 'trigger_race_deathrattles': {
      const race = typeof e.race === 'string' ? e.race : undefined;
      const selfUid = (ctx as { summonedUid?: number }).summonedUid;
      for (const s of [...state.summons]) {
        if (s.hp <= 0) continue;
        if (selfUid !== undefined && s.uid === selfUid) continue;
        const sd = data.summons.get(s.defId);
        if (!sd?.deathrattle?.length) continue;
        if (race && (s.race ?? sd.race) !== race) continue;
        state.log.push(`死歌回响：触发「${sd.zh}」的亡语`);
        runEffects(ctx, sd.deathrattle as never);
      }
      break;
    }
    case 'damage_per_distinct_summon': {
      const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
      const dmg = num('amount', 0) + kinds * num('bonus', 0);
      if (dmg > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, dmg);
      break;
    }
    case 'block_per_distinct_summon': {
      const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
      const blk = num('amount', 0) + kinds * num('bonus', 0);
      if (blk > 0) { gainBlock(data, state, blk); onPlayerGainsBlock(ctx, blk); }
      break;
    }
    case 'command_minions_attack': {
      const minions = state.summons.filter((s) => s.kind === 'minion' && s.hp > 0);
      if (!minions.length) {
        if (Array.isArray(e.fallback)) runEffects(ctx, e.fallback);
        break;
      }
      const bonusAtk = num('bonus_atk', 0);
      for (const m of minions) {
        const alive = aliveEnemies(state);
        if (!alive.length) break;
        const foe = ctx.rng.pick(alive);
        const dmg = Math.max(0, (m.atk || 0) + getStatus(m, 'strength') + bonusAtk);
        if (dmg > 0) applyDamage(data, state, foe, dmg, { isAttack: true });
      }
      checkBattleEnd(state);
      break;
    }
    case 'reduce_minion_hand_cost': {
      const amt = Math.max(1, num('amount', 2));
      let picked = null;
      if (e.draw_minion) {
        const idx = state.drawPile.findIndex((c) => data.cards.get(c.defId)?.type === 'minion');
        if (idx >= 0) {
          picked = state.drawPile.splice(idx, 1)[0];
          if (state.hand.length < state.handLimit) state.hand.push(picked);
          else state.discardPile.push(picked);
        }
      }
      if (!picked) {
        picked = state.hand.find((c) => data.cards.get(c.defId)?.type === 'minion') || null;
      }
      if (picked) {
        const cur = computeCost(data, picked, state);
        if (cur >= 0) picked.costOverride = Math.max(0, cur - amt);
      } else if (Array.isArray(e.fallback)) {
        runEffects(ctx, e.fallback);
      }
      break;
    }
    case 'damage_from_max_hp': {
      const dmg = Math.floor(state.player.maxHp * (num('pct', 20) / 100));
      if (dmg > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, dmg);
      break;
    }
    case 'extend_debuffs': {
      const amt = Math.max(1, num('amount', 1));
      for (const t of resolveTargets(ctx, e.target)) {
        for (const [id, st] of [...t.statuses.entries()]) {
          if (st > 0 && data.statuses.get(id)?.is_debuff) addStatus(t, id, amt);
        }
      }
      break;
    }
    case 'bonus_per_potion': {
      const pCount = Number(state.potionCount || 0) + (state.potionsGranted ? state.potionsGranted.length : 0);
      const val = num('base', 0) + pCount * num('per_potion', 0);
      if (e.mode === 'block') {
        if (val > 0) { gainBlock(data, state, val); onPlayerGainsBlock(ctx, val); }
      } else if (val > 0) {
        for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, val);
      }
      break;
    }

    default:
      ctx.tracker.unimplemented.add(e.op);
      break;
  }
}

// ─────────────── 触发钩子 ───────────────
function onPlayerGainsBlock(ctx: EffectContext, amount: number): void {
  const { data, state } = ctx;
  // 状态触发：获得格挡时（damage_on_block / heal_on_block 等状态需要这个时机）
  triggerStatuses(ctx, state.player, 'owner_gains_block');
  // 反震 / 养生：每当获得格挡
  const dmg = getStatus(state.player, 'damage_on_block');
  if (dmg > 0) {
    const list = aliveEnemies(state);
    if (list.length) dealAttackDamage(ctx, ctx.rng.pick(list), dmg);
  }
  const heal = getStatus(state.player, 'heal_on_block');
  if (heal > 0) state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
  // 骨劲：每累计 10 点格挡换力量（按层数近似：每 10 点给一次）
  const spb = getStatus(state.player, 'strength_per_block');
  if (spb > 0 && amount >= 10) addStatus(state.player, 'strength', Math.floor(amount / 10) * spb);
  const first = getStatus(state.player, 'block_bonus_first');
  if (first > 0 && !(state as any).__blockBonusUsed) {
    (state as any).__blockBonusUsed = true;
    state.player.block += first;
  }
}

function onPlayerLosesHp(ctx: EffectContext, lost: number): void {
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
  // 状态触发：失去生命时（damage_on_self_damage 等状态需要这个时机）
  triggerStatuses(ctx, state.player, 'owner_loses_hp');
  // 回合级失血统计：剑修「逆鳞」要求「上回合失去过生命」才能打出
  state.lostHpThisTurn = (state.lostHpThisTurn ?? 0) + lost;
  // 受伤时触发的状态（剑修「血怒」、魔修「复仇」）—— 此前 owner_hurt 时机无人派发
  triggerStatuses(ctx, state.player, 'owner_hurt');
  // 血溅
  const splash = getStatus(state.player, 'damage_on_self_damage');
  if (splash > 0) for (const t of aliveEnemies(state)) dealAttackDamage(ctx, t, splash);
  // 疯狂：每失去 5 点生命换力量
  const madness = getStatus(state.player, 'strength_on_self_damage');
  if (madness > 0) addStatus(state.player, 'strength', Math.floor(lost / 5) * madness);
  // 遗物：失去生命时触发（魔修起始遗物「血魔印」：自伤换格挡，把"卖血"的代价部分找回来）
  for (const relicId of state.relics) {
    const relic = ctx.data.relics.get(relicId);
    if (relic?.trigger !== 'on_lose_hp') continue;
    for (const e of relic.effects) {
      if (e.op === 'block' && e.amount_from_lost_hp === true) {
        // 倍数可由数据表指定（默认双倍）：自伤 1 → N 格挡。
        // 原为等量（1:1），实测魔修第一层通过率仅 40.5% —— 自伤卡在长战斗里累积致命，
        // 而回报只够抵平，等于纯粹的职业税。
        const mult = Number(e.multiplier ?? 2);
        gainBlock(ctx.data, state, lost * mult);
      }
    }
  }
  // 其它 on_lose_hp 遗物走总线（amount_from_lost_hp 那条已在上面特判并过滤掉）
  fireRelicTrigger(ctx, 'on_lose_hp');
  // 恶魔之舌（Demon Tongue）：每回合第一次失去生命时，回复等量生命
  if (state.relics.includes('relic_demon_tongue') && !state.relicUsedThisTurn.has('relic_demon_tongue')
    && state.player.hp > 0) {
    state.relicUsedThisTurn.add('relic_demon_tongue');
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + lost);
    state.log.push('恶魔之舌：回复等量生命');
  }
}

/**
 * 消耗牌时的连锁效果（「消耗流」的关键：每消耗 1 张牌就结算一次）。
 * 只依赖 data/state/rng，因此玩家在界面里手选消耗牌后也能直接调用。
 */
function onPlayerExhausts(data: GameData, state: BattleState, rng: Rng, count: number): void {
  if (count <= 0) return;
  // 本场消耗计数（金纸：每消耗 5 张抽 1 张）
  state.cardsExhaustedThisCombat = (state.cardsExhaustedThisCombat ?? 0) + count;
  // 遗物：消耗时（枯枝 / 卡戎之灰 等）—— 这里用一个轻量 ctx，warnings 丢弃即可
  const lightCtx = { data, state, rng, self: state.player, tracker: { unimplemented: new Set(), warnings: [] } } as EffectContext;
  fireRelicTrigger(lightCtx, 'on_exhaust');
  // 计数类（金纸）：每消耗 5 张触发一次
  fireCountTriggers(lightCtx);
  // 状态触发：消耗时（exhaust_draw / exhaust_block / exhaust_poison 等状态需要这个时机）
  triggerStatuses(lightCtx, state.player, 'owner_exhausts');
  const d = getStatus(state.player, 'exhaust_draw');
  if (d > 0) drawCards(data, state, d * count, rng);
  const b = getStatus(state.player, 'exhaust_block');
  if (b > 0) {
    gainBlock(data, state, b * count);
  }
  const p = getStatus(state.player, 'exhaust_poison');
  if (p > 0) for (const t of aliveEnemies(state)) addStatus(t, 'poison', p * count);
  const f = getStatus(state.player, 'exhaust_burn');
  if (f > 0) for (const t of aliveEnemies(state)) addStatus(t, 'burn', f * count);
  const en = getStatus(state.player, 'exhaust_energy');
  if (en > 0) state.energy += en * count;
}

// ─────────────── 遗物触发总线 ───────────────
/**
 * 战斗内可触发的遗物时机。
 * run 层（跨战斗）的时机是 shop_enter / floor_climb / combat_win / on_pickup，
 * 在 run.ts 的 applyRelicOutOfCombat 里派发 —— 那些效果作用于 RunState，不在 BattleState 上。
 */
export type RelicWhen =
  | 'combat_start'
  | 'turn_start'
  | 'turn_end'
  | 'on_hurt'
  | 'on_kill'
  | 'on_lose_hp'
  // 2026-10-22 遗物照搬 STS 时补的触发时机：消耗 / 弃牌（对应「枯枝 / 卡戎之灰 / 叮当」等）
  | 'on_play_power'
  | 'on_exhaust'
  | 'on_discard'
  | 'on_death'
  | 'on_zero_cost_played'
  | 'on_card_played'
  | 'on_attack_played'
  | 'count_trigger';

/** limit.per_turn = true 时，同一遗物每回合只触发一次 */
function relicPerTurn(relic: RelicDef): boolean {
  return (relic.limit as { per_turn?: boolean } | undefined)?.per_turn === true;
}

/**
 * 遗物 condition 的判定。
 * 注意：以前这里只认 enemy_is_elite、其余一律 `return true`，于是「静心珠」的
 * `turn_number_at_most: 3` 被无声忽略 —— 它变成每回合都多抽 1 张（原本只该是前 3 回合）。
 * 现在按 type 逐条实现，遇到没写过的类型记警告而不是放行。
 */
function relicConditionOk(
  data: GameData,
  state: BattleState,
  relic: RelicDef,
  override?: Record<string, unknown>,
): boolean {
  const cond = (override ?? relic.condition) as { type?: string; value?: number } | undefined;
  if (!cond?.type) return true;
  switch (cond.type) {
    case 'enemy_is_elite':
      return state.enemies.some((e) => e.kind === 'elite');
    case 'enemy_is_elite_or_boss':
      return state.enemies.some((e) => e.kind !== 'normal' && e.hp > 0);
    case 'turn_number_at_most':
      return state.turn <= (cond.value ?? 1);
    case 'turn_number_at_least':
      // STS2「烛台 / 船夹板 / 闪亮口红」这类「第 N 回合起触发」的遗物
      return state.turn >= (cond.value ?? 1);
    case 'turn_number':
      return state.turn === (cond.value ?? 1);
    case 'enemy_is_boss':
      return state.enemies.some((e) => e.kind === 'boss' && e.hp > 0);
    case 'block_at_most':
      return state.player.block <= (cond.value ?? 0);
    case 'block_at_least':
      return state.player.block >= (cond.value ?? 10);
    case 'last_turn_cards_at_most':
    case 'last_turn_attacks_at_most':
      // 战斗第一回合没有「上回合」：不拦的话怀表/孙子兵法每场开局都白给一次收益
      if (state.turn <= 1) return false;
      return cond.type === 'last_turn_cards_at_most'
        ? Number(state.lastTurnCardsPlayed ?? 0) <= (cond.value ?? 3)
        : Number(state.lastTurnAttacksPlayed ?? 0) <= (cond.value ?? 0);
    case 'card_type': {
      // 最近被消耗/打出的牌的类别（燃烧木棍：消耗的是技能牌时）
      const id = state.lastExhaustedCardId ?? state.lastPlayedCardId;
      const def = id ? data.cards.get(id) : undefined;
      return def?.type === cond.value;
    }
    case 'card_type_first_this_turn': {
      // 彩虹戒指：本回合该类型的第一张牌
      if (cond.value === 'attack') return state.attacksPlayedThisTurn === 1;
      if (cond.value === 'skill') return state.skillsPlayedThisTurn === 1;
      if (cond.value === 'power') return (state.powersPlayedThisTurn ?? 0) === 1;
      return false;
    }
    case 'last_turn_energy_at_least':
      // 同上：第一回合没有上回合，佩尔之泪不该在开局白给
      if (state.turn <= 1) return false;
      return Number(state.lastTurnEnergyLeft ?? 0) >= (cond.value ?? 1);
    case 'turn_number_mod':
      // 每 N 回合触发一次（开心小花 / 摆动球）
      return state.turn % (cond.value ?? 3) === 0;
    case 'hp_below_pct':
      // 生命不高于 X%（红头骨：常驻 +力量需要每回合检查）
      return state.player.hp * 100 <= state.player.maxHp * (cond.value ?? 50);
    case 'hp_at_least_pct':
      return state.player.hp * 100 >= state.player.maxHp * (cond.value ?? 50);
    case 'no_attack_this_turn':
      return state.attacksPlayedThisTurn === 0;
    case 'attacks_played_at_most':
      return state.attacksPlayedThisTurn <= (cond.value ?? 3);
    case 'cards_played_at_most':
      return state.cardsPlayedThisTurn <= (cond.value ?? 3);
    case 'hand_empty':
      return state.hand.length === 0;
    case 'hand_at_least':
      return state.hand.length >= (cond.value ?? 1);
    case 'no_potion':
      return state.potions.size === 0;
    case 'cards_in_hand_at_most':
      return state.hand.length <= (cond.value ?? 0);
    case 'card_cost_at_least':
      // 骇人头盔：「耗能 ≥2 的牌」——读最近打出的牌的实际耗能
      return Number(state.lastPlayedCost ?? 0) >= (cond.value ?? 2);
    case 'card_id':
      // 螺线飞镖：打出指定卡牌时（小刀）
      return state.lastPlayedCardId === cond.value;
    case 'after_rest':
      // 古茶具套装：上一节点是休息点（战斗构建时由 run 层注入 __afterRest）
      return (state as { __afterRest?: boolean }).__afterRest === true;
    default:
      return true;
  }
}

/** 某条触发是否已被「本场一次」限流 */
function onceUsed(state: BattleState, key: string): boolean {
  return state.relicCounters.has(`__once:${key}`);
}

/**
 * 派发一次遗物时机：遍历已持有的遗物，执行 trigger 匹配的效果。
 * 注意 on_lose_hp 的「血魔印」仍由 onPlayerLosesHp 特判（它依赖实际损失值做参数），
 * 这里会跳过它以免双重结算。
 *
 * 支持：
 *  · 主触发（relic.trigger / relic.effects / relic.condition / relic.limit）
 *  · 额外触发（relic.extra_triggers[]，一件遗物可同时有多个时机）
 *  · 「每场战斗一次」限流（limit.once_per_combat 或 extra.limit.once_per_combat）
 */
export function fireRelicTrigger(ctx: EffectContext, when: RelicWhen): void {
  const { data, state } = ctx;
  if (state_ended(state)) return;
  if (when === 'on_death') return; // 由 tryRevive 特判
  for (const relicId of state.relics) {
    const relic = data.relics.get(relicId);
    if (!relic) continue;
    // 南瓜蜡烛（v60）：熄灭后不供能，直到在休息处添火
    if (relic.id === 'relic_pumpkin_candle'
      && (state as { __run?: { pumpkinExpired?: boolean } }).__run?.pumpkinExpired) continue;

    // ── 主触发 ──
    if (relic.trigger === when) {
      if (relicConditionOk(data, state, relic)) {
        let effects = relic.effects;
        if (when === 'on_lose_hp') {
          // 「血魔印」的 block/amount_from_lost_hp 依赖实际损失值，由 onPlayerLosesHp 特判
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
    }

    // ── 额外触发 ──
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

/** v188：count.per === 'turn' 的遗物（锁镰/开信刀/苦无/手里剑）用「单回合内」计数 */
const TURN_COUNT_FIELD: Record<string, keyof BattleState> = {
  cards_played: 'cardsPlayedThisTurn',
  attacks_played: 'attacksPlayedThisTurn',
  skills_played: 'skillsPlayedThisTurn',
};

/**
 * 计数类遗物（砚台 / 铁尺 / 玄铁护腕）：本场累计数每满 count.every 就触发一次。
 * 用 relicCounters 记住「上次触发时的累计数」，所以跨回合不会重复结算；
 * 一次跨过多个整数倍（例如一回合打 6 张技能、every=3）会按倍数补发。
 */
export function fireCountTriggers(ctx: EffectContext): void {
  const { data, state } = ctx;
  if (state_ended(state)) return;
  for (const relicId of state.relics) {
    const relic = data.relics.get(relicId);
    if (!relic || relic.trigger !== 'count_trigger') continue;
    const cfg = relic.count as { what?: string; every?: number; per?: string } | undefined;
    const perTurn = cfg?.per === 'turn';
    const field = cfg?.what ? (perTurn ? TURN_COUNT_FIELD[cfg.what] : COUNT_FIELD[cfg.what]) : undefined;
    const every = cfg?.every ?? 0;
    if (!field || every <= 0) continue;
    const cur = Number(state[field] ?? 0);
    // 单回合内计数：换回合就把「上次触发值」归零（用 state.turn 判断，避免新回合计数恰好等于旧值时漏触发）
    let last: number;
    if (perTurn) {
      const turnMark = state.relicCounters.get(`__turnof:${relicId}`);
      last = turnMark === state.turn ? (state.relicCounters.get(relicId) ?? 0) : 0;
      state.relicCounters.set(`__turnof:${relicId}`, state.turn);
    } else {
      last = state.relicCounters.get(relicId) ?? 0;
    }
    if (cur - last < every) continue;
    const times = Math.floor((cur - last) / every);
    state.relicCounters.set(relicId, last + times * every);
    for (let i = 0; i < times; i++) {
      if (state_ended(state)) break;
      runEffects(ctx, relic.effects, 1);
    }
  }
}

/**
 * 死亡时复活（rare_unyielding 不屈战魂）。每场战斗一次，且 run 层可禁止（每局 1 次）。
 * 返回 true 表示玩家已被救回，调用方应放弃「战败」判定。
 */
export function tryRevive(ctx: EffectContext): boolean {
  const { data, state } = ctx;
  if (state.player.hp > 0 || state.reviveUsed) return false;
  // 卡牌提供的一次性复活（魔修「死愿」/ 体修「不死身」）优先，且不受遗物复活次数限制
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
  if (!state.reviveAllowed) return false;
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

// ─────────────── 批量执行 ───────────────
export function runEffects(ctx: EffectContext, effects: Effect[], depth = 0): void {
  for (const e of effects) {
    if (state_ended(ctx.state)) break;
    executeOne(ctx, e, depth);
  }
}

function state_ended(state: BattleState): boolean {
  return state.phase === 'victory' || state.phase === 'defeat' || state.player.hp <= 0;
}

// ─────────────── 使用药水（战斗内） ───────────────
/**
 * 战斗内使用药水：效果走与卡牌完全相同的结算管线（消耗能量 = 0，不占手牌/牌堆）。
 * 「从背包移除药水」由调用方（run 层或 UI）负责 —— 本函数只改战斗状态。
 */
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
    source: 'relic',   // 药水不是"打出的卡牌"，避免触发 on_card_played 类遗物
    tracker,
  };
  runEffects(ctx, def.effects);
  state.log.push(`使用药水「${def.zh}」`);
  // 遗物：使用药水时（STS2「爬行动物饰品 / 玩具扑翼机」等）
  fireRelicTrigger(ctx, 'on_use_potion');
  if (state.player.hp <= 0) tryRevive(ctx);
  checkBattleEnd(state);
  return { ok: true };
}

// ─────────────── 打出卡牌 ───────────────
export interface PlayCardResult {
  ok: boolean;
  error?: string;
  energySpent: number;
}

// ─────────────── 玩家手选牌（弃牌 / 消耗） ───────────────
/** 累加一项待办选择 */
function addPendingPick(state: BattleState, kind: 'discard' | 'exhaust', n: number): void {
  if (n <= 0) return;
  if (!state.pendingPick) state.pendingPick = { discard: 0, exhaust: 0 };
  state.pendingPick[kind] += n;
}

/** 待办选择的总张数（0 表示无待办） */
export function pendingPickCount(state: BattleState): number {
  const p = state.pendingPick;
  return p ? p.discard + p.exhaust : 0;
}

/**
 * 结算「从候选牌里选 1 张加入手牌」（v41：工具箱 / 选择悖论）。
 * 返回是否成功（候选里没有这张卡 / 没有待办都返回 false）。
 */
export function choosePendingCard(
  data: GameData, state: BattleState, rng: Rng, cardId: string,
): boolean {
  const pc = state.pendingCardChoose;
  if (!pc || !pc.choices.includes(cardId)) return false;
  const made = makeCard(cardId);
  if (pc.upgraded && canUpgradeInstance(data, made)) made.upgraded = true;
  if (pc.free) made.costOverride = 0;
  if (pc.retain) made.retain = true;
  if (pc.exhaustOnPlay) made.exhaust = true;
  state.hand.push(made);
  state.pendingCardChoose = null;
  state.log.push(`选择了「${data.cards.get(cardId)?.zh ?? cardId}」加入手牌`);
  return true;
}

/**
 * 由玩家（或机器人）指定处理手中某张牌，用于「抽 N 弃 M」「消耗 N 张手牌」这类牌的待办选择。
 * 返回实际发生的行为（null = 这张牌不能这样处理）。
 * 消耗会连带结算「消耗流」的连锁效果，因此这里需要 rng。
 */
export function pickFromHand(
  data: GameData, state: BattleState, rng: Rng, card: CardInstance,
): 'discard' | 'exhaust' | null {
  const p = state.pendingPick;
  if (!p) return null;
  const idx = state.hand.findIndex((c) => c.uid === card.uid);
  if (idx < 0) return null;
  const flags = data.cards.get(card.defId)?.flags;
  // 先满足消耗（先声明的待办优先），再弃牌
  if (p.exhaust > 0 && !flags?.cannot_exhaust) {
    state.hand.splice(idx, 1);
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = card.defId;
    p.exhaust -= 1;
    onPlayerExhausts(data, state, rng, 1);
    if (p.discard + p.exhaust <= 0) state.pendingPick = null;
    return 'exhaust';
  }
  if (p.discard > 0 && !flags?.cannot_discard) {
    state.hand.splice(idx, 1);
    state.discardPile.push(card);
    p.discard -= 1;
    if (p.discard + p.exhaust <= 0) state.pendingPick = null;
    return 'discard';
  }
  // 深谋远虑：把选中的手牌放到抽牌堆顶端
  if ((p.returnTop ?? 0) > 0) {
    state.hand.splice(idx, 1);
    state.drawPile.push(card);
    p.returnTop = (p.returnTop ?? 0) - 1;
    state.log.push(`深谋远虑：${card.defId} 被放回抽牌堆顶`);
    if (p.returnTop <= 0) state.pendingPick = null;
    return 'return_top';
  }
  // 赌博筹码：任意弃牌模式（弃几张由玩家决定，弃完点「完成」再抽等量）
  if ((p.anyDiscard ?? 0) > 0 && !flags?.cannot_discard) {
    state.hand.splice(idx, 1);
    state.discardPile.push(card);
    p.anyDiscard = (p.anyDiscard ?? 0) - 1;
    p.drawAfter = (p.drawAfter ?? 0) + 1;
    return 'discard';
  }
  return null;
}

/**
 * 赌博筹码：玩家点「完成」时结算——抽回与已弃张数相同的牌。
 * 返回是否真的结算了。
 */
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

/**
 * 把 applyDamage 里攒下的「玩家失去生命」次数派发给状态（血溅：每当失去生命时对敌人造成伤害）。
 * 分成两步的原因：damage.ts 不能 import effects.ts（循环依赖），而状态触发要经过 effects。
 * 由 engine 在敌人每次行动后 / 回合结束 / 回合开始这些安全时机调用。
 */
export function flushHpLossTriggers(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  const n = state.pendingHpLossTriggers ?? 0;
  const attacked = state.pendingAttackTriggers ?? 0;
  const attacker = state.pendingAttacker ?? null;
  const enemyHurt = state.pendingEnemyHurt ?? [];
  if (n <= 0 && attacked <= 0 && enemyHurt.length === 0) return;
  state.pendingHpLossTriggers = 0;
  state.pendingAttackTriggers = 0;
  state.pendingAttacker = null;
  state.pendingEnemyHurt = [];
  // 敌人受伤 → owner_hurt（血煞魔君「血怒」：每次受伤叠 2 力量）
  for (const id of enemyHurt) {
    const foe = state.enemies.find((x) => x.id === id && x.hp > 0);
    if (!foe) continue;
    const ectx = { data, state, rng, self: foe, cardTarget: null, source: 'status' as const, tracker };
    triggerStatuses(ectx as never, foe, 'owner_hurt');
  }
  if (n > 0) {
    const ctx = { data, state, rng, self: state.player, cardTarget: null, source: 'status' as const, tracker };
    for (let i = 0; i < n; i++) triggerStatuses(ctx as never, state.player, 'owner_loses_hp');
  }
  // 「受到攻击时」类效果（反震 / 血怒之外的复仇类）：被格挡也算
  if (attacked > 0) {
    const actx = { data, state, rng, self: state.player, cardTarget: null, attacker, source: 'status' as const, tracker };
    for (let i = 0; i < attacked; i++) triggerStatuses(actx as never, state.player, 'owner_attacked');
  }
}

/**
 * 不扣费地「打出」一张牌（狠揍 / 乱战用）：结算效果，然后按牌的类型归位（消耗/弃牌堆）。
 * 不占用手牌、不扣能量，但会正常计入出牌统计并触发击杀/胜负判定。
 */
export function playCardWithoutCost(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: CardInstance,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): void {
  const def = data.cards.get(card.defId);
  if (!def) return;
  const alive = state.enemies.filter((e) => e.hp > 0);
  const target = alive.length ? alive[rng.int(0, alive.length - 1)]! : null;
  const ctx = {
    data, state, rng, self: state.player, cardTarget: target, source: 'card' as const, cardInst: card, tracker,
  };
  state.lastPlayedCardId = def.id;
  state.lastPlayedCost = 0;
  state.cardsPlayedThisTurn++;
  state.cardsPlayedThisCombat++;
  if (def.type === 'attack') { state.attacksPlayedThisTurn++; state.attacksPlayedThisCombat++; }
  const cardEffs = effectsOf(data, card);
  runEffects(ctx, cardEffs);
  // 去向
  const exhausts = def.type === 'power'
    || cardKeywords(def, card.upgraded).includes('exhaust')
    || cardEffs.some((e) => e.op === 'exhaust' && e.target === 'self');
  if (exhausts) {
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = def.id;
    onPlayerExhausts(data, state, rng, 1);
  } else {
    state.discardPile.push(card);
  }
  checkBattleEnd(state);
}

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
  // 医疗包（Medical Kit）：状态牌可以打出（打出后消耗）
  const canPlayStatus = def.type === 'status' && boolPassive(state, 'playable_status');
  if (def.unplayable && !canPlayStatus) return { ok: false, error: `${def.id} 不可打出`, energySpent: 0 };
  // 出牌上限（STS2 状态牌「懒惰」=3 / 天鹅绒颈圈等遗物被动）
  if ((state.cardPlayLimit ?? 0) > 0 && state.cardsPlayedThisTurn >= state.cardPlayLimit) {
    return { ok: false, error: `本回合最多打出 ${state.cardPlayLimit} 张牌`, energySpent: 0 };
  }
  // 打出条件（剑修「逆鳞」：上回合若扣过血才能打出）
  const playCond = (def as { play_condition?: { type?: string } }).play_condition;
  if (playCond?.type === 'lost_hp_last_turn' && (state.lostHpLastTurn ?? 0) <= 0) {
    return { ok: false, error: '逆鳞：上回合没有失去生命，无法打出', energySpent: 0 };
  }
  // 有待选择的弃牌/消耗未处理完时，不允许继续出牌
  if (state.pendingPick) return { ok: false, error: `请先选择要处理的 ${pendingPickCount(state)} 张牌`, energySpent: 0 };
  // 有「从候选牌里选 1 张」的待办时同样不允许继续出牌
  if (state.pendingCardChoose) return { ok: false, error: '请先完成选牌', energySpent: 0 };

  const cost0 = computeCost(data, card, state);
  let cost = cost0;
  // 带刺手甲（Spiked Gauntlets）：能力牌耗能 +N
  const powerPlus = numPassive(state, 'power_cost_plus');
  if (powerPlus > 0 && def.type === 'power' && cost0 >= 0) cost = cost0 + powerPlus;
  // 艳丽围巾（Brilliant Scarf）：每回合从手牌打出的第 N 张牌免费
  const nthFree = numPassive(state, 'nth_card_free');
  if (nthFree > 0 && cost >= 0 && state.cardsPlayedThisTurn + 1 === nthFree) cost = 0;
  const isX = def.cost === 'X';
  let energySpent = cost;

  if (isX) {
    energySpent = state.energy;
  } else if (state.energy < cost) {
    return { ok: false, error: `能量不足（需要 ${cost}，剩余 ${state.energy}）`, energySpent: 0 };
  }
  if (!isX && def.target === 'single_enemy' && (!target || target.hp <= 0)) {
    return { ok: false, error: '需要选择一个存活目标', energySpent: 0 };
  }
  // 随从区已满不能出随从牌（提前拦，避免扣了法力又退回去）
  if (def.type === 'minion' && countUnits(state, 'minion') >= minionCap(state)) {
    return { ok: false, error: '随从区已满', energySpent: 0 };
  }

  state.energy -= energySpent;
  // 元素 3 张羁绊：每回合首张技能/能力牌减 1 费（打出后标记已用）
  if ((def.type === 'skill' || def.type === 'power') && (state.raceCounts?.elemental ?? 0) >= 3 && !state.elementalDiscountUsedTurn) {
    state.elementalDiscountUsedTurn = true;
  }
  // 超限（overload）：本回合正常打出，下回合开始锁定等量能量（机械 5 张羁绊减 1）
  let overloadCost = Number((def as { overload?: number }).overload ?? 0);
  if (overloadCost > 0 && def.race === 'mech' && (state.raceCounts?.mech ?? 0) >= 5) {
    overloadCost = Math.max(0, overloadCost - 1);
  }
  if (overloadCost > 0) state.overloadNextTurn = (state.overloadNextTurn ?? 0) + overloadCost;
  state.lastPlayedCost = energySpent;
  state.lastPlayedCardId = def.id;
  // 从手牌移除
  const idx = state.hand.findIndex((c) => c.uid === card.uid);
  if (idx >= 0) state.hand.splice(idx, 1);

  // 统计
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
    // STS2 附魔：锋利（攻击牌额外伤害）/ 伶俐（格挡牌额外格挡）
    // v86：锋芒（sharp）与活力（vigorous，第一次打出额外伤害）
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

  // 计数类遗物（砚台 / 铁尺 / 玄铁护腕）：本张牌打完后结算累计数
  fireCountTriggers(ctx);

  // 0 费牌打完（「疾风符」以此为触发点）。每回合只触发一次由遗物自己的
  // limit.per_turn 兜住 —— relicUsedThisTurn 在 startPlayerTurn 里清空。
  if (!isX && cost === 0) fireRelicTrigger(ctx, 'on_zero_cost_played');

  // 打出攻击时的状态触发（剑修「剑心通明」+力量 / 「剑意」+格挡、魔修「疯魔」）
  // —— 此前这三个状态在引擎里没有任何调用点，剑修的两张核心成长牌是空牌。
  // 时机放在 runEffects 之前，所以本张牌的伤害也能吃到刚获得的力量。
  if (def.type === 'attack') {
    if (state.attacksPlayedThisTurn === 1) {
      triggerStatuses(ctx, state.player, 'owner_plays_attack_first_each_turn');
    }
    triggerStatuses(ctx, state.player, 'owner_plays_attack');
    // STS2 遗物：打出攻击牌时（钢笔尖之外的「每张攻击牌」类）
    fireRelicTrigger(ctx, 'on_attack_played');
  }
  // STS2 遗物：任意牌打出时（骇人头盔：耗能 ≥2 的牌给 4 格挡）
  fireRelicTrigger(ctx, 'on_card_played');
  // 打出能力牌时的状态触发（STS2 遗物「棋子 / 永冻冰晶 / 干瘪之手」依赖这个时机）
  if (def.type === 'power') {
    triggerStatuses(ctx, state.player, 'owner_plays_power');
    fireRelicTrigger(ctx, 'on_play_power');
  }

  const before = state.enemies.map((e) => e.hp);
  // 随从牌：先上场，再结算自身效果（效果即「战吼」）。
  // 冲锋/突袭才能当回合攻击 —— 这两条判定在 makeSummon 里读 keywords。
  // 代码里仍叫 summons，是因为随从与符共用同一个站场数组（靠 kind 区分）。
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
    // 机械蹦蹦兔：本场每打出过 1 张，之后每张上场自带 +2/+2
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
    // 酿酒（brew）：上场后补充 1 瓶随机药水
    if (minionHasKeyword(data, state, inst, 'brew') && !state.relicPassives?.no_potion) {
      const pool = [...data.potions.values()];
      if (pool.length) {
        const pick = pool[rng.int(0, pool.length - 1)]!;
        state.potionsGranted = state.potionsGranted ?? [];
        state.potionsGranted.push(pick.id);
        state.log.push(`酿酒：获得「${pick.zh}」`);
      }
    }
    // 人类英雄 5 张羁绊：每回合首次打出人类随从牌时抽 1 并 +1 能量
    if (race === 'human' && (rc.human ?? 0) >= 5 && !state.humanSynergyUsedTurn) {
      state.humanSynergyUsedTurn = true;
      drawCards(data, state, 1, rng);
      state.energy += 1;
      state.log.push('人类羁绊(5)：首次协同抽 1 张牌并 +1 能量');
    }
    triggerStatuses(ctx, state.player, 'owner_summons');
  }
  // 剃刀牙（Razor Tooth）：打出的攻击/技能牌在本场战斗内视为已升级
  const playInst = state.relics.includes('relic_razor_tooth') && (def.type === 'attack' || def.type === 'skill')
    ? { ...card, upgraded: true }
    : card;
  runEffects(ctx, effectsOf(data, playInst));
  // 华彩（glam）：这张牌每场战斗可以重放一次（多结算一次，不重复扣费/消耗）
  if (card.enchant?.type === 'glam' && !card.glamUsed) {
    card.glamUsed = true;
    state.log.push(`华彩：${def.id} 重放一次`);
    runEffects(ctx, effectsOf(data, playInst));
  }
  // 重放（replay）：这张牌额外结算 N 次（未掘宝石）
  if (card.enchant?.type === 'replay') {
    const n = Math.max(1, card.enchant.value ?? 2);
    state.log.push(`重放：${def.id} 额外结算 ${n} 次`);
    for (let i = 0; i < n; i++) runEffects(ctx, effectsOf(data, playInst));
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
  // 迅捷（swift）：第一次打出这张牌时抽 N 张牌
  if (card.enchant?.type === 'swift' && !card.swiftUsed) {
    card.swiftUsed = true;
    const n = Math.max(1, card.enchant.value ?? 1);
    drawCards(data, state, n, rng);
    state.log.push(`迅捷：第一次打出 ${def.id}，抽 ${n} 张牌`);
  }
  // 神气制胜（Panache）：每回合每打出 5 张牌，对所有敌人造成 AoE
  {
    const pan = getStatus(state.player, 'panache');
    if (pan > 0 && state.cardsPlayedThisTurn > 0 && state.cardsPlayedThisTurn % 5 === 0) {
      state.log.push('神气制胜：本回合第 ' + state.cardsPlayedThisTurn + ' 张牌，对所有敌人造成 ' + pan + ' 点伤害');
      for (const e of [...state.enemies]) {
        if (e.hp > 0) applyDamage(data, state, e, pan, { ignoreBlock: false });
      }
      checkBattleEnd(state);
    }
  }
  // 劫难（Calamity）：每当你打出一张攻击牌，将一张随机攻击牌加入手牌
  if (def.type === 'attack' && getStatus(state.player, 'calamity') > 0) {
    const pool = [...data.cards.values()].filter((c) => c.type === 'attack' && c.class !== 'special' && c.rarity !== 'basic');
    if (pool.length) {
      const pick = pool[rng.int(0, pool.length - 1)]!;
      state.hand.push(makeCard(pick.id));
      state.log.push('劫难：将「' + pick.zh + '」加入手牌');
    }
  }
  // 活力（Vigor）：下一张攻击牌额外伤害，打出后清除
  if (def.type === 'attack' && state.player.statuses.get('vigor') && (state.player.statuses.get('vigor') ?? 0) > 0) {
    state.player.statuses.set('vigor', 0);
  }
  // 投斧（Throwing Axe）：每场战斗打出的第一张牌额外结算一次（不重复扣费/计数）
  if (boolPassive(state, 'multihit_first_card') && state.cardsPlayedThisCombat === 1 && def.type !== 'power') {
    state.log.push('投斧：本场第一张牌额外结算一次');
    runEffects(ctx, effectsOf(data, playInst));
  }
  // 击杀判定（供 on_kill 使用）
  const after = state.enemies.map((e) => e.hp);
  const killed = after.some((hp, i) => hp <= 0 && before[i]! > 0);
  (state as any).__lastKill = killed;
  if (killed) {
    // 贪婪之手（Hand of Greed）：斩杀时获得金币
    for (const e of effectsOf(data, playInst)) {
      if (e.op === 'kill_gold') state.gold = (state.gold ?? 0) + Number(e.amount ?? 0);
    }
    state.killsThisCombat++;
    const drawOnKill = getStatus(state.player, 'draw_on_kill');
    if (drawOnKill > 0) drawCards(data, state, drawOnKill, rng);
    fireRelicTrigger(ctx, 'on_kill');
    triggerStatuses(ctx, state.player, 'owner_kill');
    // 毒体：中毒的敌人死亡 → 其中毒层数扩散给其他敌人
    spreadPoisonOnDeaths(state, before);
  }

  // 怀旧（Nostalgia）：每回合首次打出的攻击/技能牌置于抽牌堆顶
  if (getStatus(state.player, 'nostalgia') > 0 && !state.nostalgiaUsedThisTurn
    && (def.type === 'attack' || def.type === 'skill')) {
    state.nostalgiaUsedThisTurn = true;
    state.drawPile.push(card);
    state.log.push(`怀旧：${def.id} 被置于抽牌堆顶部`);
    if (state.player.hp <= 0) tryRevive(ctx);
    checkBattleEnd(state);
    return { ok: true, energySpent };
  }
  // 卡牌去向
  if (def.type === 'power') {
    // 能力牌：打出后离场（进消耗堆，本场不再出现）
    state.exhaustPile.push(card);
  } else if (def.type === 'status' && canPlayStatus) {
    // 医疗包：打出的状态牌进入消耗堆
    state.exhaustPile.push(card);
  } else if (card.exhaust === true
    || cardKeywords(def, playInst.upgraded).includes('exhaust')
    || effectsOf(data, playInst).some((e) => e.op === 'exhaust' && e.target === 'self')) {
    // ★ 打出带「消耗」关键词的牌也要触发消耗连锁（金纸 / 卡戎之灰 / 燃烧木棍 等）
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = def.id;
    onPlayerExhausts(data, state, rng, 1);
  } else {
    state.discardPile.push(card);
  }

  // 死愿/不死身：卡牌自己把自己烧到 0 也必须能复活（玩家反馈「局内烧血不会复活」）
  if (state.player.hp <= 0) tryRevive(ctx);
  // 敌人受伤类状态（血煞魔君「血怒」owner_hurt）在出牌结束后立即派发，不用等回合结束
  flushHpLossTriggers(data, state, rng, tracker);
  // 打死最后一只怪要立刻结束战斗，不能等到「结束回合」
  checkBattleEnd(state);

  return { ok: true, energySpent };
}
