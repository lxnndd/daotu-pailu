// v47 遗物忠实化补丁（第十三批：选择悖论「保留」/ 铅制镇纸 2 选 1）
// 依赖 v43 引擎：CardInstance.retain（回合末不弃）+ pendingCardChoose.retain；
// card_reward_pick 的 choices 参数（候选数量）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_choices_paradox: {
    trigger: 'combat_start',
    effects: [{ op: 'card_choose', kind: 'any', count: 5, retain: true }],
    zh_desc: '战斗开始时，从 5 张随机牌中选择 1 张加入手牌，该牌获得「保留」。',
    note: '忠实：5 张随机牌选 1 加入手牌且带保留（CardInstance.retain）',
  },
  relic_lead_paperweight: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['colorless'], choices: 2, title: '铅制镇纸' }],
    zh_desc: '拾取时，从 2 张无色牌中选择 1 张加入牌组。',
    note: '忠实：2 张无色牌二选一加入牌组（choices=2）',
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
console.log(`v47 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
