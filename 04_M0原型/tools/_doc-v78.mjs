// 一次性：交接文档更新到 v78（附魔标志）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v77**', '当前版本：**v78**', 'version');
rep('2026-10-24 01:1x（**v77 部署后**）', '2026-10-24 01:4x（**v78 部署后**）', 'date');
rep(
  '（待提交）v77：删除本作自制的 4 件遗物',
  '（待提交）v78：卡面附魔标志（锋利/伶俐/迅捷/华彩/重放）—— 手牌/卡组/奖励/三选一/商店/事件获得卡全覆盖\n（v77 已提交：删 4 件自制遗物 + 加回涅奥骨骰）',
  'commit log',
);
const anchor = '72. **删除/恢复遗物（v77）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '73. **附魔标志（v78）**：`template.html` 新增 `ENCHANT_ZH`（锋利/伶俐/迅捷/华彩/重放）与 `enchantBadgeOf(cardOrId)`：战斗中读卡牌实例的 `enchant`，战斗外读 `run.enchants`；卡面右下角显示彩色标签（含数值）。覆盖 8 处卡面：手牌、卡组面板、战斗奖励、三选一（pendingCardChoose）、万宝囊、卡牌奖励组、商店卡、事件「获得卡牌」。CSS 在 `<style>` 内（`.enchBadge .e-{type}`）。**若以后新增卡面渲染处，记得加 `${enchantBadgeOf(...)}`。**',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v77 共 43 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v78 共 44 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v78 updated');
