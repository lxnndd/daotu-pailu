// 追加 v61 测试：勒紧 / 永恒铠甲 / 准备时间
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v61：中立牌 A 级第一批（勒紧/永恒铠甲/准备时间）───────────
test('勒紧：本场战斗防御牌额外 4 点格挡', () => {
  const a = openBattle([]);
  a.state.player.statuses.set('defense_block_bonus', 4);
  const g = makeCard('sword_guard');
  a.state.hand = [g];
  a.state.energy = 99;
  a.state.player.block = 0;
  playCard(data, a.state, a.rng, g, null, a.tracker);
  const withFasten = a.state.player.block;

  const b = openBattle([]);
  const g2 = makeCard('sword_guard');
  b.state.hand = [g2];
  b.state.energy = 99;
  b.state.player.block = 0;
  playCard(data, b.state, b.rng, g2, null, b.tracker);
  assert.equal(withFasten - b.state.player.block, 4, \`勒紧应 +4 格挡（无 \${b.state.player.block}，有 \${withFasten}）\`);
});

test('永恒铠甲：回合结束获得 9 格挡并递减 1 层', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('plating', 9);
  state.player.block = 0;
  endPlayerTurn(data, state, rng, tracker);
  assert.ok(state.player.block >= 9, \`覆甲应给 9 格挡，实际 \${state.player.block}\`);
  assert.equal(getStatus(state.player, 'plating'), 8, '覆甲应递减 1 层');
});

test('准备时间：每回合开始获得活力，下一张攻击牌 +N 伤害', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('prep_time', 4);
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(getStatus(state.player, 'vigor'), 4, '回合开始应获得 4 点活力');
  // 攻击牌伤害 +4
  const c = makeCard('sword_strike');
  state.hand = [c];
  state.energy = 99;
  const enemy = state.enemies[0]!;
  const hp0 = enemy.hp;
  playCard(data, state, rng, c, enemy, tracker);
  const dmg = hp0 - enemy.hp;
  assert.equal(getStatus(state.player, 'vigor'), 0, '打出攻击牌后活力应清空');
  assert.ok(dmg > 6, \`剑击基础 6，带活力应更高，实际 \${dmg}\`);
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v61 测试');
