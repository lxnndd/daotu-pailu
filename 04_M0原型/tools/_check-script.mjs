// 把打包产物里的 <script type="module"> 抽出来，做语法检查（node --check）。
// 无头 Edge 拿不到 console，脚本一抛错整页就是静态骨架 —— 用这个先定位是不是语法错。
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, '三层试玩.html'), 'utf8');
const start = html.indexOf('<script>');
const end = html.indexOf('</script>', start);
if (start < 0 || end < 0) { console.error('找不到 script'); process.exit(1); }
const body = html.slice(start + '<script>'.length, end);
const file = resolve(root, 'web/_extract.mjs');
writeFileSync(file, body);
const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
console.log('script chars =', body.length);
console.log('exit =', r.status);
if (r.stdout) console.log(r.stdout.trim());
if (r.stderr) console.log(r.stderr.trim());
