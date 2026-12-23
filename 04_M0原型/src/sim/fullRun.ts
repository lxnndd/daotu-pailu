// 跨层爬塔模拟：**完全复用 core/run.ts 的局内逻辑**
//
// 关键区别（相比上一版）：以前这里另写了一套爬塔规则，与试玩界面不一致，
// 所以模拟出的"通关率"不代表玩家会遇到的情况。现在两边共用同一套：
//   节点序列 / 编队挑选 / 金币掉落 / 卡牌三选一 / 遗物 / 休息 / 事件 / 商店 / 宝箱
// 唯一的差异是"决策者"：这里是启发式机器人，界面上是你本人。

import type { GameData } from '../core/types.ts';
import { Rng } from '../core/rng.ts';
import { runBattle } from './bot.ts';
import {
  createRun, enterNode, advanceNode, pickEncounter, finishBattle, takeReward,
  restHeal, restUpgrade, eventsForAct, applyEventOption, resolveEventBattle, canAfford, buyFromShop,
  removableIndexes, resolveRemove, resolveDuplicate, resolveUpgrade, canUpgradeCard, takeRelicChoice,
  takeCardRewardPick,
  reachableCols, chooseNode, nextRowHasBoss,
  type RunState, type NodeType, takePackChoice,
} from '../core/run.ts';

/**
 * 机器人结算「删卡 / 升级 / 复制 / 选卡待办」：按当前卡组流派评价，优先删诅咒与多余基础卡。
 */
function botResolveRemoval(data: GameData, run: RunState): void {
  const rankId = (id: string) => cardValueForRun(data, run, id);
  let guard = 0;
  while (run.pendingChoice && run.pendingChoice.count > 0 && guard++ < 8) {
    const pc = run.pendingChoice;
    // 复制：机器人复制当前流派价值最高的那张
    if (pc.kind === 'duplicate') {
      const best = [...new Set(run.deck)].sort((a, b) => rankId(b) - rankId(a))[0];
      if (!best || !resolveDuplicate(data, run, best)) { run.pendingChoice = null; break; }
      continue;
    }
    // 升级：机器人升级进化收益最高的那张
    if (pc.kind === 'upgrade') {
      const best = [...new Set(run.deck)]
        .filter((id) => canUpgradeCard(data, run, id))
        .sort((a, b) => upgradeGainForRun(data, run, b) - upgradeGainForRun(data, run, a))[0];
      if (!best || !resolveUpgrade(data, run, best)) { run.pendingChoice = null; break; }
      continue;
    }
    const cands = removableIndexes(data, run, pc.filter);
    if (!cands.length) { run.pendingChoice = null; break; }
    const worst = cands
      .map((i) => run.deck[i]!)
      .sort((a, b) => removalScore(data, run, a) - removalScore(data, run, b))[0]!;
    if (!resolveRemove(data, run, worst)) break;
  }
  // 卷轴箱：机器人选「流派总估值最高」的那一包（整包 3 张全拿）
  if (run.pendingPacks) {
    const packs = run.pendingPacks.packs;
    let bestIdx = 0;
    let bestScore = -Infinity;
    packs.forEach((pack, i) => {
      const sc = pack.reduce((acc, id) => acc + rankId(id), 0);
      if (sc > bestScore) { bestScore = sc; bestIdx = i; }
    });
    takePackChoice(data, run, bestIdx);
  }
  // 挂起式卡牌奖励（星系仪 / 玻璃眼 / 失物盒 / 铅制镇纸等）
  let guard2 = 0;
  while ((run.pendingCardRewards ?? []).length && guard2++ < 20) {
    const grp = run.pendingCardRewards![0]!;
    const best = [...grp.choices].sort((a, b) => rankId(b) - rankId(a))[0];
    if (!best || !takeCardRewardPick(data, run, best)) { run.pendingCardRewards = []; break; }
  }
}

/** 删卡估值：诅咒远低于任何正常卡；起始卡（打击/防御）也比成长卡更该先删 */
function removalScore(data: GameData, run: RunState, id: string): number {
  const def = data.cards.get(id);
  if (def?.type === 'curse') return -1000;
  if (def?.rarity === 'basic') return def.type === 'attack' ? -70 : -55;
  return cardValueForRun(data, run, id);
}

interface DeckProfile {
  size: number;
  blockCount: number;
  runeCount: number;
  hasPouch: boolean;
  curseGenCount: number;
  curseCount: number;
  poisonCount: number;
  strengthCount: number;
}

function profileDeck(data: GameData, run: RunState): DeckProfile {
  let blockCount = 0;
  let runeCount = 0;
  let curseGenCount = 0;
  let curseCount = 0;
  let poisonCount = 0;
  let strengthCount = run.relics.includes('basic_sword_manual') ? 2 : 0;
  const hasPouch = run.relics.includes('basic_talisman_pouch');
  for (const id of run.deck) {
    const d = data.cards.get(id);
    if (!d) continue;
    if (d.type === 'curse') curseCount++;
    if ((d.tags ?? []).includes('rune')) runeCount++;
    for (const e of (d.effects ?? [])) {
      if (e.op === 'block' || e.op === 'block_from_stat' || e.op === 'double_block') blockCount++;
      if (e.op === 'summon' || e.op === 'summon_random') runeCount++;
      if (e.op === 'add_card' && String(e.card_id ?? '').startsWith('curse')) curseGenCount++;
      if (e.op === 'apply_status' && (e.status === 'poison' || e.status === 'burn')) poisonCount++;
      if (e.op === 'apply_status' && e.status === 'strength') strengthCount++;
    }
  }
  return { size: run.deck.length, blockCount, runeCount, hasPouch, curseGenCount, curseCount, poisonCount, strengthCount };
}

/** 结合当前卡组构筑协同性的卡牌估值，防止选到拆台牌与冗余重复牌 */
function cardValueForRun(data: GameData, run: RunState, id: string): number {
  const def = data.cards.get(id);
  if (!def) return -1;
  let v = cardValue(data, id);
  const prof = profileDeck(data, run);
  const fx = def.effects ?? [];
  const copies = run.deck.filter((x) => x === id).length;
  if (def.rarity !== 'basic' && copies >= 2) v -= (copies - 1) * 3.5;

  if (run.classId === 'talisman') {
    const noSumCond = fx.some((e: any) =>
      e.op === 'reduce_summon_slot'
      || (e.op === 'conditional' && e.if?.type === 'summon_count' && e.if?.max === 0),
    );
    if (noSumCond && (prof.hasPouch || prof.runeCount >= 2)) v -= 20;
    const isRunePayoff = fx.some((e: any) =>
      ['trigger_rune', 'trigger_all_runes', 'refresh_rune', 'refresh_all_runes', 'hasten_charge', 'damage_per_summon'].includes(e.op)
      || (e.op === 'apply_status' && [
        'energy_if_summons', 'draw_if_summons', 'on_summon_aoe', 'rune_damage_bonus',
        'summon_limit_up', 'summon_kind_bonus', 'summon_death_aoe', 'summon_strength_up',
      ].includes(String(e.status))),
    );
    if (isRunePayoff && (prof.hasPouch || prof.runeCount >= 2)) v += 8;
    if (prof.runeCount >= 5 && fx.some((e: any) => e.op === 'summon')) v -= 2.5;
  }

  if (run.classId === 'demon') {
    if (run.relics.includes('basic_demon_seal') && fx.some((e: any) => e.op === 'lose_hp')) v += 3.5;
    if (fx.some((e: any) => e.op === 'heal' || e.op === 'heal_pct_hp_lost' || (e.op === 'damage' && e.lifesteal))) v += 5;
    const isCursePayoff = fx.some((e: any) =>
      ['damage_per_curse', 'block_per_curse', 'max_hp_per_curse'].includes(e.op)
      || (e.op === 'apply_status' && String(e.status) === 'strength_per_curse'),
    );
    if (isCursePayoff) v += (prof.curseGenCount + prof.curseCount) >= 2 ? 9 : -12;
    const addsCurse = fx.some((e: any) => e.op === 'add_card' && String(e.card_id ?? '').startsWith('curse'));
    if (addsCurse) v += prof.curseCount >= 1 ? 2 : -8;
  }

  if (run.classId === 'alchemy' && prof.poisonCount >= 3) {
    if (fx.some((e: any) => (e.op === 'double_status' && e.status === 'poison') || e.op === 'damage_per_status')) v += 9;
  }

  if (prof.strengthCount >= 1) {
    for (const e of fx) {
      if (e.op === 'damage' && ((e.times as number) ?? 1) >= 2) v += (((e.times as number) ?? 1) - 1) * 5;
    }
  }

  if (prof.blockCount >= 6) {
    if (fx.some((e: any) =>
      ['damage_from_block', 'damage_per_block', 'double_block'].includes(e.op)
      || (e.op === 'apply_status' && String(e.status) === 'block_retain'),
    )) {
      v += 7;
    }
  }
  return v;
}

function upgradeGainForRun(data: GameData, run: RunState, id: string): number {
  const def = data.cards.get(id);
  if (!def) return -1;
  let gain = cardValueForRun(data, run, id) * 0.4;
  if (def.upgrade?.cost !== undefined && typeof def.cost === 'number') {
    gain += (def.cost - def.upgrade.cost) * 10;
  }
  if (def.type === 'power') gain += 4;
  if (def.rarity === 'rare') gain += 3;
  return gain;
}

/**
 * 机器人选牌：紧控卡组厚度在 17~22 张左右，防冗余稀释核心牌。
 */
function chooseReward(data: GameData, run: RunState): string | null {
  const cards = run.rewardChoices.filter((id) => data.cards.get(id));
  if (!cards.length) return null;
  const value = (id: string) => cardValueForRun(data, run, id);
  const isBlock = (id: string) =>
    (data.cards.get(id)?.effects ?? []).some((e: { op?: string }) => e.op === 'block');

  const blockCount = run.deck.filter(isBlock).length;
  if (blockCount < 5) {
    const blkCands = cards.filter(isBlock).sort((a, b) => value(b) - value(a));
    if (blkCands[0] && value(blkCands[0]) >= 2) return blkCands[0];
  }
  const best = [...cards].sort((a, b) => value(b) - value(a))[0]!;
  const bestV = value(best);
  const len = run.deck.length;
  const minKeep = len < 15 ? 4 : len < 20 ? 9 : len < 25 ? 14 : 19;
  if (bestV < minKeep) return null;
  return best;
}

export interface FullRunOptions {
  classId: string;
  seed: number;
  /** 是否挑战精英（false = 绕行）。默认挑战 */
  fightElite?: boolean;
  /** 难度阶梯档位（0 = 基准难度；1~10 = 飞升） */
  ascension?: number;
  verbose?: boolean;
  /**
   * 每次「战后三选一」的回调：给出候选与机器人实际选中的那张。
   * 供「选胜 / 跳胜」统计用（对标杀戮尖塔 2 数据平台的 win-when-picked / win-when-skipped）。
   */
  onReward?: (choices: string[], picked: string) => void;
}

export interface FullRunResult {
  cleared: boolean;
  act: number;
  floorsCleared: number;
  diedAtAct: number | null;
  finalDeckSize: number;
  finalHp: number;
  maxHp: number;
  relics: number;
  gold: number;
  battlesWon: number;
  /** 进入本层 Boss 战时的生命值（null = 没走到 Boss） */
  hpAtBoss: number | null;
  /** 逐节点血量轨迹（诊断用：每个节点结算前后的生命值） */
  trace: { act: number; node: number; type: string; hpBefore: number; hpAfter: number; enemies?: string[] }[];
  /** 诊断用：终局卡组 id 列表（分析机器人选牌） */
  finalDeck: string[];
  /** 诊断用：终局遗物 id 列表 */
  finalRelics: string[];
}

/** 卡牌静态价值（用于机器人做"三选一"决策与升级排序） */
export function cardValue(data: GameData, id: string): number {
  const def = data.cards.get(id);
  if (!def) return -1;
  let v = 0;
  const walk = (fx: any[]) => {
    for (const e of fx) {
      switch (e.op) {
        case 'damage':
          v += ((e.amount_from_hp_lost ? 18 : (e.amount ?? 0)) * ((e.times as number) ?? 1)) * (e.target === 'all_enemies' ? 1.7 : 1);
          break;
        case 'block': v += (e.amount ?? 0) * 0.85; break;
        case 'block_from_hp_lost': v += 10; break;
        case 'block_from_stat': v += 8; break;
        case 'double_block': v += 12; break;
        case 'apply_status': v += ((e.stacks as number) ?? 0) * 4 + (def.type === 'power' ? 6 : 0); break;
        case 'double_status': v += 11; break;
        case 'draw': v += ((e.count as number) ?? 0) * 5; break;
        case 'gain_energy': v += ((e.amount as number) ?? 0) * 9; break;
        case 'summon': v += 11 * ((e.count as number) ?? 1); break;
        case 'summon_random': v += 10 * ((e.count as number) ?? 1); break;
        case 'refresh_rune':
        case 'refresh_all_runes': v += e.op === 'refresh_all_runes' ? 13 : 8; break;
        case 'trigger_rune':
        case 'trigger_all_runes': v += e.op === 'trigger_all_runes' ? 17 : 11; break;
        case 'hasten_charge': v += 10 * ((e.amount as number) ?? 1); break;
        case 'heal': v += ((e.amount as number) ?? 0) * 1.4; break;
        case 'heal_pct_hp_lost': v += 10; break;
        case 'lose_hp': v -= ((e.amount as number) ?? 0) * 1.5; break;
        case 'lose_half_current_hp': v -= 8; break;
        case 'damage_from_block': v += 12; break;
        case 'damage_per_summon': v += ((e.amount as number) ?? 8) * 1.8; break;
        case 'damage_per_status': v += 10; break;
        case 'damage_per_curse': v += 11; break;
        case 'block_per_curse': v += 8; break;
        case 'max_hp_per_curse': v += 10; break;
        case 'self_damage_to_strength': v += 12 * ((e.amount as number) ?? 1); break;
        case 'conditional': walk((e.then as any[]) ?? []); break;
        case 'repeat':
        case 'scale': walk((e.effects as any[]) ?? []); break;
        default: v += 2;
      }
    }
  };
  walk(def.effects);
  const cost = def.cost === 'X' ? 2 : (def.cost as number);
  v -= cost * 1.8;
  if (def.rarity === 'rare') v += 4;
  if (def.rarity === 'uncommon') v += 2;
  return v;
}

/** 遗物价值评估（先古三选一、商店买多件遗物共用） */
function relicScoreForRun(data: GameData, run: RunState, id: string): number {
  const r: any = data.relics.get(id);
  if (!r) return -1;
  if (r.hidden) return -10;
  let s = r.rarity_key === 'rare' ? 22 : r.rarity_key === 'uncommon' ? 16 : 12;
  const p = r.passives ?? {};
  if (p.shop_discount) s += (1 - Number(p.shop_discount)) * 45;
  if (p.shop_restock) s += 20;
  if (p.reward_upgrade) s += 24;
  if (p.no_rest) s -= 28;
  if (p.no_gold) s -= 24;
  for (const e of (r.effects ?? [])) {
    if (e.op === 'gain_energy') s += 38 * (e.amount ?? 1);
    else if (e.op === 'draw') s += 14 * (e.count ?? 1);
    else if (e.op === 'apply_status' && ['strength', 'dexterity', 'plated_armor', 'poison'].includes(String(e.status))) s += (e.stacks ?? 1) * 6;
    else if (e.op === 'block') s += (e.amount ?? 0) * 1.8;
    else if (e.op === 'heal' || e.op === 'heal_pct_max') s += 16;
    else if (e.op === 'max_hp') s += (e.amount ?? 0) * 0.7;
    else if (e.op === 'potion_slots' || e.op === 'fill_potions') s += 14;
    else if (e.op === 'grant_relic') s += (e.count ?? 1) * 18;
    else if (e.op === 'transform_cards' && e.upgrade) s += 20;
    else if (e.op === 'add_card' && String(e.card_id ?? '').startsWith('curse')) s -= (run.classId === 'demon' ? 6 : 20);
  }
  return s;
}

function chooseRelicChoice(data: GameData, run: RunState, rng: Rng): void {
  if (!(run.relicChoices ?? []).length) return;
  const best = [...run.relicChoices].sort((a, b) => relicScoreForRun(data, run, b) - relicScoreForRun(data, run, a))[0]!;
  takeRelicChoice(data, run, rng, best);
}

/** 评估事件选项期望收益（残血避坑、避开白吃诅咒，划算再接） */
function scoreEventOptionForRun(data: GameData, run: RunState, opt: any): number {
  const fx = opt.effects ?? [];
  if (!fx.length && !opt.battle) return 0;
  const hpPct = run.hp / Math.max(1, run.maxHp);
  const cursePenalty = run.classId === 'demon' ? 8 : 24;
  let s = 0;
  if (opt.cost) {
    if (opt.cost.hp) {
      const afterPct = (run.hp - opt.cost.hp) / Math.max(1, run.maxHp);
      s -= opt.cost.hp * (afterPct < 0.35 ? 4.2 : hpPct < 0.6 ? 2.2 : 0.9);
    }
    if (opt.cost.max_hp) s -= opt.cost.max_hp * 3.2;
    if (opt.cost.gold) s -= opt.cost.gold * 0.12;
  }
  const walk = (arr: any[], scale = 1) => {
    for (const e of arr) {
      if (e.op === 'grant_relic' || e.op === 'grant_specific_relic') s += 32 * scale;
      else if (e.op === 'grant_fake_relic') s += 2 * scale;
      else if (e.op === 'remove_cards') s += 22 * (e.count ?? 1) * scale;
      else if (e.op === 'upgrade_random_cards' || e.op === 'enchant_choose') s += 16 * scale;
      else if (e.op === 'transform_cards') s += 13 * scale;
      else if (e.op === 'duplicate_card') s += 15 * scale;
      else if (e.op === 'card_reward_pick') s += 12 * scale;
      else if (e.op === 'heal') s += (e.amount ?? 0) * (1 - hpPct) * 2.2 * scale;
      else if (e.op === 'heal_pct_max') s += (run.maxHp * ((e.pct ?? 30) / 100)) * (1 - hpPct) * 2.2 * scale;
      else if (e.op === 'max_hp') s += (e.amount ?? 0) * ((e.amount ?? 0) > 0 ? 1.5 : 3.0) * scale;
      else if (e.op === 'gain_gold') s += (e.amount ?? 0) * 0.14 * scale;
      else if (e.op === 'clear_gold') s -= run.gold * 0.18 * scale;
      else if (e.op === 'grant_potion') s += (run.potions.length < run.potionSlots ? 12 : 1) * scale;
      else if (e.op === 'lose_hp') {
        const afterPct = (run.hp - (e.amount ?? 0)) / Math.max(1, run.maxHp);
        s -= (e.amount ?? 0) * (afterPct < 0.35 ? 4.2 : hpPct < 0.6 ? 2.2 : 0.9) * scale;
      } else if (e.op === 'add_card' && String(e.card_id ?? '').startsWith('curse')) s -= cursePenalty * (e.count ?? 1) * scale;
      else if (e.op === 'add_random_card' && e.rarity === 'curse') s -= cursePenalty * scale;
      else if (e.op === 'add_random_card' || e.op === 'add_specific_card') s += 8 * scale;
      else if (e.op === 'chance') {
        const p = (e.pct ?? 50) / 100;
        walk(e.then ?? [], scale * p);
        walk(e.else ?? [], scale * (1 - p));
      }
    }
  };
  walk(fx, opt.chance !== undefined ? Number(opt.chance) : 1);
  if (opt.battle) {
    s += hpPct < 0.68 ? -38 : 12;
  }
  return s;
}

export function runFullRun(data: GameData, opts: FullRunOptions): FullRunResult {
  const rng = new Rng(opts.seed);
  const run: RunState = createRun(data, { classId: opts.classId, seed: opts.seed, rng, ascension: opts.ascension });
  // 开局先古遗物：按价值挑选最优件
  chooseRelicChoice(data, run, rng);
  const log = (s: string) => { if (opts.verbose) console.log('   ' + s); };
  let guard = 0;
  let hpAtBoss: number | null = null;
  const trace: { act: number; node: number; type: string; hpBefore: number; hpAfter: number; enemies?: string[] }[] = [];
  let pending: { act: number; node: number; type: string; hpBefore: number; enemies?: string[] } | null = null;

  while (guard++ < 400 && run.phase !== 'victory' && run.phase !== 'defeat') {
    if (run.phase === 'map') {
      if (pending) {
        trace.push({ ...pending, hpAfter: run.hp });
        pending = null;
      }
      const cols = reachableCols(run);
      const row = run.maps[run.act - 1]?.rows[run.nodeIndex];
      if (!cols.length || !row) break;
      const hpPct = run.hp / run.maxHp;
      const hasCurse = run.deck.some((id) => data.cards.get(id)?.type === 'curse');
      const score = (t: NodeType): number => {
        switch (t) {
          case 'rest':     return hpPct < 0.72 ? 115 : 78;
          case 'treasure': return 82;
          case 'shop':     return (run.gold >= 160 || hasCurse) ? 78 : 42;
          case 'event':    return 55;
          case 'battle':   return 50;
          case 'elite':
            if (opts.fightElite === true) return 200;
            if (opts.fightElite === false) return -1;
            return (hpPct >= 0.72 && (run.act > 1 || run.nodeIndex >= 5)) ? 72 : 8;
          case 'boss':     return 0;
        }
      };
      const best = cols
        .map((c) => ({ c, t: row[c]!.type }))
        .sort((a, b) => score(b.t) - score(a.t) || a.c - b.c)[0]!;
      chooseNode(run, best.c);
      const type = enterNode(data, run, rng);
      if (type === null) break;
      pending = { act: run.act, node: run.nodeIndex, type: String(type), hpBefore: run.hp };
      log(`第 ${run.act} 层 · 第 ${run.nodeIndex + 1}/15 行 · 列 ${best.c}：${type}（生命 ${run.hp}/${run.maxHp}，卡组 ${run.deck.length}）`);
      continue;
    }

    if (run.phase === 'battle') {
      const type = run.currentType;
      const enemyIds = pickEncounter(data, run, rng);
      if (pending) pending.enemies = [...enemyIds];
      if (type === 'boss' && hpAtBoss === null) hpAtBoss = run.hp;
      const battleStartDmg = run.pendingBattleStartDamage ?? 0;
      if (battleStartDmg > 0) run.pendingBattleStartDamage = 0;
      const result = runBattle(data, {
        classId: run.classId,
        enemyIds,
        seed: rng.int(1, 1e9),
        rng,
        deckCardIds: [...run.deck],
        upgradedIds: [...run.upgraded],
        startHp: Math.max(1, run.hp - battleStartDmg),
        maxHp: run.maxHp,
        relicIds: [...run.relics],
        ascension: run.mods,
        reviveAllowed: !run.reviveUsed,
        potionIds: [...run.potions],
        startGold: run.gold,
        potionCount: run.potions.length,
        pumpkinExpired: !!run.flags?.pumpkinExpired,
        enchants: [...(run.enchants ?? [])],
        afterRest: run.flags?.restedLastNode === true,
        teaDiscourtesy: run.flags?.teaDiscourtesy === true,
        boneTea: run.flags?.boneTea === true,
        giryaStrength: Number(run.flags?.giryaStrength ?? 0),
        eliteBuffStrength: Number(run.flags?.eliteBuffStrength ?? 0),
      });
      run.reviveUsed = run.reviveUsed || result.reviveUsed;
      for (const pid of result.potionsUsed) {
        const pi = run.potions.indexOf(pid);
        if (pi >= 0) run.potions.splice(pi, 1);
      }
      for (const pid of result.potionsGranted ?? []) {
        if (run.potions.length < run.potionSlots) run.potions.push(pid);
        else if (!run.pendingPotion) run.pendingPotion = { id: pid };
      }
      finishBattle(data, run, rng, result.victory, result.hpLeft, result.goldLeft, result.maxHp);
      if (run.phase === 'defeat' || run.phase === 'victory') break;
      chooseRelicChoice(data, run, rng);
      if (run.rewardChoices.length) {
        const pick = chooseReward(data, run);
        opts.onReward?.([...run.rewardChoices], pick ?? '');
        takeReward(data, run, pick);
      } else {
        takeReward(data, run, null);
      }
      advanceNode(data, run);
      continue;
    }

    if (run.phase === 'rest') {
      const bossNext = nextRowHasBoss(run);
      const needHeal = run.hp < run.maxHp * 0.60 || (bossNext && run.hp < run.maxHp * 0.78);
      if (needHeal) restHeal(data, run);
      else if (restUpgrade(data, run)) botResolveRemoval(data, run);
      else restHeal(data, run);
      advanceNode(data, run);
      continue;
    }

    if (run.phase === 'event') {
      const pool = eventsForAct(data, run.act);
      if (pool.length) {
        const ev = rng.pick(pool);
        const usable = ev.options.filter((o) => canAfford(run, o));
        if (usable.length) {
          const ranked = [...usable].sort((a, b) => scoreEventOptionForRun(data, run, b) - scoreEventOptionForRun(data, run, a));
          const pick = ranked[0]!;
          const r = applyEventOption(data, run, pick, rng);
          botResolveRemoval(data, run);
          chooseRelicChoice(data, run, rng);
          log(`  事件「${ev.zh}」→ ${pick.zh}（${r.success ? '成功' : '失败'}）`);
          if (run.pendingEventBattle) {
            const eb = run.pendingEventBattle;
            const res = runBattle(data, {
              classId: run.classId,
              enemyIds: eb.enemyIds,
              seed: rng.int(1, 1e9),
              rng,
              deckCardIds: run.deck,
              upgradedIds: run.upgraded,
              relicIds: run.relics,
              ascension: run.mods,
              startHp: run.hp,
              maxHp: run.maxHp,
              reviveAllowed: !run.reviveUsed,
              potionIds: [...run.potions],
              startGold: run.gold,
              potionCount: run.potions.length,
              pumpkinExpired: !!run.flags?.pumpkinExpired,
              enchants: [...(run.enchants ?? [])],
              afterRest: run.flags?.restedLastNode === true,
              teaDiscourtesy: run.flags?.teaDiscourtesy === true,
              boneTea: run.flags?.boneTea === true,
              giryaStrength: Number(run.flags?.giryaStrength ?? 0),
              eliteBuffStrength: Number(run.flags?.eliteBuffStrength ?? 0),
            });
            run.reviveUsed = run.reviveUsed || res.reviveUsed;
            for (const pid of res.potionsUsed) {
              const pi = run.potions.indexOf(pid);
              if (pi >= 0) run.potions.splice(pi, 1);
            }
            for (const pid of res.potionsGranted ?? []) {
              if (run.potions.length < run.potionSlots) run.potions.push(pid);
            }
            if (typeof res.maxHp === 'number' && res.maxHp > 0) run.maxHp = res.maxHp;
            run.hp = Math.min(run.maxHp, res.hpLeft);
            if (typeof res.goldLeft === 'number') run.gold = res.goldLeft;
            resolveEventBattle(data, run, rng, res.victory);
            log(`  事件战斗：${res.victory ? '胜利' : '失败'}（${res.turns} 回合）`);
            if ((run.phase as string) === 'defeat') break;
          }
        }
      }
      advanceNode(data, run);
      continue;
    }

    if (run.phase === 'shop') {
      // 像正常人类一样循环购物：折扣遗物 → 删诅咒 → 强力遗物 → 删打击/防御 → 买强力药水 → 买打折/高协同核心牌
      for (let buys = 0; buys < 6; buys++) {
        const aff = run.shop.filter((i) => !i.sold && i.price <= run.gold);
        if (!aff.length) break;
        const hasCurse = run.deck.some((id) => data.cards.get(id)?.type === 'curse');
        const basicCount = run.deck.filter((id) => data.cards.get(id)?.rarity === 'basic').length;
        const discountRelic = aff.find((i) => i.kind === 'relic' && (i.id === 'relic_membership_card' || i.id === 'relic_the_courier'));
        const remItem = aff.find((i) => i.kind === 'removal');
        let want = discountRelic;
        if (!want && hasCurse && remItem) want = remItem;
        if (!want) {
          const bestRelic = aff
            .filter((i) => i.kind === 'relic' && relicScoreForRun(data, run, i.id) >= 14)
            .sort((a, b) => relicScoreForRun(data, run, b.id) - relicScoreForRun(data, run, a.id))[0];
          if (bestRelic) want = bestRelic;
        }
        if (!want && remItem && basicCount >= 5 && run.gold >= remItem.price + (run.act === 1 ? 50 : 15)) {
          want = remItem;
        }
        if (!want && run.potions.length < run.potionSlots && (run.act >= 2 || run.nodeIndex >= 8 || run.hp < run.maxHp * 0.65)) {
          const potScore = (id: string) => {
            const d: any = data.potions.get(id);
            if (!d) return 0;
            const rBonus = d.rarity === 'rare' ? 6 : d.rarity === 'uncommon' ? 3 : 1;
            const useful = (d.effects ?? []).some((e: any) => ['heal', 'block', 'gain_energy', 'draw', 'apply_status', 'damage', 'summon'].includes(e.op));
            return useful ? rBonus : 0;
          };
          const bestPot = aff.filter((i) => i.kind === 'potion' && potScore(i.id) > 0).sort((a, b) => potScore(b.id) - potScore(a.id))[0];
          if (bestPot) want = bestPot;
        }
        if (!want && run.deck.length < 24) {
          const bestCard = aff
            .filter((i) => i.kind === 'card' && cardValueForRun(data, run, i.id) >= (i.onSale ? 9 : 12))
            .sort((a, b) => cardValueForRun(data, run, b.id) - cardValueForRun(data, run, a.id))[0];
          if (bestCard) want = bestCard;
        }
        if (!want) break;
        const r = buyFromShop(data, run, want, rng);
        if (!r.ok) break;
        botResolveRemoval(data, run);
        chooseRelicChoice(data, run, rng);
        log(`  商店：${r.msg}`);
      }
      advanceNode(data, run);
      continue;
    }

    if (run.phase === 'treasure') {
      advanceNode(data, run);
      continue;
    }

    advanceNode(data, run);
  }

  if (pending) { trace.push({ ...pending, hpAfter: run.hp }); pending = null; }

  return {
    cleared: run.phase === 'victory',
    act: run.act,
    floorsCleared: run.floorsCleared,
    diedAtAct: run.phase === 'defeat' ? run.act : null,
    finalDeckSize: run.deck.length,
    finalHp: run.hp,
    maxHp: run.maxHp,
    relics: run.relics.length,
    gold: run.gold,
    battlesWon: run.battlesWon,
    hpAtBoss,
    trace,
    finalDeck: [...run.deck],
    finalRelics: [...run.relics],
  };
}
