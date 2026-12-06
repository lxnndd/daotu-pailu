// 敌人行为：意图预演与行动执行
// 设计依据（资料报告 01 §7.2）：敌人行动有三范式 —— 固定循环 / 权重随机 / 条件触发
// 与炉石 GDC 2014 的结论一致：难度不靠"聪明 AI"，靠规则与数值的不对称。

import type { GameData, BattleState, EnemyInstance, EnemyDef, EnemyMoveDef, EnemyBehavior, EnemyReactiveRule, WeightedMove } from './types.ts';
import type { Rng } from './rng.ts';
import { resolveTargets, runEffects, fireRelicTrigger, tryRevive, triggerStatuses, type EffectContext } from './effects.ts';
import { computeAttackDamage, applyDamage, tryMinionReborn } from './damage.ts';
import { getStatus } from './state.ts';
import { hasBoardShieldBreak } from './races.ts';

function enemyRecordChoice(enemy: EnemyInstance, chosen: string): string {
  enemy.consecutiveCount = chosen === enemy.nextMoveId ? (enemy.consecutiveCount ?? 0) + 1 : 1;
  enemy.moveUseCounts ??= {};
  enemy.moveUseCounts[chosen] = (enemy.moveUseCounts[chosen] ?? 0) + 1;
  return chosen;
}

function enemyEvalReactive(state: BattleState, enemy: EnemyInstance, cond: EnemyReactiveRule['if']): boolean {
  switch (cond.type) {
    case 'self_hp_below_pct':
      return enemy.maxHp > 0 && (enemy.hp / enemy.maxHp) * 100 < (cond.value ?? 50);
    case 'player_hp_below_pct':
      return state.player.maxHp > 0 && (state.player.hp / state.player.maxHp) * 100 < (cond.value ?? 50);
    case 'player_block_at_least':
      return state.player.block >= (cond.value ?? 1);
    case 'player_has_status':
      return getStatus(state.player, cond.status ?? '') > 0;
    case 'player_summon_count':
      return state.summons.filter((s) => s.hp > 0).length >= (cond.value ?? 1);
    case 'player_hand_at_least':
      return state.hand.length >= (cond.value ?? 5);
    default:
      return false;
  }
}

function enemyPickWeighted(list: WeightedMove[], enemy: EnemyInstance, b: EnemyBehavior, rng: Rng): string {
  const counts = enemy.moveUseCounts ?? {};
  const maxUses = b.max_uses ?? {};
  let pool = list.filter((m) => (counts[m.move] ?? 0) < (maxUses[m.move] ?? Infinity));
  if (pool.length === 0) pool = list;

  if (b.max_consecutive && b.max_consecutive > 0 && enemy.nextMoveId && (enemy.consecutiveCount ?? 0) >= b.max_consecutive) {
    const filtered = pool.filter((m) => m.move !== enemy.nextMoveId);
    if (filtered.length > 0) pool = filtered;
  }

  const weights: Record<string, number> = {};
  for (const item of pool) {
    weights[item.move] = (weights[item.move] ?? 0) + item.w;
  }
  return rng.weighted(weights);
}

/** 依据行为模式决定下一个招式 id（用于显示意图） */
export function rollNextMove(data: GameData, state: BattleState, enemy: EnemyInstance, rng: Rng): string {
  const def = data.enemies.get(enemy.defId);
  if (!def) return '';
  const b = def.behavior;

  // ① 非战斗开场初次 roll 时，每回合递减反制冷却
  if (enemy.nextMoveId !== null && enemy.reactiveCooldowns) {
    for (const key of Object.keys(enemy.reactiveCooldowns)) {
      const idx = Number(key);
      if ((enemy.reactiveCooldowns[idx] ?? 0) > 0) {
        enemy.reactiveCooldowns[idx]!--;
      }
    }
  }

  // ② 开场固定招式（按序各打一次，之后进入常规循环/权重分支）
  if (b.opener?.length) {
    const idx = enemy.openerIndex ?? 0;
    if (idx < b.opener.length) {
      enemy.openerIndex = idx + 1;
      return enemyRecordChoice(enemy, b.opener[idx]!);
    }
  }

  // ③ 条件反制（适用任意行为类型）
  if (b.reactive?.length) {
    enemy.reactiveCooldowns ??= {};
    const counts = enemy.moveUseCounts ?? {};
    const maxUses = b.max_uses ?? {};
    for (let i = 0; i < b.reactive.length; i++) {
      const rule = b.reactive[i]!;
      if ((enemy.reactiveCooldowns[i] ?? 0) > 0) continue;
      if ((counts[rule.move] ?? 0) >= (maxUses[rule.move] ?? Infinity)) continue;
      if (enemyEvalReactive(state, enemy, rule.if)) {
        enemy.reactiveCooldowns[i] = rule.cooldown ?? 3;
        return enemyRecordChoice(enemy, rule.move);
      }
    }
  }

  // ④ 固定循环
  if (b.type === 'loop' && b.seq?.length) {
    const id = b.seq[enemy.seqIndex % b.seq.length]!;
    enemy.seqIndex++;
    return enemyRecordChoice(enemy, id);
  }

  // ⑤ 血线阶段条件循环（切阶段时重置 seqIndex）
  if (b.type === 'conditional' && b.phases?.length) {
    const pct = (enemy.hp / enemy.maxHp) * 100;
    const sorted = [...b.phases].sort((a, z) => z.hp_above_pct - a.hp_above_pct);
    const matched = sorted.findIndex((p) => pct > p.hp_above_pct);
    const pIdx = matched >= 0 ? matched : sorted.length - 1;
    if (enemy.lastPhaseIdx !== undefined && enemy.lastPhaseIdx !== -1 && enemy.lastPhaseIdx !== pIdx) {
      enemy.seqIndex = 0;
    }
    enemy.lastPhaseIdx = pIdx;
    const phase = sorted[pIdx]!;
    const id = phase.seq[enemy.seqIndex % phase.seq.length]!;
    enemy.seqIndex++;
    return enemyRecordChoice(enemy, id);
  }

  // ⑥ 权重随机（支持 initial / transitions 与旧版 weights / start）
  if (b.type === 'weighted') {
    const moveIds = def.moves.map((m) => m.id);
    const current = enemy.nextMoveId;
    if (!current) {
      if (b.initial?.length) return enemyRecordChoice(enemy, enemyPickWeighted(b.initial, enemy, b, rng));
      return enemyRecordChoice(enemy, b.start ?? moveIds[0]!);
    }
    const transList = b.transitions?.[current];
    if (transList?.length) {
      return enemyRecordChoice(enemy, enemyPickWeighted(transList, enemy, b, rng));
    }
    if (b.initial?.length) {
      return enemyRecordChoice(enemy, enemyPickWeighted(b.initial, enemy, b, rng));
    }
    const row = b.weights?.[current];
    if (!row) return enemyRecordChoice(enemy, b.start ?? moveIds[0]!);
    return enemyRecordChoice(enemy, rng.weighted(row as Record<string, number>));
  }

  return def.moves[0]?.id ?? '';
}

/** 取得敌人当前意图对应的招式定义 */
export function moveById(def: EnemyDef, id: string | null): EnemyMoveDef | null {
  if (!id) return null;
  return def.moves.find((m) => m.id === id) ?? null;
}

/**
 * 这个效果是不是「冲着玩家来的敌意效果」—— 会被嘲讽随从拦下的那一类。
 *
 * 起因（用户 m06114）：「我有一个嘲讽敌方的随从，但是对方施加的中毒还是到我身上了。」
 * 原来的嘲讽只拦「带伤害的招式」，纯 debuff 招式（中毒/虚弱/塞诅咒）直接落到玩家身上，
 * 和玩家对「嘲讽」的直觉不一致。现在把敌意效果也一并拦下。
 *
 * 不拦的：敌人给自己加格挡/力量、给自己回血这类正面效果。
 */
const HOSTILE_OPS = new Set([
  'damage', 'lose_hp', 'damage_from_hp_lost', 'damage_from_block',
  'damage_per_summon', 'apply_status', 'add_card',
]);
function isHostileToPlayer(e: Record<string, unknown>, data: GameData): boolean {
  const op = e.op as string;
  if (!HOSTILE_OPS.has(op)) return false;
  // 敌人招式里 target 缺省就是玩家；'self' 在招式语境下同样指玩家（敌人自己的增益另有写法）
  const t = (e.target as string) ?? 'player';
  if (t !== 'player' && t !== 'self' && t !== 'all_enemies') return false;
  // apply_status：只拦减益，增益不算敌意
  if (op === 'apply_status') {
    const st = data.statuses.get(e.status as string);
    if (st && st.is_debuff === false) return false;
  }
  return true;
}

/** 执行敌人的一个招式 */
export function executeMove(
  data: GameData,
  state: BattleState,
  rng: Rng,
  enemy: EnemyInstance,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): void {
  const def = data.enemies.get(enemy.defId);
  if (!def) return;
  const move = moveById(def, enemy.nextMoveId);
  if (!move) return;

  const ctx: EffectContext = {
    data, state, rng,
    self: enemy,
    cardTarget: state.player,
    attacker: enemy,
    source: 'enemy',
    tracker,
  };

  // 先结算攻击（多段逐段计算）
  // 招式级字段（见 source/enemies.act2.mjs 档头约定）：
  //   ignore_block: true        → 本次攻击无视玩家格挡（破壁类）
  //   target: 'player_summons'  → 改为攻击玩家的召唤物（斩傀类）；无召唤物时打玩家
  if (move.damage) {
    const times = move.times ?? 1;
    const ignoreBlock = (move as any).ignore_block === true;
    const hitSummons = (move as any).target === 'player_summons';
    const shielded = hasBoardShieldBreak(data, state);
    const enemyStr = shielded ? Math.min(0, getStatus(enemy, 'strength')) : getStatus(enemy, 'strength');

    // 敌人能攻击的只有**随从**：符（kind === 'rune'）不可被攻击，所以永远不进候选。
    const attackableMinions = () => state.summons.filter(
      (s) => s.hp > 0 && s.kind === 'minion',
    );
    const tauntMinions = () => attackableMinions().filter(
      (s) => data.summons.get(s.defId)?.keywords?.includes('taunt'),
    );
    /** 随从挨打：走 applyDamage（含金身/遁形/迷失），并结算不朽符 / 复活 / 亡语（死歌） */
    const damageMinion = (victim: typeof state.summons[number], raw: number, moveZh: string) => {
      const dmg = Math.max(0, raw);
      const lost = applyDamage(data, state, victim as never, dmg, { isAttack: true, attacker: enemy });
      const vDef = data.summons.get(victim.defId);
      const vName = vDef?.zh ?? '随从';
      state.log.push(`${def.zh}「${moveZh}」击中随从「${vName}」，造成 ${lost} 点伤害`);
      if (victim.hp > 0) return;
      if (getStatus(state.player, 'summon_revive') > 0 && !(victim as { revived?: boolean }).revived) {
        (victim as { revived?: boolean }).revived = true;
        victim.hp = 1;
        state.log.push(`${def.zh}「${moveZh}」击碎了随从，但不朽符使其残存 1 点生命`);
      } else if (tryMinionReborn(data, state, victim)) {
        // 已由复活或亡灵羁绊满血返回
      } else {
        state.pendingDeathrattles.push(victim.defId);
        state.summons = state.summons.filter((s) => s.hp > 0);
        state.log.push(`随从「${vName}」被击毁`);
      }
    };

    for (let i = 0; i < times; i++) {
      if (state.player.hp <= 0 || enemy.hp <= 0) break;

      // 迷失（confused）：攻击者在正常攻击 / 不攻击 / 攻击自己间各占 1/3 概率
      if (getStatus(enemy, 'confused') > 0) {
        const roll = rng.int(0, 2);
        if (roll === 1) {
          state.log.push(`${def.zh} 陷入迷失，放弃了本次攻击`);
          continue;
        }
        if (roll === 2) {
          const selfDmg = computeAttackDamage({
            data, attacker: enemy, defender: enemy, base: move.damage, state, relics: state.relics,
          });
          const selfLost = applyDamage(data, state, enemy, selfDmg, { isAttack: true, attacker: enemy });
          state.log.push(`${def.zh} 陷入迷失，误伤自己 ${selfLost} 点生命`);
          continue;
        }
      }

      if (hitSummons) {
        const aliveSummons = attackableMinions();
        if (aliveSummons.length > 0) {
          damageMinion(rng.pick(aliveSummons), move.damage + enemyStr, move.zh);
          continue; // 有随从时该段不打玩家
        }
      }

      // 嘲讽：玩家场上有活着的嘲讽随从时，这次攻击被它拦下（炉石的嘲讽语义）。
      const taunts = tauntMinions();
      if (taunts.length > 0) {
        damageMinion(rng.pick(taunts), move.damage + enemyStr, move.zh);
        continue;
      }

      const minions = attackableMinions();
      if (minions.length > 0 && rng.int(0, minions.length) > 0) {
        const victim = minions[rng.int(0, minions.length - 1)]!;
        damageMinion(victim, move.damage + enemyStr, move.zh);
        continue;
      }

      // 难度阶梯：敌人伤害按 kind 分档加成（普通/精英/Boss 三档独立）
      const m = state.mods;
      const pct = ((enemy.kind === 'boss' ? m?.boss_dmg : enemy.kind === 'elite' ? m?.elite_dmg : m?.enemy_dmg) ?? 0) * 100;
      const dmg = computeAttackDamage({
        data, attacker: enemy, defender: state.player, base: move.damage, difficultyPct: pct, relics: state.relics, state,
      });
      const blockBeforeHit = state.player.block;
      const lost = applyDamage(data, state, state.player, dmg, { isAttack: true, ignoreBlock, attacker: enemy });
      // v74：把「实际伤害 / 格挡吸收 / 掉血」写进战斗日志，方便玩家和录制日志核对
      if (move.damage) {
        state.log.push(`${def.zh}「${move.zh}」造成 ${dmg} 点伤害（你的格挡 ${blockBeforeHit} → ${state.player.block}，生命 -${lost}）`);
      }
      if (lost > 0) triggerStatuses(ctx, state.player, 'damaged_by_attack');
      if (lost > 0) triggerStatuses(ctx, state.player, 'owner_hurt');
      // 遗物：受到伤害后触发（血刃「受到伤害后获得 2 点力量，每回合 1 次」）
      if (lost > 0) {
        fireRelicTrigger(ctx, 'on_hurt');
        tryRevive(ctx);
      }
    }
  }

  // 格挡
  if (move.block) enemy.block += move.block;

  // 屏蔽：在场时敌方禁止获得新的非减益增益效果
  if (move.effects) {
    const shielded = hasBoardShieldBreak(data, state);
    const filteredMoveEffects = shielded
      ? move.effects.filter((e) => !(e.op === 'apply_status' && data.statuses.get(String(e.status))?.is_debuff === false))
      : move.effects;
    const taunts = state.summons.filter(
      (s) => s.hp > 0 && s.kind === 'minion' && data.summons.get(s.defId)?.keywords?.includes('taunt'),
    );
    const blocked = taunts.length > 0 && filteredMoveEffects.some((e) => isHostileToPlayer(e as Record<string, unknown>, data));
    if (blocked) {
      const victim = rng.pick(taunts);
      const vn = data.summons.get(victim.defId)?.zh ?? '随从';
      state.log.push(`${def.zh}「${move.zh}」的效果被嘲讽随从「${vn}」挡下`);
    } else if (filteredMoveEffects.length) {
      runEffects(ctx, filteredMoveEffects);
    }
  }

  state.log.push(`${def.zh} 使用了「${move.zh}」`);
}
