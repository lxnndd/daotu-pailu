// 一次性：交接文档更新到 v69（事件触发战斗系统，目标全部完成）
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
rep('当前版本：**v68**', '当前版本：**v69**', 'version');
rep('2026-10-23 17:1x（**v68 部署后**）', '2026-10-23 17:4x（**v69 部署后**）', 'date');
rep('应为 **534 项全过**、审计 0 问题、忠实 271', '应为 **535 项全过**、审计 0 问题、忠实 271', 'baseline');
rep(
  '（待提交）v68：B 级收尾（炼制药水/无休手斧/流星锤）+ v67（熵/计策/怀旧/孤注一掷/应急按钮/深谋远虑）——**中立牌 A/B 级全部完成**',
  '（待提交）v69：事件触发战斗系统（EventOption.battle + pendingEventBattle + resolveEventBattle；6 个事件选项改为真正战斗）——**剩余机制全部完成**\n（v68 已提交：B 级收尾 3 张）',
  'commit log',
);
const anchor = '60. **剩余：事件触发战斗系统**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '61. **事件触发战斗系统（v69）**：`EventOption` 增加 `battle: { enemyIds, onWin?, onLose? }`；`applyEventOption` 遇到 battle 选项时挂起 `run.pendingEventBattle` 并把 `run.phase` 设为 `battle`；界面 `beginBattle` 优先使用事件敌人的 id，`onBattleEnd` 调用 `resolveEventBattle(data, run, rng, victory)` 执行 onWin/onLose、清空待办并显示事件结果；机器人 `fullRun` 的事件分支同样会跑一场 `runBattle` 并结算。已改造 6 个选项：训练假人 3 档、灯火钥匙（留下钥匙）、圆桌茶会（挑事斗殴）、迷失鬼火（抓住鬼火）。',
    '62. **目标完成状态（v69）**：南瓜蜡烛添火、中立牌 A 级 12/12、B 级 23/23、事件触发战斗系统全部完成；遗物忠实 271/271；全量测试 535 项全过。后续如继续：把更多事件选项从「掉血+奖励」改成真正战斗（目前只改了 6 个），以及给事件战斗补充专属敌人（训练假人/血假人建模）。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v68 共 34 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v69 共 35 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v69 updated');
