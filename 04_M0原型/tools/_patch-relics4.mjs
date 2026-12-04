// 追加「信使 / 白色野兽雕像」两件被动遗物（商店 -20% 与必掉药水的逻辑在 run.ts 里）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');
if (s.includes('uncommon_the_courier')) {
  console.log('已存在，跳过');
} else {
  const marker = '  // ── 被动钩子类 / 休息类（照搬 STS，效果在引擎里特判）──';
  const idx = s.indexOf(marker);
  if (idx < 0) throw new Error('marker not found');
  const block = `  {
    id: 'uncommon_the_courier', zh: '信使', en: 'The Courier', rarity: 'uncommon',
    trigger: 'passive', effects: [],
    zh_desc: '商店物品价格降低 20%。', en_desc: 'Shop prices are reduced by 20%.',
  },
  {
    id: 'uncommon_white_beast', zh: '白色野兽雕像', en: 'White Beast Statue', rarity: 'uncommon',
    trigger: 'passive', effects: [],
    zh_desc: '战斗后必定掉落药水。', en_desc: 'Combat rewards always include a potion.',
  },
`;
  s = s.slice(0, idx) + block + s.slice(idx);
  writeFileSync(p, s, 'utf8');
  console.log('已追加 2 件');
}
