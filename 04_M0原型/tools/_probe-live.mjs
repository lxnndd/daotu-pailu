// 线上页面体检：在真实浏览器里打开线上地址，抓 JS 异常并判断首屏是否正常渲染
// 用法：先外部起 Edge 调试实例（端口 9361），再 `PROBE_PORT=9361 node tools/_probe-live.mjs`
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.PROBE_PORT || 9361);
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
const logs = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push(`${d.text} ${d.exception?.description ?? ''} @${d.url}:${d.lineNumber + 1}:${d.columnNumber + 1}`);
  } else if (m.method === 'Log.entryAdded') {
    const e = m.params.entry;
    if (e.level === 'error') errors.push(`[log] ${e.text} ${e.url ?? ''}`);
    else logs.push(`[${e.level}] ${e.text}`);
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push('[console] ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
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
  await S('Page.enable'); await S('Runtime.enable'); await S('Log.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await S('Page.navigate', { url: URL });
  await sleep(8000);

  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'EVAL_ERROR: ' + JSON.stringify(r.exceptionDetails.text);
    return r.result.value;
  };
  const info = await ev(`(() => ({
    title: document.title,
    text: document.body.innerText.slice(0, 400),
    classBtn: document.querySelectorAll('.classBtn').length,
    overlayOn: !!document.getElementById('ov') && document.getElementById('ov').classList.contains('on'),
    hasStart: !!document.querySelector('#ovClasses'),
    scripts: document.scripts.length,
    scriptLens: [...document.scripts].map((s) => s.textContent.length),
    htmlLen: document.documentElement.outerHTML.length,
    bodyLen: document.body.innerHTML.length,
    bundleStart: document.documentElement.outerHTML.indexOf('CORE_BUNDLE'),
    hasRaw: document.documentElement.outerHTML.includes('const RAW ='),
  }))()`);
  console.log('=== 页面状态 ===');
  console.log(JSON.stringify(info, null, 1));
  console.log(`\n=== JS 异常（${errors.length}）===`);
  for (const e of errors.slice(0, 15)) console.log('  ✗ ' + e);
  if (logs.length) {
    console.log(`\n=== 其它日志（前 5 条）===`);
    for (const l of logs.slice(0, 5)) console.log('  ' + l);
  }
  const shot = await S('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(HERE, '..', 'web', '_live_check.png'), Buffer.from(shot.data, 'base64'));
  console.log('\n截图：web/_live_check.png');
} catch (e) {
  console.error('探针失败:', e.message);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch { /* ignore */ }
}
