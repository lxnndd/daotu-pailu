// 商店布局冒烟：注入一份假商品 → 调 showShop() → 检查四个区块的结构
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.PROBE_PORT || 9365);
const URL = process.env.PROBE_URL || 'http://47.105.123.182:8728/';

let ver = null;
for (let i = 0; i < 100 && !ver; i++) {
  try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); }
  catch { await sleep(100); }
}
if (!ver) { console.log(`✗ 调试端口 ${PORT} 不通`); process.exit(1); }
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description ?? ''));
});
const send = (method, params = {}, sid) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) })); });

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await S('Page.navigate', { url: URL });
  await sleep(6000);
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'EVAL_ERROR: ' + JSON.stringify(r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expr, ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await ev(expr); if (v) return v; await sleep(300); } return null; };
  await waitFor('document.querySelectorAll(".classBtn").length');
  await ev('document.querySelectorAll(".classBtn")[0].click()');
  await sleep(1200);
  const relicPick = await waitFor('document.querySelectorAll("#ovStartRelics .relicPick").length', 5000);
  if (relicPick) {
    await ev('document.querySelector("#ovStartRelics .relicPick").click()');
    await sleep(800);
    await ev('(() => { const b = document.getElementById("ovNext"); if (b) b.click(); return true; })()');
    await sleep(800);
  }
  const injected = await ev(`(() => {
    const cardId = [...data.cards.keys()].find((id) => data.cards.get(id).type === 'attack' && data.cards.get(id).rarity !== 'basic');
    const potion = [...data.potions.keys()][0];
    const relic = [...data.relics.keys()][0];
    G.run.shop = [
      { kind: 'card', id: cardId, price: 50, sold: false },
      { kind: 'potion', id: potion, price: 30, sold: false },
      { kind: 'relic', id: relic, price: 100, sold: false },
      { kind: 'removal', price: 75, sold: false },
    ];
    showShop();
    return G.run.shop.map((x) => x.kind + ':' + x.id).join(', ');
  })()`);
  console.log('注入:', injected);
  await sleep(800);
  const info = await ev(`(() => ({
    injected: true,
    cards: document.querySelectorAll('.shopCards .shopCard').length,
    cols: document.querySelectorAll('.shopBottom .shopCol').length,
    cells: document.querySelectorAll('.shopBottom .shopCell').length,
    titles: [...document.querySelectorAll('.shopCell .scTitle')].map((x) => x.textContent.trim()),
    cardW: document.querySelector('.shopCard') ? Math.round(document.querySelector('.shopCard').getBoundingClientRect().width) : 0,
    cellW: document.querySelector('.shopCell') ? Math.round(document.querySelector('.shopCell').getBoundingClientRect().width) : 0,
    ovOn: document.getElementById('ov').classList.contains('on'),
    ovHead: document.getElementById('ovBox').innerHTML.slice(0, 260),
  }))()`);
  console.log('=== 商店布局 ===');
  console.log(JSON.stringify(info, null, 1));
  console.log(`异常 ${errors.length} 条`);
  for (const e of errors.slice(0, 5)) console.log('  ✗ ' + e);
  const ok = info && info.cards >= 1 && info.cols === 3 && info.cells >= 3 && errors.length === 0;
  console.log(ok ? '✅ 商店布局通过（顶部卡牌 + 底部三格）' : '❌ 商店布局不符合预期');
  if (!ok) process.exitCode = 1;
} catch (e) {
  console.error('探针失败:', e.message); process.exitCode = 1;
} finally { try { ws.close(); } catch { /* ignore */ } }
