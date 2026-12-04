// 恢复被误删的 statusCards 段（状态牌 3 张）
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'cards.neutral.mjs');
const old = execSync('git -C ' + JSON.stringify(join(HERE, '..', '..')) + ' show HEAD:03_数据与原型/source/cards.neutral.mjs', { encoding: 'utf8' });

const a = old.indexOf('export const statusCards = [');
const b = old.indexOf('  // ═══════════════ 诅咒（照搬《杀戮尖塔》，13 张）');
if (a < 0 || b < 0) throw new Error('statusCards block not found');
const statusBlock = old.slice(a, b);

let s = readFileSync(p, 'utf8');
if (s.includes('export const statusCards')) {
  console.log('statusCards 已存在');
} else {
  const marker = '  // ═══════════════ 诅咒（照搬《杀戮尖塔》，13 张）';
  const idx = s.indexOf(marker);
  s = s.slice(0, idx) + statusBlock + s.slice(idx);
  writeFileSync(p, s, 'utf8');
  console.log('statusCards 已恢复');
}
