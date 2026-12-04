// v56：按用户决定删除「忍术卷轴」（小刀伤害问题无法复现，直接移除该遗物）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(p, 'utf8'));
const before = relics.length;
const kept = relics.filter((r) => r.id !== 'relic_ninja_scroll');
if (kept.length === before) throw new Error('没有找到 relic_ninja_scroll');
writeFileSync(p, JSON.stringify(kept, null, 2) + '\n', 'utf8');
console.log(`已删除忍术卷轴：${before} → ${kept.length} 件`);
