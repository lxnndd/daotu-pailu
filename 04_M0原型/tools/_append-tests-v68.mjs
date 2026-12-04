// 追加 v68 测试：炼制药水 / 无休手斧 / 流星锤
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
s += `
// ─────────── v68：B 级最后三张 ───────────
test('炼制药水：战斗内获得 1 瓶随机药水', () => {
  const { state, rng, tracker } = openBattle([]);
  const c = makeCard('neutral_alchemize');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, null, tracker);
  assert.ok((state.potionsGranted ?? []).length === 1, \`应获得 1 瓶药水，实际 \${(state.potionsGranted ?? []).length}\`);
  assert.ok(data.potions.has(state.potionsGranted![0]!));
});

test('无休手斧：下回合开始回到手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_thrumming_hatchet');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  assert.ok((state.returnToHandNextTurn ?? []).includes('neutral_thrumming_hatchet'), '应记录回手');
  startPlayerTurn(data, state, rng, tracker);
  assert.ok(state.hand.some((x) => x.defId === 'neutral_thrumming_hatchet'), '下回合应回到手牌');
});

test('流星锤：下回合开始回到手牌', () => {
  const { state, rng, tracker } = openBattle([]);
  const enemy = state.enemies[0]!;
  enemy.hp = 300;
  enemy.maxHp = 300;
  const c = makeCard('neutral_bolas');
  state.hand = [c];
  state.energy = 99;
  playCard(data, state, rng, c, enemy, tracker);
  startPlayerTurn(data, state, rng, tracker);
  assert.ok(state.hand.some((x) => x.defId === 'neutral_bolas'), '下回合应回到手牌');
});
`;
writeFileSync(p, s, 'utf8');
console.log('已追加 v68 测试');
