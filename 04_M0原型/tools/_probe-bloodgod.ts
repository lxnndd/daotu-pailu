// 探针：验证「血神化身」的回合开始 AoE、以及几个 trigger 型状态是否真的结算
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, getStatus } from '../src/core/state.ts';
import { startBattle, newTracker, endPlayerTurn, enemyTurn, endOfRound, startPlayerTurn } from '../src/core/engine.ts';

const data = loadGameData();
const rng = new Rng(99);
const tracker = newTracker();
const st = createBattle(data, { classId: 'demon', enemyIds: ['act1_bandit_leader'], seed: 99, rng });
startBattle(data, st, rng, tracker);

// 手动挂上「血神化身」10 层（等价于打出这张能力牌）
st.player.statuses.set('turn_start_self_damage_aoe', 10);
const enemyHp0 = st.enemies[0]!.hp;
const playerHp0 = st.player.hp;
console.log('施加后：玩家 hp=%d 敌人 hp=%d  状态层数=%d', playerHp0, enemyHp0, getStatus(st.player, 'turn_start_self_damage_aoe'));

// 结束回合 → 敌人回合 → 回合结算（会进入玩家的下一回合，触发 owner_turn_start）
endPlayerTurn(data, st, rng, tracker);
enemyTurn(data, st, rng, tracker);
endOfRound(data, st, rng, tracker);

const enemyHp1 = st.enemies[0]!.hp;
const playerHp1 = st.player.hp;
console.log('一回合后：玩家 hp=%d（变化 %d）敌人 hp=%d（变化 %d）', playerHp1, playerHp1 - playerHp0, enemyHp1, enemyHp1 - enemyHp0);
console.log(enemyHp0 - enemyHp1 >= 8 ? '✅ 血神化身 AoE 生效' : '❌ 血神化身 AoE 没生效');

// 再直接调一次 startPlayerTurn，排除「回合流程没走到 owner_turn_start」的可能
const hpBefore = st.enemies[0]!.hp;
const pBefore = st.player.hp;
startPlayerTurn(data, st, rng, tracker);
console.log('直接 startPlayerTurn 后：玩家 hp=%d（%d）敌人 hp=%d（%d）', st.player.hp, st.player.hp - pBefore, st.enemies[0]!.hp, st.enemies[0]!.hp - hpBefore);
console.log(hpBefore - st.enemies[0]!.hp >= 8 ? '✅ 触发器本身正常，问题在上一条回合流程' : '❌ 触发器本身没跑');
