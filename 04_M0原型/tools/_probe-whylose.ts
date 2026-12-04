// 诊断：符修（或任意职业）在模拟里到底「输在哪」。
// 玩家实测符修接近 100% 胜率，而机器人只有 17.8% —— 差别要么在机器人决策，
// 要么在这套模拟本身。这个探针把每一局的死亡点摊开看：
//   ① 死于哪一层 / 哪种节点
//   ② 打死的到底是哪个编队（按击杀数排序）
//   ③ 进 Boss 前的血量分布
//   ④ 每层的「血量收支」：战斗掉了多少、休息/遗物回了多少
// 用法：node tools/_probe-whylose.ts [职业] [局数]
import { loadGameData } from '../src/data/loader.ts';
import { runFullRun } from '../src/sim/fullRun.ts';

const data = await loadGameData();
const classId = process.argv[2] ?? 'talisman';
const N = Number(process.argv[3] ?? 300);

const byNodeType = new Map<string, number>();
const byAct = new Map<number, number>();
const killer = new Map<string, number>();
let cleared = 0;
let bossDeaths = 0;
const bossHp: number[] = [];
const loseHpPerNode = new Map<string, { total: number; n: number }>();

for (let i = 0; i < N; i++) {
  const r = runFullRun(data, { classId, seed: 50_000 + i });
  if (r.cleared) { cleared++; continue; }
  const act = r.diedAtAct ?? 1;
  byAct.set(act, (byAct.get(act) ?? 0) + 1);
  const last = r.trace[r.trace.length - 1];
  if (last) {
    byNodeType.set(last.type, (byNodeType.get(last.type) ?? 0) + 1);
    if (last.type === 'boss') {
      bossDeaths++;
      bossHp.push(last.hpBefore);
    }
    if (last.enemies && last.enemies.length) {
      const key = `${last.type}: ${last.enemies.join(' + ')}`;
      killer.set(key, (killer.get(key) ?? 0) + 1);
    }
  }
}

// 血量收支：按节点类型统计每局累计掉血（只统计活着走完的节点，死亡节点单列）
const flows = new Map<string, { lost: number; gained: number; n: number }>();
for (let i = 0; i < N; i++) {
  const r = runFullRun(data, { classId, seed: 50_000 + i });
  r.trace.forEach((t, idx) => {
    const dead = idx === r.trace.length - 1 && !r.cleared;
    if (dead) return;
    const d = t.hpBefore - t.hpAfter;
    const f = flows.get(t.type) ?? { lost: 0, gained: 0, n: 0 };
    f.n++;
    if (d > 0) f.lost += d; else f.gained += -d;
    flows.set(t.type, f);
  });
}

console.log(`\n=== ${classId} · ${N} 局 · 基准难度 ===`);
console.log(`全通 ${(cleared / N * 100).toFixed(1)}%  ·  三层 Boss 前倒下 ${bossDeaths} 局`);
if (bossHp.length) {
  const avg = bossHp.reduce((a, b) => a + b, 0) / bossHp.length;
  bossHp.sort((a, b) => a - b);
  console.log(`进 Boss 时的血量：平均 ${avg.toFixed(1)} · 中位 ${bossHp[Math.floor(bossHp.length / 2)]} · 最低 ${bossHp[0]} · 最高 ${bossHp[bossHp.length - 1]}`);
}
console.log(`死亡分层：${[...byAct.entries()].sort((a, b) => a[0] - b[0]).map(([a, n]) => `${a}层 ${n}`).join(' · ')}`);
console.log(`死于节点类型：${[...byNodeType.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(' · ')}`);

console.log('\n--- 击杀榜（哪个编队打死的局数）---');
for (const [k, n] of [...killer.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
  console.log(`  ${String(n).padStart(4)} 局  ${k}`);
}

console.log('\n--- 血量收支（每个节点平均）---');
for (const [t, f] of [...flows.entries()].sort((a, b) => b[1].n - a[1].n)) {
  const lost = f.lost / f.n, gained = f.gained / f.n;
  console.log(`  ${t.padEnd(9)} 样本 ${String(f.n).padStart(6)}  平均掉血 ${lost.toFixed(2).padStart(6)}  平均回血 ${gained.toFixed(2).padStart(5)}  净值 ${(gained - lost).toFixed(2).padStart(6)}`);
}

// 血量轨迹：活到第几行时平均还剩多少血（看血是从哪一段开始崩的）
console.log('\n--- 平均血量轨迹（按层内行号）---');
const rows = new Map<string, { sum: number; n: number }>();
for (let i = 0; i < N; i++) {
  const r = runFullRun(data, { classId, seed: 50_000 + i });
  for (const t of r.trace) {
    const k = `${t.act}-${t.node}`;
    const e = rows.get(k) ?? { sum: 0, n: 0 };
    e.sum += t.hpAfter; e.n++;
    rows.set(k, e);
  }
}
for (let act = 1; act <= 3; act++) {
  const line: string[] = [];
  for (let node = 0; node < 15; node++) {
    const e = rows.get(`${act}-${node}`);
    line.push(e ? (e.sum / e.n).toFixed(0).padStart(3) : '  -');
  }
  console.log(`  ${act} 层 [行 1→15]  ${line.join(' ')}`);
}
