#!/usr/bin/env node
// 单卡贡献统计：找出「必选卡」与「死卡」
//
// 方法（观察性统计）：对每个职业跑 N 局，每局的"成长卡组"由随机 15 张职业卡构成，
// 记录每张卡是否出场与胜负，然后计算：
//   含该卡时的胜率 − 不含该卡时的胜率 = 该卡的胜率贡献
// 同时输出使用率（出场率）—— 使用率≈0 是死卡，贡献值过高是必选卡。
//
// 这正是 Mega Crit 在 GDC 2019 强调的两个核心指标（卡牌被选取频率 / 对获胜卡组的影响力）。
//
// 用法：node tools/card-stats.ts [--games 800] [--class sword] [--enemies act1_fallen_sword] [--picks 15]

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { runBattle } from '../src/sim/bot.ts';
import { runFullRun } from '../src/sim/fullRun.ts';

function arg(name: string, dflt: string | null = null): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : dflt;
}

const data = loadGameData();
const GAMES = Number(arg('games', '800'));
const PICKS = Number(arg('picks', '15'));
const CLASS_FILTER = arg('class');
const ENEMIES = (arg('enemies', 'act1_fallen_sword') ?? '').split(',').filter(Boolean);
const MODE = arg('mode', 'random');
const ASCENSION = Number(arg('ascension', '0'));

const CLASSES = CLASS_FILTER
  ? [CLASS_FILTER]
  : Object.keys(data.balance.player.starting_deck_by_class);

// ─────────────── 模式二：选胜 / 跳胜（对标杀戮尖塔 2 的 win-when-picked / win-when-skipped）───────────────
// 做法：跑完整爬塔（runFullRun），每次「战后三选一」记录候选与被选中的那张；
// 一局结束后按最终胜负回填：该卡「被选中的局」与「出现在候选但被跳过的局」的胜率差 = 这张牌带得动带不动。
// 与随机卡组模式（mode=random）的区别：这里模拟的是**玩家的真实选择行为**，不是随机发牌。
function runPickMode(): void {
  interface PickStat { id: string; appear: number; picked: number; pickedWin: number; skipped: number; skippedWin: number }
  const all = new Map<string, PickStat>();

  console.log(`\n=== 选胜 / 跳胜统计（每职业 ${GAMES} 局 · 飞升 N${ASCENSION} · 机器人按卡牌价值选牌）===\n`);

  for (const cls of CLASSES) {
    const stats = new Map<string, PickStat>();
    const get = (id: string): PickStat => {
      let s = stats.get(id);
      if (!s) { s = { id, appear: 0, picked: 0, pickedWin: 0, skipped: 0, skippedWin: 0 }; stats.set(id, s); }
      return s;
    };

    for (let i = 0; i < GAMES; i++) {
      const seed = 90000 + i * 7919;
      const events: { choices: string[]; picked: string }[] = [];
      const r = runFullRun(data, {
        classId: cls, seed, ascension: ASCENSION,
        onReward: (choices, picked) => events.push({ choices, picked }),
      });
      const won = r.cleared;
      for (const ev of events) {
        for (const id of ev.choices) {
          const s = get(id);
          s.appear++;
          if (id === ev.picked) { s.picked++; if (won) s.pickedWin++; }
          else { s.skipped++; if (won) s.skippedWin++; }
        }
      }
    }

    const rows = [...stats.values()].map((s) => {
      const pickRate = s.appear ? s.picked / s.appear : 0;
      const winPick = s.picked ? s.pickedWin / s.picked : 0;
      const winSkip = s.skipped ? s.skippedWin / s.skipped : 0;
      return { ...s, pickRate, winPick, winSkip, delta: winPick - winSkip };
    }).filter((r) => r.appear >= 20)
      .sort((a, b) => b.delta - a.delta);

    console.log(`\n──── ${cls}（参与统计 ${rows.length} 张，出现≥20 次）────`);
    console.log('  卡名'.padEnd(20) + '出现'.padEnd(8) + '选取率'.padEnd(9) + '选胜'.padEnd(9) + '跳胜'.padEnd(9) + '胜率差');
    for (const r of rows) {
      const name = data.i18n[`card.${r.id}.name`] ?? r.id;
      const flag = r.delta > 0.10 ? '  ⬆ 强' : r.delta < -0.05 ? '  ⬇ 坑卡' : '';
      console.log(
        `  ${name.padEnd(16)}${String(r.appear).padStart(5)}   ` +
        `${(r.pickRate * 100).toFixed(0).padStart(5)}%   ` +
        `${(r.winPick * 100).toFixed(1).padStart(6)}%   ` +
        `${(r.winSkip * 100).toFixed(1).padStart(6)}%   ` +
        `${(r.delta * 100 >= 0 ? '+' : '')}${(r.delta * 100).toFixed(1)}%${flag}`,
      );
    }
    for (const r of rows) all.set(`${cls}:${r.id}`, r);
  }

  console.log('\n说明：');
  console.log('  选取率 = 出现时被机器人选中的比例（低选取 + 高胜率差 = 冷门强卡）；');
  console.log('  胜率差 = 选胜 − 跳胜，对标 sts2log 的同名指标；> +10% 提示该卡明显带得动，< −5% 提示可能是坑卡。');
  console.log('  局限：机器人按静态卡牌价值选牌，不吃「卡组协同」，所以协同类卡会被低估。\n');
  void all;
}

if (MODE === 'pick') { runPickMode(); process.exit(0); }

interface Stat {
  id: string;
  inGames: number; inWins: number; inHp: number;
  outGames: number; outWins: number; outHp: number;
}

console.log(`\n=== 单卡胜率贡献统计（每职业 ${GAMES} 局，成长卡组 +${PICKS} 张，对手 ${ENEMIES.join('+')}）===\n`);

for (const cls of CLASSES) {
  const pool = [...data.cards.values()].filter(
    (c) => c.class === cls && c.rarity !== 'basic',
  );
  if (!pool.length) continue;

  const stats = new Map<string, Stat>();
  for (const c of pool) {
    stats.set(c.id, { id: c.id, inGames: 0, inWins: 0, inHp: 0, outGames: 0, outWins: 0, outHp: 0 });
  }

  for (let i = 0; i < GAMES; i++) {
    const rng = new Rng(31337 + i * 104729);
    const picks: string[] = [];
    for (let k = 0; k < PICKS; k++) picks.push(rng.pick(pool).id);
    const r = runBattle(data, { classId: cls, enemyIds: ENEMIES, seed: 31337 + i * 104729, rng, extraCardIds: picks });
    const present = new Set(picks);
    const hpPct = r.hpLeft / r.maxHp;
    for (const [id, st] of stats) {
      if (present.has(id)) {
        st.inGames++; if (r.victory) st.inWins++; st.inHp += hpPct;
      } else {
        st.outGames++; if (r.victory) st.outWins++; st.outHp += hpPct;
      }
    }
  }

  const rows = [...stats.values()].map((st) => {
    const inRate = st.inGames ? st.inWins / st.inGames : 0;
    const outRate = st.outGames ? st.outWins / st.outGames : 0;
    const inHp = st.inGames ? st.inHp / st.inGames : 0;
    const outHp = st.outGames ? st.outHp / st.outGames : 0;
    return {
      id: st.id,
      usage: st.inGames / GAMES,
      winRate: inRate,
      contribution: inRate - outRate,
      // 辅助指标：即使胜率封顶（全胜/全负）也能区分强弱
      hpDelta: inHp - outHp,
      avgHp: inHp,
    };
  }).sort((a, b) => (b.contribution - a.contribution) || (b.hpDelta - a.hpDelta));

  console.log(`\n──── ${cls}（卡池 ${pool.length} 张）────`);
  console.log('  卡名'.padEnd(22) + '出场率'.padEnd(9) + '含此卡胜率'.padEnd(12) + '胜率贡献'.padEnd(11) + '剩余生命差');
  for (const r of rows) {
    const name = data.i18n[`card.${r.id}.name`] ?? r.id;
    const flag = (r.contribution > 0.15 || r.hpDelta > 0.12) ? '  ⬆ 过强？'
      : (r.contribution < -0.05 || r.hpDelta < -0.06) ? '  ⬇ 偏弱' : '';
    console.log(
      `  ${name.padEnd(18)}${(r.usage * 100).toFixed(0).padStart(5)}%  ` +
      `${(r.winRate * 100).toFixed(1).padStart(7)}%    ` +
      `${(r.contribution * 100 >= 0 ? '+' : '')}${(r.contribution * 100).toFixed(1)}%`.padEnd(11) +
      `${(r.hpDelta * 100 >= 0 ? '+' : '')}${(r.hpDelta * 100).toFixed(1)}%${flag}`,
    );
  }
}

console.log('\n说明：出场率由随机卡组决定（应接近均等），因此该表主要看「胜率贡献」。');
console.log('      贡献 > +15% 提示可能过强（必选卡）；长期为负提示偏弱（近死卡）。');
console.log('      注意：本统计是观察性的，未控制卡组协同，需结合人工判断。\n');
