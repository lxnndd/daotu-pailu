// 把之前被替换掉的旧罕见/稀有遗物（uncommon_wind_talisman 等）从 git HEAD 恢复并追加，
// 与新照搬的 STS 遗物共存（旧测试依赖它们，且遗物池更大）。
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
const old = execSync('git -C ' + JSON.stringify(join(HERE, '..', '..')) + ' show HEAD:03_数据与原型/source/entities.mjs', { encoding: 'utf8' });

const a = old.indexOf('  // ── 罕见（8 件）──');
const b = old.indexOf('  // ── Boss（2 件）──');
if (a < 0 || b < 0) throw new Error('old marker not found');
const legacy = old.slice(a, b).replace('// ── 罕见（8 件）──', '// ── 罕见（8 件，东方题材旧遗物，保留）──').replace('// ── 稀有（4 件）──', '// ── 稀有（4 件，东方题材旧遗物，保留）──');

let s = readFileSync(p, 'utf8');
if (s.includes('uncommon_wind_talisman')) {
  console.log('旧遗物已存在，跳过');
} else {
  const bossStart = s.indexOf('  // ── Boss（2 件）──');
  s = s.slice(0, bossStart) + legacy + s.slice(bossStart);
  writeFileSync(p, s, 'utf8');
  console.log('已恢复旧罕见 8 + 稀有 4');
}
