// 局内爬塔逻辑（run 层）：单一实现，试玩界面与自动模拟器共用
//
// 为什么必须共用：此前"界面里一套爬塔逻辑 + 模拟器里另一套"，两边的节点结构、奖励规则、
// 成长曲线都不一致 —— 模拟出来的数据不能代表玩家实际会遇到的情况。样本也因此不可靠。
//
// 本文件不碰 DOM、不碰 I/O，是纯逻辑。

import type { GameData, CardDef, RelicDef, PotionDef, AscMods, RelicPassives } from './types.ts';
import { NO_ASC_MODS } from './types.ts';
import type { Rng } from './rng.ts';
import { Rng } from './rng.ts';
import { collectRelicPassives } from './effects.ts';
import { countDeckRaces } from './races.ts';

// ─────────────── 难度阶梯（对齐《杀戮尖塔》的飞升 1~10）───────────────
// 为什么要有：此前把「难度」压成了一个全局标量（只看分层通过率），玩家没有任何选择余地，
// 而我拿一个比人类弱得多的机器人的通过率当玩家体验在读 —— 结果是为了迁就机器人，
// 把基准难度调得连机器人都过不去，人类玩家面对的是一堵没有梯度的墙。
// 现在拆成两个旋钮：**基准难度**（可玩、偏易，让大多数人能通关一次）+ **阶梯**（自己往上加）。
// 第 N 档是**累积**的：前 N 条修正全部生效，这是尖塔玩家已经熟悉的语义。

/** 难度 10 档塞进来的那张不可移除的诅咒（`cannot_discard` + `cannot_exhaust`） */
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

/**
 * 把第 1..level 档的修正**累加**成一份 `AscMods`。
 * level <= 0 时返回全零（= 无阶梯的基准难度）。
 */
export function resolveAscension(data: GameData, level: number): AscMods {
  const out: AscMods = { ...NO_ASC_MODS };
  const max = maxAscLevel(data);
  for (let l = 1; l <= Math.min(level, max); l++) {
    const m = ascLevelMods(data, l);
    for (const k of Object.keys(out) as (keyof AscMods)[]) out[k] += m[k];
  }
  return out;
}

/** 阶梯的可选项（给界面展示：第 N 档以及这一档**新增**了什么） */
export function ascensionLevels(data: GameData): { level: number; zh: string; mods: AscMods }[] {
  const levels = (data.balance.ascension?.levels ?? []) as { level: number; zh?: string }[];
  return levels.map((l) => ({ level: l.level, zh: l.zh ?? '', mods: ascLevelMods(data, l.level) }));
}

// ─────────────── 节点类型与序列 ───────────────
export type NodeType = 'battle' | 'elite' | 'rest' | 'treasure' | 'shop' | 'event' | 'boss';

// ─────────────── 地图生成（逐条对齐《杀戮尖塔》原始算法） ───────────────
// 用户 m07160 与 m07401：「现在的地图不符合预期，前期调研的杀戮尖塔地图是什么样就做成什么样」
// 「地图还是不太像，杀戮尖塔里休息挺多的，而且 boss 前固定有一个火堆，中间还有固定的宝箱」。
//
// 参考：
//   · `01_资料搜集\01_杀戮尖塔机制深度拆解.md` §4.1–4.2（本项目的调研）
//   · <https://kosgames.com/slay-the-spire-map-generation-guide-26769/>（反编译得出的完整流程）
//
// **尖塔的原始做法**（下面每一步都对应代码里的一步）：
//   ① 先铺一张 **7 列 × 15 行** 的格子（格子只是「房间可能出现的位置」，不代表真有房间）；
//   ② 从最底行随机挑起点，**拉 6 条路径**一路向上，每一步走到「上一行最近的 3 格」之一；
//      · 前两条路径的起点不能相同 —— 保证开局至少有 2 个不同的入口；
//      · **路径之间不许交叉**；
//   ③ 拔掉所有没被路径经过的格子 —— 剩下的才是房间；
//   ④ 定死三行：**第 1 行全普通战斗 / 第 9 行全宝箱 / 第 15 行全休息点**；
//   ⑤ 其余房间按权重掷：普通战斗 53% / 精英 8% / 休息 12% / 商店 5% / 未知 22%
//      （飞升 1 起精英 8→16、普通战斗 53→45。**恰好 6 条路径 ⇒ 每行最多 6 个房间**，与调研一致）；
//   ⑥ 掷的时候有四条硬约束（违反就重掷）：
//      · 精英与休息点不能出现在**第 6 层以下**（即前 5 层只能出战斗/事件/商店）；
//      · 精英 / 商店 / 休息点**不能与父节点同类**（不能两个休息点连在一条路上）；
//      · 一个房间若有 **≥2 条出路，这些目的地的类型必须互不相同**；
//      · 休息点不能出现在**第 14 层**（第 15 层整行已经是休息点，连着两个等于白送一条命）；
//   ⑦ 最上面追加 Boss 行，**第 15 行的每个休息点都通向它** —— 这就是「Boss 前固定有一个火堆」。
//
// 旧实现（本文件的历史版本）是「每行必须横向移动一格、撞墙反弹」—— 路径会互相穿过、
// 也不遵守「最近的 3 格」，长出来的图不像尖塔；而且曾经用 6 列，休息点被前 5 行限制砍掉一大半。
export const MAP_WIDTH = 7;      // 横向 7 个格子（尖塔是 7×15 的三角网格）
export const MAP_PATHS = 6;      // 拉 6 条路径 ⇒ 每行最多 6 个房间
export const ROOM_ROWS = 15;     // 15 行房间（第 16 行是 Boss）
export const TREASURE_ROW = 8;   // 0 起算 ⇒ 第 9 行全是宝箱
export const REST_ROW = 14;      // 0 起算 ⇒ 第 15 行全是休息点
export const NODES_PER_ACT = ROOM_ROWS;

/** 尖塔官方给出的地图节点权重（§4.2）。`elite` 会在高飞升下按倍率放大。 */
const NODE_WEIGHTS: readonly (readonly [NodeType, number])[] = [
  ['battle', 53], ['elite', 8], ['rest', 12], ['shop', 5], ['event', 22],
];

/** 这些类型既受楼层限制，也受「不能与父节点同类」的约束 */
const RESTRICTED: readonly NodeType[] = ['elite', 'shop', 'rest'];

/** 按楼层给出这一行允许掷的类型与权重（第 6 层以下没有精英与休息点） */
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
  /** 下一行可去的**列号**（升序） */
  next: number[];
}

export interface RunMap {
  act: number;
  /** rows[行][列] —— 每行长度恒为 MAP_WIDTH，空格是 null（保留站位，画线才对得齐） */
  rows: (MapNode | null)[][];
}

/**
 * 生成一层的房间骨架。
 *
 * 为什么每行都要补满 `MAP_WIDTH` 个位置（空位写 null）：
 * 界面是按列号定位的，若把一行压缩成「只有 3 个节点」的数组，同一个列号在不同行会落到不同的 x，
 * 连线就会歪成一团。补空位等于给地图一个固定网格，这正是尖塔地图看上去是「网格上的图」的原因。
 */
export function genActMap(act: number, rng: Rng, mods?: AscMods): RunMap {
  const m = mods ?? NO_ASC_MODS;
  const eliteMul = m.elite_freq > 0 ? 1 + m.elite_freq : 1;

  // ① 6 条路径：起点随机、前两条必须不同；每一步只能走到「上一行最近的 3 格」之一，且不许与已有路径交叉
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
    // 前两条路径的起点不能相同 —— 保证开局至少有两个不同入口（尖塔的硬性规则）
    if (p === 1) while (start === lanes[0]![0]) start = rng.int(0, MAP_WIDTH - 1);
    const lane = [start];
    for (let r = 0; r < ROOM_ROWS - 1; r++) {
      const cur = lane[r]!;
      // 候选 = 左上 / 正上 / 右上，按随机顺序试，挑第一条不与已有路径交叉的
      const cand = [cur - 1, cur, cur + 1].filter((c) => c >= 0 && c < MAP_WIDTH);
      for (let i = cand.length - 1; i > 0; i--) {           // 洗牌
        const j = rng.int(0, i);
        [cand[i], cand[j]] = [cand[j]!, cand[i]!];
      }
      const ok = cand.find((c) => !crossed(r, cur, c));
      lane.push(ok ?? cur);                                  // 极端情况下原地不动（永不为空）
    }
    lanes.push(lane);
  }

  // ② 路径扫过的格子 = 房间
  const rows: (MapNode | null)[][] = [];
  for (let r = 0; r < ROOM_ROWS; r++) rows.push(new Array(MAP_WIDTH).fill(null));
  for (let r = 0; r < ROOM_ROWS; r++) {
    for (const lane of lanes) rows[r]![lane[r]!] ??= { type: 'battle', next: [] };
  }

  // ③ 路径的每一跨 = 一条边（去重）
  for (let r = 0; r < ROOM_ROWS - 1; r++) {
    for (const lane of lanes) {
      const from = rows[r]![lane[r]!]!;
      const to = lane[r + 1]!;
      if (!from.next.includes(to)) from.next.push(to);
    }
  }
  for (const row of rows) for (const n of row) if (n) n.next.sort((a, b) => a - b);

  // ④ 上一步可能让某个房间「没有入口」—— 从下面一行最近的房间补一条，保证不会出现孤岛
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
  // ④b 出口超过 3 条的收敛到最近的 3 条（尖塔的约束：每个房间 1~3 条出口）
  for (let r = 0; r < ROOM_ROWS - 1; r++) {
    rows[r]!.forEach((n, c) => {
      if (!n || n.next.length <= 3) return;
      n.next = n.next.slice().sort((a, b) => Math.abs(a - c) - Math.abs(b - c)).slice(0, 3).sort((a, b) => a - b);
    });
  }

  // ⑤ 定死三行
  for (let r = 0; r < ROOM_ROWS; r++) {
    for (const n of rows[r]!) {
      if (!n) continue;
      if (r === 0) n.type = 'battle';                    // 第 1 行全是普通战斗（简单池）
      else if (r === TREASURE_ROW) n.type = 'treasure';  // 第 9 行全是宝箱
      else if (r === REST_ROW) n.type = 'rest';          // 第 15 行全是休息点
    }
  }

  // ⑥ 其余房间逐行掷类型。逐「父节点」处理，才能实现「同一父节点的目的地类型互不相同」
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
        if (done.has(c)) { taken.add(n.type); continue; }   // 已被别的父节点定过，只登记不重掷
        let t: NodeType = 'battle';
        for (let guard = 0; guard < 60; guard++) {
          t = rollFrom(pool, rng);
          // 约束 a：精英 / 商店 / 休息点不能与父节点同类（两个休息点不能连在一条路上）
          if (RESTRICTED.includes(t) && RESTRICTED.includes(parent.type) && t === parent.type) continue;
          // 约束 b：一个房间若有 ≥2 条出路，这些目的地的类型必须互不相同
          if (kids.length >= 2 && taken.has(t)) continue;
          break;
        }
        n.type = t;
        done.add(c);
        taken.add(t);
      }
    }
  }

  // ⑥b 修补：一个房间可能有**多个父节点**，上面按「先到先得」定下的类型可能被后来的父节点破坏
  //     （比如 A 是精英、B 也指向它，而 A 自己就是精英）。整体再扫几遍，直到没有违规为止。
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
            if (p.next.filter((c2) => rows[r]![c2]).length < 2) continue;   // 单出口不要求类型互异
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

  // ⑦ Boss 行：单独一行，居中一个节点，第 15 行每个房间都通向它
  //    （对应调研里的「第 16 层全部通向 Act Boss」+「Boss 前一层必定是休息点」）
  const bossRow: (MapNode | null)[] = new Array(MAP_WIDTH).fill(null);
  const bossCol = Math.floor(MAP_WIDTH / 2);
  bossRow[bossCol] = { type: 'boss', next: [] };
  for (const n of rows[ROOM_ROWS - 1]!) if (n) n.next = [bossCol];
  rows.push(bossRow);

  return { act, rows };
}

/** 当前行可以落脚的列（第一行或数据异常时给全部有房间的列，保证永远不会卡死） */
export function reachableCols(run: RunState): number[] {
  const map = run.maps[run.act - 1];
  if (!map) return [];
  const row = map.rows[run.nodeIndex];
  if (!row) return [];
  const all = row.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
  // STS2「羽翼之靴」：3 次机会无视路线（任意房间都可进）
  if (run.relics.includes('relic_winged_boots') && (run.flags?.wingedBoots ?? 0) > 0) return all;
  if (run.nodeIndex === 0 || run.fromCol < 0) return all;
  const prev = map.rows[run.nodeIndex - 1]?.[run.fromCol];
  if (!prev) return all;
  const cols = prev.next.filter((c) => c >= 0 && c < row.length && row[c]);
  return cols.length ? cols : all;
}

/** 玩家在地图上选定这一行要走的节点；不在可选范围内则拒绝 */
export function chooseNode(run: RunState, col: number): boolean {
  const reachable = reachableCols(run);
  if (!reachable.includes(col)) return false;
  // 羽翼之靴：走了原本不可达的房间就消耗一次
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

/** 当前节点之后紧邻的一行里有没有 Boss（模拟器用它决定要不要把药水留到最后） */
export function nextRowHasBoss(run: RunState): boolean {
  const map = run.maps[run.act - 1];
  if (!map) return false;
  return (map.rows[run.nodeIndex + 1] ?? []).some((n) => n?.type === 'boss');
}

// ─────────────── 局状态 ───────────────
export type RunPhase =
  | 'map'        // 等待玩家选择/进入下一个节点
  | 'battle'
  | 'reward'     // 战后三选一
  | 'rest'       // 休息点待选
  | 'event'      // 事件待选
  | 'shop'       // 商店
  | 'treasure'   // 宝箱已开（展示获得的遗物）
  | 'victory'
  | 'defeat';

export interface RunState {
  classId: string;
  seed: number;
  act: number;
  nodeIndex: number;
  /** 难度阶梯档位（0 = 无阶梯的基准难度） */
  ascension: number;
  /** 由 `ascension` 累加出来的实际修正值，战斗与地图都读它 */
  mods: AscMods;
  /** 三层各自的地图，createRun 时一次生成（同一种子完全可复现） */
  maps: RunMap[];
  /** 这一行选中的列；-1 = 还没选，等玩家点地图 */
  nodeCol: number;
  /** 上一行走过的列，用来算这一行的可达列 */
  fromCol: number;
  /** 玩家实际走过的节点（按顺序），用于地图高亮与战绩导出 */
  path: { act: number; row: number; col: number; type: NodeType }[];
  hp: number;
  maxHp: number;
  gold: number;
  deck: string[];
  /**
   * 已被升级的卡牌 —— **多重集**：升级了几张同名副本就有几个条目。
   *
   * 玩家反馈：「升级一张牌，但是把所有同名的牌都升级了」。
   * 原实现把它当成「这个 id 已升级」的集合（`upgraded.includes(id)`），
   * 于是 5 张「剑击」里升 1 张会连另外 4 张一起变「剑击+」。
   * 现在改成计数语义：`upgradedCount(run, id)` 张副本带 +，其余是原版。
   */
  upgraded: string[];
  /**
   * 最近一次「拾取时升级卡牌」类遗物/事件升级了哪些卡（卡 id）。
   * 只用于弹一次提示面板告诉玩家升了什么 —— 玩家反馈「残卷捡起并没有升级两张」，
   * 根因是效果本身没实现，其次是生效了也完全没有任何反馈。
   */
  lastUpgraded: string[];
  /**
   * 刚获得的遗物 id，供界面弹一次「获得遗物」的放大确认面板。
   * 玩家反馈「获得一个新物品，最好有个放大的弹窗让玩家明确知道得到了什么」——
   * 原来只在 `run.log` 里写一行，顶栏多一个小 chip，绝大多数人会直接错过。
   * 由 `afterNode()` 消费后立刻置回 null，保证只弹一次。
   */
  lastRelic: string | null;
  /**
   * 万宝囊（`grant_rare_card_choice`）挂起的三选一稀有卡。
   * 它和战后奖励的 `rewardChoices` 是两条独立通道：遗物可能在宝箱/事件里
   * 被拾取，那时并没有战斗奖励面板，所以要单独存一份让界面补弹一次。
   */
  pendingRareChoice: string[];
  /**
   * 拾取时挂起的「卡牌奖励」队列（v38）：每次一项 = 一组候选（玩家选 1 张加入牌组）。
   * 星系仪（5 次奖励）/ 玻璃眼（2 普 2 罕 1 稀）/ 失物盒（1 次奖励）/ 铅制镇纸（2 张无色选 1）
   * 等遗物都走这里 —— 它们在拾取时没有战斗奖励面板，必须挂起让界面补弹。
   */
  pendingCardRewards?: { choices: string[]; title?: string }[];
  /**
   * 卷轴箱（`card_pack_choice`）：若干「卡牌包」，每包 N 张，玩家选 1 包整包拿走（v154）。
   * 与 `pendingCardRewards`（每次选 1 张）不同，这里是「包」的粒度，一选就是一组。
   */
  pendingPacks?: { packs: string[][] } | null;
  /**
   * 持久附魔（v42）：按卡牌 id 记录，一名卡牌 id 可以有多个条目 = 多张同名副本各自附魔。
   * 战斗构建时挂到 CardInstance.enchant 上（sharp=攻击加伤 / nimble=格挡加格挡）。
   */
  enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[];
  relics: string[];
  /** 药水背包（只存 id，数量受 potionSlots 限制；使用后移除） */
  potions: string[];
  /** 药水槽位上限（遗物可提升） */
  potionSlots: number;
  /** 药水槽满时待玩家决定替换/丢弃的新药水（界面弹替换面板） */
  pendingPotion?: { id: string } | null;
  /** v171：遗物/事件刚获得的卡牌（界面弹「获得卡牌」提示） */
  lastGainedCards?: string[];
  /** v85：最近一次「变化卡牌」的结果（用于界面弹窗展示） */
  lastTransformed?: { from: string; to: string }[];
  /** v70：待展示「获得遗物」弹窗的委托队列（巨大扭蛋等一次给多件时逐个弹） */
  pendingRelicShow?: string[];
  /** v69：事件触发战斗的待结算数据（enemyIds + 胜负效果 + 结果文案） */
  pendingEventBattle?: {
    enemyIds: string[];
    onWin?: { op: string; [k: string]: unknown }[];
    onLose?: { op: string; [k: string]: unknown }[];
    text?: string;
  } | null;
  /** 下一场战斗掉落药水的概率（未掉则累加，掉落后重置为基础值） */
  potionDropChance: number;
  /** 金卡保底偏移量（百分点）：每次不含金卡的卡牌奖励 +1，出金卡则重置；见 balance.card_rewards.rare_offset */
  rareOffset: number;
  phase: RunPhase;
  /** 待处理的奖励候选（三选一） */
  rewardChoices: string[];
  /** 当前节点类型（进入时确定） */
  currentType: NodeType | null;
  /**
   * 当前事件节点抽到的事件 id。
   * 事件是进入节点时用 RNG 现场抽的，不记下来的话「存档 → 刷新 → 继续」会变成另一个事件。
   * 由 `advanceNode()` 在离开节点时清空。
   */
  eventId: string | null;
  /** 商店货架 */
  shop: ShopItem[];
  /** 已用过的删卡价格（每次 +25） */
  cardRemovalCost: number;
  /** 日志（给 UI 展示） */
  log: string[];
  /** 统计 */
  battlesWon: number;
  elitesWon: number;
  floorsCleared: number;
  /** 「不屈战魂」是否已用掉（每局 1 次） */
  reviveUsed: boolean;
  /**
   * 下一场战斗开始时玩家先受到的伤害（事件「天雷·引雷入体」用）。
   * 战斗开始时结算并清零；战斗外不生效。
   */
  pendingBattleStartDamage: number;
  /**
   * Boss 战后待玩家挑选的「先古遗物」候选（2~3 件里选 1 件）。
   * 玩家反馈：每一层的先古遗物以前是**直接发放**的，没有选择余地；
   * 现在 Boss 战把候选放进这里，由 `takeRelicChoice()` 结算。
   */
  relicChoices: string[];
  /** 最近一场战斗掉落的药水（奖励界面要弹出来告诉玩家拿到了什么，展示后清空） */
  lastPotion: string | null;
  /**
   * 本局已经遇过的事件 id —— 玩家反馈「连续遇到同一个事件三次」，
   * 抽事件时优先避开见过的；本层刷完再重置（否则后面只能重复）。
   */
  seenEvents: string[];
  /** 最近一次加入卡组的卡（事件/奖励要弹「获得卡牌」面板让玩家看清是什么） */
  lastCardGained: string | null;
  /** 本局累计加入卡组的张数（STS2 计数类遗物用，如五轮书每 5 张回血） */
  cardAddedCount: number;
  /** 遗物用的一次性计数器（羽翼之靴次数等） */
  flags?: Record<string, number>;
  /** 「钱袋」是否因在商店花过金币而永久失效 */
  moneyPouchSpent: boolean;
  /**
   * 待玩家从卡组中选择处理的牌（null = 无待办）。
   * 事件与商店里的「删除一张牌」都由玩家自己挑，而不是自动删诅咒/打击。
   * `duplicate` = 「复制一张牌」交给玩家自选；`upgrade` = 休息点「参悟功法」也让玩家自选。
   */
  pendingChoice: {
    kind: 'remove' | 'duplicate' | 'upgrade' | 'enchant';
    count: number;
    filter?: string;
    /** v86：选牌附魔参数 */
    enchantType?: string;
    enchantValue?: number;
  } | null;
}

/** 这张牌能否被「删卡」类效果选中 */
export function canRemoveCard(data: GameData, id: string, filter?: string): boolean {
  const def = data.cards.get(id);
  if (!def) return false;
  if (!filter) return true;
  if (filter === 'curse') return def.type === 'curse';
  return def.type === filter;
}

/** 当前可被选中的卡组下标（用于界面渲染可点选的卡） */
export function removableIndexes(data: GameData, run: RunState, filter?: string): number[] {
  const out: number[] = [];
  run.deck.forEach((id, i) => { if (canRemoveCard(data, id, filter)) out.push(i); });
  return out;
}

/** 卡组里某个卡 id 的总张数 */
export function deckCount(run: RunState, id: string): number {
  let n = 0;
  for (const x of run.deck) if (x === id) n++;
  return n;
}

/** 某个卡 id 里已经升级的副本数（`upgraded` 是多重集，同名副本各占一个条目） */
export function upgradedCount(run: RunState, id: string): number {
  let n = 0;
  for (const x of run.upgraded) if (x === id) n++;
  return n;
}

/**
 * 还能不能再升级这张牌。
 * 诅咒与状态牌**不能升级**（玩家反馈「诅咒牌怎么会能升级呢」）：
 * 它们没有可升级的数值，升级后只会变成一张「+」的空壳。
 */
export function canUpgradeCard(data: GameData, run: RunState, id: string): boolean {
  const def = data.cards.get(id);
  if (!def) return false;
  if (def.type === 'curse' || def.type === 'status') return false;
  if (def.type === 'minion') return false; // v94：随从牌不能升级
  if (def.unplayable || !def.upgrade) return false;
  return upgradedCount(run, id) < deckCount(run, id);
}

/**
 * 把卡组展开成「逐张」的列表：同名牌里前 `upgradedCount(id)` 张算已升级。
 * 战斗、卡组面板、删卡面板都用它，保证三处看到的「哪几张是 +」完全一致。
 */
export function deckEntries(run: RunState): { id: string; upgraded: boolean }[] {
  const left = new Map<string, number>();
  for (const id of run.upgraded) left.set(id, (left.get(id) ?? 0) + 1);
  return run.deck.map((id) => {
    const n = left.get(id) ?? 0;
    if (n > 0) { left.set(id, n - 1); return { id, upgraded: true }; }
    return { id, upgraded: false };
  });
}

export interface ShopItem {
  kind: 'card' | 'relic' | 'removal' | 'potion';
  id: string;            // 卡 id / 遗物 id / 'removal'
  price: number;
  /** 折扣前原价（v131）：买到会员卡/信使后按新折扣立刻重算未售商品价格 */
  basePrice?: number;
  /** v208：商店随机 1 张职业牌半价特惠 */
  onSale?: boolean;
  /** 半价特惠前的原价（用于展示划线原价，restock 时还原） */
  saleBasePrice?: number;
  sold: boolean;
}

export interface RunOptions {
  classId: string;
  seed: number;
  rng: Rng;
  /** 难度阶梯档位（0~max_level，缺省 0） */
  ascension?: number;
}

// ─────────────── 创建与推进 ───────────────
export function createRun(data: GameData, opts: RunOptions): RunState {
  const cfg = data.balance.player;
  const ascension = Math.max(0, Math.min(maxAscLevel(data), opts.ascension ?? 0));
  const mods = resolveAscension(data, ascension);
  const startDeck = cfg.starting_deck_by_class[opts.classId] as Record<string, number>;
  const deck = Object.entries(startDeck).flatMap(([id, n]) => Array(n).fill(id) as string[]);
  // 难度 10 档：开局塞一张不可移除的诅咒
  for (let i = 0; i < mods.start_curse; i++) deck.push(ASCENSION_CURSE_ID);
  const maxHp = Math.max(1, Math.round(cfg.starting_hp * (1 + mods.start_hp_pct)));
  // 起始遗物可以是单个 id，也可以是 id 数组（魔修同时带「血魔印」与「残破护符」）
  const relicCfg = (cfg.starting_relic_by_class ?? {})[opts.classId] ?? cfg.starting_relic;
  const relicIds = (Array.isArray(relicCfg) ? relicCfg : [relicCfg]).filter(Boolean) as string[];
  const run: RunState = {
    classId: opts.classId,
    seed: opts.seed,
    act: 1,
    nodeIndex: 0,
    ascension,
    mods,
    maps: [1, 2, 3].map((a) => genActMap(a, opts.rng, mods)),
    nodeCol: -1,
    fromCol: -1,
    path: [],
    hp: maxHp,
    maxHp,
    gold: cfg.starting_gold,
    deck,
    upgraded: [],
    lastUpgraded: [],
    lastRelic: null,
    pendingRareChoice: [],
    pendingCardRewards: [],
    pendingPacks: null,
    enchants: [],
    relics: [...relicIds],
    potions: [],
    potionSlots: Math.max(0, ((cfg.potion_slots as number) ?? 3) + (mods.potion_slots ?? 0)
      + relicIds.reduce((n, id) => n + (((data.relics.get(id) as unknown as { extra_potion_slots?: number })?.extra_potion_slots) ?? 0), 0)),
    potionDropChance: (data.balance.potions?.drop_chance_base as number) ?? 40,
    rareOffset: -(((data.balance.card_rewards?.rare_offset as any)?.start_minus as number) ?? 5),
    phase: 'map',
    rewardChoices: [],
    currentType: null,
    eventId: null,
    shop: [],
    cardRemovalCost: Math.round(((data.balance.shop?.prices?.card_removal_start as number) ?? 75) * (1 + (mods.shop_removal_pct ?? 0))),
    log: [`出发：${opts.classId} · 生命 ${cfg.starting_hp} · 卡组 ${deck.length} 张`],
    battlesWon: 0,
    elitesWon: 0,
    floorsCleared: 0,
    reviveUsed: false,
    pendingBattleStartDamage: 0,
    relicChoices: [],
    lastPotion: null,
    seenEvents: [],
    lastCardGained: null,
    cardAddedCount: 0,
    flags: {},
    moneyPouchSpent: false,
    pendingChoice: null,
  };
  // 第一层开局也有先古遗物（玩家反馈）：
  // 之前只在 Boss 战后给候选，开局是直接发起始遗物 —— 现在开局同样从先古遗物池里抽 2 件，
  // 由界面在选完职业后弹出选择（存档续玩时若还没选也会补弹）。
  run.relicChoices = rollRelicChoices(data, run, opts.rng, 3);
  return run;
}

// ─────────────── 局外遗物效果（run 层）───────────────
/** 局外遗物被动的合并视图（不缓存：只在金币/药水/商店/奖励等少量入口读取） */
function runPassives(data: GameData, run: RunState): RelicPassives {
  return collectRelicPassives(data, run.relics);
}

/**
 * 获得金币的**唯一入口**：圆顶礼帽 +25% / 灵体外质禁金币都在这里生效。
 * 之前的实现是在每处 `run.gold += n` 上打补丁，漏一处就少一次倍率。
 * 返回实际到账金额。
 */
export function gainGold(data: GameData, run: RunState, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const P = runPassives(data, run);
  if (P.no_gold) {
    run.log.push(`遗物效果：无法获得金币（${amount}）`);
    return 0;
  }
  const gained = Math.floor(amount * (P.gold_mul ?? 1) * (1 + (run.mods.gold_pct ?? 0)));
  run.gold += gained;
  // 火龙果（Dragon Fruit）：每获得金币，最大生命 +N
  const goldToHp = Number(P.gold_to_maxhp ?? 0);
  if (goldToHp > 0 && gained > 0) {
    run.maxHp += goldToHp;
    run.hp += goldToHp;
  }
  return gained;
}

/** 局外条件（与战斗内 relicConditionOk 分开：这里的判据全部基于 RunState） */
function runConditionOk(data: GameData, run: RunState, cond: Record<string, any> | undefined): boolean {
  if (!cond?.type) return true;
  switch (cond.type) {
    case 'hp_below_pct':
      return run.hp * 100 <= run.maxHp * (cond.value ?? 50);
    case 'hp_at_least_pct':
      return run.hp * 100 >= run.maxHp * (cond.value ?? 50);
    case 'enemy_is_elite':
      return run.currentType === 'elite';
    case 'enemy_is_elite_or_boss':
      return run.currentType === 'elite' || run.currentType === 'boss';
    case 'enemy_is_boss':
      return run.currentType === 'boss';
    case 'enemy_is_normal':
      return run.currentType === 'battle';
    case 'battle_count_mod':
      return run.battlesWon > 0 && run.battlesWon % (cond.value ?? 1) === 0;
    case 'elite_count_mod':
      return run.elitesWon > 0 && run.elitesWon % (cond.value ?? 1) === 0;
    case 'floor_mod':
      return run.floorsCleared > 0 && run.floorsCleared % (cond.value ?? 1) === 0;
    case 'act_at_least':
      return run.act >= (cond.value ?? 1);
    case 'act_number':
      return run.act === (cond.value ?? 1);
    case 'no_damage_taken':
      return run.flags?.lastBattleTookDamage !== true;
    case 'all':
      // 组合条件：{type:'all', of:[cond1, cond2, ...]}
      return ((cond.of as Record<string, any>[] | undefined) ?? []).every((c) => runConditionOk(data, run, c));
    case 'any':
      return ((cond.of as Record<string, any>[] | undefined) ?? []).some((c) => runConditionOk(data, run, c));
    case 'has_relic':
      return run.relics.includes(String(cond.id ?? ''));
    case 'gold_at_least':
      return run.gold >= (cond.value ?? 0);
    default:
      return true;
  }
}

/**
 * 执行一条「局外」遗物效果（拾取时 / 战斗胜利 / 进入商店 / 爬楼 / 休息 都走这里）。
 * 返回是否产生了可见结果（用于日志）。
 */
function applyRelicRunEffect(
  data: GameData, run: RunState, rng: Rng, e: { op: string; [k: string]: unknown }, relic: RelicDef,
): boolean {
  const num = (k: string, dflt = 0): number => (typeof e[k] === 'number' ? (e[k] as number) : dflt);
  switch (e.op) {
    case 'heal': {
      const before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + num('amount'));
      if (run.hp > before) run.log.push(`遗物「${relic.zh}」回复 ${run.hp - before} 点生命`);
      return run.hp > before;
    }
    case 'gain_gold': {
      const gained = gainGold(data, run, num('amount'));
      if (gained > 0) run.log.push(`遗物「${relic.zh}」获得 ${gained} 金币`);
      return gained > 0;
    }
    case 'max_hp': {
      const a = num('amount');
      run.maxHp += a;
      if (a > 0) run.hp += a;
      // v81：最大生命下降时，当前生命必须一起 clamp（否则会出现 90/74 这种非法状态）
      run.hp = Math.min(run.hp, run.maxHp);
      run.log.push(`遗物「${relic.zh}」最大生命 ${a >= 0 ? '+' : ''}${a}`);
      return true;
    }
    case 'lose_hp': {
      const a = num('amount');
      run.hp = Math.max(1, run.hp - a);
      run.log.push(`遗物「${relic.zh}」失去 ${a} 点生命`);
      return true;
    }
    case 'heal_pct': {
      const pct = num('pct', 10);
      const before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + Math.ceil(run.maxHp * pct / 100));
      run.log.push(`遗物「${relic.zh}」回复 ${run.hp - before} 点生命（${pct}%）`);
      return run.hp > before;
    }
    case 'potion_slots': {
      const a = num('amount', 1);
      run.potionSlots += a;
      run.log.push(`药水栏 +${a}（现 ${run.potionSlots} 个）`);
      return true;
    }
    case 'grant_potion': {
      const n = Math.max(1, num('count', 1));
      let got = 0;
      for (let i = 0; i < n; i++) {
        const p = rollPotionDef(data, run, rng, e.rarity as string | undefined);
        if (p) {
          got++;
          if (!run.pendingPotion) run.pendingPotion = { id: p.id };
          run.lastPotion = p.id;
          run.log.push(`遗物「${relic.zh}」：待拾取药水「${p.zh}」`);
        }
      }
      return got > 0;
    }
    case 'grant_specific_potion': {
      // 石化蟾蜍（石肤药水）/ 涅奥的牺牲（龙涎香）：给指定药水
      const id = String(e.potion_id ?? '');
      const def = data.potions.get(id);
      if (!def) return false;
      if (runPassives(data, run).no_potion) {
        run.log.push('添水：无法获得药水');
        return false;
      }
      if (run.potions.length >= run.potionSlots) return false;
      run.potions.push(id);
      run.log.push(`遗物「${relic.zh}」获得药水「${def.zh}」`);
      return true;
    }
    case 'fill_potions': {
      // 娇嫩蕨草：用随机药水填满所有空药水栏位
      let got = 0;
      while (run.potions.length < run.potionSlots) {
        if (!grantPotion(data, run, rng)) break;
        got++;
      }
      if (got) run.log.push(`遗物「${relic.zh}」填入了 ${got} 瓶随机药水`);
      return got > 0;
    }
    case 'grant_relic': {
      const n = Math.max(1, num('count', 1));
      let got = 0;
      for (let i = 0; i < n; i++) {
        // v77：涅奥骨骰等「获得 N 件随机涅奥遗物」支持按先古组抽取
        const r = e.ancient_groups
          ? grantRelicFromAncientGroups(data, run, rng, e.ancient_groups as string[])
          : grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (r) { got++; run.log.push(`遗物「${relic.zh}」额外获得遗物「${r.zh}」`); }
      }
      return got > 0;
    }
    case 'grant_wax_relics': {
      // 玩具盒：一次获得 N 件「蜡制遗物」，每 3 场战斗融化最左一件
      const n = Math.max(1, num('count', 4));
      run.flags = run.flags ?? {};
      const wax = (run.flags.waxRelicIds as string[] | undefined) ?? [];
      let got = 0;
      for (let i = 0; i < n; i++) {
        const r = grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (r) { got++; wax.push(r.id); run.log.push(`遗物「${relic.zh}」：蜡制遗物「${r.zh}」`); }
      }
      run.flags.waxRelicIds = wax;
      return got > 0;
    }
    case 'add_random_curse': {
      const curses = [...data.cards.values()].filter((c) => c.type === 'curse');
      if (!curses.length) return false;
      const n = Math.max(1, num('count', 1));
      for (let i = 0; i < n; i++) {
        const pick = rng.pick(curses);
        addCardToRunDeck(data, run, pick.id);
        run.log.push(`遗物「${relic.zh}」：加入诅咒「${pick.zh}」`);
      }
      return true;
    }
    case 'add_card': {
      let id = String(e.card_id ?? '');
      // 巨大扭蛋：按当前职业取「基础打击 / 基础防御」（原版各职业各一张）
      if (!id && (e.basic_attack || e.basic_defense)) {
        const tag = e.basic_attack ? 'strike' : 'defense';
        const pick = [...data.cards.values()].find(
          (c) => c.class === run.classId && c.rarity === 'basic' && c.tags?.includes(tag),
        );
        if (pick) id = pick.id;
      }
      if (!id) return false;
      const ok = addCardToRunDeck(data, run, id);
      if (ok) run.log.push(`遗物「${relic.zh}」：加入「${cardLabel(data, id)}」`);
      return ok;
    }
    case 'add_random_card': {
      const n = num('count', 1);
      const rarity = String(e.rarity ?? 'common');
      const type = e.type as string | undefined;
      // 随从牌不进遗物/事件随机池（用户口径：随从只能靠战斗奖励/商店获得）
      const pool = cardPoolOf(data, run, 'class').filter(
        (c) => c.rarity === rarity && (!type || c.type === type),
      );
      if (!pool.length) return false;
      for (let i = 0; i < n; i++) {
        const pick = rng.pick(pool);
        addCardToRunDeck(data, run, pick.id);
        run.lastGainedCards = [...(run.lastGainedCards ?? []), pick.id];
        run.log.push(`遗物「${relic.zh}」：随机加入「${pick.zh}」`);
      }
      return true;
    }
    case 'add_specific_card': {
      // 从给定牌池随机抽 N 张加入牌组（STS2「随机获得某类牌」）
      const ids = (e.card_ids as string[] | undefined) ?? [];
      if (!ids.length) return false;
      const n = num('count', 1);
      for (let i = 0; i < n; i++) {
        const id = ids[rng.int(0, ids.length - 1)]!;
        addCardToRunDeck(data, run, id);
        run.lastGainedCards = [...(run.lastGainedCards ?? []), id];
        run.log.push(`遗物「${relic.zh}」：加入「${cardLabel(data, id)}」`);
      }
      return true;
    }
    case 'upgrade_random_cards': {
      const ups = upgradeRandomCards(data, run, rng, num('count', 1));
      run.lastUpgraded = ups;
      if (ups.length) run.log.push(`遗物「${relic.zh}」随机升级 ${ups.length} 张卡`);
      return ups.length > 0;
    }
    case 'enchant_random': {
      // 羽翼护符 / 亮片 / 华美发束：给牌组中的卡牌挂「持久附魔」，战斗构建时生效
      const n = Math.max(1, num('count', 1));
      const ENCHANT_TYPES = ['sharp', 'nimble', 'swift', 'glam', 'replay', 'slither', 'perfect_fit', 'vigorous', 'steady'];
      // v172：数据里附魔类型在 `enchant`、作用范围在 `card_type`（旧代码读 `type`/`scope`，导致扭曲锤子挂错附魔）
      const typeKey = ENCHANT_TYPES.includes(String(e.enchant)) ? String(e.enchant)
        : (ENCHANT_TYPES.includes(String(e.type)) ? String(e.type) : 'nimble');
      const type = typeKey as 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady';
      const value = num('value', 2);
      const scope = (e.card_type ?? e.scope) as string | undefined;
      const enchants = (run.enchants = run.enchants ?? []);
      const ids = [...new Set(run.deck)].filter((id) => {
        const d = data.cards.get(id);
        if (!d) return false;
        if (scope && scope !== 'any') return d.type === scope;
        return true;
      });
      let got = 0;
      for (let i = 0; i < n && ids.length; i++) {
        const avail = ids.filter((id) => {
          const total = run.deck.filter((x) => x === id).length;
          const done = enchants.filter((x) => x.id === id).length;
          return done < total;
        });
        if (!avail.length) break;
        const id = rng.pick(avail);
        enchants.push({ id, type, value });
        got++;
        run.log.push(`遗物「${relic.zh}」：「${cardLabel(data, id)}」获得附魔「${type === 'sharp' ? '锋利' : '伶俐'} ${value}」`);
      }
      return got > 0;
    }
    case 'grant_specific_relic': {
      // v86：获得指定遗物（事件「菲涅耳透镜」「大蘑菇」等）
      const id = String(e.relic_id ?? '');
      const relic = data.relics.get(id);
      if (!relic) return false;
      addRelic(data, run, rng, relic, { force: true });
      run.log.push(`获得遗物「${relic.zh}」`);
      return true;
    }
    case 'enchant_choose': {
      // v86：选择一张牌附魔（木雕·蛇 / 人形洞穴 / 时间之石 / 自助书 / 水漫缮写室）
      run.pendingChoice = {
        kind: 'enchant',
        count: Math.max(1, num('count', 1)),
        filter: (e.filter as string | undefined) ?? undefined,
        enchantType: String(e.enchant_type ?? 'sharp'),
        enchantValue: num('value', 2),
      };
      return true;
    }
    case 'transform_to_card': {
      // v86：把指定范围的随机牌变化为指定牌（木雕·鸟 → 啄击）
      const cardId = String(e.card_id ?? '');
      const def = data.cards.get(cardId);
      if (!def) return false;
      const onlyBasic = e.scope === 'basic';
      const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
        if (!onlyBasic) return true;
        return data.cards.get(id)?.rarity === 'basic';
      });
      if (!targets.length) return false;
      const pick = targets[rng.int(0, targets.length - 1)]!;
      const oldId = run.deck[pick.i]!;
      run.deck[pick.i] = cardId;
      const up = run.upgraded.indexOf(oldId);
      if (up >= 0) run.upgraded[up] = cardId;
      run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
      return true;
    }
    case 'upgrade_starter_relics': {
      const replaced = upgradeStarterRelics(run);
      if (replaced) run.log.push(`欧洛巴斯之触：${replaced} 件初始遗物被替换为先古版本`);
      else notes.push('没有可替换的初始遗物');
      return replaced > 0;
    }
    case 'future_rewards_enchant': {
      // 亮片：之后的所有卡牌奖励都附魔指定附魔（官方「华彩」）
      run.flags = run.flags ?? {};
      run.flags.rewardEnchant = String(e.type ?? 'glam');
      run.log.push(`之后的卡牌奖励将附魔「${run.flags.rewardEnchant}」`);
      return true;
    }
    case 'glam_first_reward': {
      // 华美发束：第一次卡牌奖励全部附魔华彩
      run.flags = run.flags ?? {};
      run.flags.glamFirstReward = true;
      return true;
    }
    case 'clear_gold': {
      const before = run.gold;
      run.gold = 0;
      run.log.push(`遗物「${relic.zh}」：失去全部金币（${before}）`);
      return before > 0;
    }
    case 'upgrade_cards_with_tag': {
      // 涅奥的护符：升级 1 张「打击」与 1 张「防御」（按 tag 找）
      const tag = String(e.tag ?? 'strike');
      const n = Math.max(1, num('count', 1));
      const ups: string[] = [];
      for (let i = 0; i < n; i++) {
        const candidates = [...new Set(run.deck)].filter(
          (id) => data.cards.get(id)?.tags?.includes(tag) && canUpgradeCard(data, run, id),
        );
        if (!candidates.length) break;
        const pick = rng.pick(candidates);
        run.upgraded.push(pick);
        ups.push(pick);
      }
      run.lastUpgraded = [...(run.lastUpgraded ?? []), ...ups];
      if (ups.length) run.log.push(`遗物「${relic.zh}」升级 ${ups.length} 张带「${tag}」的牌`);
      return ups.length > 0;
    }
    case 'duplicate_card': {
      run.pendingChoice = { kind: 'duplicate', count: Math.max(1, num('count', 1)) };
      run.log.push(`遗物「${relic.zh}」：请选择要复制的牌`);
      return true;
    }
    case 'upgrade_card_choose': {
      run.pendingChoice = { kind: 'upgrade', count: Math.max(1, num('count', 1)) };
      run.log.push(`遗物「${relic.zh}」：请选择要升级的牌`);
      return true;
    }
    case 'remove_cards': {
      run.pendingChoice = { kind: 'remove', count: num('count', 1) };
      run.log.push(`遗物「${relic.zh}」：请选择要移除的 ${num('count', 1)} 张牌`);
      return true;
    }
    case 'transform_cards': {
      const n = num('count', 1);
      const onlyBasic = e.scope === 'basic';
      const candidatePool = [...data.cards.values()].filter(
        (c) => c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse',
      );
      const targets = run.deck
        .map((id, i) => ({ id, i }))
        .filter(({ id }) => {
          if (!onlyBasic) return true;
          const d = data.cards.get(id);
          return d?.rarity === 'basic';
        });
      for (let i = 0; i < n && targets.length && candidatePool.length; i++) {
        const pick = targets.splice(rng.int(0, targets.length - 1), 1)[0]!;
        const oldId = run.deck[pick.i]!;
        const newId = candidatePool[rng.int(0, candidatePool.length - 1)]!.id;
        run.deck[pick.i] = newId;
        if (e.upgrade && canUpgradeCard(data, run, newId)) run.upgraded.push(newId);
        run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];
        run.log.push(`变化：${data.cards.get(oldId)?.zh ?? oldId} → ${data.cards.get(newId)?.zh ?? newId}`);
      }
      return true;
    }
    case 'remove_self_relic': {
      // 石之剑：达成条件后自身「变化」为另一件遗物（这里用移除自身 + 发一件随机遗物近似）
      const i = run.relics.indexOf(relic.id);
      if (i >= 0) {
        run.relics.splice(i, 1);
        run.log.push(`遗物「${relic.zh}」发生变化`);
        return true;
      }
      return false;
    }
    case 'grant_rare_card_choice': {
      run.pendingRareChoice = rollRareChoice(data, run, rng, num('count', 3));
      return true;
    }
    case 'card_reward_pick': {
      // 星系仪 / 玻璃眼 / 失物盒 / 铅制镇纸 等：挂起 N 次「三选一卡牌奖励」，由界面补弹
      const kinds = (e.kinds as string[] | undefined) ?? [String(e.kind ?? 'any')];
      const choices = typeof e.choices === 'number' ? e.choices : 3;
      queueCardRewards(data, run, rng, kinds, (e.title as string | undefined) ?? undefined, choices, false, true);
      run.log.push(`遗物「${relic.zh}」：获得 ${kinds.length} 次卡牌奖励待选择`);
      return true;
    }
    case 'card_pack_choice': {
      // 卷轴箱：生成 N 个「卡牌包」，每包 size 张（默认 2 包 × 3 张，只出本职业牌），
      // 玩家选一包，整包加入牌组（官方：从 2 个卡牌包中选择 1 包加入牌组）
      const packs = Math.max(2, num('packs', 2));
      const size = Math.max(1, num('size', 3));
      const classOnly = e.class_only !== false;
      const out: string[][] = [];
      const used = new Set<string>();
      for (let pi = 0; pi < packs; pi++) {
        // 每包先掷一次稀有度（rarity 权重来自 card_rewards，rare 额外 ×2 让金卡包有机会出现）
        // 用户口径：卷轴箱只出白色/蓝色牌，不出现金卡
        const packRarity = rng.int(1, 97) <= 60 ? 'common' : 'uncommon';
        const cand = rollCardRewardChoices(data, run, rng, packRarity, size * 3, classOnly).filter((id) => !used.has(id));
        const pack: string[] = [];
        for (const id of cand) {
          if (pack.length >= size) break;
          pack.push(id);
          used.add(id);
        }
        if (pack.length) out.push(pack);
      }
      run.pendingPacks = { packs: out };
      run.log.push(`遗物「${relic.zh}」：待从 ${out.length} 包（每包 ${size} 张）中选 1 包`);
      return true;
    }
    case 'extra_card_reward': {
      // 白星 / 转经轮 / 玻璃眼：战斗奖励额外多 N 张候选（在 finishBattle 里消费）
      run.flags = run.flags ?? {};
      const n = num('count', 2);
      run.flags.extraRewardCount = Number(run.flags.extraRewardCount ?? 0) + n;
      // 可选：只加某一类型的牌（吃不完的糖：额外 1 张能力牌）
      if (e.type) run.flags.extraRewardType = String(e.type);
      run.log.push(`遗物「${relic.zh}」：额外 ${n} 张卡牌奖励`);
      return true;
    }
    case 'upgrade_next_reward': {
      run.flags = run.flags ?? {};
      run.flags.rewardUpgrade = true;
      return true;
    }
    case 'gain_energy':
    case 'block':
      // 局外没有能量/格挡概念
      return false;
    default:
      run.log.push(`遗物「${relic.zh}」：局外效果 ${e.op} 未处理`);
      return false;
  }
}

/**
 * 局外（跨战斗）遗物触发。这些效果直接作用于 RunState，走的不是 BattleState 那套总线。
 * when 取值：'pick_up' | 'combat_win' | 'shop_enter' | 'floor_climb' | 'rest' | 'card_added'
 * 支持 extra_triggers（一件遗物多个时机）与 runConditionOk 条件。
 */
function applyRelicOutOfCombat(
  data: GameData, run: RunState, when: string, rngIn?: Rng,
): void {
  const rng = rngIn ?? new Rng(
    (run.seed ^ (run.battlesWon * 7919) ^ (run.floorsCleared * 104729) ^ run.relics.length) >>> 0,
  );
  // STS2 计数类遗物：卡牌加入卡组时
  if (when === 'card_added') {
    const n = run.cardAddedCount ?? 0;
    if (run.relics.includes('relic_book_of_five_rings') && n % 5 === 0) {
      run.hp = Math.min(run.maxHp, run.hp + 20);
      run.log.push('遗物「五轮书」：每加入 5 张牌，回复 20 点生命');
    }
    if (run.relics.includes('relic_lucky_fysh')) {
      gainGold(data, run, 15);
    }
    if (run.relics.includes('relic_darkstone_periapt') && run.lastCardGained && data.cards.get(run.lastCardGained)?.type === 'curse') {
      run.maxHp += 6;
      run.hp += 6;
      run.log.push('遗物「黑石护符」：获得诅咒，最大生命 +6');
    }
    return;
  }
  for (const relicId of run.relics) {
    const relic = data.relics.get(relicId);
    if (!relic) continue;
    // 钱袋 / 巨口储蓄罐：一旦在商店花过金币就永久失效
    if ((relicId === 'relic_money_pouch' || relicId === 'relic_maw_bank') && run.moneyPouchSpent) continue;
    if (relic.trigger === when && runConditionOk(data, run, relic.condition as Record<string, any> | undefined)) {
      // once_per_run：整局只触发一次（如旺购神秘券）
      if (relic.once_per_run) {
        run.flags = run.flags ?? {};
        const key = `__onceRelic:${relicId}`;
        if (!run.flags[key]) {
          run.flags[key] = true;
          for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
        }
      } else {
        for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
      }
    }
    // 额外触发时机
    for (const ex of relic.extra_triggers ?? []) {
      if (ex.trigger !== when) continue;
      if (!runConditionOk(data, run, ex.condition as Record<string, any> | undefined)) continue;
      for (const e of ex.effects) applyRelicRunEffect(data, run, rng, e, relic);
    }
  }
}

/** 取当前应进入的节点类型；还没选路（nodeCol<0）或全部通关后返回 null */
export function peekNode(run: RunState): NodeType | null {
  if (run.nodeCol < 0) return null;
  const map = run.maps[run.act - 1];
  if (!map) return null;
  return map.rows[run.nodeIndex]?.[run.nodeCol]?.type ?? null;
}

/** 进入当前节点（设置 phase）。必须先 chooseNode 选好这一行 */
export function enterNode(data: GameData, run: RunState, rng: Rng): NodeType | null {
  const type = peekNode(run);
  if (type === null) return null;
  run.currentType = type;
  run.path.push({ act: run.act, row: run.nodeIndex, col: run.nodeCol, type });
  switch (type) {
    case 'battle':
    case 'elite':
    case 'boss':
      run.phase = 'battle';
      break;
    case 'rest':
      run.phase = 'rest';
      // 微型帐篷：休息点可做任意数量选项 → 记录本休息点已做过的选项
      run.flags = run.flags ?? {};
      run.flags.restHealDone = false;
      run.flags.restUpgradeDone = false;
      run.flags.restCookDone = false;
      break;
    case 'event': {
      // 进入「?」房间时（活动星图：进入 ? 房间回复 5 点生命）
      applyRelicOutOfCombat(data, run, 'event_enter', rng);
      // STS2「问号房间」：事件节点不再是固定事件，而是随机出 事件/战斗/宝箱/商店
      // 佛珠手链：? 房间不再遭遇常规战斗
      const noCombat = run.relics.includes('relic_juzu_bracelet');
      const roll = rng.int(1, 100);
      let pick: 'event' | 'battle' | 'treasure' | 'shop' = 'event';
      if (roll <= 50) pick = 'event';
      else if (roll <= 75) pick = noCombat ? 'event' : 'battle';
      else if (roll <= 90) pick = 'treasure';
      else pick = 'shop';
      if (pick === 'battle') {
        run.currentType = 'battle';
        run.phase = 'battle';
      } else if (pick === 'treasure') {
        // 问号房间抽到宝箱：以前只改 phase、没有发任何遗物（用户实测「treasure 无效果」）
        openTreasure(data, run, rng);
        run.phase = 'treasure';
      } else if (pick === 'shop') {
        run.shop = buildShop(data, run, rng);
        run.phase = 'shop';
        applyRelicOutOfCombat(data, run, 'shop_enter');
        awardLordsParasolShop(data, run, rng);
      } else {
        run.phase = 'event';
      }
      run.log.push(`问号房间 → ${pick}`);
      break;
    }
    case 'shop':
      run.shop = buildShop(data, run, rng);
      run.phase = 'shop';
      // 遗物：进入商店（肉包）
      applyRelicOutOfCombat(data, run, 'shop_enter');
      // 领主阳伞：直接获得商人的全部商品
      awardLordsParasolShop(data, run, rng);
      break;
    case 'treasure': {
      openTreasure(data, run, rng);
      run.phase = 'treasure';
      break;
    }
  }
  return type;
}

/** 开一只宝箱（treasure 节点与「? 房间抽到宝箱」共用同一套逻辑） */
function openTreasure(data: GameData, run: RunState, rng: Rng): void {
  // 白银熔炉：第一个宝箱为空
  if (run.flags?.firstChestEmpty) {
    run.flags.firstChestEmpty = false;
    run.log.push('白银熔炉：第一个宝箱是空的');
    return;
  }
  // 宝箱：默认 1 件；chest_extra_relic（宝箱类遗物）可额外多开
  const extra = Number(runPassives(data, run).chest_extra_relic ?? 0);
  const count = 1 + Math.max(0, extra);
  for (let i = 0; i < count; i++) {
    const relic = grantRandomRelic(data, run, rng);
    if (relic) run.log.push(`${i === 0 ? '宝箱' : '宝箱额外'}：获得遗物「${relic.zh}」`);
  }
}

/** 推进到下一行（由调用方在节点处理完后调用）；下一行要重新选路 */
export function advanceNode(data: GameData, run: RunState): void {
  // 兜底清理：奖励环节结束后，没选掉的先古遗物候选一律作废。
  // 玩家反馈「先古遗物在打完第一关后还是会跳」——如果不清理，残留的候选会在
  // 下一场战斗的奖励面板里又冒出来（看起来像打完第一关后又跳了一次）。
  run.relicChoices = [];
  run.fromCol = run.nodeCol;
  run.nodeIndex++;
  run.nodeCol = -1;
  run.floorsCleared++;
  // 遗物：每爬 1 行（钱袋）
  applyRelicOutOfCombat(data, run, 'floor_climb');
  const map = run.maps[run.act - 1];
  if (!map || run.nodeIndex >= map.rows.length) {
    if (run.act >= 3) {
      run.phase = 'victory';
      return;
    }
    run.act++;
    run.nodeIndex = 0;
    run.nodeCol = -1;
    run.fromCol = -1;
    // 诅咒水壶：换幕后本幕精英加成失效
    if (run.flags) run.flags.eliteBuffStrength = 0;
    run.log.push(`进入第 ${run.act} 层`);
  }
  run.phase = 'map';
  run.currentType = null;
  // 事件节点的一次性状态：离开后清掉，下一层/下一个事件重新抽
  run.eventId = null;
  // 「拾取时升级卡牌」与「获得遗物」的提示只对本次节点有效，跨节点后清掉，
  // 避免下次奖励面板重报上一件遗物 / 上一次升级。
  run.lastUpgraded = [];
  run.lastRelic = null;
}

// ─────────────── 战斗编队 ───────────────
export function pickEncounter(data: GameData, run: RunState, rng: Rng): string[] {
  const enc = data.encounters.get(run.act);
  if (!enc) throw new Error(`缺少第 ${run.act} 层的编队数据`);
  const type = run.currentType ?? 'battle';
  if (type === 'boss') {
    // v82：升天 10——第三层结尾打两名 Boss（把 Boss 编队复制一份）
    if (run.act === 3 && (run.mods.double_boss ?? 0) > 0) return [...enc.boss.enemies, ...enc.boss.enemies];
    return enc.boss.enemies;
  }
  if (type === 'elite') return rng.pick(enc.elites).enemies;
  // 每层前 2 场取简单池（对齐"前 2~3 场来自简单池"的设计规则）
  const useEasy = run.nodeIndex < 2 && enc.easy_pool.length > 0;
  const pool = useEasy ? enc.easy_pool : (enc.hard_pool.length ? enc.hard_pool : enc.easy_pool);
  return rng.pick(pool).enemies;
}

// ─────────────── 战斗结算与奖励 ───────────────
export function finishBattle(data: GameData, run: RunState, rng: Rng, victory: boolean, hpLeft: number, goldLeft?: number): void {
  if (!victory) {
    run.hp = 0;
    run.phase = 'defeat';
    run.log.push(`在第 ${run.act} 层第 ${run.nodeIndex + 1} 个节点倒下`);
    return;
  }
  // 战斗内金币回写（黄金印：战斗中花掉的金币要带回 run）
  if (typeof goldLeft === 'number') run.gold = Math.max(0, goldLeft);
  // 「本场是否受过伤」：熔岩灯要求「未受伤则升级所有卡牌奖励」。
  // 战斗中 run.hp 不会变化（界面读的是 BattleState），所以进战前血量就是此刻的 run.hp。
  const hpBeforeBattle = run.hp;
  run.hp = Math.max(0, hpLeft);
  const tookDamage = hpLeft < hpBeforeBattle;
  const type = run.currentType;
  if (type === 'elite') run.elitesWon++;
  run.battlesWon++;
  run.flags = run.flags ?? {};
  run.flags.lastBattleTookDamage = tookDamage;
  // 「休息后下一场战斗」标记在战斗结束后清除（一局一次）
  run.flags.restedLastNode = false;
  // 无礼之茶 / 骨茶：一次性标记在战斗结束后清除
  run.flags.teaDiscourtesy = false;
  run.flags.boneTea = false;
  // 战斗结束触发的遗物（残破护符：每场战斗后回复 6 点生命）—— 这是玩家的主要续航来源
  for (const relicId of run.relics) {
    const relic = data.relics.get(relicId);
    if (relic?.trigger !== 'combat_end') continue;
    for (const e of relic.effects) {
      if (e.op === 'heal') {
        const before = run.hp;
        run.hp = Math.min(run.maxHp, run.hp + ((e.amount as number) ?? 0));
        if (run.hp > before) run.log.push(`遗物「${relic.zh}」回复 ${run.hp - before} 点生命`);
      }
    }
  }

  // 遗物：战斗胜利（阴阳鱼 +3 / 九转金丹 +12）
  applyRelicOutOfCombat(data, run, 'combat_win');

  // 击败 Boss 后的续航回复 —— 基准是「回复全部已损失生命」（层与层之间的重置点），
  // 难度档 5 把它压到 75%。此前**完全没有**这一条，玩家只能带着残血进下一层，
  // 这是"刚进二层第一场就死"的直接来源之一。
  if (type === 'boss') {
    const frac = Math.max(0, 1 + run.mods.boss_heal);
    const healed = Math.floor((run.maxHp - run.hp) * frac);
    if (healed > 0) {
      run.hp = Math.min(run.maxHp, run.hp + healed);
      run.log.push(`击败 Boss：回复 ${healed} 点生命（已损失生命的 ${Math.round(frac * 100)}%）`);
    }
  }

  // 金币奖励（按节点类型）；圆顶礼帽 +25% / 灵体外质禁金币统一走 gainGold
  const g = data.balance.gold;
  let gold = 0;
  if (type === 'boss') gold = rng.int(g.boss[0], g.boss[1]);
  else if (type === 'elite') gold = rng.int(g.elite_combat[0], g.elite_combat[1]);
  else gold = rng.int(g.normal_combat[0], g.normal_combat[1]);
  gold = gainGold(data, run, gold);

  // 精英必掉遗物（直接发放）；Boss 改成「先古遗物候选」由玩家自己选一件
  // 玩家反馈：每一层的先古遗物以前是直接发的，没有选项 —— 这里改为候选，UI 上三选一。
  if (type === 'elite') {
    const relic = grantRandomRelic(data, run, rng);
    if (relic) run.log.push(`精英奖励：遗物「${relic.zh}」`);
  } else if (type === 'boss') {
    run.relicChoices = rollRelicChoices(data, run, rng, 3);
    run.log.push(`Boss 奖励：先古遗物 ${run.relicChoices.length} 选 1`);
  }

  // 药水掉落：基础 40%，每场未掉 +10%（上限 100%），掉落后重置 —— 对齐尖塔的"保底递增"
  {
    const pc = (data.balance.potions ?? {}) as Record<string, any>;
    const base = (pc.drop_chance_base as number) ?? 40;
    const step = (pc.drop_chance_step as number) ?? 10;
    const chance = run.potionDropChance;
    let dropped: PotionDef | null = null;
    // 白色野兽雕像（照搬 STS）：战斗后必定掉落药水
    const forced = run.relics.includes('relic_white_beast_statue');
    if (run.potions.length < run.potionSlots && (forced || rng.int(1, 100) <= chance)) {
      // v156：掉落药水不直接进背包，先挂到 lastPotion，由玩家在奖励界面手动拾取
      dropped = rollPotionDef(data, run, rng);
    }
    run.potionDropChance = dropped ? base : Math.max(base, Math.min(100, chance + step));
    if (dropped) {
      run.lastPotion = dropped.id;
      run.log.push(`掉落药水「${dropped.zh}」（背包 ${run.potions.length}/${run.potionSlots}）`);
    }
  }

  // 卡牌三选一（Boss 给更高稀有度）
  run.rewardChoices = rollCardChoices(data, run, rng, type === 'boss' ? 'boss' : type === 'elite' ? 'elite' : 'normal');
  // 额外卡牌奖励（白星 / 转经轮 / 玻璃眼 / 活动星图…）：combat_win 时由遗物挂上的计数
  const extraRewards = Number(run.flags?.extraRewardCount ?? 0);
  if (extraRewards > 0) {
    const wantType = run.flags?.extraRewardType as string | undefined;
    const pool = cardPoolOf(data, run, rollCardPool(data, run, rng))
      .filter((c) => !wantType || c.type === wantType);
    for (let i = 0; i < extraRewards && pool.length; i++) {
      const avail = pool.filter((c) => !run.rewardChoices.includes(c.id));
      const pick = rng.pick(avail.length ? avail : pool);
      if (!run.rewardChoices.includes(pick.id)) run.rewardChoices.push(pick.id);
    }
    run.flags!.extraRewardCount = 0;
    run.flags!.extraRewardType = undefined;
    run.log.push(`额外卡牌奖励 +${extraRewards}`);
  }
  // 熔岩灯：本场未受伤 → 本次卡牌奖励全部已升级
  if (!tookDamage && run.relics.includes('relic_lava_lamp')) {
    run.flags!.rewardUpgrade = true;
    run.log.push('熔岩灯：本场未受伤，卡牌奖励已升级');
  }
  // 白银熔炉：前 3 次卡牌奖励全部已升级
  const crucible = Number(run.flags?.silverCrucibleLeft ?? 0);
  if (crucible > 0) {
    run.flags!.rewardUpgrade = true;
    run.flags!.silverCrucibleLeft = crucible - 1;
    run.log.push(`白银熔炉：卡牌奖励已升级（剩余 ${crucible - 1} 次）`);
  }
  // 余烬茶 / 南瓜蜡烛：每场战斗后递减
  for (const [flag, relicId] of [
    ['emberTeaBattles', 'relic_ember_tea'],
    ['pumpkinCandleBattles', 'relic_pumpkin_candle'],
  ] as const) {
    const left = Number(run.flags?.[flag] ?? 0);
    if (left <= 0) continue;
    const next = left - 1;
    run.flags![flag] = next;
    if (next <= 0) {
      if (relicId === 'relic_pumpkin_candle') {
        // v60：南瓜蜡烛熄灭后**保留遗物**（只是暂时不供能），可在休息处添火重新点燃
        run.flags!.pumpkinExpired = true;
        run.log.push('南瓜蜡烛熄灭了，可以在休息处添火重新点燃');
      } else {
        const i = run.relics.indexOf(relicId);
        if (i >= 0) {
          run.relics.splice(i, 1);
          run.log.push(`遗物「${data.relics.get(relicId)?.zh ?? relicId}」时效结束`);
        }
      }
    }
  }
  // 佩尔之牙：每场战斗结束后随机返还 1 张此前移除的牌（已升级）
  {
    const removed = (run.flags?.paelsToothRemoved as string[] | undefined) ?? [];
    if (removed.length) {
      const i = rng.int(0, removed.length - 1);
      const back = removed.splice(i, 1)[0]!;
      addCardToRunDeck(data, run, back);
      if (canUpgradeCard(data, run, back)) run.upgraded.push(back);
      run.flags!.paelsToothRemoved = removed;
      run.log.push(`佩尔之牙：返还「${cardLabel(data, back)}」（已升级）`);
    }
  }
  // 玩具盒：每 3 场战斗融化最左一件蜡制遗物
  {
    const wax = (run.flags?.waxRelicIds as string[] | undefined) ?? [];
    if (wax.length && run.battlesWon % 3 === 0) {
      const melted = wax.shift()!;
      run.flags!.waxRelicIds = wax;
      const i = run.relics.indexOf(melted);
      if (i >= 0) run.relics.splice(i, 1);
      run.log.push(`玩具盒：蜡制遗物「${data.relics.get(melted)?.zh ?? melted}」融化`);
    }
  }
  // 浮木（Driftwood）：每次卡牌奖励可重掷 1 次
  run.flags!.driftwoodRerolls = run.relics.includes('relic_driftwood') ? 1 : 0;
  run.phase = 'reward';
  run.log.push(`战斗胜利（+${gold} 金币，剩 ${run.hp}/${run.maxHp}）`);
}

// ─────────────── 卡池：职业牌 vs 随从牌 ───────────────
// 玩家（m05865）要求随从牌是「独特的牌库」——绝不能混进职业牌里，两套体系严格分开。
// 这里每一张奖励/商店/发现的卡位都先掷一次「这张卡从哪个池子来」，再从选中的池子里按稀有度抽。
// 起始是 50/50（m06044 的「平分」），但玩家反馈「随从牌出现概率过高」（m07073），
// 改成 `card_pools.minion_percent`（当前 20%）—— 数值放在 rules.mjs 里方便再调。

/** 判断卡组里是否已存在「绝对唯一」（魔神）卡牌 */
export function hasAbsoluteUniqueInDeck(data: GameData, deckIds: readonly string[]): boolean {
  return deckIds.some((id) => {
    const d = data.cards.get(id);
    return !!d && (d.keywords?.includes('absolute_unique') || d.race === 'demongod');
  });
}

/** 取某个池子（'class' = 本职 + 中立，'minion' = 随从专属牌库）里的可发放卡牌 */
export function cardPoolOf(
  data: GameData, run: RunState, which: 'class' | 'minion', includeNeutral = false,
): CardDef[] {
  // 万花筒（Kaleidoscope）：奖励池里会出现其他职业的牌（用户口径）
  const kaleido = run.relics.includes('relic_kaleidoscope');
  const hasUnique = hasAbsoluteUniqueInDeck(data, run.deck);
  return [...data.cards.values()].filter((c) => {
    if (c.rarity === 'basic' || c.type === 'status' || c.type === 'curse' || c.class === 'special') return false;
    if (which === 'minion') {
      if (c.class !== 'minion') return false;
      if (hasUnique && (c.keywords?.includes('absolute_unique') || c.race === 'demongod')) return false;
      return true;
    }
    // v83：万花筒只给「其他职业」牌，不混入无色牌
    if (kaleido) return c.class !== 'minion' && c.class !== 'neutral';
    // v83：战斗奖励默认只出本职业牌 —— 中立/无色牌（含橙卡）不在战斗奖励池，
    // 只能通过商店、事件、无色来源获得（官方行为）。商店/无色池显式传 includeNeutral=true。
    if (c.class === run.classId) return true;
    return includeNeutral && c.class === 'neutral';
  });
}

/** 掷一次「这张卡从哪个池子来」。随从池为空时永远返回职业池（保证不会抽空）。 */
export function rollCardPool(data: GameData, run: RunState, rng: Rng): 'class' | 'minion' {
  if (!cardPoolOf(data, run, 'minion').length) return 'class';
  const pct = (data.balance.card_pools as { minion_percent?: number } | undefined)?.minion_percent ?? 20;
  if (pct <= 0) return 'class';
  if (pct >= 100) return 'minion';
  return rng.int(1, 100) <= pct ? 'minion' : 'class';
}

/**
 * 按稀有度偏移机制抽取卡牌奖励候选。
 *
 * 为什么要有「金卡保底」：规则表里 rare 只有 3%（普通战斗），
 * 若不补偿，一局打下来可能一张金卡都见不到，「稀有」就名不副实。
 * 尖塔的做法是给 rare 一个从 −5% 起步、每次空手 +1%、上限 +40% 的偏移，
 * 出金卡即重置 —— 这里照搬，并且 Boss 直接 100% 金卡（原文：Boss 一定会奖励金卡）。
 */
export function rollCardChoices(
  data: GameData, run: RunState, rng: Rng, source: 'normal' | 'elite' | 'boss',
): string[] {
  const table = data.balance.card_rewards.by_source as Record<string, Record<string, number>>;
  const weights = table[source === 'normal' ? 'normal_combat' : source === 'elite' ? 'elite_combat' : 'boss'] ?? table.normal_combat;
  const ro = (data.balance.card_rewards?.rare_offset ?? {}) as Record<string, any>;
  const startMinus = (ro.start_minus as number) ?? 5;
  const perReward = (ro.per_reward_plus as number) ?? 1;
  const maxPlus = (ro.max_plus as number) ?? 40;
  if (typeof run.rareOffset !== 'number') run.rareOffset = -startMinus;
  // 层级加成（v135）：第二层起 rare +2/层、uncommon +10/层（从 common 扣）
  const ab = (data.balance.card_rewards?.act_bonus ?? {}) as Record<string, number>;
  const fromAct = (ab.from_act as number) ?? 2;
  const levelGain = Math.max(0, ((run.act ?? 1) - fromAct + 1));
  const actRare = levelGain * ((ab.rare_per_act as number) ?? 2);
  const actUncommon = levelGain * ((ab.uncommon_per_act as number) ?? 10);
  // 实际权重：rare 加上偏移与层级加成，差额从 common 里扣，保证总和仍是 100
  const baseRare = weights.rare ?? 0;
  const baseUncommon = weights.uncommon ?? 0;
  const effRare = Math.max(0, Math.min(100, baseRare + run.rareOffset + actRare));
  const effUncommon = Math.max(0, Math.min(100, baseUncommon + actUncommon));
  const effWeights: Record<string, number> = { ...weights, rare: effRare, uncommon: effUncommon };
  if (weights.common !== undefined) {
    const delta = (effRare - baseRare) + (effUncommon - baseUncommon);
    effWeights.common = Math.max(0, weights.common - delta);
  }
  const out: string[] = [];
  let guard = 0;
  // 前 3 格：锁职业池（v96 C 方案，不含随从牌）—— 随从牌独占第 4 格，
  // 不参与前 3 格的稀有度投掷与金卡保底计算。
  while (out.length < 3 && guard++ < 40) {
    const pool = cardPoolOf(data, run, 'class');
    const rarity = rng.weighted(effWeights);
    const bucket = pool.filter((c) => c.rarity === rarity);
    const from = bucket.length ? bucket : pool;
    if (!from.length) break;
    const pick = rng.pick(from);
    if (!out.includes(pick.id)) out.push(pick.id);
  }
  // 第 4 格：随从牌；稀有度同样按权重掷，稀有档 70% 七大常规种族稀有 / 30% 魔神（若尚未持有绝对唯一）；
  // 对卡组中已有的常规种族施加适度抽卡倾斜（每有 1 张权重 +race_affinity_bonus，封顶 race_affinity_cap 张）
  {
    const minions = cardPoolOf(data, run, 'minion').filter((c) => !out.includes(c.id));
    if (minions.length) {
      const deckRaces = countDeckRaces(data, run.deck);
      const cp = (data.balance.card_pools ?? {}) as Record<string, number>;
      const affBonus = cp.race_affinity_bonus ?? 0.45;
      const affCap = cp.race_affinity_cap ?? 3;
      const pickMinionWeighted = (pool: CardDef[]): CardDef => {
        if (pool.length <= 1 || affBonus <= 0) return rng.pick(pool);
        const weights = pool.map((c) => {
          if (!c.race || c.race === 'demongod') return 1;
          const cnt = Math.min(affCap, deckRaces[c.race] ?? 0);
          return 1 + cnt * affBonus;
        });
        const total = weights.reduce((a, b) => a + b, 0);
        let r = rng.next() * total;
        for (let i = 0; i < pool.length; i++) {
          r -= weights[i]!;
          if (r <= 0) return pool[i]!;
        }
        return pool[pool.length - 1]!;
      };
      const rarity = rng.weighted(effWeights);
      const bucket = minions.filter((c) => c.rarity === rarity);
      if (rarity === 'rare' && bucket.length) {
        const nonDg = bucket.filter((c) => c.race !== 'demongod');
        const dg = bucket.filter((c) => c.race === 'demongod');
        const pickFrom = (nonDg.length && dg.length)
          ? (rng.int(1, 100) <= 30 ? dg : nonDg)
          : (nonDg.length ? nonDg : dg);
        out.push(pickMinionWeighted(pickFrom.length ? pickFrom : minions).id);
      } else {
        out.push(pickMinionWeighted(bucket.length ? bucket : minions).id);
      }
    }
  }
  // 结算保底：只看前 3 格（第 4 格是随从牌，不参与保底偏移）
  const gotRare = out.slice(0, 3).some((id) => data.cards.get(id)?.rarity === 'rare');
  run.rareOffset = gotRare ? -startMinus : Math.min(maxPlus, run.rareOffset + perReward);
  return out;
}

/**
 * 往卡组加一张卡 —— **统一入口**。
 * 加卡入口散落在战后奖励 / 事件 / 商店 / 万宝囊 / 发现等多处，
 * 漏掉任何一处都会少触发一次「获得卡牌」类遗物 —— 所以所有加卡都走这里。
 */
export function addCardToRunDeck(data: GameData, run: RunState, cardId: string): boolean {
  const def = data.cards.get(cardId);
  if (!def) return false;
  const isUnique = def.keywords?.includes('absolute_unique') || def.race === 'demongod';
  if (isUnique && hasAbsoluteUniqueInDeck(data, run.deck)) {
    run.log.push(`「${def.zh}」为绝对唯一卡牌，卡组中已拥有魔神`);
    return false;
  }
  run.deck.push(cardId);
  run.lastCardGained = cardId;
  // 「魔道永昌」遗物：每获得 1 个诅咒，最大生命 +5（不加力量）
  // 注意：这件遗物当前不在 STS2 全量遗物表里（rare_dark_eternity），但测试与旧存档仍引用，
  // 保留这条逻辑不影响平衡 —— 玩家拿不到该 id 就永远不会触发。
  if (def.type === 'curse' && run.relics.includes('rare_dark_eternity')) {
    run.maxHp += 5;
    run.hp += 5;
    run.log.push('遗物「魔道永昌」：获得诅咒，最大生命 +5');
  }
  // STS2「蛋」类遗物：获得对应类型的牌时将其升级（熔火之蛋=攻击 / 毒素之蛋=技能 / 冻结之蛋=能力）
  const egg = def.type === 'attack' ? 'relic_molten_egg'
    : def.type === 'skill' ? 'relic_toxic_egg'
      : def.type === 'power' ? 'relic_frozen_egg' : null;
  if (egg && run.relics.includes(egg) && canUpgradeCard(data, run, cardId)) {
    run.upgraded.push(cardId);
    (run as { __lastAddedUpgraded?: boolean }).__lastAddedUpgraded = true;
    run.log.push(`遗物「${data.relics.get(egg)?.zh ?? egg}」：获得的${def.type === 'attack' ? '攻击' : def.type === 'skill' ? '技能' : '能力'}牌已升级`);
  }
  // STS2 计数类遗物：每加入一张牌触发一次计数（五轮书每 5 张回 20、招财异鱼每张 +15 金等）
  run.cardAddedCount = (run.cardAddedCount ?? 0) + 1;
  // 宾邦（Bing Bong）：每往牌组增添 1 张牌，额外添加 1 张相同的牌（绝对唯一不可复制）
  if (Number(runPassives(data, run).card_added_copy ?? 0) > 0 && run.deck.length < 200
    && !def.keywords?.includes('absolute_unique') && def.race !== 'demongod') {
    run.deck.push(cardId);
    run.log.push(`遗物「宾邦」：额外加入 1 张「${cardLabel(data, cardId)}」`);
  }
  applyRelicOutOfCombat(data, run, 'card_added');
  return true;
}

/** 战后三选一：把选中的卡加入卡组 */
export function takeReward(data: GameData, run: RunState, cardId: string | null): void {
  if (cardId) {
    addCardToRunDeck(data, run, cardId);
    const eggUpgraded = (run as { __lastAddedUpgraded?: boolean }).__lastAddedUpgraded === true;
    // 熔岩灯 / 白银熔炉：本次奖励的卡牌已升级（蛋类已经升过的就不再重复）
    if (run.flags?.rewardUpgrade && !eggUpgraded && canUpgradeCard(data, run, cardId)) {
      run.upgraded.push(cardId);
      run.log.push(`奖励卡已升级：${cardLabel(data, cardId)}`);
    }
    // 亮片 / 华美发束：奖励卡附魔「华彩」（每场战斗可重放一次）
    const rewardEnchant = run.flags?.rewardEnchant as string | undefined;
    const firstGlam = run.flags?.glamFirstReward === true;
    if (rewardEnchant || firstGlam) {
      run.enchants = run.enchants ?? [];
      run.enchants.push({ id: cardId, type: 'glam', value: 1 });
      if (firstGlam) run.flags!.glamFirstReward = false;
      run.log.push(`奖励卡附魔「华彩」：${cardLabel(data, cardId)}`);
    }
    (run as { __lastAddedUpgraded?: boolean }).__lastAddedUpgraded = false;
    run.log.push(`卡组 +1（现 ${run.deck.length} 张）`);
  }
  run.rewardChoices = [];
  if (run.flags) run.flags.rewardUpgrade = false;
}

/**
 * 万宝囊（`grant_rare_card_choice`）用：只从金卡池里抽 N 张不重复的候选。
 * 原来的实现里这个 op 根本没有分支 —— 遗物描述写着「拾取时立即获得 1 张稀有卡
 * （三选一）」，实际连候选都不会生成（审计工具 tools/_audit-relics.ts 抓到的第 2 件）。
 */
export function rollRareChoice(data: GameData, run: RunState, rng: Rng, count = 3): string[] {
  const want = Math.max(1, count);
  const picked: string[] = [];
  const seen = new Set<string>();
  // 每个卡位独立掷池子（随从池与职业池 50/50 平分），抽过的不再抽。
  // 池子被抽空时下一次循环会重新掷，天然能换到另一个池子兜底 ——
  // 否则一旦掷到只有 1 张金卡的池子，「三选一」就只会给出 1 张候选。
  for (let guard = 0; picked.length < want && guard < want * 8; guard++) {
    // 万宝囊只给本职业金卡（不含中立/随从/其它职业）
    const bag = cardPoolOf(data, run, 'class')
      .filter((c) => c.rarity === 'rare' && c.class === run.classId && !seen.has(c.id));
    if (!bag.length) continue;
    const c = rng.pick(bag);
    seen.add(c.id);
    picked.push(c.id);
  }
  return picked;
}

/** 万宝囊三选一的结算：把选中的卡放进卡组并清空挂起候选 */
export function takeRareChoice(data: GameData, run: RunState, cardId: string | null): void {
  if (cardId) {
    addCardToRunDeck(data, run, cardId);
    run.log.push(`万宝囊：卡组 +1（现 ${run.deck.length} 张）`);
  }
  run.pendingRareChoice = [];
}

// ─────────────── 挂起式「卡牌奖励」队列（v38）───────────────
/** 生成一组卡牌奖励候选。kind: common/uncommon/rare/colorless/any */
export function rollCardRewardChoices(
  data: GameData, run: RunState, rng: Rng, kind = 'any', count = 3, classOnly = false, noMinion = false,
): string[] {
  let pool: CardDef[];
  if (classOnly) {
    // 卷轴箱：每个选项都是「本职业」的牌（不含中立 / 随从 / 其他职业）
    pool = [...data.cards.values()].filter(
      (c) => c.class === run.classId && c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse'
        && (kind === 'any' || c.rarity === kind),
    );
  } else if (kind === 'colorless') {
    pool = cardPoolOf(data, run, 'class', true).filter((c) => c.class === 'neutral');
  } else if (kind === 'any') {
    pool = cardPoolOf(data, run, rollCardPool(data, run, rng));
  } else {
    pool = cardPoolOf(data, run, rollCardPool(data, run, rng)).filter((c) => c.rarity === kind);
  }
  if (noMinion) pool = pool.filter((c) => c.type !== 'minion');
  if (!pool.length) pool = cardPoolOf(data, run, 'class').filter((c) => !noMinion || c.type !== 'minion');
  const out: string[] = [];
  for (let i = 0; i < count && pool.length; i++) {
    const avail = pool.filter((c) => !out.includes(c.id));
    let pick = rng.pick(avail.length ? avail : pool);
    // v82：升天 7——稀有牌出现更少（抽到稀有牌时按概率降级为普通牌）
    const rarePct = run.mods.rare_card_pct ?? 0;
    if (rarePct < 0 && pick.rarity === 'rare' && rng.int(1, 100) <= Math.round(-rarePct * 100)) {
      const commons = pool.filter((c) => c.rarity === 'common' && !out.includes(c.id));
      if (commons.length) pick = rng.pick(commons);
    }
    if (!out.includes(pick.id)) out.push(pick.id);
  }
  return out;
}

/** 把一次（或多次）卡牌奖励挂起到队列。kinds 数组长度 = 奖励次数。 */
function queueCardRewards(
  data: GameData, run: RunState, rng: Rng, kinds: string | string[] = 'any', title?: string, choices = 3, classOnly = false, noMinion = false,
): void {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  run.pendingCardRewards = run.pendingCardRewards ?? [];
  for (const k of list) {
    run.pendingCardRewards.push({
      choices: rollCardRewardChoices(data, run, rng, k, Math.max(2, choices), classOnly, noMinion),
      ...(title ? { title } : {}),
    });
  }
}

/** 结算一次挂起的卡牌奖励：从第一组里选走一张加入牌组 */
export function takeCardRewardPick(data: GameData, run: RunState, cardId: string): boolean {
  const q = run.pendingCardRewards;
  if (!q?.length) return false;
  const group = q[0]!;
  if (!group.choices.includes(cardId)) return false;
  addCardToRunDeck(data, run, cardId);
  q.shift();
  if (!q.length) run.pendingCardRewards = [];
  return true;
}

/** 卷轴箱：选定第 index 包，整包（N 张）加入牌组；返回加入的卡牌 id 列表 */
export function takePackChoice(data: GameData, run: RunState, index: number): string[] {
  const pk = run.pendingPacks;
  if (!pk) return [];
  const i = Math.max(0, Math.min(index, pk.packs.length - 1));
  const pack = [...(pk.packs[i] ?? [])];
  for (const id of pack) addCardToRunDeck(data, run, id);
  run.pendingPacks = null;
  if (pack.length) run.log.push(`卷轴箱：整包加入 ${pack.length} 张牌（现 ${run.deck.length} 张）`);
  return pack;
}

/** 还有多少组挂起的卡牌奖励 */
export function pendingCardRewardCount(run: RunState): number {
  return (run.pendingCardRewards ?? []).length;
}

/**
 * 佩尔之翼（Pael's Wing）：把本次卡牌奖励献祭给佩尔，每献祭 2 次获得 1 件遗物。
 * 由战斗奖励面板的「献祭」按钮调用。
 */
export function sacrificeReward(data: GameData, run: RunState, rng: Rng): boolean {
  if (!run.relics.includes('relic_paels_wing')) return false;
  if (!run.rewardChoices.length && !(run.pendingCardRewards?.length)) return false;
  run.rewardChoices = [];
  if (run.pendingCardRewards?.length) run.pendingCardRewards.shift();
  run.flags = run.flags ?? {};
  const n = Number(run.flags.paelsWing ?? 0) + 1;
  if (n >= 2) {
    run.flags.paelsWing = 0;
    const r = grantRandomRelic(data, run, rng);
    if (r) run.log.push(`佩尔之翼：献祭 2 次，获得遗物「${r.zh}」`);
  } else {
    run.flags.paelsWing = n;
    run.log.push('佩尔之翼：献祭 1 次（再献祭 1 次获得遗物）');
  }
  return true;
}

/**
 * 浮木（Driftwood）：重掷本次战斗的卡牌奖励（每场 1 次）。
 * 由界面「重掷奖励」按钮调用；机器人不需要（直接选）。
 */
export function rerollReward(data: GameData, run: RunState, rng: Rng): boolean {
  const left = Number(run.flags?.driftwoodRerolls ?? 0);
  if (left <= 0) return false;
  run.flags!.driftwoodRerolls = left - 1;
  const type = run.currentType;
  run.rewardChoices = rollCardChoices(
    data, run, rng, type === 'boss' ? 'boss' : type === 'elite' ? 'elite' : 'normal',
  );
  run.log.push('浮木：重掷卡牌奖励');
  return true;
}

// ─────────────── 遗物 ───────────────
/**
 * 随机升级 N 张尚未升级的卡（同名副本里只升一张，不再连坐）。
 * 返回被升级的卡 id 列表。
 *
 * 修的是玩家反馈「残卷捡起并没有升级两张」：原实现是一句
 * `if (e.op === 'upgrade_random_cards') { /* 不处理 *\/ }` 的空壳，
 * 遗物写着「拾取时随机升级 2 张卡牌」但实际什么也没发生。
 */
export function upgradeRandomCards(data: GameData, run: RunState, rng: Rng, count: number): string[] {
  // 「随机升级 N 张」是**按副本**算的：`run.upgraded` 是多重集，
  // 同名卡有几张副本就最多能升几张。所以每升一张都要用 `canUpgradeCard` 重新过滤，
  // 并且按洗过的卡名顺序轮转 —— 这样 N 小的时候会落在 N 个不同的卡名上
  // （和「随机升级 2 张」的手感一致），N 大时才会把同名副本逐个升满。
  const names = [...new Set(run.deck)];
  rng.shuffle(names);
  const want = Math.max(1, count);
  const picked: string[] = [];
  let progressed = true;
  while (picked.length < want && progressed) {
    progressed = false;
    for (const id of names) {
      if (picked.length >= want) break;
      if (!canUpgradeCard(data, run, id)) continue;
      run.upgraded.push(id);
      picked.push(id);
      progressed = true;
    }
  }
  for (const id of picked) run.log.push(`升级「${cardLabel(data, id)}」`);
  return picked;
}

/** 把一件遗物真正加入局内状态，并结算它的「拾取立刻生效」效果 */
function addRelic(data: GameData, run: RunState, rng: Rng, relic: RelicDef, opts?: { force?: boolean }): void {
  // 近似遗物/？？？假遗物：默认从所有途径屏蔽；先古遗物只允许「先古遗物三选一」force 发放
  if (relic.hidden && !opts?.force) {
    run.log.push(`遗物「${relic.zh}」暂未开放（待核对）`);
    return;
  }
  if (relic.ancient_group && !opts?.force) {
    run.log.push(`先古遗物「${relic.zh}」只能通过先古三选一获得`);
    return;
  }
  run.relics.push(relic.id);
  // 青囊丹炉系：遗物自带额外药水栏
  {
    const extraSlots = (relic as unknown as { extra_potion_slots?: number }).extra_potion_slots;
    if (typeof extraSlots === 'number' && extraSlots > 0) {
      run.potionSlots += extraSlots;
      run.log.push(`药水栏 +${extraSlots}（现 ${run.potionSlots} 个）`);
    }
  }
  // v70：获得遗物进入「待弹窗」队列（巨大扭蛋本体 + 连锁获得的遗物会依次弹）
  run.pendingRelicShow = [...(run.pendingRelicShow ?? []), relic.id];
  run.lastUpgraded = [];
  run.lastRelic = relic.id;
  // STS2「羽翼之靴」：拾取时获得 3 次无视路线的机会
  if (relic.id === 'relic_winged_boots') {
    run.flags = run.flags ?? {};
    run.flags.wingedBoots = 3;
  }
  // 余烬茶 / 南瓜蜡烛：限时生效的遗物（余烬茶 5 场、南瓜蜡烛 5 场）
  if (relic.id === 'relic_ember_tea') {
    run.flags = run.flags ?? {};
    run.flags.emberTeaBattles = 5;
  }
  if (relic.id === 'relic_pumpkin_candle') {
    run.flags = run.flags ?? {};
    run.flags.pumpkinCandleBattles = 5;
  }
  // 无礼之茶 / 骨茶：仅下一场战斗生效的一次性标记（战斗构建时注入，战斗结束后清除）
  if (relic.id === 'relic_tea_of_discourtesy') {
    run.flags = run.flags ?? {};
    run.flags.teaDiscourtesy = true;
  }
  if (relic.id === 'relic_bone_tea') {
    run.flags = run.flags ?? {};
    run.flags.boneTea = true;
  }
  // 白银熔炉：前 3 次卡牌奖励全部已升级，且第一个宝箱为空
  if (relic.id === 'relic_silver_crucible') {
    run.flags = run.flags ?? {};
    run.flags.silverCrucibleLeft = 3;
    run.flags.firstChestEmpty = true;
  }
  // v75：只有「拾取时」类的效果才在获得遗物时结算。
  // 以前无条件执行全部 effects —— 于是战斗胜利/回合开始/进商店类遗物（钓鱼竿 upgrade_random_cards、
  // 余烬茶 apply_status 等）在拾取瞬间就错误触发一次，玩家会看到「开局升一张、打完又升一张」。
  const isPickup = !relic.trigger || relic.trigger === 'pick_up';
  if (isPickup) {
    for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
  }
  for (const ex of relic.extra_triggers ?? []) {
    if (ex.trigger !== 'pick_up') continue;
    for (const e of ex.effects) applyRelicRunEffect(data, run, rng, e, relic);
  }
}

/** 欧洛巴斯之触：把职业初始遗物替换为先古强化版（5 件职业各有一版） */
function upgradeStarterRelics(run: RunState): number {
  const map: Record<string, string> = {
    basic_sword_manual: 'relic_sword_manual_plus',
    basic_demon_seal: 'relic_demon_seal_plus',
    basic_body_mirror: 'relic_body_mirror_plus',
    basic_alchemy_cauldron: 'relic_alchemy_cauldron_plus',
    basic_talisman_pouch: 'relic_talisman_pouch_plus',
  };
  let replaced = 0;
  run.relics = run.relics.map((id) => {
    const plus = map[id];
    if (!plus) return id;
    replaced++;
    return plus;
  });
  return replaced;
}

/** v76：按池 + 品质取一件遗物（shared/shop/event/starter/ancient/special） */
function pickRelicFromPool(
  data: GameData, run: RunState, rng: Rng, pool: string, rarityKey?: string,
): RelicDef | null {
  const owned = new Set(run.relics);
  const base = [...data.relics.values()].filter(
    (r) => r.pool === pool && !owned.has(r.id) && !r.hidden && !r.ancient_group && r.rarity !== 'starter',
  );
  const bucket = rarityKey ? base.filter((r) => r.rarity_key === rarityKey) : base;
  const use = bucket.length ? bucket : base;
  if (!use.length) return null;
  const relic = rng.pick(use);
  addRelic(data, run, rng, relic);
  return relic;
}

export function grantRandomRelic(data: GameData, run: RunState, rng: Rng, rarity?: string): RelicDef | null {
  // v76：普通掉落按官方品质权重 6:3:1（普通 60% / 罕见 30% / 稀有 10%），只从 shared 池抽。
  // 商店/事件/先古各有专属池，见 buildShop / grant_relic / rollRelicChoices。
  // 指定 rarity 时按指定品质抽；先古（ancient_group）永不进普通随机池。
  const want = rarity && rarity !== 'random' ? rarity : undefined;
  if (want && ['common', 'uncommon', 'rare'].includes(want)) {
    return pickRelicFromPool(data, run, rng, 'shared', want);
  }
  const roll = rng.int(1, 10);
  const key = roll <= 6 ? 'common' : roll <= 9 ? 'uncommon' : 'rare';
  return pickRelicFromPool(data, run, rng, 'shared', key)
    ?? pickRelicFromPool(data, run, rng, 'shared');
}

/** v77：从指定先古组池随机取一件（涅奥骨骰「获得 N 件随机涅奥遗物」用，force 发放） */
function grantRelicFromAncientGroups(
  data: GameData, run: RunState, rng: Rng, groups: string[],
): RelicDef | null {
  const owned = new Set(run.relics);
  const pool = [...data.relics.values()].filter(
    (r) => r.ancient_group && groups.includes(r.ancient_group) && !owned.has(r.id) && !r.hidden,
  );
  if (!pool.length) return null;
  const relic = rng.pick(pool);
  addRelic(data, run, rng, relic, { force: true });
  return relic;
}

/** 每层先古池（v54）：官方每幕随机出现一个先古，先从该先古的池子里抽 |
 *  Act1：涅奥（正面池 2 + 诅咒池 1）；Act2：欧洛巴斯/佩尔/特兹卡塔拉 三选一；
 *  Act3：诺奴佩普/坦克斯/瓦库 三选一。达弗（Darv）为 Act2/3 共享候补，出现概率官方未公开，暂不加入。 */
const ANCIENT_BY_ACT: Record<number, string[]> = {
  1: ['neow'],
  2: ['orobas', 'pael', 'tezcatara'],
  3: ['nonupeipe', 'tanx', 'vakuu'],
};

/** 取本层的先古组名（进入新层时随机一次并记住） */
function ancientGroupFor(data: GameData, run: RunState, rng: Rng): string {
  run.flags = run.flags ?? {};
  const cached = run.flags.ancientGroup as string | undefined;
  if (cached) {
    // 层与组必须匹配（防止跨层残留）
    const act = Number(run.flags.ancientGroupAct ?? 0);
    if (act === run.act) return cached;
  }
  const candidates = ANCIENT_BY_ACT[run.act] ?? [];
  const group = candidates.length ? rng.pick(candidates) : 'neow';
  run.flags.ancientGroup = group;
  run.flags.ancientGroupAct = run.act;
  return group;
}

/**
 * 「先古遗物三选一」候选（v54 改为真正的先古池）：
 *   Act1 涅奥：正面池抽 2 + 诅咒池抽 1（官方三选一结构）
 *   Act2/Act3：从本层随机先古的池里抽 3 件
 * 先古遗物不会出现在任何其他随机途径（见 grantRandomRelic / 商店 / 宝箱）。
 */
export function rollRelicChoices(data: GameData, run: RunState, rng: Rng, count = 3): string[] {
  const owned = new Set([...run.relics, ...(run.relicChoices ?? [])]);
  const group = ancientGroupFor(data, run, rng);
  const poolOf = (g: string) => [...data.relics.values()].filter(
    (r) => r.ancient_group === g && !owned.has(r.id),
  );
  const picks: string[] = [];
  const take = (list: RelicDef[], n: number) => {
    const bag = [...list];
    for (let i = 0; i < n && bag.length; i++) {
      const pick = bag.splice(rng.int(0, bag.length - 1), 1)[0]!;
      if (!picks.includes(pick.id)) picks.push(pick.id);
    }
  };
  if (group === 'neow') {
    take(poolOf('neow_positive'), 2);
    take(poolOf('neow_curse'), 1);
  } else {
    take(poolOf(group), count);
  }
  // 池子被耗尽时用其他层的先古兜底（避免空候选）
  if (!picks.length) {
    for (const g of ['orobas', 'pael', 'tezcatara', 'nonupeipe', 'tanx', 'vakuu']) {
      take(poolOf(g), count);
      if (picks.length >= count) break;
    }
  }
  return picks;
}

/** 玩家从先古遗物候选里选走一件 */
export function takeRelicChoice(data: GameData, run: RunState, rng: Rng, id: string): boolean {
  if (!run.relicChoices.includes(id)) return false;
  const relic = data.relics.get(id);
  if (!relic) return false;
  addRelic(data, run, rng, relic, { force: true });
  run.relicChoices = [];
  run.log.push(`获得先古遗物「${relic.zh}」`);
  return true;
}

// ─────────────── 药水 ───────────────

/** 按权重掷出药水稀有度（common 65 / uncommon 25 / rare 10） */
export function rollPotionRarity(data: GameData, rng: Rng, bonus = 0): 'common' | 'uncommon' | 'rare' {
  const w = (data.balance.potions?.rarity_weights ?? { common: 65, uncommon: 25, rare: 10 }) as Record<string, number>;
  const common = w.common ?? 65;
  const uncommon = w.uncommon ?? 25;
  const rare = (w.rare ?? 10) + bonus;
  let roll = rng.int(1, common + uncommon + rare);
  if ((roll -= common) <= 0) return 'common';
  if ((roll -= uncommon) <= 0) return 'uncommon';
  return 'rare';
}

/**
 * 获得一瓶药水（药水不进入卡组，只占药水槽）。
 * 返回 null = 「背包已满」或「该稀有度没有药水」，调用方据此决定是否提示玩家。
 */
/** 只 roll 一瓶药水（不进背包），供「战斗掉落需要在奖励界面手动拾取」使用 */
export function rollPotionDef(data: GameData, run: RunState, rng: Rng, rarity?: string): PotionDef | null {
  if (runPassives(data, run).no_potion) return null;
  const r = rarity && rarity !== 'random' ? rarity : rollPotionRarity(data, rng);
  const pool = [...data.potions.values()].filter((p) => p.rarity === r);
  if (!pool.length) return null;
  return rng.pick(pool);
}

/** 按 id 把指定药水加入背包；槽满时挂起替换面板 */
export function addPotionById(data: GameData, run: RunState, potionId: string): boolean {
  const p = data.potions.get(potionId);
  if (!p) return false;
  if (runPassives(data, run).no_potion) return false;
  if (run.potions.length >= run.potionSlots) {
    run.pendingPotion = { id: potionId };
    return true;
  }
  run.potions.push(potionId);
  run.log.push(`获得药水「${p.zh}」（${run.potions.length}/${run.potionSlots}）`);
  return true;
}

export function grantPotion(data: GameData, run: RunState, rng: Rng, rarity?: string): PotionDef | null {
  // 添水：不能再获得药水
  if (runPassives(data, run).no_potion) {
    run.log.push('添水：无法获得药水');
    return null;
  }
  const r = rarity && rarity !== 'random' ? rarity : rollPotionRarity(data, rng);
  const pool = [...data.potions.values()].filter((p) => p.rarity === r);
  if (!pool.length) return null;
  const p = rng.pick(pool);
  if (run.potions.length >= run.potionSlots) {
    // 槽满：不直接丢弃，挂起等玩家决定替换哪一瓶（界面弹替换面板）
    run.pendingPotion = { id: p.id };
    run.log.push(`药水槽已满：待决定是否用「${p.zh}」替换现有药水`);
    return p;
  }
  run.potions.push(p.id);
  return p;
}

/**
 * 药水槽满时的选择：discardId = 要丢掉的那瓶（保留新药水）；null = 放弃新药水。
 * 由界面「药水替换面板」调用。
 */
export function resolvePotionReplace(data: GameData, run: RunState, discardId: string | null): boolean {
  const pending = run.pendingPotion;
  if (!pending) return false;
  run.pendingPotion = null;
  const newDef = data.potions.get(pending.id);
  if (!discardId) {
    run.log.push(`丢弃药水「${newDef?.zh ?? pending.id}」`);
    return true;
  }
  const idx = run.potions.indexOf(discardId);
  if (idx >= 0) run.potions.splice(idx, 1);
  run.potions.push(pending.id);
  run.log.push(`用「${newDef?.zh ?? pending.id}」替换了旧药水`);
  return true;
}

/** 战斗外使用药水（只允许规则里标了 out_of_combat 的） */
export function usePotionOutOfCombat(data: GameData, run: RunState, rng: Rng, potionId: string): boolean {
  const idx = run.potions.indexOf(potionId);
  if (idx < 0) return false;
  const def = data.potions.get(potionId);
  if (!def) return false;
  const allowed = ((data.balance.potions?.usable_out_of_combat ?? []) as string[]).includes(potionId);
  if (!def.out_of_combat || !allowed) return false;
  const notes = applyRunEffects(data, run, def.effects, rng);
  run.potions.splice(idx, 1);
  run.log.push(`使用药水「${def.zh}」${notes.length ? '：' + notes.join('、') : ''}`);
  return true;
}

/** 丢弃一瓶药水（背包满时腾位置） */
export function discardPotion(run: RunState, potionId: string): boolean {
  const idx = run.potions.indexOf(potionId);
  if (idx < 0) return false;
  run.potions.splice(idx, 1);
  return true;
}

// ─────────────── 休息点 ───────────────
export function restHeal(data: GameData, run: RunState): number {
  // 皇家枕头：休息时额外回复生命（STS2 是固定 +15）
  let bonus = Number(runPassives(data, run).rest_heal_bonus ?? 0);
  // 永恒羽毛：牌组每 5 张牌，休息时额外回复 3 点
  if (run.relics.includes('relic_eternal_feather')) bonus += Math.floor(run.deck.length / 5) * 3;
  const heal = Math.max(0, Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100) * (1 + (run.mods.rest_heal_pct ?? 0)))) + bonus;
  const before = run.hp;
  run.hp = Math.min(run.maxHp, run.hp + heal);
  run.log.push(`休息：回复 ${run.hp - before} 点生命（${run.hp}/${run.maxHp}）`);
  // 古茶具套装：休息后下一场战斗额外能量（战斗内 combat_start 条件读这个标记）
  run.flags = run.flags ?? {};
  run.flags.restedLastNode = true;
  // 壶铃：休息时获得 1 点力量（最多 3 次）—— 力量累加到 run.flags，战斗开始时注入
  if (run.relics.includes('relic_girya')) {
    const cur = Number(run.flags.giryaStrength ?? 0);
    if (cur < 3) {
      run.flags.giryaStrength = cur + 1;
      run.log.push(`壶铃：累计力量 +1（${cur + 1}/3）`);
    }
  }
  // 遗物：休息时（皇家枕头 / 永恒之羽 等，照搬 STS）
  applyRelicOutOfCombat(data, run, 'rest');
  return run.hp - before;
}

/** 单卡静态价值（用于机器人与"自动升级最划算的卡"的决策） */
export function cardValueOf(data: GameData, id: string): number {
  const def = data.cards.get(id);
  if (!def) return -1;
  let v = 0;
  const walk = (fx: { op: string; [k: string]: unknown }[]) => {
    for (const e of fx) {
      switch (e.op) {
        case 'damage':
          v += ((e.amount as number) ?? 0) * ((e.times as number) ?? 1) * (e.target === 'all_enemies' ? 1.7 : 1);
          break;
        case 'damage_random_range':
          v += ((((e.min as number) ?? 0) + ((e.max as number) ?? 0)) / 2) * ((e.times as number) ?? 1);
          break;
        case 'damage_from_block':
          v += 8 * ((e.multiplier as number) ?? 1) * (e.target === 'all_enemies' ? 1.7 : 1);
          break;
        case 'damage_per_block': v += ((e.amount as number) ?? 0) * 3; break;
        case 'damage_from_status': v += 5 * ((e.multiplier as number) ?? 1); break;
        case 'damage_per_status': v += ((e.amount as number) ?? 0) * 3; break;
        case 'damage_per_summon': v += ((e.amount as number) ?? 0) * 4; break;
        case 'damage_from_curse_count': v += ((e.multiplier as number) ?? 0) * 3; break;
        case 'exhaust_hand_deal_damage': v += (((e.damage_per_card ?? e.amount) as number) ?? 0) * 2; break;
        case 'block': v += ((e.amount as number) ?? 0) * 0.8; break;
        case 'block_at_least': v += ((e.amount as number) ?? 0) * 0.8; break;
        case 'block_from_hp_lost': v += 6; break;
        case 'block_from_stat': v += 6; break;
        case 'block_per_unused_energy': v += ((e.amount as number) ?? 0) * 2; break;
        case 'double_block': v += 10; break;
        case 'apply_status': v += ((e.stacks as number) ?? 0) * 3.5; break;
        case 'double_status': v += ((e.stacks as number) ?? 0) * 2; break;
        case 'remove_status': v += 4; break;
        case 'cleanse': v += 6; break;
        case 'draw': v += ((e.count as number) ?? 0) * 5; break;
        case 'gain_energy': v += ((e.amount as number) ?? 0) * 8; break;
        case 'summon': v += 12 * ((e.count as number) ?? 1); break;
        case 'summon_random': v += 8; break;
        case 'summons_act_now': v += 8; break;
        case 'heal_summons': v += 4; break;
        case 'buff_summons': v += 6; break;
        case 'sacrifice_summon': v += 8; break;
        case 'heal': v += ((e.amount as number) ?? 0) * 1.5; break;
        case 'heal_pct_hp_lost': v += 6; break;
        case 'max_hp': v += ((e.amount as number) ?? 0) * 2; break;
        case 'add_card':
        case 'add_random_card': v += 5 * ((e.count as number) ?? 1); break;
        case 'copy_card_in_hand': v += 6; break;
        case 'upgrade_card': v += 8; break;
        case 'discover': v += 8; break;
        case 'discard': v += 3; break;
        case 'reclaim': v += 5; break;
        case 'cost_zero_if_only_card':
        case 'cost_reduction_if_no_summons': v += 4; break;
        case 'lose_hp': v -= ((e.amount as number) ?? 0) * 2; break;
        case 'lose_half_current_hp': v -= 10; break;
        case 'on_kill':
        case 'repeat':
        case 'scale':
        case 'conditional':
          walk(((e.effects ?? e.then) as { op: string }[]) ?? []);
          break;
        default: v += 2;
      }
    }
  };
  walk(def.effects as { op: string }[]);
  const cost = def.cost === 'X' ? 2 : (def.cost as number);
  v -= cost * 2;
  if (def.rarity === 'rare') v += 4;
  if (def.rarity === 'uncommon') v += 2;
  return v;
}

/** 升级一张卡（挑当前最有价值且尚未升级的）。返回升级的卡 id */
/**
 * 休息点「参悟功法」：挂起待办，交给玩家从卡组里自选一张升级。
 * 玩家反馈：「休息里面的升级应该是我自选」——以前是自动挑最强的那张。
 * 返回 false = 没有可升级的牌（界面会退化成回血）。
 */
export function restUpgrade(data: GameData, run: RunState): boolean {
  const candidates = [...new Set(run.deck)].filter((id) => canUpgradeCard(data, run, id));
  if (!candidates.length) return false;
  run.pendingChoice = { kind: 'upgrade', count: 1 };
  return true;
}

/**
 * 南瓜蜡烛（Pumpkin Candle）：休息处「添火」——重新点燃，重置 5 场计数。
 * 返回 false = 没有熄灭的南瓜蜡烛。
 */
export function restRefuelCandle(run: RunState): boolean {
  if (!run.relics.includes('relic_pumpkin_candle')) return false;
  if (!run.flags?.pumpkinExpired) return false;
  run.flags.pumpkinExpired = false;
  run.flags.pumpkinCandleBattles = 5;
  run.log.push('南瓜蜡烛：添火完成，重新照亮 5 场战斗');
  return true;
}

/**
 * 切肉刀（Meat Cleaver）：休息处「烹饪」——删除卡组里 2 张牌，永久 +5 最大生命。
 * 每个休息处只能用 1 次（界面用 run.flags.restCookDone 控制按钮显隐）。
 */
export function restCook(data: GameData, run: RunState): boolean {
  if (!run.relics.includes('relic_meat_cleaver')) return false;
  if (run.deck.length <= 2) return false;
  run.flags = run.flags ?? {};
  run.flags.cookRemaining = 2;
  run.pendingChoice = { kind: 'remove', count: 2 };
  run.log.push('切肉刀：请选择 2 张要烹饪（删除）的牌');
  return true;
}

// ─────────────── 事件 ───────────────
export interface EventDef {  id: string; zh: string; en: string; act: number;
  zh_text: string; en_text: string;
  trigger_condition?: Record<string, unknown>;
  options: EventOption[];
}
export interface EventOption {
  id: string; zh: string; en: string;
  cost?: { gold?: number; hp?: number; max_hp?: number; curse?: string; remove_card?: number };
  effects: { op: string; [k: string]: unknown }[];
  /** v69：事件触发战斗（胜利/失败后结算对应效果），打完回到事件结果 */
  battle?: {
    enemyIds: string[];
    onWin?: { op: string; [k: string]: unknown }[];
    onLose?: { op: string; [k: string]: unknown }[];
  };
  chance?: number;
  failEffects?: { op: string; [k: string]: unknown }[];
  zh_result: string; en_result: string;
}

export function eventsForAct(data: GameData, act: number): EventDef[] {
  const all = (data.events ?? []) as EventDef[];
  return all.filter((e) => e.act === act);
}

/** 事件选项是否可用（代价付得起） */
export function canAfford(run: RunState, opt: EventOption): boolean {
  if (!opt.cost) return true;
  if (opt.cost.gold !== undefined && run.gold < opt.cost.gold) return false;
  if (opt.cost.hp !== undefined && run.hp <= opt.cost.hp) return false;
  if (opt.cost.remove_card !== undefined && run.deck.length <= opt.cost.remove_card) return false;
  return true;
}

/** 执行事件选项，返回结果文案 */
export function applyEventOption(
  data: GameData, run: RunState, opt: EventOption, rng: Rng,
): { text: string; success: boolean } {
  // 代价
  if (opt.cost) {
    if (opt.cost.gold) run.gold -= opt.cost.gold;
    if (opt.cost.hp) run.hp = Math.max(1, run.hp - opt.cost.hp);
    if (opt.cost.max_hp) { run.maxHp = Math.max(10, run.maxHp - opt.cost.max_hp); run.hp = Math.min(run.hp, run.maxHp); }
  }
  const rolledSuccess = opt.chance === undefined ? null : rng.chance(opt.chance);
  const effects = rolledSuccess === false ? (opt.failEffects ?? []) : opt.effects;
  const notes = applyRunEffects(data, run, effects, rng);
  // 玩家反馈：「事件判定失败后显示的还是成功」——
  // 事件数据里大量随机分支写成效果级 { op:'chance', pct, then, else }，
  // 这种分支不进 opt.chance，成败只能从效果结算的笔记里读回来。
  const branchNote = notes.find((n) => n.startsWith('成功（') || n.startsWith('失败（'));
  const success = rolledSuccess !== null
    ? rolledSuccess
    : branchNote ? branchNote.startsWith('成功') : true;
  const text = opt.zh_result + (notes.length ? `（${notes.join('、')}）` : '');
  // 日志要写清「具体发生了什么」：只写「事件：XX → 成功」玩家无从核对
  run.log.push(`事件：${opt.zh} → ${success ? '成功' : '失败'}${notes.length ? '：' + notes.join('、') : ''}`);
  // v69：事件触发战斗 —— 挂起战斗数据，由界面/机器人进入战斗，胜负后再结算
  if (opt.battle) {
    run.pendingEventBattle = { ...opt.battle, text };
    run.phase = 'battle';
    run.log.push(`事件战斗：${opt.zh}（敌人：${opt.battle.enemyIds.join('、')}）`);
  }
  return { text, success };
}

/**
 * v69：事件战斗结束后的结算 —— 按胜负执行 onWin/onLose，清空待办并返回事件结果文案。
 * 界面在 onBattleEnd 里调用；机器人 fullRun 的事件分支也会调用。
 */
export function resolveEventBattle(
  data: GameData, run: RunState, rng: Rng, victory: boolean,
): string {
  const eb = run.pendingEventBattle;
  if (!eb) return '';
  run.pendingEventBattle = null;
  const effects = victory ? (eb.onWin ?? []) : (eb.onLose ?? []);
  const notes = effects.length ? applyRunEffects(data, run, effects, rng) : [];
  run.log.push(`事件战斗${victory ? '胜利' : '失败'}${notes.length ? '：' + notes.join('、') : ''}`);
  run.phase = victory ? 'event_result' : 'defeat';
  return eb.text ?? '';
}

/** 执行「局内」效果（与战斗内效果分开：这些作用于卡组/金币/生命/遗物） */
export function applyRunEffects(
  data: GameData, run: RunState, effects: { op: string; [k: string]: unknown }[], rng: Rng,
): string[] {
  const notes: string[] = [];
  for (const e of effects) {
    const amount = (e.amount as number) ?? 0;
    switch (e.op) {
      case 'heal': {
        const before = run.hp;
        run.hp = Math.min(run.maxHp, run.hp + amount);
        if (run.hp > before) notes.push(`回复 ${run.hp - before} 生命`);
        break;
      }
      case 'lose_hp':
        run.hp = Math.max(1, run.hp - amount);
        notes.push(`失去 ${amount} 生命`);
        break;
      case 'max_hp':
        run.maxHp += amount; run.hp += Math.max(0, amount);
        notes.push(`最大生命 ${amount >= 0 ? '+' : ''}${amount}`);
        break;
      case 'gain_gold': {
        const got = gainGold(data, run, amount);
        notes.push(got > 0 ? `+${got} 金币` : '未能获得金币');
        break;
      }
      case 'grant_specific_relic': {
        const id = String(e.relic_id ?? '');
        const relic = data.relics.get(id);
        if (!relic) { notes.push('指定遗物不存在'); break; }
        addRelic(data, run, rng, relic, { force: true });
        notes.push(`获得遗物「${relic.zh}」`);
        break;
      }
      case 'enchant_choose': {
        run.pendingChoice = {
          kind: 'enchant',
          count: Math.max(1, (e.count as number) ?? 1),
          filter: (e.filter as string | undefined) ?? undefined,
          enchantType: String(e.enchant_type ?? 'sharp'),
          enchantValue: (e.value as number) ?? 2,
        };
        notes.push('请选择一张牌附魔');
        break;
      }
      case 'transform_to_card': {
        const cardId = String(e.card_id ?? '');
        const def = data.cards.get(cardId);
        if (!def) { notes.push('指定牌不存在'); break; }
        const onlyBasic = e.scope === 'basic';
        const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
          if (!onlyBasic) return true;
          return data.cards.get(id)?.rarity === 'basic';
        });
        if (!targets.length) { notes.push('没有可变化的牌'); break; }
        const pick = targets[rng.int(0, targets.length - 1)]!;
        const oldId = run.deck[pick.i]!;
        run.deck[pick.i] = cardId;
        const up = run.upgraded.indexOf(oldId);
        if (up >= 0) run.upgraded[up] = cardId;
        run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
        notes.push(`变化：${cardLabel(data, oldId)} → ${cardLabel(data, cardId)}`);
        break;
      }
      case 'add_specific_card': {
        const ids = (e.card_ids as string[] | undefined) ?? [];
        const n = (e.count as number) ?? 1;
        for (let i = 0; i < n && ids.length; i++) {
          const id = ids[rng.int(0, ids.length - 1)]!;
          addCardToRunDeck(data, run, id);
          notes.push(`获得「${cardLabel(data, id)}」`);
        }
        break;
      }
      case 'add_random_card': {
        const rarity = (e.rarity as string) ?? 'common';
        const type = e.type as string | undefined;
        const pool = cardPoolOf(data, run, rollCardPool(data, run, rng)).filter(
          (c) => c.rarity === rarity && (!type || c.type === type),
        );
        if (pool.length) {
          const pick = rng.pick(pool);
          addCardToRunDeck(data, run, pick.id);
          notes.push(`获得「${pick.zh}」`);
        }
        break;
      }
      case 'add_card': {
        const id = e.card_id as string;
        if (id) { addCardToRunDeck(data, run, id); notes.push(`获得「${cardLabel(data, id)}」`); }
        break;
      }
      case 'potion_slots':
        run.potionSlots += amount;
        notes.push(`药水槽 +${amount}`);
        break;
      case 'grant_potion': {
        const p = grantPotion(data, run, rng, e.rarity as string | undefined);
        if (!p) notes.push('药水槽已满，未能拾取');
        else if (run.pendingPotion) notes.push(`药水槽已满，待选择是否用「${p.zh}」替换`);
        else notes.push(`获得药水「${p.zh}」`);
        break;
      }
      case 'grant_relic': {
        // v76：事件给遗物默认走 Event 池（e.pool === 'event'）；指定 common/uncommon/rare 时按品质随机
        const want = e.rarity as string | undefined;
        let relic: RelicDef | null = null;
        if (e.ancient_groups) {
          relic = grantRelicFromAncientGroups(data, run, rng, e.ancient_groups as string[]);
        } else if (e.pool === 'event' && (!want || want === 'random')) {
          relic = pickRelicFromPool(data, run, rng, 'event');
        } else {
          relic = grantRandomRelic(data, run, rng, want);
        }
        if (relic) notes.push(`获得遗物「${relic.zh}」`);
        break;
      }
      case 'remove_card': {
        const want = (e.count as number) ?? 1;
        const filter = e.filter as string | undefined;
        const candidates = removableIndexes(data, run, filter);
        if (!candidates.length) { notes.push('没有符合条件的牌可删'); break; }
        if (e.mode === 'choose') {
          // 交给玩家自己挑（界面弹卡组；机器人随后调 resolveRemove）
          const n = Math.min(want, candidates.length);
          if (run.pendingChoice) {
            run.pendingChoice.count += n;
            // 两次筛选条件合并：任一不限就等于不限
            if (!filter) delete run.pendingChoice.filter;
          } else {
            run.pendingChoice = { kind: 'remove', count: n, ...(filter ? { filter } : {}) };
          }
          notes.push(`待选择要删除的 ${n} 张牌`);
          break;
        }
        // 没有 mode 的旧数据仍走自动：优先诅咒，其次起始「打击」类卡
        const curses = run.deck.filter((id) => data.cards.get(id)?.type === 'curse');
        const strikes = run.deck.filter((id) => data.cards.get(id)?.tags?.includes('strike'));
        const target = curses[0] ?? strikes[0];
        if (target) {
          run.deck.splice(run.deck.indexOf(target), 1);
          notes.push(`移除「${cardLabel(data, target)}」`);
        }
        break;
      }
      case 'upgrade_card': {
        const ups = upgradeRandomCards(data, run, rng, (e.count as number) ?? 1);
        run.lastUpgraded = ups;
        notes.push(ups.length ? `随机升级了 ${ups.length} 张卡` : '没有可升级的卡');
        break;
      }
      // ── v51 事件批：STS2 事件用到的更多局内效果 ──
      case 'remove_cards': {
        const want = Math.max(1, (e.count as number) ?? 1);
        const filter = e.filter as string | undefined;
        const candidates = removableIndexes(data, run, filter);
        if (!candidates.length) { notes.push('没有符合条件的牌可删'); break; }
        const n = Math.min(want, candidates.length);
        if (run.pendingChoice) run.pendingChoice.count += n;
        else run.pendingChoice = { kind: 'remove', count: n, ...(filter ? { filter } : {}) };
        notes.push(`待选择要删除的 ${n} 张牌`);
        break;
      }
      case 'transform_cards': {
        const n = Math.max(1, (e.count as number) ?? 1);
        const pool = [...data.cards.values()].filter(
          (c) => c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse' && c.class !== 'special',
        );
        if (!pool.length) break;
        for (let i = 0; i < n && run.deck.length; i++) {
          const idx = rng.int(0, run.deck.length - 1);
          const oldId = run.deck[idx]!;
          const newId = rng.pick(pool).id;
          run.deck[idx] = newId;
          run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];
          const up = run.upgraded.indexOf(oldId);
          if (up >= 0) run.upgraded[up] = newId;
          notes.push(`变化：${cardLabel(data, oldId)} → ${cardLabel(data, newId)}`);
        }
        break;
      }
      case 'upgrade_random_cards': {
        const ups = upgradeRandomCards(data, run, rng, (e.count as number) ?? 1);
        run.lastUpgraded = ups;
        notes.push(ups.length ? `随机升级了 ${ups.length} 张卡` : '没有可升级的卡');
        break;
      }
      case 'add_random_curse': {
        const curses = [...data.cards.values()].filter((c) => c.type === 'curse');
        if (!curses.length) break;
        const n = Math.max(1, (e.count as number) ?? 1);
        for (let i = 0; i < n; i++) {
          const pick = rng.pick(curses);
          addCardToRunDeck(data, run, pick.id);
          notes.push(`获得诅咒「${pick.zh}」`);
        }
        break;
      }
      case 'grant_specific_potion': {
        const id = String(e.potion_id ?? '');
        const def = data.potions.get(id);
        if (!def) break;
        if (run.potions.length >= run.potionSlots) { notes.push('药水槽已满，未能拾取'); break; }
        run.potions.push(id);
        notes.push(`获得药水「${def.zh}」`);
        break;
      }
      case 'heal_pct_max': {
        const amt = Math.ceil((run.maxHp * Number(e.pct ?? 50)) / 100);
        run.hp = Math.min(run.maxHp, run.hp + amt);
        notes.push(`回复 ${amt} 点生命`);
        break;
      }
      case 'clear_gold': {
        const g = run.gold;
        run.gold = 0;
        notes.push(`失去 ${g} 金币`);
        break;
      }
      case 'card_reward_pick': {
        const kinds = (e.kinds as string[] | undefined) ?? [String(e.kind ?? 'any')];
        queueCardRewards(
          data, run, rng, kinds,
          (e.title as string | undefined) ?? undefined,
          typeof e.choices === 'number' ? e.choices : 3,
          e.class_only === true,
        );
        notes.push(`获得 ${kinds.length} 次卡牌奖励待选择`);
        break;
      }
      case 'grant_specific_relic': {
      // v86：获得指定遗物（事件「菲涅耳透镜」「大蘑菇」等）
      const id = String(e.relic_id ?? '');
      const relic = data.relics.get(id);
      if (!relic) return false;
      addRelic(data, run, rng, relic, { force: true });
      run.log.push(`获得遗物「${relic.zh}」`);
      return true;
    }
    case 'enchant_choose': {
      // v86：选择一张牌附魔（木雕·蛇 / 人形洞穴 / 时间之石 / 自助书 / 水漫缮写室）
      run.pendingChoice = {
        kind: 'enchant',
        count: Math.max(1, num('count', 1)),
        filter: (e.filter as string | undefined) ?? undefined,
        enchantType: String(e.enchant_type ?? 'sharp'),
        enchantValue: num('value', 2),
      };
      return true;
    }
    case 'transform_to_card': {
      // v86：把指定范围的随机牌变化为指定牌（木雕·鸟 → 啄击）
      const cardId = String(e.card_id ?? '');
      const def = data.cards.get(cardId);
      if (!def) return false;
      const onlyBasic = e.scope === 'basic';
      const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
        if (!onlyBasic) return true;
        return data.cards.get(id)?.rarity === 'basic';
      });
      if (!targets.length) return false;
      const pick = targets[rng.int(0, targets.length - 1)]!;
      const oldId = run.deck[pick.i]!;
      run.deck[pick.i] = cardId;
      const up = run.upgraded.indexOf(oldId);
      if (up >= 0) run.upgraded[up] = cardId;
      run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
      return true;
    }
    case 'upgrade_starter_relics': {
        const replaced = upgradeStarterRelics(run);
        if (replaced) notes.push(`${replaced} 件初始遗物被替换为先古版本`);
        else notes.push('没有可替换的初始遗物');
        break;
      }
      // 事件「商人？？？」：只卖 ？？？假遗物（这些遗物被 hidden 屏蔽，只有本事件能拿到）
      case 'grant_fake_relic': {
        const pool = [...data.relics.values()].filter((r) => /_fake$/.test(r.id) && !run.relics.includes(r.id));
        if (!pool.length) { notes.push('假遗物已经卖光了'); break; }
        const pick = rng.pick(pool);
        addRelic(data, run, rng, pick, { force: true });
        notes.push(`获得假遗物「${pick.zh}」`);
        break;
      }
      case 'duplicate_card': {
        // 玩家反馈：「为什么不能自选复制，毕竟是金卡」——
        // 以前是无脑找一张「打击」复制；mode:'choose' 时改为挂起选择，由玩家点卡组自选。
        const want = Math.max(1, (e.count as number) ?? 1);
        if (e.mode === 'choose') {
          if (run.pendingChoice && run.pendingChoice.kind === 'duplicate') run.pendingChoice.count += want;
          else run.pendingChoice = { kind: 'duplicate', count: want };
          notes.push(`待选择要复制的 ${want} 张牌`);
          break;
        }
        const strike = run.deck.find((id) => data.cards.get(id)?.tags?.includes('strike'));
        if (strike) { addCardToRunDeck(data, run, strike); notes.push('复制了一张卡'); }
        break;
      }
      case 'discover': {
        const pool = cardPoolOf(data, run, rollCardPool(data, run, rng));
        if (pool.length) {
          const pick = rng.pick(pool);
          addCardToRunDeck(data, run, pick.id);
          notes.push(`发现「${pick.zh}」`);
        }
        break;
      }
      // 事件「天雷·引雷入体」：把伤害挂到下一场战斗开始（战斗外不生效）
      case 'next_combat_start_damage': {
        const amount = (e.amount as number) ?? 0;
        run.pendingBattleStartDamage = (run.pendingBattleStartDamage ?? 0) + amount;
        notes.push(`下一场战斗开始时将先受 ${amount} 点伤害`);
        break;
      }
      // 随机分支：事件数据里 10 处写成 { op:'chance', pct, then:[...], else:[...] }。
      // 之前这里没有 case，于是整条分支落到 default 只记一句「未处理的局内效果 chance」——
      // 玩家选了「50% 得遗物 / 50% 掉血」的选项后**什么都不会发生**，正是「事件效果不对劲」的根因。
      case 'chance': {
        const pct = (e.pct as number) ?? 50;
        const ok = rng.int(1, 100) <= pct;
        const branch = (ok ? (e.then as any[]) : (e.else as any[])) ?? [];
        const sub = applyRunEffects(data, run, branch, rng);
        notes.push(`${ok ? '成功' : '失败'}（${pct}%）：${sub.length ? sub.join('、') : '无额外效果'}`);
        break;
      }
      default:
        notes.push(`（未处理的局内效果 ${e.op}）`);
    }
  }
  return notes;
}

// ─────────────── 商店 ───────────────
/**
 * 领主阳伞（Lord's Parasol）：遇到商人时立即获得他出售的全部物品。
 * 不扣金币；删卡服务不适用。由 enterNode 在商店建好后调用。
 */
function awardLordsParasolShop(data: GameData, run: RunState, rng: Rng): void {
  if (!run.relics.includes('relic_lords_parasol') || !run.shop?.length) return;
  let gotCards = 0;
  let gotRelics = 0;
  let gotPotions = 0;
  for (const it of run.shop) {
    if (it.sold) continue;
    if (it.kind === 'card') {
      addCardToRunDeck(data, run, it.id);
      gotCards++;
    } else if (it.kind === 'relic') {
      const rel = data.relics.get(it.id);
      if (rel) addRelic(data, run, rng, rel);
      gotRelics++;
    } else if (it.kind === 'potion') {
      if (run.potions.length < run.potionSlots) { run.potions.push(it.id); gotPotions++; }
    }
    it.sold = true;
  }
  run.log.push(`遗物「领主阳伞」：获得商人全部商品（卡 ${gotCards} / 遗物 ${gotRelics} / 药水 ${gotPotions}）`);
}

export function buildShop(data: GameData, run: RunState, rng: Rng): ShopItem[] {
  const prices = data.balance.shop.prices as Record<string, number[]>;
  const items: ShopItem[] = [];
  const colorlessMul = Number((prices as Record<string, number>).colorless_multiplier ?? 1.2);
  const shopRarW = (data.balance.card_rewards?.by_source?.shop as Record<string, number> | undefined)
    ?? { common: 54, uncommon: 37, rare: 9 };
  const rarTotal = (shopRarW.common ?? 54) + (shopRarW.uncommon ?? 37) + (shopRarW.rare ?? 9);
  const rollShopRarity = (): string => {
    const r = rng.next() * rarTotal;
    if (r < (shopRarW.rare ?? 9)) return 'rare';
    if (r < (shopRarW.rare ?? 9) + (shopRarW.uncommon ?? 37)) return 'uncommon';
    return 'common';
  };
  const has = (id: string) => items.some((x) => x.id === id);
  const pushCard = (bucket: { id: string; rarity: string }[], mul = 1): ShopItem | null => {
    const avail = bucket.filter((c) => !has(c.id));
    if (!avail.length) return null;
    const c = rng.pick(avail);
    const key = c.rarity === 'rare' ? 'card_rare' : c.rarity === 'uncommon' ? 'card_uncommon' : 'card_common';
    const [lo, hi] = prices[key] ?? prices.card_common!;
    const it: ShopItem = { kind: 'card', id: c.id, price: Math.max(1, Math.floor(rng.int(lo!, hi!) * mul)), sold: false };
    items.push(it);
    return it;
  };
  // v208：仿杀戮尖塔2 — 上排 5 张职业牌（2 攻击 + 2 技能 + 1 能力），随机 1 张 5 折特惠
  const classAll = cardPoolOf(data, run, 'class').filter((c) => c.class === run.classId);
  const classItems: ShopItem[] = [];
  for (const cardType of ['attack', 'attack', 'skill', 'skill', 'power']) {
    const rar = rollShopRarity();
    const picked =
      pushCard(classAll.filter((c) => c.type === cardType && c.rarity === rar)) ??
      pushCard(classAll.filter((c) => c.type === cardType)) ??
      pushCard(classAll);
    if (picked) classItems.push(picked);
  }
  if (classItems.length) {
    const sale = classItems[rng.int(0, classItems.length - 1)]!;
    sale.onSale = true;
    sale.saleBasePrice = sale.price;
    sale.price = Math.max(1, Math.floor(sale.price * 0.5));
  }
  // v208：下排左侧 2 张无色/中立牌（左 1 罕见 + 右 1 稀有；价格 ×colorless_multiplier）
  const neutralAll = cardPoolOf(data, run, 'class', true).filter((c) => c.class === 'neutral');
  for (const rar of ['uncommon', 'rare']) {
    const picked =
      pushCard(neutralAll.filter((c) => c.rarity === rar), colorlessMul) ??
      pushCard(neutralAll, colorlessMul);
    if (!picked) break;
  }
  // v85：3 件遗物（Shop 池，按品质定价）
  const relicPool = [...data.relics.values()].filter(
    (r) => r.pool === 'shop' && !run.relics.includes(r.id) && !r.hidden,
  );
  for (let i = 0; i < 3 && relicPool.length; i++) {
    const avail = relicPool.filter((r) => !has(r.id));
    if (!avail.length) break;
    const r = rng.pick(avail);
    const priceKey = r.rarity_key === 'rare' ? 'relic_rare' : r.rarity_key === 'uncommon' ? 'relic_uncommon' : 'relic_common';
    const [lo, hi] = (prices[priceKey] ?? prices.relic_common)!;
    items.push({ kind: 'relic', id: r.id, price: rng.int(lo!, hi!), sold: false });
  }
  // v85：3 瓶药水
  const potionPool = [...data.potions.values()];
  for (let i = 0; i < 3 && potionPool.length; i++) {
    const avail = potionPool.filter((p) => !items.some((x) => x.kind === 'potion' && x.id === p.id));
    if (!avail.length) break;
    const p = rng.pick(avail);
    const [lo, hi] = prices[`potion_${p.rarity}`] ?? prices.potion_common!;
    items.push({ kind: 'potion', id: p.id, price: rng.int(lo!, hi!), sold: false });
  }
  items.push({ kind: 'removal', id: 'removal', price: run.cardRemovalCost, sold: false });

  // 信使 / 会员卡：商店折扣（数据里 passives.shop_discount 为 0.8 / 0.5）
  // v131：先记下原价，折扣只作用在展示价上，买到折扣遗物后按新折扣重算。
  const discount = Number(runPassives(data, run).shop_discount ?? 1);
  for (const it of items) it.basePrice = it.price;
  if (discount > 0 && discount < 1) {
    for (const it of items) it.price = Math.max(1, Math.floor(it.price * discount));
  }
  return items;
}

/**
 * 送货员：买走一件商品后立刻补一件同类新货（同价）。
 * 只在持有 passives.shop_restock 的遗物时调用。
 */
function restockShopItem(data: GameData, run: RunState, rng: Rng, item: ShopItem): void {
  if (item.kind === 'card') {
    const isNeutral = data.cards.get(item.id)?.class === 'neutral';
    const pool = cardPoolOf(data, run, rollCardPool(data, run, rng), isNeutral)
      .filter((c) => (isNeutral ? c.class === 'neutral' : c.class === run.classId))
      .filter((c) => c.id !== item.id && !run.shop.some((s) => s.kind === 'card' && s.id === c.id && !s.sold));
    if (pool.length) item.id = rng.pick(pool).id;
    if (item.onSale && item.saleBasePrice) {
      item.basePrice = item.saleBasePrice;
      const discount = Number(runPassives(data, run).shop_discount ?? 1);
      item.price = Math.max(1, Math.floor(item.basePrice * discount));
    }
    item.onSale = false;
    delete item.saleBasePrice;
  } else if (item.kind === 'relic') {
    const pool = [...data.relics.values()].filter(
      (r) => r.rarity !== 'starter' && !r.hidden && !r.ancient_group && !run.relics.includes(r.id) && !run.shop.some((s) => s.kind === 'relic' && s.id === r.id && !s.sold),
    );
    if (pool.length) item.id = rng.pick(pool).id;
  } else if (item.kind === 'potion') {
    const pool = [...data.potions.values()].filter(
      (p) => !run.shop.some((s) => s.kind === 'potion' && s.id === p.id && !s.sold),
    );
    if (pool.length) item.id = rng.pick(pool).id;
  }
  item.sold = false;
}

/**
 * 会员卡 / 信使：买到折扣类遗物后，本次商店里还没买的商品立刻按新折扣重算价格。
 * 玩家反馈「会员卡买完当次不打折」，原因是价格只在进商店时算过一次。
 */
export function refreshShopPrices(data: GameData, run: RunState): void {
  if (!run.shop?.length) return;
  const discount = Number(runPassives(data, run).shop_discount ?? 1);
  for (const it of run.shop) {
    if (it.sold) continue;
    const base = it.basePrice ?? it.price;
    it.price = Math.max(1, Math.floor(base * discount));
  }
}

export function buyFromShop(data: GameData, run: RunState, item: ShopItem, rng: Rng): { ok: boolean; msg: string } {
  if (item.sold) return { ok: false, msg: '已售出' };
  if (run.gold < item.price) return { ok: false, msg: `金币不足（需要 ${item.price}）` };
  const restock = (it: ShopItem) => {
    if (runPassives(data, run).shop_restock && it.kind !== 'removal') restockShopItem(data, run, rng, it);
  };
  run.gold -= item.price;
  item.sold = true;
  // 钱袋：在商店花过金币即永久失效（这条规则原先只写在遗物描述里，数据里没有标记）
  run.moneyPouchSpent = true;
  if (item.kind === 'card') {
    addCardToRunDeck(data, run, item.id);
    restock(item);
    return { ok: true, msg: `购买「${cardLabel(data, item.id)}」，卡组 ${run.deck.length} 张` };
  }
  if (item.kind === 'relic') {
    const relic = data.relics.get(item.id);
    if (relic) addRelic(data, run, rng, relic);
    else run.relics.push(item.id);
    // 会员卡/信使：本次商店剩余商品立刻享受新折扣
    refreshShopPrices(data, run);
    restock(item);
    return { ok: true, msg: `购买遗物「${relic?.zh ?? item.id}」` };
  }
  if (item.kind === 'potion') {
    if (run.potions.length >= run.potionSlots) {
      run.gold += item.price; item.sold = false;   // 退还金币，交易取消
      return { ok: false, msg: `药水槽已满（${run.potionSlots} 格），先丢弃一瓶再买` };
    }
    run.potions.push(item.id);
    restock(item);
    return { ok: true, msg: `购买药水「${data.potions.get(item.id)?.zh ?? item.id}」` };
  }
  // 删卡：由玩家自己挑（界面弹卡组；机器人随后调 resolveRemove）
  if (!run.deck.length) {
    run.gold += item.price; item.sold = false;   // 退还金币，交易取消
    return { ok: false, msg: '卡组已空，无法删卡' };
  }
  const filter = run.pendingChoice?.filter;
  run.cardRemovalCost += (data.balance.shop.prices.card_removal_increment as number) ?? 25;
  run.pendingChoice = { kind: 'remove', count: 1, ...(filter ? { filter } : {}) };
  return { ok: true, msg: '请选择要从卡组中移除的牌' };
}

/**
 * 结算一次「删卡待办」：把选中的那张从卡组移除。
 * 返回是否真的删掉了（不符合筛选条件或不在卡组里都返回 false，待办会保留给玩家重选）。
 */
/** v86：选牌附魔的后续处理（界面/机器人选好牌后调用） */
export function resolveEnchantChoice(data: GameData, run: RunState, cardId: string): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'enchant' || pc.count <= 0) return false;
  const def = data.cards.get(cardId);
  if (!def || !run.deck.includes(cardId)) return false;
  run.enchants = run.enchants ?? [];
  run.enchants.push({ id: cardId, type: (pc.enchantType ?? 'sharp') as never, value: pc.enchantValue ?? 2 });
  run.log.push(`附魔：${cardLabel(data, cardId)} 获得「${pc.enchantType} ${pc.enchantValue}」`);
  pc.count -= 1;
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

export function resolveRemove(data: GameData, run: RunState, cardId: string, upgraded = false): boolean {  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'remove' || pc.count <= 0) return false;
  if (!canRemoveCard(data, cardId, pc.filter)) return false;
  const idx = run.deck.indexOf(cardId);
  if (idx < 0) return false;
  // 玩家点的是「剑击+」这一格就移走升级的那张副本；点的是原版就不动升级计数。
  // 防御性兜底：请求升级副本但实际没有升级副本时，退化成移走普通副本。
  const wantUp = upgraded && upgradedCount(run, cardId) > 0;
  run.deck.splice(idx, 1);
  if (wantUp) {
    const ui = run.upgraded.indexOf(cardId);
    if (ui >= 0) run.upgraded.splice(ui, 1);
  }
  pc.count -= 1;
  run.log.push(`移除「${cardLabel(data, cardId)}${wantUp ? '+' : ''}」`);
  // 切肉刀：休息处烹饪 —— 删除 2 张牌后永久 +5 最大生命
  if (Number(run.flags?.cookRemaining ?? 0) > 0) {
    run.flags.cookRemaining = Number(run.flags.cookRemaining) - 1;
    if (Number(run.flags.cookRemaining) <= 0) {
      run.flags.cookRemaining = 0;
      run.maxHp += 5;
      run.hp += 5;
      run.log.push('切肉刀：烹饪完成，最大生命 +5');
    }
  }
  // 佩尔之牙：记录被移除的牌，每场战斗结束后随机返还 1 张（已升级）
  if (run.relics.includes('relic_paels_tooth')) {
    run.flags = run.flags ?? {};
    const list = (run.flags.paelsToothRemoved as string[] | undefined) ?? [];
    list.push(cardId);
    run.flags.paelsToothRemoved = list;
    run.log.push(`佩尔之牙：记住了「${cardLabel(data, cardId)}」，战斗结束后可能返还`);
  }
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

/**
 * 「复制一张牌」的结算：把玩家选中的那张（含升级状态）复制进卡组。
 * 玩家反馈：复制以前是自动找一张打击复制，金卡根本轮不到自选。
 */
export function resolveDuplicate(data: GameData, run: RunState, cardId: string, upgraded = false): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'duplicate' || pc.count <= 0) return false;
  const idx = run.deck.indexOf(cardId);
  if (idx < 0) return false;
  const wantUp = upgraded && upgradedCount(run, cardId) > 0;
  addCardToRunDeck(data, run, cardId);
  if (wantUp) run.upgraded.push(cardId);
  pc.count -= 1;
  run.log.push(`复制「${cardLabel(data, cardId)}${wantUp ? '+' : ''}」`);
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

/** 休息点「参悟功法」的结算：升级玩家选中的那张（同名卡只升没升过的一张） */
export function resolveUpgrade(data: GameData, run: RunState, cardId: string): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'upgrade' || pc.count <= 0) return false;
  if (!canUpgradeCard(data, run, cardId)) return false;
  run.upgraded.push(cardId);
  pc.count -= 1;
  run.log.push(`升级「${cardLabel(data, cardId)}」`);
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

// ─────────────── 工具 ───────────────
export function cardDef(data: GameData, id: string): CardDef | undefined {
  return data.cards.get(id);
}

/** 卡牌中文名：CardDef 本身不含 zh（名字在 i18n 里，见 name_key），故统一从 i18n 取。 */
function cardLabel(data: GameData, id: string): string {
  return data.i18n?.[`card.${id}.name`] ?? id;
}

/** 卡组总览：按「卡 id + 是否升级」聚合，所以「剑击×4、剑击+×1」会分成两行 */
export function deckSummary(data: GameData, run: RunState): { id: string; zh: string; n: number; upgraded: boolean }[] {
  const m = new Map<string, { id: string; zh: string; n: number; upgraded: boolean }>();
  for (const e of deckEntries(run)) {
    const key = e.id + (e.upgraded ? '+' : '');
    const cur = m.get(key);
    if (cur) cur.n++;
    else m.set(key, { id: e.id, zh: cardLabel(data, e.id), n: 1, upgraded: e.upgraded });
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
