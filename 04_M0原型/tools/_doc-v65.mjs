// 一次性：交接文档更新到 v65（A 级完结 + B 级第一批）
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
rep('当前版本：**v62**', '当前版本：**v65**', 'version');
rep('2026-10-23 15:2x（**v62 部署后**）', '2026-10-23 16:0x（**v65 部署后**）', 'date');
rep('| 状态（buff/debuff） | **104 个** |', '| 状态（buff/debuff） | **106 个** |', 'status count');
rep('应为 **512 项全过**、审计 0 问题、忠实 271', '应为 **519 项全过**、审计 0 问题、忠实 271', 'baseline');
rep(
  '（待提交）v62：中立牌 A 级第二批（神气制胜/滚石/劫难/连射/撕咬）；v61 第一批（勒紧/永恒铠甲/准备时间）；v60 南瓜蜡烛添火（遗物 271/271 全忠实）',
  '（待提交）v65：B 级第一批（横祸/贪婪之手/均衡/箭雨）+ kill_gold 修复；v63：A 级最后三张（狠揍/乱战/未掘宝石）——**A 级 12/12 完成**；v64：B 级第一批数据\n（v62 已提交：A 级第二批 神气制胜/滚石/劫难/连射/撕咬）',
  'commit log',
);
const anchor = '51. **中立牌 A 级剩余 3 张（下一批）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '52. **中立牌 A 级完结（v63）**：狠揍（`play_random_discard_attacks`）、乱战（`mayhem`：每回合开始用 `playCardWithoutCost` 打抽牌堆顶）、未掘宝石（新附魔 `replay`：每次打出额外结算 N 次；`enchant_random_drawpile` 给抽牌堆随机未附魔牌上重放）。**A 级 12 张全部按官方还原**。',
    '53. **`playCardWithoutCost` 共用 helper（v63）**：不扣费结算一张牌并按类型归位（消耗/弃牌堆），供狠揍/乱战等「从牌堆打出」效果复用。新增牌堆打出的效果优先复用它。',
    '54. **B 级第一批（v64/v65）**：横祸（`play_random_drawpile`）、贪婪之手（`kill_gold`：playCard 击杀段结算；executeOne 里显式 no-op 防 smoke 误报）、均衡/箭雨（新状态 `retain_this_turn`：回合末不弃手牌，engine 判定并入 retainAll）。B 级剩余 16 张（发现/飞溅/探寻打击/花样百出/大奖/炼制药水/熵/计策/怀旧/孤注一掷/应急按钮/无休手斧/流星锤/深谋远虑/秘密技法/秘密武器）在下一批。',
    '55. **事件触发战斗系统（待做）**：事件选项里需要「进入战斗、胜利后回来继续结算」的流程，计划在 `EventOption` 增加 `battle: { enemyIds, onWin, onLose }`，run 层挂起 `pendingEventBattle`，战斗结束 `finishBattle` 回到事件结果面板。这是最后一块大机制。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v62 共 28 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v65 共 31 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v65 updated');
