// 一次性：交接文档更新到 v77（删 4 件自制遗物 + 加回涅奥骨骰）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v76**', '当前版本：**v77**', 'version');
rep('2026-10-24 00:3x（**v76 部署后**）', '2026-10-24 01:1x（**v77 部署后**）', 'date');
rep('应为 **541 项全过**、审计 0 问题、忠实 271', '应为 **541 项全过**、审计 0 问题、忠实 268', 'baseline');
rep('| 遗物 | **271 件**', '| 遗物 | **268 件**', 'relic count');
rep(
  '（待提交）v76：遗物品质体系',
  '（待提交）v77：删除本作自制的 4 件遗物（诅咒水壶/墨水瓶/医疗包/神秘茧）+ 加回官方先古「涅奥骨骰」（获得 2 件随机涅奥遗物 + 1 张随机诅咒）\n（v76 已提交：遗物品质体系）',
  'commit log',
);
const anchor = '71. **官方遗物数据核对（2026-10-24）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '72. **删除/恢复遗物（v77）**：按用户要求删除本作自制的 4 件（诅咒水壶/墨水瓶/医疗包/神秘茧）——同步清理 `run.ts` 中诅咒水壶的精英战特判与 `relicFaithful` 的医疗包测试；加回官方先古「涅奥骨骰」（`relic_neows_bones`，neow_curse 池，触发 pick_up）：新增 `grantRelicFromAncientGroups` helper，`grant_relic` 支持 `ancient_groups` 参数，忠实实现「拾取时获得 2 件随机涅奥遗物 + 1 张随机诅咒」。遗物总数 268（263 映射 + 5 强化初始），忠实 268 / 近似 0。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v76 共 42 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v77 共 43 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v77 updated');
