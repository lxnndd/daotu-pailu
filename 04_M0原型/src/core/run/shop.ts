// 商店货架生成、补货、价格刷新、购买与待办选牌结算（删卡/复制/升级/附魔）

import type { GameData } from '../types.ts';
import type { Rng } from '../rng.ts';
import {
  type RunState, type ShopItem,
  canRemoveCard, upgradedCount, canUpgradeCard, runPassives, cardLabel,
} from './state.ts';
import { addRelic } from './relics.ts';
import { addCardToRunDeck, cardPoolOf, rollCardPool } from './rewards.ts';

/** 领主阳伞：遇到商人时立即获得全部未售商品 */
export function awardLordsParasolShop(data: GameData, run: RunState, rng: Rng): void {
  if (!run.relics.includes('relic_lords_parasol') || !run.shop?.length) return;
  let gotCards = 0;
  let gotRelics = 0;
  let gotPotions = 0;
  for (const it of run.shop) {
    if (it.sold) continue;
    if (it.kind === 'card') {
      addCardToRunDeck(data, run, it.id);
      gotCards++;
    } else if (it.kind === 'relic') {
      const rel = data.relics.get(it.id);
      if (rel) addRelic(data, run, rng, rel);
      gotRelics++;
    } else if (it.kind === 'potion') {
      if (!runPassives(data, run).no_potion && run.potions.length < run.potionSlots) { run.potions.push(it.id); gotPotions++; }
    } else if (it.kind === 'removal') {
      continue;
    }
    it.sold = true;
  }
  run.log.push(`遗物「领主阳伞」：获得商人全部商品（卡 ${gotCards} / 遗物 ${gotRelics} / 药水 ${gotPotions}）`);
}

export function buildShop(data: GameData, run: RunState, rng: Rng): ShopItem[] {
  const prices = data.balance.shop.prices as Record<string, number[]>;
  const items: ShopItem[] = [];
  const colorlessMul = Number((prices as unknown as Record<string, number>).colorless_multiplier ?? 1.2);
  const shopRarW = (data.balance.card_rewards?.by_source?.shop as Record<string, number> | undefined)
    ?? { common: 54, uncommon: 37, rare: 9 };
  const rarTotal = (shopRarW.common ?? 54) + (shopRarW.uncommon ?? 37) + (shopRarW.rare ?? 9);
  const rollShopRarity = (): string => {
    const r = rng.next() * rarTotal;
    if (r < (shopRarW.rare ?? 9)) return 'rare';
    if (r < (shopRarW.rare ?? 9) + (shopRarW.uncommon ?? 37)) return 'uncommon';
    return 'common';
  };
  const has = (id: string) => items.some((x) => x.id === id);
  const pushCard = (bucket: { id: string; rarity: string }[], mul = 1): ShopItem | null => {
    const avail = bucket.filter((c) => !has(c.id));
    if (!avail.length) return null;
    const c = rng.pick(avail);
    const key = c.rarity === 'rare' ? 'card_rare' : c.rarity === 'uncommon' ? 'card_uncommon' : 'card_common';
    const [lo, hi] = prices[key] ?? prices.card_common!;
    const it: ShopItem = { kind: 'card', id: c.id, price: Math.max(1, Math.floor(rng.int(lo!, hi!) * mul)), sold: false };
    items.push(it);
    return it;
  };
  const classAll = cardPoolOf(data, run, 'class').filter((c) => c.class === run.classId);
  const classItems: ShopItem[] = [];
  for (const cardType of ['attack', 'attack', 'skill', 'skill', 'power']) {
    const rar = rollShopRarity();
    const picked =
      pushCard(classAll.filter((c) => c.type === cardType && c.rarity === rar)) ??
      pushCard(classAll.filter((c) => c.type === cardType)) ??
      pushCard(classAll);
    if (picked) classItems.push(picked);
  }
  if (classItems.length) {
    const sale = classItems[rng.int(0, classItems.length - 1)]!;
    sale.onSale = true;
    sale.saleBasePrice = sale.price;
    sale.price = Math.max(1, Math.floor(sale.price * 0.5));
  }
  const neutralAll = cardPoolOf(data, run, 'class', true).filter((c) => c.class === 'neutral');
  for (const rar of ['uncommon', 'rare']) {
    const picked =
      pushCard(neutralAll.filter((c) => c.rarity === rar), colorlessMul) ??
      pushCard(neutralAll, colorlessMul);
    if (!picked) break;
  }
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
  const potionPool = [...data.potions.values()];
  for (let i = 0; i < 3 && potionPool.length; i++) {
    const avail = potionPool.filter((p) => !items.some((x) => x.kind === 'potion' && x.id === p.id));
    if (!avail.length) break;
    const p = rng.pick(avail);
    const [lo, hi] = prices[`potion_${p.rarity}`] ?? prices.potion_common!;
    items.push({ kind: 'potion', id: p.id, price: rng.int(lo!, hi!), sold: false });
  }
  items.push({ kind: 'removal', id: 'removal', price: run.cardRemovalCost, sold: false });

  const discount = Number(runPassives(data, run).shop_discount ?? 1);
  for (const it of items) it.basePrice = it.price;
  if (discount > 0 && discount < 1) {
    for (const it of items) it.price = Math.max(1, Math.floor(it.price * discount));
  }
  return items;
}

/** 送货员：买走一件商品后立刻补一件同类新货并重新定价 */
function restockShopItem(data: GameData, run: RunState, rng: Rng, item: ShopItem): void {
  const prices = data.balance.shop.prices as Record<string, number[]>;
  const colorlessMul = Number((prices as unknown as Record<string, number>).colorless_multiplier ?? 1.2);
  const discount = Number(runPassives(data, run).shop_discount ?? 1);
  let restocked = false;
  if (item.kind === 'card') {
    const isNeutral = data.cards.get(item.id)?.class === 'neutral';
    const pool = cardPoolOf(data, run, 'class', isNeutral)
      .filter((c) => (isNeutral ? c.class === 'neutral' : c.class === run.classId))
      .filter((c) => c.id !== item.id && !run.shop.some((s) => s.kind === 'card' && s.id === c.id && !s.sold));
    if (pool.length) {
      const picked = rng.pick(pool);
      item.id = picked.id;
      const key = picked.rarity === 'rare' ? 'card_rare' : picked.rarity === 'uncommon' ? 'card_uncommon' : 'card_common';
      const [lo, hi] = prices[key] ?? prices.card_common!;
      const raw = Math.max(1, Math.floor(rng.int(lo!, hi!) * (isNeutral ? colorlessMul : 1)));
      item.basePrice = raw;
      item.price = Math.max(1, Math.floor(raw * discount));
      restocked = true;
    }
    item.onSale = false;
    delete item.saleBasePrice;
  } else if (item.kind === 'relic') {
    const pool = [...data.relics.values()].filter(
      (r) => (r.pool === 'shop' || r.pool === 'shared') && r.rarity !== 'starter' && !r.hidden && !r.ancient_group
        && !run.relics.includes(r.id) && !run.shop.some((s) => s.kind === 'relic' && s.id === r.id && !s.sold),
    );
    if (pool.length) {
      const r = rng.pick(pool);
      item.id = r.id;
      const priceKey = r.rarity_key === 'rare' ? 'relic_rare' : r.rarity_key === 'uncommon' ? 'relic_uncommon' : 'relic_common';
      const [lo, hi] = (prices[priceKey] ?? prices.relic_common)!;
      item.basePrice = rng.int(lo!, hi!);
      item.price = Math.max(1, Math.floor(item.basePrice * discount));
      restocked = true;
    }
  } else if (item.kind === 'potion') {
    const pool = [...data.potions.values()].filter(
      (p) => !run.shop.some((s) => s.kind === 'potion' && s.id === p.id && !s.sold),
    );
    if (pool.length) {
      const p = rng.pick(pool);
      item.id = p.id;
      const [lo, hi] = prices[`potion_${p.rarity}`] ?? prices.potion_common!;
      item.basePrice = rng.int(lo!, hi!);
      item.price = Math.max(1, Math.floor(item.basePrice * discount));
      restocked = true;
    }
  }
  item.sold = !restocked;
}

/** 买到折扣遗物后立刻按新折扣重算未售商品价格 */
export function refreshShopPrices(data: GameData, run: RunState): void {
  if (!run.shop?.length) return;
  const discount = Number(runPassives(data, run).shop_discount ?? 1);
  for (const it of run.shop) {
    if (it.sold) continue;
    const base = it.basePrice ?? it.price;
    it.price = Math.max(1, Math.floor(base * discount));
  }
}

export function buyFromShop(data: GameData, run: RunState, item: ShopItem, rng: Rng): { ok: boolean; msg: string } {
  if (item.sold) return { ok: false, msg: '已售出' };
  if (run.gold < item.price) return { ok: false, msg: `金币不足（需要 ${item.price}）` };
  const restock = (it: ShopItem) => {
    if (runPassives(data, run).shop_restock && it.kind !== 'removal') restockShopItem(data, run, rng, it);
  };
  if (item.kind === 'potion') {
    if (runPassives(data, run).no_potion) return { ok: false, msg: '添水：无法购买药水' };
    if (run.potions.length >= run.potionSlots) {
      return { ok: false, msg: `药水槽已满（${run.potionSlots} 格），先丢弃一瓶再买` };
    }
  }
  if (item.kind === 'removal' && !run.deck.some((id) => canRemoveCard(data, id, run.pendingChoice?.filter))) {
    return { ok: false, msg: '没有可移除的牌' };
  }
  const boughtId = item.id;
  const boughtName = item.kind === 'card'
    ? cardLabel(data, boughtId)
    : item.kind === 'relic'
      ? (data.relics.get(boughtId)?.zh ?? boughtId)
      : item.kind === 'potion'
        ? (data.potions.get(boughtId)?.zh ?? boughtId)
        : '删牌';
  run.gold -= item.price;
  item.sold = true;
  run.moneyPouchSpent = true;
  if (item.kind === 'card') {
    addCardToRunDeck(data, run, boughtId);
    restock(item);
    return { ok: true, msg: `购买「${boughtName}」，卡组 ${run.deck.length} 张` };
  }
  if (item.kind === 'relic') {
    const relic = data.relics.get(boughtId);
    if (relic) addRelic(data, run, rng, relic);
    else run.relics.push(boughtId);
    refreshShopPrices(data, run);
    restock(item);
    return { ok: true, msg: `购买遗物「${boughtName}」` };
  }
  if (item.kind === 'potion') {
    run.potions.push(boughtId);
    restock(item);
    return { ok: true, msg: `购买药水「${boughtName}」` };
  }
  const filter = run.pendingChoice?.filter;
  run.cardRemovalCost += (data.balance.shop.prices.card_removal_increment as unknown as number) ?? 25;
  run.pendingChoice = { kind: 'remove', count: 1, ...(filter ? { filter } : {}) };
  return { ok: true, msg: '请选择要从卡组中移除的牌' };
}

/** 选牌附魔结算 */
export function resolveEnchantChoice(data: GameData, run: RunState, cardId: string): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'enchant' || pc.count <= 0) return false;
  const def = data.cards.get(cardId);
  if (!def || !run.deck.includes(cardId)) return false;
  if (pc.filter && def.type !== pc.filter) return false;
  run.enchants = run.enchants ?? [];
  run.enchants.push({ id: cardId, type: (pc.enchantType ?? 'sharp') as never, value: pc.enchantValue ?? 2 });
  run.log.push(`附魔：${cardLabel(data, cardId)} 获得「${pc.enchantType} ${pc.enchantValue}」`);
  pc.count -= 1;
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

/** 删卡待办结算 */
export function resolveRemove(data: GameData, run: RunState, cardId: string, upgraded = false): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'remove' || pc.count <= 0) return false;
  if (!canRemoveCard(data, cardId, pc.filter, pc.excludeIds)) return false;
  const idx = run.deck.indexOf(cardId);
  if (idx < 0) return false;
  const wantUp = upgraded && upgradedCount(run, cardId) > 0;
  run.deck.splice(idx, 1);
  if (wantUp) {
    const ui = run.upgraded.indexOf(cardId);
    if (ui >= 0) run.upgraded.splice(ui, 1);
  }
  pc.count -= 1;
  run.log.push(`移除「${cardLabel(data, cardId)}${wantUp ? '+' : ''}」`);
  if (Number(run.flags?.cookRemaining ?? 0) > 0) {
    run.flags!.cookRemaining = Number(run.flags!.cookRemaining) - 1;
    if (Number(run.flags!.cookRemaining) <= 0) {
      run.flags!.cookRemaining = 0;
      run.maxHp += 5;
      run.hp += 5;
      run.log.push('切肉刀：烹饪完成，最大生命 +5');
    }
  }
  if (pc.source === 'paels_tooth' && run.relics.includes('relic_paels_tooth')) {
    run.flags = run.flags ?? {};
    const list = (run.flags.paelsToothRemoved as string[] | undefined) ?? [];
    list.push(cardId);
    run.flags.paelsToothRemoved = list;
    run.log.push(`佩尔之牙：记住了「${cardLabel(data, cardId)}」，战斗结束后可能返还`);
  }
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

/** 复制一张牌结算 */
export function resolveDuplicate(data: GameData, run: RunState, cardId: string, upgraded = false): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'duplicate' || pc.count <= 0) return false;
  const idx = run.deck.indexOf(cardId);
  if (idx < 0) return false;
  const wantUp = upgraded && upgradedCount(run, cardId) > 0;
  const added = addCardToRunDeck(data, run, cardId);
  if (!added) return false;
  if (wantUp) run.upgraded.push(cardId);
  pc.count -= 1;
  run.log.push(`复制「${cardLabel(data, cardId)}${wantUp ? '+' : ''}」`);
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

/** 休息点「参悟功法」升级结算 */
export function resolveUpgrade(data: GameData, run: RunState, cardId: string): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'upgrade' || pc.count <= 0) return false;
  if (!canUpgradeCard(data, run, cardId)) return false;
  run.upgraded.push(cardId);
  pc.count -= 1;
  run.log.push(`升级「${cardLabel(data, cardId)}」`);
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}
