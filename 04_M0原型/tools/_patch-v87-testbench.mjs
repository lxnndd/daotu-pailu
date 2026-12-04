// v87：测试平台（木桩人 + 自定义卡组/遗物）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const ENT = ROOT + '/03_数据与原型/source/entities.mjs';
const WEB = ROOT + '/04_M0原型/web/template.html';

// 1) 敌人：木桩人
let ent = readFileSync(ENT, 'utf8');
if (!ent.includes("id: 'test_dummy'")) {
  const start = ent.indexOf('export const enemies = [');
  const end = ent.indexOf('\n];', start);
  if (start < 0 || end < 0) throw new Error('enemies bounds');
  const dummy = `\n  {\n    id: 'test_dummy', zh: '木桩人', en: 'Training Dummy', kind: 'normal', hp: [9999, 9999],\n    behavior: { type: 'loop', seq: ['idle'] },\n    moves: [{ id: 'idle', zh: '站桩', en: 'Idle', intent: 'defend' }],\n    zh_tip: '测试用木桩：不会攻击、血量 9999，用来验证卡牌/遗物机制。',\n  },`;
  ent = ent.slice(0, end) + dummy + ent.slice(end);
  writeFileSync(ENT, ent, 'utf8');
  console.log('敌人：木桩人已加');
}

// 2) template：测试台按钮 + 函数 + 战斗结束分支
let html = readFileSync(WEB, 'utf8');
let n = 0;
const rep = (a, b) => { if (!html.includes(a)) { console.log('未命中:', a.slice(0, 50)); return; } html = html.split(a).join(b); n++; };

// 2.1 顶栏按钮
rep('  <button id="btnDeck">卡组</button>\n  <button id="btnLog">日志</button>',
  '  <button id="btnTest">测试台</button>\n  <button id="btnDeck">卡组</button>\n  <button id="btnLog">日志</button>');

// 2.2 onBattleEnd 测试模式分支
rep('function onBattleEnd() {\n  const st = G.state;',
  `function onBattleEnd() {
  const st = G.state;
  // v87：测试平台 —— 战斗结束直接显示结果并返回测试台
  if (G.testMode) {
    const victory = st.phase === 'victory';
    showOverlay(\`<h2>测试结束</h2>
      <p>\${victory ? '✔ 木桩人被打倒（你赢了）' : '✘ 你倒下了'} · 第 \${st.turn} 回合</p>
      <p>生命 \${st.player.hp}/\${st.player.maxHp} · 格挡 \${st.player.block} · 能量 \${st.energy}</p>
      <p>牌堆：抽牌堆 \${st.drawPile.length} · 弃牌堆 \${st.discardPile.length} · 消耗堆 \${st.exhaustPile.length}</p>
      <div style="margin-top:12px"><button class="primary" id="ovBackTest">返回测试台</button></div>\`);
    G.state = null;
    render();
    document.getElementById('ovBackTest').onclick = () => { G.testMode = false; hideOverlay(); showTestSetup(); };
    return;
  }`);

// 2.3 测试平台函数（插在 showDeck 前）
const fnAnchor = 'function showDeck() {';
const testCode = `// ─────────── 测试平台（v87）：木桩人 + 自定义卡组/遗物 ───────────
let TEST_SETUP = null;
function testSetupInit() {
  if (TEST_SETUP) return;
  const rng = G.rng || new Rng(1);
  const base = createRun(data, { classId: 'sword', seed: 1, rng });
  TEST_SETUP = { classId: 'sword', deck: [...base.deck], relics: [], allUpgraded: false, filter: 'class', search: '' };
}
function showTestSetup() {
  testSetupInit();
  const s = TEST_SETUP;
  const deckCount = s.deck.length;
  const classes = CLASSES.filter((c) => c.id !== 'neutral');
  const tabBtn = (id, label) => \`<button class="cmpTab\${s.filter === id ? ' on' : ''}" data-tab="\${id}">\${label}</button>\`;
  const inFilter = (c) => {
    if (s.filter === 'class') return c.class === s.classId;
    if (s.filter === 'neutral') return c.class === 'neutral';
    if (s.filter === 'special') return c.class === 'special' || c.rarity === 'special';
    if (s.filter === 'status') return c.type === 'status' || c.type === 'curse';
    return true;
  };
  const kw = s.search.trim();
  const all = [...data.cards.values()].filter((c) => inFilter(c) && (!kw || (zhName(c.id) || '').includes(kw) || c.id.includes(kw)));
  const shown = all.slice(0, 160);
  const rows = shown.map((c) => {
    const cnt = s.deck.filter((x) => x === c.id).length;
    return \`<div class="testRow">
      <button data-add="\${c.id}">＋</button>
      <span class="trName">\${zhName(c.id) || c.id}</span>
      <span class="trMeta">\${c.cost === 'X' ? 'X' : c.cost}费 · \${TYPE_ZH[c.type] || c.type}</span>
      <span class="trCnt">×\${cnt}</span>
      <button data-del="\${c.id}">－</button>
    </div>\`;
  }).join('');
  const relicShown = [...data.relics.values()].filter((r) => !kw || (r.zh || '').includes(kw) || r.id.includes(kw)).slice(0, 140);
  const relicRows = relicShown.map((r) => {
    const on = s.relics.includes(r.id);
    return \`<button class="testRelic\${on ? ' on' : ''}" data-relic="\${r.id}">\${relicName(r.id)}</button>\`;
  }).join('');
  showOverlay(\`<h2>测试台</h2>
    <p style="color:var(--fg3)">对面是木桩人（9999 血、不会攻击）。自定义卡组与遗物，直接开打验证机制。</p>
    <div style="margin:8px 0">
      \${classes.map((c) => \`<button class="classBtn\${s.classId === c.id ? ' on' : ''}" data-cls="\${c.id}" style="display:inline-flex;padding:4px 10px;margin-right:6px"><b>\${c.zh}</b></button>\`).join('')}
    </div>
    <div style="margin:8px 0">
      \${tabBtn('class', '本职业')}\${tabBtn('neutral', '中立')}\${tabBtn('special', '特殊')}\${tabBtn('status', '状态诅咒')}\${tabBtn('all', '全部')}
      <input id="testSearch" placeholder="搜索卡名" value="\${kw}" style="margin-left:8px;padding:2px 8px;background:#0d1017;color:#cfd6e4;border:1px solid #2a3140;border-radius:6px">
    </div>
    <div class="testSplit">
      <div><div class="testTitle">卡牌（点 ＋/－ 调整）</div><div class="testList">\${rows || '（没有匹配的卡）'}</div></div>
      <div><div class="testTitle">遗物（点一下加入/移除）</div><div class="testList">\${relicRows || '（没有匹配的遗物）'}</div></div>
    </div>
    <p>卡组 <b>\${deckCount}</b> 张 · 遗物 <b>\${s.relics.length}</b> 件 ·
      <label><input type="checkbox" id="testUp" \${s.allUpgraded ? 'checked' : ''}> 全部升级</label></p>
    <div style="margin-top:10px">
      <button class="primary" id="testStart">开始测试</button>
      <button id="testClose">关闭</button>
    </div>\`);
  // 事件
  document.querySelectorAll('#ovBox [data-cls]').forEach((el) => { el.onclick = () => { s.classId = el.dataset.cls; showTestSetup(); }; });
  document.querySelectorAll('#ovBox [data-tab]').forEach((el) => { el.onclick = () => { s.filter = el.dataset.tab; showTestSetup(); }; });
  const search = document.getElementById('testSearch');
  if (search) search.oninput = () => { s.search = search.value; showTestSetup(); };
  document.querySelectorAll('#ovBox [data-add]').forEach((el) => { el.onclick = () => { if (s.deck.length < 60) s.deck.push(el.dataset.add); showTestSetup(); }; });
  document.querySelectorAll('#ovBox [data-del]').forEach((el) => { el.onclick = () => { const i = s.deck.indexOf(el.dataset.del); if (i >= 0) s.deck.splice(i, 1); showTestSetup(); }; });
  document.querySelectorAll('#ovBox [data-relic]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.relic; const i = s.relics.indexOf(id);
      if (i >= 0) s.relics.splice(i, 1); else s.relics.push(id);
      showTestSetup();
    };
  });
  const up = document.getElementById('testUp');
  if (up) up.onchange = () => { s.allUpgraded = up.checked; };
  document.getElementById('testStart').onclick = () => startTestBattle();
  document.getElementById('testClose').onclick = () => { hideOverlay(); if (G.run && G.run.phase !== 'battle') step(); };
}
function startTestBattle() {
  const s = TEST_SETUP;
  if (!s || !s.deck.length) { flash('先加至少 1 张牌'); return; }
  const rng = G.rng || new Rng(1);
  const run = createRun(data, { classId: s.classId, seed: (Math.random() * 1e9) >>> 0, rng, ascension: 0 });
  run.deck = [...s.deck];
  run.upgraded = s.allUpgraded ? [...s.deck] : [];
  run.relics = [...s.relics];
  run.hp = run.maxHp;
  run.potions = [];
  run.gold = 999;
  run.pendingEventBattle = { enemyIds: ['test_dummy'] };
  run.currentType = 'battle';
  run.phase = 'battle';
  G.run = run;
  G.testMode = true;
  hideOverlay();
  beginBattle();
}

function showDeck() {`;
rep(fnAnchor, testCode);

// 2.4 按钮绑定
rep("document.getElementById('btnDeck').onclick = showDeck;",
  "document.getElementById('btnDeck').onclick = showDeck;\n  document.getElementById('btnTest').onclick = () => showTestSetup();");

// 2.5 CSS
if (!html.includes('.testSplit')) {
  html = html.replace('/* v85：商店中立牌区（左下角） */', `/* v87：测试平台 */
.testSplit{display:flex;gap:14px;align-items:flex-start;margin-top:8px}
.testSplit>div{flex:1;min-width:0}
.testTitle{font-size:13px;color:var(--fg3);margin-bottom:4px}
.testList{max-height:38vh;overflow:auto;border:1px solid #2a3140;border-radius:8px;padding:6px;background:rgba(0,0,0,.15)}
.testRow{display:flex;align-items:center;gap:6px;padding:2px 0;font-size:13px}
.testRow .trName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.testRow .trMeta{color:var(--fg3);font-size:12px}
.testRow .trCnt{color:#ffd479;width:28px;text-align:right}
.testRelic{margin:2px;padding:2px 6px;border-radius:6px;border:1px solid #2a3140;background:#151a24;color:#cfd6e4;font-size:12px;cursor:pointer}
.testRelic.on{border-color:#8a6d2f;background:#2a2438;color:#ffd479}
/* v85：商店中立牌区（左下角） */`);
  console.log('CSS：测试平台');
}
writeFileSync(WEB, html, 'utf8');
console.log('template 替换', n, '处');
