// 临时诊断：一层每个节点的平均掉血/回血，按职业对比（用 runFullRun 的 trace）。
import { loadGameData } from '../src/data/loader.ts';
import { runFullRun } from '../src/sim/fullRun.ts';

const data = await loadGameData();
const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];
const N = 300;

for (const classId of CLASSES) {
  // 只统计走了同一套节点类型的样本：按「节点序号 + 类型」聚合
  const acc = new Map<string, { n: number; delta: number }>();
  for (let i = 0; i < N; i++) {
    const r = runFullRun(data, { classId, seed: 40_000 + i });
    for (const t of r.trace) {
      if (t.act !== 1) continue;
      const key = `${String(t.node).padStart(2)} ${t.type}`;
      const a = acc.get(key) ?? { n: 0, delta: 0 };
      a.n++;
      a.delta += t.hpAfter - t.hpBefore;
      acc.set(key, a);
    }
  }
  const rows = [...acc.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k} n=${String(v.n).padStart(3)} Δ=${(v.delta / v.n).toFixed(1).padStart(6)}`);
  const total = [...acc.values()].reduce((s, v) => s + v.delta, 0) / N;
  console.log(`\n${classId}  一层平均净掉血 ${total.toFixed(1)}`);
  console.log('  ' + rows.join('\n  '));
}
