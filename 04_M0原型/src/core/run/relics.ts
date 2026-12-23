// 局外遗物效果执行、获取、先古池抽取与升级逻辑

import type { GameData, RelicDef } from '../types.ts';
import { Rng } from '../rng.ts';
import {
  type RunState,
  canUpgradeCard, canRemoveCard, runPassives, gainGold, cardLabel,
} from './state.ts';
import {
  addCardToRunDeck, cardPoolOf, rollRareChoice, queueCardRewards,
  rollCardRewardChoices, rollPotionDef, grantPotion,
} from './rewards.ts';

/** 局外条件判定 */
function runConditionOk(data: GameData, run: RunState, cond: Record<string, any> | undefined): boolean {
  if (!cond?.type) return true;
  switch (cond.type) {
    case 'hp_below_pct':
      return run.hp * 100 <= run.maxHp * (cond.value ?? 50);
    case 'hp_at_least_pct':
      return run.hp * 100 >= run.maxHp * (cond.value ?? 50);
    case 'enemy_is_elite':
      return run.currentType === 'elite';
    case 'enemy_is_elite_or_boss':
      return run.currentType === 'elite' || run.currentType === 'boss';
    case 'enemy_is_boss':
      return run.currentType === 'boss';
    case 'enemy_is_normal':
      return run.currentType === 'battle';
    case 'battle_count_mod':
      return run.battlesWon > 0 && run.battlesWon % (cond.value ?? 1) === 0;
    case 'elite_count_mod':
      return run.elitesWon > 0 && run.elitesWon % (cond.value ?? 1) === 0;
    case 'floor_mod':
      return run.floorsCleared > 0 && run.floorsCleared % (cond.value ?? 1) === 0;
    case 'act_at_least':
      return run.act >= (cond.value ?? 1);
    case 'act_number':
      return run.act === (cond.value ?? 1);
    case 'no_damage_taken':
      return run.flags?.lastBattleTookDamage !== true;
    case 'all':
      return ((cond.of as Record<string, any>[] | undefined) ?? []).every((c) => runConditionOk(data, run, c));
    case 'any':
      return ((cond.of as Record<string, any>[] | undefined) ?? []).some((c) => runConditionOk(data, run, c));
    case 'has_relic':
      return run.relics.includes(String(cond.id ?? ''));
    case 'gold_at_least':
      return run.gold >= (cond.value ?? 0);
    default:
      return true;
  }
}

/** 执行一条「局外」遗物效果 */
export function applyRelicRunEffect(
  data: GameData, run: RunState, rng: Rng, e: { op: string; [k: string]: unknown }, relic: RelicDef,
): boolean {
  const num = (k: string, dflt = 0): number => (typeof e[k] === 'number' ? (e[k] as number) : dflt);
  switch (e.op) {
    case 'heal': {
      const before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + num('amount'));
      if (run.hp > before) run.log.push(`遗物「${relic.zh}」回复 ${run.hp - before} 点生命`);
      return run.hp > before;
    }
    case 'gain_gold': {
      const gained = gainGold(data, run, num('amount'));
      if (gained > 0) run.log.push(`遗物「${relic.zh}」获得 ${gained} 金币`);
      return gained > 0;
    }
    case 'max_hp': {
      const a = num('amount');
      run.maxHp += a;
      if (a > 0) run.hp += a;
      run.hp = Math.min(run.hp, run.maxHp);
      run.log.push(`遗物「${relic.zh}」最大生命 ${a >= 0 ? '+' : ''}${a}`);
      return true;
    }
    case 'lose_hp': {
      const a = num('amount');
      run.hp = Math.max(1, run.hp - a);
      run.log.push(`遗物「${relic.zh}」失去 ${a} 点生命`);
      return true;
    }
    case 'heal_pct': {
      const pct = num('pct', 10);
      const before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + Math.ceil(run.maxHp * pct / 100));
      run.log.push(`遗物「${relic.zh}」回复 ${run.hp - before} 点生命（${pct}%）`);
      return run.hp > before;
    }
    case 'potion_slots': {
      const a = num('amount', 1);
      run.potionSlots += a;
      run.log.push(`药水栏 +${a}（现 ${run.potionSlots} 个）`);
      return true;
    }
    case 'grant_potion': {
      const n = Math.max(1, num('count', 1));
      let got = 0;
      for (let i = 0; i < n; i++) {
        const p = rollPotionDef(data, run, rng, e.rarity as string | undefined);
        if (p) {
          got++;
          if (run.potions.length < run.potionSlots) {
            run.potions.push(p.id);
            run.log.push(`遗物「${relic.zh}」获得药水「${p.zh}」`);
          } else {
            if (!run.pendingPotion) run.pendingPotion = { id: p.id };
            else { run.pendingPotions = run.pendingPotions ?? []; run.pendingPotions.push(p.id); }
            run.log.push(`遗物「${relic.zh}」：药水栏已满，待替换「${p.zh}」`);
          }
        }
      }
      return got > 0;
    }
    case 'grant_specific_potion': {
      const id = String(e.potion_id ?? '');
      const def = data.potions.get(id);
      if (!def) return false;
      if (runPassives(data, run).no_potion) {
        run.log.push('添水：无法获得药水');
        return false;
      }
      if (run.potions.length >= run.potionSlots) return false;
      run.potions.push(id);
      run.log.push(`遗物「${relic.zh}」获得药水「${def.zh}」`);
      return true;
    }
    case 'fill_potions': {
      let got = 0;
      while (run.potions.length < run.potionSlots) {
        if (!grantPotion(data, run, rng)) break;
        got++;
      }
      if (got) run.log.push(`遗物「${relic.zh}」填入了 ${got} 瓶随机药水`);
      return got > 0;
    }
    case 'grant_relic': {
      const n = Math.max(1, num('count', 1));
      let got = 0;
      for (let i = 0; i < n; i++) {
        const r = e.ancient_groups
          ? grantRelicFromAncientGroups(data, run, rng, e.ancient_groups as string[])
          : grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (r) { got++; run.log.push(`遗物「${relic.zh}」额外获得遗物「${r.zh}」`); }
      }
      return got > 0;
    }
    case 'grant_wax_relics': {
      const n = Math.max(1, num('count', 4));
      run.flags = run.flags ?? {};
      const wax = (run.flags.waxRelicIds as string[] | undefined) ?? [];
      let got = 0;
      for (let i = 0; i < n; i++) {
        const r = grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (r) { got++; wax.push(r.id); run.log.push(`遗物「${relic.zh}」：蜡制遗物「${r.zh}」`); }
      }
      run.flags.waxRelicIds = wax;
      return got > 0;
    }
    case 'add_random_curse': {
      const curses = [...data.cards.values()].filter((c) => c.type === 'curse');
      if (!curses.length) return false;
      const n = Math.max(1, num('count', 1));
      for (let i = 0; i < n; i++) {
        const pick = rng.pick(curses);
        addCardToRunDeck(data, run, pick.id);
        run.lastGainedCards = [...(run.lastGainedCards ?? []), pick.id];
        run.log.push(`遗物「${relic.zh}」：加入诅咒「${pick.zh}」`);
      }
      return true;
    }
    case 'add_card': {
      let id = String(e.card_id ?? '');
      if (!id && (e.basic_attack || e.basic_defense)) {
        const tag = e.basic_attack ? 'strike' : 'defense';
        const pick = [...data.cards.values()].find(
          (c) => c.class === run.classId && c.rarity === 'basic' && c.tags?.includes(tag),
        );
        if (pick) id = pick.id;
      }
      if (!id) return false;
      const ok = addCardToRunDeck(data, run, id);
      if (ok) {
        run.lastGainedCards = [...(run.lastGainedCards ?? []), id];
        run.log.push(`遗物「${relic.zh}」：加入「${cardLabel(data, id)}」`);
      }
      return ok;
    }
    case 'add_random_card': {
      const n = num('count', 1);
      const rarity = String(e.rarity ?? 'common');
      const type = e.type as string | undefined;
      const pool = cardPoolOf(data, run, 'class').filter(
        (c) => c.rarity === rarity && (!type || c.type === type),
      );
      if (!pool.length) return false;
      for (let i = 0; i < n; i++) {
        const pick = rng.pick(pool);
        addCardToRunDeck(data, run, pick.id);
        run.lastGainedCards = [...(run.lastGainedCards ?? []), pick.id];
        run.log.push(`遗物「${relic.zh}」：随机加入「${pick.zh}」`);
      }
      return true;
    }
    case 'add_specific_card': {
      const ids = (e.card_ids as string[] | undefined) ?? [];
      if (!ids.length) return false;
      const n = num('count', 1);
      for (let i = 0; i < n; i++) {
        const id = ids[rng.int(0, ids.length - 1)]!;
        addCardToRunDeck(data, run, id);
        run.lastGainedCards = [...(run.lastGainedCards ?? []), id];
        run.log.push(`遗物「${relic.zh}」：加入「${cardLabel(data, id)}」`);
      }
      return true;
    }
    case 'upgrade_random_cards': {
      const cardType = typeof e.card_type === 'string' ? e.card_type : undefined;
      const ups = upgradeRandomCards(data, run, rng, num('count', 1), cardType);
      run.lastUpgraded = ups;
      if (ups.length) run.log.push(`遗物「${relic.zh}」随机升级 ${ups.length} 张卡`);
      return ups.length > 0;
    }
    case 'enchant_random': {
      const n = Math.max(1, num('count', 1));
      const ENCHANT_TYPES = ['sharp', 'nimble', 'swift', 'glam', 'replay', 'slither', 'perfect_fit', 'vigorous', 'steady'];
      const typeKey = ENCHANT_TYPES.includes(String(e.enchant)) ? String(e.enchant)
        : (ENCHANT_TYPES.includes(String(e.type)) ? String(e.type) : 'nimble');
      const type = typeKey as 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady';
      const value = num('value', 2);
      const scope = (e.card_type ?? e.scope) as string | undefined;
      const enchants = (run.enchants = run.enchants ?? []);
      const ids = [...new Set(run.deck)].filter((id) => {
        const d = data.cards.get(id);
        if (!d) return false;
        if (scope && scope !== 'any') return d.type === scope;
        return true;
      });
      let got = 0;
      for (let i = 0; i < n && ids.length; i++) {
        const avail = ids.filter((id) => {
          const total = run.deck.filter((x) => x === id).length;
          const done = enchants.filter((x) => x.id === id).length;
          return done < total;
        });
        if (!avail.length) break;
        const id = rng.pick(avail);
        enchants.push({ id, type, value });
        got++;
        run.log.push(`遗物「${relic.zh}」：「${cardLabel(data, id)}」获得附魔「${type === 'sharp' ? '锋利' : type === 'swift' ? '迅捷' : '伶俐'} ${value}」`);
      }
      return got > 0;
    }
    case 'grant_specific_relic': {
      const id = String(e.relic_id ?? '');
      const target = data.relics.get(id);
      if (!target) return false;
      addRelic(data, run, rng, target, { force: true });
      run.log.push(`获得遗物「${target.zh}」`);
      return true;
    }
    case 'enchant_choose': {
      const filter = (e.filter as string | undefined) ?? undefined;
      const avail = run.deck.filter((id) => !filter || data.cards.get(id)?.type === filter).length;
      if (avail <= 0) { run.log.push(`遗物「${relic.zh}」：没有符合条件的牌可附魔`); return false; }
      run.pendingChoice = {
        kind: 'enchant',
        count: Math.min(avail, Math.max(1, num('count', 1))),
        filter,
        enchantType: String(e.enchant_type ?? 'sharp'),
        enchantValue: num('value', 2),
      };
      return true;
    }
    case 'transform_to_card': {
      const cardId = String(e.card_id ?? '');
      const def = data.cards.get(cardId);
      if (!def) return false;
      const onlyBasic = e.scope === 'basic';
      const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
        if (!onlyBasic) return true;
        return data.cards.get(id)?.rarity === 'basic';
      });
      if (!targets.length) return false;
      const pick = targets[rng.int(0, targets.length - 1)]!;
      const oldId = run.deck[pick.i]!;
      run.deck[pick.i] = cardId;
      const up = run.upgraded.indexOf(oldId);
      if (up >= 0) run.upgraded[up] = cardId;
      run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
      return true;
    }
    case 'upgrade_starter_relics': {
      const replaced = upgradeStarterRelics(run);
      if (replaced) run.log.push(`欧洛巴斯之触：${replaced} 件初始遗物被替换为先古版本`);
      else run.log.push('没有可替换的初始遗物');
      return replaced > 0;
    }
    case 'future_rewards_enchant': {
      run.flags = run.flags ?? {};
      run.flags.rewardEnchant = String(e.type ?? 'glam');
      run.log.push(`之后的卡牌奖励将附魔「${run.flags.rewardEnchant}」`);
      return true;
    }
    case 'glam_first_reward': {
      run.flags = run.flags ?? {};
      run.flags.glamFirstReward = true;
      return true;
    }
    case 'clear_gold': {
      const before = run.gold;
      run.gold = 0;
      run.log.push(`遗物「${relic.zh}」：失去全部金币（${before}）`);
      return before > 0;
    }
    case 'upgrade_cards_with_tag': {
      const tag = String(e.tag ?? 'strike');
      const n = Math.max(1, num('count', 1));
      const ups: string[] = [];
      for (let i = 0; i < n; i++) {
        const candidates = [...new Set(run.deck)].filter(
          (id) => data.cards.get(id)?.tags?.includes(tag) && canUpgradeCard(data, run, id),
        );
        if (!candidates.length) break;
        const pick = rng.pick(candidates);
        run.upgraded.push(pick);
        ups.push(pick);
      }
      run.lastUpgraded = [...(run.lastUpgraded ?? []), ...ups];
      if (ups.length) run.log.push(`遗物「${relic.zh}」升级 ${ups.length} 张带「${tag}」的牌`);
      return ups.length > 0;
    }
    case 'duplicate_card': {
      const avail = run.deck.filter((id) => {
        const d = data.cards.get(id);
        return !!d && d.type !== 'minion' && !d.keywords?.includes('absolute_unique') && d.race !== 'demongod';
      }).length;
      if (avail <= 0) return false;
      run.pendingChoice = { kind: 'duplicate', count: Math.min(avail, Math.max(1, num('count', 1))) };
      run.log.push(`遗物「${relic.zh}」：请选择要复制的牌`);
      return true;
    }
    case 'upgrade_card_choose': {
      const avail = run.deck.filter((id) => canUpgradeCard(data, run, id)).length;
      if (avail <= 0) { run.log.push(`遗物「${relic.zh}」：没有可升级的牌`); return false; }
      run.pendingChoice = { kind: 'upgrade', count: Math.min(avail, Math.max(1, num('count', 1))) };
      run.log.push(`遗物「${relic.zh}」：请选择要升级的牌`);
      return true;
    }
    case 'remove_cards': {
      const avail = run.deck.filter((id) => canRemoveCard(data, id)).length;
      if (avail <= 0) { run.log.push(`遗物「${relic.zh}」：没有可移除的牌`); return false; }
      const n = Math.min(avail, Math.max(1, num('count', 1)));
      run.pendingChoice = { kind: 'remove', count: n, source: relic.id === 'relic_paels_tooth' ? 'paels_tooth' : undefined };
      run.log.push(`遗物「${relic.zh}」：请选择要移除的 ${n} 张牌`);
      return true;
    }
    case 'transform_cards': {
      const n = num('count', 1);
      const onlyBasic = e.scope === 'basic';
      const ownedMinions = new Set(run.deck.filter((id) => data.cards.get(id)?.type === 'minion'));
      const candidatePool = [...data.cards.values()].filter(
        (c) => c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse'
          && c.class !== 'special'
          && (c.class === run.classId || c.class === 'neutral' || c.class === 'minion')
          && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
          && !(c.type === 'minion' && ownedMinions.has(c.id)),
      );
      const targets = run.deck
        .map((id, i) => ({ id, i }))
        .filter(({ id }) => {
          const d = data.cards.get(id);
          if (!d || d.flags?.cannot_remove) return false;
          if (!onlyBasic) return true;
          return d.rarity === 'basic';
        });
      for (let i = 0; i < n && targets.length && candidatePool.length; i++) {
        const pick = targets.splice(rng.int(0, targets.length - 1), 1)[0]!;
        const oldId = run.deck[pick.i]!;
        const newCard = candidatePool[rng.int(0, candidatePool.length - 1)]!;
        const newId = newCard.id;
        if (newCard.type === 'minion') {
          const ci = candidatePool.indexOf(newCard);
          if (ci >= 0) candidatePool.splice(ci, 1);
        }
        const upIdx = run.upgraded.indexOf(oldId);
        if (upIdx >= 0) run.upgraded.splice(upIdx, 1);
        run.deck[pick.i] = newId;
        if (e.upgrade && canUpgradeCard(data, run, newId)) run.upgraded.push(newId);
        run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];
        run.log.push(`变化：${data.cards.get(oldId)?.zh ?? oldId} → ${data.cards.get(newId)?.zh ?? newId}`);
      }
      return true;
    }
    case 'remove_self_relic': {
      const i = run.relics.indexOf(relic.id);
      if (i >= 0) {
        run.relics.splice(i, 1);
        run.log.push(`遗物「${relic.zh}」发生变化`);
        return true;
      }
      return false;
    }
    case 'grant_rare_card_choice': {
      run.pendingRareChoice = rollRareChoice(data, run, rng, num('count', 3));
      return true;
    }
    case 'card_reward_pick': {
      const kinds = (e.kinds as string[] | undefined) ?? [String(e.kind ?? 'any')];
      const choices = typeof e.choices === 'number' ? e.choices : 3;
      queueCardRewards(data, run, rng, kinds, (e.title as string | undefined) ?? undefined, choices, false, true);
      run.log.push(`遗物「${relic.zh}」：获得 ${kinds.length} 次卡牌奖励待选择`);
      return true;
    }
    case 'card_pack_choice': {
      const packs = Math.max(2, num('packs', 2));
      const size = Math.max(1, num('size', 3));
      const classOnly = e.class_only !== false;
      const out: string[][] = [];
      const used = new Set<string>();
      for (let pi = 0; pi < packs; pi++) {
        const packRarity = rng.int(1, 97) <= 60 ? 'common' : 'uncommon';
        const cand = rollCardRewardChoices(data, run, rng, packRarity, size * 3, classOnly).filter((id) => !used.has(id));
        const pack: string[] = [];
        for (const id of cand) {
          if (pack.length >= size) break;
          pack.push(id);
          used.add(id);
        }
        if (pack.length) out.push(pack);
      }
      run.pendingPacks = { packs: out };
      run.log.push(`遗物「${relic.zh}」：待从 ${out.length} 包（每包 ${size} 张）中选 1 包`);
      return true;
    }
    case 'extra_card_reward': {
      run.flags = run.flags ?? {};
      const n = num('count', 2);
      run.flags.extraRewardCount = Number(run.flags.extraRewardCount ?? 0) + n;
      if (e.type) run.flags.extraRewardType = String(e.type);
      if (e.rarity) run.flags.extraRewardRarity = String(e.rarity);
      run.log.push(`遗物「${relic.zh}」：额外 ${n} 张卡牌奖励`);
      return true;
    }
    case 'upgrade_next_reward': {
      run.flags = run.flags ?? {};
      run.flags.rewardUpgrade = true;
      return true;
    }
    case 'gain_energy':
    case 'block':
      return false;
    default:
      run.log.push(`遗物「${relic.zh}」：局外效果 ${e.op} 未处理`);
      return false;
  }
}

/** 局外（跨战斗）遗物触发 */
export function applyRelicOutOfCombat(
  data: GameData, run: RunState, when: string, rngIn?: Rng,
): void {
  const rng = rngIn ?? new Rng(
    (run.seed ^ (run.battlesWon * 7919) ^ (run.floorsCleared * 104729) ^ run.relics.length) >>> 0,
  );
  if (when === 'card_added') {
    const n = run.cardAddedCount ?? 0;
    if (run.relics.includes('relic_book_of_five_rings') && n % 5 === 0) {
      run.hp = Math.min(run.maxHp, run.hp + 20);
      run.log.push('遗物「五轮书」：每加入 5 张牌，回复 20 点生命');
    }
    if (run.relics.includes('relic_lucky_fysh')) {
      gainGold(data, run, 15);
    }
    if (run.relics.includes('relic_darkstone_periapt') && run.lastCardGained && data.cards.get(run.lastCardGained)?.type === 'curse') {
      run.maxHp += 6;
      run.hp += 6;
      run.log.push('遗物「黑石护符」：获得诅咒，最大生命 +6');
    }
    return;
  }
  for (const relicId of run.relics) {
    const relic = data.relics.get(relicId);
    if (!relic) continue;
    if (relicId === 'relic_maw_bank' && run.moneyPouchSpent) continue;
    if (relic.trigger === when && runConditionOk(data, run, relic.condition as Record<string, any> | undefined)) {
      if (relic.once_per_run) {
        run.flags = run.flags ?? {};
        const key = `__onceRelic:${relicId}`;
        if (!run.flags[key]) {
          run.flags[key] = true;
          for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
        }
      } else {
        for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
      }
    }
    for (const ex of relic.extra_triggers ?? []) {
      if (ex.trigger !== when) continue;
      if (!runConditionOk(data, run, ex.condition as Record<string, any> | undefined)) continue;
      for (const e of ex.effects) applyRelicRunEffect(data, run, rng, e, relic);
    }
  }
}

/** 随机升级 N 张尚未升级的卡（可按 cardType 限定 attack/skill/power） */
export function upgradeRandomCards(data: GameData, run: RunState, rng: Rng, count: number, cardType?: string): string[] {
  const names = [...new Set(run.deck)].filter((id) => !cardType || data.cards.get(id)?.type === cardType);
  rng.shuffle(names);
  const want = Math.max(1, count);
  const picked: string[] = [];
  let progressed = true;
  while (picked.length < want && progressed) {
    progressed = false;
    for (const id of names) {
      if (picked.length >= want) break;
      if (!canUpgradeCard(data, run, id)) continue;
      run.upgraded.push(id);
      picked.push(id);
      progressed = true;
    }
  }
  for (const id of picked) run.log.push(`升级「${cardLabel(data, id)}」`);
  return picked;
}

let addRelicDepth = 0;

/** 把一件遗物加入局内状态，并结算拾取效果（递归栈帧隔离每件遗物自身的反馈） */
export function addRelic(data: GameData, run: RunState, rng: Rng, relic: RelicDef, opts?: { force?: boolean }): void {
  if (relic.hidden && !opts?.force) {
    run.log.push(`遗物「${relic.zh}」暂未开放（待核对）`);
    return;
  }
  if (relic.ancient_group && !opts?.force) {
    run.log.push(`先古遗物「${relic.zh}」只能通过先古三选一获得`);
    return;
  }
  run.relics.push(relic.id);
  {
    const extraSlots = (relic as unknown as { extra_potion_slots?: number }).extra_potion_slots;
    if (typeof extraSlots === 'number' && extraSlots > 0) {
      run.potionSlots += extraSlots;
      run.log.push(`药水栏 +${extraSlots}（现 ${run.potionSlots} 个）`);
    }
  }
  const meta = {
    id: relic.id,
    upgraded: [] as string[],
    transformed: [] as { from: string; to: string }[],
    gainedCards: [] as string[],
  };
  run.pendingRelicShow = [...(run.pendingRelicShow ?? []), relic.id];
  run.pendingRelicShowMeta = [...(run.pendingRelicShowMeta ?? []), meta];
  run.lastRelic = relic.id;
  if (relic.id === 'relic_winged_boots') {
    run.flags = run.flags ?? {};
    run.flags.wingedBoots = 3;
  }
  if (relic.id === 'relic_ember_tea') {
    run.flags = run.flags ?? {};
    run.flags.emberTeaBattles = 5;
  }
  if (relic.id === 'relic_pumpkin_candle') {
    run.flags = run.flags ?? {};
    run.flags.pumpkinCandleBattles = 5;
  }
  if (relic.id === 'relic_tea_of_discourtesy') {
    run.flags = run.flags ?? {};
    run.flags.teaDiscourtesy = true;
  }
  if (relic.id === 'relic_bone_tea') {
    run.flags = run.flags ?? {};
    run.flags.boneTea = true;
  }
  if (relic.id === 'relic_silver_crucible') {
    run.flags = run.flags ?? {};
    run.flags.silverCrucibleLeft = 3;
    run.flags.firstChestEmpty = true;
  }
  const prevUpgraded = run.lastUpgraded;
  const prevTransformed = run.lastTransformed;
  const prevGained = run.lastGainedCards;
  run.lastUpgraded = [];
  run.lastTransformed = [];
  run.lastGainedCards = [];
  addRelicDepth++;
  try {
    const isPickup = !relic.trigger || relic.trigger === 'pick_up';
    if (isPickup) {
      for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
    }
    for (const ex of relic.extra_triggers ?? []) {
      if (ex.trigger !== 'pick_up') continue;
      for (const e of ex.effects) applyRelicRunEffect(data, run, rng, e, relic);
    }
    meta.upgraded = [...(run.lastUpgraded ?? [])];
    meta.transformed = [...(run.lastTransformed ?? [])];
    meta.gainedCards = [...(run.lastGainedCards ?? [])];
  } finally {
    addRelicDepth--;
    if (addRelicDepth > 0) {
      run.lastUpgraded = prevUpgraded;
      run.lastTransformed = prevTransformed;
      run.lastGainedCards = prevGained;
    }
  }
}

/** 欧洛巴斯之触：将职业初始遗物替换为先古强化版 */
export function upgradeStarterRelics(run: RunState): number {
  const map: Record<string, string> = {
    basic_sword_manual: 'relic_sword_manual_plus',
    basic_demon_seal: 'relic_demon_seal_plus',
    basic_body_mirror: 'relic_body_mirror_plus',
    basic_alchemy_cauldron: 'relic_alchemy_cauldron_plus',
    basic_talisman_pouch: 'relic_talisman_pouch_plus',
  };
  let replaced = 0;
  run.relics = run.relics.map((id) => {
    const plus = map[id];
    if (!plus) return id;
    replaced++;
    return plus;
  });
  return replaced;
}

/** 按池 + 品质取一件遗物 */
export function pickRelicFromPool(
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
  const want = rarity && rarity !== 'random' ? rarity : undefined;
  if (want && ['common', 'uncommon', 'rare'].includes(want)) {
    return pickRelicFromPool(data, run, rng, 'shared', want);
  }
  const roll = rng.int(1, 10);
  const key = roll <= 6 ? 'common' : roll <= 9 ? 'uncommon' : 'rare';
  return pickRelicFromPool(data, run, rng, 'shared', key)
    ?? pickRelicFromPool(data, run, rng, 'shared');
}

/** 从指定先古组池随机取一件（force 发放） */
export function grantRelicFromAncientGroups(
  data: GameData, run: RunState, rng: Rng, groups: string[],
): RelicDef | null {
  const owned = new Set(run.relics);
  const pool = [...data.relics.values()].filter(
    (r) => r.ancient_group && groups.includes(r.ancient_group) && !owned.has(r.id) && !r.hidden,
  );
  if (!pool.length) return null;
  const relic = rng.pick(pool);
  addRelic(data, run, rng, relic, { force: true });
  return relic;
}

const ANCIENT_BY_ACT: Record<number, string[]> = {
  1: ['neow'],
  2: ['orobas', 'pael', 'tezcatara', 'darv'],
  3: ['nonupeipe', 'tanx', 'vakuu', 'darv'],
};

function ancientGroupFor(_data: GameData, run: RunState, rng: Rng, targetAct = run.act): string {
  run.flags = run.flags ?? {};
  const cached = run.flags.ancientGroup as string | undefined;
  if (cached) {
    const act = Number(run.flags.ancientGroupAct ?? 0);
    if (act === targetAct) return cached;
  }
  const candidates = ANCIENT_BY_ACT[targetAct] ?? ['darv'];
  const group = candidates.length ? rng.pick(candidates) : 'neow';
  run.flags.ancientGroup = group;
  run.flags.ancientGroupAct = targetAct;
  return group;
}

/** 「先古遗物三选一」候选（targetAct：开局传 1=涅奥，1 幕 Boss 传 2，2 幕 Boss 传 3，含达夫 darv 池） */
export function rollRelicChoices(data: GameData, run: RunState, rng: Rng, count = 3, targetAct = run.act): string[] {
  const owned = new Set([...run.relics, ...(run.relicChoices ?? [])]);
  const group = ancientGroupFor(data, run, rng, targetAct);
  const poolOf = (g: string) => [...data.relics.values()].filter(
    (r) => r.ancient_group === g && !owned.has(r.id),
  );
  const picks: string[] = [];
  const take = (list: RelicDef[], n: number) => {
    const bag = [...list];
    for (let i = 0; i < n && bag.length; i++) {
      const pick = bag.splice(rng.int(0, bag.length - 1), 1)[0]!;
      if (!picks.includes(pick.id)) picks.push(pick.id);
    }
  };
  if (group === 'neow') {
    take(poolOf('neow_positive'), 2);
    take(poolOf('neow_curse'), 1);
  } else {
    take(poolOf(group), count);
  }
  if (!picks.length) {
    for (const g of ['darv', 'orobas', 'pael', 'tezcatara', 'nonupeipe', 'tanx', 'vakuu']) {
      take(poolOf(g), count);
      if (picks.length >= count) break;
    }
  }
  return picks;
}

/** 玩家从先古遗物候选里选走一件 */
export function takeRelicChoice(data: GameData, run: RunState, rng: Rng, id: string): boolean {
  if (!run.relicChoices.includes(id)) return false;
  const relic = data.relics.get(id);
  if (!relic) return false;
  addRelic(data, run, rng, relic, { force: true });
  run.relicChoices = [];
  run.log.push(`获得先古遗物「${relic.zh}」`);
  return true;
}
