// N10 失败局诊断：跑若干局，挑典型失败样本看机器人死在哪、卡组长什么样
import { loadGameData } from '../src/data/loader.ts';
import { runFullRun } from '../src/sim/fullRun.ts';
const cn = (id: string) => (data.i18n[(data.cards.get(id) as any)?.name_key] ?? id) as string;

const data = loadGameData();
const GAMES = Number(process.env.GAMES ?? 40);
const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];

interface Fail { cls: string; seed: number; act: number; floors: number; trace: any[]; deck: string[]; relics: string[]; battles: number; }
const fails: Fail[] = [];
const total = { games: 0, clears: 0 };

for (const cls of CLASSES) {
  for (let i = 0; i < GAMES; i++) {
    const seed = 600000 + i * 7919 + CLASSES.indexOf(cls) * 104729;
    const r = runFullRun(data, { classId: cls, seed, ascension: 10 });
    total.games++;
    if (r.cleared) { total.clears++; continue; }
    fails.push({ cls, seed, act: r.act, floors: r.floorsCleared, trace: r.trace, deck: r.finalDeck, relics: r.finalRelics, battles: r.battlesWon });
  }
}

console.log(`N10 模拟：${total.games} 局，通关 ${total.clears}（${(total.clears / total.games * 100).toFixed(1)}%），失败 ${fails.length}`);

// 按「死亡时所在层」统计
const byAct = new Map<number, number>();
for (const f of fails) byAct.set(f.act, (byAct.get(f.act) ?? 0) + 1);
console.log('死亡层分布:', [...byAct.entries()].sort((a, b) => a[0] - b[0]).map(([a, n]) => `第${a}层 ${n}`).join(' · '));

// 卡组统计：失败局的卡出现频率
const cardCount = new Map<string, number>();
for (const f of fails) for (const id of f.deck) cardCount.set(id, (cardCount.get(id) ?? 0) + 1);
const top = [...cardCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log('\n失败局里最常见的卡（出现局数 / 失败局数）:');
for (const [id, n] of top) console.log(`  ${cn(id).padEnd(12)} ${n}/${fails.length}`);

// 卡组张数分布
const sizes = fails.map((f) => f.deck.length).sort((a, b) => a - b);
const avg = (sizes.reduce((a, b) => a + b, 0) / sizes.length).toFixed(1);
console.log(`\n失败局终局卡组：平均 ${avg} 张（最小 ${sizes[0]}，最大 ${sizes[sizes.length - 1]}）`);

// 典型样本：最早死 / 中段 / 最接近胜利
const sorted = [...fails].sort((a, b) => a.floors - b.floors);
const picks = [sorted[0], sorted[Math.floor(sorted.length * 0.35)], sorted[Math.floor(sorted.length * 0.7)], sorted[sorted.length - 1]];
const seen = new Set<number>();
for (const f of picks) {
  if (!f || seen.has(f.seed)) continue;
  seen.add(f.seed);
  console.log(`\n════ 典型失败：${f.cls} · seed=${f.seed} · 倒在第三层`.replace('第三层', `第 ${f.act} 层`) + `（通关节点 ${f.floors}） ════`);
  console.log('  终局卡组:', f.deck.map((id) => cn(id)).join('、'));
  console.log('  遗物:', f.relics.join(', '));
  const actRows = f.trace.filter((t) => t.act === f.act);
  for (const t of actRows) {
    const en = t.enemies ? ` vs ${t.enemies.join(',')}` : '';
    const drop = t.hpBefore - t.hpAfter;
    console.log(`  ${t.act}-${String(t.node).padStart(2)} ${t.type.padEnd(8)} hp ${t.hpBefore}→${t.hpAfter}${drop ? ` (-${drop})` : ''}${en}`);
  }
}
