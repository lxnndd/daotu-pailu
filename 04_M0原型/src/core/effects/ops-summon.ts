// 召唤物 / 符 / 随从 / 敌方召唤原语执行器

import type { Effect, SummonInstance } from '../types.ts';
import {
  getStatus, addStatus, makeSummon, makeEnemy, checkBattleEnd,
} from '../state.ts';
import { applyDamage } from '../damage.ts';
import {
  type EffectContext,
  effNum, effNumOrSelfStatus, runEffects,
  countUnits, minionCap, runeCap, pickMinions,
  summonCapFor, aliveEnemies, resolveTargets,
} from './helpers.ts';
import { triggerStatuses, runRuneAction, executeMinionStrike, onPlayerHealed, processDeathrattles } from './hooks.ts';
import { tryMinionReborn } from '../damage.ts';

function applySummonStatBuff(
  units: SummonInstance[],
  atk: number,
  hp: number,
  grantKws: string[],
  syncBaseAtk: boolean,
): void {
  for (const s of units) {
    if (atk) {
      s.atk = (s.atk ?? 0) + atk;
      if (syncBaseAtk && s.baseAtk === undefined) s.baseAtk = s.atk - atk;
    }
    if (hp) {
      s.maxHp += hp;
      s.hp += hp;
    }
    for (const kw of grantKws) {
      s.grantedKeywords ??= [];
      if (!s.grantedKeywords.includes(kw)) s.grantedKeywords.push(kw);
      if (kw === 'rush') s.canAttack = true;
    }
  }
}

export function execSummonOp(ctx: EffectContext, e: Effect, _depth: number): boolean {
  const { data, state } = ctx;

  switch (e.op) {
    case 'reduce_summon_slot':
      state.summonLimit = Math.max(1, state.summonLimit - effNum(e, 'amount', 1));
      break;
    case 'summon': {
      const unitId = String(e.unit);
      const def = data.summons.get(unitId);
      const kind = def?.kind === 'rune' ? 'rune' : 'minion';
      const cap = summonCapFor(state, unitId, data);
      for (let i = 0; i < effNum(e, 'count', 1); i++) {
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
        triggerStatuses(ctx, state.player, 'owner_summons');
      }
      break;
    }
    case 'summon_random': {
      const wantKind = typeof e.kind === 'string' ? e.kind : null;
      const pool = [...data.summons.values()].filter((d) => !wantKind || d.kind === wantKind);
      for (let i = 0; i < effNum(e, 'count', 1); i++) {
        const room = pool.filter((d) =>
          countUnits(state, d.kind === 'rune' ? 'rune' : 'minion')
            < (d.kind === 'rune' ? runeCap(state) : minionCap(state)));
        if (!room.length) {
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
    case 'refresh_rune': {
      const runes = state.summons.filter((s) => s.kind === 'rune');
      if (!runes.length) break;
      const r = ctx.rng.pick(runes);
      r.decayTurns = data.summons.get(r.defId)?.decay ?? 3;
      break;
    }
    case 'refresh_all_runes': {
      for (const s of state.summons) {
        if (s.kind === 'rune') s.decayTurns = data.summons.get(s.defId)?.decay ?? 3;
      }
      break;
    }
    case 'trigger_rune': {
      const runes = state.summons.filter((s) => s.kind === 'rune' && s.hp > 0);
      if (runes.length) runRuneAction(ctx, ctx.rng.pick(runes));
      break;
    }
    case 'trigger_all_runes': {
      for (const s of [...state.summons]) {
        if (s.kind === 'rune' && s.hp > 0) runRuneAction(ctx, s);
      }
      break;
    }
    case 'hasten_charge': {
      const n = effNum(e, 'amount', 1);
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
    case 'buff_all_summons': {
      const race = typeof e.race === 'string' ? e.race : undefined;
      const atk = effNum(e, 'atk', 0);
      const hp = effNum(e, 'hp', 0);
      const grantKws = Array.isArray(e.grant_keywords) ? (e.grant_keywords as string[]) : [];
      const excludeUid = e.exclude_self === true ? (ctx as { summonedUid?: number }).summonedUid : undefined;
      const targets = state.summons.filter((s) =>
        s.hp > 0
        && (excludeUid === undefined || s.uid !== excludeUid)
        && (!race || (s.race ?? data.summons.get(s.defId)?.race) === race),
      );
      applySummonStatBuff(targets, atk, hp, grantKws, false);
      if (targets.length) state.log.push(`${targets.length} 个${race === 'mech' ? '机械' : '召唤单位'}获得 +${atk}/+${hp}`);
      break;
    }
    case 'summon_enemy': {
      const def = data.enemies.get(String(e.enemy));
      if (!def) {
        ctx.tracker.warnings.push(`summon_enemy 引用了未定义的敌人: ${e.enemy}`);
        break;
      }
      for (let i = 0; i < effNum(e, 'count', 1); i++) {
        if (state.enemies.filter((x) => x.hp > 0).length >= 6) break;
        const ne = makeEnemy(def, ctx.rng, state.mods);
        ne.nextMoveId = def.moves[0]?.id ?? null;
        ne.summonedBy = ctx.self.id;
        state.enemies.push(ne);
        state.log.push(`召唤了 ${def.zh}`);
      }
      break;
    }
    case 'sacrifice_summon': {
      const alive = state.summons.filter((s) => s.hp > 0 && s.kind === 'minion');
      if (!alive.length) break;
      const victim = alive[0]!;
      const hp = victim.hp;
      victim.hp = 0;
      if (e.damage_from_hp) {
        for (const t of resolveTargets(ctx, e.target)) applyDamage(data, state, t, hp, { isAttack: true });
      }
      if (!tryMinionReborn(data, state, victim)) {
        state.pendingDeathrattles.push(victim.defId);
        state.summons = state.summons.filter((s) => s.hp > 0);
        processDeathrattles(ctx);
      }
      checkBattleEnd(state);
      break;
    }
    case 'summons_act_now': {
      for (const s of state.summons) (s as SummonInstance & { actNow?: boolean }).actNow = true;
      break;
    }
    case 'heal_summons': {
      const amount = effNumOrSelfStatus(ctx, e, 'amount', 'amount_from', 0);
      for (const s of state.summons) if (s.kind === 'minion') s.hp = Math.min(s.maxHp, s.hp + amount);
      break;
    }
    case 'heal_minion': {
      const picked = pickMinions(state, e.mode);
      const amount = effNum(e, 'amount', 0);
      for (const s of picked) s.hp = Math.min(s.maxHp, s.hp + amount);
      if (picked.length > 0) state.log.push(`${picked.map((s) => `「${data.summons.get(s.defId)?.zh ?? s.defId}」`).join('')} 回复 ${amount} 点生命`);
      break;
    }
    case 'heal_all_friendly': {
      const amt = effNum(e, 'amount', 0);
      const pct = effNum(e, 'pct_max', 0);
      const healUnit = (u: { hp: number; maxHp: number }, isPlayer = false) => {
        if (u.hp <= 0) return;
        const gain = amt > 0 ? amt : Math.floor((u.maxHp * pct) / 100);
        if (gain > 0) {
          const before = u.hp;
          u.hp = Math.min(u.maxHp, before + gain);
          if (isPlayer) onPlayerHealed(ctx, gain, u.hp - before);
        }
      };
      healUnit(state.player, true);
      for (const s of state.summons) healUnit(s, false);
      state.log.push('全体友方恢复生命');
      break;
    }
    case 'buff_summons': {
      const stacks = effNumOrSelfStatus(ctx, e, 'stacks', 'stacks_from', 0);
      for (const s of state.summons) if (s.kind === 'minion') addStatus(s, String(e.status), stacks);
      break;
    }
    case 'buff_minion': {
      const picked = pickMinions(state, e.mode);
      const dAtk = effNum(e, 'atk', 0);
      const dHp = effNum(e, 'hp', 0);
      applySummonStatBuff(picked, dAtk, dHp, [], true);
      if (picked.length > 0) {
        const bits: string[] = [];
        if (dAtk) bits.push(`+${dAtk} 攻击`);
        if (dHp) bits.push(`+${dHp} 生命`);
        state.log.push(`${picked.map((s) => `「${data.summons.get(s.defId)?.zh ?? s.defId}」`).join('')} 获得 ${bits.join(' / ')}`);
      }
      break;
    }
    case 'ready_minion': {
      const picked = pickMinions(state, e.mode);
      for (const s of picked) { s.canAttack = true; s.hasAttacked = false; }
      if (picked.length > 0) state.log.push(`${picked.map((s) => `「${data.summons.get(s.defId)?.zh ?? s.defId}」`).join('')} 可以立刻攻击`);
      break;
    }
    case 'trigger_race_deathrattles': {
      const race = typeof e.race === 'string' ? e.race : undefined;
      const selfUid = (ctx as { summonedUid?: number }).summonedUid;
      for (const s of [...state.summons]) {
        if (s.hp <= 0 || (selfUid !== undefined && s.uid === selfUid)) continue;
        const sd = data.summons.get(s.defId);
        if (!sd?.deathrattle?.length) continue;
        if (race && (s.race ?? sd.race) !== race) continue;
        state.log.push(`死歌回响：触发「${sd.zh}」的亡语`);
        runEffects(ctx, sd.deathrattle as Effect[]);
      }
      break;
    }
    case 'command_minions_attack': {
      const minions = state.summons.filter((s) => s.kind === 'minion' && s.hp > 0);
      if (!minions.length) {
        if (Array.isArray(e.fallback)) runEffects(ctx, e.fallback as Effect[]);
        break;
      }
      const bonusAtk = effNum(e, 'bonus_atk', 0);
      for (const m of minions) {
        const alive = aliveEnemies(state);
        if (!alive.length) break;
        const foe = ctx.rng.pick(alive);
        if (bonusAtk) m.atk += bonusAtk;
        executeMinionStrike(data, state, ctx.rng, ctx.tracker, m, foe);
        if (bonusAtk) m.atk -= bonusAtk;
      }
      checkBattleEnd(state);
      break;
    }

    default:
      return false;
  }
  return true;
}
