// 追加 v62 测试：神气制胜 / 滚石 / 劫难 / 连射 / 撕咬
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v62：中立牌 A 级第二批 ───────────
test('神气制胜：每回合第 5 张牌触发一次 AoE 10', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('panache', 10);
  state.energy = 99;
  const hp0 = enemy.hp;
  for (let i = 0; i < 5; i++) {
    const c = makeCard('sword_strike');
    state.hand = [c];
    playCard(data, state, rng, c, enemy, tracker);
  }
  const dmg = hp0 - enemy.hp;
  assert.equal(dmg, 5 * 6 + 10, \`5 张剑击 + 神气制胜 10，应 40，实际 \${dmg}\`);
});

test('滚石：每回合开始 AoE 5 并递增到 10', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('rolling_boulder', 5);
  const hp0 = enemy.hp;
  startPlayerTurn(data, state, rng, tracker);
  assert.equal(hp0 - enemy.hp, 5, '回合开始应造成 5 点');
  assert.equal(getStatus(state.player, 'rolling_boulder'), 10, '应递增到 10');
});

test('劫难：打出攻击牌后加一张随机攻击牌到手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('calamity', 1);
  const before = state.hand.length;
  const c = makeCard('sword_strike');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, state.enemies[0]!, tracker);
  // 打出后手牌 = 原 1 - 1 + 1（劫难）= 1
  assert.equal(state.hand.length, 1, '劫难应补 1 张攻击牌');
  assert.equal(data.cards.get(state.hand[0]!.defId)?.type, 'attack');
});

test('连射：X 费命中 X 次（能量 3 → 30 伤）', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.energy = 3;
  const c = makeCard('neutral_volley');
  state.hand = [c];
  const hp0 = enemy.hp;
  playCard(data, state, rng, c, null, tracker);
  assert.equal(hp0 - enemy.hp, 30, \`X=3 应造成 30 伤害，实际 \${hp0 - enemy.hp}\`);
});

test('撕咬：本场所有撕咬递增 +2', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.energy = 99;
  const m1 = makeCard('neutral_maul');
  state.hand = [m1];
  let hp0 = enemy.hp;
  playCard(data, state, rng, m1, enemy, tracker);
  const dmg1 = hp0 - enemy.hp;
  const m2 = makeCard('neutral_maul');
  state.hand = [m2];
  hp0 = enemy.hp;
  playCard(data, state, rng, m2, enemy, tracker);
  const dmg2 = hp0 - enemy.hp;
  assert.equal(dmg1, 10, '第一张撕咬 5×2=10');
  assert.equal(dmg2, 14, '第二张撕咬 (5+2)×2=14');
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v62 测试');
