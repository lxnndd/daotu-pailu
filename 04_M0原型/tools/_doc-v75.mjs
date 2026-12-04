// 一次性：交接文档更新到 v75（涅奥的牺牲归组 + 钓鱼竿拾取修复 + 意图显示更正记录）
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
rep('当前版本：**v74**', '当前版本：**v75**', 'version');
rep('2026-10-23 20:2x（**v74 部署后**）', '2026-10-23 20:5x（**v75 部署后**）', 'date');
rep('应为 **535 项全过**、审计 0 问题、忠实 271', '应为 **537 项全过**、审计 0 问题、忠实 271', 'baseline');
rep(
  '（待提交）v74：修「意图显示 5、实际 6~7」',
  '（待提交）v75：涅奥的牺牲归入涅奥先古池（不再从宝箱/随机池出）+ addRelic 只执行拾取类效果（修钓鱼竿拾取即升级）\n（v74 已提交：意图显示复用 computeAttackDamage）',
  'commit log',
);
const anchor = '66. **意图显示与结算不一致（v74）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '67. **涅奥的牺牲归属（v75）**：`relic_neows_sacrifice`（拾取：获得龙涎香 + 愧疚诅咒）此前缺 `ancient_group`，被当成普通遗物 → 宝箱/随机池能开出。用户提供官方维基（https://sts2.huijiwiki.com）确认它是**官方先古遗物**，已归入 `neow_curse` 涅奥诅咒池（v57 删涅奥骨骰后该池 7 件，正好补足官方 8 件），只能由先古三选一获得。**教训：`参考/_ancient_relics.md` 只是官方 API `rarity=Ancient` 的 100 件搬运，口径不含「先古事件给予但 rarity 不在此分类」的遗物；判断某遗物是否先古要以官方维基/用户来源为准，不能仅凭该 md 判定「非官方」。**',
    '68. **addRelic 不再无条件执行 effects（v75）**：以前获得遗物时会把所有 effects 执行一遍，导致战斗胜利/回合开始/进商店类遗物（钓鱼竿 upgrade_random_cards、余烬茶 apply_status 等）在拾取瞬间错误触发（用户：钓鱼竿开局升一张、打完又升一张）。现在只执行 `trigger` 为空或 `pick_up` 的主效果，以及 `extra_triggers` 中 `pick_up` 的效果；战斗内遗物交给对应触发时机。',
    '69. **测试稳健性（v75）**：progression 测试对「两档都 ≤5%（已饱和）」的相邻抽查档豁免最小落差（1000 局模拟噪音会让 N9/N10 同为 3.1%），仍要求「难度不上升」。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v74 共 40 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v75 共 41 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v75 updated');
