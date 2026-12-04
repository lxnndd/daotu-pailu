// 临时诊断：核对卡牌奖励稀有度分布与金卡保底补正。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, rollCardChoices } from '../src/core/run.ts';

const data = await loadGameData();
const N = 2000;

for (const source of ['normal', 'elite', 'boss'] as const) {
  const rng = new Rng(20260101);
  const run = createRun(data, { classId: 'sword', seed: 1, rng, ascension: 0 });
  const tally: Record<string, number> = { common: 0, uncommon: 0, rare: 0 };
  let rewardsWithRare = 0;
  for (let i = 0; i < N; i++) {
    const ids = rollCardChoices(data, run, rng, source);
    let has = false;
    for (const id of ids) {
      const r = data.cards.get(id)!.rarity as string;
      tally[r] = (tally[r] ?? 0) + 1;
      if (r === 'rare') has = true;
    }
    if (has) rewardsWithRare++;
  }
  const total = Object.values(tally).reduce((a, b) => a + b, 0);
  const pct = (k: string) => `${((tally[k]! / total) * 100).toFixed(1)}%`;
  console.log(
    `${source.padEnd(7)} 普通 ${pct('common')} · 罕见 ${pct('uncommon')} · 稀有 ${pct('rare')}` +
    ` | 含金卡的奖励占比 ${((rewardsWithRare / N) * 100).toFixed(1)}%` +
    ` | 结束时补正 ${run.rareOffset}%`,
  );
}
