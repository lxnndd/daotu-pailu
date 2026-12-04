// 追加 v75 测试：钓鱼竿拾取不升级、涅奥的牺牲归入先古池
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
if (!s.includes('takeRelicChoice')) {
  s = s.replace(
    "import { createRun, gainGold, grantPotion, restHeal, restCook, pendingCardRewardCount, takeCardRewardPick, rollCardRewardChoices, resolveRemove, finishBattle, rerollReward, sacrificeReward, applyEventOption, resolveEventBattle } from '../src/core/run.ts';",
    "import { createRun, gainGold, grantPotion, restHeal, restCook, pendingCardRewardCount, takeCardRewardPick, rollCardRewardChoices, resolveRemove, finishBattle, rerollReward, sacrificeReward, applyEventOption, resolveEventBattle, takeRelicChoice } from '../src/core/run.ts';",
  );
}
s += `
// ─────────── v75：拾取不触发战斗类遗物 / 涅奥的牺牲归属 ───────────
test('钓鱼竿：拾取时不立刻升级（只在每 3 场普通战斗胜利后升级）', () => {
  const rng = new Rng(7575);
  const run = createRun(data, { classId: 'sword', seed: 7575, ascension: 0, rng });
  const before = [...run.upgraded];
  takeRelicChoice(data, run, rng, 'relic_fishing_rod');
  assert.ok(run.relics.includes('relic_fishing_rod'), '应获得钓鱼竿');
  assert.deepEqual(run.upgraded, before, '拾取时不应升级任何牌');
});

test('涅奥的牺牲：归入涅奥诅咒池，不会出现在普通随机池', () => {
  const sac = data.relics.get('relic_neows_sacrifice');
  assert.ok(sac, '数据里应有涅奥的牺牲');
  assert.equal(sac.ancient_group, 'neow_curse');
  assert.equal(sac.ancient_act, 1);
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v75 测试');
