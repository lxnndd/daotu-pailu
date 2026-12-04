// 追加 v64 测试：横祸 / 贪婪之手 / 均衡 / 箭雨
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v64：中立牌 B 级第一批 ───────────
test('横祸：随机打出抽牌堆的 2 张牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  state.hand = [makeCard('neutral_catastrophe')];
  state.energy = 99;
  const hp0 = enemy.hp;
  playCard(data, state, rng, state.hand[0]!, null, tracker);
  assert.equal(hp0 - enemy.hp, 12, \`应随机打出 2 张剑击（12 伤），实际 \${hp0 - enemy.hp}\`);
  assert.equal(state.drawPile.length, 0, '抽牌堆应被清空');
});

test('贪婪之手：斩杀时获得 20 金币', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 5;
  enemy.maxHp = 40;
  state.gold = 0;
  const c = makeCard('neutral_hand_of_greed');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  assert.equal(state.gold, 20, \`斩杀应 +20 金币，实际 \${state.gold}\`);
});

test('均衡：获得格挡并本回合保留手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_equilibrium');
  state.hand = [c, makeCard('sword_guard')];
  state.energy = 99;
  state.player.block = 0;
  playCard(data, state, rng, c, null, tracker);
  assert.ok(state.player.block >= 13, \`均衡应给 13 格挡，实际 \${state.player.block}\`);
  assert.equal(getStatus(state.player, 'retain_this_turn'), 1);
  endPlayerTurn(data, state, rng, tracker);
  assert.ok(state.hand.length > 0, '本回合应保留手牌');
});

test('箭雨：造成 12 伤害并保留手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_salvo');
  state.hand = [c];
  state.energy = 99;
  const hp0 = enemy.hp;
  playCard(data, state, rng, c, enemy, tracker);
  assert.equal(hp0 - enemy.hp, 12);
  assert.equal(getStatus(state.player, 'retain_this_turn'), 1);
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v64 测试');
