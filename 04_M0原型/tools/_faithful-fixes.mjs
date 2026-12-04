// 把「移除卡牌 / 延迟伤害」类遗物与无色牌改成原著效果（依赖新加的 remove_cards 与 delay_damage）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

// 1) 遗物映射
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const relicFixes = {
  relic_empty_cage: { trigger: 'pick_up', effects: [{ op: 'remove_cards', count: 2 }], note: '忠实：拾取时移除 2 张牌' },
  relic_precise_scissors: { trigger: 'pick_up', effects: [{ op: 'remove_cards', count: 1 }], note: '忠实：拾取时移除 1 张牌' },
  relic_biiig_hug: { trigger: 'pick_up', effects: [{ op: 'remove_cards', count: 4 }], note: '近似：拾取时移除 4 张牌（「每次洗牌加 1 张煤灰」未实现）' },
};
let rn = 0;
for (const r of relics) {
  const f = relicFixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  rn++;
}
writeFileSync(rp, JSON.stringify(relics, null, 2), 'utf8');

// 2) 无色牌映射：爆弹
const np = join(ROOT, '03_数据与原型', '参考', 'STS2_无色牌_映射.json');
const cards = JSON.parse(readFileSync(np, 'utf8'));
let cn = 0;
for (const c of cards) {
  if (c.zh === '爆弹' || c.en === 'The Bomb') {
    c.effects = [{ op: 'delay_damage', turns: 3, amount: 40, target: 'all_enemies' }];
    c.upgrade = { effects: [{ op: 'delay_damage', turns: 3, amount: 50, target: 'all_enemies' }] };
    c.note = '忠实：3 回合后对所有敌人造成 40 点伤害';
    cn++;
  }
}
writeFileSync(np, JSON.stringify(cards, null, 2), 'utf8');
console.log(`遗物改原著 ${rn} 件；无色牌改原著 ${cn} 张`);
