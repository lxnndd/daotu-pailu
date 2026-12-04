// 抓取 sts2log.com（杀戮尖塔2 数据分析平台）的渲染后文本与链接。
// 站点是 SPA，直接 fetch 只能拿到空壳，必须用浏览器执行 JS 后再取 DOM。
// 用法：先外部起 Edge 调试实例（端口 9351），再 `SCRAPE_PORT=9351 node scrape.mjs`
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.SCRAPE_PORT || 9351);
const URLS = (process.env.SCRAPE_URLS || 'https://sts2log.com/').split(',');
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
const netUrls = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
  } else if (m.method === 'Network.requestWillBeSent') {
    const u = m.params.request.url;
    if (!/\.(png|jpg|svg|woff2?|css|ico)(\?|$)/.test(u)) netUrls.push(u);
  }
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };

  const results = {};
  for (const url of URLS) {
    netUrls.length = 0;
    await S('Page.navigate', { url });
    await sleep(6000);   // 给 SPA 拉数据留时间
    const dump = await ev(`(() => {
      const links = [...document.querySelectorAll('a')].map(a => (a.getAttribute('href')||'') + ' :: ' + (a.textContent||'').trim()).filter(s => s.length > 3);
      return {
        title: document.title,
        text: document.body.innerText,
        links: [...new Set(links)].slice(0, 80),
        tables: [...document.querySelectorAll('table')].length,
        cards: document.querySelectorAll('[class*="card"]').length,
        rows: document.querySelectorAll('[class*="row"]').length,
      };
    })()`);
    const shot = await S('Page.captureScreenshot', { format: 'png' });
    const slug = url.replace(/^https?:\/\//, '').replace(/[^\w]+/g, '_');
    writeFileSync(resolve(OUT, `${slug}.json`), JSON.stringify({ url, ...dump, net: [...new Set(netUrls)] }, null, 2), 'utf8');
    writeFileSync(resolve(OUT, `${slug}.png`), Buffer.from(shot.data, 'base64'));
    results[url] = dump;
    console.log(`\n===== ${url} =====\ntitle=${dump.title}  tables=${dump.tables} cardNodes=${dump.cards} rowNodes=${dump.rows}`);
    console.log(dump.text.slice(0, 3000));
    console.log('--- links ---');
    console.log(dump.links.join('\n'));
    console.log('--- net (API?) ---');
    console.log([...new Set(netUrls)].filter((u) => /api|json|graphql/.test(u)).slice(0, 30).join('\n'));
  }
} catch (e) {
  console.error('FAILED:', e.message);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch { /* ignore */ }
}
