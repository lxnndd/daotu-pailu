// 一次性：交接文档更新到 v80（固有实现）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v79**', '当前版本：**v80**', 'version');
rep('2026-10-24 02:2x（**v79 部署后**）', '2026-10-24 02:5x（**v80 部署后**）', 'date');
rep('应为 **541 项全过**、审计 0 问题、忠实 268', '应为 **543 项全过**、审计 0 问题、忠实 268', 'baseline');
rep(
  '（待提交）v79：补全 v63-v68 新增 op 的卡面中文描述',
  '（待提交）v80：实现固有（Innate）—— 战斗开始时必定在起始手牌（之前只在数据/词条里定义，引擎没处理）；卡面加「固有」标签\n（v79 已提交：卡面描述补全）',
  'commit log',
);
const anchor = '74. **★ 卡面「未实现描述」修复（v79）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '75. **固有（Innate）实现（v80）**：此前 `innate` 只在 `rules.mjs` 有词条、数据里 5 张牌标了 innate（戏剧性入场/心灵震慑/愚妄/缠身/定罪），但**引擎从未处理**。修复：`startPlayerTurn` 第 1 回合抽牌前，把所有固有牌（含升级后 `upgrade.keywords` 带 innate 的）移到抽牌堆顶，保证进入起始手牌；卡面显示蓝色「固有」标签（`innateBadgeOf`）。测试：定罪开局必在手、固有诅咒（缠身）开局必在手。**其他关键词（虚无/消耗/保留）此前已分别实现，这次只补固有。**',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v79 共 45 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v80 共 46 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v80 updated');
