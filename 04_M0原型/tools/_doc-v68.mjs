// 一次性：交接文档更新到 v68（中立牌 A/B 级全部完成）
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
rep('当前版本：**v66**', '当前版本：**v68**', 'version');
rep('2026-10-23 16:3x（**v66 部署后**）', '2026-10-23 17:1x（**v68 部署后**）', 'date');
rep('应为 **525 项全过**、审计 0 问题、忠实 271', '应为 **534 项全过**、审计 0 问题、忠实 271', 'baseline');
rep('| 状态（buff/debuff） | **106 个** |', '| 状态（buff/debuff） | **111 个** |', 'status count');
rep(
  '（待提交）v66：B 级第二批（发现/飞溅/探寻打击/花样百出/大奖/秘密技法/秘密武器）+ discover 扩展（三选一/池过滤/免费）+ search_drawpile_choose + BattleState.classId',
  '（待提交）v68：B 级收尾（炼制药水/无休手斧/流星锤）+ v67（熵/计策/怀旧/孤注一掷/应急按钮/深谋远虑）——**中立牌 A/B 级全部完成**\n（v66 已提交：B 级第二批 7 张）',
  'commit log',
);
const anchor = '57. **B 级剩余 9 张（下一批）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '58. **B 级第三批（v67）**：熵（回合开始变化手牌 1 张）、计策（洗牌时从抽牌堆随机 3 张选 1，state.drawCards 内挂起）、怀旧（每回合首次攻击/技能牌放回抽牌堆顶，playCard 去向段特判）、孤注一掷（受到未格挡攻击伤害即死，damage.ts 特判）、应急按钮（`no_card_block` 2 回合禁卡牌格挡，block op 特判）、深谋远虑（`pendingPick.returnTop` 选 1 张手牌放回抽牌堆顶）。',
    '59. **B 级收尾（v68）**：炼制药水（`grant_potion_battle` → `state.potionsGranted`，bot/fullRun/template 三处战后回写 run.potions，槽满走 pendingPotion）、无休手斧/流星锤（`return_next_turn` → `state.returnToHandNextTurn`，engine.startPlayerTurn 加回手牌）。**中立牌 A 级 12 张 + B 级 23 张全部按官方还原完成。**',
    '60. **剩余：事件触发战斗系统**（objective 最后一块）。计划：`EventOption` 增加 `battle: { enemyIds, onWin, onLose }`；run 层挂起 `pendingEventBattle`；`finishBattle` 检测后回到事件结果面板（UI 与机器人两边都要接）。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v66 共 32 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v68 共 34 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v68 updated');
