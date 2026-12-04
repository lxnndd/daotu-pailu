// 补一个 STS2 罕见遗物：扭曲漏斗（战斗开始全体 4 中毒）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');
if (s.includes('relic_twisted_funnel')) {
  console.log('已存在，跳过');
} else {
  const marker = '  // ── 照搬《杀戮尖塔 2》(STS2)（';
  const idx = s.indexOf(marker);
  if (idx < 0) throw new Error('marker not found');
  const card = `  {
    id: 'relic_twisted_funnel', zh: '扭曲漏斗', en: 'Twisted Funnel', rarity: 'relic',
    trigger: 'combat_start',
    effects: [{ op: 'apply_status', status: 'poison', stacks: 4, target: 'all_enemies' }],
    zh_desc: '战斗开始时对所有敌人施加 4 层中毒。', en_desc: 'At the start of each combat, apply 4 Poison to ALL enemies.',
  },
`;
  s = s.slice(0, idx) + card + s.slice(idx);
  writeFileSync(p, s, 'utf8');
  console.log('已追加扭曲漏斗');
}
