// 一次性：交接文档更新到 v74（意图显示与结算一致）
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
rep('当前版本：**v73**', '当前版本：**v74**', 'version');
rep('2026-10-23 19:4x（**v73 部署后**）', '2026-10-23 20:2x（**v74 部署后**）', 'date');
rep(
  '（待提交）v73：录制按钮改到顶栏',
  '（待提交）v74：修「意图显示 5、实际 6~7」—— 意图直接复用 computeAttackDamage（含 base_difficulty 敌人伤害 +35%）；敌人攻击日志记录最终伤害/格挡/掉血\n（v73 已提交：录制按钮改到顶栏）',
  'commit log',
);
const anchor = '65. **★ 踩坑：var 提升导致战斗界面空白（v71）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '66. **意图显示与结算不一致（v74）**：`base_difficulty` 对敌人伤害有 +35% 缩放（balance.json），但界面意图以前只算力量/虚弱/易伤、没算这个缩放 → 洞蝠「尖啸」显示 5、实际结算 6，玩家 5 盾被打会掉血，产生「描述 5 伤却扣血」的误解。修复：意图 `shown` 直接调用 `computeAttackDamage`（与结算完全同一函数，含难度缩放/魔化等）；`enemyAI` 攻击时把「造成 X 点伤害（你的格挡 A → B，生命 -C）」写进战斗日志。实测：洞蝠扑咬 4→5、尖啸 5→6。**如果未来要「敌人伤害 = 数据值」的绝对还原，把 balance.json 的 base_difficulty.enemy_dmg 置 0 即可（整体难度会明显下降，需重新调平衡）。**',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 271 / 271（100%）**，近似 0 件；v35–v71 共 37 个版本；')
  .join('- **忠实 271 / 271（100%）**，近似 0 件；v35–v74 共 40 个版本；');
writeFileSync(p, s, 'utf8');
console.log('doc v74 updated');
