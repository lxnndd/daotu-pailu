// 局创建、节点进出推进、战斗编队与战后结算

import type { GameData, PotionDef } from '../types.ts';
import { Rng } from '../rng.ts';
import {
  ASCENSION_CURSE_ID, type NodeType, maxAscLevel, resolveAscension, genActMap,
} from './map.ts';
import {
  type RunState, type RunOptions, canUpgradeCard, runPassives, gainGold, cardLabel,
} from './state.ts';
import { applyRelicOutOfCombat, grantRandomRelic, rollRelicChoices } from './relics.ts';
import { cardPoolOf, rollCardPool, rollCardChoices, addCardToRunDeck, rollPotionDef } from './rewards.ts';
import { buildShop, awardLordsParasolShop } from './shop.ts';
import { pickEndlessEncounter } from './endless.ts';

const UNKNOWN_BASE = { battle: 10, shop: 3, treasure: 2 } as const;

export function createRun(data: GameData, opts: RunOptions): RunState {
  const cfg = data.balance.player;
  const ascension = Math.max(0, Math.min(maxAscLevel(data), opts.ascension ?? 0));
  const mods = resolveAscension(data, ascension);
  const startDeck = cfg.starting_deck_by_class[opts.classId] as Record<string, number>;
  const deck = Object.entries(startDeck).flatMap(([id, n]) => Array(n).fill(id) as string[]);
  for (let i = 0; i < mods.start_curse; i++) deck.push(ASCENSION_CURSE_ID);
  const maxHp = Math.max(1, Math.round(cfg.starting_hp * (1 + mods.start_hp_pct)));
  const relicCfg = (cfg.starting_relic_by_class ?? {})[opts.classId] ?? cfg.starting_relic;
  const relicIds = (Array.isArray(relicCfg) ? relicCfg : [relicCfg]).filter(Boolean) as string[];
  const run: RunState = {
    classId: opts.classId,
    seed: opts.seed,
    act: 1,
    nodeIndex: 0,
    ascension,
    mods,
    maps: [1, 2, 3].map((a) => genActMap(a, opts.rng, mods)),
    nodeCol: -1,
    fromCol: -1,
    path: [],
    hp: maxHp,
    maxHp,
    gold: cfg.starting_gold,
    deck,
    upgraded: [],
    lastUpgraded: [],
    lastRelic: null,
    pendingRareChoice: [],
    pendingCardRewards: [],
    pendingPacks: null,
    enchants: [],
    relics: [...relicIds],
    potions: [],
    potionSlots: Math.max(0, ((cfg.potion_slots as number) ?? 3) + (mods.potion_slots ?? 0)
      + relicIds.reduce((n, id) => n + (((data.relics.get(id) as unknown as { extra_potion_slots?: number })?.extra_potion_slots) ?? 0), 0)),
    potionDropChance: (data.balance.potions?.drop_chance_base as number) ?? 40,
    unknownOdds: { ...UNKNOWN_BASE },
    rareOffset: -(((data.balance.card_rewards?.rare_offset as Record<string, unknown> | undefined)?.start_minus as number) ?? 5),
    phase: 'map',
    rewardChoices: [],
    currentType: null,
    eventId: null,
    shop: [],
    cardRemovalCost: Math.round(((data.balance.shop?.prices?.card_removal_start as number) ?? 75) * (1 + (mods.shop_removal_pct ?? 0))),
    log: [`出发：${opts.classId} · 生命 ${cfg.starting_hp} · 卡组 ${deck.length} 张`],
    battlesWon: 0,
    elitesWon: 0,
    floorsCleared: 0,
    reviveUsed: false,
    pendingBattleStartDamage: 0,
    relicChoices: [],
    lastPotion: null,
    seenEvents: [],
    lastCardGained: null,
    cardAddedCount: 0,
    flags: {},
    moneyPouchSpent: false,
    pendingChoice: null,
  };
  run.relicChoices = rollRelicChoices(data, run, opts.rng, 3);
  return run;
}

/** 取当前应进入的节点类型 */
export function peekNode(run: RunState): NodeType | null {
  if (run.nodeCol < 0) return null;
  const map = run.maps[run.act - 1];
  if (!map) return null;
  return map.rows[run.nodeIndex]?.[run.nodeCol]?.type ?? null;
}

/** 进入当前节点 */
export function enterNode(data: GameData, run: RunState, rng: Rng): NodeType | null {
  const type = peekNode(run);
  if (type === null) return null;
  run.currentType = type;
  run.path.push({ act: run.act, row: run.nodeIndex, col: run.nodeCol, type });
  switch (type) {
    case 'battle':
    case 'elite':
    case 'boss':
      run.phase = 'battle';
      break;
    case 'rest':
      run.phase = 'rest';
      run.flags = run.flags ?? {};
      run.flags.restHealDone = false;
      run.flags.restUpgradeDone = false;
      run.flags.restCookDone = false;
      break;
    case 'event': {
      applyRelicOutOfCombat(data, run, 'event_enter', rng);
      const noCombat = run.relics.includes('relic_juzu_bracelet');
      const odds = run.unknownOdds ?? { ...UNKNOWN_BASE };
      const battlePct = noCombat ? 0 : odds.battle;
      const shopPct = odds.shop;
      const treasurePct = odds.treasure;
      const roll = rng.int(1, 100);
      let pick: 'event' | 'battle' | 'treasure' | 'shop' = 'event';
      if (roll <= battlePct) pick = 'battle';
      else if (roll <= battlePct + shopPct) pick = 'shop';
      else if (roll <= battlePct + shopPct + treasurePct) pick = 'treasure';
      else pick = 'event';
      run.unknownOdds = {
        battle: noCombat ? odds.battle : (pick === 'battle' ? UNKNOWN_BASE.battle : Math.min(100, odds.battle + UNKNOWN_BASE.battle)),
        shop: pick === 'shop' ? UNKNOWN_BASE.shop : Math.min(100, odds.shop + UNKNOWN_BASE.shop),
        treasure: pick === 'treasure' ? UNKNOWN_BASE.treasure : Math.min(100, odds.treasure + UNKNOWN_BASE.treasure),
      };
      if (pick === 'battle') {
        run.currentType = 'battle';
        run.phase = 'battle';
      } else if (pick === 'treasure') {
        openTreasure(data, run, rng);
        run.phase = 'treasure';
      } else if (pick === 'shop') {
        run.shop = buildShop(data, run, rng);
        run.phase = 'shop';
        applyRelicOutOfCombat(data, run, 'shop_enter');
        awardLordsParasolShop(data, run, rng);
      } else {
        run.phase = 'event';
      }
      run.log.push(`问号房间 → ${pick}`);
      break;
    }
    case 'shop':
      run.shop = buildShop(data, run, rng);
      run.phase = 'shop';
      applyRelicOutOfCombat(data, run, 'shop_enter');
      awardLordsParasolShop(data, run, rng);
      break;
    case 'treasure': {
      openTreasure(data, run, rng);
      run.phase = 'treasure';
      break;
    }
  }
  return type;
}

function openTreasure(data: GameData, run: RunState, rng: Rng): void {
  if (run.flags?.firstChestEmpty) {
    run.flags.firstChestEmpty = false;
    run.log.push('白银熔炉：第一个宝箱是空的');
    return;
  }
  const extra = Number(runPassives(data, run).chest_extra_relic ?? 0);
  const count = 1 + Math.max(0, extra);
  for (let i = 0; i < count; i++) {
    const relic = grantRandomRelic(data, run, rng);
    if (relic) {
      run.log.push(`${i === 0 ? '宝箱' : '宝箱额外'}：获得遗物「${relic.zh}」`);
    } else if (run.endless) {
      const gained = gainGold(data, run, 80);
      run.log.push(`${i === 0 ? '宝箱' : '宝箱额外'}：遗物已集齐，改为获得 ${gained} 金币`);
    }
  }
}

/** 推进到下一行 */
export function advanceNode(data: GameData, run: RunState): void {
  run.relicChoices = [];
  run.fromCol = run.nodeCol;
  run.nodeIndex++;
  run.nodeCol = -1;
  run.floorsCleared++;
  applyRelicOutOfCombat(data, run, 'floor_climb');
  const map = run.maps[run.act - 1];
  if (!map || run.nodeIndex >= map.rows.length) {
    if (run.act >= 3) {
      if (run.endless) {
        const nextLoop = (run.endlessLoop ?? 1) + 1;
        run.endlessLoop = nextLoop;
        run.act = 1;
        run.nodeIndex = 0;
        run.nodeCol = -1;
        run.fromCol = -1;
        const loopRng = new Rng(((run.seed ^ Math.imul(nextLoop, 2654435761)) >>> 0) || 1);
        run.maps = [1, 2, 3].map((a) => genActMap(a, loopRng, run.mods));
        run.potionDropChance = Number((data.balance.potions as { drop_chance_base?: number } | undefined)?.drop_chance_base ?? 40);
        run.unknownOdds = { ...UNKNOWN_BASE };
        run.seenEvents = [];
        run.flags = run.flags ?? {};
        run.flags.eliteBuffStrength = 0;
        run.flags.ancientGroup = undefined;
        run.flags.ancientGroupAct = undefined;
        run.log.push(`♾ 进入无尽第 ${nextLoop} 轮 · 重返第 1 层`);
      } else {
        run.phase = 'victory';
        return;
      }
    } else {
      run.act++;
      run.nodeIndex = 0;
      run.nodeCol = -1;
      run.fromCol = -1;
      run.potionDropChance = Number((data.balance.potions as { drop_chance_base?: number } | undefined)?.drop_chance_base ?? 40);
      run.unknownOdds = { ...UNKNOWN_BASE };
      if (run.flags) run.flags.eliteBuffStrength = 0;
      run.log.push(`进入第 ${run.act} 层`);
    }
  }
  run.phase = 'map';
  run.currentType = null;
  run.eventId = null;
  run.lastUpgraded = [];
  run.lastRelic = null;
}

// ─────────────── 战斗编队 ───────────────
export function pickEncounter(data: GameData, run: RunState, rng: Rng): string[] {
  if (run.endless) return pickEndlessEncounter(data, run, rng);
  const enc = data.encounters.get(run.act);
  if (!enc) throw new Error(`缺少第 ${run.act} 层的编队数据`);
  const type = run.currentType ?? 'battle';
  if (type === 'boss') {
    if (run.act === 3 && (run.mods.double_boss ?? 0) > 0) return [...enc.boss.enemies, ...enc.boss.enemies];
    return enc.boss.enemies;
  }
  if (type === 'elite') return rng.pick(enc.elites).enemies;
  const useEasy = run.nodeIndex < 2 && enc.easy_pool.length > 0;
  const pool = useEasy ? enc.easy_pool : (enc.hard_pool.length ? enc.hard_pool : enc.easy_pool);
  return rng.pick(pool).enemies;
}

// ─────────────── 战斗结算与奖励 ───────────────
export function finishBattle(data: GameData, run: RunState, rng: Rng, victory: boolean, hpLeft: number, goldLeft?: number, maxHpLeft?: number): void {
  if (!victory) {
    run.hp = 0;
    run.phase = 'defeat';
    run.log.push(`在第 ${run.act} 层第 ${run.nodeIndex + 1} 个节点倒下`);
    return;
  }
  if (typeof maxHpLeft === 'number' && maxHpLeft > 0) run.maxHp = maxHpLeft;
  if (typeof goldLeft === 'number') run.gold = Math.max(0, goldLeft);
  const hpBeforeBattle = run.hp;
  run.hp = Math.max(0, Math.min(run.maxHp, hpLeft));
  const tookDamage = run.hp < hpBeforeBattle;
  const type = run.currentType;
  if (type === 'elite') run.elitesWon++;
  run.battlesWon++;
  run.flags = run.flags ?? {};
  run.flags.lastBattleTookDamage = tookDamage;
  run.flags.restedLastNode = false;
  run.flags.teaDiscourtesy = false;
  run.flags.boneTea = false;
  run.lastUpgraded = [];
  // 第三层 Boss 胜利直接通关，不再发放奖励或先古遗物 3 选 1（无尽模式继续发奖并进入下一轮）
  if (type === 'boss' && run.act >= 3 && !run.endless) {
    run.floorsCleared++;
    run.rewardChoices = [];
    run.relicChoices = [];
    run.lastPotion = null;
    run.phase = 'victory';
    run.log.push(`击败最终 Boss，通关成功！（剩 ${run.hp}/${run.maxHp}）`);
    return;
  }
  for (const relicId of run.relics) {
    const relic = data.relics.get(relicId);
    if (relic?.trigger !== 'combat_end') continue;
    for (const e of relic.effects) {
      if (e.op === 'heal') {
        const before = run.hp;
        run.hp = Math.min(run.maxHp, run.hp + ((e.amount as number) ?? 0));
        if (run.hp > before) run.log.push(`遗物「${relic.zh}」回复 ${run.hp - before} 点生命`);
      }
    }
  }

  applyRelicOutOfCombat(data, run, 'combat_win');

  if (type === 'boss') {
    const frac = Math.max(0, 1 + run.mods.boss_heal);
    const healed = Math.floor((run.maxHp - run.hp) * frac);
    if (healed > 0) {
      run.hp = Math.min(run.maxHp, run.hp + healed);
      run.log.push(`击败 Boss：回复 ${healed} 点生命（已损失生命的 ${Math.round(frac * 100)}%）`);
    }
  }

  const g = data.balance.gold;
  let gold = 0;
  if (type === 'boss') gold = rng.int(g.boss[0], g.boss[1]);
  else if (type === 'elite') gold = rng.int(g.elite_combat[0], g.elite_combat[1]);
  else gold = rng.int(g.normal_combat[0], g.normal_combat[1]);
  gold = gainGold(data, run, gold);

  if (type === 'elite') {
    const relic = grantRandomRelic(data, run, rng);
    if (relic) {
      run.log.push(`精英奖励：遗物「${relic.zh}」`);
    } else if (run.endless) {
      const gained = gainGold(data, run, 80);
      run.log.push(`精英奖励：遗物已集齐，改为获得 ${gained} 金币`);
    }
  } else if (type === 'boss') {
    const nextAct = run.act >= 3 ? 1 : run.act + 1;
    run.relicChoices = rollRelicChoices(data, run, rng, 3, nextAct);
    run.log.push(`Boss 奖励：先古遗物 ${run.relicChoices.length} 选 1`);
  }

  {
    const pc = (data.balance.potions ?? {}) as Record<string, unknown>;
    const base = (pc.drop_chance_base as number) ?? 40;
    const step = (pc.drop_chance_step as number) ?? 10;
    const chance = run.potionDropChance;
    let dropped: PotionDef | null = null;
    const forced = run.relics.includes('relic_white_beast_statue');
    if (forced || rng.int(1, 100) <= chance) {
      dropped = rollPotionDef(data, run, rng);
    }
    run.potionDropChance = dropped ? base : Math.max(base, Math.min(100, chance + step));
    run.lastPotion = dropped ? dropped.id : null;
    if (dropped) {
      run.log.push(`掉落药水「${dropped.zh}」（背包 ${run.potions.length}/${run.potionSlots}）`);
    }
  }

  run.rewardChoices = rollCardChoices(data, run, rng, type === 'boss' ? 'boss' : type === 'elite' ? 'elite' : 'normal');
  const extraRewards = Number(run.flags?.extraRewardCount ?? 0);
  if (extraRewards > 0) {
    const wantType = run.flags?.extraRewardType as string | undefined;
    const wantRarity = run.flags?.extraRewardRarity as string | undefined;
    const pool = cardPoolOf(data, run, 'class')
      .filter((c) => (!wantType || c.type === wantType) && (!wantRarity || c.rarity === wantRarity));
    for (let i = 0; i < extraRewards && pool.length; i++) {
      const avail = pool.filter((c) => !run.rewardChoices.includes(c.id));
      const pick = rng.pick(avail.length ? avail : pool);
      if (!run.rewardChoices.includes(pick.id)) run.rewardChoices.push(pick.id);
    }
    run.flags!.extraRewardCount = 0;
    run.flags!.extraRewardType = undefined;
    run.flags!.extraRewardRarity = undefined;
    run.log.push(`额外卡牌奖励 +${extraRewards}`);
  }
  if (!tookDamage && run.relics.includes('relic_lava_lamp')) {
    run.flags!.rewardUpgrade = true;
    run.log.push('熔岩灯：本场未受伤，卡牌奖励已升级');
  }
  const crucible = Number(run.flags?.silverCrucibleLeft ?? 0);
  if (crucible > 0) {
    run.flags!.rewardUpgrade = true;
    run.flags!.silverCrucibleLeft = crucible - 1;
    run.log.push(`白银熔炉：卡牌奖励已升级（剩余 ${crucible - 1} 次）`);
  }
  for (const [flag, relicId] of [
    ['emberTeaBattles', 'relic_ember_tea'],
    ['pumpkinCandleBattles', 'relic_pumpkin_candle'],
  ] as const) {
    const left = Number(run.flags?.[flag] ?? 0);
    if (left <= 0) continue;
    const next = left - 1;
    run.flags![flag] = next;
    if (next <= 0) {
      if (relicId === 'relic_pumpkin_candle') {
        run.flags!.pumpkinExpired = true;
        run.log.push('南瓜蜡烛熄灭了，可以在休息处添火重新点燃');
      } else {
        const i = run.relics.indexOf(relicId);
        if (i >= 0) {
          run.relics.splice(i, 1);
          run.log.push(`遗物「${data.relics.get(relicId)?.zh ?? relicId}」时效结束`);
        }
      }
    }
  }
  {
    const removed = (run.flags?.paelsToothRemoved as string[] | undefined) ?? [];
    if (removed.length) {
      const i = rng.int(0, removed.length - 1);
      const back = removed.splice(i, 1)[0]!;
      addCardToRunDeck(data, run, back);
      if (canUpgradeCard(data, run, back)) run.upgraded.push(back);
      run.flags!.paelsToothRemoved = removed;
      run.log.push(`佩尔之牙：返还「${cardLabel(data, back)}」（已升级）`);
    }
  }
  {
    const wax = (run.flags?.waxRelicIds as string[] | undefined) ?? [];
    if (wax.length && run.battlesWon % 3 === 0) {
      const melted = wax.shift()!;
      run.flags!.waxRelicIds = wax;
      const i = run.relics.indexOf(melted);
      if (i >= 0) run.relics.splice(i, 1);
      run.log.push(`玩具盒：蜡制遗物「${data.relics.get(melted)?.zh ?? melted}」融化`);
    }
  }
  run.flags!.driftwoodRerolls = run.relics.includes('relic_driftwood') ? 1 : 0;
  run.phase = 'reward';
  run.log.push(`战斗胜利（+${gold} 金币，剩 ${run.hp}/${run.maxHp}）`);
}
