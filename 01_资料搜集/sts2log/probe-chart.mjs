// 探测总览页图表结构，尝试用合成 mousemove 触发 tooltip 读出「各升阶胜率 / 难度分布」的精确数值
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = resolve(HERE, 'raw');
mkdirSync(RAW, { recursive: true });
const BSK = process.env.BSK_BIN || 'C:\\Users\\10709\\.local\\bin\\bsk.exe';
const env = { ...process.env, BSK_AUTO_START: '0', BSK_AUTO_UPDATE: 'off' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
function bsk(args, timeout = 240000) {
  const r = spawnSync(BSK, args, { env, encoding: 'utf8', timeout });
  return ((r.stdout || '') + '\n' + (r.stderr || ''))
    .split(/\r?\n/).filter((l) => !/^A new bsk version/.test(l)).join('\n').trim();
}

const sid = JSON.parse(bsk(['session', 'start', '--json'])).session_id;
log('session=' + sid);
const ev = (e) => bsk(['evaluate', e, '--session', sid]);

bsk(['navigate', 'https://sts2log.com/overview', '--session', sid]);
await sleep(15000);
await ev("document.body.innerText.includes('各升阶胜率')");

// 1) 结构探测
log('STRUCT: ' + ev(`(() => {
  const svgN = document.querySelectorAll('svg').length;
  const cvN = document.querySelectorAll('canvas').length;
  const tips = [...document.querySelectorAll('[class*=tooltip],[role=tooltip]')].map(e => e.className && String(e.className).slice(0,60)).slice(0,8);
  const charts = [...document.querySelectorAll('svg')].map((s,i) => {
    const r = s.getBoundingClientRect();
    return i + ':' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' rects=' + s.querySelectorAll('rect,path').length;
  }).slice(0, 10);
  return JSON.stringify({ svgN, cvN, tips, charts });
})()`));

// 2) 找「各升阶胜率」标题所在卡片，取卡片里 svg 的坐标
const box = ev(`(() => {
  const h = [...document.querySelectorAll('*')].find(e => (e.textContent||'').trim() === '各升阶胜率');
  if (!h) return 'NO_TITLE';
  let card = h;
  for (let i = 0; i < 6 && card; i++) {
    if (card.querySelector && card.querySelector('svg')) break;
    card = card.parentElement;
  }
  if (!card) return 'NO_CARD';
  const svg = card.querySelector('svg');
  const r = svg.getBoundingClientRect();
  return JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
})()`);
log('BOX: ' + box);

// 3) 在每个柱位合成 mousemove，读 tooltip
let b;
try { b = JSON.parse(box); } catch { b = null; }
if (b && b.w > 0) {
  const y = b.top + Math.round(b.h * 0.6);
  for (let k = 0; k < 11; k++) {
    const x = b.left + Math.round(b.w * (0.08 + 0.084 * k));
    const tip = ev(`(() => {
      const svg = document.querySelector('svg');
      const target = document.elementFromPoint(${x}, ${y}) || document;
      for (const t of ['mousemove','mouseover']) target.dispatchEvent(new MouseEvent(t,{clientX:${x},clientY:${y},bubbles:true}));
      const boxes = [...document.querySelectorAll('div')].filter(d => d.className && /tooltip|Tooltip/.test(String(d.className)) && d.offsetParent !== null);
      return boxes.map(d => (d.innerText||'').replace(/\\n/g,' ')).filter(s => s.length > 0 && s.length < 120).slice(0,3).join(' || ');
    })()`);
    log('A' + k + ' @x=' + x + ' tip=' + (tip || '(none)'));
    await sleep(250);
  }
}

bsk(['session', 'stop', sid]);
log('DONE');
