// 战斗状态构造与基础操作

import type {
  GameData, CardDef, CardInstance, Combatant, EnemyInstance, EnemyDef, SummonInstance, BattleState, AscMods,
} from './types.ts';
import { nextUid, NO_ASC_MODS } from './types.ts';
import type { Rng } from './rng.ts';
import { boardWisdomReduction, countDeckRaces } from './races.ts';

// ─────────── 卡牌实例 ───────────
export function makeCard(defId: string, upgraded = false): CardInstance {
  return { uid: nextUid(), defId, upgraded, costOverride: null };
}

/** 按职业起始卡组构造牌堆（未洗牌） */
export function makeStartingDeck(data: GameData, classId: string): CardInstance[] {
  const decks = data.balance.player.starting_deck_by_class as Record<string, Record<string, number>>;
  const deck = decks[classId];
  if (!deck) throw new Error(`未定义的职业起始卡组: ${classId}`);
  const out: CardInstance[] = [];
  for (const [defId, count] of Object.entries(deck)) {
    for (let i = 0; i < count; i++) out.push(makeCard(defId));
  }
  return out;
}

/** 计算卡牌当前费用（考虑升级、费用改写、种族减费与「智慧」随从光环） */
export function computeCost(data: GameData, inst: CardInstance, state?: BattleState | null): number {
  const def = data.cards.get(inst.defId);
  if (!def) throw new Error(`未知卡牌: ${inst.defId}`);
  if (def.cost === 'X') return -1;
  let base: number;
  if (inst.costOverride !== null && inst.costOverride !== undefined) {
    base = inst.costOverride;
  } else if (inst.turnCost !== null && inst.turnCost !== undefined) {
    base = inst.turnCost;
  } else {
    const raw = inst.upgraded && def.upgrade?.cost !== undefined ? def.upgrade.cost : def.cost;
    if (raw === 'X') return -1;
    base = raw as number;
  }
  if (!state || base < 0) return base;
  let cost = base;
  // 魔神保留降费：在手牌中每过 1 回合费用 -1（最低 6 费）
  if (def.race === 'demongod' && (inst.retainCostDiscount ?? 0) > 0 && cost > 6) {
    cost = Math.max(6, cost - inst.retainCostDiscount!);
  }
  // 养剑流保留降费：带有 retain_grow_cost 标记的牌在手中每保留 1 回合费用 -1（最低 0）
  if (def.flags?.retain_grow_cost && (inst.retainCostDiscount ?? 0) > 0 && cost > 0) {
    cost = Math.max(0, cost - inst.retainCostDiscount!);
  }
  // 龙族 2 张羁绊：手牌中所有龙族牌费用 -1（最低为 1）
  if (def.race === 'dragon' && (state.raceCounts?.dragon ?? 0) >= 2 && cost > 1) {
    cost = Math.max(1, cost - 1);
  }
  // 元素 3 张羁绊：每回合打出的首张技能牌或能力牌费用 -1
  if ((def.type === 'skill' || def.type === 'power') && (state.raceCounts?.elemental ?? 0) >= 3 && !state.elementalDiscountUsedTurn) {
    cost = Math.max(0, cost - 1);
  }
  // 智慧(N)：场上存活随从为手牌减免费用（最低 1 费，原 0 费牌保持 0）
  const wis = boardWisdomReduction(data, state);
  if (wis > 0 && cost > 1) cost = Math.max(1, cost - wis);
  return cost;
}

/** 取卡牌当前生效的效果列表（升级后优先用 upgrade.effects） */
export function effectsOf(data: GameData, inst: CardInstance) {
  const def = data.cards.get(inst.defId);
  if (!def) throw new Error(`未知卡牌: ${inst.defId}`);
  if (inst.upgraded && def.upgrade?.effects) return def.upgrade.effects;
  return def.effects;
}

/** 取卡牌当前生效的关键词列表（升级后若定义了 upgrade.keywords 则优先使用） */
export function cardKeywords(def: CardDef, upgraded?: boolean): string[] {
  if (upgraded && def.upgrade?.keywords !== undefined) return def.upgrade.keywords;
  return def.keywords ?? [];
}

/** 运行时单张卡牌实例是否还能被升级（排除已升级、诅咒/状态/随从、不可打出及无升级定义的牌） */
export function canUpgradeInstance(data: GameData, inst: CardInstance): boolean {
  if (inst.upgraded) return false;
  const def = data.cards.get(inst.defId);
  if (!def) return false;
  if (def.type === 'curse' || def.type === 'status' || def.type === 'minion' || def.unplayable) return false;
  return !!def.upgrade;
}

// ─────────── 战斗者 ───────────
export function makePlayer(maxHp: number): Combatant {
  return {
    id: 'player',
    nameKey: 'player.name',
    hp: maxHp,
    maxHp,
    block: 0,
    statuses: new Map(),
  };
}

/**
 * 造一只敌人。`mods` 是难度阶梯修正 —— 生命缩放按敌人的 kind 分档（普通/精英/Boss），
 * 这样「提高精英生命」和「提高普通敌人生命」才是两个独立可调的难度档。
 */
export function makeEnemy(def: EnemyDef, rng: Rng, mods?: AscMods): EnemyInstance {
  const raw = def.hp[0] === def.hp[1] ? def.hp[0] : rng.int(def.hp[0], def.hp[1]);
  const m = mods ?? NO_ASC_MODS;
  const hpMul = 1 + (def.kind === 'boss' ? m.boss_hp : def.kind === 'elite' ? m.elite_hp : m.enemy_hp);
  const hp = Math.max(1, Math.round(raw * hpMul));
  const st = new Map<string, number>();
  // 开场自带状态（如 Boss 的「仪式」：每回合 +N 力量 —— 时间压力机制）
  for (const s of def.start_statuses ?? []) st.set(s.status, (st.get(s.status) ?? 0) + s.stacks);
  return {
    id: `${def.id}#${nextUid()}`,
    defId: def.id,
    nameKey: `enemy.${def.id}.name`,
    kind: def.kind,
    hp,
    maxHp: hp,
    block: 0,
    statuses: st,
    nextMoveId: null,
    seqIndex: 0,
    openerIndex: 0,
    lastPhaseIdx: -1,
    consecutiveCount: 0,
    moveUseCounts: {},
    reactiveCooldowns: {},
  };
}

/**
 * 生成一个场外单位（随从或符）。
 * 「符」（rune）恒为不可被攻击 + 有自然消散倒计时；「随从」（minion）可被攻击、
 * 且只有带 charge/rush 的才能在打出当回合攻击。
 */
export function makeSummon(data: GameData, defId: string): SummonInstance {
  const def = data.summons.get(defId);
  if (!def) throw new Error(`未知随从/符: ${defId}`);
  const kw = def.keywords ?? [];
  const isRune = def.kind === 'rune';
  return {
    uid: nextUid(),
    defId,
    kind: isRune ? 'rune' : 'minion',
    hp: def.hp,
    maxHp: def.hp,
    race: def.race,
    atk: def.atk ?? def.action.damage ?? 0,
    // 符不需要手动攻击；随从带冲锋/突袭才能当回合动
    canAttack: !isRune && (kw.includes('charge') || kw.includes('rush')),
    hasAttacked: false,
    statuses: new Map(),
    chargeTurns: def.action.type === 'charge' ? (def.action.turns ?? 0) : null,
    decayTurns: isRune ? (def.decay ?? 3) : null,
    untargetable: isRune,
    ...(kw.includes('evade') ? { evadeCharges: 2 } : {}),
  };
}

// ─────────── 状态操作 ───────────
type StatusHolder = { statuses: Map<string, number> };

export function getStatus(h: StatusHolder, id: string): number {
  return h.statuses.get(id) ?? 0;
}

export function setStatus(h: StatusHolder, id: string, n: number): void {
  if (n === 0) h.statuses.delete(id);
  else h.statuses.set(id, n);
}

export function addStatus(h: StatusHolder, id: string, n: number): void {
  setStatus(h, id, getStatus(h, id) + n);
}

export function isAlive(c: { hp: number }): boolean {
  return c.hp > 0;
}

/**
 * 结算胜负：敌人全灭 → victory，玩家倒下 → defeat。
 *
 * 必须由**每一个可能改变血量的入口**调用（打出卡牌、使用药水、回合结束）。
 * 早期只在 `endOfRound` 里判定，导致「在自己回合打死最后一只怪」时战斗不会结束，
 * 玩家要再按一次「结束回合」才弹奖励 —— 表现为对着一只 0 血的怪还能继续出牌。
 *
 * 注意：战斗结束触发的遗物**不在这里**处理，那是 `finishBattle` 的职责；
 * 两边都做会把「残破护符」的每战回血算两遍。
 */
export function checkBattleEnd(state: BattleState): void {
  if (state.phase === 'victory' || state.phase === 'defeat') return;
  // 召唤者倒下时，它召唤出来的随从一起倒下（对齐《杀戮尖塔》）。
  // 玩家反馈：不该只对 Boss 生效 —— **任何**敌人召唤的源头死了，它的小怪都应跟着死
  // （比如分裂型精英、会呼喝援兵的普通敌人）。
  for (const dead of state.enemies) {
    if (dead.hp > 0) continue;
    for (const mob of state.enemies) {
      if (mob === dead || mob.hp <= 0) continue;
      if (mob.summonedBy !== dead.id) continue;
      mob.hp = 0;
      mob.block = 0;
      state.log.push('召唤物随主人一同倒下');
    }
  }
  if (state.enemies.every((e) => e.hp <= 0)) {
    state.phase = 'victory';
    return;
  }
  if (state.player.hp <= 0) state.phase = 'defeat';
}

// ─────────── 战斗状态 ───────────
export interface CreateBattleOptions {
  classId: string;
  enemyIds: string[];
  seed: number;
  rng: Rng;
  /** 难度阶梯修正（缺省 = 无修正） */
  ascension?: AscMods;
  /** 本场是否允许「不屈战魂」这类复活遗物发动（run 层按「每局 1 次」传 false） */
  reviveAllowed?: boolean;
}

export function createBattle(data: GameData, opts: CreateBattleOptions): BattleState {
  const combat = data.balance.combat;
  const playerCfg = data.balance.player;
  // 2026-10-22 五职业卡池按设定重做（1 费 6 伤基准）后玩家整体强度大幅上移，
  // 这里叠加一份「基础难度缩放」（rules.balance.base_difficulty），把难度拉回设计区间；
  // 堕落阶梯（ascension）的修正照常叠在其上。
  const base = (data.balance as { base_difficulty?: Partial<AscMods> }).base_difficulty ?? {};
  const asc = opts.ascension ?? NO_ASC_MODS;
  const mods: AscMods = {
    ...asc,
    enemy_hp: (asc.enemy_hp ?? 0) + (base.enemy_hp ?? 0),
    elite_hp: (asc.elite_hp ?? 0) + (base.elite_hp ?? 0),
    boss_hp: (asc.boss_hp ?? 0) + (base.boss_hp ?? 0),
    enemy_dmg: (asc.enemy_dmg ?? 0) + (base.enemy_dmg ?? 0),
    elite_dmg: (asc.elite_dmg ?? 0) + (base.elite_dmg ?? 0),
    boss_dmg: (asc.boss_dmg ?? 0) + (base.boss_dmg ?? 0),
  };

  const deck = makeStartingDeck(data, opts.classId);
  opts.rng.shuffle(deck);

  const enemies: EnemyInstance[] = [];
  for (const id of opts.enemyIds) {
    const def = data.enemies.get(id);
    if (!def) throw new Error(`未知敌人: ${id}`);
    enemies.push(makeEnemy(def, opts.rng, mods));
  }

  return {
    seed: opts.seed,
  classId: opts.classId,
    turn: 0,
    phase: 'battle_start',
    player: makePlayer(Math.max(1, Math.round(playerCfg.starting_hp * (1 + mods.start_hp_pct)))),
    enemies,
    summons: [],
    energy: 0,
    energyStart: combat.energy_start ?? combat.energy_per_turn ?? 3,
    energyGrowth: combat.energy_growth ?? 0,
    energyCap: combat.energy_cap ?? 99,
    energyMax: combat.energy_start ?? combat.energy_per_turn ?? 3,
    drawPerTurn: combat.draw_per_turn,
    handLimit: combat.hand_limit,
    summonLimit: combat.summon_limit,
    runeLimit: combat.rune_limit ?? 3,
    hand: [],
    drawPile: deck,
    discardPile: [],
    exhaustPile: [],
    relics: (() => {
      const cfgRelic = (playerCfg.starting_relic_by_class ?? {})[opts.classId] ?? playerCfg.starting_relic;
      return (Array.isArray(cfgRelic) ? cfgRelic : [cfgRelic]).filter(Boolean) as string[];
    })(),
    cardsPlayedThisTurn: 0,
    attacksPlayedThisTurn: 0,
    skillsPlayedThisTurn: 0,
    gainedBlockThisTurn: 0,
    lostHpLastTurn: 0,
    lostHpThisTurn: 0,
    pendingDeathrattles: [],
    carryEnergy: 0,
    overloadNextTurn: 0,
    raceCounts: countDeckRaces(data, deck.map((c) => c.defId)),
    undeadRebornUsed: false,
    humanSynergyUsedTurn: false,
    elementalDiscountUsedTurn: false,
    delayed: [],
    statusDrawPenalty: 0,
    cardPlayLimit: 0,
    killsThisCombat: 0,
    cardsPlayedThisCombat: 0,
    attacksPlayedThisCombat: 0,
    skillsPlayedThisCombat: 0,
    relicCounters: new Map(),
    relicUsedThisTurn: new Set(),
    reviveUsed: false,
    reviveAllowed: opts.reviveAllowed ?? true,
    pendingPick: null,
    effectDepth: 0,
    mods,
    log: [],
  };
}

// ─────────── 牌堆操作 ───────────
export function drawCards(data: GameData, state: BattleState, count: number, rng: Rng): void {
  const P = state.relicPassives as
    | { no_draw_mid_turn?: boolean; confused?: boolean }
    | undefined;
  // 小提琴（Fiddle）：回合开始后不能再抽牌
  if (P?.no_draw_mid_turn && state.phase === 'player_action') {
    if (count > 0) state.log.push('小提琴：本回合开始后不能再抽牌');
    return;
  }
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) {
        state.log.push('抽牌堆与弃牌堆皆空，停止抽牌');
        return;
      }
      state.drawPile = rng.shuffle(state.discardPile);
      state.discardPile = [];
      state.log.push(`洗牌：弃牌堆 ${state.drawPile.length} 张回到抽牌堆`);
      // v86：附魔「完美契合」——洗牌时置于抽牌堆顶
      {
        const perfect = state.drawPile.filter((c) => c.enchant && c.enchant.type === 'perfect_fit');
        if (perfect.length) {
          const pset = new Set(perfect);
          state.drawPile = state.drawPile.filter((c) => !pset.has(c));
          state.drawPile.push(...perfect);
          state.log.push('完美契合：洗牌时置于抽牌堆顶');
        }
      }
      // 算盘（The Abacus）：本回合洗过牌 → 回合结束获得 6 格挡（由 engine 结算）
      (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn = true;
      // 计策（Stratagem）：洗牌时从抽牌堆随机 3 张中选 1 张加入手牌
      if (getStatus(state.player, 'stratagem') > 0 && !state.pendingCardChoose && state.drawPile.length) {
        const bag = [...state.drawPile];
        const picks: string[] = [];
        for (let k = 0; k < 3 && bag.length; k++) picks.push(bag.splice(rng.int(0, bag.length - 1), 1)[0]!.defId);
        state.pendingCardChoose = { choices: picks, fromDrawPile: true };
        state.log.push('计策：洗牌，从抽牌堆随机 3 张中选择 1 张');
      }
    }
    const card = state.drawPile.pop()!;
    // v86：附魔「蛇行」——抽到时费用随机 0~3
    if (card.enchant && card.enchant.type === 'slither') {
      card.costOverride = rng.int(0, 3);
      state.log.push(`蛇行：${card.defId} 的费用变为 ${card.costOverride}`);
    }
    // 自动化（Automation）：每抽 10 张牌获得 1 点能量（每抽一张计数一次）
    if (getStatus(state.player, 'energy_per_10_draws') > 0) {
      state.automationDrawCount = (state.automationDrawCount ?? 0) + 1;
      if (state.automationDrawCount >= 10) {
        state.automationDrawCount -= 10;
        state.energy += 1;
        state.log.push('自动化：本局已抽 10 张牌，获得 1 点能量');
      }
    }
    // 异蛇之眼（Snecko Eye）：抽到的牌费用随机（0~3），跳过 X 费牌
    const drawnDef = data.cards.get(card.defId);
    if (P?.confused && drawnDef?.cost !== 'X') card.costOverride = rng.int(0, 3);
    if (state.hand.length >= state.handLimit) {
      state.discardPile.push(card);
      state.log.push(`手牌已满，${card.defId} 直接进入弃牌堆`);
    } else {
      state.hand.push(card);
    }
    // 战争机器：抽到机械随从时自身 +3/+3（mech.data.mjs 的 on_draw_mech）
    if (drawnDef?.type === 'minion' && drawnDef.race === 'mech') {
      for (const u of state.summons) {
        if (u.hp <= 0) continue;
        const grow = data.summons.get(u.defId)?.on_draw_mech;
        if (!grow) continue;
        u.atk += grow.atk;
        u.maxHp += grow.hp;
        u.hp += grow.hp;
        state.log.push(`「${data.summons.get(u.defId)?.zh ?? u.defId}」+${grow.atk}/+${grow.hp}`);
      }
    }
  }
}

/** 战斗状态快照哈希（用于确定性回归测试） */
export function stateHash(state: BattleState): string {
  const parts: string[] = [
    `t${state.turn}`, `e${state.energy}`, `hp${state.player.hp}`, `blk${state.player.block}`,
    `h${state.hand.map((c) => c.defId + (c.upgraded ? '+' : '')).sort().join(',')}`,
    `d${state.drawPile.length}`, `di${state.discardPile.length}`, `x${state.exhaustPile.length}`,
    `en${state.enemies.map((e) => `${e.defId}:${e.hp}:${e.block}:${e.nextMoveId}`).join('|')}`,
    `su${state.summons.map((s) => `${s.defId}:${s.hp}`).join('|')}`,
    `st${[...state.player.statuses.entries()].sort().map(([k, v]) => `${k}=${v}`).join(',')}`,
  ];
  // 简易字符串哈希
  const s = parts.join(';');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16);
}
