#!/usr/bin/env node
// 零依赖极速 CDP 浏览器验收工具（单 Edge 实例，毫秒级切换桌面/手机视口，3~6 秒跑完全套检查）
// 用法：
//   node tools/verify-ui.mjs                                  # 本地三层试玩.html，默认跑 map,map-mobile,hand,shop
//   node tools/verify-ui.mjs --scenes map,map-mobile          # 按需只测指定场景
//   node tools/verify-ui.mjs --scenes map,map-mobile,hand,hand-mobile,shop,minions
//   node tools/verify-ui.mjs --url http://47.105.123.182:8728 --scenes map --no-shots

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runScene } from "./verify-ui-scenes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..'); // 04_M0原型
const PROJECT = path.resolve(ROOT, '..'); // 卡牌对战游戏
const DEFAULT_OUT = path.join(PROJECT, '_diag_icons', 'shots');

const VALID_SCENES = ['map', 'map-mobile', 'deck', 'deck-mobile', 'hand', 'hand-mobile', 'shop', 'minions', 'relics', 'relics-mobile', 'potions', 'potions-mobile', 'reward', 'reward-mobile', 'event', 'event-mobile'];

function parseArgs(argv) {
  const out = {
    url: '',
    scenes: ['map', 'map-mobile', 'hand', 'shop'],
    outDir: DEFAULT_OUT,
    shots: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) out.url = argv[++i].replace(/\/+$/, '');
    else if (a === '--scenes' && argv[i + 1]) {
      out.scenes = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--out' && argv[i + 1]) {
      out.outDir = path.resolve(argv[++i]);
    } else if (a === '--no-shots') {
      out.shots = false;
    }
  }
  for (const s of out.scenes) {
    if (!VALID_SCENES.includes(s)) {
      throw new Error(`未知场景 "${s}"，可选：${VALID_SCENES.join(', ')}`);
    }
  }
  return out;
}

function findBrowserBin() {
  const cands = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ];
  for (const p of cands) if (existsSync(p)) return p;
  throw new Error('未找到本地 Edge/Chrome 可执行文件');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => { if (!cond) throw new Error('断言失败: ' + msg); };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function startStaticServer() {
  const indexHtml = readFileSync(path.join(ROOT, '三层试玩.html'));
  const assetsDir = path.join(ROOT, 'assets');
  return new Promise((resolve, reject) => {
    const srv = createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(indexHtml);
        return;
      }
      if (urlPath.startsWith('/assets/')) {
        const rel = urlPath.slice('/assets/'.length);
        const full = path.resolve(assetsDir, rel);
        if (!full.startsWith(assetsDir) || !existsSync(full)) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        res.end(readFileSync(full));
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

class CdpSession {
  constructor(browserBin) {
    this.browserBin = browserBin;
    this.profileDir = path.join(os.tmpdir(), `daotu-cdp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    this.proc = null;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.httpErrors = [];
  }

  async start(url) {
    mkdirSync(this.profileDir, { recursive: true });
    const debugPort = await getFreePort();
    this.proc = spawn(this.browserBin, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--mute-audio',
      '--remote-debugging-port=' + debugPort,
      '--user-data-dir=' + this.profileDir,
      'about:blank',
    ], { stdio: 'ignore', windowsHide: true });

    let wsUrl = '';
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const page = Array.isArray(list) && list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
        }
      } catch {}
      await sleep(80);
    }
    if (!wsUrl) throw new Error('Edge CDP 调试端口未能就绪');

    await new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      this.ws = ws;
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', (ev) => reject(new Error('CDP WebSocket 连接失败')), { once: true });
      ws.addEventListener('message', (ev) => this._onMessage(ev.data));
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');

    await this.setViewport(1280, 860, 1, false);
    await this.send('Page.navigate', { url });
    await this.waitFor('typeof data !== "undefined" && typeof showMap === "function" && typeof createRun === "function"', 12000);
  }

  _onMessage(raw) {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (msg.id) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`CDP ${p.method}: ${msg.error.message}`));
      else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const p = msg.params;
      if (p && p.type === 'error') {
        const txt = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || ''))).join(' ');
        this.consoleErrors.push(txt || 'console.error');
      }
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const ex = msg.params && msg.params.exceptionDetails;
      const txt = (ex && ((ex.exception && ex.exception.description) || ex.text)) || 'Uncaught exception';
      this.consoleErrors.push(txt);
    } else if (msg.method === 'Network.responseReceived') {
      const r = msg.params && msg.params.response;
      if (!r || r.status < 400) return;
      if (r.status === 404 && r.url && r.url.endsWith('/favicon.ico')) return;
      this.httpErrors.push(`${r.status} ${r.url}`);
    }
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const msg = (res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text || 'JS eval error';
      throw new Error('页面执行异常: ' + msg);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(fnOrExpr, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    const expr = fnOrExpr.trim().startsWith('(') ? `(${fnOrExpr})()` : `!!(${fnOrExpr})`;
    while (Date.now() < deadline) {
      if (await this.evalJs(expr).catch(() => false)) return;
      await sleep(50);
    }
    throw new Error('等待超时: ' + fnOrExpr);
  }

  async setViewport(width, height, deviceScaleFactor = 1, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    });
    await this.send('Emulation.setTouchEmulationEnabled', {
      enabled: mobile,
      maxTouchPoints: mobile ? 5 : 1,
    });
  }

  async waitPaint() {
    await this.evalJs('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
  }

  async shot(filePath) {
    mkdirSync(path.dirname(filePath), { recursive: true });
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }

  async close() {
    try { if (this.ws && this.ws.readyState === 1) this.ws.close(); } catch {}
    if (this.proc && !this.proc.killed) {
      try { this.proc.kill('SIGKILL'); } catch {}
    }
    await sleep(120);
    try { rmSync(this.profileDir, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  const t0 = Date.now();
  const opts = parseArgs(process.argv.slice(2));
  let srvWrap = null;
  const cdp = new CdpSession(findBrowserBin());

  try {
    let targetUrl = opts.url;
    if (!targetUrl) {
      srvWrap = await startStaticServer();
      targetUrl = srvWrap.url;
    }
    await cdp.start(targetUrl);

    for (const sc of opts.scenes) {
      const ts = Date.now();
      const shotPath = await runScene(cdp, sc, opts);
      const dt = ((Date.now() - ts) / 1000).toFixed(2);
      console.log(`✔ [${sc}] PASS (${dt}s)${shotPath ? ' -> ' + shotPath : ''}`);
    }

    assert(cdp.consoleErrors.length === 0, `控制台/JS 异常 (${cdp.consoleErrors.length}): ${cdp.consoleErrors.join(' | ')}`);
    assert(cdp.httpErrors.length === 0, `HTTP 错误 (${cdp.httpErrors.length}): ${cdp.httpErrors.join(' | ')}`);

    const total = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`\n✅ 全部 ${opts.scenes.length} 个场景验收通过（总耗时 ${total}s，控制台异常 0，HTTP 异常 0）`);
  } finally {
    await cdp.close();
    if (srvWrap) srvWrap.server.close();
  }
}

main().catch((err) => {
  console.error('❌ 验收失败:', err && err.message ? err.message : err);
  process.exit(1);
});
