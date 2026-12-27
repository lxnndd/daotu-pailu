// 局内爬塔状态类型与卡组/金币/被动查询工具

import type { GameData, CardDef, AscMods, RelicPassives } from '../types.ts';
import type { Rng } from '../rng.ts';
import { collectRelicPassives } from '../effects.ts';
import type { NodeType, RunMap } from './map.ts';

export type RunPhase =
  | 'map'
  | 'battle'
  | 'reward'
  | 'rest'
  | 'event'
  | 'shop'
  | 'treasure'
  | 'victory'
  | 'defeat';

export interface ShopItem {
  kind: 'card' | 'relic' | 'removal' | 'potion';
  id: string;
  price: number;
  basePrice?: number;
  onSale?: boolean;
  saleBasePrice?: number;
  sold: boolean;
}

export interface RunOptions {
  classId: string;
  seed: number;
  rng: Rng;
  ascension?: number;
}

export interface EventOption {
  id: string; zh: string; en: string;
  cost?: { gold?: number; hp?: number; max_hp?: number; curse?: string; remove_card?: number };
  effects: { op: string; [k: string]: unknown }[];
  battle?: {
    enemyIds: string[];
    onWin?: { op: string; [k: string]: unknown }[];
    onLose?: { op: string; [k: string]: unknown }[];
  };
  chance?: number;
  failEffects?: { op: string; [k: string]: unknown }[];
  zh_result: string; en_result: string;
}

export interface EventDef {
  id: string; zh: string; en: string; act: number;
  zh_text: string; en_text: string;
  trigger_condition?: Record<string, unknown>;
  options: EventOption[];
}

export interface ClearArchiveSnapshot {
  classId: string;
  maxHp: number;
  gold: number;
  deck: string[];
  upgraded: string[];
  relics: string[];
  potions: string[];
  potionSlots: number;
  enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[];
  cardRemovalCost: number;
  flags?: Record<string, any>;
}

export interface RunState {
  classId: string;
  seed: number;
  act: number;
  nodeIndex: number;
  ascension: number;
  endless?: boolean;
  endlessLoop?: number;
  endlessSourceId?: string;
  mods: AscMods;
  maps: RunMap[];
  nodeCol: number;
  fromCol: number;
  path: { act: number; row: number; col: number; type: NodeType }[];
  hp: number;
  maxHp: number;
  gold: number;
  deck: string[];
  upgraded: string[];
  lastUpgraded: string[];
  lastRelic: string | null;
  pendingRareChoice: string[];
  pendingCardRewards?: { choices: string[]; title?: string }[];
  pendingPacks?: { packs: string[][] } | null;
  enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[];
  relics: string[];
  potions: string[];
  potionSlots: number;
  pendingPotion?: { id: string } | null;
  lastGainedCards?: string[];
  lastTransformed?: { from: string; to: string }[];
  pendingRelicShow?: string[];
  pendingRelicShowMeta?: {
    id: string;
    upgraded?: string[];
    transformed?: { from: string; to: string }[];
    gainedCards?: string[];
  }[];
  pendingEventBattle?: {
    enemyIds: string[];
    onWin?: { op: string; [k: string]: unknown }[];
    onLose?: { op: string; [k: string]: unknown }[];
    text?: string;
  } | null;
  potionDropChance: number;
  unknownOdds?: { battle: number; shop: number; treasure: number };
  rareOffset: number;
  phase: RunPhase;
  rewardChoices: string[];
  currentType: NodeType | null;
  eventId: string | null;
  shop: ShopItem[];
  cardRemovalCost: number;
  log: string[];
  battlesWon: number;
  elitesWon: number;
  floorsCleared: number;
  reviveUsed: boolean;
  pendingBattleStartDamage: number;
  relicChoices: string[];
  lastPotion: string | null;
  seenEvents: string[];
  lastCardGained: string | null;
  cardAddedCount: number;
  flags?: Record<string, any>;
  moneyPouchSpent: boolean;
  pendingChoice: {
    kind: 'remove' | 'duplicate' | 'upgrade' | 'enchant';
    count: number;
    filter?: string;
    enchantType?: string;
    enchantValue?: number;
    source?: string;
    excludeIds?: string[];
  } | null;
  pendingPotions?: string[];
}

/** 这张牌能否被「删卡」类效果选中 */
export function canRemoveCard(data: GameData, id: string, filter?: string, excludeIds?: readonly string[]): boolean {
  const def = data.cards.get(id);
  if (!def) return false;
  if (def.flags?.cannot_remove) return false;
  if (excludeIds?.includes(id)) return false;
  if (!filter) return true;
  if (filter === 'curse') return def.type === 'curse';
  return def.type === filter;
}

/** 当前可被选中的卡组下标 */
export function removableIndexes(data: GameData, run: RunState, filter?: string): number[] {
  const out: number[] = [];
  run.deck.forEach((id, i) => { if (canRemoveCard(data, id, filter)) out.push(i); });
  return out;
}

/** 卡组里某个卡 id 的总张数 */
export function deckCount(run: RunState, id: string): number {
  let n = 0;
  for (const x of run.deck) if (x === id) n++;
  return n;
}

/** 某个卡 id 里已经升级的副本数 */
export function upgradedCount(run: RunState, id: string): number {
  let n = 0;
  for (const x of run.upgraded) if (x === id) n++;
  return n;
}

/** 还能不能再升级这张牌 */
export function canUpgradeCard(data: GameData, run: RunState, id: string): boolean {
  const def = data.cards.get(id);
  if (!def) return false;
  if (def.type === 'curse' || def.type === 'status') return false;
  if (def.type === 'minion') return false;
  if (def.unplayable || !def.upgrade) return false;
  return upgradedCount(run, id) < deckCount(run, id);
}

/** 把卡组展开成逐张列表（同名牌前 upgradedCount 张算已升级） */
export function deckEntries(run: RunState): { id: string; upgraded: boolean }[] {
  const left = new Map<string, number>();
  for (const id of run.upgraded) left.set(id, (left.get(id) ?? 0) + 1);
  return run.deck.map((id) => {
    const n = left.get(id) ?? 0;
    if (n > 0) { left.set(id, n - 1); return { id, upgraded: true }; }
    return { id, upgraded: false };
  });
}

/** 局外遗物被动的合并视图 */
export function runPassives(data: GameData, run: RunState): RelicPassives {
  return collectRelicPassives(data, run.relics);
}

/** 获得金币的唯一入口 */
export function gainGold(data: GameData, run: RunState, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const P = runPassives(data, run);
  if (P.no_gold) {
    run.log.push(`遗物效果：无法获得金币（${amount}）`);
    return 0;
  }
  const gained = Math.floor(amount * (P.gold_mul ?? 1) * (1 + (run.mods.gold_pct ?? 0)));
  run.gold += gained;
  const goldToHp = Number(P.gold_to_maxhp ?? 0);
  if (goldToHp > 0 && gained > 0) {
    run.maxHp += goldToHp;
    run.hp += goldToHp;
  }
  return gained;
}

export function cardDef(data: GameData, id: string): CardDef | undefined {
  return data.cards.get(id);
}

/** 卡牌中文名 */
export function cardLabel(data: GameData, id: string): string {
  return data.i18n?.[`card.${id}.name`] ?? id;
}

/** 卡组总览：按「卡 id + 是否升级」聚合 */
export function deckSummary(data: GameData, run: RunState): { id: string; zh: string; n: number; upgraded: boolean }[] {
  const m = new Map<string, { id: string; zh: string; n: number; upgraded: boolean }>();
  for (const e of deckEntries(run)) {
    const key = e.id + (e.upgraded ? '+' : '');
    const cur = m.get(key);
    if (cur) cur.n++;
    else m.set(key, { id: e.id, zh: cardLabel(data, e.id), n: 1, upgraded: e.upgraded });
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
