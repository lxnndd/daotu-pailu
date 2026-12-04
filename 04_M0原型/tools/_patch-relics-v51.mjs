// v51 遗物忠实化补丁（第十七批：切肉刀休息烹饪）
// 依赖 v47 引擎/UI：restCook（休息面板「烹饪」按钮）+ resolveRemove 里 cookPending 奖励。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_meat_cleaver: {
    trigger: 'rest', effects: [],
    zh_desc: '在休息处可以进行「烹饪」：移除 1 张牌，最大生命 +4。',
    note: '近似：休息面板新增「烹饪」选项（移除 1 张牌 → 最大生命 +4）；参考表只写「可烹饪」、未给数值，+4 为推测',
  },
};

let n = 0;
for (const r of relics) {
  const f = fixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  n++;
}
const missing = Object.keys(fixes).filter((id) => !relics.some((r) => r.id === id));
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log(`v51 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
