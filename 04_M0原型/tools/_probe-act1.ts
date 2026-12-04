// 临时诊断：五个职业用**起始卡组**打一层普通编队，看谁一开始就落后。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun } from '../src/core/run.ts';
import { runBattle } from '../src/sim/bot.ts';

const data = await loadGameData();
const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];
const N = 300;

// 一层的困难池才是常态（前 2 场才用简单池），两种都测
for (const poolName of ['easy_pool', 'hard_pool'] as const) {
  console.log(`\n=== 一层 ${poolName} · 起始卡组 · 每职业 ${N} 局 ===`);
  for (const classId of CLASSES) {
    const enc = data.encounters.get(1)!;
    const pool = enc[poolName] as Array<{ enemies: string[] }>;
    let wins = 0, hpLost = 0, turns = 0;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(7000 + i);
      const run = createRun(data, { classId, seed: 7000 + i, rng, ascension: 0 });
      const enemyIds = pool[i % pool.length]!.enemies;
      const r = runBattle(data, {
        classId, enemyIds, seed: 9000 + i, rng,
        deckCardIds: [...run.deck], upgradedIds: [], startHp: run.hp,
        relicIds: [...run.relics], ascension: run.mods, reviveAllowed: true,
      });
      if (r.victory) wins++;
      hpLost += run.hp - r.hpLeft;
      turns += r.turns;
    }
    console.log(
      `${classId.padEnd(9)} 胜率 ${(wins / N * 100).toFixed(1).padStart(5)}%  ` +
      `平均掉血 ${(hpLost / N).toFixed(1).padStart(5)}  ` +
      `平均回合 ${(turns / N).toFixed(1)}`,
    );
  }
}
