// v76 遗物品质掉落回归测试：普通/罕见/稀有 6:3:1、商店只卖 Shop 池、事件给 Event 池、先古不进随机池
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
  assert.ok(Math.abs(counts.common / total - 0.6) < 0.05, `普通比例 ${(counts.common / total * 100).toFixed(1)}%`);
  assert.ok(Math.abs(counts.uncommon / total - 0.3) < 0.05, `罕见比例 ${(counts.uncommon / total * 100).toFixed(1)}%`);
  assert.ok(Math.abs(counts.rare / total - 0.1) < 0.03, `稀有比例 ${(counts.rare / total * 100).toFixed(1)}%`);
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
    assert.equal(r.pool, 'shop', `商店遗物 ${it.id} 应来自 Shop 池`);
  }
});

test('事件给遗物走 Event 池', () => {
  const { rng, run } = newRun(20261027);
  applyRunEffects(data, run, [{ op: 'grant_relic', count: 1, rarity: 'random', pool: 'event' }], rng);
  const got = (run.pendingRelicShow ?? []).pop();
  assert.ok(got, '应获得一件遗物');
  assert.equal(data.relics.get(got).pool, 'event', '事件遗物应来自 Event 池');
});

test('商店货架：5 张职业牌(2攻2技1能+1半价特惠) + 2 张中立牌(1罕见1稀有) + 3 遗物 + 3 药水 + 删牌', () => {
  const { rng, run } = newRun(20261030);
  const shop = buildShop(data, run, rng);
  const cards = shop.filter((it) => it.kind === 'card');
  const classCards = cards.filter((it) => data.cards.get(it.id).class === run.classId);
  const neutral = cards.filter((it) => data.cards.get(it.id).class === 'neutral');
  assert.equal(classCards.length, 5, '应有 5 张职业牌');
  assert.equal(classCards.filter((it) => data.cards.get(it.id).type === 'attack').length, 2, '应有 2 张攻击牌');
  assert.equal(classCards.filter((it) => data.cards.get(it.id).type === 'skill').length, 2, '应有 2 张技能牌');
  assert.equal(classCards.filter((it) => data.cards.get(it.id).type === 'power').length, 1, '应有 1 张能力牌');
  const sales = classCards.filter((it) => it.onSale);
  assert.equal(sales.length, 1, '职业牌里应有 1 张半价特惠');
  assert.ok(sales[0]!.saleBasePrice && sales[0]!.price < sales[0]!.saleBasePrice, '特惠价应低于原价');
  assert.equal(neutral.length, 2, '应有 2 张中立牌');
  assert.equal(neutral.filter((it) => data.cards.get(it.id).rarity === 'uncommon').length, 1, '中立牌应含 1 张罕见');
  assert.equal(neutral.filter((it) => data.cards.get(it.id).rarity === 'rare').length, 1, '中立牌应含 1 张稀有');
  assert.equal(shop.filter((it) => it.kind === 'relic').length, 3, '应有 3 件遗物');
  assert.equal(shop.filter((it) => it.kind === 'potion').length, 3, '应有 3 瓶药水');
  assert.equal(shop.filter((it) => it.kind === 'removal').length, 1, '应有 1 个删牌服务');
});
