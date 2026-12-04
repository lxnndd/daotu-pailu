// 一次性：交接文档更新到 v66（B 级第二批）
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
rep('当前版本：**v65**', '当前版本：**v66**', 'version');
rep('2026-10-23 16:0x（**v65 部署后**）', '2026-10-23 16:3x（**v66 部署后**）', 'date');
rep('应为 **519 项全过**、审计 0 问题、忠实 271', '应为 **525 项全过**、审计 0 问题、忠实 271', 'baseline');
rep(
  '（待提交）v65：B 级第一批（横祸/贪婪之手/均衡/箭雨）+ kill_gold 修复；v63：A 级最后三张（狠揍/乱战/未掘宝石）——**A 级 12/12 完成**；v64：B 级第一批数据',
  '（待提交）v66：B 级第二批（发现/飞溅/探寻打击/花样百出/大奖/秘密技法/秘密武器）+ discover 扩展（三选一/池过滤/免费）+ search_drawpile_choose + BattleState.classId\n（v65 已提交：B 级第一批 + kill_gold）',
  'commit log',
);
const anchor = '55. **事件触发战斗系统（待做）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '56. **B 级第二批（v66）**：`discover` op 扩展为官方语义（`choose` 三选一挂起、`card_type`/`class_filter`（neutral/other）/`cost_max` 过滤、`free` 本回合免费）；新增 `search_drawpile_choose`（抽牌堆随机 N 张候选，按类型过滤）；`add_random_card` 支持 `class_filter`/`cost_max`/`upgraded`；`BattleState.classId` 供「其他职业」过滤。数据：发现/飞溅/探寻打击/花样百出/大奖/秘密技法/秘密武器。',
    '57. **B 级剩余 9 张（下一批）**：炼制药水（战斗内获得药水需 run 回写）、熵（每回合变化手牌 1 张）、计策（洗牌触发选牌）、怀旧（首张攻击/技能回抽牌堆顶）、孤注一掷（未格挡伤害即死）、应急按钮（2 回合禁卡牌格挡）、无休手斧/流星锤（下回合回手）、深谋远虑（手牌放回抽牌堆顶）。实现要点：新增状态 entropy/nostalgia/gambit/no_card_block/stratagem + damage.ts 两个特判 + `state.returnToHandNextTurn` + pendingPick `return_top` 模式。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v65 共 31 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v66 共 32 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v66 updated');
