// 一次性：交接文档更新到 v70（遗物弹窗队列 + 战斗初始化防御 + 全局错误提示）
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
rep('当前版本：**v69**', '当前版本：**v70**', 'version');
rep('2026-10-23 17:4x（**v69 部署后**）', '2026-10-23 18:2x（**v70 部署后**）', 'date');
rep('应为 **535 项全过**、审计 0 问题、忠实 271', '应为 **535 项全过**、审计 0 问题、忠实 271', 'baseline');
rep(
  '（待提交）v69：事件触发战斗系统',
  '（待提交）v70：修复「巨大扭蛋等多遗物只弹一次」（遗物弹窗队列）+ 战斗初始化防御（敌人校验/异常提示）+ 全局错误提示\n（v69 已提交：事件触发战斗系统）',
  'commit log',
);
const anchor = '62. **目标完成状态（v69）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '63. **遗物弹窗队列（v70）**：`run.pendingRelicShow: string[]` —— `addRelic` 每次把遗物 id 追加进队列；界面 `showPendingRelics(next)` 依次弹「获得遗物」面板（巨大扭蛋本体 + 连锁 grant_relic 两件 = 3 次弹窗）。所有原 `lastRelic` 单值弹窗点（开局先古、战斗奖励、事件结果、商店、afterNode）已统一改为队列。',
    '64. **战斗初始化防御与错误可见（v70）**：`beginBattle` 现在先校验敌人 id（空/不存在回退普通编队），`createBattle` 包 try/catch（失败 alert 具体错误）；另加 window 的 error 事件监听做全局兜底，运行期异常会在页面内弹「出错了 + 错误信息」，不再出现无法反馈的空白界面。**若再遇到战斗空白，请把弹窗里的错误文本发出来定位。**',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v69 共 35 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v70 共 36 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v70 updated');
