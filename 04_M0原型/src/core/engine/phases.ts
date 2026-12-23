// 回合状态机：召唤阶段、随从手操攻击、敌人回合、回合末结算与工具函数

import type { GameData, BattleState, SummonInstance } from '../types.ts';
import type { Rng } from '../rng.ts';
import { getStatus, addStatus, setStatus, checkBattleEnd } from '../state.ts';
import { applyDamage, gainBlock } from '../damage.ts';
import {
  runEffects, triggerStatuses, spreadPoisonOnDeaths, runRuneAction,
  processDeathrattles, flushHpLossTriggers, executeMinionStrike, type EffectContext,
} from '../effects.ts';
import { rollNextMove, executeMove } from '../enemyAI.ts';
import { minionHasKeyword } from '../races.ts';
import {
  type Tracker, baseCtx, resolveDot, decayStatuses, startPlayerTurn,
} from './turn.ts';

/** 符与随从的回合末结算 */
export function summonPhase(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'summon_phase';
  const beforeHp = state.enemies.map((e) => e.hp);

  for (const s of [...state.summons]) {
    if (s.hp <= 0) continue;
    const def = data.summons.get(s.defId);
    if (!def) continue;

    if (s.kind === 'rune') {
      if (def.action.type === 'charge') {
        if (s.chargeTurns !== null) {
          s.chargeTurns -= 1 + getStatus(state.player, 'charge_faster');
          if (s.chargeTurns <= 0) {
            const ctx = baseCtx(data, state, rng, state.player, tracker);
            runEffects(ctx, def.action.effects ?? []);
            const tamp = getStatus(state.player, 'thunder_amp');
            if (tamp > 0) {
              for (const foe of state.enemies) {
                if (foe.hp > 0) applyDamage(data, state, foe, tamp, { ignoreBlock: false });
              }
            }
            s.hp = 0;
            reapSummons(data, state, rng, tracker);
            continue;
          }
        }
      } else if (def.action.type === 'attack' || def.action.type === 'buff' || def.action.type === 'heal' || def.action.type === 'block') {
        runRuneAction(baseCtx(data, state, rng, state.player, tracker), s);
      }
      if (s.decayTurns !== null) {
        s.decayTurns -= 1;
        if (s.decayTurns <= 0) {
          s.hp = 0;
          state.log.push(`符「${def.zh}」自然消散`);
        }
      }
      continue;
    }

    if ((state.raceCounts?.mech ?? 0) >= 3 && (s.race ?? def.race) === 'mech') {
      s.atk += 1;
      s.maxHp += 1;
      s.hp += 1;
    }
    if (def.on_turn_end?.length) {
      const sCtx: EffectContext & { summonedUid?: number } = {
        data, state, rng, self: state.player, cardTarget: null, source: 'summon', tracker, summonedUid: s.uid,
      };
      runEffects(sCtx, def.on_turn_end as never);
    }
    if (def.action.type === 'buff' && def.action.status) {
      addStatus(state.player, def.action.status, def.action.stacks ?? 1);
    }
  }
  if ((state.raceCounts?.elemental ?? 0) >= 5
    && state.summons.some((u) => u.hp > 0 && u.kind === 'minion' && (u.race ?? data.summons.get(u.defId)?.race) === 'elemental')) {
    gainBlock(data, state, 5, false);
    const alive = state.enemies.filter((e) => e.hp > 0);
    if (alive.length) {
      const tgt = rng.pick(alive);
      addStatus(tgt, 'burn', 2);
      addStatus(tgt, 'weak', 1);
    }
    state.log.push('元素羁绊(5)：回合末 +5 格挡并对随机敌人施加 2 灼烧与 1 虚弱');
  }
  spreadPoisonOnDeaths(state, beforeHp);
  reapSummons(data, state, rng, tracker);
  checkBattleEnd(state);
}

/** 随从手动攻击 */
export function minionAttack(
  data: GameData, state: BattleState, rng: Rng, tracker: Tracker,
  uid: number, enemyId: string,
): boolean {
  if (state.phase !== 'player_action') return false;
  const s = state.summons.find((x) => x.uid === uid && x.hp > 0);
  if (!s || s.kind !== 'minion' || !s.canAttack || s.hasAttacked) return false;
  const e = state.enemies.find((x) => x.id === enemyId && x.hp > 0);
  if (!e) return false;
  const def = data.summons.get(s.defId);
  if (!def) return false;

  s.hasAttacked = true;
  s.canAttack = false;

  const times = minionHasKeyword(data, state, s, 'windfury') || minionHasKeyword(data, state, s, 'multi') ? 2 : 1;
  for (let i = 0; i < times; i++) {
    if (e.hp <= 0) break;
    executeMinionStrike(data, state, rng, tracker, s, e);
  }
  reapSummons(data, state, rng, tracker);
  checkBattleEnd(state);
  return true;
}

/** 召唤物收尸（含不朽符复活） */
function reapSummons(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  const rev = getStatus(state.player, 'summon_revive');
  for (const s of state.summons) {
    if (s.hp > 0) continue;
    if (s.kind === 'minion' && rev > 0 && !(s as SummonInstance & { revived?: boolean }).revived) {
      (s as SummonInstance & { revived?: boolean }).revived = true;
      s.hp = 1;
      continue;
    }
    onSummonDeath(data, state, rng, tracker);
  }
  state.summons = state.summons.filter((s) => s.hp > 0);
}

function onSummonDeath(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  triggerStatuses(baseCtx(data, state, rng, state.player, tracker), state.player, 'summon_dies');
}

// ─────────────── 敌人回合 ───────────────
export function enemyTurn(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'enemy_turn';

  const hpBefore = state.enemies.map((e) => e.hp);
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    resolveDot(baseCtx(data, state, rng, e, tracker), e);
  }
  spreadPoisonOnDeaths(state, hpBefore);
  checkBattleEnd(state);
  if (isOver(state)) return;

  for (const e of [...state.enemies]) {
    if (e.hp <= 0) continue;
    e.block = 0;
    if (getStatus(e, 'stun') > 0) {
      setStatus(e, 'stun', getStatus(e, 'stun') - 1);
      state.log.push(`「${data.enemies.get(e.defId)?.zh ?? e.defId}」处于眩晕，跳过行动`);
      continue;
    }
    executeMove(data, state, rng, e, tracker);
    flushHpLossTriggers(data, state, rng, tracker);
    processDeathrattles(baseCtx(data, state, rng, state.player, tracker));
    checkBattleEnd(state);
    if (isOver(state)) return;
    if (state.player.hp <= 0) return;
  }
}

// ─────────────── 回合末结算 ───────────────
export function endOfRound(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'end_of_round';

  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const ctx = baseCtx(data, state, rng, e, tracker);
    triggerStatuses(ctx, e, 'owner_turn_end');
    decayStatuses(data, e, state);
  }

  reapSummons(data, state, rng, tracker);
  checkBattleEnd(state);
  if (isOver(state)) return;

  for (const e of state.enemies) {
    if (e.hp > 0) e.nextMoveId = rollNextMove(data, state, e, rng);
  }

  startPlayerTurn(data, state, rng, tracker);
}

// ─────────────── 工具 ───────────────
export function isOver(state: BattleState): boolean {
  return state.phase === 'victory' || state.phase === 'defeat';
}

export function enemyIntents(data: GameData, state: BattleState) {
  return state.enemies
    .filter((e) => e.hp > 0)
    .map((e) => {
      const def = data.enemies.get(e.defId)!;
      const move = def.moves.find((m) => m.id === e.nextMoveId);
      return { enemy: e, def, move };
    });
}
