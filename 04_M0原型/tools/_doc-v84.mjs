// 一次性：交接文档更新到 v84（敌人数值固化、base_difficulty 清零）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v83**', '当前版本：**v84**', 'version');
rep('2026-10-24 04:4x（**v83 部署后**）', '2026-10-24 05:1x（**v84 部署后**）', 'date');
rep(
  '（待提交）v83：战斗奖励池排除中立/无色牌',
  '（待提交）v84：敌人 HP/伤害倍率固化进数据表，base_difficulty 全部清零 —— 敌人数值完全等于数据表，调难度直接改数据表\n（v83 已提交：奖励池排除中立 + 折扇 + 孤注一掷）',
  'commit log',
);
const anchor = '82. **战斗奖励概率与中立牌（v83）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '84. **敌人数值固化、base_difficulty 清零（v84）**：把 `base_difficulty` 的倍率（普通 HP +55%/精英 +35%/Boss +25%；伤害普通 +35%/精英 +20%/Boss +15%）按 kind **固化进敌人数据表**：`source/entities.mjs`（Act1，11 个）、`enemies.act2.mjs`（15 个）、`enemies.act3.mjs`（15 个）的 `hp` 区间与每个招式的 `damage` 都乘算取整；随后 `balance.base_difficulty` 全部置 0。效果：**敌人伤害/生命完全等于数据表数值**，意图显示=结算=数据表；以后调难度直接改 `source/enemies*.mjs` 的 hp/damage 再 build。数值与之前等价（同一取整规则），所以平衡不突变（545 测试全过）。**踩坑**：批量乘算必须限定在 `enemies` 数组区间内、并兼容 CRLF（`\\r?\\n`），否则会误伤 relics/summons 或匹配不到块。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v83 共 49 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v84 共 50 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v84 updated');
