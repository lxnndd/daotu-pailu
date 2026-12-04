// 拆分探针：分别只带天雷符 / 只带荆棘甲，看每回合敌人掉多少血
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, getStatus } from '../src/core/state.ts';
import { startBattle, newTracker, endPlayerTurn, enemyTurn, endOfRound } from '../src/core/engine.ts';

const data = loadGameData();

function run(label: string, relics: string[]) {
  const rng = new Rng(4242);
  const tracker = newTracker();
  const st = createBattle(data, { classId: 'body', enemyIds: ['act2_blood_crow'], seed: 4242, rng });
  st.relics.push(...relics);
  startBattle(data, st, rng, tracker);
  const enemy = st.enemies[0]!;
  const hp0 = enemy.hp;
  console.log(`\n[${label}] 敌人 hp=${hp0} 荆棘=${getStatus(st.player, 'thorns')} 遗物=${st.relics.join(',')}`);
  for (let round = 1; round <= 2; round++) {
    const h0 = enemy.hp;
    endPlayerTurn(data, st, rng, tracker);
    const h1 = enemy.hp;
    enemyTurn(data, st, rng, tracker);
    const h2 = enemy.hp;
    if (st.phase === 'victory' || st.phase === 'defeat') { console.log('  战斗结束', st.phase); break; }
    endOfRound(data, st, rng, tracker);
    const h3 = enemy.hp;
    console.log(`  第 ${round} 回合：enemy hp ${h0} →[endPlayerTurn] ${h1} →[enemyTurn] ${h2} →[endOfRound] ${h3}`);
  }
}

run('只有天雷符', ['boss_thunder_talisman']);
run('只有荆棘甲', ['boss_thorn_mail']);
run('两者都有', ['boss_thunder_talisman', 'boss_thorn_mail']);
