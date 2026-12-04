// 临时诊断：每职业跑 N 局完整爬塔，看「死在几层」「是否走到 Boss」「到 Boss 时还剩多少血」。
import { loadGameData } from '../src/data/loader.ts';
import { runFullRun } from '../src/sim/fullRun.ts';

const data = await loadGameData();
const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];
const N = 300;

for (const classId of CLASSES) {
  const byAct = new Map<number, number>();
  let cleared = 0, reachedBoss = 0, hpAtBossSum = 0, bossFightWon = 0, battles = 0;
  for (let i = 0; i < N; i++) {
    const r = runFullRun(data, { classId, seed: 40_000 + i });
    battles += r.battlesWon;
    if (r.hpAtBoss !== null) {
      reachedBoss++;
      hpAtBossSum += r.hpAtBoss;
      // hpAtBoss 不为 null 且通关了 = 打赢了本层 Boss
    }
    if (r.cleared) { cleared++; bossFightWon += 3; continue; }
    const act = r.diedAtAct ?? 1;
    byAct.set(act, (byAct.get(act) ?? 0) + 1);
    // 通关层数达到该层说明 Boss 打过了
    bossFightWon += r.floorsCleared;
  }
  const acts = [...byAct.entries()].sort((a, b) => a[0] - b[0])
    .map(([a, n]) => `${a}层 ${String(n).padStart(3)}`).join(' · ');
  console.log(
    `${classId.padEnd(9)} 通关 ${(cleared / N * 100).toFixed(1).padStart(5)}%  ` +
    `走到 Boss ${(reachedBoss / N * 100).toFixed(1).padStart(5)}%  ` +
    `到 Boss 均血 ${(hpAtBossSum / Math.max(1, reachedBoss)).toFixed(1).padStart(5)}  ` +
    `平均胜场 ${(battles / N).toFixed(1)}`,
  );
  console.log(`          死亡分层：${acts || '无'}`);
}
