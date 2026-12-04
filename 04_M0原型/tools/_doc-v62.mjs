// 一次性：交接文档更新到 v62（南瓜蜡烛 + 中立牌 A 级第一批/第二批）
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
rep('当前版本：**v59**', '当前版本：**v62**', 'version');
rep('2026-10-23 14:1x（**v59 部署后**）', '2026-10-23 15:2x（**v62 部署后**）', 'date');
rep(
  '| 遗物 | **271 件** | 5 初始 + 266 STS2（含 5 件强化初始遗物）；**先古遗物 91 件按 9 池分类**（不进普通随机池）；普通池 180 件；**忠实 270 / 近似 1（99.6%）**（唯一近似：南瓜蜡烛，待做休息处添火）；hidden 10 件（全部是「？？？」假遗物，仅商人事件可买）；v55 删除 10 件跨职业遗物、v56 删忍术卷轴、v57 删异鸟宝宝/皮草大衣/黄金罗盘/螺线飞镖与小刀 |',
  '| 遗物 | **271 件** | 5 初始 + 266 STS2（含 5 件强化初始遗物）；**先古遗物 91 件按 9 池分类**（不进普通随机池）；普通池 180 件；**忠实 271 / 近似 0（100%）**；hidden 10 件（全部是「？？？」假遗物，仅商人事件可买）；v55 删 10 件跨职业遗物、v56 删忍术卷轴、v57 删异鸟宝宝/皮草大衣/黄金罗盘/螺线飞镖与小刀、v60 南瓜蜡烛添火后最后一件近似转忠实 |',
  'relic row',
);
rep('| 状态（buff/debuff） | **96 个** |', '| 状态（buff/debuff） | **104 个** |', 'status count');
rep('## 六、剩余待办（遗物忠实度 270 / 271，1 件近似）', '## 六、剩余待办（遗物忠实度 271 / 271，0 件近似；剩余工作=中立牌与事件）', 'section six');
rep('（遗物忠实度 270/271，1 件近似）', '（遗物忠实度 271/271，0 件近似）', 'migrate');
rep('应为 **504 项全过**、审计 0 问题、忠实 270', '应为 **512 项全过**、审计 0 问题、忠实 271', 'baseline');

rep(
  '（待提交）v59：战斗录制器内嵌游戏页面 —— 访问 ?rec=1 自动录制，右下角「导出日志」按钮',
  '（待提交）v62：中立牌 A 级第二批（神气制胜/滚石/劫难/连射/撕咬）；v61 第一批（勒紧/永恒铠甲/准备时间）；v60 南瓜蜡烛添火（遗物 271/271 全忠实）\n（v59 已提交：战斗录制器内嵌游戏页面 ?rec=1）',
  'commit log',
);

const anchor = '47. **录制器内嵌页面（v59）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '48. **南瓜蜡烛添火（v60）**：熄灭后不再把遗物从列表移除，而是 `run.flags.pumpkinExpired = true`；三处战斗构建注入 `__run.pumpkinExpired`，`fireRelicTrigger` 对南瓜蜡烛特判跳过；休息面板新增「添火」按钮（`restRefuelCandle` 清标记 + 重置 5 场）。**遗物忠实度至此 271/271，全部忠实。**',
    '49. **中立牌 A 级第一批（v61）**：勒紧（`defense_block_bonus`：打出带 `tag:defense` 的牌时额外格挡）、永恒铠甲（`plating`：回合结束获得格挡并递减）、准备时间（`prep_time` → 每回合开始给 `vigor`；`vigor` 在 computeAttackDamage 加伤、攻击牌打出后清空）。',
    '50. **中立牌 A 级第二批（v62）**：神气制胜（`panache`：每回合第 5/10… 张牌结算后 AoE）、滚石（`rolling_boulder`：回合开始 AoE 后 +5）、劫难（`calamity`：攻击牌结算后加随机攻击牌）、连射（X 费：`repeat` + `times_from:{type:per_energy}`，伤害随机敌人 X 次）、撕咬（`maul_bonus`：本场撕咬 +2/+3，damage op 对 neutral_maul 加算）。',
    '51. **中立牌 A 级剩余 3 张（下一批）**：狠揍（弃牌堆随机攻击牌打出）、乱战（每回合开始打抽牌堆顶牌）、未掘宝石（Replay 附魔）。实现要点：需要 `playCardWithoutCost` 共用 helper（从牌堆取牌结算效果并按消耗/弃牌归位），Replay 附魔沿用 glam 的「再结算一次」但按 value 次数。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}

s = s.split('- **忠实 270 / 271（99.6%）**，近似 1 件；v35–v58 共 24 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v62 共 28 个版本；');

writeFileSync(p, s, 'utf8');
console.log('doc v62 updated');
