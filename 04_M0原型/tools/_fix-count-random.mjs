// 计数类遗物改 card_added 触发；随机打牌类无色牌改 play_random_from_draw
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

// 1) 遗物
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const relicFixes = {
  relic_book_of_five_rings: { trigger: 'card_added', effects: [{ op: 'heal', amount: 20, target: 'self' }], note: '忠实：每加入 5 张牌回复 20 点生命（计数在 run.ts 里）' },
  relic_lucky_fysh: { trigger: 'card_added', effects: [{ op: 'gain_gold', amount: 15 }], note: '忠实：每加入 1 张牌获得 15 金币' },
  relic_ceramic_fish: { trigger: 'card_added', effects: [{ op: 'heal', amount: 9, target: 'self' }], note: '忠实：每加入 1 张牌回复 9 点生命' },
};
let rn = 0;
for (const r of relics) {
  const f = relicFixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  rn++;
}
writeFileSync(rp, JSON.stringify(relics, null, 2), 'utf8');

// 2) 无色牌：随机打牌
const np = join(ROOT, '03_数据与原型', '参考', 'STS2_无色牌_映射.json');
const cards = JSON.parse(readFileSync(np, 'utf8'));
const randomPlayNames = ['天变地异', '骚乱', '痛打'];
let cn = 0;
for (const c of cards) {
  if (!randomPlayNames.includes(c.zh)) continue;
  c.effects = [{ op: 'play_random_from_draw', count: c.zh === '天变地异' ? 2 : 3 }];
  c.upgrade = { effects: [{ op: 'play_random_from_draw', count: c.zh === '天变地异' ? 3 : 4 }] };
  c.note = `忠实：从抽牌堆随机打出 ${c.zh === '天变地异' ? 2 : 3} 张牌`;
  cn++;
}
writeFileSync(np, JSON.stringify(cards, null, 2), 'utf8');
console.log(`遗物计数类 ${rn} 件；随机打牌 ${cn} 张`);
