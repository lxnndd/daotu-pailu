// 抓 sts2log.com 的 API 响应体。
// 该站 API 有请求签名校验，直接在 Node 里 fetch 会 403；
// 但浏览器里的页面自己发的请求是带签名的，所以用 CDP 的 Network 域截获它的响应体。
// 用法：先外部起 Edge（端口 9351），再 `SCRAPE_PORT=9351 node scrape2.mjs`
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.SCRAPE_PORT || 9351);
const PAGES = (process.env.SCRAPE_URLS || 'https://sts2log.com/').split(',');
const OUT = resolve(import.meta.dirname, 'raw');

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
const apiReqs = new Map();          // requestId -> {url, status, mime}
let sessionId = null;
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
    return;
  }
  if (m.method === 'Network.requestWillBeSent') {
    const u = m.params.request.url;
    if (/\/api\//.test(u)) apiReqs.set(m.params.requestId, { url: u, post: m.params.request.postData || null });
  } else if (m.method === 'Network.responseReceived') {
    const rec = apiReqs.get(m.params.requestId);
    if (rec) { rec.status = m.params.response.status; rec.mime = m.params.response.mimeType; }
  }
});
const send = (method, params = {}, sid) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
});

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };

  const saved = [];
  for (const page of PAGES) {
    apiReqs.clear();
    await S('Page.navigate', { url: page });
    await sleep(7000);
    const body = await ev('document.body.innerText.slice(0, 2000)');
    console.log(`\n=== ${page} ===  正文长度=${body.length}`);
    if (body) console.log(body);
    for (const [rid, rec] of apiReqs) {
      try {
        const got = await S('Network.getResponseBody', { requestId: rid });
        let text = got.base64Encoded ? Buffer.from(got.body, 'base64').toString('utf8') : got.body;
        const name = rec.url.replace(/^https?:\/\/[^/]+/, '').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'api';
        writeFileSync(resolve(OUT, `${name}.json`), text, 'utf8');
        saved.push({ url: rec.url, status: rec.status, bytes: text.length, file: `${name}.json` });
        console.log(`  ✓ ${rec.status} ${rec.url}  ${text.length} 字节 → ${name}.json`);
      } catch (e) {
        console.log(`  ✗ ${rec.url} 取 body 失败：${e.message}`);
      }
    }
  }
  writeFileSync(resolve(OUT, '_manifest.json'), JSON.stringify(saved, null, 2), 'utf8');
} catch (e) {
  console.error('FAILED:', e.message);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch { /* ignore */ }
}
