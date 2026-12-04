// 卡池探针：验证「随从牌是独立牌库、与职业牌平分战斗/事件/商店的概率」真的生效。
//
// 起因：玩家（m05865）要求随从牌不能被混进职业牌池，但（m06044）它又必须
// 「和职业牌平分战斗、事件、商店的概率」。上一轮把随从牌的 class 标成 'minion' 之后，
// run.ts 的三处卡池过滤都只认 (class === 本职 || class === 'neutral')，
// **随从牌在整局里一张都拿不到** —— 这个工具就是用来钉死这件事的。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, rollCardChoices, buildShop, cardPoolOf, rollCardPool } from '../src/core/run.ts';

const data = await loadGameData();
const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];

console.log('=== ① 池子是否真的分开 ===');
for (const cls of CLASSES) {
  const run = createRun(data, { classId: cls, seed: 1, rng: new Rng(1) });
  const cp = cardPoolOf(data, run, 'class');
  const mp = cardPoolOf(data, run, 'minion');
  const overlap = cp.filter((c) => mp.some((m) => m.id === c.id));
  const bad = cp.filter((c) => c.class === 'minion');
  console.log(
    `${cls.padEnd(9)} 职业池 ${String(cp.length).padStart(3)} 张 · 随从池 ${mp.length} 张` +
    ` · 交集 ${overlap.length} · 职业池里混进的随从 ${bad.length}`,
  );
}

console.log('\n=== ② 掷池子的比例（理论 50/50）===');
{
  const run = createRun(data, { classId: 'sword', seed: 7, rng: new Rng(7) });
  const rng = new Rng(99);
  let minion = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) if (rollCardPool(data, run, rng) === 'minion') minion++;
  console.log(`随从池 ${(minion / N * 100).toFixed(1)}% / 职业池 ${((N - minion) / N * 100).toFixed(1)}%`);
}

console.log('\n=== ③ 战斗奖励里随从牌的实际占比 ===');
for (const cls of CLASSES) {
  const rng = new Rng(1234);
  const run = createRun(data, { classId: cls, seed: 1234, rng });
  let minionCards = 0, total = 0, decksWithMinion = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const ch = rollCardChoices(data, run, rng, i % 5 === 0 ? 'elite' : 'normal');
    const m = ch.filter((id) => data.cards.get(id)?.class === 'minion').length;
    minionCards += m; total += ch.length;
    if (m > 0) decksWithMinion++;
  }
  console.log(
    `${cls.padEnd(9)} 随从牌 ${(minionCards / total * 100).toFixed(1)}%` +
    ` · ${(decksWithMinion / N * 100).toFixed(1)}% 的三选一里至少有一张随从`,
  );
}

console.log('\n=== ④ 商店货架 ===');
{
  const rng = new Rng(555);
  const run = createRun(data, { classId: 'talisman', seed: 555, rng });
  let minion = 0, total = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    for (const it of buildShop(data, run, rng)) {
      if (it.kind !== 'card') continue;
      total++;
      if (data.cards.get(it.id)?.class === 'minion') minion++;
    }
  }
  console.log(`商店卡位 ${total} 个，其中随从牌 ${minion} 个（${(minion / total * 100).toFixed(1)}%）`);
}

console.log('\n=== ⑤ 符修牌池里是否还有召唤随从的卡 ===');
{
  const run = createRun(data, { classId: 'talisman', seed: 3, rng: new Rng(3) });
  const bad: string[] = [];
  for (const c of cardPoolOf(data, run, 'class')) {
    for (const e of [...(c.effects ?? []), ...((c as any).upgrade?.effects ?? [])]) {
      const unit = (e as any).unit as string | undefined;
      if (e.op === 'summon' && unit && data.summons.get(unit)?.kind === 'minion') bad.push(`${c.id}(${c.zh}) → ${unit}`);
      if (e.op === 'summon_random') bad.push(`${c.id}(${c.zh}) → 随机（需人工确认限定 kind:'rune'）`);
    }
  }
  console.log(bad.length ? bad.join('\n') : '✅ 符修的卡一张都不召唤随从');
}
