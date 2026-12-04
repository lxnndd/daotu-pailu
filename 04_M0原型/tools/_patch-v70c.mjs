// v70c：afterNode 与事件结果面板统一用遗物队列
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const WEB = join(ROOT, 'web', 'template.html');
let html = readFileSync(WEB, 'utf8');

// 1) afterNode：队列弹窗
const re1 = /  if \(G\.run\.lastRelic && data\.relics\.get\(G\.run\.lastRelic\)\) \{\r?\n    const id = G\.run\.lastRelic;\r?\n    G\.run\.lastRelic = null;\r?\n    render\(\);\r?\n    showRelicGained\(id\);\r?\n    return;\r?\n  \}/;
if (!html.match(re1)) throw new Error('afterNode relic anchor not found');
html = html.replace(re1, `  if ((G.run.pendingRelicShow || []).length) {
    render();
    showPendingRelics(() => afterNode());
    return;
  }`);
console.log('template：afterNode 遗物弹窗 → 队列');

// 2) 事件结果面板：按钮条件用队列
html = html.replace(
  "${G.run.lastRelic ? '' : '<button class=\"primary\" id=\"ovNext\">继续</button>'}",
  "${((G.run.pendingRelicShow || []).length) ? '' : '<button class=\"primary\" id=\"ovNext\">继续</button>'}",
);
console.log('template：事件结果面板按钮条件 → 队列');
writeFileSync(WEB, html, 'utf8');

const rest = [...html.matchAll(/lastRelic/g)].length;
console.log('剩余 lastRelic 引用数:', rest);
