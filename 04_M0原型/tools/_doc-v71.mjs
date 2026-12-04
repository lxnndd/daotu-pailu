// 一次性：交接文档更新到 v71（修 rf 提升崩溃）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '交接文档.md');
let s = readFileSync(p, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v70**', '当前版本：**v71**', 'version');
rep('2026-10-23 18:2x（**v70 部署后**）', '2026-10-23 18:5x（**v71 部署后**）', 'date');
rep(
  '（待提交）v70：修复「巨大扭蛋等多遗物只弹一次」（遗物弹窗队列）+ 战斗初始化防御（敌人校验/异常提示）+ 全局错误提示',
  '（待提交）v71：修复战斗界面空白根因 —— `var rf` 提升导致 `rf.pumpkinExpired` TypeError\n（v70 已提交：遗物弹窗队列 + 战斗防御 + 全局错误）',
  'commit log',
);
const anchor = '64. **战斗初始化防御与错误可见（v70）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '65. **★ 踩坑：var 提升导致战斗界面空白（v71）**：v60 给 `beginBattle` 加「南瓜蜡烛熄灭」注入时，把 `if (rf.pumpkinExpired) ...` 写在了 `var rf = run.flags || {}` **之前**。`var` 提升让 `rf` 在赋值前是 `undefined`，于是每场战斗创建后立刻抛 `TypeError: Cannot read properties of undefined (reading \'pumpkinExpired\')`，异常发生在 `createBattle` 之后、`startBattle` 之前 → 战斗半初始化（敌方空、手牌空、牌堆 0）。**结论：template 是纯 JS，任何 `var` 定义都必须在使用点之前**；新增战斗构建代码后务必在被部署的页面上点一场战斗验证。修复：把判断移到 `var rf` 之后，并加了顺序校验。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v70 共 36 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v71 共 37 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v71 updated');
