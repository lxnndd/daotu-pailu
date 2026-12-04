// 遗物差异核对：官方 spire-codex 数据（296 件）vs 本地映射（266 件）
import { readFileSync, writeFileSync } from 'node:fs';
const DIR = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/参考';
const off = JSON.parse(readFileSync(`${DIR}/_spire_relics.json`, 'utf8'));
const loc = JSON.parse(readFileSync(`${DIR}/STS2_遗物_映射.json`, 'utf8'));

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const offById = new Map(off.map((r) => [r.id, r]));
const offByName = new Map(off.map((r) => [norm(r.name), r]));

// 本地 id → 官方
const localToOff = new Map();
const localOnly = [];
for (const r of loc) {
  const guess = r.id.replace(/^relic_/, '').toUpperCase();
  let o = offById.get(guess);
  if (!o && r.en) o = offByName.get(norm(r.en));
  if (o) localToOff.set(r.id, o);
  else localOnly.push(r);
}
const matchedOff = new Set([...localToOff.values()].map((o) => o.id));
const missing = off.filter((o) => !matchedOff.has(o.id));

// pool / rarity 分布
const poolDist = {};
for (const o of off) poolDist[o.pool ?? '(null)'] = (poolDist[o.pool ?? '(null)'] ?? 0) + 1;

const lines = [];
lines.push('# 遗物差异核对报告（spire-codex 官方数据 vs 本作映射）');
lines.push('');
lines.push(`- 官方（spire-codex Beta 数据）：**${off.length} 件**`);
lines.push(`- 本作映射：**${loc.length} 件**`);
lines.push(`- 能按 id/英文名匹配上：**${localToOff.size} 件**`);
lines.push(`- 官方有、本作没有：**${missing.length} 件**`);
lines.push(`- 本作有、官方清单里没有：**${localOnly.length} 件**`);
lines.push('');
lines.push('## 官方 pool 分布');
lines.push('');
lines.push('| pool | 数量 |');
lines.push('|---|---|');
for (const [k, v] of Object.entries(poolDist).sort((a, b) => b[1] - a[1])) lines.push(`| ${k} | ${v} |`);
lines.push('');
lines.push('## 官方有、本作没有（缺失）');
lines.push('');
lines.push('| 官方 id | 英文名 | 品质 | pool | 说明 |');
lines.push('|---|---|---|---|---|');
const DELETED = new Set(['fur_coat', 'golden_compass', 'massive_scroll', 'demon_glass', 'whispering_earring', 'sea_glass', 'toy_box', 'neows_bones', 'stone_sword', 'dowsing_rod', 'biiig_hug', 'prismatic_gem', 'ninja_scroll', 'byrd_swoop']);
for (const o of missing) {
  const tag = DELETED.has(norm(o.name).replace(/ /g, '_')) ? 'v56/v57 主动删除' : (o.pool === 'shared' ? '**疑似遗漏**' : `pool=${o.pool}（非随机池）`);
  lines.push(`| ${o.id} | ${o.name} | ${o.rarity} | ${o.pool ?? '-'} | ${tag} |`);
}
lines.push('');
lines.push('## 本作有、官方清单没有');
lines.push('');
lines.push('| 本作 id | 中文名 | 英文名 | 说明 |');
lines.push('|---|---|---|---|');
for (const r of localOnly) {
  let tag = '';
  if (r.id.endsWith('_plus')) tag = '自定义：欧洛巴斯之触强化版初始遗物';
  else if (r.id.includes('_fake')) tag = '？？？假遗物';
  else tag = r.note ? String(r.note).slice(0, 40) : '';
  lines.push(`| ${r.id} | ${r.zh} | ${r.en ?? ''} | ${tag} |`);
}
lines.push('');
lines.push('## 品质对照（官方 rarity → 本作建议 rarity_key）');
lines.push('');
const map = {
  'Common Relic': 'common',
  'Uncommon Relic': 'uncommon',
  'Rare Relic': 'rare',
  'Shop Relic': 'shop',
  'Event Relic': 'event',
  'Starter Relic': 'starter',
  'Ancient Relic': 'ancient',
  Relic: 'special',
};
const byRarity = {};
for (const o of off) byRarity[o.rarity] = (byRarity[o.rarity] ?? 0) + 1;
lines.push('| 官方 rarity | 数量 | 本作 rarity_key |');
lines.push('|---|---|---|');
for (const [k, v] of Object.entries(byRarity)) lines.push(`| ${k} | ${v} | ${map[k] ?? '?'} |`);
lines.push('');
writeFileSync(`${DIR}/_relic_diff_report.md`, lines.join('\n'), 'utf8');
console.log(lines.slice(0, 12).join('\n'));
console.log('...missing', missing.length, 'localOnly', localOnly.length);
console.log('missing sample:', missing.slice(0, 12).map((o) => `${o.id}(${o.rarity})`).join(', '));
console.log('report saved');
