// v85：① 商店改版（6 职业牌 + 3 中立牌 + 3 遗物 + 3 药水）；② 变化牌结果反馈（run.lastTransformed + 弹窗明细）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;

let run = readFileSync(`${SRC}/run.ts`, 'utf8');

// ───────── 1) RunState 加 lastTransformed ─────────
if (!run.includes('lastTransformed')) {
  const anchor = '  /** v70：待展示「获得遗物」弹窗的委托队列（巨大扭蛋等一次给多件时逐个弹） */';
  if (!run.includes(anchor)) throw new Error('RunState anchor not found');
  run = run.replace(anchor, `  /** v85：最近一次「变化卡牌」的结果（用于界面弹窗展示） */
  lastTransformed?: { from: string; to: string }[];
  /** v70：待展示「获得遗物」弹窗的委托队列（巨大扭蛋等一次给多件时逐个弹） */`);
  console.log('run.ts：RunState.lastTransformed');
}

// ───────── 2) applyRelicRunEffect 的 transform_cards 记录结果 ─────────
const relicTransform = `        run.deck[pick.i] = newId;
        if (e.upgrade) run.upgraded.push(newId);`;
if (run.includes(relicTransform) && !run.includes('run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];')) {
  run = run.replace(relicTransform, `        run.deck[pick.i] = newId;
        if (e.upgrade) run.upgraded.push(newId);
        run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];`);
  console.log('run.ts：遗物变化记录');
}

// ───────── 3) applyRunEffects 的 transform_cards 也记录 ─────────
const effectTransform = `          run.deck[idx] = newId;
          const up = run.upgraded.indexOf(oldId);`;
if (run.includes(effectTransform)) {
  run = run.replace(effectTransform, `          run.deck[idx] = newId;
          run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];
          const up = run.upgraded.indexOf(oldId);`);
  console.log('run.ts：事件变化记录');
}

// ───────── 4) buildShop 改版 ─────────
const oldShopBody = run.slice(run.indexOf('export function buildShop('));
const endIdx = oldShopBody.indexOf('\n}\n');
if (endIdx < 0) throw new Error('buildShop end not found');
const newShop = `export function buildShop(data: GameData, run: RunState, rng: Rng): ShopItem[] {
  const prices = data.balance.shop.prices as Record<string, number[]>;
  const items: ShopItem[] = [];
  const colorlessMul = Number((prices as Record<string, number>).colorless_multiplier ?? 1.2);
  const classCards = (rarity: string) => cardPoolOf(data, run, rollCardPool(data, run, rng))
    .filter((c) => c.class === run.classId && c.rarity === rarity);
  const neutralCards = (rarity: string) => cardPoolOf(data, run, 'class', true)
    .filter((c) => c.class === 'neutral' && c.rarity === rarity);
  const has = (id: string) => items.some((x) => x.id === id);
  const pushCard = (bucket: { id: string }[], key: string, mul = 1): boolean => {
    const avail = bucket.filter((c) => !has(c.id));
    if (!avail.length) return false;
    const c = rng.pick(avail);
    const [lo, hi] = prices[key]!;
    items.push({ kind: 'card', id: c.id, price: Math.max(1, Math.floor(rng.int(lo!, hi!) * mul)), sold: false });
    return true;
  };
  // v85：6 张职业牌（3 普通 / 2 罕见 / 1 稀有）
  for (const rar of ['common', 'common', 'common', 'uncommon', 'uncommon', 'rare']) {
    pushCard(classCards(rar), rar === 'rare' ? 'card_rare' : rar === 'uncommon' ? 'card_uncommon' : 'card_common');
  }
  // v85：3 张中立牌（左下角；无色牌价格 ×colorless_multiplier）
  for (const rar of ['common', 'uncommon', 'rare']) {
    pushCard(neutralCards(rar), rar === 'rare' ? 'card_rare' : rar === 'uncommon' ? 'card_uncommon' : 'card_common', colorlessMul);
  }
  // v85：3 件遗物（Shop 池，按品质定价）
  const relicPool = [...data.relics.values()].filter(
    (r) => r.pool === 'shop' && !run.relics.includes(r.id) && !r.hidden,
  );
  for (let i = 0; i < 3 && relicPool.length; i++) {
    const avail = relicPool.filter((r) => !has(r.id));
    if (!avail.length) break;
    const r = rng.pick(avail);
    const priceKey = r.rarity_key === 'rare' ? 'relic_rare' : r.rarity_key === 'uncommon' ? 'relic_uncommon' : 'relic_common';
    const [lo, hi] = (prices[priceKey] ?? prices.relic_common)!;
    items.push({ kind: 'relic', id: r.id, price: rng.int(lo!, hi!), sold: false });
  }
  // v85：3 瓶药水
  const potionPool = [...data.potions.values()];
  for (let i = 0; i < 3 && potionPool.length; i++) {
    const avail = potionPool.filter((p) => !items.some((x) => x.kind === 'potion' && x.id === p.id));
    if (!avail.length) break;
    const p = rng.pick(avail);
    const [lo, hi] = prices[\`potion_\${p.rarity}\`] ?? prices.potion_common!;
    items.push({ kind: 'potion', id: p.id, price: rng.int(lo!, hi!), sold: false });
  }
  items.push({ kind: 'removal', id: 'removal', price: run.cardRemovalCost, sold: false });

  // 信使 / 会员卡：商店折扣（数据里 passives.shop_discount 为 0.8 / 0.5）
  const discount = Number(runPassives(data, run).shop_discount ?? 1);
  if (discount > 0 && discount < 1) {
    for (const it of items) it.price = Math.max(1, Math.floor(it.price * discount));
  }
  return items;
}
`;
run = run.slice(0, run.indexOf('export function buildShop(')) + newShop + run.slice(run.indexOf('export function buildShop(') + endIdx + 3);
console.log('run.ts：商店改版（6 职业 + 3 中立 + 3 遗物 + 3 药水）');

// ───────── 5) applyEventOption / addRelic 清空 lastTransformed ─────────
if (!run.includes("run.lastTransformed = [];")) {
  const clearAnchor = "  // 先清掉上一次的 lastRelic / lastCardGained，避免事件没给东西却弹出旧面板";
  if (run.includes(clearAnchor)) {
    run = run.replace(clearAnchor, clearAnchor + "\n  run.lastTransformed = [];");
  }
}
writeFileSync(`${SRC}/run.ts`, run, 'utf8');
console.log('run.ts 完成');
