// 读取「各升阶胜率 / 难度分布」图表的精确数值：
//   路线 A：Recharts 的 DOM 上挂着 React fiber，fiber 的 memoizedProps 里通常有原始 data 数组
//   路线 B：兜底，合成 mousemove 触发 tooltip 再读文本
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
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
await sleep(1500);

// 找到「各升阶胜率」卡片里的图表容器，并从 React fiber 里挖 data 数组
const out = ev(`(() => {
  const txt = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent||'').trim() === '各升阶胜率')[0];
  if (!txt) return 'NO_TITLE';
  let card = txt;
  for (let i = 0; i < 8 && card; i++) {
    if (card.querySelector && card.querySelector('.recharts-wrapper')) break;
    card = card.parentElement;
  }
  if (!card) return 'NO_CARD';
  const wrap = card.querySelector('.recharts-wrapper');
  if (!wrap) return 'NO_WRAPPER';

  // 从 wrap 及其祖先的 fiber props 里找数组数据
  const found = [];
  const seen = new Set();
  let node = wrap;
  for (let depth = 0; depth < 6 && node; depth++, node = node.parentElement) {
    const keys = Object.keys(node).filter(k => k.startsWith('__reactFiber$') || k.startsWith('__reactProps$'));
    for (const key of keys) {
      let f = node[key];
      for (let up = 0; up < 30 && f; up++, f = f.return) {
        const p = f.memoizedProps || f.pendingProps;
        if (!p || typeof p !== 'object') continue;
        if (seen.has(p)) continue;
        seen.add(p);
        for (const [k, v] of Object.entries(p)) {
          if (Array.isArray(v) && v.length >= 5 && v.length <= 40 && v.every(x => x && typeof x === 'object')) {
            const s = JSON.stringify(v);
            if (s.length < 4000 && /win|rate|asc|A\\d|胜/.test(k + s)) found.push({ key: k, data: v });
          }
        }
      }
    }
  }
  return JSON.stringify(found.slice(0, 6));
})()`);
log('FIBER_DATA: ' + (out || '(empty)').slice(0, 3000));
writeFileSync(resolve(RAW, 'fiber-chart.json'), out || '', 'utf8');

// 兜底：在最大的柱状图上做 mousemove，读 tooltip
const geo = ev(`(() => {
  const svgs = [...document.querySelectorAll('svg')];
  let best = null;
  for (const s of svgs) {
    const n = s.querySelectorAll('rect.recharts-rectangle, .recharts-bar-rectangle rect, rect').length;
    const b = s.getBoundingClientRect();
    if (n >= 5 && b.width > 100) { best = { n, b }; }
  }
  if (!best) return 'NO_BAR_CHART';
  return JSON.stringify({ x: Math.round(best.b.left), y: Math.round(best.b.top), w: Math.round(best.b.width), h: Math.round(best.b.height), n: best.n });
})()`);
log('GEO: ' + geo);

let g;
try { g = JSON.parse(geo); } catch { g = null; }
if (g) {
  const tips = [];
  const y = g.y + Math.round(g.h * 0.7);
  for (let k = 0; k < 11; k++) {
    const x = g.x + Math.round(g.w * (0.07 + 0.086 * k));
    const t = ev(`(() => {
      const el = document.elementFromPoint(${x}, ${y}) || document.body;
      el.dispatchEvent(new MouseEvent('mousemove', { clientX: ${x}, clientY: ${y}, bubbles: true }));
      const box = document.querySelector('.recharts-tooltip-wrapper');
      return box ? (box.innerText || box.textContent || '').replace(/\\n/g, ' ').trim() : 'NO_BOX';
    })()`);
    tips.push('A' + k + ': ' + (t || ''));
    await sleep(200);
  }
  log('TOOLTIPS:\n' + tips.join('\n'));
  writeFileSync(resolve(RAW, 'asc-tooltips.txt'), tips.join('\n'), 'utf8');
}

bsk(['session', 'stop', sid]);
log('DONE');
