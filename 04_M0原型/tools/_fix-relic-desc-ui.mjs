// 修复「遗物大全/获得弹窗只显示名字」：data/relics/relics.json 也写兜底描述 + UI 改用 i18n 描述
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

// 1) build-data：在 i18n 段之前插入 relics.json 覆盖写
const bdPath = join(ROOT, '03_数据与原型', 'tools', 'build-data.mjs');
let bd = readFileSync(bdPath, 'utf8');
const marker = '// 遗物大全 / 获得遗物弹窗直接读 data.relics 的 zh_desc';
const insert = [
  '',
  marker + '，所以把兜底描述一并写回 relics.json',
  "writeJson(join(DATA, 'relics', 'relics.json'), relics.map((r) => ({",
  '  ...r,',
  '  zh_desc: zh[`relic.${r.id}.desc`] ?? r.zh_desc,',
  '  en_desc: en[`relic.${r.id}.desc`] ?? r.en_desc,',
  '  hidden: !!(r.note && !/^忠实/.test(String(r.note))) || /_fake$/.test(r.id),',
  '})));',
  '',
  '',
].join('\n');

if (bd.includes(marker)) {
  console.log('build-data：已存在覆盖写，跳过');
} else {
  const re = /for \(const r of relics\) \{\r?\n  zh\[`relic\.\$\{r\.id\}\.name`\] = r\.zh; en\[`[^`]*`\] = r\.en;\r?\n/;
  const m = bd.match(re);
  if (!m) throw new Error('relic i18n loop anchor not found (regex)');
  bd = bd.replace(re, insert + m[0]);
  writeFileSync(bdPath, bd, 'utf8');
  console.log('build-data：已插入 relics.json 覆盖写（带兜底描述）');
}

// 2) template：遗物大全改用 i18n 描述（relicDesc）
const tpl = join(ROOT, '04_M0原型', 'web', 'template.html');
let html = readFileSync(tpl, 'utf8');
const a = '${r.zh_desc || \'（无说明）\'}';
const b = '${relicDesc(r.id) || \'（无说明）\'}';
if (!html.includes(a)) throw new Error('template compendium anchor not found');
html = html.replace(a, b);
writeFileSync(tpl, html, 'utf8');
console.log('template：遗物大全改用 relicDesc（i18n 兜底描述）');
