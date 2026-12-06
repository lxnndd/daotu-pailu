// 种族羁绊与 20 项随从特效公共判定（v1.1.0）
// 约束：仅依赖 types.ts 的类型，避免与 state/damage/effects 形成模块环依赖。

import type { GameData, BattleState, SummonInstance } from './types.ts';

export interface RaceTierDef {
  count: number;
  zh: string;
  en: string;
}

export interface RaceMeta {
  id: string;
  zh: string;
  en: string;
  color: string;
  icon: string;
  expected_count?: number;
  unique_pool?: boolean;
  tiers: RaceTierDef[];
}

export interface RaceSynergyInfo {
  id: string;
  zh: string;
  en: string;
  color: string;
  icon: string;
  count: number;
  activeTier: number;
  uniquePool: boolean;
  tiers: { count: number; zh: string; en: string; active: boolean }[];
}

const DEFAULT_RACE_TIERS = [2, 3, 5];

/** 统计卡组中各种族卡牌张数（包含同名重复与魔神） */
export function countDeckRaces(data: GameData, cardIds: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of cardIds) {
    const def = data.cards.get(id);
    const race = def?.race;
    if (!race) continue;
    counts[race] = (counts[race] ?? 0) + 1;
  }
  return counts;
}

/** 根据同族张数返回已激活的最高档位（0 / 2 / 3 / 5） */
export function raceTierOf(raceId: string, count: number): number {
  if (raceId === 'demongod') return count >= 1 ? 1 : 0;
  let best = 0;
  for (const t of DEFAULT_RACE_TIERS) {
    if (count >= t) best = t;
  }
  return best;
}

/** 汇总卡组里已拥有的所有种族羁绊与各档激活状态（供 HUD 与测试用） */
export function activeRaceSynergies(data: GameData, cardIds: readonly string[]): RaceSynergyInfo[] {
  const counts = countDeckRaces(data, cardIds);
  const metas = (data.balance?.races ?? []) as RaceMeta[];
  const out: RaceSynergyInfo[] = [];
  for (const m of metas) {
    const cnt = counts[m.id] ?? 0;
    if (cnt <= 0) continue;
    const tiers = (m.tiers ?? []).map((t) => ({
      ...t,
      active: cnt >= t.count,
    }));
    const activeTier = tiers.reduce((acc, t) => (t.active ? Math.max(acc, t.count) : acc), 0);
    out.push({
      id: m.id,
      zh: m.zh,
      en: m.en,
      color: m.color,
      icon: m.icon,
      count: cnt,
      activeTier,
      uniquePool: !!m.unique_pool,
      tiers,
    });
  }
  return out;
}

/** 场上是否存在存活的「屏蔽」随从（敌方增益失效） */
export function hasBoardShieldBreak(data: GameData, state: BattleState | undefined | null): boolean {
  if (!state) return false;
  return state.summons.some(
    (s) => s.hp > 0 && s.kind === 'minion' && minionHasKeyword(data, state, s, 'shield_break'),
  );
}

/** 场上存活随从提供的「智慧(N)」手牌减费总和 */
export function boardWisdomReduction(data: GameData, state: BattleState | undefined | null): number {
  if (!state) return 0;
  let total = 0;
  for (const s of state.summons) {
    if (s.hp <= 0 || s.kind !== 'minion') continue;
    const w = data.summons.get(s.defId)?.wisdom ?? 0;
    if (w > 0) total += w;
  }
  return total;
}

/** 判断随从实例当前是否具备指定关键词（包含动态赋予与种族羁绊赋予） */
export function minionHasKeyword(
  data: GameData,
  state: BattleState | undefined | null,
  inst: SummonInstance,
  kw: string,
): boolean {
  const def = data.summons.get(inst.defId);
  if (def?.keywords?.includes(kw)) return true;
  if (inst.grantedKeywords?.includes(kw)) return true;
  if (state?.raceCounts) {
    const race = inst.race ?? def?.race;
    if (kw === 'coop' && race === 'human' && (state.raceCounts.human ?? 0) >= 3) return true;
    if (kw === 'lifesteal' && race === 'demon' && (state.raceCounts.demon ?? 0) >= 3) return true;
  }
  return false;
}

/** 读取场上存活随从 passives 布尔光环 */
export function hasBoardPassive(data: GameData, state: BattleState | undefined | null, key: string): boolean {
  if (!state) return false;
  return state.summons.some(
    (s) => s.hp > 0 && s.kind === 'minion' && data.summons.get(s.defId)?.passives?.[key] === true,
  );
}

/** 累加场上存活随从 passives 数值光环 */
export function sumBoardPassive(data: GameData, state: BattleState | undefined | null, key: string): number {
  if (!state) return 0;
  let sum = 0;
  for (const s of state.summons) {
    if (s.hp <= 0 || s.kind !== 'minion') continue;
    const v = data.summons.get(s.defId)?.passives?.[key];
    if (typeof v === 'number' && Number.isFinite(v)) sum += v;
  }
  return sum;
}
