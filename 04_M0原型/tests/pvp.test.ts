// PvP 调度层单元测试（M0）
//
// 覆盖：双 BattleState 初始化、先手补偿、投影/回写、伤害与格挡同步、状态共享、
//       回合切换、胜负判定、视图裁剪。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { addStatus } from '../src/core/state.ts';
import { createPvpBattle, applyAction, toView, type PvpBattle } from '../src/pvp/battle.ts';

const data = loadGameData();

/** 把一组卡重复到 30 张 */
function deck(ids: string[]): string[] {
  return Array.from({ length: 30 }, (_, i) => ids[i % ids.length]!);
}

function makePvp(seed = 1, deckA?: string[], deckB?: string[]): PvpBattle {
  return createPvpBattle(data, {
    seed,
    players: [
      {
        classId: 'sword',
        deckCardIds: deck(deckA ?? ['sword_strike', 'sword_guard']),
        upgraded: true,
      },
      {
        classId: 'body',
        deckCardIds: deck(deckB ?? ['body_punch', 'body_guard']),
        upgraded: true,
      },
    ],
  });
}

/** 在行动方手牌里找第一张指定类型的牌 */
function findHandIndex(pvp: PvpBattle, seat: 0 | 1, type: string): number {
  const hand = pvp.sides[seat].state.hand;
  return hand.findIndex((c) => data.cards.get(c.defId)?.type === type);
}

test('创建：双方独立状态、90 血、先手少抽 1 张', () => {
  const pvp = makePvp();
  assert.equal(pvp.active, 0);
  assert.equal(pvp.phase, 'turn');
  assert.equal(pvp.sides[0].state.player.hp, 90);
  assert.equal(pvp.sides[1].state.player.hp, 90);
  // 先手第 1 回合抽 4 张（drawPerTurn 5 - 1）
  assert.equal(pvp.sides[0].state.hand.length, 4);
  // 挑战者还没轮到，手牌为空
  assert.equal(pvp.sides[1].state.hand.length, 0);
  // 各自 30 张牌堆（扣掉抽到手牌的部分）
  assert.equal(pvp.sides[0].state.drawPile.length + pvp.sides[0].state.hand.length, 30);
});

test('投影：行动方 enemies 里能看到对手玩家', () => {
  const pvp = makePvp();
  const st = pvp.sides[0].state;
  const foe = st.enemies.find((e) => e.id === 'foe_player');
  assert.ok(foe, '应存在 foe_player 投影');
  assert.equal(foe!.hp, 90);
  assert.equal(foe!.maxHp, 90);
});

test('出牌：攻击对手会扣对手真实生命', () => {
  const pvp = makePvp(2, ['sword_strike'], ['body_punch']);
  const idx = findHandIndex(pvp, 0, 'attack');
  assert.ok(idx >= 0, '先手手牌里应有攻击牌');
  const r = applyAction(pvp, 0, { type: 'play_card', handIndex: idx, targetId: 'foe_player' });
  assert.ok(r.ok, r.error);
  assert.ok(pvp.sides[1].state.player.hp < 90, '对手应该掉血');
  assert.equal(pvp.sides[0].state.player.hp, 90, '自己不应掉血');
});

test('格挡：对手格挡会吸收伤害并同步回真实状态', () => {
  const pvp = makePvp(3, ['sword_strike'], ['body_punch']);
  // 手动给对手 10 点格挡（模拟其上一回合打出的防御牌）
  pvp.sides[1].state.player.block = 10;
  const idx = findHandIndex(pvp, 0, 'attack');
  assert.ok(idx >= 0);
  const r = applyAction(pvp, 0, { type: 'play_card', handIndex: idx, targetId: 'foe_player' });
  assert.ok(r.ok, r.error);
  const opp = pvp.sides[1].state.player;
  assert.ok(opp.block < 10, `格挡应被消耗，实际 ${opp.block}`);
  assert.equal(opp.hp, 90, '格挡足够时不应掉血');
});

test('状态共享：给对手上状态后，投影里立即可见', () => {
  const pvp = makePvp(4);
  addStatus(pvp.sides[1].state.player, 'vulnerable', 2);
  // 触发一次 syncIn（用一个非法动作，确保投影被重建）
  applyAction(pvp, 0, { type: 'play_card', handIndex: 99 });
  const foe = pvp.sides[0].state.enemies.find((e) => e.id === 'foe_player')!;
  assert.equal(foe.statuses.get('vulnerable'), 2);
});

test('回合切换：结束回合后轮到挑战者，能量与抽牌正确', () => {
  const pvp = makePvp(5);
  const r = applyAction(pvp, 0, { type: 'end_turn' });
  assert.ok(r.ok, r.error);
  assert.equal(pvp.active, 1);
  assert.equal(pvp.round, 2);
  const st1 = pvp.sides[1].state;
  assert.equal(st1.phase, 'player_action');
  assert.equal(st1.hand.length, 5, '挑战者第一回合抽 5 张（不再补偿）');
  assert.equal(st1.energy, 3, '第 1 回合能量 3');
});

test('非行动方不能行动', () => {
  const pvp = makePvp(6);
  const r = applyAction(pvp, 1, { type: 'end_turn' });
  assert.equal(r.ok, false);
  assert.match(r.error ?? '', /还没轮到/);
});

test('胜负：打空对手生命即结束，胜者为行动方', () => {
  const pvp = makePvp(7, ['sword_strike'], ['body_punch']);
  pvp.sides[1].state.player.hp = 1;
  const idx = findHandIndex(pvp, 0, 'attack');
  assert.ok(idx >= 0);
  const r = applyAction(pvp, 0, { type: 'play_card', handIndex: idx, targetId: 'foe_player' });
  assert.ok(r.ok, r.error);
  assert.equal(r.finished, true);
  assert.equal(pvp.phase, 'finished');
  assert.equal(pvp.winner, 0);
  assert.ok(pvp.sides[1].state.player.hp <= 0);
});

test('视图裁剪：看不到对手手牌，只看得到张数', () => {
  const pvp = makePvp(8);
  const view = toView(pvp, 0);
  assert.deepEqual(view.foe.hand, []);
  assert.equal(view.foe.handCount, pvp.sides[1].state.hand.length);
  assert.equal(view.me.hand.length, pvp.sides[0].state.hand.length);
  assert.equal(view.active, 0);
  assert.equal(view.seat, 0);
});

test('多次生成视图不改变对局状态（幂等）', () => {
  const pvp = makePvp(9);
  const before = pvp.sides[0].state.player.hp + pvp.sides[1].state.player.hp;
  for (let i = 0; i < 10; i++) {
    toView(pvp, 0);
    toView(pvp, 1);
  }
  assert.equal(pvp.sides[0].state.player.hp + pvp.sides[1].state.player.hp, before);
});

test('随机动作 20 局：不崩溃、无 NaN', () => {
  for (let i = 0; i < 20; i++) {
    const pvp = makePvp(100 + i);
    let steps = 0;
    while (pvp.phase !== 'finished' && steps++ < 300) {
      const seat = pvp.active;
      const st = pvp.sides[seat].state;
      // 有手牌就随机打第一张（可能因费用/目标失败），否则结束回合
      let acted = false;
      if (st.hand.length > 0) {
        const r = applyAction(pvp, seat, { type: 'play_card', handIndex: 0, targetId: 'foe_player' });
        acted = r.ok;
      }
      if (!acted && pvp.phase !== 'finished') {
        applyAction(pvp, seat, { type: 'end_turn' });
      }
      assert.ok(Number.isFinite(pvp.sides[0].state.player.hp));
      assert.ok(Number.isFinite(pvp.sides[1].state.player.hp));
      assert.ok(Number.isFinite(pvp.sides[0].state.energy));
      assert.ok(Number.isFinite(pvp.sides[1].state.energy));
    }
    // 结束的话胜者必须明确
    if (pvp.phase === 'finished') {
      assert.ok(pvp.winner !== null);
    }
  }
});

// ─────────────── M2.1：选牌待办 ───────────────
test("选牌待办：弃牌必须由玩家指定，完成后回合才能推进", () => {
  const pvp = makePvp(31);
  const st = pvp.sides[0].state;
  st.pendingPick = { discard: 2, exhaust: 0 };
  assert.equal(toView(pvp, 0).me.pendingPick?.discard, 2);

  // 未完成选择：结束回合 / 出牌 都被拒绝
  assert.equal(applyAction(pvp, 0, { type: "end_turn" }).ok, false);
  assert.equal(applyAction(pvp, 0, { type: "pick_hand", handUid: st.hand[0]!.uid }).ok, true);

  const v1 = toView(pvp, 0);
  assert.equal(v1.me.pendingPick?.discard, 1);

  const r2 = applyAction(pvp, 0, { type: "pick_hand", handUid: st.hand[0]!.uid });
  assert.equal(r2.ok, true);
  assert.equal(r2.pendingChoice, false);
  assert.equal(toView(pvp, 0).me.pendingPick, null);

  // 待办清空后可以正常结束回合
  const before = pvp.active;
  assert.equal(applyAction(pvp, 0, { type: "end_turn" }).ok, true);
  assert.notEqual(pvp.active, before);
});

test("选牌待办：从候选牌里选 1 张加入手牌", () => {
  const pvp = makePvp(32);
  const st = pvp.sides[0].state;
  const choices = ["sword_strike", "sword_guard", "sword_wind"];
  const known = choices.filter((id) => data.cards.has(id));
  assert.ok(known.length >= 2, "测试用卡牌应存在于数据中");
  st.pendingCardChoose = { choices: [...known] };
  const handBefore = st.hand.length;
  const r = applyAction(pvp, 0, { type: "choose_card", cardId: known[0]! });
  assert.equal(r.ok, true);
  assert.equal(st.hand.length, handBefore + 1);
  assert.equal(toView(pvp, 0).me.pendingCardChoose, null);
  // 选了候选之外的牌：拒绝
  st.pendingCardChoose = { choices: [...known] };
  assert.equal(applyAction(pvp, 0, { type: "choose_card", cardId: "no_such_card" }).ok, false);
});

test("视图包含选牌待办信息（手牌 / 弃牌 / 消耗 / 候选）", () => {
  const pvp = makePvp(33);
  const st = pvp.sides[0].state;
  st.pendingPick = { discard: 1, exhaust: 2, anyDiscard: 3, returnTop: 0, drawAfter: 1 };
  const v = toView(pvp, 0);
  assert.deepEqual(v.me.pendingPick, { discard: 1, exhaust: 2, anyDiscard: 3, returnTop: 0, chosen: 1 });
  assert.equal(v.foe.pendingPick, null);
});

// ───────── M3：护卫随从分摊（PvE 行为在 PvP 中的等价实现）─────────

/** 在对手（seat）真实状态里放一个带 absorb 的护卫随从 */
function addGuard(pvp: PvpBattle, seat: 0 | 1, uid: number, defId: string, hp: number): void {
  pvp.sides[seat].state.summons.push({
    uid, defId, kind: 'minion', hp, maxHp: hp, atk: 0,
    canAttack: false, hasAttacked: false, statuses: new Map(),
  });
}

test('护卫分摊：攻击对手玩家时，对手的护卫随从替他承受一部分伤害', () => {
  const pvp = makePvp(40, ['sword_strike'], ['body_punch']);
  const st = pvp.sides[0].state;
  const guardDef = 'summon_mogushan_warden'; // hp 7，吸收 50%
  const guardUid = 900;
  addGuard(pvp, 1, guardUid, guardDef, 7);

  const idx = findHandIndex(pvp, 0, 'attack');
  assert.ok(idx >= 0);
  const r = applyAction(pvp, 0, { type: 'play_card', handIndex: idx, targetId: 'foe_player' });
  assert.ok(r.ok, r.error);

  const foe = st.enemies.find((e) => e.id === 'foe_player')!;
  const guard = st.enemies.find((e) => e.id === `foe_minion_${guardUid}`)!;
  const foeLost = 90 - foe.hp;
  const guardLost = 7 - guard.hp;
  assert.ok(foeLost > 0, '对手应掉血');
  assert.ok(guardLost > 0, '护卫应分担伤害');
  // 总伤害 D = foeLost + guardLost，分摊量 = floor(D * 50%)
  assert.equal(guardLost, Math.floor((foeLost + guardLost) / 2));
  // 回写：对手真实状态被同步
  assert.equal(pvp.sides[1].state.player.hp, foe.hp);
  assert.equal(pvp.sides[1].state.summons[0]!.hp, guard.hp);
  assert.ok(pvp.log.some((l) => l.includes('替你承受')), '应有分摊日志');
});

test('护卫分摊：技能牌不触发（只有攻击才分摊）', () => {
  const pvp = makePvp(41, ['sword_wind', 'sword_strike'], ['body_punch']);
  const st = pvp.sides[0].state;
  addGuard(pvp, 1, 901, 'summon_mogushan_warden', 7);
  const skillIdx = findHandIndex(pvp, 0, 'skill');
  if (skillIdx < 0) return; // 起手没摸到技能牌则跳过
  // 技能牌通常无目标，直接打
  applyAction(pvp, 0, { type: 'play_card', handIndex: skillIdx });
  const guard = st.enemies.find((e) => e.id === 'foe_minion_901');
  assert.ok(guard);
  assert.equal(guard!.hp, 7, '护卫不应被扣血');
});

test('护卫分摊：护卫被击毁后从对手随从列表移除并留日志', () => {
  const pvp = makePvp(42, ['sword_strike'], ['body_punch']);
  const st = pvp.sides[0].state;
  const guardDef = 'summon_goldshire_footman'; // hp 2，吸收 50%
  const guardUid = 902;
  addGuard(pvp, 1, guardUid, guardDef, 2);

  const idx = findHandIndex(pvp, 0, 'attack');
  assert.ok(idx >= 0);
  const r = applyAction(pvp, 0, { type: 'play_card', handIndex: idx, targetId: 'foe_player' });
  assert.ok(r.ok, r.error);

  // 护卫血量不足以吃下全部分摊 → 阵亡
  assert.ok(pvp.log.some((l) => l.includes('被击毁')), '护卫应被击毁');
  assert.equal(pvp.sides[1].state.summons.some((s) => s.uid === guardUid), false);
  // 溢出的分摊不再转移：对手掉血 = 总伤害 - 2
  const foe = st.enemies.find((e) => e.id === 'foe_player')!;
  assert.ok(foe.hp < 90);
});

test('护卫分摊：对手没有护卫时伤害全额落在对手玩家身上', () => {
  const pvp = makePvp(43, ['sword_strike'], ['body_punch']);
  const idx = findHandIndex(pvp, 0, 'attack');
  assert.ok(idx >= 0);
  const r = applyAction(pvp, 0, { type: 'play_card', handIndex: idx, targetId: 'foe_player' });
  assert.ok(r.ok, r.error);
  assert.ok(pvp.sides[1].state.player.hp < 90);
  assert.ok(!pvp.log.some((l) => l.includes('替你承受')));
});
