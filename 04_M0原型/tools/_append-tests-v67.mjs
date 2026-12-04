// 追加 v67 测试：熵/计策/怀旧/孤注一掷/应急按钮/深谋远虑
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s = s.replace(
  "import { applyRunEnchants } from '../src/sim/bot.ts';",
  "import { applyRunEnchants } from '../src/sim/bot.ts';\nimport { applyDamage } from '../src/core/damage.ts';",
);
s = s.replace(
  "import { createBattle, makeCard, getStatus, effectsOf } from '../src/core/state.ts';",
  "import { createBattle, makeCard, getStatus, effectsOf, drawCards } from '../src/core/state.ts';",
);
s += `
// ─────────── v67：中立牌 B 级第三批 ───────────
test('怀旧：每回合首张攻击/技能牌置于抽牌堆顶', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.player.statuses.set('nostalgia', 1);
  state.nostalgiaUsedThisTurn = false;
  state.drawPile = [];
  state.discardPile = [];
  const c = makeCard('sword_strike');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  assert.ok(state.drawPile.some((x) => x.uid === c.uid), '第一张攻击牌应在抽牌堆');
  assert.equal(state.discardPile.length, 0, '不应进弃牌堆');
  assert.equal(state.nostalgiaUsedThisTurn, true);
});

test('孤注一掷：受到未格挡攻击伤害立刻死亡', () => {
  const { state } = openBattle([]);
  state.player.hp = 40;
  state.player.block = 0;
  state.player.statuses.set('gambit', 1);
  applyDamage(data, state, state.player, 5, { isAttack: true });
  assert.equal(state.player.hp, 0, '应立刻死亡');
});

test('应急按钮：2 回合内无法从卡牌获得格挡', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('no_card_block', 2);
  state.player.block = 0;
  const g = makeCard('sword_guard');
  state.hand = [g];
  state.energy = 99;
  playCard(data, state, rng, g, null, tracker);
  assert.equal(state.player.block, 0, '禁格挡期间不应获得格挡');
});

test('深谋远虑：抽 2 张并把 1 张手牌放回抽牌堆顶', () => {
  const { state, rng, tracker } = openBattle([]);
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_strike')];
  const c = makeCard('neutral_thinking_ahead');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  assert.ok(state.pendingPick && state.pendingPick.returnTop === 1, '应挂起放回牌堆顶的待办');
  const victim = state.hand[0]!;
  const dc = state.drawPile.length;
  pickFromHand(data, state, rng, victim);
  assert.equal(state.drawPile.length, dc + 1, '应放回抽牌堆');
  assert.equal(state.pendingPick, null);
});

test('熵：回合开始变化 1 张手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  state.player.statuses.set('entropy', 1);
  state.hand = [makeCard('sword_strike'), makeCard('sword_strike')];
  startPlayerTurn(data, state, rng, tracker);
  assert.ok((state.log || []).some((l) => String(l).includes('熵')), '应记录熵的变化');
});

test('计策：洗牌时从抽牌堆随机 3 张选 1', () => {
  const { state, rng } = openBattle([]);
  state.player.statuses.set('stratagem', 1);
  state.drawPile = [];
  state.discardPile = [makeCard('sword_strike'), makeCard('sword_guard'), makeCard('sword_thrust')];
  // 触发抽牌（drawPile 空 → 洗牌）
  drawCards(data, state, 1, rng);
  assert.ok(state.pendingCardChoose && state.pendingCardChoose.choices.length >= 1, '洗牌应产生候选');
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v67 测试');
