// 一次性：交接文档更新到 v54（本轮 bug 修复 + 中立牌第一批 + 先古遗物体系）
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

rep('2026-10-22 23:5x（**v52 部署后**）', '2026-10-23 12:3x（**v54 部署后**）', 'date');
rep('当前版本：**v52**', '当前版本：**v54**', 'version');
rep(
  '| 遗物 | **279 件** | 5 初始 + 274 STS2；**忠实 260 / 近似 19（93.2%）**；近似 19 件已临时屏蔽（hidden） |',
  '| 遗物 | **281 件** | 5 初始 + 276 STS2；**先古遗物 100 件已按 9 个先古池分类**（不再进普通随机池）；普通池 162 件；**忠实 260 / 近似 21（92.5%）**；29 件 hidden（19 近似 + 10 件「？？？」假遗物，仅商人事件可买） |',
  'relic row',
);
rep(
  '| 状态（buff/debuff） | **94 个** | v48 新增「无相」（intangible）；v50 新增「眩晕」（stun） |',
  '| 状态（buff/debuff） | **96 个** | v48「无相」；v50「眩晕」；v53「自动化（每抽 10 张 +1 能量）」「力量削弱（黑暗镣铐，仅本回合）」 |',
  'status row',
);
rep('| 药水 | **20 种** |', '| 事件 | **46 个** | STS2 事件集；v54 起「先古事件」移出普通事件池（先古遗物改由 Boss 后三选一发放） |\n| 药水 | **20 种** |', 'event row');

// 第七节追加
const anchor = '33. **近似遗物临时屏蔽（v52）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '34. **先古遗物体系（v54）**：遗物映射 JSON 里用 `ancient_group` / `ancient_act` 标注先古归属（100 件、9 个池：涅奥正面 20 + 涅奥诅咒 8、欧洛巴斯/佩尔/特兹卡塔拉各 10、诺奴佩普/坦克斯/瓦库各 10、达弗 12）。`run.ts`：普通随机池/商店/宝箱/事件全部排除 `ancient_group`；`addRelic` 默认拒绝先古（只有 `takeRelicChoice` 用 `force` 放行）；`rollRelicChoices` 改为按层从本层先古池抽（Act1 涅奥：正面 2 + 诅咒 1；Act2/3：随机一个先古的池抽 3）。新增 `relic_fur_coat`（皮草大衣）/`relic_golden_compass`（黄金罗盘）两条数据，但两者机制尚未实现，note 标为近似。',
    '35. **中立牌第一批按官方修正（v53）**：先修「升级系统」这个系统性问题——`_import-neutral-sts2.mjs` 现在会把 `upgrade.cost` 与 `upgrade.keywords` 一并导入（此前只导 `upgrade.effects`，导致 6 张降费、3 张去消耗、3 张得保留/固有的升级全部无效）；并按 `参考/_neutral_audit.md` 修了 19 项（自动化、心灵震慑、黑暗镣铐、净化、心神不宁、急躁、天选等）。剩余 A/B 级（约 20 张，见审计报告）需要新机制（覆甲、活力、Replay、洗牌触发、X 费多段等），已列入待办。',
    '36. **本轮 bug 修复（v53）**：血溅（敌人攻击掉血后触发，`flushHpLossTriggers` 在敌人每次行动后/回合结束 flush）；「?」房间抽到宝箱不发光（现在共用 `openTreasure`）；坚固钳子改为**回合结束时**就截断到 10 格挡；腰带扣需要战斗内 `potionCount`（三处战斗构建已注入，喝药会同步扣减）；回合结束弃手牌现在按张数触发 `on_discard`（铜钹/结实绷带）；药水槽满时弹「替换/放弃」面板（`pendingPotion` + `resolvePotionReplace`）；敌人意图显示改为最终伤害（含力量/虚弱/易伤）；「？？？」10 件假遗物只由「商人？？？」事件出售（`grant_fake_relic`，`addRelic` force）；冷光合唱团还原为官方「移除 2 张 + 孢子心灵」（去掉成功/失败随机）。',
    '37. **仍未还原、需要新系统的清单**：中立牌约 20 张（覆甲 Plating、活力 Vigor、Replay 附魔、洗牌触发、X 费多段、每 5 张牌触发、每抽 10 张触发等，见 `_neutral_audit.md` A/B 级）；事件里的战斗被简化为「失去生命 + 奖励」、附魔简化为随机升级、跨职业/无色牌简化为随机稀有牌（结果文案已注明）；遗物 19 件近似仍屏蔽待逐件核对；皮草大衣/黄金罗盘机制未实现。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}

// 第八节提交记录
rep(
  '（待提交）v52：把 19 件近似遗物从所有获取途径临时屏蔽（明天逐件核对）',
  '（待提交）v54：先古遗物体系（100 件按 9 池分层）+ 中立牌第一批 19 项官方修正\n（待提交）v53：血溅/宝箱/钳子/腰带扣/弃牌/药水满替换/意图显示/？？？遗物/冷光事件还原\n（v52 已提交：19 件近似遗物临时屏蔽）',
  'commit log',
);

// 第十节
rep(
  '- **忠实 258 / 279（92.5%）**，近似 21 件；v35–v51 共 17 个版本，累计 **144 件**从近似改为忠实（114 → 258）；事件系统在 v51 整体替换为 50 个 STS2 事件',
  '- **忠实 260 / 281（92.5%）**，近似 21 件；v35–v54 共 20 个版本；事件系统在 v51 整体替换为 STS2 事件集；v54 起先古遗物 100 件按 9 个先古池、分层发放，普通随机池不再出现先古遗物',
  'summary',
);

writeFileSync(p, s, 'utf8');
console.log('doc v54 updated');
