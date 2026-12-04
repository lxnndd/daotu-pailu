// 一次性：交接文档更新到 v85（商店改版 + 变化反馈）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v84**', '当前版本：**v85**', 'version');
rep('2026-10-24 05:1x（**v84 部署后**）', '2026-10-24 05:5x（**v85 部署后**）', 'date');
rep('应为 **545 项全过**、审计 0 问题、忠实 268', '应为 **546 项全过**、审计 0 问题、忠实 268', 'baseline');
rep(
  '（待提交）v84：敌人 HP/伤害倍率固化进数据表',
  '（待提交）v85：商店改版（6 职业牌 + 3 中立牌左下角 + 3 遗物 + 3 药水 + 删牌）；「变化卡牌」结果弹窗明细\n（v84 已提交：敌人数值固化）',
  'commit log',
);
const anchor = '84. **敌人数值固化、base_difficulty 清零（v84）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '85. **商店改版（v85）**：货架改为 **6 张职业牌 + 3 张中立牌 + 3 件遗物 + 3 瓶药水 + 1 次删牌**。职业牌按「3 普通 / 2 罕见 / 1 稀有」从本职业池抽（某档不足时从本职业全池补足；**注意不要走 `rollCardPool`，否则 20% 概率掷到随从池会少一张**）；中立牌从无色池抽（中立没有普通牌，按罕见/稀有权重）并按 `colorless_multiplier`（1.2）定价；遗物只取 shop 池 3 件、药水 3 瓶。界面：职业牌在上排，**中立牌固定在左下角**（带「中立牌」分区标题），遗物与药水/删牌在右侧。测试：`relicRarity.test.ts` 断言货架数量。',
    '86. **「变化卡牌」结果反馈（v85）**：`RunState.lastTransformed: {from,to}[]` —— `transform_cards`（事件/遗物两条入口）都会记录；`applyEventOption`/`addRelic` 清空。界面：事件结果面板与「获得遗物」弹窗显示紫色「变化结果：『旧牌』→『新牌』」明细（之前玩家只能自己去卡组里找）。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v84 共 50 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v85 共 51 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v85 updated');
