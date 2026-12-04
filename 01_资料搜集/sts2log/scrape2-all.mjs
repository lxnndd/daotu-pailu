// 一次性抓取 sts2log.com（第二版）：等「数据真正渲染」再取，并同时导出网络响应
// 用法：node scrape2-all.mjs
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
  return ((r.stdout || '') + '\n' + (r.stderr || ''))
    .split(/\r?\n/).filter((l) => !/^A new bsk version/.test(l)).join('\n').trim();
}

const sj = bsk(['session', 'start', '--json']);
let sid;
try { sid = JSON.parse(sj).session_id; } catch { log('session start failed: ' + sj); process.exit(1); }
log('session=' + sid);
const ev = (expr) => bsk(['evaluate', expr, '--session', sid]);

async function waitFor(expr, maxMs = 75000) {
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < maxMs) {
    last = ev(expr);
    if (last && last !== 'false' && last !== '0') return last;
    await sleep(1500);
  }
  return 'TIMEOUT(' + last + ')';
}

function dump(name) {
  const txt = ev('document.body.innerText');
  writeFileSync(resolve(RAW, name + '.txt'), txt, 'utf8');
  log(`${name}: dom ${txt.length} chars`);
}
function dumpNet(name) {
  const j = bsk(['network', '--json', '--since', '0', '--limit', '200', '--max-text-chars', '4096', '--session', sid]);
  writeFileSync(resolve(RAW, name + '.network.json'), j, 'utf8');
  log(`${name}: net ${j.length} chars`);
}

// ── 总览 ──
bsk(['navigate', 'https://sts2log.com/overview', '--session', sid]);
log('overview wait: ' + await waitFor("document.body.innerText.includes('总游戏数') && document.body.innerText.length>2500"));
await sleep(1200);
dump('overview');
dumpNet('overview');

// ── 其余页：站内点击 + 等待各自的「数据到位」条件 ──
const pages = [
  ['cards', '卡牌', "document.querySelectorAll('tbody tr').length>=5"],
  ['runs2', '对局', "document.querySelectorAll('tbody tr').length>=5"],
  ['battles2', '怪物', "document.querySelectorAll('tbody tr').length>=5"],
  ['leaderboard2', '排行榜', "document.querySelectorAll('tbody tr').length>=3 || document.body.innerText.includes('排名')"],
  ['deckdoctor2', '高阶', "document.body.innerText.includes('端口化') && document.querySelectorAll('canvas').length>0"],
];
for (const [name, label, cond] of pages) {
  const click = ev(`(()=>{const a=[...document.querySelectorAll('a')].find(a=>(a.textContent||'').trim()==='${label}');if(!a)return 'NOTFOUND';a.click();return 'OK'})()`);
  log(`click ${label} -> ${click}`);
  if (click !== 'OK') continue;
  const r = await waitFor(cond);
  log(`  ${name} cond -> ${r}`);
  await sleep(1200);
  dump(name);
  dumpNet(name);
}

bsk(['session', 'stop', sid]);
log('ALL DONE');
