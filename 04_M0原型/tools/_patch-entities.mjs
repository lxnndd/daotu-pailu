// 一次性补丁：把 entities.mjs 里 9 个旧随从替换为 _minions.data.mjs 生成的 78 张
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');

const start = s.indexOf('  // ── 随从（9 个');
const end = s.indexOf('  // ── 符（6 个');
if (start < 0 || end < 0) throw new Error(`marker not found: ${start} ${end}`);

s = s.slice(0, start)
  + '  // ── 随从（78 张，照搬炉石经典池；由 _minions.data.mjs 生成）──\n  ...minionSummons,\n'
  + s.slice(end);

const header = '// 用途：build-data.mjs 读取本文件，生成 data/summons、data/relics、data/enemies';
if (!s.includes('_minions.data.mjs')) {
  s = s.replace(header, "import { minionSummons } from './_minions.data.mjs';\n\n" + header);
}

writeFileSync(p, s, 'utf8');
console.log('patched entities.mjs');
