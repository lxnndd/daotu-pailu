// 验证：洞蝠两种招式在 base_difficulty 缩放下的实际伤害（用于核对意图显示）
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle } from '../src/core/state.ts';
import { computeAttackDamage } from '../src/core/damage.ts';

const data = loadGameData();
const rng = new Rng(12345);
const state = createBattle(data, {
  classId: 'sword', enemyIds: ['act1_bat'], seed: 1, rng, ascension: 0, reviveAllowed: true,
});
const e = state.enemies[0];
const mods = state.mods;
const pct = ((e.kind === 'boss' ? mods.boss_dmg : e.kind === 'elite' ? mods.elite_dmg : mods.enemy_dmg) ?? 0) * 100;
console.log('mods =', JSON.stringify(mods), 'pct =', pct);
for (const move of data.enemies.get('act1_bat').moves) {
  if (!move.damage) continue;
  const dmg = computeAttackDamage({ data, attacker: e, defender: state.player, base: move.damage, pctBonus: pct, relics: state.relics });
  console.log(`move ${move.zh}: base ${move.damage} -> final ${dmg}`);
}
