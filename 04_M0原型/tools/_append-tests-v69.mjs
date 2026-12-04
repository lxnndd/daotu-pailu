// 追加 v69 测试：事件触发战斗
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s = s.replace(
  "import { createRun, gainGold, grantPotion, restHeal, restCook, pendingCardRewardCount, takeCardRewardPick, rollCardRewardChoices, resolveRemove, finishBattle, rerollReward, sacrificeReward } from '../src/core/run.ts';",
  "import { createRun, gainGold, grantPotion, restHeal, restCook, pendingCardRewardCount, takeCardRewardPick, rollCardRewardChoices, resolveRemove, finishBattle, rerollReward, sacrificeReward, applyEventOption, resolveEventBattle } from '../src/core/run.ts';",
);
s += `
// ─────────── v69：事件触发战斗 ───────────
test('事件战斗：选项挂起战斗，胜利后 onWin 结算', () => {
  const rng = new Rng(20261023);
  const run = createRun(data, { classId: 'sword', seed: 20261023, ascension: 0, rng });
  const events = (data as { events?: { id: string; options: { battle?: unknown; [k: string]: unknown }[] }[] }).events ?? [];
  const ev = events.find((e) => e.id === 'sts2_battleworn_dummy');
  assert.ok(ev, '应有训练假人事件');
  const opt = ev.options.find((o) => o.battle) as never;
  assert.ok(opt, '训练假人应有带 battle 的选项');
  const potions0 = run.potions.length;
  applyEventOption(data, run, opt, rng);
  assert.ok(run.pendingEventBattle, '应挂起事件战斗');
  assert.equal(run.phase, 'battle');
  const text = resolveEventBattle(data, run, rng, true);
  assert.equal(run.pendingEventBattle, null, '结算后应清空');
  assert.equal(run.phase, 'event_result');
  assert.ok(typeof text === 'string' && text.length > 0, '应返回事件结果文案');
  assert.ok(run.potions.length > potions0, '胜利 onWin 应获得药水');
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v69 测试');
