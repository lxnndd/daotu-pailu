// 修正上次插入位置：把「relics.json 覆盖写（带兜底描述）」移到 i18n 循环之后
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const bdPath = join(ROOT, '03_数据与原型', 'tools', 'build-data.mjs');
let bd = readFileSync(bdPath, 'utf8');

// 1) 删除之前插错的块
const badRe = /\n\/\/ 遗物大全 \/ 获得遗物弹窗直接读 data\.relics 的 zh_desc[\s\S]*?\}\)\)\);\n/g;
const beforeLen = bd.length;
bd = bd.replace(badRe, '');
console.log(bd.length === beforeLen ? '⚠ 未找到旧块（可能没插过）' : '已删除旧块');

// 2) 插到 allEnemies 循环前（i18n 已经生成完）
const insert = [
  '',
  '// 遗物大全 / 获得遗物弹窗直接读 data.relics 的 zh_desc，所以把兜底描述一并写回 relics.json',
  "writeJson(join(DATA, 'relics', 'relics.json'), relics.map((r) => ({",
  '  ...r,',
  '  zh_desc: zh[`relic.${r.id}.desc`] ?? r.zh_desc,',
  '  en_desc: en[`relic.${r.id}.desc`] ?? r.en_desc,',
  '  hidden: !!(r.note && !/^忠实/.test(String(r.note))) || /_fake$/.test(r.id),',
  '})));',
  '',
  '',
].join('\n');
const anchorRe = /for \(const e of allEnemies\) \{\r?\n/;
const m = bd.match(anchorRe);
if (!m) throw new Error('allEnemies loop anchor not found');
if (bd.includes('relics.json'), false) { /* noop */ }
bd = bd.replace(anchorRe, insert + m[0]);
writeFileSync(bdPath, bd, 'utf8');
console.log('已把覆盖写插到 i18n 循环之后（allEnemies 循环前）');
