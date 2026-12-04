// 随从「拉怪」测试（用户 m07160）：
// 「随从除了嘲讽，也有一定的拉怪能力，和我平分被攻击概率，越多就越均摊。」
//
// 规则（`04_M0原型\src\core\enemyAI.ts` 的 executeMove）：
//   优先级 = 嘲讽随从 → 拉怪（随机）→ 玩家。
//   没有嘲讽时，若场上有 N 个可被选中的随从，则每个目标（含玩家）被选中的概率是 1/(N+1)。
//   符（kind === 'rune'）永远不参与。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { createBattle } from '../src/core/state.ts';
import { executeMove } from '../src/core/enemyAI.ts';
import { Rng } from '../src/core/rng.ts';
import type { BattleState, EnemyInstance, SummonInstance } from '../src/core/types.ts';

const data = loadGameData();
const tracker = () => ({ unimplemented: new Set<string>(), warnings: [] as string[] });

/** 造一场只有一个敌人的战斗，并把敌人的下一招锁定成「打玩家的纯伤害招式」 */
function mkBattle(seed: number): { st: BattleState; e: EnemyInstance } {
  const st = createBattle(data, { classId: 'sword', enemyIds: ['act1_ooze'], seed, rng: new Rng(seed) });
  const e = st.enemies[0]!;
  const def = data.enemies.get(e.defId)!;
  // 招式的伤害有两种写法：`damage: N` 直接写，或写进 effects 里。这里两种都要认。
  const hit = def.moves.find((mv) =>
    (mv.intent === 'attack' && (mv.damage ?? 0) > 0) ||
    (mv.effects ?? []).some((ef) => (ef as any).op === 'damage' && ((ef as any).target ?? 'player') === 'player'));
  assert.ok(hit, 'act1_ooze 应当有一个打玩家的伤害招式');
  e.nextMoveId = hit!.id;
  return { st, e };
}

let uidSeq = 9000;
/** 嘲讽是写在随从定义的关键词上的（`data.summons.get(defId).keywords`），不是状态 —— 所以要用真的嘲讽随从 */
const TAUNT_ID = 'summon_voidwalker';   // 2026-10-22 随从照搬炉石后的嘲讽随从
function mkMinion(kind: 'minion' | 'rune', hp = 99, defId?: string): SummonInstance {
  const id = defId ?? (kind === 'rune' ? 'summon_rune_totem' : 'summon_chillwind_yeti');
  return {
    uid: uidSeq++, defId: id,
    kind, hp, maxHp: hp, atk: kind === 'rune' ? 0 : 3,
    canAttack: true, hasAttacked: false, statuses: new Map(),
    chargeTurns: null, decayTurns: null, untargetable: kind === 'rune',
  };
}

/** 跑一次敌人招式，返回谁挨了打：'player' 或随从的 uid */
function whoGotHit(seed: number, mk: (st: BattleState) => void): string {
  const { st, e } = mkBattle(seed);
  mk(st);
  const beforeHp = st.player.hp;
  const beforeMinions = new Map(st.summons.map((s) => [s.uid, s.hp]));
  executeMove(data, st, new Rng(seed * 31 + 7), e, tracker());
  if (st.player.hp < beforeHp) return 'player';
  for (const s of st.summons) {
    if ((beforeMinions.get(s.uid) ?? s.hp) > s.hp) return `m${s.uid}`;
  }
  for (const [uid, hp] of beforeMinions) {
    if (!st.summons.some((s) => s.uid === uid)) return `m${uid}`;   // 被打死移出场面也算
  }
  return 'none';
}

test('场上没有随从时，敌人一定打玩家', () => {
  for (let seed = 1; seed <= 20; seed++) {
    assert.equal(whoGotHit(seed, () => {}), 'player');
  }
});

test('1 个随从时，玩家被打的概率约 1/2', () => {
  let player = 0;
  let minion = 0;
  const N = 600;
  for (let seed = 1; seed <= N; seed++) {
    const who = whoGotHit(seed, (st) => { st.summons = [mkMinion('minion')]; });
    if (who === 'player') player++;
    else if (who.startsWith('m')) minion++;
  }
  assert.equal(player + minion, N, '每次都应当有人挨打');
  assert.ok(Math.abs(player / N - 0.5) < 0.06, `1 个随从时玩家被打概率应约 50%，实测 ${(player / N * 100).toFixed(1)}%`);
});

test('3 个随从时，玩家被打的概率约 1/4（越多越均摊）', () => {
  let player = 0;
  const N = 800;
  for (let seed = 1; seed <= N; seed++) {
    const who = whoGotHit(seed, (st) => {
      st.summons = [mkMinion('minion'), mkMinion('minion'), mkMinion('minion')];
    });
    if (who === 'player') player++;
  }
  assert.ok(Math.abs(player / N - 0.25) < 0.06, `3 个随从时玩家被打概率应约 25%，实测 ${(player / N * 100).toFixed(1)}%`);
});

test('符（rune）永远不参与拉怪 —— 敌人只会打玩家或随从', () => {
  let runeHits = 0;
  const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const runes: SummonInstance[] = [];
    const who = whoGotHit(seed, (st) => {
      const r = mkMinion('rune');
      runes.push(r);
      st.summons = [r];
    });
    if (who.startsWith('m') && runes.some((r) => `m${r.uid}` === who)) runeHits++;
  }
  assert.equal(runeHits, 0, '符不该被敌人选中');
});

test('有嘲讽随从时，敌人永远先打嘲讽的那个（拉怪不越过嘲讽）', () => {
  for (let seed = 1; seed <= 200; seed++) {
    let tauntUid = 0;
    let plainUid = 0;
    const who = whoGotHit(seed, (st) => {
      const taunt = mkMinion('minion', 99, TAUNT_ID);
      const plain = mkMinion('minion');
      st.summons = [plain, taunt];
      tauntUid = taunt.uid;
      plainUid = plain.uid;
    });
    assert.equal(who, `m${tauntUid}`, '有嘲讽时必须打嘲讽随从');
    assert.notEqual(who, `m${plainUid}`);
  }
});

test('拉怪只在「可被选中的随从」里挑 —— 已经死掉的随从不参与', () => {
  for (let seed = 1; seed <= 120; seed++) {
    let liveUid = 0;
    let deadUid = 0;
    const who = whoGotHit(seed, (st) => {
      const live = mkMinion('minion');
      const dead = mkMinion('minion', 0);
      dead.hp = 0;
      st.summons = [dead, live];
      liveUid = live.uid;
      deadUid = dead.uid;
    });
    assert.ok(who === 'player' || who === `m${liveUid}`, `不该选中 0 血随从（得到 ${who}）`);
    assert.notEqual(who, `m${deadUid}`);
  }
});
