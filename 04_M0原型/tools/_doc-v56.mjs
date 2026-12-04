// 一次性：交接文档更新到 v56（删除忍术卷轴 + 战斗录制器/回放工具）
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

rep('当前版本：**v55**', '当前版本：**v56**', 'version');
rep('2026-10-23 13:0x（**v55 部署后**）', '2026-10-23 13:2x（**v56 部署后**）', 'date');
rep(
  '| 遗物 | **276 件** | 5 初始 + 271 STS2（含 5 件强化初始遗物）；**先古遗物 93 件按 9 池分类**（不进普通随机池）；普通池 183 件；**忠实 268 / 近似 8（97%）**；hidden 18 件（8 近似 + 10 件「？？？」假遗物，仅商人事件可买）；**v55 按用户决定删除 10 件跨职业/多人/任务体系遗物** |',
  '| 遗物 | **275 件** | 5 初始 + 270 STS2（含 5 件强化初始遗物）；**先古遗物 93 件按 9 池分类**（不进普通随机池）；普通池 182 件；**忠实 267 / 近似 8（97%）**；hidden 18 件（8 近似 + 10 件「？？？」假遗物，仅商人事件可买）；v55 删除 10 件跨职业/多人遗物、v56 删除忍术卷轴 |',
  'relic row',
);
rep('## 六、剩余待办（遗物忠实度 268 / 276，8 件近似）', '## 六、剩余待办（遗物忠实度 267 / 275，8 件近似）', 'section six');
rep('（遗物忠实度 268/276，8 件近似）', '（遗物忠实度 267/275，8 件近似）', 'migrate');
rep('应为 **505 项全过**、审计 0 问题、忠实 268', '应为 **505 项全过**、审计 0 问题、忠实 267', 'baseline');

// 第八节
rep(
  '（待提交）v55：删除 10 件跨职业/多人遗物；万花筒跨职业奖励、卷轴箱本职业三选一、欧洛巴斯之触强化 5 件初始遗物；修复休息升级面板全部牌不可点',
  '（待提交）v56：删除忍术卷轴；新增战斗录制器（浏览器 console 自动抓取每场战斗细节 + 无限循环检测）与录制回放工具\n（v55 已提交：删除 10 件跨职业遗物；万花筒/卷轴箱/欧洛巴斯之触；修复休息升级面板）',
  'commit log',
);

// 第七节追加
const anchor = '41. **休息处升级面板全部不可点（v55 修复）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '42. **战斗录制器（v56）**：`04_M0原型/tools/battle-recorder.user.js` —— 打开游戏页面后把整个文件粘贴进浏览器 Console（或做成 Tampermonkey 脚本），会自动记录每场战斗：`seed / 职业 / 难度 / 遗物 / 完整卡组 / 敌人列表`（可直接喂给 `runBattle` 复现）、逐次核心快照（生命/格挡/能量/手牌/牌堆数量/敌人血量状态）、逐行战斗日志。**无限循环检测**：同一手牌指纹连续 8 次或单回合日志 >120 行时记一条 anomaly（含最近 40 行日志 + 完整快照）。导出：`__REC.download()`（下载 JSON），清空：`__REC.reset()`。',
    '43. **录制回放工具（v56）**：`node tools/_replay-battle-log.mjs <battlelog.json>` —— 对录制的每场战斗用机器人按同 seed / 卡组 / 遗物 / 难度重打一遍，输出「录制结果 vs 机器人复现结果」以及异常摘要，用于复现玩家卡死/无限循环和给平衡测试喂真实卡组。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}

// 第十节
s = s.split('- **忠实 268 / 276（97%）**，近似 8 件；v35–v55 共 21 个版本；')
  .join('- **忠实 267 / 275（97%）**，近似 8 件；v35–v56 共 22 个版本；');

writeFileSync(p, s, 'utf8');
console.log('doc v56 updated');
