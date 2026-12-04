// 诊断：查「涅奥的牺牲」等遗物的 ancient_group 状态
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const relics = JSON.parse(readFileSync(join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json'), 'utf8'));
for (const r of relics) {
  if (String(r.zh).includes('涅奥') || String(r.zh).includes('牺牲') || String(r.en || '').toLowerCase().includes('neow')) {
    console.log(`${r.id} / ${r.zh} / en=${r.en} / trigger=${r.trigger ?? '-'} / ancient_group=${r.ancient_group ?? '(无)'} / rarity=${r.rarity} / hidden=${r.hidden ?? false} / effects=${JSON.stringify(r.effects)}`);
  }
}
