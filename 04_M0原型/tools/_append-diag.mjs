// 一次性：往诊断测试里追加「休息升级 / 药水满替换」用例
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', '_diag.test.ts');
let s = readFileSync(p, 'utf8');
s = s.replace(
  "import { createBattle, makeCard, getStatus } from '../src/core/state.ts';",
  "import { createBattle, makeCard, getStatus } from '../src/core/state.ts';\nimport { createRun, restUpgrade, resolveUpgrade, grantPotion, resolvePotionReplace, canUpgradeCard } from '../src/core/run.ts';",
);
s += `
test('诊断：休息升级', () => {
  const rng = new Rng(999);
  const run = createRun(data, { classId: 'sword', seed: 999, ascension: 0, rng });
  const ok = restUpgrade(data, run);
  console.log('restUpgrade ok=', ok, 'pendingChoice=', JSON.stringify(run.pendingChoice));
  const id = run.deck.find((x) => canUpgradeCard(data, run, x));
  console.log('可升级牌', id, 'resolveUpgrade=', id ? resolveUpgrade(data, run, id) : null, 'pendingChoice=', JSON.stringify(run.pendingChoice));
});

test('诊断：药水满替换', () => {
  const rng = new Rng(777);
  const run = createRun(data, { classId: 'sword', seed: 777, ascension: 0, rng });
  run.potionSlots = 1;
  run.potions = ['potion_heal_small'];
  const p = grantPotion(data, run, rng, 'common');
  console.log('满槽获得=', p?.id, 'pendingPotion=', JSON.stringify(run.pendingPotion), 'potions=', run.potions.join(','));
  console.log('替换=', resolvePotionReplace(data, run, 'potion_heal_small'), 'potions=', run.potions.join(','), 'pending=', JSON.stringify(run.pendingPotion));
});
`;
writeFileSync(p, s, 'utf8');
console.log('diag appended');
