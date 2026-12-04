// 临时诊断：验证「五职业招牌起始遗物」是否真的在战斗开始生效。
// 起因：把百符囊从 1 个符加强到 2 个符 + 6 格挡后，400 局复测的符修数字一字未变，
// 怀疑 combat_start 触发根本没跑（而不是数值不够）。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun } from '../src/core/run.ts';
import { createBattle } from '../src/core/state.ts';
import { startBattle } from '../src/core/engine.ts';
import { newTracker } from '../src/core/engine.ts';

const data = await loadGameData();
const act1: any = data.encounters.get(1);
const enemyIds: string[] = act1.easy_pool[0].enemies ?? act1.easy_pool[0];

console.log('一层简单池第一组 =', JSON.stringify(enemyIds));

for (const classId of ['sword', 'talisman', 'alchemy', 'body', 'demon']) {
  const rng = new Rng(1234);
  const run = createRun(data, { classId, seed: 1234, ascension: 0, rng });
  const relics = run.relics
    .map((id: string) => `${id}(${data.relics.get(id)?.zh ?? '?'})`)
    .join(' + ');

  const state = createBattle(data, {
    classId, enemyIds, seed: 1234, rng,
    deckCardIds: [...run.deck], upgradedIds: [...run.upgraded],
    startHp: run.hp, relicIds: [...run.relics],
    ascension: run.mods, reviveAllowed: true,
  } as any);
  startBattle(data, state, rng, newTracker(), []);

  const minions = state.summons.filter((s: any) => s.kind === 'minion').length;
  const runes = state.summons.filter((s: any) => s.kind === 'rune');
  console.log(
    `${classId.padEnd(9)} 遗物=${relics}\n` +
    `          开局 → 格挡 ${state.player.block} · 力量 ${state.player.statuses.get('strength') ?? 0}` +
    ` · 随从 ${minions} · 符 ${runes.length}${runes.length ? '（' + runes.map((r: any) => r.zh ?? r.defId).join('、') + '）' : ''}` +
    ` · 敌人中毒 ${state.enemies.map((e: any) => e.statuses.get('poison') ?? 0).join('/')}`,
  );
}
