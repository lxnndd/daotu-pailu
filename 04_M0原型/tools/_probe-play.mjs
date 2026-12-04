// 线上交互冒烟：打开线上页面 → 选职业 → 进地图 → 点一个节点，确认没有 JS 异常
// 用法：PROBE_PORT=9362 PROBE_URL=http://47.105.123.182:8728/ node tools/_probe-play.mjs
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.PROBE_PORT || 9362);
const URL = process.env.PROBE_URL || 'http://47.105.123.182:8728/';

let ver = null;
for (let i = 0; i < 100 && !ver; i++) {
  try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); }
  catch { await sleep(100); }
}
if (!ver) { console.log(`✗ 调试端口 ${PORT} 不通`); process.exit(1); }

const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push(`${d.text} ${d.exception?.description ?? ''}`.slice(0, 400));
  }
});
const send = (method, params = {}, sid) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
});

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
    if (r.exceptionDetails) return 'EVAL_ERROR: ' + r.exceptionDetails.text;
    return r.result.value;
  };
  const waitFor = async (expr, ms = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = await ev(expr);
      if (v) return v;
      await sleep(300);
    }
    return null;
  };

  const step = [];
  step.push('开始界面=' + (await waitFor('document.querySelectorAll(".classBtn").length', 8000) ? 'yes' : 'no'));
  await ev('document.querySelectorAll(".classBtn")[0].click()');
  await sleep(1500);
  // 第一层开局也有先古遗物：选一件后才进地图
  const relicPick = await waitFor('document.querySelectorAll("#ovStartRelics .relicPick").length', 5000);
  step.push('开局先古遗物候选=' + (relicPick || 0));
  if (relicPick) {
    await ev('document.querySelector("#ovStartRelics .relicPick").click()');
    await sleep(900);
    // 选完会立刻弹「获得遗物」，点「收下」再进地图
    const gained = await ev('(() => { const b = document.getElementById("ovNext"); if (b) { b.click(); return true; } return false; })()');
    step.push('获得遗物弹窗=' + (gained ? 'yes' : 'no'));
    await sleep(900);
  }
  step.push('地图可达节点=' + (await waitFor('document.querySelectorAll(".mNode.reach").length', 8000)));
  const ver2 = await ev('(typeof VERSION !== "undefined" ? VERSION : "?") + "|" + document.getElementById("tTitle").textContent');
  step.push('版本/标题=' + ver2);
  await ev('document.querySelector(".mNode.reach") && document.querySelector(".mNode.reach").click()');
  await sleep(2500);
  const battle = await ev(`(() => ({
    hand: document.querySelectorAll('#hand .card').length,
    enemies: document.querySelectorAll('#enemies .enemy').length,
    overlay: document.getElementById('ov').classList.contains('on'),
    text: document.body.innerText.slice(0, 120).replace(/\\n/g, ' '),
  }))()`);
  step.push('进入节点后=' + JSON.stringify(battle));

  console.log('=== 交互冒烟 ===');
  for (const s of step) console.log('  ' + s);
  console.log(`\n=== JS 异常（${errors.length}）===`);
  for (const e of errors.slice(0, 10)) console.log('  ✗ ' + e);
  const ok = errors.length === 0 && battle && (battle.hand > 0 || battle.overlay);
  console.log(`\n${ok ? '✅ 交互冒烟通过' : '❌ 交互冒烟失败'}`);

  const shot = await S('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(HERE, '..', 'web', '_live_play.png'), Buffer.from(shot.data, 'base64'));
  console.log('截图：web/_live_play.png');
  if (!ok) process.exitCode = 1;
} catch (e) {
  console.error('探针失败:', e.message);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch { /* ignore */ }
}
