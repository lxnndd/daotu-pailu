// 一次性：交接文档更新到 v86（事件近似 A+B 修复、C 组删除、四选一）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v85**', '当前版本：**v86**', 'version');
rep('2026-10-24 05:5x（**v85 部署后**）', '2026-10-24 07:2x（**v86 部署后**）', 'date');
rep('应为 **546 项全过**、审计 0 问题、忠实 268', '应为 **549 项全过**、审计 0 问题、忠实 268', 'baseline');
rep('| 卡牌 | **350 张**', '| 卡牌 | **353 张**', 'cards count');
rep(
  '（待提交）v85：商店改版',
  '（待提交）v86：事件近似修复（A+B 组 14 项；C 组按要求删除）；卡牌奖励改四选一且固定 1 张随从牌；新增 3 张 Event 稀有度牌\n（v85 已提交：商店改版 + 变化反馈）',
  'commit log',
);
const anchor = '85. **商店改版（v85）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '87. **事件近似 A+B 组修复（v86）**：新增 run 层 op：`grant_specific_relic`（指定遗物）、`enchant_choose`（选一张牌附魔，界面复用 `showRemovalPick` 的 enchant 分支 → `resolveEnchantChoice`）、`transform_to_card`（指定范围随机牌变化为指定牌）。新增 4 种附魔：**蛇行 slither**（抽到时费用随机 0~3，`drawCards` 内处理）、**完美契合 perfect_fit**（洗牌时置于抽牌堆顶）、**活力 vigorous**（第一次打出额外 value 伤害，`effects.playCard` 的 enchantAtk）、**稳定 steady**（获得保留，战斗构建时 `c.retain=true`）。修复项：华美手镯→迅捷3；螺旋漩涡→重放1；水漫缮写室→稳定；菲涅耳透镜/大蘑菇/遗忘之魂/天选芝士→指定遗物；熔合者→究极打击/防御；害虫杀手→杀灭/压扁（新增 Event 牌）；禅织者→开悟×2（新增 Event 牌）；木雕·蛇→蛇行；人形洞穴→完美契合；时间之石→活力8；自助书→锋利2。**剩余「近似」文本 = 0**。',
    '88. **C 组按要求删除（v86）**：删除事件「玩偶室」与「水晶球」；删除选项：木雕·鸟（啄击）、药水快递员·拿药水、圆桌·喝茶、传说是真的·拿地图、灵魂嫁接者·羽化、遗忘之墓·真相、打造时间·定制卡。删后事件补「离开」选项保证 2~3 个选项；build-data 事件校验阈值放宽（诅咒 ≥6、随机 ≥3，因事件减少）。删除 special_peck（不再使用）。',
    '89. **卡牌奖励四选一 + 固定随从牌（v86）**：`rollCardChoices` 变 4 张 = 3 张普通抽取 + **第 4 张固定从随从池抽**（`cardPoolOf(...,\'minion\')`，随从池非空时）；`balance.card_rewards.choice_count` 3→4。注意第 4 张不参与稀有偏移结算（gotRare 只统计前 3 张之外的全部？实际 out 全量统计）。测试：549 项全过。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v85 共 51 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v86 共 52 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v86 updated');
