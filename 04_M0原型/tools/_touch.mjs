// 手机触摸验收：用 CDP 给 Edge 无头实例发**真实触摸事件**，验证手牌能横滑、
// 点击仍能选中、向上拖动仍能出牌（拖动出牌的动作不受影响）。
// 用法：node tools/_touch.mjs   （产物：web/_m_handscroll.png 与 web/_m_handtap.png）
//
// 为什么不用合成 PointerEvent：合成事件只能验证 JS 逻辑，验证不了 touch-action
// 与浏览器原生滚动之间的关系 —— 而这次要修的正是「横向手势被 JS 吃掉」。
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 场景：进战斗 → 塞 8 张 0 费牌（8 张在 390px 上必然溢出，可滚）──
const SCENE = `(function(){
  let n = 0;
  const t = setInterval(() => {
    n++;
    if (document.querySelectorAll('.classBtn').length && !window.__c1) {
      window.__c1 = 1; document.querySelectorAll('.classBtn')[0].click();
    }
    const r = document.querySelector('.mNode.reach');
    if (r && !window.__c2) { window.__c2 = 1; r.click(); }
    if (typeof G !== 'undefined' && G.state && G.state.phase === 'player_action') {
      clearInterval(t);
      const ids = [...data.cards.keys()].slice(0, 8);
      G.state.hand = ids.map((id, k) => ({ uid: 9500 + k, defId: id, upgraded: false, costOverride: 0 }));
      G.state.energy = 99; G.state.energyMax = 99;
      render();
      window.__ready = true;
    }
  }, 60);
  setTimeout(() => { clearInterval(t); if (!window.__ready) window.__ready = 'timeout'; }, 8000);
})();`;

let html = readFileSync(resolve(root, '三层试玩.html'), 'utf8');
html = html.replace('</body>', `<script>${SCENE}</script></body>`);
writeFileSync(resolve(root, '_touch.html'), html, 'utf8');

const page = 'file:///' + resolve(root, '_touch.html').replace(/\\/g, '/');
// Edge 由外部（pwsh 的 Start-Process）拉起：从 Node 直接 spawn 无头 Edge 在本机会
// 以 0x80000003 立刻退出，改成「外部起、这里只连调试端口」稳得多。
// 端口用 TOUCH_PORT 覆盖，默认 9333。
const PORT = Number(process.env.TOUCH_PORT || 9333);
void EDGE; void spawn;

// ── 极简 CDP 客户端 ──
let ver = null;
for (let i = 0; i < 100 && !ver; i++) {
  try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); }
  catch { await sleep(100); }
}
if (!ver) { console.log(`✗ 调试端口 ${PORT} 不通（先在外部起 Edge）`); process.exit(1); }

const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
let seq = 0;
const pending = new Map();
const events = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
  } else if (m.method) events.push(m);
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  // 关键：用 CDP 的设备模拟把 CSS 视口定成 390×844（Windows 窗口最小宽度顶不住 390，必须走 CDP）
  await S('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await S('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await S('Page.navigate', { url: page });
  await sleep(400);

  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + JSON.stringify(r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  for (let i = 0; i < 100; i++) { if (await ev('window.__ready || false')) break; await sleep(100); }
  const st0 = await ev('window.__ready');
  if (st0 !== true) throw new Error('场景没就绪：__ready=' + JSON.stringify(st0));

  const geo = await ev(`(() => {
    const h = document.getElementById('hand');
    const cards = [...document.querySelectorAll('#hand .card')];
    const r0 = cards[0].getBoundingClientRect();
    const r1 = cards[Math.min(2, cards.length - 1)].getBoundingClientRect();
    return { n: cards.length, scw: h.scrollWidth, clw: h.clientWidth, sl: h.scrollLeft,
             x: Math.round(r0.left + r0.width / 2), y: Math.round(r1.top + r1.height / 2),
             top: Math.round(r0.top) };
  })()`);
  console.log(`初始：手牌 ${geo.n} 张，scrollWidth=${geo.scw} clientWidth=${geo.clw}（溢出 ${geo.scw - geo.clw}px），scrollLeft=${geo.sl}`);

  const touch = (type, pts) => S('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const drag = async (x0, y0, x1, y1, steps = 8) => {
    await touch('touchStart', [{ x: x0, y: y0, id: 1 }]);
    for (let k = 1; k <= steps; k++) {
      await touch('touchMove', [{ x: Math.round(x0 + (x1 - x0) * k / steps), y: Math.round(y0 + (y1 - y0) * k / steps), id: 1 }]);
      await sleep(16);
    }
    await touch('touchEnd', []);
    await sleep(120);
  };

  // ── ① 在手牌上横划（右→左）：手牌应当滚动，且不该出牌/选中 ──
  // 坐标必须落在视口内：之前用 geo.x±大偏移算出过负数坐标，手势跑到屏幕外，
  // 反而触发了浏览器的「右滑返回」，页面被导航走、#hand 变 null —— 探针自己的坑。
  await drag(320, geo.y, 80, geo.y + 2);
  const a = await ev(`(() => { const h = document.getElementById('hand');
    return { sl: h.scrollLeft, hand: G.state.hand.length, sel: G.sel ? G.sel.defId : null,
             ghost: document.querySelectorAll('.ghost').length, url: location.href }; })()`);
  const shot1 = await S('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(root, 'web/_m_handscroll.png'), Buffer.from(shot1.data, 'base64'));
  console.log(`① 横划后：scrollLeft=${a.sl}（应 >200）  手牌=${a.hand}（应仍 8）  选中=${a.sel}（应 null）  幽灵=${a.ghost}（应 0）`);

  // ── ② 往回滑（左→右）：能滑回去，且不能触发浏览器「右滑返回」 ──
  await drag(80, geo.y - 2, 320, geo.y);
  const b = await ev(`({ sl: document.getElementById('hand').scrollLeft, url: location.href })`);
  console.log(`② 反向滑回：scrollLeft=${b.sl}（应明显小于 ${a.sl}）  URL 未变=${b.url === a.url}`);

  // ── ③ 轻点一张牌：仍能选中（点选路线不能被滑动手势破坏）──
  await touch('touchStart', [{ x: geo.x, y: geo.y, id: 2 }]);
  await touch('touchEnd', []);
  await sleep(200);
  const c = await ev(`(() => ({ sel: G.sel ? G.sel.defId : null, hand: G.state.hand.length,
      bar: document.getElementById('pickBar').classList.contains('on') }))()`);
  const shot2 = await S('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(root, 'web/_m_handtap.png'), Buffer.from(shot2.data, 'base64'));
  console.log(`③ 轻点后：选中=${c.sel}（应非 null）  手牌=${c.hand}  提示条=${c.bar}`);

  // ── ④ 竖向拖动：仍然进入拖牌（出现幽灵牌），且不滚动 ──
  await ev('G.sel = null; render();');
  await touch('touchStart', [{ x: geo.x, y: geo.y, id: 3 }]);
  await sleep(16);
  await touch('touchMove', [{ x: geo.x, y: geo.y - 40, id: 3 }]);
  await sleep(16);
  await touch('touchMove', [{ x: geo.x, y: geo.y - 120, id: 3 }]);
  await sleep(80);
  const d1 = await ev(`(() => ({ ghost: document.querySelectorAll('.ghost').length,
      zone: document.getElementById('dropZone').classList.contains('on') }))()`);
  const slMid = await ev('document.getElementById("hand").scrollLeft');
  await touch('touchEnd', []);
  await sleep(120);
  console.log(`④ 竖拖中：幽灵牌=${d1.ghost}（应 1）  投放区=${d1.zone}（应 true）  滚动未被打断 scrollLeft=${slMid}`);
  console.log(`   竖拖结束：手牌=${await ev('G.state.hand.length')}`);
} finally {
  try { ws.close(); } catch { /* ignore */ }
}
