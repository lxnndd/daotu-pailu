// v85：商店货架测试（6 职业 + 3 中立 + 3 遗物 + 3 药水 + 删牌）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/tests/relicRarity.test.ts';
let t = readFileSync(P, 'utf8');
if (!t.includes('商店货架')) {
  t += `
test('商店货架：6 张职业牌 + 3 张中立牌 + 3 遗物 + 3 药水 + 删牌', () => {
  const { rng, run } = newRun(20261030);
  const shop = buildShop(data, run, rng);
  const cards = shop.filter((it) => it.kind === 'card');
  const classCards = cards.filter((it) => data.cards.get(it.id).class === run.classId);
  const neutral = cards.filter((it) => data.cards.get(it.id).class === 'neutral');
  assert.equal(classCards.length, 6, '应有 6 张职业牌');
  assert.equal(neutral.length, 3, '应有 3 张中立牌');
  assert.equal(shop.filter((it) => it.kind === 'relic').length, 3, '应有 3 件遗物');
  assert.equal(shop.filter((it) => it.kind === 'potion').length, 3, '应有 3 瓶药水');
  assert.equal(shop.filter((it) => it.kind === 'removal').length, 1, '应有 1 个删牌服务');
});
`;
  writeFileSync(P, t, 'utf8');
  console.log('已加商店货架测试');
}
