// 追加 v63 测试：狠揍 / 乱战 / 未掘宝石（Replay）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v63：中立牌 A 级最后三张 ───────────
test('狠揍：从弃牌堆随机打出 3 张攻击牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.discardPile = [makeCard('sword_strike'), makeCard('sword_strike'), makeCard('sword_strike')];
  state.hand = [makeCard('neutral_beat_down')];
  state.energy = 99;
  const hp0 = enemy.hp;
  playCard(data, state, rng, state.hand[0]!, null, tracker);
  assert.equal(hp0 - enemy.hp, 18, \`3 张剑击应造成 18 伤害，实际 \${hp0 - enemy.hp}\`);
  assert.equal(state.discardPile.filter((c) => c.defId === 'sword_strike').length, 3, '打出的牌应回到弃牌堆');
});

test('乱战：每回合开始打出抽牌堆顶部的牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('mayhem', 1);
  state.drawPile = [makeCard('sword_strike')];
  const hp0 = enemy.hp;
  startPlayerTurn(data, state, rng, tracker);
  assert.ok(hp0 - enemy.hp >= 6, \`乱战应打出顶部剑击（掉血 \${hp0 - enemy.hp}）\`);
});

test('未掘宝石：抽牌堆随机牌获得重放 2，打出结算 3 次', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 500;
  enemy.maxHp = 500;
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_guard')];
  const gem = makeCard('neutral_hidden_gem');
  state.hand = [gem];
  state.energy = 99;
  playCard(data, state, rng, gem, null, tracker);
  const enchanted = state.drawPile.find((c) => c.enchant?.type === 'replay');
  assert.ok(enchanted, '抽牌堆里应有一张牌获得重放');
  assert.equal(enchanted!.enchant?.value, 2);
  // 把这张牌抽出并打出：应结算 3 次（1 次 + 重放 2）
  state.hand = [enchanted!];
  state.drawPile = [];
  const hp0 = enemy.hp;
  playCard(data, state, rng, enchanted!, enemy, tracker);
  const dmg = hp0 - enemy.hp;
  if (enchanted!.defId === 'sword_strike') {
    assert.equal(dmg, 6 * 3, \`重放 2 应结算 3 次（实际 \${dmg}）\`);
  } else {
    assert.ok(state.player.block >= 5 * 3, '防御牌重放 2 应 3 次格挡');
  }
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v63 测试');
