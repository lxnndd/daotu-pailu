// 一次性：交接文档更新到 v76（遗物品质体系 + 官方数据核对）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v75**', '当前版本：**v76**', 'version');
rep('2026-10-23 20:5x（**v75 部署后**）', '2026-10-24 00:3x（**v76 部署后**）', 'date');
rep('应为 **537 项全过**、审计 0 问题、忠实 271', '应为 **541 项全过**、审计 0 问题、忠实 271', 'baseline');
rep(
  '（待提交）v75：涅奥的牺牲归入涅奥先古池',
  '（待提交）v76：遗物品质体系（rarity_key/pool 回填官方品质）+ 掉落 6:3:1 + 商店只卖 Shop 池 + 事件给 Event 池 + 遗物大全按品质分组\n（v75 已提交：涅奥的牺牲归入先古池）',
  'commit log',
);
const anchor = '69. **测试稳健性（v75）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '70. **遗物品质体系（v76）**：映射 JSON 回填 `rarity_key`（common/uncommon/rare/shop/event/starter/ancient/special）与 `pool`（shared/shop/event/starter/ancient/special）：common 27 / uncommon 34 / rare 40 / shop 26 / event 33 / ancient 92 / starter 14 / special 5。数据管线：`_import-relics-sts2.mjs` 透传、`types.RelicDef` 增加字段、build-data 输出到 relics.json。**掉落规则**：普通掉落（宝箱/精英/遗物效果）按官方品质权重 **6:3:1** 从 shared 池抽；商店只卖 Shop 池（按品质定价 relic_common/uncommon/rare）；事件给遗物走 Event 池（`RELIC()` helper 带 pool=event）；先古（ancient_group）永不进随机池；遗物大全按品质分组、获得弹窗显示品质。测试：`tests/relicRarity.test.ts`（4 条：分布 6:3:1、先古不进随机池、商店 Shop 池、事件 Event 池）。',
    '71. **官方遗物数据核对（2026-10-24）**：数据源用 spire-codex API（`https://spire-codex.com/api/relics`，Beta 296 件，含 rarity/pool/描述）。用户给的 huijiwiki tabx 页面被 Cloudflare Turnstile 交互验证拦截（curl/无头 Edge 均 403「请稍候…」），无法直接抓取；spire-codex 为同一官方数据源，可替代。核对结论（报告：`参考/_relic_diff_report.md`）：**官方 296 件 vs 本作 266 件**；官方有本作无 40 件 = 11 件 shared（全是 v56/v57 用户主动删除：巨大卷轴/大抱抱/皮草大衣/黄金罗盘/异鸟宝宝/涅奥骨骰/棱彩宝石/海玻璃/石之剑/玩具盒/低语耳环）+ 29 件官方其他职业池（necrobinder/defect/regent，本作无这些职业）；本作有官方无 10 件 = 5 件欧洛巴斯强化版初始遗物（自定义）+ 涅奥的牺牲/诅咒水壶/墨水瓶/医疗包/神秘茧（涅奥的牺牲经用户确认是官方先古遗物，spire-codex 未收录）。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v75 共 41 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v76 共 42 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v76 updated');
