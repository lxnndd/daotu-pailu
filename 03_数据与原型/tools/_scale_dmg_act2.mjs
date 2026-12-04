// 一次性脚本（第 2 轮伤害缩放）：继续下调**第二层**敌人的伤害与力量增益
//
// 依据（本轮实测）：
//   一层伤害下调后，一层通过率 72.2% → 86.1%（职业极差 45.3 → 31.0 pt），
//   进入二层时的血量恢复到 42~65/90 —— 一层的问题解决了。
//   但二层通过率仍卡在 11.5%：单场战斗掉 18~28 血（种子 7 的节点 6 掉 28），
//   而 3 个休息点各回 31 血，算术上补不回来。
//   本轮只动 act2：进入三层的都是已经证明过自己的强 build，三层通过率 16.6% 反而更高。
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'source');

const DMG_K = 0.75;
const STR_K = 0.6;

for (const file of ['enemies.act2.mjs']) {
  const path = join(SRC, file);
  let src = readFileSync(path, 'utf8');
  let d = 0;
  let s = 0;
  src = src.replace(/\bdamage:\s*(\d+)/g, (_m, n) => {
    d++;
    return `damage: ${Math.max(1, Math.round(Number(n) * DMG_K))}`;
  });
  src = src.replace(/status:\s*'strength',\s*stacks:\s*(\d+)/g, (_m, n) => {
    s++;
    return `status: 'strength', stacks: ${Math.max(1, Math.round(Number(n) * STR_K))}`;
  });
  writeFileSync(path, src, 'utf8');
  console.log(`${file}: 伤害 ${d} 处 ×${DMG_K} · 力量增益 ${s} 处 ×${STR_K}`);
}
