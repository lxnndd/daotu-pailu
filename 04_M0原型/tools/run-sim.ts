#!/usr/bin/env node
// 跨层爬塔模拟 CLI：跑完整三局（3 层 × 15 节点），统计通关率与死亡分布
//
// 与试玩界面共用 core/run.ts 的同一套逻辑，唯一差异是"决策者"（这里是启发式机器人）。
//
// 用法：
//   node tools/run-sim.ts                       # 5 职业 × 200 局
//   node tools/run-sim.ts --games 1000          # 大样本
//   node tools/run-sim.ts --class body --verbose
//   node tools/run-sim.ts --skip-elite          # 模拟"绕开精英"的保命路线

import { loadGameData } from '../src/data/loader.ts';
import { runFullRun } from '../src/sim/fullRun.ts';

function arg(name: string, dflt: string | null = null): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : dflt;
}
const has = (name: string) => process.argv.includes(`--${name}`);

const data = loadGameData();
const GAMES = Number(arg('games', '200'));
const CLASS_FILTER = arg('class');
const VERBOSE = has('verbose');
const SKIP_ELITE = has('skip-elite');
const FORCE_ELITE = has('force-elite');
// 默认不强制：交给 fullRun 按血量自行决定（残血时绕行），这才是"中等水平玩家"的行为。
// --skip-elite 强制绕行、--force-elite 强制挑战，用于做对照实验。
const ELITE_OPT = FORCE_ELITE ? true : SKIP_ELITE ? false : undefined;
const SEED = Number(arg('seed', '12345'));
/** 难度阶梯档位（0 = 基准难度） */
const ASC = Number(arg('ascension', '0'));
/** 难度阶梯全档扫描：把 0~max 每一档都跑一遍，看曲线是不是单调、有没有断崖 */
const SWEEP = has('sweep');

const CLASSES = CLASS_FILTER ? [CLASS_FILTER] : Object.keys(data.balance.player.starting_deck_by_class);
const TOTAL_NODES = 45; // 3 层 × 15 节点

if (VERBOSE) {
  console.log(`\n=== 单局过程（${CLASSES[0]}，种子 12345，难度 ${ASC}）===`);
  runFullRun(data, { classId: CLASSES[0]!, seed: SEED, verbose: true, fightElite: ELITE_OPT, ascension: ASC });
  console.log('');
}

// ── 难度阶梯扫描：每一档单独跑一轮，只报分层通过率与职业极差 ──
if (SWEEP) {
  const MAX = (data.balance.ascension?.max_level as number) ?? 10;
  console.log(`\n=== 难度阶梯扫描（每档每职业 ${GAMES} 局）===\n`);
  console.log('难度'.padEnd(8) + '全通率'.padEnd(10) + '一层'.padEnd(9) + '二层'.padEnd(9) + '三层'.padEnd(9) + '职业极差(一层/二层)');
  console.log('-'.repeat(74));
  for (let lv = 0; lv <= MAX; lv++) {
    const rates: number[] = [];
    const p1s: number[] = []; const p2s: number[] = []; const p3s: number[] = [];
    for (const cls of CLASSES) {
      let cleared = 0; const died: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < GAMES; i++) {
        const r = runFullRun(data, { classId: cls, seed: 90000 + i * 7919, fightElite: ELITE_OPT, ascension: lv });
        if (r.cleared) cleared++;
        if (r.diedAtAct) died[r.diedAtAct - 1]++;
      }
      const reached2 = GAMES - died[0];
      const reached3 = reached2 - died[1];
      rates.push(cleared / GAMES);
      p1s.push(1 - died[0] / GAMES);
      p2s.push(reached2 > 0 ? 1 - died[1] / reached2 : 0);
      p3s.push(reached3 > 0 ? 1 - died[2] / reached3 : 0);
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const sp = (a: number[]) => Math.max(...a) - Math.min(...a);
    console.log(
      `${lv === 0 ? '基准' : 'N' + lv}`.padEnd(8) +
      `${(avg(rates) * 100).toFixed(1)}%`.padEnd(10) +
      `${(avg(p1s) * 100).toFixed(1)}%`.padEnd(9) +
      `${(avg(p2s) * 100).toFixed(1)}%`.padEnd(9) +
      `${(avg(p3s) * 100).toFixed(1)}%`.padEnd(9) +
      `${(sp(p1s) * 100).toFixed(1)} / ${(sp(p2s) * 100).toFixed(1)} pt`,
    );
  }
  console.log('');
  process.exit(0);
}

console.log(`\n=== 跨层爬塔模拟（每职业 ${GAMES} 局 × ${TOTAL_NODES} 节点 · 难度 ${ASC}${SKIP_ELITE ? ' · 绕开精英' : ''}）===\n`);
console.log(
  '职业'.padEnd(10) + '通关率'.padEnd(10) + '平均节点'.padEnd(11) +
  '死于一层/二层/三层'.padEnd(22) + '终局卡组'.padEnd(11) + '遗物',
);
console.log('-'.repeat(78));

const summary: Record<string, { clear: number; nodes: number; died: [number, number, number]; deck: number; relic: number; bossHp: number; reachedBoss: number }> = {};

for (const cls of CLASSES) {
  let cleared = 0, nodesSum = 0, deckSum = 0, relicSum = 0, bossHpSum = 0, reachedBoss = 0;
  const died: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < GAMES; i++) {
    const r = runFullRun(data, { classId: cls, seed: 90000 + i * 7919, fightElite: ELITE_OPT, ascension: ASC });
    if (r.cleared) cleared++;
    nodesSum += r.floorsCleared;
    deckSum += r.finalDeckSize;
    relicSum += r.relics;
    if (r.hpAtBoss !== null) { bossHpSum += r.hpAtBoss; reachedBoss++; }
    if (r.diedAtAct) died[r.diedAtAct - 1]++;
  }
  summary[cls] = { clear: cleared / GAMES, nodes: nodesSum / GAMES, died, deck: deckSum / GAMES, relic: relicSum / GAMES, bossHp: reachedBoss ? bossHpSum / reachedBoss : 0, reachedBoss: reachedBoss / GAMES };
  console.log(
    cls.padEnd(10) +
    `${((cleared / GAMES) * 100).toFixed(1)}%`.padEnd(10) +
    `${(nodesSum / GAMES).toFixed(1)}`.padEnd(11) +
    `${died[0]} / ${died[1]} / ${died[2]}`.padEnd(22) +
    `${(deckSum / GAMES).toFixed(1)} 张`.padEnd(11) +
    `${(relicSum / GAMES).toFixed(1)}`.padEnd(8) +
    `${((reachedBoss / GAMES) * 100).toFixed(0)}% / ${(reachedBoss ? bossHpSum / reachedBoss : 0).toFixed(0)} 血`,
  );
}

const rates = Object.values(summary).map((s) => s.clear);
const spread = Math.max(...rates) - Math.min(...rates);
const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
console.log(`\n★ 三层全通率：平均 ${(avg * 100).toFixed(1)}%（设计目标 5~15%）· 职业极差 ${(spread * 100).toFixed(1)} pt（目标 < 8）`);

// 分层通过率：比"全通率"更能定位问题出在哪一层
console.log('\n★ 分层通过率（进入该层的局中，通过该层的比例）：');
const p1s: number[] = []; const p2s: number[] = []; const p3s: number[] = [];
for (const cls of CLASSES) {
  const s = summary[cls]!;
  const reached2 = GAMES - s.died[0];
  const reached3 = reached2 - s.died[1];
  const p1 = 1 - s.died[0] / GAMES;
  const p2 = reached2 > 0 ? 1 - s.died[1] / reached2 : 0;
  const p3 = reached3 > 0 ? 1 - s.died[2] / reached3 : 0;
  p1s.push(p1); p2s.push(p2); p3s.push(p3);
  console.log(
    `${cls.padEnd(10)} 一层 ${(p1 * 100).toFixed(1)}%`.padEnd(24) +
    `二层 ${(p2 * 100).toFixed(1)}%`.padEnd(16) +
    `三层 ${(p3 * 100).toFixed(1)}%`.padEnd(16) +
    `（到达率 ${(reached2 / GAMES * 100).toFixed(0)}% / ${(reached3 / GAMES * 100).toFixed(0)}%）`,
  );
}
const avgOf = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const spreadOf = (a: number[]) => Math.max(...a) - Math.min(...a);
console.log(`\n各层平均通过率：一层 ${(avgOf(p1s) * 100).toFixed(1)}% · 二层 ${(avgOf(p2s) * 100).toFixed(1)}% · 三层 ${(avgOf(p3s) * 100).toFixed(1)}%`);
console.log(`各层职业极差：一层 ${(spreadOf(p1s) * 100).toFixed(1)} pt · 二层 ${(spreadOf(p2s) * 100).toFixed(1)} pt · 三层 ${(spreadOf(p3s) * 100).toFixed(1)} pt`);

const totalDied = Object.values(summary).reduce((a, s) => a + s.died.reduce((x, y) => x + y, 0), 0);
if (totalDied > 0) {
  const byAct = [0, 1, 2].map((i) => Object.values(summary).reduce((a, s) => a + s.died[i]!, 0));
  console.log(`死亡分布：一层 ${byAct[0]} · 二层 ${byAct[1]} · 三层 ${byAct[2]}`);
}
console.log('');
