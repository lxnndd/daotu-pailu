// v38：合并「生成/加入指定牌」类遗物补丁（由 relic-card-mapper 产出到 参考/_patch_relics_cards.json）
// 只覆盖映射 JSON 里的对应条目，跳过 _meta。改完跑 _import-relics-sts2.mjs 重新生成 entities.mjs。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const pp = join(ROOT, '03_数据与原型', '参考', '_patch_relics_cards.json');

const relics = JSON.parse(readFileSync(rp, 'utf8'));
const patch = JSON.parse(readFileSync(pp, 'utf8'));

// 这些条目在 v36/v37 已经用引擎新机制做成忠实实现，mapper 的补丁基于旧数据写成了近似版，
// 合并时必须跳过，否则会把忠实的实现覆盖回近似（实测会回退 3 件）。
const SKIP = new Set([
  'relic_burning_sticks',
  'relic_music_box',
  'relic_history_course',
  'relic_neows_talisman',
  'relic_crossbow',
  'relic_jeweled_mask',
  'relic_lasting_candy',
  'relic_shovel',
  'relic_eternal_feather',
  'relic_regal_pillow',
  'relic_cauldron',
  'relic_tiny_mailbox',
  'relic_planisphere',
  'relic_fishing_rod',
  'relic_war_hammer',
  'relic_black_star',
  'relic_wongos_mystery_ticket',
]);

let n = 0;
const missing = [];
const skipped = [];
for (const [id, fields] of Object.entries(patch)) {
  if (id.startsWith('_')) continue;
  if (SKIP.has(id)) { skipped.push(id); continue; }
  const relic = relics.find((r) => r.id === id);
  if (!relic) { missing.push(id); continue; }
  Object.assign(relic, fields);
  n++;
}
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log(`v38 合并卡牌映射补丁：${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : '')
  + (skipped.length ? `；跳过已忠实实现：${skipped.length} 件` : ''));
