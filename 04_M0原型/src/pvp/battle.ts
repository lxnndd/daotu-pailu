// PvP 对战调度层（M0 技术验证）
//
// 设计要点（见《02_设计文档/04_PVP对战模式实现方案.md》§3）：
//   · 每一侧各持有一个 **独立的 BattleState**（`state.player` 就是该侧本人），core 零改动；
//   · 每次轮到某侧行动前，把「对手侧」投影进该侧 BattleState 的 `state.enemies`
//     —— 对手玩家包成 `EnemyInstance{ id:'foe_player' }`，对手随从包成 `foe_minion_<uid>`；
//   · 动作结算后 `syncOut` 把投影的 hp/block 写回对手侧真实状态（statuses 直接共享 Map）。
//
// 这样 `playCard` / `minionAttack` / `all_enemies` / `single_enemy` 目标语义全部自动成立，
// 不需要改 core 任何一行。PvP 回合循环也绕开 `enemyTurn`（对手是真人，不是 AI）。

import type {
  BattleState, CardInstance, Combatant, EnemyDef, EnemyInstance, GameData,
} from '../core/types.ts';
import { Rng } from '../core/rng.ts';
import { createBattle, makeCard, makePlayer, computeCost, getStatus } from '../core/state.ts';
import { applyDamage } from '../core/damage.ts';
import { countDeckRaces } from '../core/races.ts';
import {
  startPlayerTurn, endPlayerTurn, minionAttack, newTracker, type Tracker,
} from '../core/engine.ts';
import {
  playCard, usePotionInBattle, collectRelicPassives, processDeathrattles,
  choosePendingCard, pickFromHand, finishAnyDiscard, type EffectContext,
} from '../core/effects.ts';

export type Seat = 0 | 1;

export interface PvpPlayerInit {
  classId: string;
  /** 30 张卡组（可含重复） */
  deckCardIds: string[];
  /** v1：默认全升级 */
  upgraded?: boolean;
  relicIds?: string[];
  potionIds?: string[];
  hp?: number;
  maxHp?: number;
}

export interface PvpSide {
  seat: Seat;
  state: BattleState;
  potions: string[];
  /** 不朽符（召唤物首次阵亡复活）本场是否已触发 —— 投影随从每次 syncIn 重建，不能挂标记 */
  reviveUsed: boolean;
}

export interface PvpBattle {
  data: GameData;
  seed: number;
  rng: Rng;
  tracker: Tracker;
  sides: [PvpSide, PvpSide];
  /** 当前行动方 */
  active: Seat;
  round: number;
  phase: 'turn' | 'finished';
  winner: Seat | 'draw' | null;
  log: string[];
}

export type PvpAction =
  | { type: 'play_card'; handIndex: number; targetId?: string }
  | { type: 'minion_attack'; uid: number; targetId: string }
  | { type: 'potion'; potionIndex: number; targetId?: string }
  | { type: 'end_turn' }
  | { type: 'concede' }
  // 选牌待办（弃牌 / 消耗 / 从候选牌里选 1 张加入手牌）
  | { type: 'pick_hand'; handUid: number }
  | { type: 'finish_discard' }
  | { type: 'choose_card'; cardId: string };

export interface PvpActionResult {
  ok: boolean;
  error?: string;
  /** 本动作是否导致对局结束 */
  finished?: boolean;
  /** 本动作后仍有选牌待办（需要继续选择） */
  pendingChoice?: boolean;
}

const FOE_PLAYER_ID = 'foe_player';
const FOE_MINION_PREFIX = 'foe_minion_';

/**
 * PvP 虚拟「对手」敌人定义。
 * 投影出来的 foe_player 需要一个可查的 defId，否则 `incomingDamage` / 意图预览等
 * 按 defId 反查 `data.enemies` 的逻辑会拿到 undefined（有兜底但仍会丢信息）。
 */
const PVP_FOE_DEF: EnemyDef = {
  id: 'pvp_foe_player',
  zh: '对手',
  en: 'Opponent',
  kind: 'normal',
  hp: [90, 90],
  behavior: { type: 'loop', seq: [] },
  moves: [],
};

/** 幂等注册 PvP 虚拟敌人定义（不改 PvE 数据，只在进程内 data.enemies 里补一条） */
export function registerPvpEnemyDefs(data: GameData): void {
  if (!data.enemies.get(PVP_FOE_DEF.id)) data.enemies.set(PVP_FOE_DEF.id, PVP_FOE_DEF);
}

// ─────────────── 创建 ───────────────

export function createPvpBattle(
  data: GameData,
  opts: { seed: number; players: [PvpPlayerInit, PvpPlayerInit] },
): PvpBattle {
  const rng = new Rng(opts.seed);
  const tracker = newTracker();
  registerPvpEnemyDefs(data);

  const makeSide = (seat: Seat, init: PvpPlayerInit): PvpSide => {
    const st = createBattle(data, {
      classId: init.classId,
      enemyIds: [],
      seed: opts.seed,
      rng,
    });
    // 自定义 30 张卡组（覆盖 createBattle 的起始 9 张；绝对唯一限 1 张）
    let uniqueSeen = false;
    const validIds = init.deckCardIds.filter((id) => {
      const def = data.cards.get(id);
      const isUnique = !!def && (def.keywords?.includes('absolute_unique') || def.race === 'demongod');
      if (!isUnique) return true;
      if (uniqueSeen) return false;
      uniqueSeen = true;
      return true;
    });
    const deck: CardInstance[] = validIds.map((id) => makeCard(id, init.upgraded ?? true));
    rng.shuffle(deck);
    st.drawPile = deck;
    st.raceCounts = countDeckRaces(data, validIds);
    st.hand = [];
    st.discardPile = [];
    st.exhaustPile = [];
    st.enemies = [];
    if (init.relicIds) st.relics = [...init.relicIds];
    st.relicPassives = collectRelicPassives(data, st.relics);
    const maxHp = Math.max(1, Math.round(init.maxHp ?? 90));
    st.player = makePlayer(maxHp);
    if (init.hp != null) st.player.hp = Math.min(maxHp, Math.max(1, Math.round(init.hp)));
    st.reviveAllowed = false;
    return { seat, state: st, potions: [...(init.potionIds ?? [])], reviveUsed: false };
  };

  const pvp: PvpBattle = {
    data,
    seed: opts.seed,
    rng,
    tracker,
    sides: [makeSide(0, opts.players[0]), makeSide(1, opts.players[1])],
    active: 0,
    round: 1,
    phase: 'turn',
    winner: null,
    log: [],
  };

  beginTurn(pvp, 0);
  return pvp;
}

// ─────────────── 投影 / 回写 ───────────────

function projectPlayer(p: Combatant): EnemyInstance {
  return {
    id: FOE_PLAYER_ID,
    defId: 'pvp_foe_player',
    nameKey: 'pvp_foe_player',
    kind: 'normal',
    hp: p.hp,
    maxHp: p.maxHp,
    block: p.block,
    // 共享同一个 Map：给投影上状态 = 直接给对方上状态
    statuses: p.statuses,
    nextMoveId: null,
    seqIndex: 0,
  };
}

function projectSummons(opp: BattleState): EnemyInstance[] {
  return opp.summons
    .filter((s) => s.hp > 0)
    .map((s) => ({
      id: `${FOE_MINION_PREFIX}${s.uid}`,
      defId: s.defId,
      nameKey: s.defId,
      kind: 'normal' as const,
      hp: s.hp,
      maxHp: s.maxHp,
      block: 0,
      statuses: s.statuses,
      nextMoveId: null,
      seqIndex: 0,
    }));
}

/** 把「对手侧」投影进 `seat` 侧的 enemies 数组 */
function syncIn(pvp: PvpBattle, seat: Seat): void {
  const st = pvp.sides[seat].state;
  const opp = pvp.sides[(1 - seat) as Seat].state;
  st.enemies = [projectPlayer(opp.player), ...projectSummons(opp)];
}

/** 把投影的 hp/block 写回对手侧真实状态；对方的随从若死亡，亡语转交对方结算 */
function syncOut(pvp: PvpBattle, seat: Seat): void {
  const st = pvp.sides[seat].state;
  const opp = pvp.sides[(1 - seat) as Seat].state;

  const fp = st.enemies.find((e) => e.id === FOE_PLAYER_ID);
  if (fp) {
    opp.player.hp = fp.hp;
    opp.player.block = fp.block;
  }
  for (const e of st.enemies) {
    if (!e.id.startsWith(FOE_MINION_PREFIX)) continue;
    const uid = Number(e.id.slice(FOE_MINION_PREFIX.length));
    const s = opp.summons.find((x) => x.uid === uid);
    if (!s) continue;
    s.hp = Math.max(0, e.hp);
  }
  // 本侧击杀的对方随从：damage 把亡语 defId 收进了本侧 pendingDeathrattles，转交持有者结算
  if (st.pendingDeathrattles.length) {
    for (const defId of st.pendingDeathrattles) opp.pendingDeathrattles.push(defId);
    st.pendingDeathrattles = [];
  }
  // 清理对方已阵亡的随从
  opp.summons = opp.summons.filter((s) => s.hp > 0);
}

// ─────────────── 回合 ───────────────

/**
 * 护卫随从分摊（PvP 版）：
 * PvE 里玩家被攻击时，带 `absorb_pct` 的护卫召唤物会替玩家吃掉一部分伤害（damage.ts:170）。
 * 但在 PvP 中对手玩家只是行动方 `state.enemies` 里的投影 `foe_player`，`applyDamage` 只对
 * `state.player` 做分摊 → 被打方的护卫永远不会触发。这里在动作结算后补一次等价分摊：
 * 把本次对投影 foe_player 造成的实际生命损失，按同样的 absorb_pct 规则转给对方的护卫投影，
 * 再把血量补回 foe_player（syncOut 会写回对方真实状态，亡语/阵亡随从也由 syncOut 转交）。
 */
function absorbGuardDamage(pvp: PvpBattle, seat: Seat, foeHpBefore: number): void {
  const st = pvp.sides[seat].state;
  const fp = st.enemies.find((e) => e.id === FOE_PLAYER_ID);
  if (!fp) return;
  let remaining = foeHpBefore - fp.hp;
  if (remaining <= 0) return;

  const guards = st.enemies.filter(
    (e) => e.hp > 0 && e.id.startsWith(FOE_MINION_PREFIX)
      && (pvp.data.summons.get(e.defId)?.action.absorb_pct ?? 0) > 0,
  );
  if (!guards.length) return;

  const pct = Math.max(...guards.map((e) => pvp.data.summons.get(e.defId)?.action.absorb_pct ?? 0));
  let share = Math.floor((remaining * Math.min(80, pct)) / 100);
  for (const g of guards) {
    if (share <= 0) break;
    const take = Math.min(g.hp, share);
    g.hp -= take;
    share -= take;
    remaining -= take;
    fp.hp += take;
    const zh = pvp.data.summons.get(g.defId)?.zh ?? g.defId;
    pvp.log.push(`「${zh}」替你承受 ${take} 点伤害`);
    if (g.hp <= 0) {
      pvp.log.push(`「${zh}」被击毁`);
      // syncOut 会把本侧 pendingDeathrattles 转交给持有者结算
      st.pendingDeathrattles.push(g.defId);
    }
  }

  // 不朽符：对方玩家状态里的 summon_revive（投影与对方 player 共享 statuses Map）
  const defender = pvp.sides[(1 - seat) as Seat];
  if ((fp.statuses.get('summon_revive') ?? 0) > 0 && !defender.reviveUsed) {
    const dead = guards.filter((g) => g.hp <= 0);
    if (dead.length) {
      defender.reviveUsed = true;
      for (const g of dead) {
        g.hp = 1;
        pvp.log.push(`「${pvp.data.summons.get(g.defId)?.zh ?? g.defId}」受不朽符庇护，残存 1 点生命`);
      }
    }
  }
}


function beginTurn(pvp: PvpBattle, seat: Seat): void {
  const st = pvp.sides[seat].state;

  // 先把对方的亡语结算掉（随从在上一回合阵亡，延迟到持有者回合开始触发）
  if (st.pendingDeathrattles.length) {
    const ctx: EffectContext = {
      data: pvp.data, state: st, rng: pvp.rng, self: st.player,
      cardTarget: null, source: 'status', tracker: pvp.tracker,
    };
    processDeathrattles(ctx);
  }

  syncIn(pvp, seat);
  // 先手补偿：只有 seat0 的第 1 回合少抽 1 张
  const saved = st.drawPerTurn;
  if (seat === 0 && st.turn === 0) st.drawPerTurn = Math.max(1, saved - 1);
  startPlayerTurn(pvp.data, st, pvp.rng, pvp.tracker);
  st.drawPerTurn = saved;
  syncOut(pvp, seat);
}

function finish(pvp: PvpBattle, winner: Seat | 'draw'): void {
  if (pvp.phase === 'finished') return;
  pvp.phase = 'finished';
  pvp.winner = winner;
  if (winner === 'draw') pvp.log.push('双方同时倒下 —— 平局');
  else pvp.log.push(`${pvp.sides[winner].state.classId} 一方获胜`);
}

function checkFinish(pvp: PvpBattle): void {
  const hp0 = pvp.sides[0].state.player.hp;
  const hp1 = pvp.sides[1].state.player.hp;
  if (hp0 <= 0 && hp1 <= 0) finish(pvp, 'draw');
  else if (hp0 <= 0) finish(pvp, 1);
  else if (hp1 <= 0) finish(pvp, 0);
}

// ─────────────── 动作 ───────────────

export function applyAction(pvp: PvpBattle, seat: Seat, action: PvpAction): PvpActionResult {
  if (pvp.phase === 'finished') return { ok: false, error: '对局已结束' };
  if (action.type === 'concede') {
    finish(pvp, (1 - seat) as Seat);
    return { ok: true, finished: true };
  }
  if (seat !== pvp.active) return { ok: false, error: '还没轮到你行动' };

  const side = pvp.sides[seat];
  const st = side.state;

  syncIn(pvp, seat);

  // ── 选牌待办优先 ──
  if (st.pendingCardChoose) {
    if (action.type !== 'choose_card') {
      syncOut(pvp, seat);
      return { ok: false, error: '请先选择要加入手牌的牌' };
    }
    const ok = choosePendingCard(pvp.data, st, pvp.rng, action.cardId);
    syncOut(pvp, seat);
    checkFinish(pvp);
    return {
      ok,
      error: ok ? undefined : '候选牌里没有这张',
      finished: pvp.phase === 'finished',
      pendingChoice: !!(st.pendingPick || st.pendingCardChoose),
    };
  }
  if (st.pendingPick) {
    let ok = false;
    let err: string | undefined;
    if (action.type === 'pick_hand') {
      const card = st.hand.find((c) => c.uid === action.handUid);
      if (!card) err = '手牌里没有这张牌';
      else if (!pickFromHand(pvp.data, st, pvp.rng, card)) err = '这张牌目前不能被弃掉/消耗';
      else ok = true;
    } else if (action.type === 'finish_discard') {
      ok = finishAnyDiscard(pvp.data, st, pvp.rng);
      if (!ok) err = '当前没有可完成的选择';
    } else {
      err = '请先处理需要选择的手牌';
    }
    syncOut(pvp, seat);
    checkFinish(pvp);
    return {
      ok,
      error: err,
      finished: pvp.phase === 'finished',
      pendingChoice: !!(st.pendingPick || st.pendingCardChoose),
    };
  }

  let result: PvpActionResult = { ok: true };
  // 护卫分摊用：动作前对手投影的血量 + 本动作是否为攻击
  const foeHpBefore = (st.enemies.find((e) => e.id === FOE_PLAYER_ID) ?? null)?.hp ?? null;
  let isAttack = false;

  if (action.type === 'play_card') {
    const card = st.hand[action.handIndex];
    if (!card) {
      syncOut(pvp, seat);
      return { ok: false, error: `手牌序号无效：${action.handIndex}` };
    }
    const target = action.targetId
      ? st.enemies.find((e) => e.id === action.targetId && e.hp > 0) ?? null
      : null;
    const defCard = pvp.data.cards.get(card.defId);
    isAttack = defCard?.type === 'attack';
    if (isAttack && getStatus(st.player, 'confused') > 0 && st.phase === 'player_action' && !st.pendingPick && !st.pendingCardChoose) {
      const cost0 = computeCostOf(pvp.data, card, st);
      const isX = defCard?.cost === 'X';
      const needsTgt = !isX && defCard?.target === 'single_enemy' && (!target || target.hp <= 0);
      if (!needsTgt && (isX || st.energy >= cost0)) {
        if (pvp.rng.int(0, 1) === 1) {
          const spent = isX ? st.energy : cost0;
          st.energy -= spent;
          st.hand.splice(action.handIndex, 1);
          st.discardPile.push(card);
          st.log.push(`迷失：攻击牌「${defCard?.zh ?? card.defId}」落空了`);
          syncOut(pvp, seat);
          checkFinish(pvp);
          return { ok: true, finished: pvp.phase === 'finished', pendingChoice: false };
        }
      }
    }
    const r = playCard(pvp.data, st, pvp.rng, card, target, pvp.tracker);
    result = { ok: r.ok, error: r.error };
  } else if (action.type === 'minion_attack') {
    const target = st.enemies.find((e) => e.id === action.targetId && e.hp > 0);
    if (!target) {
      result = { ok: false, error: `目标无效：${action.targetId}` };
    } else {
      const attackerUnit = st.summons.find((u) => u.uid === action.uid && u.hp > 0 && u.kind === 'minion' && u.canAttack && !u.hasAttacked);
      if (attackerUnit && getStatus(st.player, 'confused') > 0 && st.phase === 'player_action') {
        if (pvp.rng.int(0, 1) === 1) {
          attackerUnit.hasAttacked = true;
          attackerUnit.canAttack = false;
          const uzh = pvp.data.summons.get(attackerUnit.defId)?.zh ?? attackerUnit.defId;
          st.log.push(`迷失：随从「${uzh}」攻击落空了`);
          syncOut(pvp, seat);
          checkFinish(pvp);
          return { ok: true, finished: pvp.phase === 'finished', pendingChoice: false };
        }
      }
      const ok = minionAttack(pvp.data, st, pvp.rng, pvp.tracker, action.uid, target.id);
      isAttack = ok;
      result = ok ? { ok: true } : { ok: false, error: '随从攻击失败' };
    }
  } else if (action.type === 'potion') {
    const potionId = side.potions[action.potionIndex];
    if (!potionId) {
      result = { ok: false, error: `药水序号无效：${action.potionIndex}` };
    } else {
      const target = action.targetId
        ? st.enemies.find((e) => e.id === action.targetId && e.hp > 0) ?? null
        : null;
      const r = usePotionInBattle(pvp.data, st, pvp.rng, potionId, pvp.tracker, target);
      if (r.ok) side.potions.splice(action.potionIndex, 1);
      result = { ok: r.ok, error: r.error };
    }
  } else if (action.type === 'end_turn') {
    endPlayerTurn(pvp.data, st, pvp.rng, pvp.tracker);
    // 回合结算若产生选牌待办（极罕见），自动选第一张，保证回合能推进
    if (st.pendingCardChoose) {
      const id = st.pendingCardChoose.choices[0];
      if (id) choosePendingCard(pvp.data, st, pvp.rng, id);
      else st.pendingCardChoose = null;
    }
    for (let guard = 0; guard < 20 && st.pendingPick; guard++) {
      const card = st.hand[0];
      if (!card || !pickFromHand(pvp.data, st, pvp.rng, card)) {
        st.pendingPick = null;
        break;
      }
    }
    syncOut(pvp, seat);

    pvp.active = (1 - seat) as Seat;
    pvp.round += 1;
    checkFinish(pvp);
    if (pvp.phase !== 'finished') beginTurn(pvp, pvp.active);
    // beginTurn 内的死亡亡语/回合开始状态可能造成致命伤害，再判一次
    checkFinish(pvp);
    return { ok: true, finished: pvp.phase === 'finished' };
  } else {
    result = { ok: false, error: '未知动作类型' };
  }

  // 护卫分摊：仅攻击动作、且本次确实打掉了对手投影的血量时才结算
  if (isAttack && foeHpBefore !== null) absorbGuardDamage(pvp, seat, foeHpBefore);
  syncOut(pvp, seat);
  checkFinish(pvp);
  return {
    ...result,
    finished: pvp.phase === 'finished',
    pendingChoice: !!(st.pendingPick || st.pendingCardChoose),
  };
}

// ─────────────── 视图（给 UI / 调试） ───────────────

export interface PvpCardView {
  uid: number;
  defId: string;
  upgraded: boolean;
  cost: number;
}

export interface PvpSideView {
  classId: string;
  hp: number;
  maxHp: number;
  block: number;
  statuses: { id: string; stacks: number }[];
  energy: number;
  energyMax: number;
  hand: PvpCardView[];
  handCount: number;
  drawCount: number;
  discardCount: number;
  exhaustCount: number;
  relics: string[];
  potions: string[];
  summons: {
    uid: number;
    defId: string;
    hp: number;
    maxHp: number;
    atk: number;
    canAttack: boolean;
    baseAtk?: number;
    shieldUsed?: boolean;
    rebornUsed?: boolean;
    hasAttacked?: boolean;
    race?: string;
    evadeCharges?: number;
    grantedKeywords?: string[];
  }[];
  raceCounts?: Record<string, number>;
  /** 选牌待办：需要从手牌里弃掉 / 消耗若干张（仅自己可见） */
  pendingPick: {
    discard: number;
    exhaust: number;
    anyDiscard: number | null;
    returnTop: number;
    /** 赌博筹码模式：已弃张数（= 完成时抽牌数） */
    chosen: number;
  } | null;
  /** 选牌待办：从候选牌里选 1 张加入手牌 */
  pendingCardChoose: { choices: string[] } | null;
}

export interface PvpView {
  seat: Seat;
  active: Seat;
  phase: 'turn' | 'finished';
  round: number;
  winner: Seat | 'draw' | null;
  me: PvpSideView;
  foe: PvpSideView;
  log: string[];
}

function sideView(data: GameData, side: PvpSide, revealHand: boolean): PvpSideView {
  const st = side.state;
  return {
    classId: st.classId ?? '',
    hp: st.player.hp,
    maxHp: st.player.maxHp,
    block: st.player.block,
    statuses: [...st.player.statuses.entries()].map(([id, stacks]) => ({ id, stacks })),
    energy: st.energy,
    energyMax: st.energyMax,
    hand: revealHand
      ? st.hand.map((c) => ({
          uid: c.uid,
          defId: c.defId,
          upgraded: c.upgraded === true,
          cost: computeCostOf(data, c, st),
        }))
      : [],
    handCount: st.hand.length,
    drawCount: st.drawPile.length,
    discardCount: st.discardPile.length,
    exhaustCount: st.exhaustPile.length,
    relics: [...st.relics],
    potions: [...side.potions],
    summons: st.summons.map((s) => ({
      uid: s.uid,
      defId: s.defId,
      hp: s.hp,
      maxHp: s.maxHp,
      atk: s.atk,
      canAttack: s.canAttack,
      baseAtk: s.baseAtk ?? s.atk,
      shieldUsed: !!s.shieldUsed,
      rebornUsed: !!s.rebornUsed,
      hasAttacked: !!s.hasAttacked,
      race: s.race ?? '',
      evadeCharges: s.evadeCharges ?? (data.summons.get(s.defId)?.keywords?.includes('evade') ? 2 : 0),
      grantedKeywords: [...(s.grantedKeywords ?? [])],
    })),
    raceCounts: { ...(st.raceCounts ?? {}) },
    pendingPick:
      revealHand && st.pendingPick
        ? {
            discard: st.pendingPick.discard,
            exhaust: st.pendingPick.exhaust,
            anyDiscard: st.pendingPick.anyDiscard ?? null,
            returnTop: st.pendingPick.returnTop ?? 0,
            chosen: st.pendingPick.drawAfter ?? 0,
          }
        : null,
    pendingCardChoose:
      revealHand && st.pendingCardChoose ? { choices: [...st.pendingCardChoose.choices] } : null,
  };
}

function computeCostOf(data: GameData, c: CardInstance, st?: BattleState): number {
  const cost = computeCost(data, c, st);
  return cost < 0 ? 0 : cost;
}

export function toView(pvp: PvpBattle, seat: Seat): PvpView {
  const me = pvp.sides[seat];
  const foe = pvp.sides[(1 - seat) as Seat];
  return {
    seat,
    active: pvp.active,
    phase: pvp.phase,
    round: pvp.round,
    winner: pvp.winner,
    me: sideView(pvp.data, me, true),
    foe: sideView(pvp.data, foe, false),
    log: [...pvp.log, ...me.state.log.slice(-40)],
  };
}
