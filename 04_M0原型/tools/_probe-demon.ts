// 临时诊断：各职业在整局中的死亡位置分布。
import { loadGameData } from '../src/data/loader.ts';
import { runFullRun } from '../src/sim/fullRun.ts';

// 与 run.ts 的 NODE_SEQ 保持一致的节点顺序（15 节点）
const NODE_SEQ = ['battle', 'battle', 'event', 'battle', 'rest',
  'battle', 'treasure', 'rest', 'elite', 'battle',
  'event', 'shop', 'battle', 'rest', 'boss'];

const data = await loadGameData();
const N = Number(process.argv[2] ?? 300);

for (const classId of ['sword', 'demon', 'body']) {
  const hist = new Map<number, number>();
  let diedAct = 0;
  let hpAtBossSum = 0; let hpAtBossN = 0;
  for (let i = 0; i < N; i++) {
    const r = runFullRun(data, { classId, seed: 1000 + i });
    if (r.diedAtAct !== null) {
      diedAct++;
      hist.set(r.floorsCleared, (hist.get(r.floorsCleared) ?? 0) + 1);
    }
    if (r.hpAtBoss !== null) { hpAtBossSum += r.hpAtBoss; hpAtBossN++; }
  }
  console.log(`\n===== ${classId} =====  死亡 ${diedAct}/${N} · 到达Boss ${hpAtBossN} 次 · Boss 前均血 ${hpAtBossN ? (hpAtBossSum / hpAtBossN).toFixed(1) : '-'}`);
  const rows = [...hist.entries()].sort((a, b) => a[0] - b[0]);
  for (const [floor, n] of rows) {
    const t = NODE_SEQ[floor] ?? '?';
    console.log(`  清完 ${String(floor).padStart(2)} 节点后阵亡（下一个是 ${t}）：${String(n).padStart(3)} 次  ${'█'.repeat(Math.round(n / 2))}`);
  }
}
