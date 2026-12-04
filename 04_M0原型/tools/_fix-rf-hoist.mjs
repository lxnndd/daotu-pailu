// v71：修 v60 引入的崩溃 —— beginBattle 里 `var rf` 提升导致 `rf.pumpkinExpired` 读到 undefined
// 同时这是「战斗界面空白」的根因：异常发生在 createBattle 之后、startBattle 之前 → 战斗半初始化。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const WEB = join(ROOT, 'web', 'template.html');
let html = readFileSync(WEB, 'utf8');

// 1) 删除提前使用 rf 的那一行
const bad = /  if \(rf\.pumpkinExpired\) G\.state\.__run = \{ \.\.\.\(G\.state\.__run \|\| \{\}\), pumpkinExpired: true \};\r?\n/;
if (!html.match(bad)) throw new Error('pumpkinExpired 提前使用行未找到');
html = html.replace(bad, '');
console.log('已删除 rf 提前使用行');

// 2) 在 var rf 定义之后插入
const decl = /  var rf = run\.flags \|\| \{\};\r?\n/;
if (!html.match(decl)) throw new Error('var rf anchor not found');
html = html.replace(decl, (m) => m + '  // 南瓜蜡烛：熄灭后本场不供能（必须在 rf 定义之后读，v71 修 var 提升崩溃）\n  if (rf.pumpkinExpired) G.state.__run = { ...(G.state.__run || {}), pumpkinExpired: true };\n');
console.log('已把 pumpkinExpired 判断移到 rf 定义之后');

// 3) 顺序校验：rf 定义必须出现在使用之前
const declIdx = html.indexOf('var rf = run.flags || {}');
const useIdx = html.indexOf('if (rf.pumpkinExpired)');
if (!(declIdx >= 0 && useIdx > declIdx)) throw new Error('顺序校验失败');
console.log('顺序校验通过：rf 定义在', declIdx, '使用在', useIdx);
writeFileSync(WEB, html, 'utf8');
