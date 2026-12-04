// 一次性：交接文档更新到 v79（卡面「未实现描述」修复）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v78**', '当前版本：**v79**', 'version');
rep('2026-10-24 01:4x（**v78 部署后**）', '2026-10-24 02:2x（**v79 部署后**）', 'date');
rep(
  '（待提交）v78：卡面附魔标志',
  '（待提交）v79：补全 v63-v68 新增 op 的卡面中文描述（之前卡面显示「【未实现描述：xxx】」）——引擎效果本来已实现，只是缺文案\n（v78 已提交：卡面附魔标志）',
  'commit log',
);
const anchor = '73. **附魔标志（v78）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '74. **★ 卡面「未实现描述」修复（v79）**：玩家反馈「中立牌还有好多没实现效果」——排查发现**引擎里 164 个 op 全部实现、350 张牌没有任何未实现 op**，问题是 `build-data.mjs` 的描述生成器缺 v63–v68 新增 op 的中文文案，卡面直接显示「【未实现描述：play_random_drawpile】」之类。已补 9 个 op + `potion_slots` 共 10 条描述（play_random_drawpile / play_random_discard_attacks / search_drawpile_choose / search_rare_from_draw / return_hand_to_top / return_next_turn / grant_potion_battle / kill_gold / enchant_random_drawpile / potion_slots）。验证：i18n 中「未实现」描述 = 0 条。**以后新增 op 必须同步在 `describeOne` 加 case，否则卡面会退化成「未实现描述」。**',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v78 共 44 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v79 共 45 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v79 updated');
