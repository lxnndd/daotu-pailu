// 自动对局机器人：单回合执行、随从手操攻击、卡组展开与整场战斗驱动

import type { GameData, BattleState, CardInstance, Combatant } from '../../core/types.ts';
import type { Rng } from '../../core/rng.ts';
import { createBattle, getStatus, makeCard } from '../../core/state.ts';
import { playCard, pickFromHand, pendingPickCount, choosePendingCard, finishAnyDiscard } from '../../core/effects.ts';
import {
  startBattle, endPlayerTurn, enemyTurn, endOfRound, isOver, newTracker, minionAttack, type Tracker,
} from '../../core/engine.ts';
import {
  type BattleOptions, type BattleResult,
  playableCards, incomingDamage, chooseTarget, maybeDrinkPotion, estimateDamage,
} from './eval.ts';
import { scoreCard } from './scoring.ts';

function botMinionAttacks(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): number {
  let n = 0;
  let guard = 0;
  while (guard++ < 20) {
    const ready = state.summons.filter(
      (s) => s.hp > 0 && s.kind === 'minion' && s.canAttack && !s.hasAttacked,
    );
    if (!ready.length) break;
    const s = ready[0]!;
    const alive = state.enemies.filter((e) => e.hp > 0);
    if (!alive.length) break;
    const dmg = Math.max(1, (s.atk ?? 0) + getStatus(state.player, 'strength'));
    const lethal = alive.filter((e) => e.hp + e.block <= dmg);
    const pick = lethal.length
      ? lethal.reduce((a, b) => (b.hp < a.hp ? b : a))
      : alive.reduce((a, b) => (b.hp < a.hp ? b : a));
    if (!minionAttack(data, state, rng, tracker, s.uid, pick.id)) break;
    n++;
  }
  return n;
}

/** 打完一个玩家回合 */
export function playBotTurn(
  data: GameData, state: BattleState, rng: Rng, opts: BattleOptions, tracker: Tracker,
): number {
  const strategy = opts.strategy ?? 'greedy';
  let played = 0;
  let guard = 0;

  let cguard = 0;
  while (state.pendingCardChoose && cguard++ < 6) {
    const choices = state.pendingCardChoose.choices;
    const rank = (id: string): number => {
      const d = data.cards.get(id);
      const r = d?.rarity === 'rare' ? 3 : d?.rarity === 'uncommon' ? 2 : 1;
      const cost = d?.cost === 'X' ? 0 : (d?.cost ?? 0);
      return r * 10 - cost;
    };
    const best = [...choices].sort((a, b) => rank(b) - rank(a))[0];
    if (!best || !choosePendingCard(data, state, rng, best)) { state.pendingCardChoose = null; break; }
  }

  if (state.pendingPick && state.pendingPick.anyDiscard !== undefined) {
    finishAnyDiscard(data, state, rng);
  }

  if (!isOver(state)) botMinionAttacks(data, state, rng, tracker);

  while (!isOver(state) && guard++ < 60) {
    const playable = playableCards(data, state);
    if (!playable.length) break;

    const incoming = incomingDamage(data, state);
    let card: CardInstance;
    if (strategy === 'random') {
      card = rng.pick(playable);
    } else {
      const scored = playable.map((c) => ({ c, s: scoreCard(data, state, c, strategy, incoming) }));
      scored.sort((a, b) => b.s - a.s);
      if (scored[0]!.s <= 0) break;
      card = scored[0]!.c;
    }

    const def = data.cards.get(card.defId)!;
    const est = estimateDamage(data, state, card);
    const target = def.target === 'single_enemy' ? chooseTarget(state, est, data) : null;
    if (def.target === 'single_enemy' && !target) break;

    const r = playCard(data, state, rng, card, target as Combatant | null, tracker);
    if (!r.ok) break;
    played++;

    let dguard = 0;
    while (pendingPickCount(state) > 0 && dguard++ < 12) {
      const inc = incomingDamage(data, state);
      const ranked = state.hand
        .map((c) => ({ c, s: scoreCard(data, state, c, strategy, inc) }))
        .sort((a, b) => a.s - b.s);
      let done = false;
      for (const { c } of ranked) {
        if (pickFromHand(data, state, rng, c)) { done = true; break; }
      }
      if (!done) break;
    }
  }

  if (!isOver(state)) botMinionAttacks(data, state, rng, tracker);
  if (!isOver(state)) endPlayerTurn(data, state, rng, tracker);
  return played;
}

/** 把卡组与升级多重集展开成战斗内卡牌实例 */
export function expandDeck(deckCardIds: string[], upgradedIds: string[] = []): CardInstance[] {
  const left = new Map<string, number>();
  for (const id of upgradedIds) left.set(id, (left.get(id) ?? 0) + 1);
  return deckCardIds.map((id) => {
    const n = left.get(id) ?? 0;
    if (n > 0) { left.set(id, n - 1); return makeCard(id, true); }
    return makeCard(id, false);
  });
}

/** 持久附魔：把 run 层记录的附魔挂到战斗卡牌实例 */
export function applyRunEnchants(
  state: BattleState,
  enchants: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[] | undefined,
): void {
  if (!enchants?.length) return;
  const left = new Map<string, { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[]>();
  for (const e of enchants) {
    const arr = left.get(e.id) ?? [];
    arr.push({ type: e.type, value: e.value });
    left.set(e.id, arr);
  }
  for (const c of [...state.drawPile, ...state.hand, ...state.discardPile]) {
    const arr = left.get(c.defId);
    if (arr?.length) {
      c.enchant = arr.pop()!;
      if (c.enchant.type === 'steady') c.retain = true;
    }
  }
}

/** 跑完一整场战斗 */
export function runBattle(data: GameData, opts: BattleOptions): BattleResult {
  const tracker = newTracker();
  const state = createBattle(data, {
    classId: opts.classId,
    enemyIds: opts.enemyIds,
    seed: opts.seed,
    rng: opts.rng,
    ascension: opts.ascension,
    reviveAllowed: opts.reviveAllowed,
  });
  if (opts.afterRest) (state as { __afterRest?: boolean }).__afterRest = true;
  (state as { __run?: Record<string, unknown> }).__run = {
    afterRest: opts.afterRest === true,
    teaDiscourtesy: opts.teaDiscourtesy === true,
    boneTea: opts.boneTea === true,
    giryaStrength: opts.giryaStrength ?? 0,
    eliteBuffStrength: opts.eliteBuffStrength ?? 0,
  };

  if (typeof opts.maxHp === 'number' && opts.maxHp > 0) {
    state.player.maxHp = opts.maxHp;
  }
  if (opts.startHp !== undefined) {
    state.player.hp = Math.min(opts.startHp, state.player.maxHp);
  }
  if (opts.potionIds) {
    state.potions = [...opts.potionIds];
  }
  if (opts.relicIds) {
    state.relics = [...opts.relicIds];
  }

  if (opts.deckCardIds) {
    state.drawPile = expandDeck(opts.deckCardIds, opts.upgradedIds ?? []);
    opts.rng.shuffle(state.drawPile);
  } else if (opts.extraCardIds && opts.extraCardIds.length) {
    for (const id of opts.extraCardIds) state.drawPile.push(makeCard(id));
    opts.rng.shuffle(state.drawPile);
  } else if (opts.extraCards && opts.extraCards > 0) {
    const pool = [...data.cards.values()].filter(
      (c) => c.class === opts.classId && c.rarity !== 'basic',
    );
    for (let i = 0; i < opts.extraCards && pool.length; i++) {
      state.drawPile.push(makeCard(opts.rng.pick(pool).id));
    }
    opts.rng.shuffle(state.drawPile);
  }

  if (typeof opts.startGold === 'number') state.gold = opts.startGold;
  if (typeof opts.potionCount === 'number') state.potionCount = opts.potionCount;
  if (opts.pumpkinExpired) {
    state.__run = { ...(state.__run ?? {}), pumpkinExpired: true };
  }
  applyRunEnchants(state, opts.enchants);

  startBattle(data, state, opts.rng, tracker);

  const potions = [...(opts.potionIds ?? [])];
  const potionsUsed: string[] = [];
  let cardsPlayed = 0;
  let guard = 0;
  while (!isOver(state) && guard++ < 300) {
    maybeDrinkPotion(data, state, opts.rng, potions, potionsUsed, tracker);
    cardsPlayed += playBotTurn(data, state, opts.rng, opts, tracker);
    if (!isOver(state) && state.phase !== 'player_action') enemyTurn(data, state, opts.rng, tracker);
    if (!isOver(state) && state.phase !== 'player_action') endOfRound(data, state, opts.rng, tracker);
  }

  return {
    victory: state.phase === 'victory',
    turns: state.turn,
    hpLeft: Math.max(0, state.player.hp),
    maxHp: state.player.maxHp,
    cardsPlayed,
    reviveUsed: state.reviveUsed,
    potionsUsed: [...potionsUsed, ...(state.potionsAutoUsed ?? [])],
    goldLeft: state.gold,
    potionsGranted: state.potionsGranted ?? [],
    tracker,
  };
}
