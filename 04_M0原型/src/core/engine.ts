// 回合状态机：战斗流程、状态触发、召唤物行动、胜负判定
// 阶段顺序（见主大纲 §3.1）：
//   battle_start → player_turn_start → player_action → player_turn_end
//   → summon_phase → enemy_turn → end_of_round → (回到 player_turn_start | 结束)

import type { GameData, BattleState, Combatant, EnemyInstance, SummonInstance } from './types.ts';
import type { Rng } from './rng.ts';
import { getStatus, addStatus, setStatus, drawCards, stateHash, makeSummon, makeCard, checkBattleEnd, cardKeywords, canUpgradeInstance } from './state.ts';
import { applyDamage, gainBlock } from './damage.ts';
import { runEffects, fireRelicTrigger, tryRevive, pendingPickCount, triggerStatuses, spreadPoisonOnDeaths, runRuneAction, processDeathrattles, collectRelicPassives, passiveOf, flushHpLossTriggers, playCardWithoutCost, executeMinionStrike, type EffectContext } from './effects.ts';
import { rollNextMove, executeMove } from './enemyAI.ts';
import { countDeckRaces, minionHasKeyword } from './races.ts';

export interface Tracker {
  unimplemented: Set<string>;
  warnings: string[];
}

export function triggerShieldBreak(
  data: GameData, state: BattleState, rng: Rng, unitName: string,
): number {
  const candidates: { enemy: EnemyInstance; statusId: string; stacks: number }[] = [];
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    for (const [sid, stks] of e.statuses.entries()) {
      if (stks > 0 && data.statuses.get(sid)?.is_debuff === false) {
        candidates.push({ enemy: e, statusId: sid, stacks: stks });
      }
    }
  }
  if (!candidates.length) return 0;
  const pick = rng.pick(candidates);
  const removed = Math.min(2, pick.stacks);
  const left = pick.stacks - removed;
  setStatus(pick.enemy, pick.statusId, left);
  const statusZh = data.statuses.get(pick.statusId)?.zh ?? pick.statusId;
  state.log.push(`「${unitName}」屏蔽：清除了敌方 ${removed} 层「${statusZh}」`);
  return removed;
}

export function newTracker(): Tracker {
  return { unimplemented: new Set(), warnings: [] };
}

function baseCtx(data: GameData, state: BattleState, rng: Rng, self: Combatant, tracker: Tracker): EffectContext {
  return { data, state, rng, self, cardTarget: null, source: 'status', tracker };
}

// ─────────────── 状态触发 ───────────────
// triggerStatuses 已移到 effects.ts（damage.ts / effects.ts 的调用点也要用它，放这里会成环）。
// DOT_STATUS_IDS 随它一起移走。

/** 回合末 DoT 结算（中毒/流血/灼烧等由 statuses.json 的 trigger 定义） */
function resolveDot(ctx: EffectContext, holder: Combatant, timing = 'owner_turn_end'): void {
  for (const [id, stacks] of [...holder.statuses.entries()]) {
    if (stacks <= 0) continue;
    const def = ctx.data.statuses.get(id);
    if (!def?.trigger || def.trigger.on !== timing) continue;
    for (const e of def.trigger.effects) {
      if (e.op === 'lose_hp') {
        let amount = typeof e.amount_from === 'string'
          ? getStatus(holder, (e.amount_from as string).replace('self.', ''))
          : (e.amount as number) ?? 0;
        // 助毒：中毒伤害提高 X%
        if (id === 'poison') {
          const amp = getStatus(ctx.state.player, 'poison_amp');
          if (amp > 0) amount = Math.floor(amount * (1 + amp / 100));
          if (getStatus(ctx.state.player, 'poison_no_decay_double') > 0) amount *= 2;
        }
        if (id === 'burn') {
          amount += getStatus(ctx.state.player, 'burn_amp');
        }
        if (amount > 0) {
          applyDamage(ctx.data, ctx.state, holder, amount, { ignoreBlock: true });
          // 生锈的叹息之盾：敌方单位触发一次中毒后，自身获得对应层数的血量与血量上限
          if (id === 'poison' && holder !== ctx.state.player) {
            for (const u of ctx.state.summons) {
              if (u.hp > 0 && u.defId === 'summon_rusty_shield') {
                u.maxHp += stacks;
                u.hp += stacks;
                ctx.state.log.push(`「生锈的叹息之盾」吸收中毒，生命 +${stacks}`);
              }
            }
          }
        }
      } else if (e.op === 'damage') {
        let amount = typeof e.amount_from === 'string'
          ? getStatus(holder, (e.amount_from as string).replace('self.', ''))
          : (e.amount as number) ?? 0;
        // 灼烧按「每层 2 伤」结算（设定.md），再吃「丹霞炉」的 dot_amp 加成
        if (typeof (e as { multiplier?: number }).multiplier === 'number') amount *= (e as { multiplier: number }).multiplier;
        if (id === 'burn') amount += getStatus(ctx.state.player, 'burn_amp');
        if (id === 'burn' || id === 'poison') {
          const dotAmp = getStatus(ctx.state.player, 'dot_amp');
          if (dotAmp > 0) amount = Math.ceil(amount * (1 + dotAmp / 100));
        }
        if (amount > 0) applyDamage(ctx.data, ctx.state, holder, amount, { ignoreBlock: !!(e as any).ignore_block });
      }
    }
  }
}

/** 状态衰减 */
function decayStatuses(data: GameData, holder: Combatant | SummonInstance, state?: BattleState): void {
  for (const [id, stacks] of [...holder.statuses.entries()]) {
    const def = data.statuses.get(id);
    if (!def) continue;
    // 丹修「三昧真火」：敌人身上的灼烧回合末不衰减
    if (id === 'burn' && state && holder !== state.player && getStatus(state.player, 'burn_no_decay') > 0) {
      continue;
    }
    if (def.decay === 'turn_end_decrement') {
      setStatus(holder, id, stacks - 1);
    } else if (def.decay === 'turn_end_clear') {
      holder.statuses.delete(id);
    }
  }
}

// ─────────────── 战斗开始 ───────────────
export function startBattle(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'battle_start';
  // 遗物常驻被动必须在第 1 回合开始前合并好（能量保留 / 出牌上限 / 抽牌混乱都要用）
  state.relicPassives = collectRelicPassives(data, state.relics);
  // 佩尔的士兵：战斗开始即就绪（第一张获得格挡的牌翻倍）
  if (state.relics.includes('relic_paels_legion')) state.legionReady = true;
  // 幽灵种子：打击与防御获得「虚无」（本场生效；原版是永久改牌组）
  if (passiveOf(state, 'ethereal_basics') === true) {
    for (const c of [...state.drawPile, ...state.discardPile, ...state.hand]) {
      const d = data.cards.get(c.defId);
      if (d?.rarity === 'basic') c.ethereal = true;
    }
  }
  // run 层注入的一次性战斗效果（由 bot.ts / fullRun.ts / template.html 在开战前写入 __run）
  const rr = (state as {
    __run?: { teaDiscourtesy?: boolean; giryaStrength?: number; eliteBuffStrength?: number };
  }).__run;
  if (rr) {
    if (rr.teaDiscourtesy) {
      for (let i = 0; i < 2; i++) state.drawPile.push(makeCard('status_dazed'));
      state.log.push('无礼之茶：洗入 2 张「晕眩」');
    }
    if (rr.giryaStrength) {
      addStatus(state.player, 'strength', rr.giryaStrength);
      state.log.push(`壶铃：累计力量 +${rr.giryaStrength}`);
    }
    if (rr.eliteBuffStrength && state.enemies.some((e) => e.kind === 'elite')) {
      for (const e of state.enemies) addStatus(e, 'strength', rr.eliteBuffStrength);
      state.log.push(`诅咒水壶：本幕精英获得 ${rr.eliteBuffStrength} 点力量`);
    }
  }
  // 种族统计：template.html 会在 createBattle 后覆写 drawPile，所以必须在 startBattle 重算
  if (!(state as { __lockRaceCounts?: boolean }).__lockRaceCounts) {
    const deckIds = [...state.hand, ...state.drawPile, ...state.discardPile].map((c) => c.defId);
    state.raceCounts = countDeckRaces(data, deckIds);
  }
  const rc = state.raceCounts ?? {};
  // 战斗开始种族羁绊（需在 startPlayerTurn 前加状态、后加格挡）
  if ((rc.nature ?? 0) >= 5) {
    addStatus(state.player, 'dexterity', 2);
    if (!state.relicPassives?.no_potion) {
      const pool = [...data.potions.values()];
      if (pool.length) {
        const pick = pool[rng.int(0, pool.length - 1)]!;
        state.potionsGranted = state.potionsGranted ?? [];
        state.potionsGranted.push(pick.id);
      }
    }
    state.log.push('自然羁绊(5)：开场 +2 敏捷并补充 1 瓶药水');
  }
  if ((rc.human ?? 0) >= 2) {
    addStatus(state.player, 'strength', 2);
    state.log.push('人类羁绊(2)：开场 +2 力量');
  }
  if ((rc.demon ?? 0) >= 5) {
    state.player.hp = Math.max(1, state.player.hp - 5);
    addStatus(state.player, 'strength', 4);
    state.log.push('恶魔羁绊(5)：开场失去 5 生命并获得 4 力量');
  }
  // 敌人初始意图
  for (const e of state.enemies) {
    e.nextMoveId = rollNextMove(data, state, e, rng);
  }
  // 玩家第 1 回合（法力、抽牌、格挡清零都在里面）
  startPlayerTurn(data, state, rng, tracker);
  // ★ 遗物「战斗开始」与开场格挡羁绊必须在 startPlayerTurn **之后**触发
  if ((rc.mech ?? 0) >= 2) {
    gainBlock(data, state, 6);
    state.log.push('机械羁绊(2)：开场 +6 格挡');
  }
  if ((rc.dragon ?? 0) >= 5) {
    const idx = state.drawPile.findIndex((c) => data.cards.get(c.defId)?.race === 'dragon');
    if (idx >= 0 && state.hand.length < 10) {
      const [picked] = state.drawPile.splice(idx, 1);
      if (picked) state.hand.push(picked);
      state.log.push('龙族羁绊(5)：从抽牌堆检索 1 张龙族牌加入手牌');
    }
  }
  fireRelicTrigger(baseCtx(data, state, rng, state.player, tracker), 'combat_start');
}

// ─────────────── 玩家回合开始 ───────────────
export function startPlayerTurn(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.turn++;
  state.phase = 'player_turn_start';
  // 回合开始清除：只在「本回合」有效的临时状态（如反震施加的复仇）
  // 例外：「架势」的格挡保留要等下面格挡结算完再清除（它保护的是本次回合开始的格挡）
  for (const id of [...state.player.statuses.keys()]) {
    if (id === 'posture') continue;
    if (data.statuses.get(id)?.decay === 'turn_start_clear') state.player.statuses.delete(id);
  }
  // 佩尔的士兵：休眠结束 → 下一次格挡翻倍就绪
  if ((state.legionSleep ?? 0) > 0) {
    state.legionSleep = (state.legionSleep ?? 0) - 1;
    if (state.legionSleep === 0) state.legionReady = true;
  }
  // 怀旧与种族每回合首次触发标记重置
  state.nostalgiaUsedThisTurn = false;
  state.humanSynergyUsedTurn = false;
  state.elementalDiscountUsedTurn = false;
  if ((state.raceCounts?.nature ?? 0) >= 2 && state.player.hp > 0 && state.player.hp < state.player.maxHp) {
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
    state.log.push('自然羁绊(2)：回合开始回复 2 生命');
  }
  // 禁格挡：回合数递减
  if (getStatus(state.player, 'no_card_block') > 0) {
    setStatus(state.player, 'no_card_block', getStatus(state.player, 'no_card_block') - 1);
  }
  // 熵（Entropy）：每回合开始变化手牌中的 1 张
  if (getStatus(state.player, 'entropy') > 0 && state.hand.length) {
    const idx = rng.int(0, state.hand.length - 1);
    const old = state.hand[idx]!;
    const pool = [...data.cards.values()].filter((c) => c.class !== 'special' && c.rarity !== 'basic'
      && c.type !== 'status' && c.type !== 'curse' && (c.class === state.classId || c.class === 'neutral'));
    if (pool.length) {
      const pick = pool[rng.int(0, pool.length - 1)]!;
      state.hand[idx] = makeCard(pick.id);
      state.log.push('熵：变化了 1 张手牌');
    }
  }
  // 回手（无休手斧 / 流星锤）：下回合开始把牌放回手牌
  if (state.returnToHandNextTurn?.length) {
    for (const id of state.returnToHandNextTurn) state.hand.push(makeCard(id));
    state.log.push('回手：下回合取回了牌');
    state.returnToHandNextTurn = [];
  }
  // 滚石（Rolling Boulder）：每回合开始对所有敌人造成伤害，然后递增 5
  {
    const rb = getStatus(state.player, 'rolling_boulder');
    if (rb > 0) {
      for (const e of [...state.enemies]) {
        if (e.hp > 0) applyDamage(data, state, e, rb, { ignoreBlock: false });
      }
      addStatus(state.player, 'rolling_boulder', 5);
      state.log.push('滚石：对所有敌人造成 ' + rb + ' 点伤害（下次 ' + (rb + 5) + '）');
      checkBattleEnd(state);
    }
  }
  // 乱战（Mayhem）：每回合开始时打出抽牌堆顶部的牌
  if (getStatus(state.player, 'mayhem') > 0 && state.drawPile.length) {
    const card = state.drawPile.pop()!;
    state.log.push('乱战：打出抽牌堆顶部的牌');
    playCardWithoutCost(data, state, rng, card, tracker);
  }
  // 准备时间（Prep Time）：每回合开始获得活力
  const prep = getStatus(state.player, 'prep_time');
  if (prep > 0) addStatus(state.player, 'vigor', prep);
  // 记录「上回合失去的生命」（玩家回合 + 敌人回合的失血都算），供剑修「逆鳞」判断
  state.lostHpLastTurn = state.lostHpThisTurn ?? 0;
  state.lostHpThisTurn = 0;
  // 记录上回合打出的牌数（怀表：上回合 ≤3 张时本回合多抽 3 张）
  state.lastTurnCardsPlayed = state.cardsPlayedThisTurn ?? 0;
  // 记录上回合的攻击牌数（孙子兵法：上回合未出攻击才在下一回合 +1 能量）
  state.lastTurnAttacksPlayed = state.attacksPlayedThisTurn ?? 0;

  // 格挡清空（除拥有「不坏金身」/「架势」）；坚固钳子 / 钻石头冠：最多保留 N 点格挡跨回合
  const posture = getStatus(state.player, 'posture');
  if (getStatus(state.player, 'barricade') <= 0 && posture <= 0) {
    const retain = Number(passiveOf(state, 'block_retain') || 0);
    state.player.block = retain > 0 ? Math.min(state.player.block, retain) : 0;
  }
  // 「架势」只保 1 次：本次回合开始的格挡保留结算后立即消耗掉
  if (posture > 0) setStatus(state.player, 'posture', 0);

  // 法力曲线（炉石式）：第 1 回合 energyStart，每回合 +energyGrowth，上限 energyCap。
  // 原来是无脑 `energyMax`（固定 3 点），改成曲线后高费牌才有存在意义。
  // 注意 state.turn 在上面已经 ++，所以第 1 回合的 turn === 1。
  const ramp = state.energyStart + (state.turn - 1) * state.energyGrowth;
  state.energyMax = Math.min(state.energyCap, ramp);
  // 冰淇淋：上回合没用完的能量继承到本回合（照搬 STS；旧版用遗物 id 特判，现走 passives）
  const keepEnergy = passiveOf(state, 'energy_retain') === true || state.relics.includes('relic_ice_cream');
  const carry = keepEnergy ? (state.carryEnergy ?? 0) : 0;
  state.energy = state.energyMax + getStatus(state.player, 'energy_cap_up') + carry;
  state.carryEnergy = 0;
  // 放松（Relax）：下回合额外能量
  if ((state.nextTurnEnergyBonus ?? 0) > 0) {
    state.energy += state.nextTurnEnergyBonus!;
    state.log.push(`额外能量：+${state.nextTurnEnergyBonus}`);
    state.nextTurnEnergyBonus = 0;
  }
  // 超限（overload）：上回合打出过超限牌，本回合锁定等量能量
  if ((state.overloadNextTurn ?? 0) > 0) {
    const lock = Math.min(state.energy, state.overloadNextTurn ?? 0);
    state.energy -= lock;
    state.overloadNextTurn = 0;
    state.log.push(`超限：本回合锁定 ${lock} 点能量`);
  }
  // 随从每回合被动：圣水采集器（+能量）、混乱的机械工匠（+力量或敏捷）、马克999（有战争机器在场时 +12 格挡）
  const hasWarMachine = state.summons.some((u) => u.hp > 0 && u.defId === 'summon_war_machine');
  const hasAliveElemental = state.summons.some(
    (u) => u.hp > 0 && u.kind === 'minion' && (u.race ?? data.summons.get(u.defId)?.race) === 'elemental',
  );
  if ((state.raceCounts?.elemental ?? 0) >= 2 && hasAliveElemental) {
    state.energy += 1;
    state.log.push('元素羁绊(2)：场上存在元素随从，额外 +1 能量');
  }
  for (const unit of state.summons) {
    if (unit.hp <= 0 || unit.kind !== 'minion') continue;
    const ud = data.summons.get(unit.defId);
    if (!ud) continue;
    if (ud.action.type === 'energy') {
      const amt = ud.action.amount ?? 1;
      state.energy += amt;
      state.log.push(`「${ud.zh}」提供 ${amt} 点能量`);
    } else if (ud.action.type === 'random_buff') {
      const st = rng.int(0, 1) === 0 ? 'strength' : 'dexterity';
      const stacks = ud.action.stacks ?? 1;
      addStatus(state.player, st, stacks);
      state.log.push(`「${ud.zh}」：获得 ${stacks} 层${st === 'strength' ? '力量' : '敏捷'}`);
    } else if (unit.defId === 'summon_mark999' && hasWarMachine) {
      gainBlock(data, state, 12);
      state.log.push('「马克999」与战争机器共鸣：获得 12 点格挡');
    }
    if (minionHasKeyword(data, state, unit, 'shield_break')) {
      triggerShieldBreak(data, state, rng, ud.zh);
    }
    if (ud.on_turn_start?.length) {
      const sCtx: EffectContext & { summonedUid?: number } = {
        data, state, rng, self: state.player, cardTarget: null, source: 'summon', tracker, summonedUid: unit.uid,
      };
      runEffects(sCtx, ud.on_turn_start as never);
    }
  }

  // STS2 状态牌改写资源规则：检查手牌/抽牌堆/弃牌堆里是否有这些状态牌
  const allPileCards = [...state.hand, ...state.drawPile, ...state.discardPile];
  const hasPileCard = (id: string) => allPileCards.some((c) => c.defId === id);
  // 衰朽：每回合获得的能量 -1
  if (hasPileCard('status_waste_away')) state.energy = Math.max(0, state.energy - 1);
  // 心灵腐化：每回合少抽 1 张（在下面 drawCount 里扣）
  state.statusDrawPenalty = hasPileCard('status_mind_rot') ? 1 : 0;
  // 懒惰：每回合最多打出 3 张牌；天鹅绒颈圈等遗物也会设置出牌上限（取更严格者）
  const passiveCardCap = Number(passiveOf(state, 'max_cards_per_turn') || 0);
  const slothCap = hasPileCard('status_sloth') ? 3 : 0;
  state.cardPlayLimit = slothCap > 0 && passiveCardCap > 0 ? Math.min(slothCap, passiveCardCap) : (slothCap || passiveCardCap);

  // 延迟伤害结算（STS2 爆弹）：回合数递减，归零时对全体爆发
  if (state.delayed?.length) {
    const fire: number[] = [];
    for (const d of state.delayed) { d.turns--; if (d.turns <= 0) fire.push(d.amount); }
    state.delayed = state.delayed.filter((d) => d.turns > 0);
    for (const amt of fire) {
      for (const e of state.enemies) {
        if (e.hp > 0) applyDamage(data, state, e, amt, { ignoreBlock: true });
      }
      state.log.push(`延迟伤害爆发：全体 ${amt} 点`);
    }
  }

  // 随从攻击次数重置（符不参与手动攻击）
  for (const s of state.summons) {
    if (s.kind !== 'minion') continue;
    s.hasAttacked = false;
    s.canAttack = true;
  }

  state.cardsPlayedThisTurn = 0;
  state.attacksPlayedThisTurn = 0;
  state.skillsPlayedThisTurn = 0;
  state.powersPlayedThisTurn = 0;
  state.gainedBlockThisTurn = 0;
  // 「本回合免费」的牌恢复原费用（整场免费的牌 costOverride 保留）
  for (const c of state.hand) {
    if (c.freeThisTurn) { c.freeThisTurn = false; c.turnCost = null; }
  }
  // v167：手牌以外的牌堆也清一次 turnCost，防止上次开悟残留
  for (const pile of [state.drawPile, state.discardPile, state.exhaustPile]) {
    for (const c of pile) if (c.turnCost !== null && c.turnCost !== undefined) c.turnCost = null;
  }
  state.relicUsedThisTurn.clear();
  (state as any).__blockBonusUsed = false;
  (state as any).__lastKill = false;

  const ctx = baseCtx(data, state, rng, state.player, tracker);

  // 回合开始触发（能力牌衍生的持续效果）
  triggerStatuses(ctx, state.player, 'owner_turn_start');
  // 遗物：回合开始
  fireRelicTrigger(ctx, 'turn_start');

  // 抽牌（含封锁减抽；STS2 状态牌「心灵腐化」也在这里减抽；大蘑菇每场少抽 2 张）
  const drawPenalty = Number(passiveOf(state, 'draw_per_combat_minus') || 0);
  // 放松（Relax）：上回合的「下回合额外抽牌」
  const bonusDraw = state.nextTurnDrawBonus ?? 0;
  state.nextTurnDrawBonus = 0;
  let drawCount = state.drawPerTurn - getStatus(state.player, 'no_draw') - (state.statusDrawPenalty ?? 0) - drawPenalty + bonusDraw;
  // 低语耳环：第一回合被瓦库接管（近似为跳过第一回合的抽牌与能量）
  if (state.turn === 1 && passiveOf(state, 'first_turn_skip') === true) {
    state.energy = 0;
    drawCount = 0;
    state.log.push('低语耳环：第一回合被瓦库接管');
  }
  // v80：固有（Innate）——战斗开始时必定在起始手牌中：把固有牌移到抽牌堆顶，优先抽出
  if (state.turn === 1) {
    const isInnate = (c: { defId: string; upgraded?: boolean }) => {
      const d = data.cards.get(c.defId);
      if (!d) return false;
      return cardKeywords(d, c.upgraded).includes('innate');
    };
    const innateCards = state.drawPile.filter(isInnate);
    if (innateCards.length) {
      const set = new Set(innateCards);
      state.drawPile = state.drawPile.filter((c) => !set.has(c));
      state.drawPile.push(...innateCards);
      state.log.push(`固有：${innateCards.length} 张固有牌进入起始手牌`);
    }
  }
  drawCards(data, state, Math.max(0, drawCount), rng);
  setStatus(state.player, 'no_draw', 0);
  // 风箱（Bellows）：本场战斗第一次抽到的手牌全部升级（第 1 回合的起手即「第一次抽牌」）
  // 骨茶（Bone Tea）：仅下一场战斗开始时升级初始手牌（run 层一次性标记）
  const boneTea = (state as { __run?: { boneTea?: boolean } }).__run?.boneTea === true;
  if (state.turn === 1 && (state.relics.includes('relic_bellows') || boneTea)) {
    for (const c of state.hand) if (canUpgradeInstance(data, c)) c.upgraded = true;
    state.log.push(boneTea ? '骨茶：初始手牌全部升级' : '风箱：本场初次抽到的手牌全部升级');
  }
  // 算盘的洗牌标记在每回合开始时重置
  (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn = false;
  // 自成型黏土：上回合失去生命 → 本回合开始获得 3 点格挡
  if ((state.nextTurnBlock ?? 0) > 0) {
    gainBlock(data, state, state.nextTurnBlock!);
    state.log.push(`自成型黏土：获得 ${state.nextTurnBlock} 点格挡`);
    state.nextTurnBlock = 0;
  }
  // 鉴宝（appraise）：回合开始提供 1 次免费发现（发现的卡牌带消耗）
  if (!state.pendingCardChoose && state.summons.some((u) => u.hp > 0 && u.kind === 'minion' && minionHasKeyword(data, state, u, 'appraise'))) {
    let pool = [...data.cards.values()].filter(
      (c) => c.class !== 'special' && c.type !== 'curse' && c.type !== 'status'
        && !c.keywords?.includes('absolute_unique') && c.race !== 'demongod',
    );
    const picks: string[] = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const p = rng.pick(pool);
      picks.push(p.id);
      pool = pool.filter((c) => c.id !== p.id);
    }
    if (picks.length) {
      state.pendingCardChoose = { choices: picks, free: true, exhaustOnPlay: true };
      state.log.push(`鉴宝：请从 ${picks.length} 张候选中选择 1 张（免费且消耗）`);
    }
  }

  state.phase = 'player_action';
}

// ─────────────── 玩家回合结束 ───────────────
export function endPlayerTurn(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  // 「抽 N 弃 M」「消耗 N 张手牌」还有待选的牌时不能结束回合，否则玩家的选择被无声吞掉
  if (state.pendingPick) {
    state.log.push(`还有 ${pendingPickCount(state)} 张牌未选择，无法结束回合`);
    return;
  }
  // 「从候选牌里选 1 张」的待办同样不能跳过
  if (state.pendingCardChoose) {
    state.log.push('还有一张候选牌未选择，无法结束回合');
    return;
  }
  // 佩尔之眼（Pael's Eye）：每场战斗第一次「空过回合」（未打出任何牌就结束）时，
  // 消耗所有手牌并立刻获得一个额外回合（不进入敌人回合）。
  if (state.relics.includes('relic_paels_eye') && state.cardsPlayedThisTurn === 0
    && !state.relicCounters.has('__paels_eye')) {
    state.relicCounters.set('__paels_eye', 1);
    const discarded = state.hand.length;
    for (const c of state.hand) state.exhaustPile.push(c);
    state.hand = [];
    state.cardsExhaustedThisCombat = (state.cardsExhaustedThisCombat ?? 0) + discarded;
    fireRelicTrigger(baseCtx(data, state, rng, state.player, tracker), 'on_exhaust');
    state.log.push(`佩尔之眼：空过回合，消耗 ${discarded} 张手牌并获得一个额外回合`);
    startPlayerTurn(data, state, rng, tracker);
    return;
  }
  // 龙涎香（Ambergris）：本回合结束后额外进行一个玩家回合（不进入敌人回合）
  if (state.pendingExtraTurn) {
    state.pendingExtraTurn = false;
    state.log.push('龙涎香：额外回合');
    startPlayerTurn(data, state, rng, tracker);
    return;
  }
  state.phase = 'player_turn_end';
  const ctx = baseCtx(data, state, rng, state.player, tracker);

  // 回合结束：先结算 DoT（含「助毒」等加成），再触发其它「回合结束」能力
  resolveDot(ctx, state.player);
  // DoT 造成的失血也要触发「失去生命」类状态（血溅）
  flushHpLossTriggers(data, state, rng, tracker);
  tryRevive(ctx);   // DoT 也可能打死玩家（不屈战魂）
  triggerStatuses(ctx, state.player, 'owner_turn_end');
  // 遗物：回合结束
  fireRelicTrigger(ctx, 'turn_end');
  // 算盘（The Abacus）：本回合洗过牌 → 获得 6 点格挡
  if (state.relics.includes('relic_the_abacus') && (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn) {
    gainBlock(data, state, 6);
    state.log.push('算盘：本回合洗过牌，获得 6 点格挡');
  }

  // 手牌中的状态牌与诅咒结算
  for (const card of [...state.hand]) {
    const def = data.cards.get(card.defId);
    if (!def) continue;
    for (const e of def.effects) {
      if (e.op === 'turn_end_self_damage') {
        applyDamage(data, state, state.player, (e.amount as number) ?? 0, {});
      } else if (e.op === 'self_damage_if_in_hand_at_turn_end') {
        applyDamage(data, state, state.player, (e.amount as number) ?? 0, { ignoreBlock: true });
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'lose_energy_if_in_hand_at_turn_end') {
        state.energy = Math.max(0, state.energy - ((e.amount as number) ?? 0));
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'discard_self_at_turn_end') {
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'status_if_in_hand_at_turn_end') {
        // 杀戮尖塔「羞耻 / 疑虑」：回合结束时若在手中，获得层减益
        addStatus(state.player, String(e.status), (e.stacks as number) ?? 1);
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      } else if (e.op === 'damage_per_hand_at_turn_end') {
        // 杀戮尖塔「后悔」：回合结束时每张手牌失去等量生命
        const n = state.hand.length * ((e.amount as number) ?? 1);
        applyDamage(data, state, state.player, n, { ignoreBlock: true });
        state.hand.splice(state.hand.indexOf(card), 1);
        state.discardPile.push(card);
      }
    }
    // 虚无（ethereal）：回合结束时若仍在手中，本牌消耗（含音乐盒生成的临时虚无复制品）
    if (cardKeywords(def, card.upgraded).includes('ethereal') || card.ethereal) {
      const idx = state.hand.indexOf(card);
      if (idx >= 0) {
        state.hand.splice(idx, 1);
        state.exhaustPile.push(card);
        state.log.push(`虚无：${def.id} 被消耗`);
      }
    }
  }

  tryRevive(ctx);   // 手牌里的诅咒/状态牌自伤也可能打死玩家

  // 弃手牌（保留带 retain 关键词的；符文金字塔：全部保留）
  const keep: typeof state.hand = [];
  const retainAll = getStatus(state.player, 'retain_hand') > 0 || getStatus(state.player, 'retain_this_turn') > 0;
  let discardedAtTurnEnd = 0;
  for (const card of state.hand) {
    const def = data.cards.get(card.defId);
    if (retainAll || (def && cardKeywords(def, card.upgraded).includes('retain')) || card.retain) {
      // 魔神保留在手中每过 1 回合费用 -1，最低降至 6 费（10 → 6 最多减 4 点）
      if (def?.race === 'demongod' && (card.retainCostDiscount ?? 0) < 4) {
        card.retainCostDiscount = (card.retainCostDiscount ?? 0) + 1;
        state.log.push(`保留：${def.zh} 费用 -1（当前 ${Math.max(6, Number(def.cost) - card.retainCostDiscount)} 费）`);
      }
      // 养剑流：保留成长（伤害/格挡/减费 + 全局养剑诀）
      if (def?.flags?.retain_grow_dmg) {
        const inc = card.upgraded && def.flags.retain_grow_dmg_up ? Number(def.flags.retain_grow_dmg_up) : Number(def.flags.retain_grow_dmg);
        card.retainDamageBonus = (card.retainDamageBonus ?? 0) + inc;
      }
      if (def?.flags?.retain_grow_blk) {
        const inc = card.upgraded && def.flags.retain_grow_blk_up ? Number(def.flags.retain_grow_blk_up) : Number(def.flags.retain_grow_blk);
        card.retainBlockBonus = (card.retainBlockBonus ?? 0) + inc;
      }
      if (def?.flags?.retain_grow_cost) {
        card.retainCostDiscount = (card.retainCostDiscount ?? 0) + 1;
      }
      const rgp = getStatus(state.player, 'retain_grow_power');
      if (rgp > 0) {
        card.retainDamageBonus = (card.retainDamageBonus ?? 0) + rgp;
        card.retainBlockBonus = (card.retainBlockBonus ?? 0) + rgp;
      }
      keep.push(card);
    } else { state.discardPile.push(card); discardedAtTurnEnd++; }
  }
  state.hand = keep;
  // 弃牌类遗物（铜钹：弃牌时造成伤害 / 结实绷带：弃牌时获得格挡）：
  // 回合结束时被弃掉的手牌也算「弃牌」，按弃掉的张数逐张触发。
  for (let i = 0; i < discardedAtTurnEnd; i++) fireRelicTrigger(ctx, 'on_discard');

  // 永恒铠甲（Plating）：回合结束获得格挡并递减
  const plating = getStatus(state.player, 'plating');
  if (plating > 0) {
    gainBlock(data, state, plating);
    setStatus(state.player, 'plating', plating - 1);
    state.log.push(`覆甲：获得 ${plating} 点格挡（剩余 ${plating - 1} 层）`);
  }
  // 坚固钳子 / 钻石头冠：**回合结束时**就最多保留 N 点格挡（不是等下一回合开始才截断，
  // 否则敌人回合期间仍按高格挡吃伤害，等于白送一回合防御）。
  if (getStatus(state.player, 'barricade') <= 0 && getStatus(state.player, 'posture') <= 0) {
    const retainBlock = Number(passiveOf(state, 'block_retain') || 0);
    if (retainBlock > 0) state.player.block = Math.min(state.player.block, retainBlock);
  }

  // 冰淇淋（照搬 STS）：记录本回合剩余能量，下回合继承
  if (passiveOf(state, 'energy_retain') === true || state.relics.includes('relic_ice_cream')) {
    state.carryEnergy = state.energy;
  }
  // 记录本回合结束时剩余能量（佩尔之泪：有未花费能量才在下回合额外 +2）
  state.lastTurnEnergyLeft = state.energy;

  // 状态衰减（玩家）
  decayStatuses(data, state.player);

  summonPhase(data, state, rng, tracker);
}

// ─────────────── 符 / 随从的回合末结算 ───────────────
/**
 * 这个阶段现在只处理两件事：
 *  1. **符**（kind === 'rune'）—— 每回合自动提供增益或攻击，然后 `decayTurns` 递减，归零自然消散。
 *     符不可被攻击，所以它不需要格挡，退场只由倒计时决定。
 *  2. **随从**（kind === 'minion'）—— 只结算非攻击类动作（buff/回血/飞升符）。
 *     **随从的攻击已经改成玩家手动点选**（见 `minionAttack`），不再在这里自动打。
 *     这是本轮「引入炉石随从机制」的核心改动：以前召唤物是回合末自动开火，
 *     现在随从是你自己决定打谁 —— 这也让「嘲讽」和「换怪」有了意义。
 */
/**
 * 触发一次符的效果（号令 / 万符齐发 / 回合末自动结算共用）。
 * 注意：charge 型符这里**只执行效果、不退场**；回合末的递减/消散由 summonPhase 处理。
 */
export function summonPhase(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'summon_phase';
  const boost = getStatus(state.player, 'summon_boost');
  const swift = getStatus(state.player, 'summon_swift');
  // 万法同源：场上每有 1 种不同的单位，符与随从的攻击 +stacks
  const kindBonus = getStatus(state.player, 'summon_kind_bonus');
  const kinds = new Set(state.summons.filter((s) => s.hp > 0).map((s) => s.defId)).size;
  const beforeHp = state.enemies.map((e) => e.hp);

  for (const s of [...state.summons]) {
    if (s.hp <= 0) continue;
    const def = data.summons.get(s.defId);
    if (!def) continue;
    const strength = getStatus(s, 'strength');

    // ── 符：自动结算 + 自然消散 ──
    if (s.kind === 'rune') {
      if (def.action.type === 'charge') {
        if (s.chargeTurns !== null) {
          s.chargeTurns -= 1 + getStatus(state.player, 'charge_faster');
          if (s.chargeTurns <= 0) {
            const ctx = baseCtx(data, state, rng, state.player, tracker);
            runEffects(ctx, def.action.effects ?? []);
            const tamp = getStatus(state.player, 'thunder_amp');
            if (tamp > 0) {
              for (const foe of state.enemies) {
                if (foe.hp > 0) applyDamage(data, state, foe, tamp, { ignoreBlock: false });
              }
            }
            s.hp = 0;
            reapSummons(data, state, rng, tracker);
            continue;
          }
        }
      } else if (def.action.type === 'attack' || def.action.type === 'buff' || def.action.type === 'heal' || def.action.type === 'block') {
        // 攻击 / 增益 / 回血 / 格挡型符：统一走 runRuneAction（号令、万符齐发也复用它）
        runRuneAction(baseCtx(data, state, rng, state.player, tracker), s);
      }
      if (s.decayTurns !== null) {
        s.decayTurns -= 1;
        if (s.decayTurns <= 0) {
          s.hp = 0;
          state.log.push(`符「${def.zh}」自然消散`);
        }
      }
      continue;
    }

    // ── 随从：非攻击类动作、回合末被动与增益 ──
    if ((state.raceCounts?.mech ?? 0) >= 3 && (s.race ?? def.race) === 'mech') {
      s.atk += 1;
      s.maxHp += 1;
      s.hp += 1;
    }
    if (def.on_turn_end?.length) {
      const sCtx: EffectContext & { summonedUid?: number } = {
        data, state, rng, self: state.player, cardTarget: null, source: 'summon', tracker, summonedUid: s.uid,
      };
      runEffects(sCtx, def.on_turn_end as never);
    }
    if (def.action.type === 'buff' && def.action.status) {
      addStatus(state.player, def.action.status, def.action.stacks ?? 1);
    }
    const regen = getStatus(state.player, 'summon_regen');
    if (regen > 0) s.hp = Math.min(s.maxHp, s.hp + regen);
    if (getStatus(state.player, 'summon_lifesteal') > 0) {
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
    }
    const up = getStatus(state.player, 'summon_strength_up');
    if (up > 0) addStatus(s, 'strength', up);
  }
  if ((state.raceCounts?.elemental ?? 0) >= 5
    && state.summons.some((u) => u.hp > 0 && u.kind === 'minion' && (u.race ?? data.summons.get(u.defId)?.race) === 'elemental')) {
    gainBlock(data, state, 5);
    const alive = state.enemies.filter((e) => e.hp > 0);
    if (alive.length) {
      const tgt = rng.pick(alive);
      addStatus(tgt, 'burn', 2);
      addStatus(tgt, 'weak', 1);
    }
    state.log.push('元素羁绊(5)：回合末 +5 格挡并对随机敌人施加 2 灼烧与 1 虚弱');
  }
  // 击杀后触发毒体扩散
  spreadPoisonOnDeaths(state, beforeHp);
  // 收尸（含不朽符复活）
  reapSummons(data, state, rng, tracker);
  // v174：符/随从在回合末打死全部敌人时立即判胜（此前要等下一回合开始才结算，白给一个空回合）
  checkBattleEnd(state);
}

/**
 * 随从手动攻击：把 `uid` 这个随从的伤害打到 `enemyId` 这只敌人身上。
 *
 * 与《炉石传说》一致的三条规则：
 *  · 只有本回合还没攻击过、且 `canAttack` 为真的随从能出手（冲锋/突袭才能当回合动）；
 *  · 随从攻击**不会受到敌人反击**（敌人有自己的回合，见 `enemyTurn`）；
 *  · 攻击无视格挡之外的任何修正 —— 走 `applyDamage`，`thorns` 这类反伤照旧生效。
 *
 * 返回是否真的打出去了，界面据此决定要不要重绘。
 */
export function minionAttack(
  data: GameData, state: BattleState, rng: Rng, tracker: Tracker,
  uid: number, enemyId: string,
): boolean {
  if (state.phase !== 'player_action') return false;
  const s = state.summons.find((x) => x.uid === uid && x.hp > 0);
  if (!s || s.kind !== 'minion' || !s.canAttack || s.hasAttacked) return false;
  const e = state.enemies.find((x) => x.id === enemyId && x.hp > 0);
  if (!e) return false;
  const def = data.summons.get(s.defId);
  if (!def) return false;

  s.hasAttacked = true;
  // 突袭是「当回合可攻击」；打完一次就消耗掉本回合的攻击权
  s.canAttack = false;

  // 连击（multi）：手动攻击也连击两次
  const times = minionHasKeyword(data, state, s, 'windfury') || minionHasKeyword(data, state, s, 'multi') ? 2 : 1;
  for (let i = 0; i < times; i++) {
    if (e.hp <= 0) break;
    executeMinionStrike(data, state, rng, tracker, s, e);
  }
  // 攻击可能触发毒体扩散与收尸
  reapSummons(data, state, rng, tracker);
  checkBattleEnd(state);
  return true;
}

/**
 * 召唤物收尸：先给「不朽符」(summon_revive) 一次以 1 点生命复活的机会，再真正移除。
 * 此前 `state.summons.filter((s) => s.hp > 0)` 直接丢掉，不朽符是空牌。
 */
function reapSummons(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  const rev = getStatus(state.player, 'summon_revive');
  for (const s of state.summons) {
    if (s.hp > 0) continue;
    if (rev > 0 && !(s as any).revived) {
      (s as any).revived = true;
      s.hp = 1;
      continue;
    }
    onSummonDeath(data, state, rng, tracker);
  }
  state.summons = state.summons.filter((s) => s.hp > 0);
}

function onSummonDeath(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  triggerStatuses(baseCtx(data, state, rng, state.player, tracker), state.player, 'summon_dies');
}

// ─────────────── 敌人回合 ───────────────
export function enemyTurn(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'enemy_turn';

  // ★ 敌人身上的 DoT（中毒 / 灼烧 / 流血 / 中毒类持续伤害）在
  //   **玩家回合结束后、敌人行动之前**结算。用户 m07073 指出这一步的时机不对。
  //   以前这段在 endOfRound（也就是敌人打完之后）才跑，于是「毒」永远慢半拍：
  //   你把敌人毒到剩 1 血，它照样能先砍你一刀再毒发身亡 —— 毒失去了「抢先手」的意义，
  //   也让「毒杀」这种构筑不成立。现在毒能先结算、先杀人。
  //   注意：只搬 DoT，不动同在那里的 triggerStatuses(owner_turn_end) 与
  //   decayStatuses —— 那两个（仪式 / 铁血 / 甲壳 的成长、易伤虚弱倒数）留在
  //   回合末才有正确语义，搬过来会让敌人凭空空涨一轮力量。
  const hpBefore = state.enemies.map((e) => e.hp);
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    resolveDot(baseCtx(data, state, rng, e, tracker), e);
  }
  // 丹修「毒体」：被毒死的敌人会把身上的毒传给其他敌人（原本只在召唤阶段与出牌时检查）
  spreadPoisonOnDeaths(state, hpBefore);
  checkBattleEnd(state);
  if (isOver(state)) return;

  // 玩家护卫召唤物吸收伤害（简化：在伤害结算时按 absorb_pct 处理）
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    // 眩晕（Stun）：被眩晕的敌人跳过本次行动，并消耗 1 层
    if (getStatus(e, 'stun') > 0) {
      setStatus(e, 'stun', getStatus(e, 'stun') - 1);
      state.log.push(`「${data.enemies.get(e.defId)?.zh ?? e.defId}」处于眩晕，跳过行动`);
      continue;
    }
    e.block = 0;
    executeMove(data, state, rng, e, tracker);
    // 敌人攻击让玩家失血 → 血溅等「失去生命」状态立刻结算（不必等下回合）
    flushHpLossTriggers(data, state, rng, tracker);
    // 敌方攻击打死玩家随从后结算亡语（麦田傀儡 / 凯恩 / 长鬃草原狮 等）
    processDeathrattles(baseCtx(data, state, rng, state.player, tracker));
    // 玩家反馈：「敌方因为攻击到我的荆棘死了后又进入我的回合一次，应该直接结算」——
    // 敌人可能在攻击时被荆棘/反伤打死，这里每行动一步就结算一次胜负，
    // 全灭立即判胜利，不再白跑一轮 endOfRound 的开新回合。
    checkBattleEnd(state);
    if (isOver(state)) return;
    if (state.player.hp <= 0) return;
  }
}

// ─────────────── 回合末结算 ───────────────
export function endOfRound(data: GameData, state: BattleState, rng: Rng, tracker: Tracker): void {
  state.phase = 'end_of_round';

  // 敌人状态衰减（DoT 已经在 enemyTurn 开头结算过了，见那里的注释）
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const ctx = baseCtx(data, state, rng, e, tracker);
    triggerStatuses(ctx, e, 'owner_turn_end');   // 其它回合末能力（仪式 / 铁血 / 甲壳 等）
    decayStatuses(data, e, state);
  }

  // 召唤物存活检查（含不朽符复活与舍身死亡触发）
  reapSummons(data, state, rng, tracker);

  // 胜负（战斗结束遗物由 finishBattle 统一触发，不在这里重复）
  checkBattleEnd(state);
  if (isOver(state)) return;

  // 敌人取得下一回合意图
  for (const e of state.enemies) {
    if (e.hp > 0) e.nextMoveId = rollNextMove(data, state, e, rng);
  }

  startPlayerTurn(data, state, rng, tracker);
}

// ─────────────── 工具 ───────────────
export function isOver(state: BattleState): boolean {
  return state.phase === 'victory' || state.phase === 'defeat';
}

export function enemyIntents(data: GameData, state: BattleState) {
  return state.enemies
    .filter((e) => e.hp > 0)
    .map((e) => {
      const def = data.enemies.get(e.defId)!;
      const move = def.moves.find((m) => m.id === e.nextMoveId);
      return { enemy: e, def, move };
    });
}

export { stateHash, makeSummon };
