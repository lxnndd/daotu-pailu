// 导入 STS2 无色牌全量（54 张）替换现有 neutralCards；状态牌与诅咒段保留
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const mapped = JSON.parse(readFileSync(join(ROOT, '03_数据与原型', '参考', 'STS2_无色牌_映射.json'), 'utf8'));

// 修正条件参数名：项目 evalCondition 读 value 而不是 amount
const fix = (effs) => {
  if (!Array.isArray(effs)) return;
  for (const e of effs) {
    if (!e || typeof e !== 'object') continue;
    if (e.op === 'conditional' && e.if && e.if.type === 'block_at_least' && typeof e.if.amount === 'number' && typeof e.if.value !== 'number') {
      e.if.value = e.if.amount;
      delete e.if.amount;
    }
    fix(e.then);
    fix(e.else);
    fix(e.effects);
  }
};
for (const c of mapped) {
  fix(c.effects);
  fix(c.upgrade?.effects);
}

const p = join(ROOT, '03_数据与原型', 'source', 'cards.neutral.mjs');
let s = readFileSync(p, 'utf8');
const start = s.indexOf('export const neutralCards = [');
const end = s.indexOf('];', start);
if (start < 0 || end < 0) throw new Error('neutral block not found');

const lines = [];
lines.push('export const neutralCards = [');
lines.push(`  // ── STS2 无色牌全量（${mapped.length} 张，由 参考/STS2_无色牌_映射.json 导入）──`);
for (const c of mapped) {
  // v53：upgrade 不再只支持 effects —— 官方的「升级降费 / 升级去消耗 / 升级得保留/固有」
  // 分别落在 upgrade.cost 与 upgrade.keywords，必须一起导入，否则这些升级在游戏里完全无效。
  const up = c.upgrade;
  const upObj = up
    ? {
      ...(up.effects ? { effects: up.effects } : {}),
      ...(up.cost !== undefined ? { cost: up.cost } : {}),
      ...(up.keywords ? { keywords: up.keywords } : {}),
      ...(up.zh_desc ? { zh_desc: up.zh_desc } : {}),
    }
    : null;
  const upgrade = upObj && Object.keys(upObj).length ? JSON.stringify(upObj) : 'undefined';
  const extra = [];
  if (c.note) extra.push(`    note: ${JSON.stringify(c.note)},`);
  if (c.zh_desc) extra.push(`    zh_desc: ${JSON.stringify(c.zh_desc)},`);
  if (c.keywords) extra.push(`    keywords: ${JSON.stringify(c.keywords)},`);
  lines.push(`  {
    id: '${c.id}', zh: ${JSON.stringify(c.zh)}, en: ${JSON.stringify(c.en)},
    type: '${c.type}', rarity: '${c.rarity}', cost: ${c.cost === 'X' ? "'X'" : c.cost}, target: '${c.target}',${extra.length ? '\n' + extra.join('\n') : ''}
    effects: ${JSON.stringify(c.effects)},
    upgrade: ${upgrade},
    tags: ${JSON.stringify(c.tags ?? [c.type])},
  },`);
}
lines.push('];\n');

s = s.slice(0, start) + lines.join('\n') + s.slice(end + 2);
writeFileSync(p, s, 'utf8');
console.log(`STS2 无色牌导入：${mapped.length} 张`);
