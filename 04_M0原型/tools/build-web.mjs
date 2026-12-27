#!/usr/bin/env node
// 零依赖打包：把 M0 的 TypeScript 内核 + JSON 数据 + UI 模板 打包成单文件 HTML（可直接双击打开试玩）
//
// 原理：Node 24 内置 `module.stripTypeScriptTypes()` 可把 TS 源码剥离类型变成 JS，
//      再把各模块按依赖顺序拼成一个作用域（模块间原本的 import/export 全部剥离），
//      最后把 data/*.json 与 i18n 内联进页面。全程不需要 npm install。

import { stripTypeScriptTypes } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');                       // 04_M0原型
const PROJECT = join(ROOT, '..');                    // 卡牌对战游戏
const DATA_DIR = join(PROJECT, '03_数据与原型', 'data');
const I18N_DIR = join(PROJECT, '03_数据与原型', 'i18n');

// 依赖顺序（函数/类声明在拼接后共享同一作用域）
const CORE_FILES = [
  'core/types.ts',
  'core/rng.ts',
  'core/state.ts',
  'core/races.ts',
  'core/damage.ts',
  'core/effects/helpers.ts',
  'core/effects/hooks.ts',
  'core/effects/ops-combat.ts',
  'core/effects/ops-summon.ts',
  'core/effects/ops-cards.ts',
  'core/effects/play.ts',
  'core/enemyAI.ts',
  'core/engine/turn.ts',
  'core/engine/phases.ts',
  'core/run/map.ts',
  'core/run/state.ts',
  'core/run/relics.ts',
  'core/run/rewards.ts',
  'core/run/events.ts',
  'core/run/shop.ts',
  'core/run/endless.ts',
  'core/run/progression.ts',          // 局内爬塔逻辑（与模拟器共用同一套）
];

function transpile(rel) {
  const src = readFileSync(join(ROOT, 'src', rel), 'utf8');
  let js = stripTypeScriptTypes(src, { mode: 'strip' });
  // 剥离值导入（浏览器单文件里共享作用域，无需 import）
  js = js.replace(/^[ \t]*import\s+[^;]*?from\s+['"][^'"]+['"];?[ \t]*$/gm, '');
  js = js.replace(/^[ \t]*import\s+['"][^'"]+['"];?[ \t]*$/gm, '');
  // 剥离 export 关键字与导出列表
  js = js.replace(/^[ \t]*export\s+(const|let|var|function|class|async)\b/gm, '$1');
  js = js.replace(/^[ \t]*export\s*\{[^}]*\}(?:\s*from\s*['"][^'"]+['"])?;?[ \t]*$/gm, '');
  return js.trim();
}

function readJson(p) {
  return JSON.parse(readFileSync(p, 'utf8'));
}
function readJsonDir(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir)) {
    if (f.endsWith('.json')) out.push(...readJson(join(dir, f)));
  }
  return out;
}

const readIconJson = (name) => {
  const p = join(PROJECT, '03_数据与原型', '参考', name);
  return existsSync(p) ? readJson(p) : {};
};
const rawDataVer = readJson(join(DATA_DIR, 'balance.json')).version || 'v0';
const verTag = encodeURIComponent(rawDataVer);

// 外置随从头像（#4 首屏瘦身）：将 144 枚 base64 WebP 导出到 assets/minions/<id>.webp，icons.js 只存 URL 映射
const rawMinionIcons = readIconJson('_minion-icons.json');
const minionsAssetDir = join(ROOT, 'assets', 'minions');
if (!existsSync(minionsAssetDir)) mkdirSync(minionsAssetDir, { recursive: true });
const minionUrlMap = {};
for (const [id, uri] of Object.entries(rawMinionIcons)) {
  if (typeof uri === 'string' && uri.startsWith('data:image/webp;base64,')) {
    const buf = Buffer.from(uri.slice('data:image/webp;base64,'.length), 'base64');
    const outPng = join(minionsAssetDir, `${id}.webp`);
    if (!existsSync(outPng) || Buffer.compare(readFileSync(outPng), buf) !== 0) {
      writeFileSync(outPng, buf);
    }
    minionUrlMap[id] = `assets/minions/${id}.webp?v=${verTag}`;
  } else if (typeof uri === 'string') {
    minionUrlMap[id] = uri;
  }
}

// 扫描一卡一图与全身立绘清单（缺图自动回退旧通用图/圆头像）
const cardsAssetDir = join(ROOT, 'assets', 'cards');
const cardArts = existsSync(cardsAssetDir)
  ? readdirSync(cardsAssetDir).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5))
  : [];
const spritesAssetDir = join(ROOT, 'assets', 'sprites');
const sprites = existsSync(spritesAssetDir)
  ? readdirSync(spritesAssetDir).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5))
  : [];

const iconBundle = {
  relicIcons: readIconJson('_relic-icons.json'),
  potionIcons: readIconJson('_potion-icons.json'),
  minionIcons: minionUrlMap,
  cardArts,
  sprites,
};
const assetsDir = join(ROOT, 'assets');
if (!existsSync(assetsDir)) mkdirSync(assetsDir, { recursive: true });
const iconsJs = `window.__CARDGAME_ICONS = ${JSON.stringify(iconBundle)};\n`;
new Function(iconsJs);
const iconsOutPath = join(assetsDir, 'icons.js');
writeFileSync(iconsOutPath, iconsJs, 'utf8');

// ── 收集数据（形状与 GameData 一致，只是用数组存，运行时转 Map）──
const rawData = {
  cards: readJsonDir(join(DATA_DIR, 'cards')),
  statuses: readJson(join(DATA_DIR, 'statuses.json')),
  summons: readJson(join(DATA_DIR, 'summons', 'summons.json')),
  relics: readJson(join(DATA_DIR, 'relics', 'relics.json')),
  potions: readJson(join(DATA_DIR, 'potions', 'potions.json')),
  keywords: readJson(join(DATA_DIR, 'keywords.json')),
  balance: readJson(join(DATA_DIR, 'balance.json')),
  enemies: [],
  encounters: {},
  events: [],
  i18n: readJson(join(I18N_DIR, 'zh-CN.json')),
};

// 事件（events.json 顶层是 { events: [...], summary: {...} }）
const eventsPath = join(DATA_DIR, 'events', 'events.json');
if (existsSync(eventsPath)) {
  const payload = readJson(eventsPath);
  rawData.events = payload.events ?? (Array.isArray(payload) ? payload : []);
}

const enemyDir = join(DATA_DIR, 'enemies');
if (existsSync(enemyDir)) {
  for (const f of readdirSync(enemyDir)) {
    if (!f.endsWith('.json')) continue;
    const payload = readJson(join(enemyDir, f));
    rawData.enemies.push(...(payload.enemies ?? []));
    const act = f.match(/act(\d+)/)?.[1];
    if (act && payload.encounters) rawData.encounters[act] = payload.encounters;
  }
}

// ── 生成 bundle ──
const coreJs = CORE_FILES.map((f) => `\n// ═══════════════ ${f} ═══════════════\n${transpile(f)}`).join('\n');
const dataJs = `\nconst RAW = ${JSON.stringify(rawData)};\n` +
  `function toMap(arr) { const m = new Map(); for (const x of arr) m.set(x.id, x); return m; }\n` +
  `function loadGameData() {\n` +
  `  const icons = (typeof window !== 'undefined' && window.__CARDGAME_ICONS) || {};\n` +
  `  return {\n` +
  `    cards: toMap(RAW.cards), statuses: toMap(RAW.statuses), summons: toMap(RAW.summons),\n` +
  `    relics: toMap(RAW.relics), potions: toMap(RAW.potions), keywords: toMap(RAW.keywords), enemies: toMap(RAW.enemies),\n` +
  `    balance: RAW.balance, i18n: RAW.i18n, events: RAW.events,\n` +
  `    relicIcons: icons.relicIcons || {}, potionIcons: icons.potionIcons || {}, minionIcons: icons.minionIcons || {},
    cardArts: new Set(icons.cardArts || []), sprites: new Set(icons.sprites || []),\n` +
  `    encounters: new Map(Object.entries(RAW.encounters).map(([k,v])=>[Number(k),v])),\n` +
  `  };\n` +
  `}\n`;

const templatePath = join(ROOT, 'web', 'template.html');
if (!existsSync(templatePath)) {
  console.error(`缺少 UI 模板：${templatePath}`);
  process.exit(1);
}
let html = readFileSync(templatePath, 'utf8');

const loadPartsDir = (subDir, ext) => {
  const dir = join(ROOT, 'web', subDir);
  if (!existsSync(dir)) return '';
  return readdirSync(dir)
    .filter((f) => f.endsWith(ext))
    .sort((a, b) => a.localeCompare(b))
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\r\n');
};
if (html.includes('<!--STYLE_BUNDLE-->')) {
  html = html.replace('<!--STYLE_BUNDLE-->', () => loadPartsDir('styles', '.css'));
}
if (html.includes('<!--UI_BUNDLE-->')) {
  html = html.replace('<!--UI_BUNDLE-->', () => loadPartsDir('ui', '.js'));
}
const bundle = `<script src="assets/icons.js?v=${verTag}">${'</script>'}\n<script>\n${coreJs}\n${dataJs}\n${'</script>'}`;
// 占位符：<!--CORE_BUNDLE-->
if (!html.includes('<!--CORE_BUNDLE-->')) {
  console.error('模板里缺少 <!--CORE_BUNDLE--> 占位符');
  process.exit(1);
}
html = html.replace('<!--CORE_BUNDLE-->', () => bundle);

// ── 构建后自检：把页面里**每一段内联脚本**都交给 V8 解析一遍 ──
// 2026-10-21 线上白屏事故的教训：两处 TS 语法漏进产物（core 里的类型断言、模板 UI 脚本里的
// `as string`），整页 SyntaxError、脚本完全不执行，但构建照旧打印「打包完成」，部署后才发现。
// 现在写盘前逐段 `new Function` 解析，任何语法错误都直接中止构建。
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '');
if (inlineScripts.length === 0) {
  console.error('✗ 产物里没有找到任何内联脚本，检查 <!--CORE_BUNDLE--> 替换是否生效');
  process.exit(1);
}
for (let si = 0; si < inlineScripts.length; si++) {
  const js = inlineScripts[si];
  if (!js.trim()) continue;
  try {
    // eslint-disable-next-line no-new-func
    new Function(js);
  } catch (err) {
    console.error(`✗ 第 ${si + 1} 段内联脚本存在语法错误，已中止（未写盘）：${err.message}`);
    const m = /<anonymous>:(\d+)/.exec(String(err.stack ?? ''));
    if (m) {
      const all = js.split('\n');
      const line = Number(m[1]);
      for (let i = Math.max(0, line - 3); i < Math.min(all.length, line + 2); i++) {
        console.error(`  ${i + 1}: ${all[i]?.slice(0, 220)}`);
      }
    }
    process.exit(1);
  }
}

// UI 脚本单独放（模板里已有），这里只需保证 core 在它之前

const outDir = join(ROOT, 'web');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
const outFile = join(ROOT, '三层试玩.html');
writeFileSync(outFile, html, 'utf8');

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
const iconsKb = (Buffer.byteLength(iconsJs, 'utf8') / 1024).toFixed(0);
console.log('✅ 打包完成');
console.log(`   卡牌 ${rawData.cards.length} · 状态 ${rawData.statuses.length} · 召唤物 ${rawData.summons.length} · 遗物 ${rawData.relics.length} · 药水 ${rawData.potions.length}`);
console.log(`   敌人 ${rawData.enemies.length} · 编队层 ${Object.keys(rawData.encounters).join('/')} · 文案 ${Object.keys(rawData.i18n).length} 条`);
console.log(`   输出：${outFile}（${sizeKb} KB）+ assets/icons.js（${iconsKb} KB）`);
