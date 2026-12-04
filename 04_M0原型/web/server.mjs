// 卡牌游戏静态服务（部署到服务器，systemd 托管）
// 端口 8728；root 默认 /opt/cardgame/app/site
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const PORT = Number(process.env.PORT || 8728);
const ROOT = normalize(process.env.ROOT || '/opt/cardgame/app/site');

// PvP 接口（可选模块：部署时若未上传 pvp.mjs / pvp-bundle.mjs，则自动跳过，静态站不受影响）
let pvpHandler = null;
try {
  const mod = await import('./pvp.mjs');
  pvpHandler = mod.handlePvp;
} catch (e) {
  console.warn('[cardgame] PvP 模块未加载，/api/pvp/* 不可用：' + (e && e.message ? e.message : e));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);
const GZIP_CACHE = new Map();

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    const urlPath = decodeURIComponent(url.pathname);
    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, name: '卡牌对战游戏静态站', root: ROOT, pvp: Boolean(pvpHandler) }));
      return;
    }
    if (urlPath.startsWith('/api/pvp/')) {
      if (!pvpHandler) {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'PvP 服务未部署' }));
        return;
      }
      await pvpHandler(req, res, url);
      return;
    }
    let rel = urlPath === '/' ? '/index.html' : urlPath;
    let file = normalize(join(ROOT, rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 not found: ' + rel);
      return;
    }
    const ext = extname(file).toLowerCase();
    const st = statSync(file);
    const cacheCtrl = urlPath.startsWith('/assets/') ? 'public, max-age=604800' : 'no-cache';
    const acceptGzip = String(req.headers['accept-encoding'] || '').includes('gzip');
    let body;
    const headers = {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': cacheCtrl,
    };
    if (acceptGzip && COMPRESSIBLE.has(ext)) {
      const cacheKey = `${file}:${st.mtimeMs}`;
      body = GZIP_CACHE.get(cacheKey);
      if (!body) {
        if (GZIP_CACHE.size > 64) GZIP_CACHE.clear();
        body = gzipSync(readFileSync(file));
        GZIP_CACHE.set(cacheKey, body);
      }
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    } else {
      body = readFileSync(file);
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(body);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('500 ' + String(e));
  }
});

// 必须监听 0.0.0.0，否则公网访问不到
server.listen(PORT, '0.0.0.0', () => {
  console.log(`[cardgame] listening on 0.0.0.0:${PORT}, root=${ROOT}`);
});
