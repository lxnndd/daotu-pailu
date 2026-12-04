// 探针：v4 玩家反馈的 3 个数值/结算问题
// ① 敌人攻击被荆棘反杀后，战斗是否立即判胜利（不该再进入玩家回合）
// ② 血印（回合开始失 2 血）+ 血魔印（失血转格挡）是否联动
// ③ 只有天雷符 + 荆棘甲、不出牌时，敌人每回合到底掉多少血
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, getStatus, addStatus } from '../src/core/state.ts';
import { startBattle, newTracker, endPlayerTurn, enemyTurn, endOfRound, startPlayerTurn } from '../src/core/engine.ts';

const data = loadGameData();
const tracker = newTracker();

function mk(enemyIds: string[], relics: string[] = []) {
  const rng = new Rng(2026);
  const st = createBattle(data, { classId: 'demon', enemyIds, seed: 2026, rng });
  st.relics.push(...relics);   // 必须在 startBattle 之前，combat_start 系遗物才会触发
  startBattle(data, st, rng, tracker);
  return { st, rng };
}

// ── ① 荆棘反杀 ──
{
  const { st, rng } = mk(['act1_ooze']);
  addStatus(st.player, 'thorns', 99);
  const enemy = st.enemies[0]!;
  console.log('① 荆棘反杀：敌人 hp=%d 玩家 hp=%d', enemy.hp, st.player.hp);
  endPlayerTurn(data, st, rng, tracker);
  enemyTurn(data, st, rng, tracker);
  console.log('   enemyTurn 后：敌人 hp=%d 阶段=%s', enemy.hp, st.phase);
  if (!['victory', 'defeat'].includes(st.phase)) {
    endOfRound(data, st, rng, tracker);
    console.log('   endOfRound 后：阶段=%s', st.phase);
    if (!['victory', 'defeat'].includes(st.phase)) {
      startPlayerTurn(data, st, rng, tracker);
      console.log('   ⚠ 又开了玩家回合：turn=%d 阶段=%s', st.turn, st.phase);
    }
  }
  console.log(st.phase === 'victory' ? '   ✅ 立即判胜利' : '   ❌ 没有立即结算');
}

// ── ② 血印 + 血魔印 ──
{
  const { st, rng } = mk(['act1_ooze']);
  st.relics.push('boss_blood_seal', 'basic_demon_seal');
  st.player.block = 0;
  const hp0 = st.player.hp;
  console.log('\n② 血印+血魔印：开局 hp=%d block=%d', hp0, st.player.block);
  endPlayerTurn(data, st, rng, tracker);
  enemyTurn(data, st, rng, tracker);
  endOfRound(data, st, rng, tracker);
  // endOfRound 里会开新回合（owner_turn_start 触发血印）
  console.log('   一回合后：hp=%d block=%d（若联动，失 2 血应换 6 格挡）', st.player.hp, st.player.block);
}

// ── ③ 天雷符 + 荆棘甲，不出牌 ──
{
  const { st, rng } = mk(['act1_ooze'], ['boss_thunder_talisman', 'boss_thorn_mail']);
  const enemy = st.enemies[0]!;
  console.log('\n③ 天雷符+荆棘甲：敌人 hp=%d（荆棘 %d 层）', enemy.hp, getStatus(st.player, 'thorns'));
  const hp0 = enemy.hp;
  for (let round = 0; round < 2; round++) {
    endPlayerTurn(data, st, rng, tracker);
    enemyTurn(data, st, rng, tracker);
    if (st.phase === 'victory' || st.phase === 'defeat') { console.log('   第 %d 回合结束战斗：%s', round + 1, st.phase); break; }
    endOfRound(data, st, rng, tracker);
    console.log('   第 %d 回合后敌人 hp=%d（累计 -%d）玩家 hp=%d', round + 1, enemy.hp, hp0 - enemy.hp, st.player.hp);
  }
}
