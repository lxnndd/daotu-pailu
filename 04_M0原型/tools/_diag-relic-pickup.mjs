// 诊断：查几个关键遗物的 trigger / effects（判断 addRelic 是否应执行）
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const relics = JSON.parse(readFileSync(join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json'), 'utf8'));
const byId = new Map(relics.map((r) => [r.id, r]));
for (const id of ['relic_strawberry', 'relic_meal_ticket', 'relic_hairpin', 'relic_pumpkin_candle', 'relic_ember_tea', 'relic_fishing_rod', 'relic_arcane_scroll']) {
  const r = byId.get(id);
  if (!r) { console.log(id, '不存在'); continue; }
  console.log(`${id} ${r.zh}: trigger=${r.trigger} effects=${JSON.stringify(r.effects)}`);
}
// 按 trigger 归类统计 ops
const byTrigger = {};
for (const r of relics) {
  const t = r.trigger ?? '(none)';
  byTrigger[t] = byTrigger[t] ?? new Set();
  for (const e of r.effects ?? []) byTrigger[t].add(e.op);
}
for (const [t, ops] of Object.entries(byTrigger)) {
  console.log(t, '→', [...ops].join(','));
}
