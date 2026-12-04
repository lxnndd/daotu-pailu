// 一次性：更新 potions.test.ts 的两条断言（v53 槽满改为「挂起待替换」）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'potions.test.ts');
let s = readFileSync(p, 'utf8');

const old1 = `  assert.equal(c, null, '第三瓶应因槽位已满而失败');
  assert.equal(run.potions.length, 2);`;
const new1 = `  // v53：槽满不直接丢弃，改为挂起待玩家选择替换（界面弹替换面板）
  assert.ok(c, '第三瓶应挂起待替换');
  assert.ok(run.pendingPotion, '应记录待替换药水');
  assert.equal(run.potions.length, 2);
  assert.equal(run.potions.includes(c!.id), false, '新药水还没进背包');`;
if (!s.includes(old1)) throw new Error('anchor1 not found');
s = s.replace(old1, new1);

const old2 = `  assert.ok(n3.join('').includes('已满'), \`槽满应提示，实际: \${n3.join('、')}\`);`;
const new2 = `  assert.ok(n3.join('').includes('药水槽已满'), \`槽满应提示，实际: \${n3.join('、')}\`);`;
if (!s.includes(old2)) throw new Error('anchor2 not found');
s = s.replace(old2, new2);

writeFileSync(p, s, 'utf8');
console.log('potions test patched');
