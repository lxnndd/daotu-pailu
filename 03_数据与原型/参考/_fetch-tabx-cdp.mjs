// 通过 CDP 抓取 STS2 维基 tabx 页面（headless Edge 已开在 9223）
import { writeFileSync } from 'node:fs';

const CDP = 'http://127.0.0.1:9223';
const TARGET_URL = 'https://sts2.huijiwiki.com/wiki/Data:Relic_BETA.tabx?action=raw';

async function newTab(url) {
  const res = await fetch(`${CDP}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!res.ok) throw new Error('new tab failed: ' + res.status);
  return res.json();
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let id = 0;
    ws.onopen = () => resolve({
      send: (method, params = {}) => new Promise((res, rej) => {
        const msgId = ++id;
        pending.set(msgId, { res, rej });
        ws.send(JSON.stringify({ id: msgId, method, params }));
      }),
      close: () => ws.close(),
    });
    ws.onerror = (e) => reject(e);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      }
    };
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tab = await newTab('about:blank');
console.log('tab:', tab.id, tab.webSocketDebuggerUrl);
const cdp = await connect(tab.webSocketDebuggerUrl);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Page.navigate', { url: TARGET_URL });
await sleep(4000);

async function evalJs(expr) {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r && r.result ? r.result.value : undefined;
}

let lastTitle = '';
for (let i = 0; i < 20; i++) {
  const title = await evalJs('document.title');
  const textLen = await evalJs('(document.body ? document.body.innerText.length : 0)');
  lastTitle = title;
  if (i % 4 === 0) console.log(`[${i}] title=${JSON.stringify(title)} innerTextLen=${textLen}`);
  if (title && !title.includes('请稍候') && textLen > 200) break;
  if (i === 6 || i === 12) {
    console.log('reload…');
    await evalJs('location.reload()');
    await sleep(4000);
  }
  await sleep(1500);
}

const finalTitle = await evalJs('document.title');
const innerText = await evalJs('document.body ? document.body.innerText : ""');
const html = await evalJs('document.documentElement.outerHTML');
console.log('final title:', JSON.stringify(finalTitle), 'innerText len:', innerText ? innerText.length : 0, 'html len:', html ? html.length : 0);
writeFileSync('C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/参考/_relic_beta_page.txt',
  `TITLE: ${finalTitle}\nURL: ${TARGET_URL}\n\n=== INNER TEXT ===\n${innerText}\n\n=== HTML ===\n${html || ''}`, 'utf8');
console.log('saved _relic_beta_page.txt');
cdp.close();
