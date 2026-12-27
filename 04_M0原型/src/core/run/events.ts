// 奇遇事件筛选、抉择执行、事件战斗结算与局内 run 效果执行器

import type { GameData, RelicDef } from '../types.ts';
import type { Rng } from '../rng.ts';
import {
  type RunState, type RunPhase, type EventDef, type EventOption,
  removableIndexes, canUpgradeCard, gainGold, cardLabel,
} from './state.ts';
import {
  upgradeRandomCards, addRelic, upgradeStarterRelics, pickRelicFromPool,
  grantRandomRelic, grantRelicFromAncientGroups,
} from './relics.ts';
import {
  addCardToRunDeck, cardPoolOf, rollCardPool, queueCardRewards, grantPotion,
} from './rewards.ts';

export function eventsForAct(data: GameData, act: number): EventDef[] {
  const all = (data.events ?? []) as EventDef[];
  return all.filter((e) => e.act === act);
}

/** 事件选项是否可用（代价付得起） */
export function canAfford(run: RunState, opt: EventOption): boolean {
  if (!opt.cost) return true;
  if (opt.cost.gold !== undefined && run.gold < opt.cost.gold) return false;
  if (opt.cost.hp !== undefined && run.hp <= opt.cost.hp) return false;
  if (opt.cost.remove_card !== undefined && run.deck.length <= opt.cost.remove_card) return false;
  return true;
}

/** 执行事件选项，返回结果文案与成败标记 */
export function applyEventOption(
  data: GameData, run: RunState, opt: EventOption, rng: Rng,
): { text: string; success: boolean } {
  if (opt.cost) {
    if (opt.cost.gold) run.gold -= opt.cost.gold;
    if (opt.cost.hp) run.hp = Math.max(1, run.hp - opt.cost.hp);
    if (opt.cost.max_hp) { run.maxHp = Math.max(10, run.maxHp - opt.cost.max_hp); run.hp = Math.min(run.hp, run.maxHp); }
  }
  const rolledSuccess = opt.chance === undefined ? null : rng.chance(opt.chance);
  const effects = rolledSuccess === false ? (opt.failEffects ?? []) : opt.effects;
  const notes = applyRunEffects(data, run, effects, rng);
  const branchNote = notes.find((n) => n.startsWith('成功（') || n.startsWith('失败（'));
  const success = rolledSuccess !== null
    ? rolledSuccess
    : branchNote ? branchNote.startsWith('成功') : true;
  const baseRes = opt.zh_result || '';
  const redundantNote = (n: string): boolean => {
    if (!baseRes) return false;
    const mHeal = n.match(/^回复 (\d+) 生命$/);
    if (mHeal && (baseRes.includes(`回复 ${mHeal[1]} 点生命`) || baseRes.includes(`回复 ${mHeal[1]} 生命`))) return true;
    const mLose = n.match(/^失去 (\d+) 生命$/);
    if (mLose && (baseRes.includes(`失去 ${mLose[1]} 点生命`) || baseRes.includes(`失去 ${mLose[1]} 生命`))) return true;
    const mGold = n.match(/^\+(\d+) 金币$/);
    if (mGold && baseRes.includes(`获得 ${mGold[1]} 金币`)) return true;
    const mMaxHp = n.match(/^最大生命 ([+-]\d+)$/);
    if (mMaxHp) {
      const val = Number(mMaxHp[1]);
      if (val > 0 && (baseRes.includes(`最大生命 +${val}`) || baseRes.includes(`获得 ${val} 点最大生命`))) return true;
      if (val < 0 && (baseRes.includes(`最大生命 ${val}`) || baseRes.includes(`失去 ${-val} 点最大生命`))) return true;
    }
    const mUp = n.match(/^随机升级了 (\d+) 张卡$/);
    if (mUp && (baseRes.includes('随机升级') || (mUp[1] === '1' && baseRes.includes('升级一张牌')))) return true;
    return false;
  };
  const filteredNotes = notes.filter((n) => !redundantNote(n));
  const text = baseRes + (filteredNotes.length ? `（${filteredNotes.join('、')}）` : '');
  run.log.push(`事件：${opt.zh} → ${success ? '成功' : '失败'}${notes.length ? '：' + notes.join('、') : ''}`);
  if (opt.battle) {
    run.pendingEventBattle = { ...opt.battle, text };
    run.phase = 'battle';
    run.log.push(`事件战斗：${opt.zh}（敌人：${opt.battle.enemyIds.join('、')}）`);
  }
  return { text, success };
}

/** 事件战斗结束后的结算 */
export function resolveEventBattle(
  data: GameData, run: RunState, rng: Rng, victory: boolean,
): string {
  const eb = run.pendingEventBattle;
  if (!eb) return '';
  run.pendingEventBattle = null;
  const effects = victory ? (eb.onWin ?? []) : (eb.onLose ?? []);
  const notes = effects.length ? applyRunEffects(data, run, effects, rng) : [];
  run.log.push(`事件战斗${victory ? '胜利' : '失败'}${notes.length ? '：' + notes.join('、') : ''}`);
  if (!victory && effects.length && run.hp > 0) {
    run.phase = 'event_result' as RunPhase;
    return `战斗失败：${notes.join('、')}`;
  }
  run.phase = (victory ? 'event_result' : 'defeat') as RunPhase;
  const baseText = eb.text ?? '';
  return notes.length ? `${baseText}${baseText ? '（' : ''}${notes.join('、')}${baseText ? '）' : ''}` : baseText;
}

/** 执行「局内」效果（作用于卡组/金币/生命/遗物） */
export function applyRunEffects(
  data: GameData, run: RunState, effects: { op: string; [k: string]: unknown }[], rng: Rng,
): string[] {
  const notes: string[] = [];
  for (const e of effects) {
    const amount = (e.amount as number) ?? 0;
    switch (e.op) {
      case 'heal': {
        const before = run.hp;
        run.hp = Math.min(run.maxHp, run.hp + amount);
        if (run.hp > before) notes.push(`回复 ${run.hp - before} 生命`);
        break;
      }
      case 'lose_hp':
        run.hp = Math.max(1, run.hp - amount);
        notes.push(`失去 ${amount} 生命`);
        break;
      case 'max_hp':
        run.maxHp = Math.max(1, run.maxHp + amount);
        if (amount > 0) run.hp += amount;
        run.hp = Math.min(run.hp, run.maxHp);
        notes.push(`最大生命 ${amount >= 0 ? '+' : ''}${amount}`);
        break;
      case 'gain_gold': {
        const got = gainGold(data, run, amount);
        notes.push(got > 0 ? `+${got} 金币` : '未能获得金币');
        break;
      }
      case 'grant_specific_relic': {
        const id = String(e.relic_id ?? '');
        const relic = data.relics.get(id);
        if (!relic) { notes.push('指定遗物不存在'); break; }
        addRelic(data, run, rng, relic, { force: true });
        notes.push(`获得遗物「${relic.zh}」`);
        break;
      }
      case 'enchant_choose': {
        const filter = (e.filter as string | undefined) ?? undefined;
        const avail = run.deck.filter((id) => !filter || data.cards.get(id)?.type === filter).length;
        if (avail <= 0) { notes.push('没有符合条件的牌可附魔'); break; }
        run.pendingChoice = {
          kind: 'enchant',
          count: Math.min(avail, Math.max(1, (e.count as number) ?? 1)),
          filter,
          enchantType: String(e.enchant_type ?? 'sharp'),
          enchantValue: (e.value as number) ?? 2,
        };
        notes.push('请选择一张牌附魔');
        break;
      }
      case 'transform_to_card': {
        const cardId = String(e.card_id ?? '');
        const def = data.cards.get(cardId);
        if (!def) { notes.push('指定牌不存在'); break; }
        const onlyBasic = e.scope === 'basic';
        const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
          if (!onlyBasic) return true;
          return data.cards.get(id)?.rarity === 'basic';
        });
        if (!targets.length) { notes.push('没有可变化的牌'); break; }
        const pick = targets[rng.int(0, targets.length - 1)]!;
        const oldId = run.deck[pick.i]!;
        run.deck[pick.i] = cardId;
        const up = run.upgraded.indexOf(oldId);
        if (up >= 0) run.upgraded[up] = cardId;
        run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
        notes.push(`变化：${cardLabel(data, oldId)} → ${cardLabel(data, cardId)}`);
        break;
      }
      case 'add_specific_card': {
        const ids = (e.card_ids as string[] | undefined) ?? [];
        const n = (e.count as number) ?? 1;
        for (let i = 0; i < n && ids.length; i++) {
          const id = ids[rng.int(0, ids.length - 1)]!;
          addCardToRunDeck(data, run, id);
          notes.push(`获得「${cardLabel(data, id)}」`);
        }
        break;
      }
      case 'add_random_card': {
        const rarity = (e.rarity as string) ?? 'common';
        const type = e.type as string | undefined;
        const n = Math.max(1, (e.count as number) ?? 1);
        for (let i = 0; i < n; i++) {
          const pool = cardPoolOf(data, run, rollCardPool(data, run, rng)).filter(
            (c) => c.rarity === rarity && (!type || c.type === type),
          );
          if (!pool.length) break;
          const pick = rng.pick(pool);
          addCardToRunDeck(data, run, pick.id);
          notes.push(`获得「${pick.zh}」`);
        }
        break;
      }
      case 'add_card': {
        const id = e.card_id as string;
        if (id) {
          addCardToRunDeck(data, run, id);
          if (run.pendingChoice?.kind === 'remove') {
            run.pendingChoice.excludeIds = [...(run.pendingChoice.excludeIds ?? []), id];
          }
          notes.push(`获得「${cardLabel(data, id)}」`);
        }
        break;
      }
      case 'potion_slots':
        run.potionSlots += amount;
        notes.push(`药水槽 +${amount}`);
        break;
      case 'grant_potion': {
        const n = Math.max(1, (e.count as number) ?? 1);
        for (let i = 0; i < n; i++) {
          const p = grantPotion(data, run, rng, e.rarity as string | undefined);
          if (!p) notes.push('药水槽已满，未能拾取');
          else if (run.pendingPotion && run.potions.length >= run.potionSlots) notes.push(`药水槽已满，待选择是否用「${p.zh}」替换`);
          else notes.push(`获得药水「${p.zh}」`);
        }
        break;
      }
      case 'grant_relic': {
        const n = Math.max(1, (e.count as number) ?? 1);
        const want = e.rarity as string | undefined;
        for (let i = 0; i < n; i++) {
          let relic: RelicDef | null = null;
          if (e.ancient_groups) {
            relic = grantRelicFromAncientGroups(data, run, rng, e.ancient_groups as string[]);
          } else if (e.pool === 'event' && (!want || want === 'random')) {
            relic = pickRelicFromPool(data, run, rng, 'event');
          } else {
            relic = grantRandomRelic(data, run, rng, want);
          }
          if (relic) notes.push(`获得遗物「${relic.zh}」`);
        }
        break;
      }
      case 'remove_card': {
        const want = (e.count as number) ?? 1;
        const filter = e.filter as string | undefined;
        const candidates = removableIndexes(data, run, filter);
        if (!candidates.length) { notes.push('没有符合条件的牌可删'); break; }
        if (e.mode === 'choose') {
          const n = Math.min(want, candidates.length);
          if (run.pendingChoice) {
            run.pendingChoice.count += n;
            if (!filter) delete run.pendingChoice.filter;
          } else {
            run.pendingChoice = { kind: 'remove', count: n, ...(filter ? { filter } : {}) };
          }
          notes.push(`待选择要删除的 ${n} 张牌`);
          break;
        }
        const curses = run.deck.filter((id) => data.cards.get(id)?.type === 'curse');
        const strikes = run.deck.filter((id) => data.cards.get(id)?.tags?.includes('strike'));
        const target = curses[0] ?? strikes[0];
        if (target) {
          run.deck.splice(run.deck.indexOf(target), 1);
          notes.push(`移除「${cardLabel(data, target)}」`);
        }
        break;
      }
      case 'upgrade_card': {
        const ups = upgradeRandomCards(data, run, rng, (e.count as number) ?? 1);
        run.lastUpgraded = ups;
        notes.push(ups.length ? `随机升级了 ${ups.length} 张卡` : '没有可升级的卡');
        break;
      }
      case 'remove_cards': {
        const want = Math.max(1, (e.count as number) ?? 1);
        const filter = e.filter as string | undefined;
        const candidates = removableIndexes(data, run, filter);
        if (!candidates.length) { notes.push('没有符合条件的牌可删'); break; }
        const n = Math.min(want, candidates.length);
        if (run.pendingChoice) run.pendingChoice.count += n;
        else run.pendingChoice = { kind: 'remove', count: n, ...(filter ? { filter } : {}) };
        notes.push(`待选择要删除的 ${n} 张牌`);
        break;
      }
      case 'transform_cards': {
        const n = Math.max(1, (e.count as number) ?? 1);
        const ownedMinions = new Set(run.deck.filter((id) => data.cards.get(id)?.type === 'minion'));
        const pool = [...data.cards.values()].filter(
          (c) => c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse' && c.class !== 'special'
            && (c.class === run.classId || c.class === 'neutral' || c.class === 'minion')
            && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod'
            && !(c.type === 'minion' && ownedMinions.has(c.id)),
        );
        const candidates = run.deck
          .map((id, i) => ({ id, i }))
          .filter(({ id }) => !data.cards.get(id)?.flags?.cannot_remove);
        if (!pool.length || !candidates.length) break;
        for (let i = 0; i < n && candidates.length && pool.length; i++) {
          const picked = candidates.splice(rng.int(0, candidates.length - 1), 1)[0]!;
          const oldId = run.deck[picked.i]!;
          const newCard = rng.pick(pool);
          const newId = newCard.id;
          if (newCard.type === 'minion') {
            const ci = pool.indexOf(newCard);
            if (ci >= 0) pool.splice(ci, 1);
          }
          run.deck[picked.i] = newId;
          run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: newId }];
          const up = run.upgraded.indexOf(oldId);
          if (up >= 0) {
            if (canUpgradeCard(data, run, newId)) run.upgraded[up] = newId;
            else run.upgraded.splice(up, 1);
          }
          notes.push(`变化：${cardLabel(data, oldId)} → ${cardLabel(data, newId)}`);
        }
        break;
      }
      case 'upgrade_random_cards': {
        const ups = upgradeRandomCards(data, run, rng, (e.count as number) ?? 1);
        run.lastUpgraded = ups;
        notes.push(ups.length ? `随机升级了 ${ups.length} 张卡` : '没有可升级的卡');
        break;
      }
      case 'add_random_curse': {
        const curses = [...data.cards.values()].filter((c) => c.type === 'curse');
        if (!curses.length) break;
        const n = Math.max(1, (e.count as number) ?? 1);
        for (let i = 0; i < n; i++) {
          const pick = rng.pick(curses);
          addCardToRunDeck(data, run, pick.id);
          notes.push(`获得诅咒「${pick.zh}」`);
        }
        break;
      }
      case 'grant_specific_potion': {
        const id = String(e.potion_id ?? '');
        const def = data.potions.get(id);
        if (!def) break;
        if (runPassives(data, run).no_potion) { notes.push('添水：无法获得药水'); break; }
        if (run.potions.length >= run.potionSlots) { notes.push('药水槽已满，未能拾取'); break; }
        run.potions.push(id);
        notes.push(`获得药水「${def.zh}」`);
        break;
      }
      case 'heal_pct_max': {
        const amt = Math.ceil((run.maxHp * Number(e.pct ?? 50)) / 100);
        run.hp = Math.min(run.maxHp, run.hp + amt);
        notes.push(`回复 ${amt} 点生命`);
        break;
      }
      case 'clear_gold': {
        const g = run.gold;
        run.gold = 0;
        notes.push(`失去 ${g} 金币`);
        break;
      }
      case 'card_reward_pick': {
        const kinds = (e.kinds as string[] | undefined) ?? [String(e.kind ?? 'any')];
        queueCardRewards(
          data, run, rng, kinds,
          (e.title as string | undefined) ?? undefined,
          typeof e.choices === 'number' ? e.choices : 3,
          e.class_only === true,
        );
        notes.push(`获得 ${kinds.length} 次卡牌奖励待选择`);
        break;
      }
      case 'upgrade_starter_relics': {
        const replaced = upgradeStarterRelics(run);
        if (replaced) notes.push(`${replaced} 件初始遗物被替换为先古版本`);
        else notes.push('没有可替换的初始遗物');
        break;
      }
      case 'grant_fake_relic': {
        const pool = [...data.relics.values()].filter((r) => /_fake$/.test(r.id) && !run.relics.includes(r.id));
        if (!pool.length) { notes.push('假遗物已经卖光了'); break; }
        const pick = rng.pick(pool);
        addRelic(data, run, rng, pick, { force: true });
        notes.push(`获得假遗物「${pick.zh}」`);
        break;
      }
      case 'duplicate_card': {
        const want = Math.max(1, (e.count as number) ?? 1);
        if (e.mode === 'choose') {
          if (run.pendingChoice && run.pendingChoice.kind === 'duplicate') run.pendingChoice.count += want;
          else run.pendingChoice = { kind: 'duplicate', count: want };
          notes.push(`待选择要复制的 ${want} 张牌`);
          break;
        }
        const strike = run.deck.find((id) => data.cards.get(id)?.tags?.includes('strike'));
        if (strike) { addCardToRunDeck(data, run, strike); notes.push('复制了一张卡'); }
        break;
      }
      case 'discover': {
        const pool = cardPoolOf(data, run, rollCardPool(data, run, rng));
        if (pool.length) {
          const pick = rng.pick(pool);
          addCardToRunDeck(data, run, pick.id);
          notes.push(`发现「${pick.zh}」`);
        }
        break;
      }
      case 'next_combat_start_damage': {
        const dmg = (e.amount as number) ?? 0;
        run.pendingBattleStartDamage = (run.pendingBattleStartDamage ?? 0) + dmg;
        notes.push(`下一场战斗开始时将先受 ${dmg} 点伤害`);
        break;
      }
      case 'chance': {
        const pct = (e.pct as number) ?? 50;
        const ok = rng.int(1, 100) <= pct;
        const branch = (ok ? (e.then as { op: string; [k: string]: unknown }[]) : (e.else as { op: string; [k: string]: unknown }[])) ?? [];
        const sub = applyRunEffects(data, run, branch, rng);
        notes.push(`${ok ? '成功' : '失败'}（${pct}%）：${sub.length ? sub.join('、') : '无额外效果'}`);
        break;
      }
      default:
        notes.push(`（未处理的局内效果 ${e.op}）`);
    }
  }
  return notes;
}
