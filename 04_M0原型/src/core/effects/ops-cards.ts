// 牌库/手牌/抽弃耗/衍生/附魔/费用/检索原语执行器

import type {
  GameData, BattleState, Effect, CardInstance, CardDef,
} from '../types.ts';
import type { Rng } from '../rng.ts';
import {
  getStatus, addStatus, makeCard, computeCost,
  drawCards, checkBattleEnd, canUpgradeInstance,
} from '../state.ts';
import { applyDamage } from '../damage.ts';
import {
  type EffectContext,
  effNum, effNumOrSelfStatus, playWithoutCostDeferred, playCardDeferred,
  aliveEnemies, resolveTargets, evalCondition, runEffects,
} from './helpers.ts';
import {
  dealAttackDamage, grantPlayerBlock, onPlayerExhausts, fireRelicTrigger,
} from './hooks.ts';

function deliverCard(state: BattleState, inst: CardInstance, to: string, respectHandLimit: boolean): void {
  if (to === 'draw_pile') {
    state.drawPile.push(inst);
  } else if (to === 'hand') {
    if (!respectHandLimit || state.hand.length < state.handLimit) state.hand.push(inst);
    else state.discardPile.push(inst);
  } else {
    state.discardPile.push(inst);
  }
}

function pullRandomFromPile(
  ctx: EffectContext,
  arr: CardInstance[],
  maxTake: number,
  setCost: number | null,
  reduceCost: number,
  handCap: number,
): number {
  const { data, state } = ctx;
  let taken = 0;
  while (taken < maxTake && arr.length > 0 && state.hand.length < handCap) {
    const idx = ctx.rng.int(0, arr.length - 1);
    const card = arr.splice(idx, 1)[0]!;
    if (setCost !== null) {
      card.costOverride = Math.max(0, setCost);
      card.freeThisTurn = false;
      card.turnCost = null;
    } else if (reduceCost > 0) {
      const cur = computeCost(data, card, state);
      if (cur >= 0) card.costOverride = Math.max(0, cur - reduceCost);
    }
    state.hand.push(card);
    taken++;
  }
  return taken;
}

function filterDrawPileByType(data: GameData, state: BattleState, wantType: string): CardInstance[] {
  return state.drawPile.filter((c) => {
    const d = data.cards.get(c.defId);
    return !!d && (wantType === 'any' || d.type === wantType);
  });
}

function pickDistinctIds(rng: Rng, pool: CardDef[], count: number): string[] {
  const picks: string[] = [];
  let avail = [...pool];
  for (let i = 0; i < count && avail.length; i++) {
    const p = rng.pick(avail);
    picks.push(p.id);
    avail = avail.filter((c) => c.id !== p.id);
  }
  return picks;
}

function playRandomNoCostFrom(ctx: EffectContext, fromDraw: boolean, count: number): void {
  const { data, state } = ctx;
  for (let i = 0; i < count; i++) {
    let card: CardInstance;
    if (fromDraw) {
      if (!state.drawPile.length) break;
      card = state.drawPile.splice(ctx.rng.int(0, state.drawPile.length - 1), 1)[0]!;
    } else {
      const cands = state.discardPile.filter((c) => data.cards.get(c.defId)?.type === 'attack');
      if (!cands.length) break;
      card = cands[ctx.rng.int(0, cands.length - 1)]!;
      state.discardPile.splice(state.discardPile.indexOf(card), 1);
    }
    playWithoutCostDeferred(data, state, ctx.rng, card, ctx.tracker);
    if (state.phase === 'victory' || state.phase === 'defeat') break;
  }
}

export function addPendingPick(state: BattleState, kind: 'discard' | 'exhaust', n: number): void {
  if (n <= 0) return;
  if (!state.pendingPick) state.pendingPick = { discard: 0, exhaust: 0 };
  const avail = state.hand.length;
  state.pendingPick[kind] = Math.min(avail, state.pendingPick[kind] + n);
  if (state.pendingPick.discard + state.pendingPick.exhaust + (state.pendingPick.returnTop ?? 0) <= 0
    && state.pendingPick.anyDiscard === undefined) {
    state.pendingPick = null;
  }
}

export function execCardOp(ctx: EffectContext, e: Effect, _depth: number): boolean {
  const { data, state } = ctx;
  const zh = data.i18n;

  switch (e.op) {
    // ── 抽 / 弃 / 消耗 ──
    case 'draw': {
      let count = effNumOrSelfStatus(ctx, e, 'count', 'count_from', 0);
      if (e.count_from_discarded) count = state.discardPile.length;
      if (e.condition && !evalCondition(ctx, e.condition)) break;
      drawCards(data, state, count, ctx.rng);
      break;
    }
    case 'draw_to_full': {
      const n = Math.max(0, state.handLimit - state.hand.length);
      if (n > 0) drawCards(data, state, n, ctx.rng);
      break;
    }
    case 'discard': {
      let discarded = 0;
      if (e.mode === 'all') {
        const keep: CardInstance[] = [];
        for (const card of state.hand) {
          if (data.cards.get(card.defId)?.flags?.cannot_discard) {
            keep.push(card);
          } else {
            state.discardPile.push(card);
            discarded++;
          }
        }
        state.hand = keep;
      } else {
        const n = effNum(e, 'count', 1);
        if (ctx.source === 'card') {
          const discardable = state.hand
            .filter((c) => !data.cards.get(c.defId)?.flags?.cannot_discard).length;
          addPendingPick(state, 'discard', Math.min(n, discardable));
          break;
        }
        for (let i = 0; i < n && state.hand.length > 0; i++) {
          const card = state.hand.pop()!;
          if (data.cards.get(card.defId)?.flags?.cannot_discard) {
            state.hand.push(card);
            continue;
          }
          state.discardPile.push(card);
          discarded++;
        }
      }
      if (discarded > 0) fireRelicTrigger(ctx, 'on_discard');
      break;
    }
    case 'discard_any_draw': {
      const max = state.hand.filter((c) => !data.cards.get(c.defId)?.flags?.cannot_discard).length;
      state.pendingPick = { discard: 0, exhaust: 0, anyDiscard: max, drawAfter: 0 };
      state.log.push(`赌博筹码：可弃任意张牌（最多 ${max} 张），弃几张抽几张`);
      break;
    }
    case 'discard_curses_draw_bonus': {
      const cap = effNum(e, 'max_count', 2);
      const drawPer = effNum(e, 'draw_per', 1);
      const dmgPer = effNum(e, 'damage_per', 0);
      let discarded = 0;
      for (let i = 0; i < state.hand.length && discarded < cap; ) {
        const card = state.hand[i]!;
        if (data.cards.get(card.defId)?.type === 'curse') {
          state.hand.splice(i, 1);
          state.discardPile.push(card);
          discarded++;
          fireRelicTrigger(ctx, 'on_discard');
        } else {
          i++;
        }
      }
      if (discarded > 0) {
        const dr = discarded * drawPer;
        if (dr > 0) drawCards(data, state, dr, ctx.rng);
        const extraDmg = discarded * dmgPer;
        if (extraDmg > 0) {
          for (const t of resolveTargets(ctx, e.target)) {
            if (t.hp > 0) applyDamage(data, state, t, extraDmg, { isAttack: true });
          }
          checkBattleEnd(state);
        }
        state.log.push(`蚀命：弃置 ${discarded} 张诅咒，抽 ${dr} 张牌并额外造成 ${extraDmg} 点伤害`);
      }
      break;
    }
    case 'exhaust': {
      if (e.target === 'self') break;
      if (e.target === 'hand') {
        const want = effNum(e, 'count', 1);
        if (e.mode !== 'all' && ctx.source === 'card') {
          const exhaustible = state.hand
            .filter((c) => !data.cards.get(c.defId)?.flags?.cannot_exhaust).length;
          addPendingPick(state, 'exhaust', Math.min(want, exhaustible));
          break;
        }
        if (e.mode === 'all') {
          const keep: CardInstance[] = [];
          let exhCount = 0;
          for (const card of state.hand) {
            if (data.cards.get(card.defId)?.flags?.cannot_exhaust) {
              keep.push(card);
            } else {
              state.exhaustPile.push(card);
              state.lastExhaustedCardId = card.defId;
              exhCount++;
            }
          }
          state.hand = keep;
          if (exhCount > 0) onPlayerExhausts(data, state, ctx.rng, exhCount);
        } else {
          for (let i = 0; i < want && state.hand.length > 0; i++) {
            const card = state.hand.pop()!;
            if (data.cards.get(card.defId)?.flags?.cannot_exhaust) {
              state.hand.push(card);
              continue;
            }
            state.exhaustPile.push(card);
            onPlayerExhausts(data, state, ctx.rng, 1);
          }
        }
      }
      break;
    }
    case 'exhaust_draw_top': {
      const top = state.drawPile.pop();
      if (top) {
        state.exhaustPile.push(top);
        state.log.push(`消耗抽牌堆顶「${data.cards.get(top.defId)?.zh ?? top.defId}」`);
        onPlayerExhausts(data, state, ctx.rng, 1);
      }
      const st = effNum(e, 'strength', 1);
      if (st) addStatus(state.player, 'strength', st);
      break;
    }
    case 'exhaust_status_and_curses': {
      const toExhaust = state.hand.filter((c) => {
        const d = data.cards.get(c.defId);
        return !!d && (d.type === 'status' || d.type === 'curse') && !d.flags?.cannot_exhaust;
      });
      for (const c of toExhaust) {
        const i = state.hand.indexOf(c);
        if (i >= 0) state.hand.splice(i, 1);
        state.exhaustPile.push(c);
        state.lastExhaustedCardId = c.defId;
      }
      if (toExhaust.length) {
        onPlayerExhausts(data, state, ctx.rng, toExhaust.length);
        drawCards(data, state, toExhaust.length, ctx.rng);
      }
      break;
    }
    case 'exhaust_curses_buff': {
      const isCurseOrStatus = (c: CardInstance) => {
        const d = data.cards.get(c.defId);
        return !!d && (d.type === 'curse' || d.type === 'status') && !d.flags?.cannot_exhaust;
      };
      let removed = 0;
      const drain = (pile: CardInstance[]): CardInstance[] => {
        const keep: CardInstance[] = [];
        for (const c of pile) {
          if (isCurseOrStatus(c)) {
            state.exhaustPile.push(c);
            removed++;
          } else {
            keep.push(c);
          }
        }
        return keep;
      };
      state.hand = drain(state.hand);
      state.drawPile = drain(state.drawPile);
      state.discardPile = drain(state.discardPile);
      if (removed > 0) {
        onPlayerExhausts(data, state, ctx.rng, removed);
        const strPer = effNum(e, 'strength_per', 0);
        const engPer = effNum(e, 'energy_per', 0);
        if (strPer > 0) addStatus(state.player, 'strength', removed * strPer);
        if (engPer > 0) state.energy += removed * engPer;
      }
      state.log.push(`净化了 ${removed} 张诅咒/状态牌`);
      break;
    }
    case 'exhaust_hand_deal_damage': {
      const keep: CardInstance[] = [];
      let n = 0;
      for (const c of state.hand) {
        if (data.cards.get(c.defId)?.flags?.cannot_exhaust) keep.push(c);
        else { state.exhaustPile.push(c); state.lastExhaustedCardId = c.defId; n++; }
      }
      state.hand = keep;
      if (n > 0) onPlayerExhausts(data, state, ctx.rng, n);
      const base = n * effNum(e, 'damage_per_card', 0);
      if (base > 0) for (const t of resolveTargets(ctx, e.target)) dealAttackDamage(ctx, t, base);
      break;
    }
    case 'exhaust_hand_of_type_block': {
      const keep = state.hand.filter((c) => data.cards.get(c.defId)?.type === 'attack');
      const burned = state.hand.filter((c) => data.cards.get(c.defId)?.type !== 'attack');
      state.hand = keep;
      state.exhaustPile.push(...burned);
      onPlayerExhausts(data, state, ctx.rng, burned.length);
      if (burned.length > 0) grantPlayerBlock(ctx, burned.length * effNum(e, 'block_per_card', 0));
      break;
    }

    // ── 回收 / 衍生 / 复制 / 检索 / 附魔 / 升级 ──
    case 'reclaim': {
      const n = effNum(e, 'count', 1);
      for (let i = 0; i < n && state.exhaustPile.length > 0; i++) {
        state.hand.push(state.exhaustPile.pop()!);
      }
      break;
    }
    case 'reclaim_discard':
      pullRandomFromPile(ctx, state.discardPile, Math.max(1, effNum(e, 'count', 1)), null, 0, 999);
      break;
    case 'reclaim_from_pile': {
      const pile = String(e.pile ?? 'discard');
      const count = Math.max(1, effNum(e, 'count', 1));
      const setCost = typeof e.set_cost === 'number' ? e.set_cost : null;
      const reduceCost = typeof e.reduce_cost === 'number' ? e.reduce_cost : 0;
      let total = 0;
      if (pile === 'discard' || pile === 'both') {
        total += pullRandomFromPile(ctx, state.discardPile, count - total, setCost, reduceCost, 10);
      }
      if ((pile === 'exhaust' || pile === 'both') && total < count) {
        total += pullRandomFromPile(ctx, state.exhaustPile, count - total, setCost, reduceCost, 10);
      }
      state.log.push(`从牌堆取回 ${total} 张牌加入手牌`);
      break;
    }
    case 'add_card': {
      const cnt = effNumOrSelfStatus(ctx, e, 'count', 'count_from', 1);
      const to = String(e.to ?? 'discard_pile');
      for (let i = 0; i < cnt; i++) {
        deliverCard(state, makeCard(String(e.card_id)), to, true);
      }
      break;
    }
    case 'add_specific_card': {
      const pool = (e.card_ids as string[] | undefined) ?? [];
      if (!pool.length) break;
      const id = pool[ctx.rng.int(0, pool.length - 1)]!;
      deliverCard(state, makeCard(id), String(e.to ?? 'hand'), false);
      break;
    }
    case 'add_random_card': {
      const wantType = e.type as string | undefined;
      const raritySpec = e.rarity as string | undefined;
      const pool = [...data.cards.values()].filter(
        (c) => (!raritySpec || raritySpec === 'any'
          ? (c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse')
          : c.rarity === String(raritySpec))
          && c.class !== 'special'
          && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
          && (!wantType || c.type === wantType)
          && (typeof e.cost_max !== 'number' || (typeof c.cost === 'number' && c.cost <= e.cost_max))
          && (e.class_filter !== 'neutral' || c.class === 'neutral'),
      );
      if (!pool.length) break;
      const to = String(e.to ?? 'hand');
      const times = Math.max(1, effNum(e, 'count', 1));
      for (let i = 0; i < times; i++) {
        const picked = ctx.rng.pick(pool);
        const made = makeCard(picked.id);
        if (e.upgraded && canUpgradeInstance(data, made)) made.upgraded = true;
        if (e.free) made.costOverride = 0;
        if (e.freeTurn) { made.turnCost = 0; made.freeThisTurn = true; }
        deliverCard(state, made, to, false);
        state.log.push(`获得：${zh[`card.${picked.id}.name`] ?? picked.id}`);
      }
      break;
    }
    case 'add_random_cards': {
      const rarity = typeof e.rarity === 'string' ? e.rarity : undefined;
      const n = Math.max(1, effNum(e, 'count', 1));
      const costVal = typeof e.cost === 'number' ? e.cost : null;
      const pool = [...data.cards.values()].filter((c) => c.class !== 'special'
        && c.type !== 'curse' && c.type !== 'status'
        && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
        && (!rarity || c.rarity === rarity));
      if (!pool.length) break;
      for (let i = 0; i < n; i++) {
        if (state.hand.length >= 10) break;
        const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
        const inst = makeCard(pick.id);
        if (costVal !== null) inst.costOverride = Math.max(0, costVal);
        state.hand.push(inst);
      }
      state.log.push(`加入了 ${n} 张随机卡牌`);
      break;
    }
    case 'play_random_drawpile':
      playRandomNoCostFrom(ctx, true, Math.max(1, effNum(e, 'count', 2)));
      break;
    case 'play_random_discard_attacks':
      playRandomNoCostFrom(ctx, false, Math.max(1, effNum(e, 'count', 3)));
      break;
    case 'play_random_from_draw': {
      const ext = state as BattleState & { __randomPlayDepth?: number };
      const depth = ext.__randomPlayDepth ?? 0;
      if (depth > 1) break;
      ext.__randomPlayDepth = depth + 1;
      try {
        const n = effNum(e, 'count', 1);
        for (let i = 0; i < n; i++) {
          if (!state.drawPile.length) break;
          const picked = state.drawPile.splice(ctx.rng.int(0, state.drawPile.length - 1), 1)[0]!;
          playWithoutCostDeferred(data, state, ctx.rng, picked, ctx.tracker);
          if (state.phase === 'victory' || state.phase === 'defeat') break;
        }
      } finally {
        ext.__randomPlayDepth = depth;
      }
      break;
    }
    case 'play_random_from_discard': {
      const n = effNum(e, 'count', 3);
      for (let i = 0; i < n; i++) {
        const pool = state.discardPile.filter((c) => data.cards.get(c.defId)?.type === 'attack');
        if (!pool.length) break;
        const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
        const idx = state.discardPile.indexOf(pick);
        if (idx >= 0) state.discardPile.splice(idx, 1);
        state.hand.push(pick);
        const target = aliveEnemies(state)[0] ?? null;
        playCardDeferred(data, state, ctx.rng, pick, target, ctx.tracker);
      }
      break;
    }
    case 'enchant_random_drawpile': {
      const type = String(e.enchant_type ?? 'replay');
      const value = Math.max(1, effNum(e, 'value', 2));
      const cands = state.drawPile.filter((c) => !c.enchant);
      if (!cands.length) { state.log.push('未掘宝石：抽牌堆里没有可附魔的牌'); break; }
      const card = cands[ctx.rng.int(0, cands.length - 1)]!;
      card.enchant = { type: type as 'replay', value };
      state.log.push(`未掘宝石：抽牌堆中的 ${card.defId} 获得「重放 ${value}」`);
      break;
    }
    case 'enchant_random': {
      const cardType = String(e.card_type ?? 'any');
      const rawType = String(e.type ?? e.enchant ?? 'sharp');
      const enchantType = rawType === 'nimble' ? 'nimble' : rawType === 'swift' ? 'swift' : 'sharp';
      const labelZh = enchantType === 'sharp' ? '锋利' : enchantType === 'nimble' ? '伶俐' : '迅捷';
      const value = effNum(e, 'value', 3);
      const count = effNum(e, 'count', 1);
      const pool = [...state.hand, ...state.drawPile, ...state.discardPile].filter((c) => {
        const d = data.cards.get(c.defId);
        if (!d) return false;
        if (cardType === 'attack') return d.type === 'attack';
        if (cardType === 'skill') return d.type === 'skill';
        return d.type === 'attack' || d.type === 'skill';
      });
      for (let i = 0; i < count && pool.length; i++) {
        const pick = pool.splice(ctx.rng.int(0, pool.length - 1), 1)[0]!;
        pick.enchant = { type: enchantType, value };
        state.log.push(`附魔：${data.cards.get(pick.defId)?.zh ?? pick.defId} 获得「${labelZh} ${value}」`);
      }
      break;
    }
    case 'return_next_turn': {
      state.returnToHandNextTurn = state.returnToHandNextTurn ?? [];
      if (ctx.cardInst) {
        (ctx.cardInst as CardInstance & { __returningToHand?: boolean }).__returningToHand = true;
        state.returnToHandNextTurn.push(ctx.cardInst);
      } else {
        const id = state.lastPlayedCardId ?? '';
        if (id) state.returnToHandNextTurn.push(id);
      }
      break;
    }
    case 'return_hand_to_top': {
      if (state.hand.length > 0) {
        state.pendingPick = { discard: 0, exhaust: 0, returnTop: 1 };
        state.log.push('请选择 1 张手牌放回抽牌堆顶');
      }
      break;
    }
    case 'kill_gold':
      break;
    case 'search_rare_from_draw': {
      const rare = state.drawPile.filter((c) => data.cards.get(c.defId)?.rarity === 'rare');
      if (!rare.length) { state.log.push('抽牌堆里没有稀有牌'); break; }
      state.drawPile = state.drawPile.filter((c) => data.cards.get(c.defId)?.rarity !== 'rare');
      for (const c of rare) state.hand.push(c);
      state.log.push(`天选：${rare.length} 张稀有牌进入手牌`);
      break;
    }
    case 'search_drawpile_choose': {
      const cands = filterDrawPileByType(data, state, String(e.card_type ?? 'any'));
      if (!cands.length) { state.log.push('抽牌堆里没有符合条件的牌'); break; }
      const n = Math.min(Math.max(1, effNum(e, 'count', 3)), cands.length);
      const picks: string[] = [];
      const bag = [...cands];
      for (let i = 0; i < n; i++) {
        picks.push(bag.splice(ctx.rng.int(0, bag.length - 1), 1)[0]!.defId);
      }
      state.pendingCardChoose = { choices: picks, freeTurn: e.free === true, fromDrawPile: true };
      state.log.push(`从抽牌堆的 ${picks.length} 张牌中选择 1 张`);
      break;
    }
    case 'search_draw_pile': {
      const pool = filterDrawPileByType(data, state, String(e.card_type ?? 'any'));
      if (!pool.length) break;
      const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
      const idx = state.drawPile.indexOf(pick);
      if (idx >= 0) state.drawPile.splice(idx, 1);
      if (e.free) pick.costOverride = 0;
      state.hand.push(pick);
      state.log.push(`检索：${data.cards.get(pick.defId)?.zh ?? pick.defId} 加入手牌`);
      drawCards(data, state, 0, ctx.rng);
      break;
    }
    case 'copy_card_in_hand': {
      const src = state.hand[0];
      if (src) state.hand.push(makeCard(src.defId, src.upgraded));
      break;
    }
    case 'copy_played_card_ethereal': {
      if (!ctx.cardId) break;
      const copy = makeCard(ctx.cardId, !!ctx.cardUpgraded);
      copy.ethereal = true;
      state.hand.push(copy);
      state.log.push(`复制「${data.cards.get(ctx.cardId)?.zh ?? ctx.cardId}」加入手牌（虚无）`);
      break;
    }
    case 'copy_last_played_card': {
      const id = state.lastPlayedCardId;
      const def = id ? data.cards.get(id) : undefined;
      if (!id || !def || (def.type !== 'attack' && def.type !== 'skill')) break;
      state.hand.push(makeCard(id));
      state.log.push(`复制上回合最后打出的「${def.zh ?? id}」加入手牌`);
      break;
    }
    case 'copy_last_exhausted_card': {
      const id = state.lastExhaustedCardId;
      if (!id) break;
      state.hand.push(makeCard(id));
      state.log.push(`复制消耗的「${data.cards.get(id)?.zh ?? id}」加入手牌`);
      break;
    }
    case 'upgrade_card': {
      if (e.scope === 'all' || e.target === 'hand') {
        for (const c of state.hand) if (canUpgradeInstance(data, c)) c.upgraded = true;
      }
      break;
    }
    case 'upgrade_all_cards': {
      let n = 0;
      for (const c of [...state.hand, ...state.drawPile, ...state.discardPile]) {
        if (canUpgradeInstance(data, c)) { c.upgraded = true; n++; }
      }
      state.log.push(`神化：升级了 ${n} 张牌（本场）`);
      break;
    }
    case 'upgrade_draw_pile': {
      const n = effNum(e, 'count', 2);
      const pool = state.drawPile.filter((c) => canUpgradeInstance(data, c));
      for (let i = 0; i < n && pool.length; i++) {
        pool.splice(ctx.rng.int(0, pool.length - 1), 1)[0]!.upgraded = true;
      }
      break;
    }
    case 'discover': {
      const pool = [...data.cards.values()].filter((c) => c.class !== 'special'
        && c.rarity !== 'basic' && c.type !== 'curse' && c.type !== 'status'
        && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
        && (!e.card_type || c.type === e.card_type)
        && (typeof e.cost_max !== 'number' || (typeof c.cost === 'number' && c.cost <= e.cost_max))
        && (e.class_filter === 'neutral'
          ? c.class === 'neutral'
          : e.class_filter === 'other'
            ? (c.class !== 'neutral' && c.class !== 'minion' && c.class !== state.classId)
            : (c.class === state.classId || c.class === 'neutral')));
      if (!pool.length) break;
      const picks = pickDistinctIds(ctx.rng, pool, Math.max(1, effNum(e, 'count', 1)));
      if (e.choose) {
        state.pendingCardChoose = { choices: picks, freeTurn: e.free === true, upgraded: e.upgraded === true };
        state.log.push(`发现：从 ${picks.length} 张候选中选择 1 张`);
      } else {
        for (const id of picks) {
          const made = makeCard(id);
          if (e.upgraded && canUpgradeInstance(data, made)) made.upgraded = true;
          if (e.free) { made.turnCost = 0; made.freeThisTurn = true; }
          state.hand.push(made);
        }
      }
      break;
    }
    case 'card_choose': {
      const kind = String(e.kind ?? 'colorless');
      const count = Math.max(2, effNum(e, 'count', 3));
      const candidates = kind === 'colorless'
        ? [...data.cards.values()].filter((c) => c.class === 'neutral' && c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse')
        : kind === 'any'
          ? [...data.cards.values()].filter((c) => c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse' && c.class !== 'special')
          : [...data.cards.values()].filter((c) => c.type === kind && c.rarity !== 'basic');
      if (!candidates.length) break;
      const choices = pickDistinctIds(ctx.rng, candidates, count);
      state.pendingCardChoose = { choices, free: e.free === true, retain: e.retain === true };
      state.log.push(`等待选牌：从 ${choices.length} 张候选中选 1 张加入手牌`);
      break;
    }

    // ── 费用修改 ──
    case 'hand_cost_set': {
      const cost = Math.max(0, effNum(e, 'cost', 1));
      const persist = e.this_combat === true;
      for (const c of state.hand) {
        const cur = computeCost(data, c);
        if (cur < 0 || cur <= cost) continue;
        if (persist) {
          c.costOverride = cost;
          c.freeThisTurn = false;
          c.turnCost = null;
        } else {
          c.freeThisTurn = true;
          c.turnCost = cost;
        }
      }
      state.log.push(`开悟：手牌费用降为 ${cost}${persist ? '（本场战斗）' : ''}`);
      break;
    }
    case 'cost_zero_random_hand': {
      const pool = state.hand.filter((c) => {
        const d = data.cards.get(c.defId);
        return !!d && !d.unplayable && computeCost(data, c, state) > 0;
      });
      if (!pool.length) break;
      const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
      pick.turnCost = 0;
      pick.freeThisTurn = true;
      state.log.push(`「${data.cards.get(pick.defId)?.zh ?? pick.defId}」本回合费用为 0`);
      break;
    }
    case 'reduce_hand_cost': {
      const amt = Math.max(1, effNum(e, 'amount', 1));
      const thisTurn = e.this_turn === true;
      const targets = e.include_draw === true ? [...state.hand, ...state.drawPile] : [...state.hand];
      for (const c of targets) {
        const cur = computeCost(data, c, state);
        if (cur < 0) continue;
        const nextCost = Math.max(0, cur - amt);
        if (thisTurn) {
          c.freeThisTurn = true;
          c.turnCost = nextCost;
        } else {
          c.costOverride = nextCost;
          c.freeThisTurn = false;
          c.turnCost = null;
        }
      }
      state.log.push(`手牌费用降低 ${amt} 点`);
      break;
    }
    case 'reduce_minion_hand_cost': {
      const amt = Math.max(1, effNum(e, 'amount', 2));
      let picked: CardInstance | null = null;
      if (e.draw_minion) {
        const idx = state.drawPile.findIndex((c) => data.cards.get(c.defId)?.type === 'minion');
        if (idx >= 0) {
          picked = state.drawPile.splice(idx, 1)[0]!;
          deliverCard(state, picked, 'hand', true);
        }
      }
      if (!picked) {
        picked = state.hand.find((c) => data.cards.get(c.defId)?.type === 'minion') ?? null;
      }
      if (picked) {
        const cur = computeCost(data, picked, state);
        if (cur >= 0) picked.costOverride = Math.max(0, cur - amt);
      } else if (Array.isArray(e.fallback)) {
        runEffects(ctx, e.fallback as Effect[]);
      }
      break;
    }

    // ── 费用计算/回合末占位原语（由 engine/state 处理，执行时无操作）──
    case 'cost_zero_if_only_card':
    case 'cost_reduction_if_no_summons':
    case 'turn_end_self_damage':
    case 'discard_self_at_turn_end':
    case 'lose_energy_if_in_hand_at_turn_end':
    case 'self_damage_if_in_hand_at_turn_end':
    case 'status_if_in_hand_at_turn_end':
    case 'damage_per_hand_at_turn_end':
    case 'reduce_draw_this_combat':
      break;

    default:
      return false;
  }
  return true;
}
