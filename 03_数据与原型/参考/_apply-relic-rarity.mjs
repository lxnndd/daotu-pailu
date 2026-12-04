// 按官方数据回填遗物品质（rarity_key）与池（pool）
import { readFileSync, writeFileSync } from 'node:fs';
const DIR = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/参考';
const off = JSON.parse(readFileSync(`${DIR}/_spire_relics.json`, 'utf8'));
const loc = JSON.parse(readFileSync(`${DIR}/STS2_遗物_映射.json`, 'utf8'));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const offById = new Map(off.map((r) => [r.id, r]));
const offByName = new Map(off.map((r) => [norm(r.name), r]));
const RARITY = {
  'Common Relic': 'common',
  'Uncommon Relic': 'uncommon',
  'Rare Relic': 'rare',
  'Shop Relic': 'shop',
  'Event Relic': 'event',
  'Starter Relic': 'starter',
  'Ancient Relic': 'ancient',
  Relic: 'special',
};

const CUSTOM = {
  relic_neows_sacrifice: { rarity_key: 'ancient', pool: 'shared' },
  relic_cursed_kettle: { rarity_key: 'special', pool: 'special' },
  relic_ink_bottle: { rarity_key: 'special', pool: 'special' },
  relic_medical_kit: { rarity_key: 'special', pool: 'special' },
  relic_mysterious_cocoon: { rarity_key: 'special', pool: 'special' },
};

let matched = 0;
for (const r of loc) {
  const guess = r.id.replace(/^relic_/, '').toUpperCase();
  let o = offById.get(guess);
  if (!o && r.en) o = offByName.get(norm(r.en));
  if (o) {
    matched++;
    r.rarity_key = RARITY[o.rarity] ?? 'special';
    // 官方角色专属池（ironclad/silent 等）在本作按通用池处理；shop/event 保留
    r.pool = o.pool === 'shop' || o.pool === 'event' ? o.pool : 'shared';
    r.official_rarity = o.rarity;
  } else if (CUSTOM[r.id]) {
    Object.assign(r, CUSTOM[r.id]);
  } else if (r.id.endsWith('_plus')) {
    r.rarity_key = 'starter';
    r.pool = 'starter';
  } else {
    r.rarity_key = 'special';
    r.pool = 'special';
  }
  if (r.ancient_group) { r.rarity_key = 'ancient'; r.pool = 'shared'; }
  // 初始遗物
  if (r.rarity === 'starter' && !r.rarity_key) { r.rarity_key = 'starter'; r.pool = 'starter'; }
}
const dist = {};
for (const r of loc) dist[r.rarity_key] = (dist[r.rarity_key] ?? 0) + 1;
const poolDist = {};
for (const r of loc) poolDist[r.pool] = (poolDist[r.pool] ?? 0) + 1;
writeFileSync(`${DIR}/STS2_遗物_映射.json`, JSON.stringify(loc, null, 2) + '\n', 'utf8');
console.log('matched', matched, 'total', loc.length);
console.log('rarity_key', JSON.stringify(dist));
console.log('pool', JSON.stringify(poolDist));
