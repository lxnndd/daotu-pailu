// 一次性：交接文档更新到 v81（中立卡对照修正 + 多项 UI/数据修复）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v80**', '当前版本：**v81**', 'version');
rep('2026-10-24 02:5x（**v80 部署后**）', '2026-10-24 03:2x（**v81 部署后**）', 'date');
rep('应为 **543 项全过**、审计 0 问题、忠实 268', '应为 **543 项全过**、审计 0 问题、忠实 268', 'baseline');
rep(
  '（待提交）v80：实现固有（Innate）',
  '（待提交）v81：中立卡对照官方修正（滚石/计策/狠揍/神气制胜费用、大奖 0 费无色、撕咬 +1/+2、10 张能力牌括号说明）+ 牡蛎/羊毛剪/闪亮口红修正 + 休息处升级预览 + 死亡界面去战绩复制 + 录制按钮置顶\n（v80 已提交：固有实现）',
  'commit log',
);
const anchor = '75. **固有（Innate）实现（v80）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '76. **中立卡对照官方（v81）**：用 spire-codex `api/cards`（577 张，含 colorless 64 张）逐张核对本作 54 张中立牌——**稀有度/类型全部一致**；费用差异 4 张已修：神气制胜 1→0、计策 0→1、狠揍 1→3、滚石 1→3。官方 colorless 另有 11 张多人专属牌（Beacon of Hope/Believe in You 等），本作单机不需要、未加入。**大奖**改为「3 张随机 0 费无色牌」（class_filter=neutral、cost_max=0）；**撕咬**递增改回官方 +1/+2（原误写 +2/+3）；10 张能力牌补了括号说明（滚石/乱战/永恒铠甲/熵/怀旧/劫难/计策/神气制胜/勒紧/准备时间），写清实际结算机制。',
    '77. **遗物与 UI 修复（v81）**：营养牡蛎改为「最大生命 +11 并回复 11 点生命」（生命不留空）；松动羊毛剪改为「移除 2 张牌 + 失去 16 点当前生命」（原实现误用最大生命 -16，导致 90/74）；闪亮口红描述改为「在你的第 3 回合开始时，获得 1 点力量与 1 点敏捷」；`max_hp` 减少时统一 clamp 当前生命；休息处新增「查看升级效果」按钮（升级预览后返回休息）；死亡界面去掉「复制战绩」；录制器「● 导出」按钮改为固定定位 z-index 99999（死亡/结算界面仍可点）。',
    '78. **待做（下一轮）**：① 升天 N1–N10 按 STS2 官方规则重做（当前是本作自定义档位）；② 移除 `balance.base_difficulty` 的敌人 HP/伤害缩放，改为**直接把倍率写进敌人数据**（用户要求「调难度直接给怪调数值」）——这也能解决「力量 -9 后 11 点攻击归零」的显示/结算疑点（缩放乘在力量加减之前）。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v80 共 46 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v81 共 47 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v81 updated');
