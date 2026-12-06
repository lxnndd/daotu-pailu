// 构建 PvP 服务器运行时 bundle：web/pvp-bundle.mjs
//
// 与 build-web.mjs 同一套思路：把 core（及 sim/bot、pvp/battle）的 TS 逐文件 strip 类型后
// 拼接进同一作用域，并把游戏数据 JSON 内联，产出**纯 JS 的 ES module**，供服务器端
// `web/pvp.mjs` 与 `web/server.mjs` 直接 import（服务器不需要 TypeScript 运行时）。
//
// 用法：node tools/build-pvp.mjs
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');                    // 04_M0原型
const PROJECT = join(ROOT, '..');                 // 卡牌对战游戏
const DATA_DIR = join(PROJECT, '03_数据与原型', 'data');
const I18N_DIR = join(PROJECT, '03_数据与原型', 'i18n');

// 依赖顺序（拼接后共享同一作用域，顺序即声明顺序）
const FILES = [
  'core/types.ts',
  'core/rng.ts',
  'core/state.ts',
  'core/races.ts',
  'core/damage.ts',
  'core/effects.ts',
  'core/enemyAI.ts',
  'core/engine.ts',
  'core/run.ts',
  'sim/bot.ts',
  'pvp/battle.ts',
];

function transpile(rel) {
  const src = readFileSync(join(ROOT, 'src', rel), 'utf8');
  let js = stripTypeScriptTypes(src, { mode: 'strip' });
  // 剥离值导入（bundle 内共享作用域）
  js = js.replace(/^[ \t]*import\s+[^;]*?from\s+['"][^'"]+['"];?[ \t]*$/gm, '');
  js = js.replace(/^[ \t]*import\s+['"][^'"]+['"];?[ \t]*$/gm, '');
  // 剥离 export 关键字与导出列表
  js = js.replace(/^[ \t]*export\s+(const|let|var|function|class|async)\b/gm, '$1');
  js = js.replace(/^[ \t]*export\s*\{[^}]*\};?[ \t]*$/gm, '');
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

// ── 数据（形状与 GameData 一致，数组存，运行时转 Map）──
const rawData = {
  cards: readJsonDir(join(DATA_DIR, 'cards')),
  potionIcons: (existsSync(join(PROJECT, '03_数据与原型', '参考', '_potion-icons.json')) ? JSON.parse(readFileSync(join(PROJECT, '03_数据与原型', '参考', '_potion-icons.json'), 'utf8')) : {}),
  relicIcons: (existsSync(join(PROJECT, '03_数据与原型', '参考', '_relic-icons.json')) ? JSON.parse(readFileSync(join(PROJECT, '03_数据与原型', '参考', '_relic-icons.json'), 'utf8')) : {}),
  minionIcons: (existsSync(join(PROJECT, '03_数据与原型', '参考', '_minion-icons.json')) ? JSON.parse(readFileSync(join(PROJECT, '03_数据与原型', '参考', '_minion-icons.json'), 'utf8')) : {}),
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

const coreJs = FILES.map((f) => `\n// ═══════════════ ${f} ═══════════════\n${transpile(f)}`).join('\n');

const dataJs = `\n// ═══════════════ data ═══════════════\nconst RAW = ${JSON.stringify(rawData)};\n` +
  'function toMap(arr) { const m = new Map(); for (const x of arr) m.set(x.id, x); return m; }\n' +
  'function loadGameData() {\n' +
  '  return {\n' +
  '    cards: toMap(RAW.cards), statuses: toMap(RAW.statuses), summons: toMap(RAW.summons),\n' +
  '    relics: toMap(RAW.relics), potions: toMap(RAW.potions), keywords: toMap(RAW.keywords), enemies: toMap(RAW.enemies),\n' +
  '    balance: RAW.balance, i18n: RAW.i18n, events: RAW.events, relicIcons: RAW.relicIcons || {}, potionIcons: RAW.potionIcons || {}, minionIcons: RAW.minionIcons || {},\n' +
  '    encounters: new Map(Object.entries(RAW.encounters).map(([k, v]) => [Number(k), v])),\n' +
  '  };\n' +
  '}\n';

const exportJs = `\n// ═══════════════ exports ═══════════════\nexport {\n` +
  '  loadGameData,\n' +
  '  createPvpBattle, applyAction, toView, registerPvpEnemyDefs,\n' +
  '  playableCards, scoreCard, incomingDamage, chooseTarget,\n' +
  '  Rng,\n' +
  '};\n';

const out = `// 由 tools/build-pvp.mjs 自动生成，请勿手改\n` + coreJs + dataJs + exportJs;
const outFile = join(ROOT, 'web', 'pvp-bundle.mjs');
writeFileSync(outFile, out, 'utf8');

// 自检：ES module 能被 V8 解析（import 一次即可发现语法/作用域错误）
const sizeKb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(0);
console.log(`✅ 生成 ${outFile}（${sizeKb} KB，${FILES.length} 个源文件 + 内联数据）`);

// 构造期自检：真的实例化一次数据与一场 PvP，确保 bundle 可用
const mod = await import(new URL(`file:///${outFile.replace(/\\/g, '/')}`).href);
const data = mod.loadGameData();
const pvp = mod.createPvpBattle(data, {
  seed: 1,
  players: [
    { classId: 'sword', deckCardIds: Array(30).fill('sword_strike'), upgraded: true },
    { classId: 'body', deckCardIds: Array(30).fill('body_punch'), upgraded: true },
  ],
});
if (!pvp || pvp.phase !== 'turn' || pvp.sides[0].state.player.hp !== 90) {
  throw new Error('bundle 自检失败：createPvpBattle 结果异常');
}
console.log(`✅ bundle 自检通过：卡牌 ${data.cards.size} / 状态 ${data.statuses.size} / 先手 HP ${pvp.sides[0].state.player.hp}`);
