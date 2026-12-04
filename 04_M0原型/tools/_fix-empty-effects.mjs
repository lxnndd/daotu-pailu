// 给三张「可打出但无效果」的 STS2 卡补上 exhaust 效果（碎屑 / 执迷 / 孢子心灵）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
let s = readFileSync(p, 'utf8');
let n = 0;
for (const id of ['status_debris', 'curse_enthralled', 'curse_spore_mind']) {
  const re = new RegExp(`(id: '${id}'[\\s\\S]*?effects: \\[)\\]`);
  if (re.test(s)) {
    s = s.replace(re, '$1{op: "exhaust", target: "self"}]');
    n++;
  }
}
writeFileSync(p, s, 'utf8');
console.log(`patched ${n}`);
