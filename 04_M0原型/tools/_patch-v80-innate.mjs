// v80：实现「固有（Innate）」——战斗开始时必定在起始手牌中；卡面显示「固有」标签
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;
const WEB = `${ROOT}/04_M0原型/web/template.html`;
const TESTS = `${ROOT}/04_M0原型/tests`;

// ───────── 1) engine：起手抽牌前把固有牌移到牌堆顶 ─────────
let eng = readFileSync(`${SRC}/engine.ts`, 'utf8');
const anchor = `  drawCards(data, state, Math.max(0, drawCount), rng);
  setStatus(state.player, 'no_draw', 0);`;
const add = `  // v80：固有（Innate）——战斗开始时必定在起始手牌中：把固有牌移到抽牌堆顶，优先抽出
  if (state.turn === 1) {
    const isInnate = (c: { defId: string; upgraded?: boolean }) => {
      const d = data.cards.get(c.defId);
      if (!d) return false;
      const kws = c.upgraded ? (d.upgrade?.keywords ?? d.keywords) : d.keywords;
      return Array.isArray(kws) && kws.includes('innate');
    };
    const innateCards = state.drawPile.filter(isInnate);
    if (innateCards.length) {
      const set = new Set(innateCards);
      state.drawPile = state.drawPile.filter((c) => !set.has(c));
      state.drawPile.push(...innateCards);
      state.log.push(\`固有：\${innateCards.length} 张固有牌进入起始手牌\`);
    }
  }
  drawCards(data, state, Math.max(0, drawCount), rng);
  setStatus(state.player, 'no_draw', 0);`;
if (!eng.includes(anchor)) throw new Error('engine draw anchor not found');
if (!eng.includes('v80：固有（Innate）')) {
  eng = eng.replace(anchor, add);
  writeFileSync(`${SRC}/engine.ts`, eng, 'utf8');
  console.log('engine：固有牌起手必抽');
}

// ───────── 2) template：卡面显示「固有」标签 ─────────
let html = readFileSync(WEB, 'utf8');
const anchor2 = `function enchantBadgeOf(cardOrId) {`;
const helper2 = `/** v80：固有（Innate）标签 —— 战斗开始时必定在起始手牌中 */
function innateBadgeOf(cardOrId) {
  let innate = false;
  if (cardOrId && typeof cardOrId === 'object') {
    const d = data.cards.get(cardOrId.defId);
    const kws = d ? (cardOrId.upgraded ? (d.upgrade?.keywords ?? d.keywords) : d.keywords) : null;
    innate = Array.isArray(kws) && kws.includes('innate');
  } else if (typeof cardOrId === 'string') {
    const d = data.cards.get(cardOrId);
    innate = !!d && Array.isArray(d.keywords) && d.keywords.includes('innate');
  }
  return innate ? '<div class="enchBadge"><span class="eb e-innate">固有</span></div>' : '';
}
function enchantBadgeOf(cardOrId) {`;
if (!html.includes('function innateBadgeOf')) {
  if (!html.includes(anchor2)) throw new Error('enchant helper anchor not found');
  html = html.replace(anchor2, helper2);
  console.log('template：新增 innateBadgeOf');
}
// CSS
if (!html.includes('.e-innate')) {
  html = html.replace('.enchBadge .e-replay {', '.enchBadge .e-innate { border-color: rgba(140,160,255,.7); background: rgba(140,160,255,.2); color: #c3cdff; }\n.enchBadge .e-replay {');
  console.log('template：固有标签 CSS');
}
// 插入到各卡面（手牌 c / 卡组 d / id 型）
const inserts = [
  ['\${enchantBadgeOf(c)}', '\${enchantBadgeOf(c)}\${innateBadgeOf(c)}'],
  ['\${enchantBadgeOf(d.id)}', '\${enchantBadgeOf(d.id)}\${innateBadgeOf(d.id)}'],
  ['\${enchantBadgeOf(id)}', '\${enchantBadgeOf(id)}\${innateBadgeOf(id)}'],
  ['\${enchantBadgeOf(it.id)}', '\${enchantBadgeOf(it.id)}\${innateBadgeOf(it.id)}'],
  ['\${enchantBadgeOf(gainedCard)}', '\${enchantBadgeOf(gainedCard)}\${innateBadgeOf(gainedCard)}'],
];
let n = 0;
for (const [a, b] of inserts) {
  if (html.includes(a)) { html = html.split(a).join(b); n++; }
}
console.log('卡面固有标签插入处:', n);
writeFileSync(WEB, html, 'utf8');

// ───────── 3) 测试 ─────────
const tp = `${TESTS}/relicFaithful.test.ts`;
let t = readFileSync(tp, 'utf8');
if (!t.includes('固有：牌组中的固有牌开局必在起始手牌')) {
  t += `
// ─────────── v80：固有（Innate）───────────
test('固有：牌组中的固有牌开局必在起始手牌', () => {
  const rng = new Rng(8080);
  const run = createRun(data, { classId: 'sword', seed: 8080, ascension: 0, rng });
  run.deck.push('sword_condemn');
  const st = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 8080, rng, ascension: 0, reviveAllowed: true,
  });
  st.drawPile = run.deck.map((id) => makeCard(id, false));
  st.hand = []; st.discardPile = []; st.exhaustPile = [];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((c) => c.defId === 'sword_condemn'), '固有牌应在起始手牌中');
});

test('固有：升级获得固有的牌也必在起始手牌（计策升级）', () => {
  const rng = new Rng(8081);
  const st = createBattle(data, {
    classId: 'sword', enemyIds: ['act1_ooze'], seed: 8081, rng, ascension: 0, reviveAllowed: true,
  });
  const strat = makeCard('neutral_stratagem', true);
  st.drawPile = [strat, ...Array.from({ length: 10 }, () => makeCard('sword_strike'))];
  st.hand = []; st.discardPile = []; st.exhaustPile = [];
  startBattle(data, st, rng, newTracker());
  assert.ok(st.hand.some((c) => c.defId === 'neutral_stratagem'), '升级后获得固有的牌应在起始手牌');
});
`;
}
writeFileSync(tp, t, 'utf8');
console.log('已加固有测试');
