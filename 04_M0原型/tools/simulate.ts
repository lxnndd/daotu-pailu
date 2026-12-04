#!/usr/bin/env node
// 自动对局模拟器：批量跑战斗，输出胜率与回合分布，用于平衡验证
// 用法：
//   node tools/simulate.ts                          # 默认：5 职业 × 3 种编队 × 500 局
//   node tools/simulate.ts --games 2000             # 指定局数
//   node tools/simulate.ts --class sword --enemies act1_ooze --games 500
//   node tools/simulate.ts --all-encounters          # 跑第一层全部编队

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { runBattle } from '../src/sim/bot.ts';

interface Args {
  games: number;
  classId: string | null;
  enemies: string[] | null;
  allEncounters: boolean;
  verbose: boolean;
  growth: number;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { games: 500, classId: null, enemies: null, allEncounters: false, verbose: false, growth: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--games') a.games = Number(argv[++i]);
    else if (k === '--class') a.classId = argv[++i] ?? null;
    else if (k === '--enemies') a.enemies = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (k === '--all-encounters') a.allEncounters = true;
    else if (k === '--verbose') a.verbose = true;
    else if (k === '--growth') a.growth = Number(argv[++i]);
  }
  return a;
}

const args = parseArgs(process.argv.slice(2));
const data = loadGameData();

const CLASSES = Object.keys(data.balance.player.starting_deck_by_class);
// 编队暂以第一层代表编队为准（与 source/entities.mjs 一致）
const ENCOUNTERS: Record<string, string[]> = {
  '普通·灵液妖': ['act1_ooze'],
  '普通·山匪+灰狼': ['act1_bandit', 'act1_wolf'],
  '普通·石像鬼+骷髅': ['act1_gargoyle', 'act1_skeleton'],
  '精英·山匪头目': ['act1_bandit_leader'],
  '精英·铁甲卫': ['act1_iron_guard'],
  'Boss·堕剑仙': ['act1_fallen_sword'],
};

interface Row {
  cls: string;
  enc: string;
  games: number;
  wins: number;
  avgTurns: number;
  avgHpLeft: number;
  avgHpPct: number;
  unimplemented: Set<string>;
  warnings: Set<string>;
}

function runOne(cls: string, encName: string, enemyIds: string[], games: number): Row {
  const row: Row = {
    cls, enc: encName, games, wins: 0, avgTurns: 0, avgHpLeft: 0, avgHpPct: 0,
    unimplemented: new Set(), warnings: new Set(),
  };
  let turns = 0;
  let hp = 0;
  for (let i = 0; i < games; i++) {
    const seed = 1000 + i * 7919;
    const rng = new Rng(seed);
    const r = runBattle(data, { classId: cls, enemyIds, seed, rng, extraCards: args.growth });
    if (r.victory) row.wins++;
    turns += r.turns;
    hp += r.hpLeft;
    for (const u of r.tracker.unimplemented) row.unimplemented.add(u);
    for (const w of r.tracker.warnings) row.warnings.add(w);
  }
  row.avgTurns = turns / games;
  row.avgHpLeft = hp / games;
  const maxHp = (data.balance.player.starting_hp as number) || 80;
  row.avgHpPct = (hp / games / maxHp) * 100;
  return row;
}

const classes = args.classId ? [args.classId] : CLASSES;
const encounters: [string, string[]][] = args.enemies
  ? [[args.enemies.join('+'), args.enemies]]
  : args.allEncounters
    ? Object.entries(ENCOUNTERS)
    : [['普通·灵液妖', ENCOUNTERS['普通·灵液妖']!], ['精英·山匪头目', ENCOUNTERS['精英·山匪头目']!], ['Boss·堕剑仙', ENCOUNTERS['Boss·堕剑仙']!]];

console.log(`\n=== 自动对局模拟（每格 ${args.games} 局，机器人=贪心策略${args.growth ? `，额外成长 ${args.growth} 张卡` : '，仅起始卡组'}）===\n`);
const header = ['职业'.padEnd(10), ...encounters.map(([n]) => n.padEnd(16))].join('');
console.log(header);
console.log('-'.repeat(header.length));

const allUnimpl = new Set<string>();
const allWarn = new Set<string>();
const rows: Row[] = [];

for (const cls of classes) {
  const cells: string[] = [];
  for (const [encName, enemyIds] of encounters) {
    const row = runOne(cls, encName, enemyIds, args.games);
    rows.push(row);
    for (const u of row.unimplemented) allUnimpl.add(u);
    for (const w of row.warnings) allWarn.add(w);
    cells.push(`${((row.wins / row.games) * 100).toFixed(1)}%`.padEnd(16));
  }
  console.log(cls.padEnd(10) + cells.join(''));
}

console.log('\n--- 明细（胜率 / 平均回合 / 平均剩余生命）---');
for (const r of rows) {
  console.log(
    `${r.cls.padEnd(8)} vs ${r.enc.padEnd(18)} 胜率 ${((r.wins / r.games) * 100).toFixed(1)}%` +
    `  回合 ${r.avgTurns.toFixed(1)}  剩余 ${r.avgHpLeft.toFixed(1)} (${r.avgHpPct.toFixed(0)}%)`,
  );
}

if (allUnimpl.size) {
  console.log('\n⚠️ 未实现的效果原语：');
  for (const u of [...allUnimpl].sort()) console.log('   - ' + u);
} else {
  console.log('\n✅ 所有用到的效果原语均已实现');
}

if (allWarn.size) {
  console.log('\n⚠️ 警告：');
  for (const w of [...allWarn].sort().slice(0, 20)) console.log('   - ' + w);
}
console.log('');
