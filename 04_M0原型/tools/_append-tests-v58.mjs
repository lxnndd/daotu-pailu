// 追加 v58 附魔测试（迅捷 / 华彩）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v58：官方附魔「迅捷 / 华彩」───────────
test('迅捷附魔：第一次打出时抽 X 张牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('sword_strike');
  c.enchant = { type: 'swift', value: 2 };
  state.hand = [c];
  state.drawPile = [makeCard('sword_guard'), makeCard('sword_guard'), makeCard('sword_guard')];
  state.energy = 99;
  const hand0 = state.hand.length;
  playCard(data, state, rng, c, state.enemies[0]!, tracker);
  assert.equal(state.hand.length, hand0 - 1 + 2, '第一次打出应抽 2 张');
  assert.equal(c.swiftUsed, true, '应标记已触发');
});

test('华彩附魔：每场战斗可重放一次（伤害翻倍）', () => {
  const a = openBattle([]);
  const c = makeCard('sword_strike');
  c.enchant = { type: 'glam', value: 1 };
  a.state.hand = [c];
  a.state.energy = 99;
  const e1 = a.state.enemies[0]!;
  const hp1 = e1.hp;
  playCard(data, a.state, a.rng, c, e1, a.tracker);
  const dmg = hp1 - e1.hp;

  const b = openBattle([]);
  const c2 = makeCard('sword_strike');
  b.state.hand = [c2];
  b.state.energy = 99;
  const e2 = b.state.enemies[0]!;
  const hp2 = e2.hp;
  playCard(data, b.state, b.rng, c2, e2, b.tracker);
  assert.equal(dmg, (hp2 - e2.hp) * 2, \`华彩应重放一次（无附魔 \${hp2 - e2.hp}，有 \${dmg}）\`);
  assert.equal(c.glamUsed, true, '应标记已重放');
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v58 附魔测试');
