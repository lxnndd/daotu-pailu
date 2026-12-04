// 临时诊断：把「一层 Boss 战」单独隔离出来，
// 区分「职业与 Boss 相性差」和「进 Boss 前血量被磨太多」两种可能。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun } from '../src/core/run.ts';
import { runBattle } from '../src/sim/bot.ts';

const data = await loadGameData();
const act1: any = data.encounters.get(1);
const enemyIds: string[] = act1.boss.enemies;
console.log(`一层编队：简单池 ${act1.easy_pool.length} · 困难池 ${act1.hard_pool.length} · 精英 ${act1.elites.length}`);
console.log(`一层 Boss = [${enemyIds.join(' ')}]`);

const N = 200;
console.log(`\n一层 Boss 编队 = [${enemyIds.join(' ')}] · 每档 ${N} 局\n`);
console.log('职业      血量 55%      血量 70%      血量 85%      满血');
for (const classId of ['sword', 'talisman', 'alchemy', 'body', 'demon']) {
  const cells: string[] = [];
  for (const pct of [0.55, 0.7, 0.85, 1.0]) {
    let win = 0;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(5000 + i);
      const run = createRun(data, { classId, seed: 5000 + i, ascension: 0, rng });
      const startHp = Math.max(1, Math.round(run.maxHp * pct));
      const r = runBattle(data, {
        classId, enemyIds, seed: 7000 + i, rng,
        deckCardIds: [...run.deck], upgradedIds: [...run.upgraded],
        startHp, relicIds: [...run.relics],
        ascension: run.mods, reviveAllowed: true,
      });
      if (r.victory) win++;
    }
    cells.push(`${((win / N) * 100).toFixed(0).padStart(3)}%`);
  }
  console.log(`${classId.padEnd(9)} ${cells.join('      ')}`);
}
