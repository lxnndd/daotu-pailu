// 一次性脚本：缩放二三层敌人的**伤害**与**力量自我增益**
//
// 诊断依据（体修种子 12345 单局轨迹）：
//   打完一层 Boss 剩 41/90 血 → 进入 act2 → 节点 1 战斗 41→37 → 节点 4 战斗 45→死。
//   act1 单场普通战斗净掉 4~8 血，act2 单场掉 40+，是 ×6 的断崖。
//   此前只缩放了 hp（×0.62 / ×0.50），但**伤害与「力量」增益未动**——
//   血羽鸦「凝血」+2 力量、多只敌人循环叠力量，导致伤害随回合指数增长。
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'source');

const DMG_K = 0.72;
const STR_K = 0.5;

for (const file of ['enemies.act2.mjs', 'enemies.act3.mjs']) {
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
