// v76：遗物品质掉落（普通:罕见:稀有 = 6:3:1）+ 商店只卖 Shop 池 + 事件从 Event 池给遗物
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;
const EV = `${ROOT}/03_数据与原型/source/events.sts2.mjs`;

// ───────── 1) run.ts ─────────
let run = readFileSync(`${SRC}/run.ts`, 'utf8');

// 1.1 新增 pickRelicFromPool + 重写 grantRandomRelic
const oldGrant = `export function grantRandomRelic(data: GameData, run: RunState, rng: Rng, rarity?: string): RelicDef | null {
  // 2026-10-22 遗物去品质化（照搬 STS 且不分稀有度）：随机池 = 所有非初始遗物
  // 2026-10-22 晚：note 以「近似」开头的遗物标记 hidden，暂时屏蔽（明天逐件核对）
  // v54：先古遗物（ancient_group）不进普通随机池，只能由「先古遗物三选一」获得
  const owned = new Set(run.relics);
  const pool = [...data.relics.values()].filter(
    (r) => r.rarity !== 'starter' && !owned.has(r.id) && !r.hidden && !r.ancient_group,
  );
  if (!pool.length) return null;
  const relic = rng.pick(pool);
  addRelic(data, run, rng, relic);
  return relic;
}`;
const newGrant = `/** v76：按池 + 品质取一件遗物（shared/shop/event/starter/ancient/special） */
function pickRelicFromPool(
  data: GameData, run: RunState, rng: Rng, pool: string, rarityKey?: string,
): RelicDef | null {
  const owned = new Set(run.relics);
  const base = [...data.relics.values()].filter(
    (r) => r.pool === pool && !owned.has(r.id) && !r.hidden && !r.ancient_group && r.rarity !== 'starter',
  );
  const bucket = rarityKey ? base.filter((r) => r.rarity_key === rarityKey) : base;
  const use = bucket.length ? bucket : base;
  if (!use.length) return null;
  const relic = rng.pick(use);
  addRelic(data, run, rng, relic);
  return relic;
}

export function grantRandomRelic(data: GameData, run: RunState, rng: Rng, rarity?: string): RelicDef | null {
  // v76：普通掉落按官方品质权重 6:3:1（普通 60% / 罕见 30% / 稀有 10%），只从 shared 池抽。
  // 商店/事件/先古各有专属池，见 buildShop / grant_relic / rollRelicChoices。
  // 指定 rarity 时按指定品质抽；先古（ancient_group）永不进普通随机池。
  const want = rarity && rarity !== 'random' ? rarity : undefined;
  if (want && ['common', 'uncommon', 'rare'].includes(want)) {
    return pickRelicFromPool(data, run, rng, 'shared', want);
  }
  const roll = rng.int(1, 10);
  const key = roll <= 6 ? 'common' : roll <= 9 ? 'uncommon' : 'rare';
  return pickRelicFromPool(data, run, rng, 'shared', key)
    ?? pickRelicFromPool(data, run, rng, 'shared');
}`;
if (!run.includes(oldGrant)) throw new Error('grantRandomRelic anchor not found');
if (run.includes('v76：按池 + 品质取一件遗物')) {
  console.log('grantRandomRelic 已改过');
} else {
  run = run.replace(oldGrant, newGrant);
  console.log('run.ts：grantRandomRelic 改为 6:3:1 + 按池');
}

// 1.2 applyRunEffects 的 grant_relic：事件池
const oldEventGrant = `      case 'grant_relic': {
        const relic = grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (relic) notes.push(\`获得遗物「\${relic.zh}」\`);
        break;
      }`;
const newEventGrant = `      case 'grant_relic': {
        // v76：事件给遗物默认走 Event 池（e.pool === 'event'）；指定 common/uncommon/rare 时按品质随机
        const want = e.rarity as string | undefined;
        let relic: RelicDef | null = null;
        if (e.pool === 'event' && (!want || want === 'random')) {
          relic = pickRelicFromPool(data, run, rng, 'event');
        } else {
          relic = grantRandomRelic(data, run, rng, want);
        }
        if (relic) notes.push(\`获得遗物「\${relic.zh}」\`);
        break;
      }`;
if (!run.includes(oldEventGrant)) throw new Error('applyRunEffects grant_relic anchor not found');
if (!run.includes("if (e.pool === 'event'")) {
  run = run.replace(oldEventGrant, newEventGrant);
  console.log('run.ts：事件 grant_relic 走 Event 池');
}

// 1.3 buildShop：只卖 Shop 池，价格按品质
const oldShopPool = `  const relicPool = [...data.relics.values()].filter(
    (r) => r.rarity !== 'starter' && !run.relics.includes(r.id) && !r.hidden && !r.ancient_group,
  );`;
const newShopPool = `  // v76：商店只卖「商店遗物」池（官方 Shop Relic），价格按品质区间
  const relicPool = [...data.relics.values()].filter(
    (r) => r.pool === 'shop' && !run.relics.includes(r.id) && !r.hidden,
  );`;
if (!run.includes(oldShopPool)) throw new Error('buildShop relicPool anchor not found');
if (!run.includes("r.pool === 'shop' && !run.relics.includes")) {
  run = run.replace(oldShopPool, newShopPool);
  console.log('run.ts：商店遗物池 → shop');
}
const oldShopPrice = `    // 去品质化：遗物统一按 relic_common 的价格区间
    const [lo, hi] = prices.relic_common!;
    items.push({ kind: 'relic', id: r.id, price: rng.int(lo!, hi!), sold: false });`;
const newShopPrice = `    // v76：按品质定价（普通/罕见/稀有对应不同价格区间）
    const priceKey = r.rarity_key === 'rare' ? 'relic_rare' : r.rarity_key === 'uncommon' ? 'relic_uncommon' : 'relic_common';
    const [lo, hi] = (prices[priceKey] ?? prices.relic_common)!;
    items.push({ kind: 'relic', id: r.id, price: rng.int(lo!, hi!), sold: false });`;
if (!run.includes(oldShopPrice)) throw new Error('buildShop price anchor not found');
if (!run.includes("priceKey === 'rare'")) {
  run = run.replace(oldShopPrice, newShopPrice);
  console.log('run.ts：商店遗物按品质定价');
}
writeFileSync(`${SRC}/run.ts`, run, 'utf8');

// ───────── 2) 事件数据：RELIC helper 加 pool: 'event' ─────────
let ev = readFileSync(EV, 'utf8');
const oldRelicHelper = "const RELIC = (count = 1, rarity = 'random') => ({ op: 'grant_relic', count, rarity });";
if (ev.includes(oldRelicHelper) && !ev.includes("pool: 'event'")) {
  ev = ev.replace(oldRelicHelper, "const RELIC = (count = 1, rarity = 'random') => ({ op: 'grant_relic', count, rarity, pool: 'event' });");
  writeFileSync(EV, ev, 'utf8');
  console.log('事件数据：RELIC helper 加 pool=event');
}
