// 修 v80 第二条测试：本作数据里没有「升级后获得固有」的牌，改为验证固有诅咒
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/tests/relicFaithful.test.ts';
let t = readFileSync(P, 'utf8');
const old = `test('固有：升级获得固有的牌也必在起始手牌（计策升级）', () => {
  const rng = new Rng(8081);
  const st = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 8081, rng, ascension: 0, reviveAllowed: true,
  });
  const strat = makeCard('neutral_stratagem', true);
  st.drawPile = [strat, ...Array.from({ length: 10 }, () => makeCard('sword_strike'))];
  st.hand = []; st.discardPile = []; st.exhaustPile = [];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((c) => c.defId === 'neutral_stratagem'), '升级后获得固有的牌应在起始手牌');
});`;
const neu = `test('固有：固有诅咒（执念·缠身）开局必在起始手牌', () => {
  const rng = new Rng(8081);
  const st = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 8081, rng, ascension: 0, reviveAllowed: true,
  });
  st.drawPile = [makeCard('curse_writhe'), ...Array.from({ length: 10 }, () => makeCard('sword_strike'))];
  st.hand = []; st.discardPile = []; st.exhaustPile = [];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((c) => c.defId === 'curse_writhe'), '固有诅咒应在起始手牌');
  assert.ok((st.log ?? []).some((l) => String(l).includes('固有')), '应记录固有提示');
});`;
if (!t.includes(old)) throw new Error('test anchor not found');
t = t.replace(old, neu);
writeFileSync(P, t, 'utf8');
console.log('v80 第二条测试已替换为固有诅咒');
