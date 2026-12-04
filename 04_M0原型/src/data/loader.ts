// 数据加载器：读取 03_数据与原型/data 与 i18n，构造 GameData
// 注意：I/O 只在本文件里做；src/core 其余文件保持纯逻辑（无 Node/DOM 依赖）

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  GameData, CardDef, StatusDef, SummonDef, RelicDef, PotionDef, EnemyDef, KeywordDef, ActEncounters,
} from '../core/types.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT = join(HERE, '..', '..', '..'); // → 卡牌对战游戏/
const DATA_DIR = join(PROJECT, '03_数据与原型', 'data');
const I18N_DIR = join(PROJECT, '03_数据与原型', 'i18n');

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function readJsonDir<T>(dir: string): T[] {
  if (!existsSync(dir)) return [];
  const out: T[] = [];
  for (const f of readdirSync(dir)) {
    if (f.endsWith('.json')) out.push(...readJson<T[]>(join(dir, f)));
  }
  return out;
}

let cache: GameData | null = null;

/** 加载全部游戏数据（带缓存） */
export function loadGameData(): GameData {
  if (cache) return cache;

  const cardList = readJsonDir<CardDef>(join(DATA_DIR, 'cards'));
  const cards = new Map(cardList.map((c) => [c.id, c]));

  const statusList = readJson<StatusDef[]>(join(DATA_DIR, 'statuses.json'));
  const statuses = new Map(statusList.map((s) => [s.id, s]));

  const summonList = readJson<SummonDef[]>(join(DATA_DIR, 'summons', 'summons.json'));
  const summons = new Map(summonList.map((s) => [s.id, s]));

  const relicList = readJson<RelicDef[]>(join(DATA_DIR, 'relics', 'relics.json'));
  const relics = new Map(relicList.map((r) => [r.id, r]));

  const potionPath = join(DATA_DIR, 'potions', 'potions.json');
  const potionList = existsSync(potionPath) ? readJson<PotionDef[]>(potionPath) : [];
  const potions = new Map(potionList.map((p) => [p.id, p]));

  const enemies = new Map<string, EnemyDef>();
  const encounters = new Map<number, ActEncounters>();
  const enemyDir = join(DATA_DIR, 'enemies');
  if (existsSync(enemyDir)) {
    for (const f of readdirSync(enemyDir)) {
      if (!f.endsWith('.json')) continue;
      const payload = readJson<{ enemies: EnemyDef[]; encounters?: ActEncounters }>(join(enemyDir, f));
      for (const e of payload.enemies ?? []) enemies.set(e.id, e);
      const actNo = Number((f.match(/act(\d+)/)?.[1]) ?? 0);
      if (actNo && payload.encounters) encounters.set(actNo, payload.encounters);
    }
  }

  const keywordList = readJson<KeywordDef[]>(join(DATA_DIR, 'keywords.json'));
  const keywords = new Map(keywordList.map((k) => [k.id, k]));

  const balance = readJson<Record<string, any>>(join(DATA_DIR, 'balance.json'));

  const i18n: Record<string, string> = readJson<Record<string, string>>(join(I18N_DIR, 'zh-CN.json'));

  const iconsPath = join(PROJECT, '03_数据与原型', '参考', '_relic-icons.json');
  const relicIcons: Record<string, string> = existsSync(iconsPath) ? readJson<Record<string, string>>(iconsPath) : {};
  const minionIconsPath = join(PROJECT, '03_数据与原型', '参考', '_minion-icons.json');
  const minionIcons: Record<string, string> = existsSync(minionIconsPath) ? readJson<Record<string, string>>(minionIconsPath) : {};
  const potionIconsPath = join(PROJECT, '03_数据与原型', '参考', '_potion-icons.json');
  const potionIcons: Record<string, string> = existsSync(potionIconsPath) ? readJson<Record<string, string>>(potionIconsPath) : {};

  const eventsPath = join(DATA_DIR, 'events', 'events.json');
  let events: unknown[] = [];
  if (existsSync(eventsPath)) {
    const payload = readJson<{ events?: unknown[] }>(eventsPath);
    events = payload.events ?? [];
  }

  cache = { cards, statuses, summons, relics, potions, enemies, keywords, balance, i18n, encounters, events, relicIcons, potionIcons, minionIcons };
  return cache;
}

/** 取本地化文本；缺失时回退为 key 本身（便于发现漏翻） */
export function t(data: GameData, key: string): string {
  return data.i18n[key] ?? key;
}

/** 卡牌显示名 */
export function cardName(data: GameData, id: string): string {
  return t(data, `card.${id}.name`);
}

/** 卡牌描述（按是否升级取对应 key） */
export function cardDesc(data: GameData, id: string, upgraded: boolean): string {
  const up = `card.${id}.desc_upgraded`;
  if (upgraded && data.i18n[up]) return data.i18n[up]!;
  return t(data, `card.${id}.desc`);
}

/** 状态显示名 */
export function statusName(data: GameData, id: string): string {
  return t(data, `status.${id}.name`);
}

/** 召唤物显示名 */
export function summonName(data: GameData, id: string): string {
  return t(data, `summon.${id}.name`);
}

/** 药水显示名 */
export function potionName(data: GameData, id: string): string {
  return t(data, `potion.${id}.name`);
}

/** 药水描述 */
export function potionDesc(data: GameData, id: string): string {
  return t(data, `potion.${id}.desc`);
}
