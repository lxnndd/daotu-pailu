// 追加 v66 测试：发现/飞溅/探寻打击/花样百出/大奖/秘密技法
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v66：中立牌 B 级第二批 ───────────
test('发现：3 张候选、本回合免费', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_discovery');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length === 3, '应产生 3 张候选');
  assert.equal(pc.free, true, '候选牌本回合免费');
  choosePendingCard(data, state, rng, pc.choices[0]!);
  const picked = state.hand[state.hand.length - 1]!;
  assert.equal(picked.costOverride, 0, '选中的牌费用应为 0');
});

test('飞溅：候选限定其他职业攻击牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_splash');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length === 3);
  for (const id of pc!.choices) {
    const d = data.cards.get(id)!;
    assert.equal(d.type, 'attack', '候选应为攻击牌');
    assert.notEqual(d.class, 'sword', '候选应为其他职业');
    assert.notEqual(d.class, 'neutral');
  }
});

test('探寻打击：候选来自抽牌堆', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  state.drawPile = [makeCard('sword_strike'), makeCard('sword_guard'), makeCard('sword_thrust')];
  const c = makeCard('neutral_seeker_strike');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length === 3);
  for (const id of pc!.choices) assert.ok(state.drawPile.some((x) => x.defId === id), \`候选 \${id} 应来自抽牌堆\`);
});

test('花样百出：加入无色牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_jack_of_all_trades');
  state.hand = [c];
  state.energy = 99;
  const before = state.hand.length;
  playCard(data, state, rng, c, null, tracker);
  // 自己消耗后手牌应为 before-1+1
  assert.equal(state.hand.length, before, '应加入 1 张牌');
  const added = state.hand[state.hand.length - 1]!;
  assert.equal(data.cards.get(added.defId)?.class, 'neutral', '应为无色牌');
});

test('大奖：加入的 3 张牌都是 0 费', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_jackpot');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  const added = state.hand.slice(-3);
  assert.equal(added.length, 3, '应加入 3 张');
  for (const x of added) assert.equal(data.cards.get(x.defId)?.cost, 0, \`\${x.defId} 应为 0 费\`);
});

test('秘密技法：候选限定技能牌且来自抽牌堆', () => {
  const { state, rng, tracker } = openBattle([]);
  state.drawPile = [makeCard('sword_guard'), makeCard('sword_charge'), makeCard('sword_guard')];
  const c = makeCard('neutral_secret_technique');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  const pc = state.pendingCardChoose;
  assert.ok(pc && pc.choices.length >= 1);
  for (const id of pc!.choices) assert.equal(data.cards.get(id)?.type, 'skill');
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v66 测试');
