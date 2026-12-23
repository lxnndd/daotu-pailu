// 难度阶梯（飞升 1~10）与三层地图生成（对齐《杀戮尖塔》7×15+Boss 算法）

import type { GameData, AscMods } from '../types.ts';
import { NO_ASC_MODS } from '../types.ts';
import type { Rng } from '../rng.ts';
import type { RunState } from './state.ts';

/** 难度 10 档塞进来的不可移除诅咒 */
export const ASCENSION_CURSE_ID = 'curse_obsession';

/** 阶梯最大档位 */
export function maxAscLevel(data: GameData): number {
  return (data.balance.ascension?.max_level as number) ?? 10;
}

/** 单档的修正值（补全缺省字段） */
export function ascLevelMods(data: GameData, level: number): AscMods {
  const levels = (data.balance.ascension?.levels ?? []) as { level: number; mods?: Partial<AscMods> }[];
  return { ...NO_ASC_MODS, ...(levels.find((l) => l.level === level)?.mods ?? {}) };
}

/** 把第 1..level 档的修正累加为 AscMods */
export function resolveAscension(data: GameData, level: number): AscMods {
  const out: AscMods = { ...NO_ASC_MODS };
  const max = maxAscLevel(data);
  for (let l = 1; l <= Math.min(level, max); l++) {
    const m = ascLevelMods(data, l);
    for (const k of Object.keys(out) as (keyof AscMods)[]) out[k] += m[k];
  }
  return out;
}

/** 阶梯可选项（给界面展示） */
export function ascensionLevels(data: GameData): { level: number; zh: string; mods: AscMods }[] {
  const levels = (data.balance.ascension?.levels ?? []) as { level: number; zh?: string }[];
  return levels.map((l) => ({ level: l.level, zh: l.zh ?? '', mods: ascLevelMods(data, l.level) }));
}

// ─────────────── 节点类型与地图生成 ───────────────
export type NodeType = 'battle' | 'elite' | 'rest' | 'treasure' | 'shop' | 'event' | 'boss';

export const MAP_WIDTH = 7;
export const MAP_PATHS = 6;
export const ROOM_ROWS = 15;
export const TREASURE_ROW = 8;
export const REST_ROW = 14;
export const NODES_PER_ACT = ROOM_ROWS;

const NODE_WEIGHTS: readonly (readonly [NodeType, number])[] = [
  ['battle', 53], ['elite', 8], ['rest', 12], ['shop', 5], ['event', 22],
];

const RESTRICTED: readonly NodeType[] = ['elite', 'shop', 'rest'];

function typePool(row: number, eliteMul: number): [NodeType, number][] {
  return NODE_WEIGHTS
    .filter(([t]) => {
      if (t === 'elite' || t === 'rest') return row >= 5 && row !== REST_ROW - 1;
      return true;
    })
    .map(([t, w]) => [t, t === 'elite' ? w * eliteMul : w] as [NodeType, number]);
}

function rollFrom(pool: [NodeType, number][], rng: Rng): NodeType {
  const total = pool.reduce((a, [, w]) => a + w, 0);
  let roll = rng.int(1, total);
  for (const [t, w] of pool) {
    roll -= w;
    if (roll <= 0) return t;
  }
  return pool[0]![0];
}

export interface MapNode {
  type: NodeType;
  next: number[];
}

export interface RunMap {
  act: number;
  rows: (MapNode | null)[][];
}

/** 生成一层的 7×15 + Boss 房间骨架 */
export function genActMap(act: number, rng: Rng, mods?: AscMods): RunMap {
  const m = mods ?? NO_ASC_MODS;
  const eliteMul = m.elite_freq > 0 ? 1 + m.elite_freq : 1;

  const lanes: number[][] = [];
  const crossed = (r: number, c: number, c2: number): boolean =>
    lanes.some((l) => {
      const d = l[r]!;
      const d2 = l[r + 1];
      if (d2 == null) return false;
      return (c < d && c2 > d2) || (c > d && c2 < d2);
    });
  for (let p = 0; p < MAP_PATHS; p++) {
    let start = rng.int(0, MAP_WIDTH - 1);
    if (p === 1) while (start === lanes[0]![0]) start = rng.int(0, MAP_WIDTH - 1);
    const lane = [start];
    for (let r = 0; r < ROOM_ROWS - 1; r++) {
      const cur = lane[r]!;
      const cand = [cur - 1, cur, cur + 1].filter((c) => c >= 0 && c < MAP_WIDTH);
      for (let i = cand.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [cand[i], cand[j]] = [cand[j]!, cand[i]!];
      }
      const ok = cand.find((c) => !crossed(r, cur, c));
      lane.push(ok ?? cur);
    }
    lanes.push(lane);
  }

  const rows: (MapNode | null)[][] = [];
  for (let r = 0; r < ROOM_ROWS; r++) rows.push(new Array(MAP_WIDTH).fill(null));
  for (let r = 0; r < ROOM_ROWS; r++) {
    for (const lane of lanes) rows[r]![lane[r]!] ??= { type: 'battle', next: [] };
  }

  for (let r = 0; r < ROOM_ROWS - 1; r++) {
    for (const lane of lanes) {
      const from = rows[r]![lane[r]!]!;
      const to = lane[r + 1]!;
      if (!from.next.includes(to)) from.next.push(to);
    }
  }
  for (const row of rows) for (const n of row) if (n) n.next.sort((a, b) => a - b);

  for (let r = 1; r < ROOM_ROWS; r++) {
    rows[r]!.forEach((n, c) => {
      if (!n) return;
      const hasIn = rows[r - 1]!.some((p) => p?.next.includes(c));
      if (hasIn) return;
      let best = -1, bestD = 99;
      rows[r - 1]!.forEach((p, pc) => {
        if (!p) return;
        const d = Math.abs(pc - c);
        if (d < bestD) { bestD = d; best = pc; }
      });
      if (best >= 0) rows[r - 1]![best]!.next = [...new Set([...rows[r - 1]![best]!.next, c])].sort((a, b) => a - b);
    });
  }
  for (let r = 0; r < ROOM_ROWS - 1; r++) {
    rows[r]!.forEach((n, c) => {
      if (!n || n.next.length <= 3) return;
      n.next = n.next.slice().sort((a, b) => Math.abs(a - c) - Math.abs(b - c)).slice(0, 3).sort((a, b) => a - b);
    });
  }

  for (let r = 0; r < ROOM_ROWS; r++) {
    for (const n of rows[r]!) {
      if (!n) continue;
      if (r === 0) n.type = 'battle';
      else if (r === TREASURE_ROW) n.type = 'treasure';
      else if (r === REST_ROW) n.type = 'rest';
    }
  }

  for (let r = 1; r < ROOM_ROWS; r++) {
    if (r === TREASURE_ROW || r === REST_ROW) continue;
    const pool = typePool(r, eliteMul);
    const done = new Set<number>();
    for (let pc = 0; pc < MAP_WIDTH; pc++) {
      const parent = rows[r - 1]![pc];
      if (!parent) continue;
      const kids = parent.next.filter((c) => rows[r]![c]);
      const taken = new Set<NodeType>();
      for (const c of kids) {
        const n = rows[r]![c]!;
        if (done.has(c)) { taken.add(n.type); continue; }
        let t: NodeType = 'battle';
        for (let guard = 0; guard < 60; guard++) {
          t = rollFrom(pool, rng);
          if (RESTRICTED.includes(t) && RESTRICTED.includes(parent.type) && t === parent.type) continue;
          if (kids.length >= 2 && taken.has(t)) continue;
          break;
        }
        n.type = t;
        done.add(c);
        taken.add(t);
      }
    }
  }

  const fixedRow = (r: number) => r === 0 || r === TREASURE_ROW || r === REST_ROW;
  const parentsOf = (r: number, c: number): MapNode[] => {
    const out: MapNode[] = [];
    for (let pc = 0; pc < MAP_WIDTH; pc++) {
      const p = rows[r - 1]![pc];
      if (p && p.next.includes(c)) out.push(p);
    }
    return out;
  };
  for (let pass = 0; pass < 300; pass++) {
    let changed = false;
    for (let r = 1; r < ROOM_ROWS; r++) {
      if (fixedRow(r)) continue;
      const pool = typePool(r, eliteMul);
      for (let c = 0; c < MAP_WIDTH; c++) {
        const n = rows[r]![c];
        if (!n) continue;
        const parents = parentsOf(r, c);
        const bad = (t: NodeType): boolean => {
          if (RESTRICTED.includes(t) && parents.some((p) => p.type === t)) return true;
          for (const p of parents) {
            if (p.next.filter((c2) => rows[r]![c2]).length < 2) continue;
            if (p.next.some((c2) => c2 !== c && rows[r]![c2]?.type === t)) return true;
          }
          return false;
        };
        if (!bad(n.type)) continue;
        for (let g = 0; g < 60; g++) {
          const t = rollFrom(pool, rng);
          if (!bad(t)) { n.type = t; changed = true; break; }
        }
      }
    }
    if (!changed) break;
  }

  const bossRow: (MapNode | null)[] = new Array(MAP_WIDTH).fill(null);
  const bossCol = Math.floor(MAP_WIDTH / 2);
  bossRow[bossCol] = { type: 'boss', next: [] };
  for (const n of rows[ROOM_ROWS - 1]!) if (n) n.next = [bossCol];
  rows.push(bossRow);

  return { act, rows };
}

/** 当前行可以落脚的列 */
export function reachableCols(run: RunState): number[] {
  const map = run.maps[run.act - 1];
  if (!map) return [];
  const row = map.rows[run.nodeIndex];
  if (!row) return [];
  const all = row.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
  if (run.relics.includes('relic_winged_boots') && (run.flags?.wingedBoots ?? 0) > 0) return all;
  if (run.nodeIndex === 0 || run.fromCol < 0) return all;
  const prev = map.rows[run.nodeIndex - 1]?.[run.fromCol];
  if (!prev) return all;
  const cols = prev.next.filter((c) => c >= 0 && c < row.length && row[c]);
  return cols.length ? cols : all;
}

/** 玩家在地图上选定这一行要走的节点 */
export function chooseNode(run: RunState, col: number): boolean {
  const reachable = reachableCols(run);
  if (!reachable.includes(col)) return false;
  const map = run.maps[run.act - 1];
  const normal = (() => {
    const row = map?.rows[run.nodeIndex];
    if (!row || run.nodeIndex === 0 || run.fromCol < 0) return null;
    const prev = map.rows[run.nodeIndex - 1]?.[run.fromCol];
    if (!prev) return null;
    return prev.next.filter((c) => c >= 0 && c < row.length && row[c]);
  })();
  if (
    run.relics.includes('relic_winged_boots') &&
    (run.flags?.wingedBoots ?? 0) > 0 &&
    normal && !normal.includes(col)
  ) {
    run.flags = run.flags ?? {};
    run.flags.wingedBoots = (run.flags.wingedBoots ?? 0) - 1;
    run.log.push(`羽翼之靴：无视路线进入第 ${col + 1} 列（剩余 ${run.flags.wingedBoots} 次）`);
  }
  run.nodeCol = col;
  return true;
}

/** 当前节点之后紧邻的一行里有没有 Boss */
export function nextRowHasBoss(run: RunState): boolean {
  const map = run.maps[run.act - 1];
  if (!map) return false;
  return (map.rows[run.nodeIndex + 1] ?? []).some((n) => n?.type === 'boss');
}
