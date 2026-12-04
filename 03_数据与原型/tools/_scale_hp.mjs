// 一次性脚本：按系数缩放二三层敌人血量（对齐设计目标的逐层成长曲线）
// 目标曲线（对齐《杀戮尖塔》实测：Act2/Act1 ≈ ×1.6，Act3/Act2 ≈ ×1.55）：
//   act1 单体中位 28 → act2 45（×1.6）→ act3 70（×1.55）
// 现实测：act1 28 / act2 74（×2.6）/ act3 138（×4.9）—— 涨幅远超玩家成长（卡组 ×1.7 / ×1.4）
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'source');

const jobs = [
  { file: 'enemies.act2.mjs', k: 0.62, note: '74 → 46（×1.6 于 act1）' },
  { file: 'enemies.act3.mjs', k: 0.50, note: '138 → 69（×1.5 于 act2）' },
];

for (const { file, k, note } of jobs) {
  const path = join(SRC, file);
  let src = readFileSync(path, 'utf8');
  let n = 0;
  src = src.replace(/hp:\s*\[(\d+),\s*(\d+)\]/g, (_m, a, b) => {
    n++;
    return `hp: [${Math.round(Number(a) * k)}, ${Math.round(Number(b) * k)}]`;
  });
  writeFileSync(path, src, 'utf8');
  console.log(`${file}: 缩放 ${n} 处 hp ×${k}（${note}）`);
}
