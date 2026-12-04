// v70b：开局先古遗物弹窗也用队列 + 全局错误提示（崩溃时能看到具体错误）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const WEB = join(ROOT, 'web', 'template.html');
let html = readFileSync(WEB, 'utf8');

// 1) 开局先古遗物选择：lastRelic → 队列
const re1 = /      if \(G\.run\.lastRelic\) \{\r?\n        showRelicGained\(G\.run\.lastRelic, \(\) => \{ hideOverlay\(\); renderTop\(\); next\(\); \}\);\r?\n        return;\r?\n      \}/;
if (html.match(re1)) {
  html = html.replace(re1, `      if ((G.run.pendingRelicShow || []).length) {
        showPendingRelics(() => { hideOverlay(); renderTop(); next(); });
        return;
      }`);
  console.log('template：开局先古遗物弹窗 → 队列');
} else {
  console.log('⚠ 开局先古弹窗锚点未命中');
}

// 2) 全局错误提示（页面内弹窗显示异常，方便反馈）
const errAnchor = `function initBattleRecorder() {`;
const errAdd = `// v70b：全局错误兜底 —— 运行期异常在页面内显示出来，避免出现「空白界面」无从反馈
window.addEventListener('error', (ev) => {
  try {
    const msg = (ev && (ev.message || (ev.error && ev.error.message))) || '未知错误';
    console.error('[全局错误]', ev && ev.error ? ev.error : ev);
    if (typeof showOverlay === 'function') {
      showOverlay(\`<h2>出错了</h2><p style="color:#f0a0a0">\${msg}</p>
        <p style="color:var(--fg3)">请把这条错误信息（或按 F12 看 Console）发给开发者。</p>
        <button class="primary" id="ovErr">关闭</button>\`);
      const b = document.getElementById('ovErr');
      if (b) b.onclick = () => hideOverlay();
    }
  } catch { /* ignore */ }
});

function initBattleRecorder() {`;
if (!html.includes('全局错误兜底')) {
  if (!html.includes(errAnchor)) throw new Error('recorder anchor not found');
  html = html.replace(errAnchor, errAdd);
  console.log('template：全局错误提示');
}
writeFileSync(WEB, html, 'utf8');

// 3) 检查剩余 lastRelic 引用
const rest = [...html.matchAll(/lastRelic/g)].length;
console.log('剩余 lastRelic 引用数:', rest);
