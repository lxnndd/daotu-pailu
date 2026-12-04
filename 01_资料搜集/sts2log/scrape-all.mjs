// 一次性抓取 sts2log.com 全部数据页（避免几十次零散工具调用触发宿主故障）
// 用法：node scrape-all.mjs          （先确保 bsk daemon 已起、Edge 已开）
// 产物：raw/<页面>.txt + 控制台进度
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = resolve(HERE, 'raw');
mkdirSync(RAW, { recursive: true });
const BSK = process.env.BSK_BIN || 'C:\\Users\\10709\\.local\\bin\\bsk.exe';
const env = { ...process.env, BSK_AUTO_START: '0', BSK_AUTO_UPDATE: 'off' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);

function bsk(args, timeout = 180000) {
  const r = spawnSync(BSK, args, { env, encoding: 'utf8', timeout });
  const out = ((r.stdout || '') + '\n' + (r.stderr || ''))
    .split(/\r?\n/)
    .filter((l) => !/^A new bsk version/.test(l))
    .join('\n')
    .trim();
  return out;
}

// ── 1. 建会话 ──
const sj = bsk(['session', 'start', '--json']);
let sid;
try { sid = JSON.parse(sj).session_id; } catch { log('session start failed: ' + sj); process.exit(1); }
log('session=' + sid);
const ev = (expr) => bsk(['evaluate', expr, '--session', sid]);

async function waitReady(minLen = 600, maxMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const s = ev("document.readyState+'|'+document.body.innerText.length");
    const m = s.match(/complete\|(\d+)/);
    if (m && Number(m[1]) >= minLen) return Number(m[1]);
    await sleep(1200);
  }
  return -1;
}
function dump(name) {
  const txt = ev('document.body.innerText');
  writeFileSync(resolve(RAW, name + '.txt'), txt, 'utf8');
  log(`${name}: ${txt.length} chars`);
  return txt;
}

// ── 2. 总览（唯一可直接 URL 访问的页）──
log('navigate /overview');
bsk(['navigate', 'https://sts2log.com/overview', '--session', sid]);
await sleep(7000);
log('ready len=' + (await waitReady(600, 45000)));
dump('overview');

// 探测框架数据（Next.js flight / 全局 store 里可能直接有全量数据）
try {
  log('probe globals: ' + ev("(()=>{const k=Object.keys(window).filter(x=>/NEXT|NUXT|INITIAL|__data|__state/i.test(x));return JSON.stringify(k).slice(0,300)})()"));
} catch (e) { log('probe failed: ' + e.message); }

// ── 3. 站内点击切换其余页面（直接输 URL 会 404）──
const pages = [
  ['deckdoctor', '高阶'],
  ['runs', '对局'],
  ['battles', '怪物'],
  ['leaderboard', '排行榜'],
  ['cards', '卡牌'],
  ['modstats', '模组统计'],
];
for (const [name, label] of pages) {
  const click = ev(`(()=>{const a=[...document.querySelectorAll('a')].find(a=>(a.textContent||'').trim()==='${label}');if(!a)return 'NOTFOUND';a.click();return 'OK'})()`);
  log(`click ${label} -> ${click}`);
  if (click !== 'OK') continue;
  await sleep(4000);
  const len = await waitReady(1200, 45000);
  log(`  ${name} ready len=${len} path=` + ev('location.pathname'));
  dump(name);
}

bsk(['session', 'stop', sid]);
log('ALL DONE');
