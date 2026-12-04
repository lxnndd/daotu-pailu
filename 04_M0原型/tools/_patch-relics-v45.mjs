// v45 遗物忠实化补丁（第十一批：工具箱 / 选择悖论 / 黄金印）
// 依赖 v41 引擎：战斗内 pendingCardChoose（候选牌选 1 加入手牌面板）+ choosePendingCard +
// 机器人自动选择；BattleState.gold + exchange_gold_for_energy + 战斗结束回写。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_toolbox: {
    trigger: 'combat_start',
    effects: [{ op: 'card_choose', kind: 'colorless', count: 3 }],
    zh_desc: '战斗开始时，从 3 张随机无色牌中选择 1 张加入手牌。',
    note: '忠实：战斗内 3 张无色牌三选一加入手牌（pendingCardChoose）',
  },
  relic_choices_paradox: {
    trigger: 'combat_start',
    effects: [{ op: 'card_choose', kind: 'any', count: 5 }],
    zh_desc: '战斗开始时，从 5 张随机牌中选择 1 张加入手牌。',
    note: '近似：5 张随机牌三选一（候选 5 张）已实现；「该牌获得保留」未实现',
  },
  relic_seal_of_gold: {
    trigger: 'turn_start',
    effects: [{ op: 'exchange_gold_for_energy', gold: 5, energy: 1 }],
    zh_desc: '回合开始时，花费 5 金币获得 1 点能量（金币不足则不触发）。',
    note: '忠实：回合开始花 5 金币换 1 能量，战斗结束把金币带回 run',
  },
};

let n = 0;
for (const r of relics) {
  const f = fixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  n++;
}
const missing = Object.keys(fixes).filter((id) => !relics.some((r) => r.id === id));
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log(`v45 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
