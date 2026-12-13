// 自动对局机器人：用于批量模拟与平衡验证
//
// 设计要点（这是让平衡数据可信的前提）：
//   1) 机器人必须"像个中等水平玩家"，否则测出来的职业强度差会被机器人偏差污染
//      —— 例如魔修靠"卖血换爆发"，若机器人无脑怕自伤，就会把魔修测成最弱职业
//   2) 但也不需要"打得好"：能稳定把一局打完、给出可靠的相对排序就够了
//
// 策略（启发式）：
//   - 读敌人意图估算下回合来伤，决定这一手该防守还是该输出
//   - 血量健康时敢于承受自伤代价；濒死时把自伤卡视为禁手
//   - 优先"能一击必杀"的攻击；DoT 先铺后引爆；召唤流先铺场

import type { GameData, BattleState, CardInstance, Combatant, EnemyInstance, AscMods } from '../core/types.ts';
import type { Rng } from '../core/rng.ts';
import { computeCost, effectsOf, getStatus, makeCard } from '../core/state.ts';
import { playCard, pickFromHand, pendingPickCount, choosePendingCard, finishAnyDiscard, countUnits, usePotionInBattle } from '../core/effects.ts';
import {
  startBattle, endPlayerTurn, enemyTurn, endOfRound, isOver, newTracker, minionAttack, type Tracker,
} from '../core/engine.ts';
import { createBattle } from '../core/state.ts';

export interface BattleOptions {
  classId: string;
  enemyIds: string[];
  seed: number;
  rng: Rng;
  /** 出牌策略，默认贪心 */
  strategy?: 'greedy' | 'random' | 'defensive';
  /** 额外加入的卡牌数（模拟"打到该节点时已成长的卡组"） */
  extraCards?: number;
  /** 指定额外加入的卡牌 id（用于单卡贡献统计） */
  extraCardIds?: string[];
  /** 指定完整卡组（覆盖"起始卡组 + 成长卡"），用于跨层爬塔模拟 */
  deckCardIds?: string[];
  /** 已升级的卡牌 id（同一 id 的所有副本一并升级） */
  upgradedIds?: string[];
  /** 起始生命（覆盖职业默认值），用于跨层爬塔模拟 */
  startHp?: number;
  /** 起始遗物（覆盖默认起始遗物） */
  relicIds?: string[];
  /** 难度阶梯修正（敌人生命/伤害缩放；缺省 = 无修正） */
  ascension?: AscMods;
  /** 本场是否允许复活遗物发动（run 层按「每局 1 次」传 false） */
  reviveAllowed?: boolean;
  /** 本场随身携带的药水（机器人会在危险时喝掉）。 */
  potionIds?: string[];
  /** 战斗内可用金币（黄金印：回合开始花 5 金换 1 能量；战斗结束回写 run） */
  startGold?: number;
  /** 战斗构建时持有的药水数量（腰带扣：没有药水时 +2 敏捷） */
  potionCount?: number;
  /** 南瓜蜡烛：本场是否已熄灭（熄灭后不供能，休息处添火可重燃） */
  pumpkinExpired?: boolean;
  /** 持久附魔（羽翼护符/亮片/华美发束）：按卡牌 id 挂到战斗实例上 */
  enchants?: { id: string; type: 'sharp' | 'nimble'; value: number }[];
  /** 上一节点是休息点（古茶具套装：休息后下一场战斗额外能量） */
  afterRest?: boolean;
  /** 无礼之茶：本场战斗开始时洗入 2 张晕眩（一次性） */
  teaDiscourtesy?: boolean;
  /** 骨茶：本场战斗开始时升级初始手牌（一次性） */
  boneTea?: boolean;
  /** 壶铃：休息累计的力量，战斗开始注入 */
  giryaStrength?: number;
  /** 诅咒水壶：本幕精英战斗开始时获得的力量 */
  eliteBuffStrength?: number;
}

export interface BattleResult {
  victory: boolean;
  turns: number;
  hpLeft: number;
  maxHp: number;
  cardsPlayed: number;
  /** 本场结束后是否已用掉复活（写回 RunState.reviveUsed） */
  reviveUsed: boolean;
  /** 本场喝掉的药水（run 层据此从背包移除） */
  potionsUsed: string[];
  /** 战斗结束时剩余金币（黄金印：花掉的金币要回写 run） */
  goldLeft?: number;
  /** 战斗内获得的药水（炼制药水），由 run 层在战后加入背包 */
  potionsGranted?: string[];
  tracker: Tracker;
}

/** 可打出的卡（按当前能量与目标可用性过滤） */
export function playableCards(data: GameData, state: BattleState): CardInstance[] {
  return state.hand.filter((c) => {
    const def = data.cards.get(c.defId);
    if (!def || def.unplayable) return false;
    if (getStatus(state.player, 'entangle') > 0 && def.type === 'attack') return false;
    const cost = computeCost(data, c);
    if (cost === -1) return true; // X 费
    return state.energy >= cost;
  });
}

/** 从敌人当前意图估算下回合将要承受的伤害总量（含虚弱/易伤与嘲讽随从分摊） */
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

/** 计算单个敌人在下回合的威胁伤害 */
function botEnemyThreat(e: EnemyInstance, data?: GameData): number {
  if (!data) return 0;
  const def = data.enemies.get(e.defId);
  const move = def?.moves.find((m) => m.id === e.nextMoveId);
  if (!move || !move.damage) return 0;
  const str = getStatus(e, 'strength');
  const weak = getStatus(e, 'weak') > 0 ? 0.75 : 1;
  return Math.max(0, Math.floor((move.damage + str) * weak)) * (move.times ?? 1);
}

/** 选择目标：优先能一击必杀且威胁最高的敌人，否则集火高威胁/低血残敌 */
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

/**
 * 智能喝药：
 *   - 精英 / Boss 战：前 4 回合只要敌人血厚，主动喝加力量/敏捷/能量/抽牌/易伤/毒/伤害/召唤/升级类强力药水抢节奏；
 *   - 危急时喝治疗 / 格挡 / 上限 / 净化 / 斩杀救命药水（可连续喝最多 2 瓶）。
 */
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

/** 用效果估算这张卡能造成的直接伤害（按当前状态与条件分支评估） */
function botEvalCond(state: BattleState, cond: any, target: EnemyInstance | null): boolean {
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

function estimateDamage(data: GameData, state: BattleState, card: CardInstance, tgt: EnemyInstance | null = null): number {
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

// ─────────────── 效果估值（未覆盖原语的兜底 + 子效果递归） ───────────────
//
// ★ 历史教训（这是让平衡数据可信的关键）：
//   早期版本 `switch (e.op)` 只覆盖了 damage/block/apply_status 等十几项，其余一律
//   `default: score += 1`。后果是「核心机制恰好被覆盖」的职业被高估 —— 体修靠
//   damage_from_block(+double_block) 拿到二层 44.1%，而剑修的核心 repeat/on_kill、
//   符修的 sacrifice_summon、丹修的 double_status/reclaim 全被判为 1 分 → 2.7%/1.8%/1.5%。
//   16 倍的职业差距主要是**测量偏差**，不是游戏平衡问题。
//   因此规则是：引擎支持的每个 op 都必须有明确估值，不再依赖 default 兜底。

interface ScoreCtx {
  hp: number;
  hpPct: number;
  /** 本回合来伤会把玩家打残（此时防守优先） */
  lethalThreat: boolean;
  /** 本回合的格挡不够吃掉全部来伤（此时每一张防御牌都值钱） */
  needBlock: boolean;
  strategy: string;
  /** 当前目标（chooseTarget 的结果） */
  target: EnemyInstance | null;
  /** 卡牌类型：power 的长期收益更高 */
  cardType: string;
  /** 递归深度保护（conditional/repeat/on_kill 会展开子效果） */
  depth: number;
}

function botCurseCount(data: GameData, state: BattleState): number {
  const all = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile];
  return all.filter((ci) => data.cards.get(ci.defId)?.type === 'curse').length;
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
    // ── 与主评分表重叠的基础项（供 repeat/on_kill/conditional 的子效果递归使用）──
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

    // ── 符修专属符箓原语（覆盖原先掉入 default=1 的死区）──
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

    // ── 此前未覆盖、导致职业被误判的原语 ──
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
    // 状态牌 / 费用修正：打出本身无收益（费用修正已由 computeCost 处理）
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

/** 轻量手牌上下文（用于同回合连招顺序判断：先易伤/加攻后打、先叠甲后盾击、先叠毒后翻倍） */
interface HandCtx {
  lethalThisTurn: boolean;
  hasOtherAttack: boolean;
  hasOtherBlock: boolean;
  hasOtherDot: boolean;
  hasOtherSummon: boolean;
  hasBlockPayoff: boolean;
  hasDotPayoff: boolean;
  hasRunePayoff: boolean;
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

  // 低血量增益类能力：血量低时更值钱
  const lowHpPowers = ['damage_amp_low_hp', 'revive_once', 'revive_with_strength', 'half_damage_low_hp'];
  if (fx.some((e) => e.op === 'apply_status' && lowHpPowers.includes(String(e.status)))) {
    score += hpPct < 0.5 ? 20 : 6;
  }
  if (fx.some((e) => e.op === 'damage_from_block') && state.player.block >= 8) score *= 1.2;

  // 连招顺序 & 局势意识（仅对当前手牌可用的牌生效，零额外搜索开销）
  const cost = computeCost(data, card);
  const hctx = buildHandCtx(data, state, card, target);
  const hasRetainBlk = getStatus(state.player, 'block_retain') > 0 || hctx.hasBlockPayoff;

  if (hctx.lethalThisTurn && estDmg > 0) {
    score += 32;
  } else if (hctx.lethalThisTurn && hasPureBlock && !hasDmg) {
    score *= 0.1;
  } else if (hasPureBlock && !hasDmg && !ec.needBlock && !hasRetainBlk) {
    // 来伤已完全盖住时不要继续溢出会清空的格挡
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

/** 打完一个玩家回合 */
export function playBotTurn(
  data: GameData, state: BattleState, rng: Rng, opts: BattleOptions, tracker: Tracker,
): number {
  const strategy = opts.strategy ?? 'greedy';
  let played = 0;
  let guard = 0;

  // 工具箱 / 选择悖论：从候选牌里选估值最高的一张加入手牌（人类玩家在战斗面板里自选）
  let cguard = 0;
  while (state.pendingCardChoose && cguard++ < 6) {
    const choices = state.pendingCardChoose.choices;
    const rank = (id: string): number => {
      const d = data.cards.get(id);
      const r = d?.rarity === 'rare' ? 3 : d?.rarity === 'uncommon' ? 2 : 1;
      const cost = d?.cost === 'X' ? 0 : (d?.cost ?? 0);
      return r * 10 - cost;
    };
    const best = [...choices].sort((a, b) => rank(b) - rank(a))[0];
    if (!best || !choosePendingCard(data, state, rng, best)) { state.pendingCardChoose = null; break; }
  }

  // 赌博筹码：弃任意张的待办 —— 机器人保守起见弃 0 张直接完成（不亏牌）
  if (state.pendingPick && state.pendingPick.anyDiscard !== undefined) {
    finishAnyDiscard(data, state, rng);
  }

  // 先让站场上已有的随从出手（这时敌人的血量还没被本回合的牌削过，但能换来减员）
  if (!isOver(state)) botMinionAttacks(data, state, rng, tracker);

  while (!isOver(state) && guard++ < 60) {
    const playable = playableCards(data, state);
    if (!playable.length) break;

    const incoming = incomingDamage(data, state);
    let card: CardInstance;
    if (strategy === 'random') {
      card = rng.pick(playable);
    } else {
      const scored = playable.map((c) => ({ c, s: scoreCard(data, state, c, strategy, incoming) }));
      scored.sort((a, b) => b.s - a.s);
      if (scored[0]!.s <= 0) break; // 最优解都是负收益，就结束回合
      card = scored[0]!.c;
    }

    const def = data.cards.get(card.defId)!;
    const est = estimateDamage(data, state, card);
    const target = def.target === 'single_enemy' ? chooseTarget(state, est, data) : null;
    if (def.target === 'single_enemy' && !target) break;

    const r = playCard(data, state, rng, card, target as Combatant | null, tracker);
    if (!r.ok) break;
    played++;

    // 「抽 N 弃 M」「消耗 N 张手牌」需要选牌：机器人处理掉估值最低的那张（直到待办清零）
    let dguard = 0;
    while (pendingPickCount(state) > 0 && dguard++ < 12) {
      const inc = incomingDamage(data, state);
      const ranked = state.hand
        .map((c) => ({ c, s: scoreCard(data, state, c, strategy, inc) }))
        .sort((a, b) => a.s - b.s);
      let done = false;
      for (const { c } of ranked) {
        if (pickFromHand(data, state, rng, c)) { done = true; break; }
      }
      if (!done) break;
    }
  }

  // 本回合新上场的突袭/冲锋随从再打一轮（已经打过的因为 hasAttacked 会被跳过）
  if (!isOver(state)) botMinionAttacks(data, state, rng, tracker);

  if (!isOver(state)) endPlayerTurn(data, state, rng, tracker);
  return played;
}

/**
 * 机器人指挥随从攻击（2026-12 炉石式随从机制）。
 * 决策口径（足够好即可，不必最优）：
 *   1. 能一击必杀的敌人优先（抢节奏、少挨一下）
 *   2. 否则打**血量最低**的敌人，尽快减员
 *   3. 都打不动就随便挑一个活着的（总比不打强）
 * 返回实际攻击次数。
 */
function botMinionAttacks(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): number {
  let n = 0;
  let guard = 0;
  while (guard++ < 20) {
    const ready = state.summons.filter(
      (s) => s.hp > 0 && s.kind === 'minion' && s.canAttack && !s.hasAttacked,
    );
    if (!ready.length) break;
    const s = ready[0]!;
    const alive = state.enemies.filter((e) => e.hp > 0);
    if (!alive.length) break;
    const dmg = Math.max(1, (s.atk ?? 0) + getStatus(state.player, 'strength'));
    const lethal = alive.filter((e) => e.hp + e.block <= dmg);
    const pick = lethal.length
      ? lethal.reduce((a, b) => (b.hp < a.hp ? b : a))
      : alive.reduce((a, b) => (b.hp < a.hp ? b : a));
    if (!minionAttack(data, state, rng, tracker, s.uid, pick.id)) break;
    n++;
  }
  return n;
}

/**
 * 把「卡组（defId 列表）+ 升级多重集」展开成实际的卡实例。
 *
 * `upgradedIds` 是**多重集**：同名副本升了几张就有几个条目（见 `run.ts` 的 `upgraded` 注释）。
 * 这是「升级一张牌不再连坐同名副本」在模拟器一侧的唯一实现，战斗、探针都走它。
 * 与 `run.ts` 的 `deckEntries` 语义保持一致：同名牌里前 N 张算已升级。
 */
export function expandDeck(deckCardIds: string[], upgradedIds: string[] = []): CardInstance[] {
  const left = new Map<string, number>();
  for (const id of upgradedIds) left.set(id, (left.get(id) ?? 0) + 1);
  return deckCardIds.map((id) => {
    const n = left.get(id) ?? 0;
    if (n > 0) { left.set(id, n - 1); return makeCard(id, true); }
    return makeCard(id, false);
  });
}

/** 持久附魔：把 run 层记录的附魔挂到对应卡牌实例上（同名副本按顺序分配） */
export function applyRunEnchants(
  state: BattleState,
  enchants: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[] | undefined,
): void {
  if (!enchants?.length) return;
  const left = new Map<string, { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[]>();
  for (const e of enchants) {
    const arr = left.get(e.id) ?? [];
    arr.push({ type: e.type, value: e.value });
    left.set(e.id, arr);
  }
  for (const c of [...state.drawPile, ...state.hand, ...state.discardPile]) {
    const arr = left.get(c.defId);
    if (arr?.length) {
      c.enchant = arr.pop()!;
      // v86：附魔「稳定」——获得「保留」
      if (c.enchant.type === 'steady') c.retain = true;
    }
  }
}

/** 跑完一整场战斗 */
export function runBattle(data: GameData, opts: BattleOptions): BattleResult {
  const tracker = newTracker();
  const state = createBattle(data, {
    classId: opts.classId,
    enemyIds: opts.enemyIds,
    seed: opts.seed,
    rng: opts.rng,
    ascension: opts.ascension,
    reviveAllowed: opts.reviveAllowed,
  });
  // 古茶具套装：上一节点休息过 → 本场战斗开始额外能量（combat_start 条件读这个标记）
  if (opts.afterRest) (state as { __afterRest?: boolean }).__afterRest = true;
  // run 层一次性战斗效果（无礼之茶 / 骨茶 / 壶铃 / 诅咒水壶）
  (state as { __run?: Record<string, unknown> }).__run = {
    afterRest: opts.afterRest === true,
    teaDiscourtesy: opts.teaDiscourtesy === true,
    boneTea: opts.boneTea === true,
    giryaStrength: opts.giryaStrength ?? 0,
    eliteBuffStrength: opts.eliteBuffStrength ?? 0,
  };

  // 先覆盖起始条件与牌组，再开始战斗
  //   —— 生命/遗物必须在 combat_start 遗物触发前生效；
  //   —— 牌组必须在 startBattle 之前重建，因为 startBattle → startPlayerTurn 会**抽起手**。
  //      曾经的写法是先 startBattle 再替换 drawPile 并 `state.hand = []`，结果是
  //      **每场战斗第 1 回合手牌为空、机器人白送敌人一整个回合**（铁尸真人那场 T1 出牌 0 张）。
  //      这个 bug 不影響真实对局（界面走 engine 不走 runBattle），只污染全部平衡模拟数据 ——
  //      它让模拟里的玩家凭空少打一轮，是"机器人为什么老输"的头号原因。
  if (opts.startHp !== undefined) {
    state.player.hp = Math.min(opts.startHp, state.player.maxHp);
  }
  if (opts.relicIds) {
    state.relics = [...opts.relicIds];
  }

  // 指定完整卡组
  if (opts.deckCardIds) {
    state.drawPile = expandDeck(opts.deckCardIds, opts.upgradedIds ?? []);
    opts.rng.shuffle(state.drawPile);
  } else if (opts.extraCardIds && opts.extraCardIds.length) {
    for (const id of opts.extraCardIds) state.drawPile.push(makeCard(id));
    opts.rng.shuffle(state.drawPile);
  } else if (opts.extraCards && opts.extraCards > 0) {
    const pool = [...data.cards.values()].filter(
      (c) => c.class === opts.classId && c.rarity !== 'basic',
    );
    for (let i = 0; i < opts.extraCards && pool.length; i++) {
      state.drawPile.push(makeCard(opts.rng.pick(pool).id));
    }
    opts.rng.shuffle(state.drawPile);
  }

  // 黄金印：战斗内可用金币
  if (typeof opts.startGold === 'number') state.gold = opts.startGold;
  // 腰带扣：战斗内读「当前是否没有药水」
  if (typeof opts.potionCount === 'number') state.potionCount = opts.potionCount;
  if (opts.pumpkinExpired) {
    state.__run = { ...(state.__run ?? {}), pumpkinExpired: true };
  }
  // 持久附魔：把 run 层记录的附魔挂到对应卡牌实例上（同名副本按顺序分配）
  applyRunEnchants(state, opts.enchants);

  startBattle(data, state, opts.rng, tracker);

  // 本场随身药水：危险时喝（见 maybeDrinkPotion）
  const potions = [...(opts.potionIds ?? [])];
  const potionsUsed: string[] = [];
  let cardsPlayed = 0;
  let guard = 0;
  while (!isOver(state) && guard++ < 300) {
    maybeDrinkPotion(data, state, opts.rng, potions, potionsUsed, tracker);
    cardsPlayed += playBotTurn(data, state, opts.rng, opts, tracker);
    if (!isOver(state)) enemyTurn(data, state, opts.rng, tracker);
    if (!isOver(state)) endOfRound(data, state, opts.rng, tracker);
  }

  return {
    victory: state.phase === 'victory',
    turns: state.turn,
    hpLeft: Math.max(0, state.player.hp),
    maxHp: state.player.maxHp,
    cardsPlayed,
    reviveUsed: state.reviveUsed,
    potionsUsed,
    goldLeft: state.gold,
    potionsGranted: state.potionsGranted ?? [],
    tracker,
  };
}
