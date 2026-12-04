// 一次性：交接文档更新到 v83（奖励池排除中立 + 折扇 + 孤注一掷）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v82**', '当前版本：**v83**', 'version');
rep('2026-10-24 04:1x（**v82 部署后**）', '2026-10-24 04:4x（**v83 部署后**）', 'date');
rep('应为 **543 项全过**、审计 0 问题、忠实 268', '应为 **545 项全过**、审计 0 问题、忠实 268', 'baseline');
rep(
  '（待提交）v82：升天 N1–N10 按 STS2 官方 10 档重做',
  '（待提交）v83：战斗奖励池排除中立/无色牌（无色橙卡只能商店/事件获得）；精致折扇描述；孤注一掷 0 伤害/全格挡不触发（测试）\n（v82 已提交：升天 + 伤害顺序）',
  'commit log',
);
const anchor = '79. **升天 N1–N10 按 STS2 官方重做（v82）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '82. **战斗奖励概率与中立牌（v83）**：当前配置（`balance.card_rewards.by_source`）：普通战斗 普通 60 / 罕见 37 / **稀有 3**；精英 50 / 40 / **10**；Boss **100 稀有**；商店 54 / 37 / 9。另有「稀有保底偏移」：初始 -5%，每次奖励 +1%（未出稀有），上限 +40%，出稀有重置。**发现的错误**：`cardPoolOf` 的「本职业池」把中立/无色牌混了进去（条件写成本职业 **或** neutral），而中立池里橙卡不少 —— 一旦奖励判定为稀有，约三到五成概率抽到中立橙卡，造成「中立橙卡太频繁」。修复：战斗奖励池默认只出本职业牌；`includeNeutral=true` 仅供商店/无色池使用（商店仍卖无色卡，符合官方）。',
    '83. **精致折扇与孤注一掷（v83）**：精致折扇描述改为「每打出 3 张攻击牌，获得 4 点格挡」；孤注一掷判定为「实际掉血 ≥1 才触发」（0 伤害、完全格挡都不死），新增两条测试钉死。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v82 共 48 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v83 共 49 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v83 updated');
