// 卡池筛选、战后奖励、药水管理与休息点操作

import type { GameData, CardDef, PotionDef } from '../types.ts';
import type { Rng } from '../rng.ts';
import { countDeckRaces } from '../races.ts';
import {
  type RunState,
  canUpgradeCard, canRemoveCard, runPassives, cardLabel,
} from './state.ts';
import { applyRelicOutOfCombat, grantRandomRelic } from './relics.ts';
import { applyRunEffects } from './events.ts';

/** 判断卡组里是否已存在「绝对唯一」（魔神）卡牌 */
export function hasAbsoluteUniqueInDeck(data: GameData, deckIds: readonly string[]): boolean {
  return deckIds.some((id) => {
    const d = data.cards.get(id);
    return !!d && (d.keywords?.includes('absolute_unique') || d.race === 'demongod');
  });
}

/** 取某个池子（'class' | 'minion'）里的可发放卡牌（普通随从与魔神均整局唯一去重） */
export function cardPoolOf(
  data: GameData, run: RunState, which: 'class' | 'minion', includeNeutral = false,
): CardDef[] {
  const kaleido = run.relics.includes('relic_kaleidoscope');
  const hasUnique = hasAbsoluteUniqueInDeck(data, run.deck);
  const ownedMinions = new Set(run.deck.filter((id) => data.cards.get(id)?.type === 'minion'));
  return [...data.cards.values()].filter((c) => {
    if (c.rarity === 'basic' || c.type === 'status' || c.type === 'curse' || c.class === 'special') return false;
    if (which === 'minion') {
      if (c.class !== 'minion') return false;
      if (ownedMinions.has(c.id)) return false;
      if (hasUnique && (c.keywords?.includes('absolute_unique') || c.race === 'demongod')) return false;
      return true;
    }
    if (kaleido) return c.class !== 'minion' && c.class !== 'neutral';
    if (c.class === run.classId) return true;
    return includeNeutral && c.class === 'neutral';
  });
}

/** 掷一次「这张卡从哪个池子来」 */
export function rollCardPool(data: GameData, run: RunState, rng: Rng): 'class' | 'minion' {
  if (!cardPoolOf(data, run, 'minion').length) return 'class';
  const pct = (data.balance.card_pools as { minion_percent?: number } | undefined)?.minion_percent ?? 20;
  if (pct <= 0) return 'class';
  if (pct >= 100) return 'minion';
  return rng.int(1, 100) <= pct ? 'minion' : 'class';
}

/** 按稀有度偏移机制抽取卡牌奖励候选（前 3 格职业 + 第 4 格随从） */
export function rollCardChoices(
  data: GameData, run: RunState, rng: Rng, source: 'normal' | 'elite' | 'boss',
): string[] {
  const table = data.balance.card_rewards.by_source as Record<string, Record<string, number>>;
  const weights = table[source === 'normal' ? 'normal_combat' : source === 'elite' ? 'elite_combat' : 'boss'] ?? table.normal_combat;
  const ro = (data.balance.card_rewards?.rare_offset ?? {}) as Record<string, any>;
  const startMinus = (ro.start_minus as number) ?? 5;
  const perReward = (ro.per_reward_plus as number) ?? 1;
  const maxPlus = (ro.max_plus as number) ?? 40;
  if (typeof run.rareOffset !== 'number') run.rareOffset = -startMinus;
  const ab = (data.balance.card_rewards?.act_bonus ?? {}) as Record<string, number>;
  const fromAct = (ab.from_act as number) ?? 2;
  const levelGain = Math.max(0, ((run.act ?? 1) - fromAct + 1));
  const actRare = levelGain * ((ab.rare_per_act as number) ?? 2);
  const actUncommon = levelGain * ((ab.uncommon_per_act as number) ?? 10);
  const baseRare = weights.rare ?? 0;
  const baseUncommon = weights.uncommon ?? 0;
  const modRare = source === 'boss' ? 1 : Math.max(0.1, 1 + Number(run.mods?.rare_card_pct ?? 0));
  const effRare = source === 'boss'
    ? 100
    : Math.max(0, Math.min(100, Math.round((baseRare + run.rareOffset + actRare) * modRare)));
  const effUncommon = source === 'boss' ? 0 : Math.max(0, Math.min(100, baseUncommon + actUncommon));
  const effWeights: Record<string, number> = source === 'boss'
    ? { rare: 100 }
    : { ...weights, rare: effRare, uncommon: effUncommon };
  if (source !== 'boss' && weights.common !== undefined) {
    const delta = (effRare - baseRare) + (effUncommon - baseUncommon);
    effWeights.common = Math.max(0, weights.common - delta);
  }
  const includeNeutral = run.relics.includes('relic_dingy_rug');
  const out: string[] = [];
  let guard = 0;
  while (out.length < 3 && guard++ < 40) {
    const pool = cardPoolOf(data, run, 'class', includeNeutral);
    const rarity = rng.weighted(effWeights);
    const bucket = pool.filter((c) => c.rarity === rarity);
    const from = bucket.length ? bucket : pool;
    if (!from.length) break;
    const pick = rng.pick(from);
    if (!out.includes(pick.id)) out.push(pick.id);
  }
  {
    const minions = cardPoolOf(data, run, 'minion').filter((c) => !out.includes(c.id));
    if (minions.length) {
      const deckRaces = countDeckRaces(data, run.deck);
      const cp = (data.balance.card_pools ?? {}) as Record<string, number>;
      const affBonus = cp.race_affinity_bonus ?? 0.45;
      const affCap = cp.race_affinity_cap ?? 3;
      const pickMinionWeighted = (pool: CardDef[]): CardDef => {
        if (pool.length <= 1 || affBonus <= 0) return rng.pick(pool);
        const w = pool.map((c) => {
          if (!c.race || c.race === 'demongod') return 1;
          const cnt = Math.min(affCap, deckRaces[c.race] ?? 0);
          return 1 + cnt * affBonus;
        });
        const total = w.reduce((a, b) => a + b, 0);
        let r = rng.next() * total;
        for (let i = 0; i < pool.length; i++) {
          r -= w[i]!;
          if (r <= 0) return pool[i]!;
        }
        return pool[pool.length - 1]!;
      };
      const rarity = rng.weighted(effWeights);
      const bucket = minions.filter((c) => c.rarity === rarity);
      if (rarity === 'rare' && bucket.length) {
        const nonDg = bucket.filter((c) => c.race !== 'demongod');
        const dg = bucket.filter((c) => c.race === 'demongod');
        const pickFrom = (nonDg.length && dg.length)
          ? (rng.int(1, 100) <= 30 ? dg : nonDg)
          : (nonDg.length ? nonDg : dg);
        out.push(pickMinionWeighted(pickFrom.length ? pickFrom : minions).id);
      } else {
        out.push(pickMinionWeighted(bucket.length ? bucket : minions).id);
      }
    }
  }
  const gotRare = out.slice(0, 3).some((id) => data.cards.get(id)?.rarity === 'rare');
  run.rareOffset = gotRare ? -startMinus : Math.min(maxPlus, run.rareOffset + perReward);
  return out;
}

/** 往卡组加一张卡 —— 统一入口 */
export function addCardToRunDeck(data: GameData, run: RunState, cardId: string): boolean {
  const def = data.cards.get(cardId);
  if (!def) return false;
  const isUnique = def.keywords?.includes('absolute_unique') || def.race === 'demongod';
  if (isUnique && hasAbsoluteUniqueInDeck(data, run.deck)) {
    run.log.push(`「${def.zh}」为绝对唯一卡牌，卡组中已拥有魔神`);
    return false;
  }
  if (def.type === 'minion' && run.deck.includes(cardId)) {
    run.log.push(`随从「${def.zh}」已存在，卡组内同名随从限 1 张`);
    return false;
  }
  run.deck.push(cardId);
  run.lastCardGained = cardId;
  const egg = def.type === 'attack' ? 'relic_molten_egg'
    : def.type === 'skill' ? 'relic_toxic_egg'
      : def.type === 'power' ? 'relic_frozen_egg' : null;
  if (egg && run.relics.includes(egg) && canUpgradeCard(data, run, cardId)) {
    run.upgraded.push(cardId);
    (run as { __lastAddedUpgraded?: boolean }).__lastAddedUpgraded = true;
    run.log.push(`遗物「${data.relics.get(egg)?.zh ?? egg}」：获得的${def.type === 'attack' ? '攻击' : def.type === 'skill' ? '技能' : '能力'}牌已升级`);
  }
  run.cardAddedCount = (run.cardAddedCount ?? 0) + 1;
  if (Number(runPassives(data, run).card_added_copy ?? 0) > 0 && run.deck.length < 200
    && def.type !== 'minion'
    && !def.keywords?.includes('absolute_unique') && def.race !== 'demongod') {
    run.deck.push(cardId);
    if (egg && run.relics.includes(egg) && canUpgradeCard(data, run, cardId)) run.upgraded.push(cardId);
    run.cardAddedCount = (run.cardAddedCount ?? 0) + 1;
    run.log.push(`遗物「宾邦」：额外加入 1 张「${cardLabel(data, cardId)}」`);
  }
  applyRelicOutOfCombat(data, run, 'card_added');
  return true;
}

/** 战后三选一：把选中的卡加入卡组 */
export function takeReward(data: GameData, run: RunState, cardId: string | null): void {
  if (cardId) {
    addCardToRunDeck(data, run, cardId);
    const eggUpgraded = (run as { __lastAddedUpgraded?: boolean }).__lastAddedUpgraded === true;
    if (run.flags?.rewardUpgrade && !eggUpgraded && canUpgradeCard(data, run, cardId)) {
      run.upgraded.push(cardId);
      run.log.push(`奖励卡已升级：${cardLabel(data, cardId)}`);
    }
    const rewardEnchant = run.flags?.rewardEnchant as string | undefined;
    const firstGlam = run.flags?.glamFirstReward === true;
    if (rewardEnchant || firstGlam) {
      run.enchants = run.enchants ?? [];
      run.enchants.push({ id: cardId, type: 'glam', value: 1 });
      if (firstGlam) run.flags!.glamFirstReward = false;
      run.log.push(`奖励卡附魔「华彩」：${cardLabel(data, cardId)}`);
    }
    (run as { __lastAddedUpgraded?: boolean }).__lastAddedUpgraded = false;
    run.log.push(`卡组 +1（现 ${run.deck.length} 张）`);
  }
  run.rewardChoices = [];
  if (run.flags) run.flags.rewardUpgrade = false;
}

/** 万宝囊用：只从本职业金卡池抽 N 张不重复候选 */
export function rollRareChoice(data: GameData, run: RunState, rng: Rng, count = 3): string[] {
  const want = Math.max(1, count);
  const picked: string[] = [];
  const seen = new Set<string>();
  for (let guard = 0; picked.length < want && guard < want * 8; guard++) {
    const bag = cardPoolOf(data, run, 'class')
      .filter((c) => c.rarity === 'rare' && c.class === run.classId && !seen.has(c.id));
    if (!bag.length) continue;
    const c = rng.pick(bag);
    seen.add(c.id);
    picked.push(c.id);
  }
  return picked;
}

/** 万宝囊三选一结算 */
export function takeRareChoice(data: GameData, run: RunState, cardId: string | null): void {
  if (cardId) {
    addCardToRunDeck(data, run, cardId);
    run.log.push(`万宝囊：卡组 +1（现 ${run.deck.length} 张）`);
  }
  run.pendingRareChoice = [];
}

/** 生成一组挂起卡牌奖励候选 */
export function rollCardRewardChoices(
  data: GameData, run: RunState, rng: Rng, kind = 'any', count = 3, classOnly = false, noMinion = false,
): string[] {
  let pool: CardDef[];
  if (classOnly) {
    pool = [...data.cards.values()].filter(
      (c) => c.class === run.classId && c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse'
        && (kind === 'any' || c.rarity === kind),
    );
  } else if (kind === 'colorless') {
    pool = cardPoolOf(data, run, 'class', true).filter((c) => c.class === 'neutral');
  } else if (kind === 'any') {
    pool = cardPoolOf(data, run, rollCardPool(data, run, rng));
  } else {
    pool = cardPoolOf(data, run, rollCardPool(data, run, rng)).filter((c) => c.rarity === kind);
  }
  if (noMinion) pool = pool.filter((c) => c.type !== 'minion');
  if (!pool.length) pool = cardPoolOf(data, run, 'class').filter((c) => !noMinion || c.type !== 'minion');
  const out: string[] = [];
  for (let i = 0; i < count && pool.length; i++) {
    const avail = pool.filter((c) => !out.includes(c.id));
    let pick = rng.pick(avail.length ? avail : pool);
    const rarePct = run.mods.rare_card_pct ?? 0;
    if (rarePct < 0 && pick.rarity === 'rare' && rng.int(1, 100) <= Math.round(-rarePct * 100)) {
      const commons = pool.filter((c) => c.rarity === 'common' && !out.includes(c.id));
      if (commons.length) pick = rng.pick(commons);
    }
    if (!out.includes(pick.id)) out.push(pick.id);
  }
  return out;
}

/** 把卡牌奖励挂起到队列 */
export function queueCardRewards(
  data: GameData, run: RunState, rng: Rng, kinds: string | string[] = 'any', title?: string, choices = 3, classOnly = false, noMinion = false,
): void {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  run.pendingCardRewards = run.pendingCardRewards ?? [];
  for (const k of list) {
    run.pendingCardRewards.push({
      choices: rollCardRewardChoices(data, run, rng, k, Math.max(2, choices), classOnly, noMinion),
      ...(title ? { title } : {}),
    });
  }
}

export function takeCardRewardPick(data: GameData, run: RunState, cardId: string): boolean {
  const q = run.pendingCardRewards;
  if (!q?.length) return false;
  const group = q[0]!;
  if (!group.choices.includes(cardId)) return false;
  addCardToRunDeck(data, run, cardId);
  q.shift();
  if (!q.length) run.pendingCardRewards = [];
  return true;
}

export function takePackChoice(data: GameData, run: RunState, index: number): string[] {
  const pk = run.pendingPacks;
  if (!pk) return [];
  const i = Math.max(0, Math.min(index, pk.packs.length - 1));
  const pack = [...(pk.packs[i] ?? [])];
  for (const id of pack) addCardToRunDeck(data, run, id);
  run.pendingPacks = null;
  if (pack.length) run.log.push(`卷轴箱：整包加入 ${pack.length} 张牌（现 ${run.deck.length} 张）`);
  return pack;
}

export function pendingCardRewardCount(run: RunState): number {
  return (run.pendingCardRewards ?? []).length;
}

/** 佩尔之翼：献祭本次卡牌奖励（每次点击只献祭一组，并清除未消费的升级标记） */
export function sacrificeReward(data: GameData, run: RunState, rng: Rng): boolean {
  if (!run.relics.includes('relic_paels_wing')) return false;
  if (!run.rewardChoices.length && !(run.pendingCardRewards?.length)) return false;
  if (run.rewardChoices.length) run.rewardChoices = [];
  else if (run.pendingCardRewards?.length) run.pendingCardRewards.shift();
  run.flags = run.flags ?? {};
  run.flags.rewardUpgrade = false;
  const n = Number(run.flags.paelsWing ?? 0) + 1;
  if (n >= 2) {
    run.flags.paelsWing = 0;
    const r = grantRandomRelic(data, run, rng);
    if (r) run.log.push(`佩尔之翼：献祭 2 次，获得遗物「${r.zh}」`);
  } else {
    run.flags.paelsWing = n;
    run.log.push('佩尔之翼：献祭 1 次（再献祭 1 次获得遗物）');
  }
  return true;
}

/** 浮木：重掷本次战斗的卡牌奖励 */
export function rerollReward(data: GameData, run: RunState, rng: Rng): boolean {
  const left = Number(run.flags?.driftwoodRerolls ?? 0);
  if (left <= 0) return false;
  run.flags!.driftwoodRerolls = left - 1;
  const type = run.currentType;
  run.rewardChoices = rollCardChoices(
    data, run, rng, type === 'boss' ? 'boss' : type === 'elite' ? 'elite' : 'normal',
  );
  run.log.push('浮木：重掷卡牌奖励');
  return true;
}

// ─────────────── 药水 ───────────────
export function rollPotionRarity(data: GameData, rng: Rng, bonus = 0): 'common' | 'uncommon' | 'rare' {
  const w = (data.balance.potions?.rarity_weights ?? { common: 65, uncommon: 25, rare: 10 }) as Record<string, number>;
  const common = w.common ?? 65;
  const uncommon = w.uncommon ?? 25;
  const rare = (w.rare ?? 10) + bonus;
  let roll = rng.int(1, common + uncommon + rare);
  if ((roll -= common) <= 0) return 'common';
  if ((roll -= uncommon) <= 0) return 'uncommon';
  return 'rare';
}

export function rollPotionDef(data: GameData, run: RunState, rng: Rng, rarity?: string): PotionDef | null {
  if (runPassives(data, run).no_potion) return null;
  const r = rarity && rarity !== 'random' ? rarity : rollPotionRarity(data, rng);
  const pool = [...data.potions.values()].filter((p) => p.rarity === r);
  if (!pool.length) return null;
  return rng.pick(pool);
}

export function addPotionById(data: GameData, run: RunState, potionId: string): boolean {
  const p = data.potions.get(potionId);
  if (!p) return false;
  if (runPassives(data, run).no_potion) return false;
  if (run.potions.length >= run.potionSlots) {
    run.pendingPotion = { id: potionId };
    return true;
  }
  run.potions.push(potionId);
  run.log.push(`获得药水「${p.zh}」（${run.potions.length}/${run.potionSlots}）`);
  return true;
}

export function grantPotion(data: GameData, run: RunState, rng: Rng, rarity?: string): PotionDef | null {
  if (runPassives(data, run).no_potion) {
    run.log.push('添水：无法获得药水');
    return null;
  }
  const r = rarity && rarity !== 'random' ? rarity : rollPotionRarity(data, rng);
  const pool = [...data.potions.values()].filter((p) => p.rarity === r);
  if (!pool.length) return null;
  const p = rng.pick(pool);
  if (run.potions.length >= run.potionSlots) {
    run.pendingPotion = { id: p.id };
    run.log.push(`药水槽已满：待决定是否用「${p.zh}」替换现有药水`);
    return p;
  }
  run.potions.push(p.id);
  return p;
}

export function resolvePotionReplace(data: GameData, run: RunState, discardId: string | null): boolean {
  const pending = run.pendingPotion;
  if (!pending) return false;
  run.pendingPotion = null;
  const newDef = data.potions.get(pending.id);
  if (!discardId) {
    run.log.push(`丢弃药水「${newDef?.zh ?? pending.id}」`);
    return true;
  }
  const idx = run.potions.indexOf(discardId);
  if (idx >= 0) run.potions.splice(idx, 1);
  run.potions.push(pending.id);
  run.log.push(`用「${newDef?.zh ?? pending.id}」替换了旧药水`);
  if ((run.pendingPotions?.length ?? 0) > 0) {
    const nextId = run.pendingPotions!.shift()!;
    run.pendingPotion = { id: nextId };
  }
  return true;
}

export function usePotionOutOfCombat(data: GameData, run: RunState, rng: Rng, potionId: string): boolean {
  const idx = run.potions.indexOf(potionId);
  if (idx < 0) return false;
  const def = data.potions.get(potionId);
  if (!def) return false;
  const allowed = ((data.balance.potions?.usable_out_of_combat ?? []) as string[]).includes(potionId);
  if (!def.out_of_combat || !allowed) return false;
  const notes = applyRunEffects(data, run, def.effects, rng);
  run.potions.splice(idx, 1);
  run.log.push(`使用药水「${def.zh}」${notes.length ? '：' + notes.join('、') : ''}`);
  return true;
}

export function discardPotion(run: RunState, potionId: string): boolean {
  const idx = run.potions.indexOf(potionId);
  if (idx < 0) return false;
  run.potions.splice(idx, 1);
  return true;
}

// ─────────────── 休息点 ───────────────
export function restHeal(data: GameData, run: RunState): number {
  let bonus = Number(runPassives(data, run).rest_heal_bonus ?? 0);
  if (run.relics.includes('relic_eternal_feather')) bonus += Math.floor(run.deck.length / 5) * 3;
  const heal = Math.max(0, Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100) * (1 + (run.mods.rest_heal_pct ?? 0)))) + bonus;
  const before = run.hp;
  run.hp = Math.min(run.maxHp, run.hp + heal);
  run.log.push(`休息：回复 ${run.hp - before} 点生命（${run.hp}/${run.maxHp}）`);
  run.flags = run.flags ?? {};
  run.flags.restedLastNode = true;
  if (run.relics.includes('relic_girya')) {
    const cur = Number(run.flags.giryaStrength ?? 0);
    if (cur < 3) {
      run.flags.giryaStrength = cur + 1;
      run.log.push(`壶铃：累计力量 +1（${cur + 1}/3）`);
    }
  }
  applyRelicOutOfCombat(data, run, 'rest');
  return run.hp - before;
}

/** 单卡静态价值（用于机器人与自动升级优先级判断） */
export function cardValueOf(data: GameData, id: string): number {
  const def = data.cards.get(id);
  if (!def) return -1;
  let v = 0;
  const walk = (fx: { op: string; [k: string]: unknown }[]) => {
    for (const e of fx) {
      switch (e.op) {
        case 'damage':
          v += ((e.amount as number) ?? 0) * ((e.times as number) ?? 1) * (e.target === 'all_enemies' ? 1.7 : 1);
          break;
        case 'damage_random_range':
          v += ((((e.min as number) ?? 0) + ((e.max as number) ?? 0)) / 2) * ((e.times as number) ?? 1);
          break;
        case 'damage_from_block':
          v += 8 * ((e.multiplier as number) ?? 1) * (e.target === 'all_enemies' ? 1.7 : 1);
          break;
        case 'damage_per_block': v += ((e.amount as number) ?? 0) * 3; break;
        case 'damage_from_status': v += 5 * ((e.multiplier as number) ?? 1); break;
        case 'damage_per_status': v += ((e.amount as number) ?? 0) * 3; break;
        case 'damage_per_summon': v += ((e.amount as number) ?? 0) * 4; break;
        case 'damage_from_curse_count': v += ((e.multiplier as number) ?? 0) * 3; break;
        case 'exhaust_hand_deal_damage': v += (((e.damage_per_card ?? e.amount) as number) ?? 0) * 2; break;
        case 'block': v += ((e.amount as number) ?? 0) * 0.8; break;
        case 'block_at_least': v += ((e.amount as number) ?? 0) * 0.8; break;
        case 'block_from_hp_lost': v += 6; break;
        case 'block_from_stat': v += 6; break;
        case 'block_per_unused_energy': v += ((e.amount as number) ?? 0) * 2; break;
        case 'double_block': v += 10; break;
        case 'apply_status': v += ((e.stacks as number) ?? 0) * 3.5; break;
        case 'double_status': v += ((e.stacks as number) ?? 0) * 2; break;
        case 'remove_status': v += 4; break;
        case 'cleanse': v += 6; break;
        case 'draw': v += ((e.count as number) ?? 0) * 5; break;
        case 'gain_energy': v += ((e.amount as number) ?? 0) * 8; break;
        case 'summon': v += 12 * ((e.count as number) ?? 1); break;
        case 'summon_random': v += 8; break;
        case 'summons_act_now': v += 8; break;
        case 'heal_summons': v += 4; break;
        case 'buff_summons': v += 6; break;
        case 'sacrifice_summon': v += 8; break;
        case 'heal': v += ((e.amount as number) ?? 0) * 1.5; break;
        case 'heal_pct_hp_lost': v += 6; break;
        case 'max_hp': v += ((e.amount as number) ?? 0) * 2; break;
        case 'add_card':
        case 'add_random_card': v += 5 * ((e.count as number) ?? 1); break;
        case 'copy_card_in_hand': v += 6; break;
        case 'upgrade_card': v += 8; break;
        case 'discover': v += 8; break;
        case 'discard': v += 3; break;
        case 'reclaim': v += 5; break;
        case 'cost_zero_if_only_card':
        case 'cost_reduction_if_no_summons': v += 4; break;
        case 'lose_hp': v -= ((e.amount as number) ?? 0) * 2; break;
        case 'lose_half_current_hp': v -= 10; break;
        case 'on_kill':
        case 'repeat':
        case 'scale':
        case 'conditional':
          walk(((e.effects ?? e.then) as { op: string }[]) ?? []);
          break;
        default: v += 2;
      }
    }
  };
  walk(def.effects as { op: string }[]);
  const cost = def.cost === 'X' ? 2 : (def.cost as number);
  v -= cost * 2;
  if (def.rarity === 'rare') v += 4;
  if (def.rarity === 'uncommon') v += 2;
  return v;
}

export function restUpgrade(data: GameData, run: RunState): boolean {
  const candidates = [...new Set(run.deck)].filter((id) => canUpgradeCard(data, run, id));
  if (!candidates.length) return false;
  run.pendingChoice = { kind: 'upgrade', count: 1 };
  return true;
}

export function restRefuelCandle(run: RunState): boolean {
  if (!run.relics.includes('relic_pumpkin_candle')) return false;
  if (!run.flags?.pumpkinExpired) return false;
  run.flags.pumpkinExpired = false;
  run.flags.pumpkinCandleBattles = 5;
  run.log.push('南瓜蜡烛：添火完成，重新照亮 5 场战斗');
  return true;
}

export function restCook(data: GameData, run: RunState): boolean {
  if (!run.relics.includes('relic_meat_cleaver')) return false;
  if (run.deck.filter((id) => canRemoveCard(data, id)).length < 2) return false;
  run.flags = run.flags ?? {};
  run.flags.cookRemaining = 2;
  run.pendingChoice = { kind: 'remove', count: 2 };
  run.log.push('切肉刀：请选择 2 张要烹饪（删除）的牌');
  return true;
}
