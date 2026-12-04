// 诊断：遗物 trigger 分布 + 官方先古清单中「缺 ancient_group」的件
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const REF = join(ROOT, '03_数据与原型', '参考');
const relics = JSON.parse(readFileSync(join(REF, 'STS2_遗物_映射.json'), 'utf8'));
const byId = new Map(relics.map((r) => [r.id, r]));

// 1) trigger 分布
const dist = {};
for (const r of relics) dist[r.trigger ?? '(none)'] = (dist[r.trigger ?? '(none)'] ?? 0) + 1;
console.log('trigger 分布:', JSON.stringify(dist));

// 2) 解析先古清单 md：提取表格里的 relic id
const md = readFileSync(join(REF, '_ancient_relics.md'), 'utf8');
const ids = new Set();
for (const line of md.split(/\r?\n/)) {
  const m = line.match(/\|\s*`(relic_[a-z0-9_]+)`\s*\|/);
  if (m) ids.add(m[1]);
}
console.log('清单中出现 relic id 数:', ids.size);
const missing = [...ids].filter((id) => {
  const r = byId.get(id);
  return r && !r.ancient_group;
});
console.log('官方先古但映射缺 ancient_group:', missing.length);
for (const id of missing) {
  const r = byId.get(id);
  console.log(`  ${id} / ${r.zh} / trigger=${r.trigger ?? '-'} / rarity=${r.rarity}`);
}
const notExist = [...ids].filter((id) => !byId.get(id));
console.log('清单中映射不存在的:', notExist.length, notExist.join(','));
