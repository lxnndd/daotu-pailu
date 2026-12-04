// 扫描全部卡牌：effects 中出现的 op 是否都在引擎 executeOne 的 case 里
import { readFileSync, readdirSync } from 'node:fs';
const DIR = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const effSrc = readFileSync(`${DIR}/04_M0原型/src/core/effects.ts`, 'utf8');
// 收集 executeOne 的 case
const impl = new Set();
for (const m of effSrc.matchAll(/case '([a-z0-9_]+)':/g)) impl.add(m[1]);
console.log('引擎实现 op 数:', impl.size);
// 期望：卡牌/遗物/事件数据中出现的 op
const dir = `${DIR}/03_数据与原型/data/cards`;
const all = [];
for (const f of readdirSync(dir)) {
  const x = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  const arr = Array.isArray(x) ? x : x.cards;
  all.push(...arr);
}
console.log('卡牌总数:', all.length);
const missing = new Map(); // op -> [card ids]
const byCard = [];
for (const c of all) {
  const effs = [...(c.effects ?? []), ...(c.upgrade?.effects ?? [])];
  const bad = [];
  for (const e of effs) {
    if (!e || typeof e.op !== 'string') continue;
    if (!impl.has(e.op)) {
      bad.push(e.op);
      missing.set(e.op, [...(missing.get(e.op) ?? []), c.id]);
    }
  }
  if (bad.length) byCard.push({ id: c.id, bad });
}
console.log('出现未实现 op 的卡牌:', byCard.length);
for (const [op, ids] of missing) console.log(`  ${op}: ${[...new Set(ids)].join(', ')}`);
// 描述里含「未实现」的
const zh = JSON.parse(readFileSync(`${DIR}/03_数据与原型/i18n/zh-CN.json`, 'utf8'));
const descBad = Object.entries(zh).filter(([k, v]) => k.startsWith('card.') && typeof v === 'string' && v.includes('未实现'));
console.log('描述含「未实现」:', descBad.length);
for (const [k, v] of descBad) console.log('  ', k, v.slice(0, 80));
