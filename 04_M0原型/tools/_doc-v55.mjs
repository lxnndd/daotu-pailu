// 一次性：交接文档更新到 v55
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

rep('当前版本：**v54**', '当前版本：**v55**', 'version');
rep('2026-10-23 12:3x（**v54 部署后**）', '2026-10-23 13:0x（**v55 部署后**）', 'date');
rep(
  '| 遗物 | **281 件** | 5 初始 + 276 STS2；**先古遗物 100 件已按 9 个先古池分类**（不再进普通随机池）；普通池 162 件；**忠实 260 / 近似 21（92.5%）**；29 件 hidden（19 近似 + 10 件「？？？」假遗物，仅商人事件可买） |',
  '| 遗物 | **276 件** | 5 初始 + 271 STS2（含 5 件强化初始遗物）；**先古遗物 93 件按 9 池分类**（不进普通随机池）；普通池 183 件；**忠实 268 / 近似 8（97%）**；hidden 18 件（8 近似 + 10 件「？？？」假遗物，仅商人事件可买）；**v55 按用户决定删除 10 件跨职业/多人/任务体系遗物** |',
  'relic row',
);
rep('## 六、剩余待办（遗物忠实度 258 / 279，21 件近似）', '## 六、剩余待办（遗物忠实度 268 / 276，8 件近似）', 'section six');
rep('（遗物忠实度 258/279，21 件近似）', '（遗物忠实度 268/276，8 件近似）', 'migrate');
rep('应为 **501 项全过**、审计 0 问题、忠实 258', '应为 **505 项全过**、审计 0 问题、忠实 268', 'baseline');

// 第八节
rep(
  '（待提交）v54：先古遗物体系（100 件按 9 池分层）+ 中立牌第一批 19 项官方修正',
  '（待提交）v55：删除 10 件跨职业/多人遗物；万花筒跨职业奖励、卷轴箱本职业三选一、欧洛巴斯之触强化 5 件初始遗物；修复休息升级面板全部牌不可点\n（v54 已提交：先古遗物 100 件按 9 池分层 + 中立牌第一批 19 项官方修正）',
  'commit log',
);

// 第七节追加
const anchor = '37. **仍未还原、需要新系统的清单**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '38. **v55 按用户决定删除的遗物**：巨大卷轴、恶魔玻璃、低语耳环、海玻璃、玩具盒、涅奥骨骰、石之剑（连同「沉没雕像」事件里的石剑选项改为金币）、寻龙尺、大～抱抱、棱彩宝石 —— 这些都是依赖跨职业/多人/任务牌/蜡制体系的近似项，用户选择直接删除而不是屏蔽。删除后遗物 276 件、忠实 268。',
    '39. **万花筒 / 卷轴箱（v55 忠实）**：`cardPoolOf` 在持有 `relic_kaleidoscope` 时返回全部职业牌（跨职业奖励）；卷轴箱用 `card_reward_pick` 的 `class_only:true`，每次候选只取本职业牌（`rollCardRewardChoices(..., classOnly)`）。',
    '40. **欧洛巴斯之触（v55 忠实）**：`upgrade_starter_relics` 把 5 件职业初始遗物替换为强化版——养剑匣·开锋（5 力量）、血魔印·噬魂（三倍格挡 + 回 1 血）、玄铁护心镜·棘甲（+1 荆棘）、青囊丹炉·灼心（+2 层灼烧）、百符囊·万符（多召唤 1 个随从，描述不提符上限）。两个入口（遗物 pick_up / 事件与药水的 `applyRunEffects`）都接了。',
    '41. **休息处升级面板全部不可点（v55 修复）**：真因是 template 调 `canUpgradeCard(data, id)` 少传 `run`（函数签名是 `(data, run, id)`），`data.cards.get(undefined)` 恒为 undefined → 所有牌都判定不可升级。已改为 `canUpgradeCard(data, G.run, id)`。顺带补了 `hand_empty` / `no_attack_in_hand` 的条件描述（心神不宁卡面不再显示「未实现条件」）。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}

// 第十节
s = s.split('- **忠实 260 / 281（92.5%）**，近似 21 件；v35–v54 共 20 个版本；')
  .join('- **忠实 268 / 276（97%）**，近似 8 件；v35–v55 共 21 个版本；');

writeFileSync(p, s, 'utf8');
console.log('doc v55 updated');
