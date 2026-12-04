// 只跑「选路」不跑战斗，统计机器人实际走出的节点构成。
// 用途：改造路线系统后，确认分层通过率的变化是不是因为节点构成变了。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import {
  createRun, reachableCols, chooseNode, enterNode, advanceNode,
  type RunState, type NodeType,
} from '../src/core/run.ts';

const data = loadGameData();
const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];
const GAMES = Number(process.argv.find((a) => a.startsWith('--games='))?.slice(8) ?? 200);

for (const classId of CLASSES) {
  const tally: Record<string, number> = {};
  const perAct: Record<number, Record<string, number>> = { 1: {}, 2: {}, 3: {} };
  for (let g = 0; g < GAMES; g++) {
    const rng = new Rng(1000 + g);
    const run: RunState = createRun(data, { classId, seed: 1000 + g, rng });
    let guard = 0;
    // 用「满血」当作最理想情况：只反映地图本身给出的构成上限
    run.hp = run.maxHp;
    while (guard++ < 60 && run.act <= 3) {
      const cols = reachableCols(run);
      const row = run.maps[run.act - 1]?.rows[run.nodeIndex];
      if (!cols.length || !row) break;
      const hpPct = run.hp / run.maxHp;
      const score = (t: NodeType): number => {
        switch (t) {
          case 'rest': return hpPct < 0.75 ? 120 : 78;
          case 'treasure': return 80;
          case 'shop': return run.gold >= 100 ? 62 : 45;
          case 'event': return 55;
          case 'battle': return 50;
          case 'elite': return hpPct >= 0.8 ? 72 : 5;
          case 'boss': return 0;
        }
      };
      const best = cols.map((c) => ({ c, t: row[c]!.type }))
        .sort((a, b) => score(b.t) - score(a.t) || a.c - b.c)[0]!;
      chooseNode(run, best.c);
      const type = enterNode(data, run, rng);
      if (type === null) break;
      tally[type] = (tally[type] ?? 0) + 1;
      perAct[run.act]![type] = (perAct[run.act]![type] ?? 0) + 1;
      advanceNode(data, run);
    }
  }
  const fmt = (o: Record<string, number>) =>
    Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / GAMES).toFixed(1)}`).join(' · ');
  console.log(`${classId.padEnd(9)} 每局：${fmt(tally)}`);
  for (const a of [1, 2, 3]) console.log(`          第${a}层：${fmt(perAct[a]!)}`);
}
console.log('\n（数字 = 每局平均走过几个该类节点；战斗数 = battle + elite + boss）');
