// 伤害与格挡的唯一计算入口
// 顺序固定（见主大纲 §3.7 与数据规范 §4）：
//   BASE_OVERRIDE → FLAT_ADD（力量） → MULTIPLY（虚弱/易伤） → POST_FLAT（减伤） → CLAMP
// 禁止在其它文件里散落伤害计算。

import type { GameData, Combatant, BattleState, SummonInstance } from './types.ts';
import { getStatus, addStatus, setStatus } from './state.ts';
import { minionHasKeyword, sumBoardPassive } from './races.ts';

/** rules.mjs 里状态定义上的 modifier 块（「魔化」「不败」这类常驻乘区） */
interface ModifierDef {
  stage?: string;
  applies_to?: string;
  value?: number;
  value_per_stack_pct?: number;
  condition?: { type?: string; value?: number };
}

/**
 * modifier 的条件是否成立。一律对**状态持有者**判定 —— 与 effects.ts 的 evalCondition 不同，
 * 那里的 self_hp_below_pct 固定看玩家，而魔化/不败可能挂在敌人或召唤物身上。
 */
function modifierActive(m: ModifierDef, holder: Combatant): boolean {
  const cond = m.condition;
  if (!cond) return true;
  if (cond.type === 'self_hp_below_pct') {
    return holder.hp * 100 <= holder.maxHp * (cond.value ?? 50);
  }
  return false;
}

/** 遍历持有者身上所有 modifier，按 applies_to 过滤 */
function* modifiersOf(data: GameData, holder: Combatant, appliesTo: string): Generator<[ModifierDef, number]> {
  const statuses = (holder as { statuses?: Map<string, number> }).statuses;
  if (!statuses) return;
  for (const [id, stacks] of statuses) {
    if (stacks <= 0) continue;
    const m = data.statuses.get(id)?.modifier as ModifierDef | undefined;
    if (!m || m.applies_to !== appliesTo) continue;
    if (!modifierActive(m, holder)) continue;
    yield [m, stacks];
  }
}

/** 进攻方增伤百分比合计（applies_to='outgoing_attack_damage'，按层数线性叠加） */
export function outgoingAmpPct(data: GameData, attacker: Combatant): number {
  let pct = 0;
  for (const [m, stacks] of modifiersOf(data, attacker, 'outgoing_attack_damage')) {
    pct += (m.value_per_stack_pct ?? 0) * stacks;
  }
  return pct;
}

/** 受击方伤害倍率（applies_to='incoming_all_damage'，取最强的一档，不叠乘） */
export function incomingDamageMul(data: GameData, defender: Combatant): number {
  let mul = 1;
  for (const [m] of modifiersOf(data, defender, 'incoming_all_damage')) {
    if (typeof m.value === 'number') mul = Math.min(mul, m.value);
  }
  return mul;
}

export interface AttackDamageInput {
  data: GameData;
  attacker: Combatant;
  defender: Combatant;
  base: number;
  /** 额外加算（如遗物、首次攻击加成），在力量之后、乘算之前加入 */
  flatBonus?: number;
  /** 额外百分比加成（如狂战之魂 50 表示 +50%） */
  pctBonus?: number;
  /** v82：内部难度缩放（先作用于基础伤害，力量按真值加减；显示与结算一致） */
  difficultyPct?: number;
  /** 战斗中的遗物列表（纸青蛙 / 纸鹤 等改易伤/虚弱倍率用） */
  relics?: string[];
  /** 是否无视格挡（用于 DoT 与特殊伤害） */
  ignoreBlock?: boolean;
  /** 可选战斗状态，用于屏蔽/魔神敌方减攻等在场光环 */
  state?: BattleState;
}

/** 计算一次（单段）攻击伤害，返回已取整的整数 */
export function computeAttackDamage(input: AttackDamageInput): number {
  const { attacker, defender } = input;
  let v = input.base;
  // skipStrength：X 费牌把力量折算进「段数」而不是每段（见 effects.ts damage / per_energy）
  const noStr = (input as { noStrength?: boolean }).noStrength === true;
  // v82：难度缩放先乘基础伤害（之后力量/虚弱/易伤按官方顺序结算，力量 -N 就是减 N）
  if (input.difficultyPct) v *= 1 + input.difficultyPct / 100;

  // FLAT_ADD：攻击方力量
  if (!noStr) {
    v += getStatus(attacker, 'strength');
  }
  // 魔神常驻光环：敌方全体攻击力下降
  if (input.state && attacker !== input.state.player) {
    const enemyAtkMinus = sumBoardPassive(input.data, input.state, 'enemy_atk_minus');
    if (enemyAtkMinus > 0) v -= enemyAtkMinus;
  }
  // 黑暗镣铐：本回合内攻击方力量降低（临时减益，回合结束清除）
  v -= getStatus(attacker, 'temp_strength_down');
  // 活力（Vigor）：下一张攻击牌额外伤害
  v += getStatus(attacker, 'vigor');
  // 额外加算（遗物 / 首次攻击等）
  v += input.flatBonus ?? 0;
  // 红头骨（Red Skull）：仅玩家生命 ≤50% 时玩家攻击牌常驻 +3 伤害
  const isPlayerAtk = input.state ? attacker === input.state.player : true;
  const isPlayerDef = input.state ? defender === input.state.player : false;
  if (isPlayerAtk && input.relics?.includes('relic_red_skull') && attacker.hp * 100 <= attacker.maxHp * 50) v += 3;

  // MULTIPLY：攻击方虚弱（纸鹤：敌方虚弱时 40% 而非 25% 减伤）
  if (getStatus(attacker, 'weak') > 0) {
    const weakMul = (!isPlayerAtk && input.relics?.includes('relic_paper_krane')) ? 0.6 : 0.75;
    v *= weakMul;
  }
  // MULTIPLY：防御方易伤（纸青蛙：敌方易伤时 75% 而非 50% 增伤）
  if (getStatus(defender, 'vulnerable') > 0) {
    const vulMul = (!isPlayerDef && input.relics?.includes('relic_paper_phrog')) ? 1.75 : 1.5;
    v *= vulMul;
  }
  // MULTIPLY：额外百分比（狂战之魂 / 魔化）
  if (input.pctBonus) v *= 1 + input.pctBonus / 100;
  // MULTIPLY：状态 modifier 提供的增伤（如魔修「魔化」：生命低于 50% 时提高 X%）
  const amp = outgoingAmpPct(input.data, attacker);
  if (amp) v *= 1 + amp / 100;

  // POST_FLAT：防御方减伤（体修「铁铸」）
  v -= getStatus(defender, 'damage_reduction');

  // CLAMP
  return Math.max(0, Math.floor(v));
}

/** 结算伤害：先扣格挡，再扣血。返回实际造成的生命损失。 */
export function applyDamage(
  data: GameData,
  state: BattleState,
  target: Combatant,
  amount: number,
  opts: { ignoreBlock?: boolean; isAttack?: boolean; attacker?: Combatant } = {},
): number {
  let remaining = amount;

  // 玩家被攻击：记录次数与攻击者（荆棘 / 反震「受到攻击时」用，与被格挡与否无关）
  if (opts.isAttack && target === state.player) {
    state.pendingAttackTriggers = (state.pendingAttackTriggers ?? 0) + 1;
    state.pendingAttacker = opts.attacker ?? state.enemies.find((e) => e.hp > 0) ?? null;
  }

  // 遁形（evade）：免疫前 2 次常规物理攻击（不包括无视格挡的伤害）
  if (remaining > 0 && opts.isAttack && !opts.ignoreBlock) {
    const inst = target as Partial<SummonInstance>;
    if (inst.defId && minionHasKeyword(data, state, inst as SummonInstance, 'evade')) {
      const left = inst.evadeCharges ?? 2;
      if (left > 0) {
        inst.evadeCharges = left - 1;
        state.log.push(`「${data.summons.get(inst.defId)?.zh ?? inst.defId}」遁形，免疫了 ${remaining} 点物理伤害（剩余 ${inst.evadeCharges} 次）`);
        remaining = 0;
      }
    }
  }

  // 迷失（confuse）：受到攻击后，使攻击者获得 1 层迷失（标记施加回合防止当回合末立即衰减归零）
  if (opts.isAttack && amount > 0 && opts.attacker) {
    const inst = target as Partial<SummonInstance>;
    if (inst.defId && minionHasKeyword(data, state, inst as SummonInstance, 'confuse')) {
      addStatus(opts.attacker, 'confused', 1);
      (opts.attacker as { __confusedAppliedTurn?: number }).__confusedAppliedTurn = state.turn;
      state.log.push(`「${data.summons.get(inst.defId)?.zh ?? inst.defId}」使攻击者陷入迷失（1 层）`);
    }
  }

  // 金身（divine_shield）：每场第一次受到的伤害完全抵消
  if (remaining > 0) {
    const inst = target as Partial<SummonInstance>;
    if (inst.defId && !inst.shieldUsed && minionHasKeyword(data, state, inst as SummonInstance, 'divine_shield')) {
      inst.shieldUsed = true;
      state.log.push(`「${data.summons.get(inst.defId)?.zh ?? inst.defId}」的金身抵消了 ${remaining} 点伤害`);
      remaining = 0;
    }
  }

  // 无相（Intangible）：本回合受到的所有伤害降为 1
  if (getStatus(target, 'intangible') > 0 && remaining > 1) remaining = 1;

  // 状态 modifier 提供的受击减伤（如剑修「不败」：生命低于 50% 时伤害减半）
  const mul = incomingDamageMul(data, target);
  if (mul !== 1) remaining = Math.floor(remaining * mul);

  const blockBefore = target.block;
  if (!opts.ignoreBlock && target.block > 0) {
    const absorbed = Math.min(target.block, remaining);
    target.block -= absorbed;
    remaining -= absorbed;
  }

  // 手钻（Hand Drill）：每次突破敌人格挡时给予 2 层易伤
  if (opts.isAttack && target !== state.player && blockBefore > 0 && target.block === 0 && remaining > 0
    && state.relics.includes('relic_hand_drill')) {
    target.statuses.set('vulnerable', (target.statuses.get('vulnerable') ?? 0) + 2);
    state.log.push('手钻：击破格挡，施加 2 层易伤');
  }

  // 遗物：钨棒（每次失去生命少 1 点）
  if (target === state.player && remaining > 0) {
    if (state.relics.includes('relic_tungsten_rod')) remaining = Math.max(0, remaining - 1);
    // 律动残余（Beating Remnant）：单回合失去的生命不超过 N 点
    const cap = Number((state.relicPassives as { hp_loss_cap_turn?: number } | undefined)?.hp_loss_cap_turn ?? 0);
    if (cap > 0) {
      const already = state.lostHpThisTurn ?? 0;
      remaining = Math.min(remaining, Math.max(0, cap - already));
    }
  }

  // 护卫召唤物：替玩家分摊伤害（entities.mjs 的 action.absorb_pct，如「镇山狮」「护卫傀儡」）。
  // 此前只有注释没有实现，符修的招牌防御召唤物等于空牌。
  if (opts.isAttack && state && target === state.player && remaining > 0) {
    const guards = state.summons.filter(
      (s) => s.hp > 0 && (data.summons.get(s.defId)?.action.absorb_pct ?? 0) > 0,
    );
    if (guards.length) {
      const pct = Math.max(...guards.map((s) => data.summons.get(s.defId)!.action.absorb_pct ?? 0));
      let share = Math.floor((remaining * Math.min(80, pct)) / 100);
      for (const g of guards) {
        if (share <= 0) break;
        const def = data.summons.get(g.defId)!;
        const take = Math.min(g.hp, share);
        g.hp -= take;
        share -= take;
        remaining -= take;
        state.log.push(`「${def.zh}」替你承受 ${take} 点伤害`);
        if (g.hp <= 0) state.log.push(`「${def.zh}」被击毁`);
      }
    }
    // 不朽符：召唤物本场首次阵亡时以 1 点生命复活（这里直接读状态表以避开
    // damage.ts ↔ effects.ts 的循环依赖）
    const reviveStacks = state.player.statuses.get('summon_revive') ?? 0;
    if (reviveStacks > 0) {
      for (const g of state.summons) {
        if (g.hp <= 0 && !(g as { revived?: boolean }).revived) {
          (g as { revived?: boolean }).revived = true;
          g.hp = 1;
          state.log.push(`「${data.summons.get(g.defId)?.zh ?? g.defId}」受不朽符庇护，残存 1 点生命`);
        }
      }
    }
    tryMinionReborn(data, state);
    // 亡语：阵亡随从先记下来，由 effects.processDeathrattles 统一结算（避免循环依赖）
    for (const g of state.summons) {
      if (g.hp <= 0) state.pendingDeathrattles.push(g.defId);
    }
    state.summons = state.summons.filter((s) => s.hp > 0);
  }


  // 缓冲（Buffer，照搬杀戮尖塔）：格挡吸收后仍会掉血时才抵消
  const buf = getStatus(target, 'buffer');
  if (buf > 0 && remaining > 0) {
    setStatus(target, 'buffer', buf - 1);
    state.log.push(`${target === state.player ? '你' : '敌人'}的「缓冲」抵消了 ${remaining} 点伤害`);
    remaining = 0;
  }

  const hpLost = Math.min(target.hp, remaining);
  target.hp -= hpLost;
  // 甲壳（Plated Armor）：每次受到攻击且实际掉血时减少 1 层
  if (opts.isAttack && hpLost > 0 && getStatus(target, 'plated') > 0) {
    setStatus(target, 'plated', getStatus(target, 'plated') - 1);
  }
  // 孤注一掷（The Gambit）：受到未被格挡的攻击伤害 → 立刻死亡
  if (opts.isAttack && target === state.player && hpLost > 0 && getStatus(state.player, 'gambit') > 0) {
    state.log.push('孤注一掷：受到未被格挡的攻击伤害，立刻死亡');
    state.player.hp = 0;
  }
  // 玩家实际失去生命 → 攒一次「owner_loses_hp」触发（血溅：受到攻击掉血时对敌人造成伤害）。
  // 这里不能直接调 effects，由 engine 在安全的时机 flush。
  if (target === state.player && hpLost > 0) {
    state.pendingHpLossTriggers = (state.pendingHpLossTriggers ?? 0) + 1;
  }
  // 敌人实际掉血 → 攒「owner_hurt」（血煞魔君「血怒」：每次受伤叠力量）
  if (target !== state.player && hpLost > 0) {
    state.pendingEnemyHurt = state.pendingEnemyHurt ?? [];
    if (state.pendingEnemyHurt.length < 20) {
      state.pendingEnemyHurt.push((target as { id?: string }).id ?? '');
    }
  }

  // 荆棘：被攻击即反弹（即使被格挡完全吸收也要触发，这是玩家要求的口径）
  if (opts.isAttack && amount > 0) {
    const thorns = getStatus(target, 'thorns');
    if (thorns > 0) {
      // 体修「荆棘之王」：荆棘伤害翻倍
      const mult = getStatus(target, 'thorns_double') > 0 ? 2 : 1;
      const reflect = thorns * mult;
      const src = opts.attacker ?? (target === state.player ? state.enemies.find((e) => e.hp > 0) : null);
      if (src) {
        const before = src.hp;
        src.hp = Math.max(0, src.hp - reflect);
        state.log.push(`荆棘反弹 ${reflect} 点给 ${src.id}`);
        if (before > 0 && src.hp <= 0 && target === state.player) state.killsThisCombat++;
      }
    }
  }

  return hpLost;
}

/** 玩家获得格挡（统一入口，便于触发「获得格挡时」类效果；fromCard=true 时受敏捷与脆弱影响） */
export function gainBlock(data: GameData, state: BattleState, amount: number, fromCard = true): void {
  if (amount <= 0) return;
  let total = amount;
  if (fromCard) {
    // 敏捷加成
    let dex = getStatus(state.player, 'dexterity');
    // 腰带扣（Belt Buckle）：没有药水时额外 +N 敏捷
    const dnp = Number((state.relicPassives as { dex_when_no_potion?: number } | undefined)?.dex_when_no_potion ?? 0);
    if (dnp > 0 && Number(state.potionCount ?? 0) === 0) dex += dnp;
    total = amount + dex;
    // 脆弱（Frail）：从卡牌获得的格挡降低 25%
    if (getStatus(state.player, 'frail') > 0) total = Math.floor(total * 0.75);
  }
  total = Math.max(0, total);
  state.player.block += total;
  state.gainedBlockThisTurn += total;
}

export function gainBlockFor(target: Combatant, amount: number): void {
  if (amount > 0) target.block += amount;
}

/** 随从复活（reborn 词条或亡灵 3 张羁绊，每个单位/每场限 1 次） */
export function tryMinionReborn(data: GameData, state: BattleState, victim?: SummonInstance): boolean {
  const list = victim ? [victim] : (state.summons ?? []);
  let any = false;
  for (const g of list) {
    if (g.hp > 0) continue;
    const def = data.summons.get(g.defId);
    const race = g.race ?? def?.race;
    if (minionHasKeyword(data, state, g, 'reborn') && !g.rebornUsed) {
      g.rebornUsed = true;
      g.hp = g.maxHp;
      state.log.push(`「${def?.zh ?? g.defId}」复活`);
      any = true;
    } else if ((state.raceCounts?.undead ?? 0) >= 3 && !state.undeadRebornUsed && race === 'undead') {
      state.undeadRebornUsed = true;
      g.rebornUsed = true;
      g.hp = g.maxHp;
      state.log.push(`亡灵羁绊：「${def?.zh ?? g.defId}」满血复活`);
      any = true;
    }
  }
  return any;
}
