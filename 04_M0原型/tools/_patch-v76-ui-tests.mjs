// v76：遗物品质 UI（遗物大全按品质分组、获得弹窗显示品质）+ 品质掉落测试
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const WEB = `${ROOT}/04_M0原型/web/template.html`;
const TESTS = `${ROOT}/04_M0原型/tests`;

// ───────── 1) template UI ─────────
let html = readFileSync(WEB, 'utf8');
const rep = (a, b, label) => {
  if (!html.includes(a)) { console.log('⚠ 未命中:', label); return; }
  html = html.split(a).join(b);
};
rep(
  "const RELIC_RARITY_ZH = { starter: '初始', relic: '遗物', basic: '初始', common: '普通', uncommon: '罕见', rare: '稀有', boss: 'Boss' };",
  "const RELIC_RARITY_ZH = { starter: '初始', relic: '遗物', basic: '初始', common: '普通', uncommon: '罕见', rare: '稀有', boss: 'Boss', shop: '商店', event: '事件', ancient: '先古', special: '特殊' };",
  'RELIC_RARITY_ZH',
);
rep(
  "const RELIC_RARITY_ORDER = ['starter', 'relic'];",
  "const RELIC_RARITY_ORDER = ['ancient', 'rare', 'uncommon', 'common', 'shop', 'event', 'starter', 'special', 'relic'];",
  'RELIC_RARITY_ORDER',
);
rep(
  "const RELIC_GROUP_ZH = { starter: '初始遗物', relic: '遗物', basic: '初始遗物', common: '普通遗物', uncommon: '罕见遗物', rare: '稀有遗物', boss: 'Boss 遗物' };",
  "const RELIC_GROUP_ZH = { starter: '初始遗物', relic: '遗物', basic: '初始遗物', common: '普通遗物', uncommon: '罕见遗物', rare: '稀有遗物', boss: 'Boss 遗物', shop: '商店遗物', event: '事件遗物', ancient: '先古遗物', special: '特殊遗物' };",
  'RELIC_GROUP_ZH',
);
rep(
  "  const rar = r.rarity ?? 'common';",
  "  // v76：显示官方品质（rarity_key），旧数据回退到 rarity\n  const rar = r.rarity_key ?? r.rarity ?? 'common';",
  'showRelicGained rarity',
);
rep(
  "  for (const rarity of RELIC_RARITY_ORDER) {\n    const group = all.filter((r) => r.rarity === rarity);",
  "  for (const rarity of RELIC_RARITY_ORDER) {\n    const group = all.filter((r) => (r.rarity_key ?? r.rarity) === rarity);",
  'compendium grouping',
);
rep(
  "      + group.map((r) => `<div class=\"relicCmpCard r-${r.rarity}\">",
  "      + group.map((r) => `<div class=\"relicCmpCard r-${r.rarity_key ?? r.rarity}\">",
  'compendium card class',
);
writeFileSync(WEB, html, 'utf8');
console.log('template：品质 UI 已更新');

// ───────── 2) 品质掉落测试 ─────────
const testFile = `${TESTS}/relicRarity.test.ts`;
writeFileSync(testFile, `// v76 遗物品质掉落回归测试：普通/罕见/稀有 6:3:1、商店只卖 Shop 池、事件给 Event 池、先古不进随机池
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, grantRandomRelic, buildShop, applyRunEffects } from '../src/core/run.ts';

const data = loadGameData();
const newRun = (seed = 20261024) => {
  const rng = new Rng(seed);
  return { rng, run: createRun(data, { classId: 'sword', seed, ascension: 0, rng }) };
};

test('遗物品质掉落接近 6:3:1（普通 60% / 罕见 30% / 稀有 10%）', () => {
  const { rng, run } = newRun(20261024);
  const counts = { common: 0, uncommon: 0, rare: 0 };
  const N = 2000;
  for (let i = 0; i < N; i++) {
    run.relics = [];
    run.pendingRelicShow = [];
    const r = grantRandomRelic(data, run, rng);
    assert.ok(r, '应能抽到遗物');
    counts[r.rarity_key] = (counts[r.rarity_key] ?? 0) + 1;
  }
  const total = counts.common + counts.uncommon + counts.rare;
  assert.equal(total, N);
  assert.ok(Math.abs(counts.common / total - 0.6) < 0.05, \`普通比例 \${(counts.common / total * 100).toFixed(1)}%\`);
  assert.ok(Math.abs(counts.uncommon / total - 0.3) < 0.05, \`罕见比例 \${(counts.uncommon / total * 100).toFixed(1)}%\`);
  assert.ok(Math.abs(counts.rare / total - 0.1) < 0.03, \`稀有比例 \${(counts.rare / total * 100).toFixed(1)}%\`);
});

test('随机池永远不会出先古遗物', () => {
  const { rng, run } = newRun(20261025);
  for (let i = 0; i < 500; i++) {
    run.relics = [];
    run.pendingRelicShow = [];
    const r = grantRandomRelic(data, run, rng);
    assert.ok(r && !r.ancient_group, '随机池不应出现先古遗物');
    assert.equal(r.pool, 'shared');
  }
});

test('商店只卖 Shop 池遗物', () => {
  const { rng, run } = newRun(20261026);
  const shop = buildShop(data, run, rng);
  const relics = shop.filter((it) => it.kind === 'relic');
  assert.ok(relics.length > 0, '商店应有遗物');
  for (const it of relics) {
    const r = data.relics.get(it.id);
    assert.equal(r.pool, 'shop', \`商店遗物 \${it.id} 应来自 Shop 池\`);
  }
});

test('事件给遗物走 Event 池', () => {
  const { rng, run } = newRun(20261027);
  applyRunEffects(data, run, [{ op: 'grant_relic', count: 1, rarity: 'random', pool: 'event' }], rng);
  const got = (run.pendingRelicShow ?? []).pop();
  assert.ok(got, '应获得一件遗物');
  assert.equal(data.relics.get(got).pool, 'event', '事件遗物应来自 Event 池');
});
`);
console.log('已生成 relicRarity.test.ts');
