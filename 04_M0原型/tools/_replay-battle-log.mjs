// 回放录制器导出的战斗日志：用机器人按同 seed / 卡组 / 遗物重打一遍，方便复现与「喂测试数据」
// 用法：
//   node tools/_replay-battle-log.mjs <导出的 daotu-battlelog-*.json>
// 输出：每场战斗的录制结果 vs 机器人复现结果（胜/负、回合数、剩余生命），以及 anomaly 摘要。
import { readFileSync } from 'node:fs';
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun } from '../src/core/run.ts';
import { runBattle } from '../src/sim/bot.ts';

const file = process.argv[2];
if (!file) {
  console.error('用法: node tools/_replay-battle-log.mjs <battlelog.json>');
  process.exit(1);
}
const rec = JSON.parse(readFileSync(file, 'utf8'));
const data = loadGameData();

console.log(`录制文件：${file}`);
console.log(`战斗 ${rec.battles?.length ?? 0} 场；异常 ${rec.anomalies?.length ?? 0} 条\n`);

for (const [i, b] of (rec.battles || []).entries()) {
  const rng = new Rng((b.seed ?? 1) >>> 0);
  const run = createRun(data, {
    classId: b.classId,
    seed: (b.seed ?? 1) >>> 0,
    ascension: b.ascension ?? 0,
    rng,
  });
  let res;
  try {
    res = runBattle(data, {
      classId: b.classId,
      enemyIds: b.enemyIds,
      seed: (b.seed ?? 1) >>> 0,
      rng,
      deckCardIds: b.deck,
      upgradedIds: b.upgraded,
      relicIds: b.relics,
      ascension: run.mods,
      startHp: b.final?.maxHp ?? run.maxHp,
      reviveAllowed: true,
    });
  } catch (e) {
    console.log(`#${i + 1} 复现失败: ${e.message}`);
    continue;
  }
  const recResult = b.result ?? 'unknown';
  const same = recResult === 'victory' ? res.victory : recResult === 'defeat' ? !res.victory : null;
  console.log(
    `#${i + 1} ${b.classId} vs ${b.enemyIds.join(',')} seed=${b.seed}` +
    ` | 录制: ${recResult} | 机器人: ${res.victory ? 'victory' : 'defeat'}(${res.turns} 回合, hp ${res.hpLeft})` +
    ` | ${same === null ? '—' : same ? '✔ 一致' : '✘ 不一致'}`,
  );
  if (b.anomalies?.length) {
    console.log(`    异常 ${b.anomalies.length} 条，最后一条：turn ${b.anomalies.at(-1).turn} logsThisTurn=${b.anomalies.at(-1).logsThisTurn}`);
    for (const line of b.anomalies.at(-1).recentLog?.slice(-8) ?? []) console.log(`      · ${line}`);
  }
}
