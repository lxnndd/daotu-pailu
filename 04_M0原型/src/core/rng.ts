// 分层种子化随机数（RNG）
// 设计要点（见 01_技术架构方案 §3.5）：
//   1) 战斗/掉落/敌人AI/地图 各自独立的 RNG 流 —— 改一处不影响其它，便于测试与复现
//   2) 纯视觉随机（vfx）不参与逻辑，允许非确定
//   3) 存档只存 masterSeed，各流由 masterSeed 派生

/** mulberry32：小、快、可复现 */
export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = (seed >>> 0) || 1;
  }

  /** [0, 1) */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max] 整数 */
  int(min: number, max: number): number {
    if (max < min) [min, max] = [max, min];
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 以 p 的概率返回 true */
  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error('Rng.pick: 空数组');
    return arr[this.int(0, arr.length - 1)]!;
  }

  /** 原地洗牌（Fisher-Yates），返回同一数组 */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    }
    return arr;
  }

  /** 按权重挑选：weights 形如 { a: 3, b: 1 } */
  weighted<K extends string>(weights: Record<K, number>): K {
    const entries = Object.entries(weights) as [K, number][];
    const total = entries.reduce((s, [, w]) => s + w, 0);
    if (total <= 0) return entries[0]![0];
    let r = this.next() * total;
    for (const [k, w] of entries) {
      r -= w;
      if (r <= 0) return k;
    }
    return entries[entries.length - 1]![0];
  }

  /** 导出内部状态（用于快照存档） */
  getState(): number {
    return this.s;
  }

  /** 恢复内部状态（存档续玩用；与 getState() 配对） */
  setState(s: number): void {
    this.s = (s >>> 0) || 1;
  }
}

/** 从 masterSeed 派生一个具名流的种子（FNV-1a 变体，稳定且无依赖） */
export function deriveSeed(masterSeed: number, label: string, index = 0): number {
  let h = (masterSeed ^ 0x811c9dc5) >>> 0;
  const s = `${label}#${index}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 一整套分层随机流 */
export class RngStreams {
  readonly master: number;
  readonly shuffle: Rng;
  readonly drop: Rng;
  readonly ai: Rng;
  readonly map: Rng;
  readonly vfx: Rng;

  constructor(masterSeed: number, floorIndex = 0) {
    this.master = masterSeed >>> 0;
    this.shuffle = new Rng(deriveSeed(this.master, 'shuffle', floorIndex));
    this.drop = new Rng(deriveSeed(this.master, 'drop', floorIndex));
    this.ai = new Rng(deriveSeed(this.master, 'ai', floorIndex));
    this.map = new Rng(deriveSeed(this.master, 'map', floorIndex));
    this.vfx = new Rng(deriveSeed(this.master, 'vfx', floorIndex));
  }
}
