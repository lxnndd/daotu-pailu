// 存档续玩验收：用 CDP 驱动真实 Edge，走一遍「开局 → 存档 → 刷新 → 继续 → 放弃」
// 用法：
//   1) node tools/serve.mjs（另开一个窗口，默认 8899）
//   2) 外部起 Edge 调试实例（--remote-debugging-port=9344）
//   3) SAVE_PORT=9344 node tools/_save.mjs
//
// 为什么要用 http 而不是 file:// 验证：localStorage 的可用性与同源行为在 file:// 下
// 各浏览器实现不一，线上是 http 提供，按线上的真实环境验才有意义。
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.SAVE_PORT || 9344);
const URL = process.env.SAVE_URL || 'http://127.0.0.1:8899/';

let ver = null;
for (let i = 0; i < 100 && !ver; i++) {
  try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); }
  catch { await sleep(100); }
}
if (!ver) { console.log(`✗ 调试端口 ${PORT} 不通（先在外部起 Edge）`); process.exit(1); }

const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
  }
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✗'} ${name}${detail ? ' —— ' + detail : ''}`);
}

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + JSON.stringify(r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = await ev(expr);
      if (v) return v;
      await sleep(80);
    }
    return null;
  };
  const shot = async (file) => {
    const s = await S('Page.captureScreenshot', { format: 'png' });
    writeFileSync(resolve(root, 'web', file), Buffer.from(s.data, 'base64'));
  };

  // ① 干净开局：清掉旧存档 → 载入 → 选剑修
  await S('Page.navigate', { url: URL });
  await waitFor('document.querySelectorAll(".classBtn").length > 0');
  await ev('localStorage.removeItem("dfxx.save.v1"); location.reload();');
  await sleep(600);
  await waitFor('document.querySelectorAll(".classBtn").length > 0');
  const hasResume0 = await ev('!!document.querySelector(".resumeBox")');
  check('干净开局首页不显示「继续上次」', hasResume0 === false, `resumeBox=${hasResume0}`);

  await ev('document.querySelectorAll(".classBtn")[0].click()');
  const snap = await waitFor(`(() => {
    const raw = localStorage.getItem('dfxx.save.v1');
    if (!raw) return null;
    const o = JSON.parse(raw);
    return { v: o.v, cls: o.run.classId, act: o.run.act, node: o.run.nodeIndex,
             hp: o.run.hp, maxHp: o.run.maxHp, deck: o.run.deck.length, phase: o.run.phase,
             rng: typeof o.rng };
  })()`);
  check('开局即写入存档', !!snap, snap ? `${snap.cls} · 第${snap.act}层 · 第${snap.node + 1}行 · 生命${snap.hp}/${snap.maxHp} · 卡组${snap.deck}张 · phase=${snap.phase} · rng=${snap.rng}` : '没读到 dfxx.save.v1');
  check('存档结构完整（v/run/rng 都在）', !!(snap && snap.v === 1 && snap.rng === 'number' && snap.phase === 'map'));
  await shot('_save_ingame.png');

  // ② 刷新：应出现「继续上次」，点进去能恢复到同一进度
  await S('Page.navigate', { url: URL });
  await waitFor('document.querySelectorAll(".classBtn").length > 0');
  const box = await waitFor('(() => { const b = document.querySelector(".resumeBox"); if (!b) return null; return b.textContent; })()');
  check('刷新后首页出现「继续上次」', !!box, box ? box.replace(/\s+/g, ' ').slice(0, 80) : '没出现 .resumeBox');
  await shot('_save_home.png');

  await ev('document.getElementById("ovResume").click()');
  const back = await waitFor(`(() => {
    if (typeof G === 'undefined' || !G.run) return null;
    return { cls: G.run.classId, act: G.run.act, node: G.run.nodeIndex, hp: G.run.hp,
             maxHp: G.run.maxHp, deck: G.run.deck.length, phase: G.run.phase,
             mapOn: document.getElementById('mapPanel').classList.contains('on') };
  })()`);
  const same = !!(back && snap && back.cls === snap.cls && back.act === snap.act
    && back.node === snap.node && back.hp === snap.hp && back.deck === snap.deck);
  check('「继续上次」恢复到同一进度', same, back ? `恢复：${back.cls} · 第${back.act}层 · 第${back.node + 1}行 · 生命${back.hp}/${back.maxHp} · 卡组${back.deck}张 · phase=${back.phase} · 地图在=${back.mapOn}` : 'G.run 未恢复');
  await shot('_save_resumed.png');

  // ③ 继续后存档仍在且能再次刷新继续（说明存档在持续更新，不是一次性）
  await ev('document.querySelector(".mNode.reach") && document.querySelector(".mNode.reach").click()');
  await sleep(500);
  const phase2 = await ev('(() => { const raw = localStorage.getItem("dfxx.save.v1"); return raw ? JSON.parse(raw).run.phase : null; })()');
  check('点节点后存档仍可用（战斗中不写半截战场）', phase2 === 'map' || phase2 === 'rest' || phase2 === 'event' || phase2 === 'shop' || phase2 === 'treasure', `存档 phase=${phase2}`);

  // ④ 放弃存档：回到干净首页
  await S('Page.navigate', { url: URL });
  await waitFor('document.getElementById("ovDiscard")');
  await ev('document.getElementById("ovDiscard").click()');
  await sleep(300);
  const cleared = await ev('localStorage.getItem("dfxx.save.v1") === null && !document.querySelector(".resumeBox")');
  check('「放弃存档」清掉存档且不再显示继续', cleared === true);
} finally {
  try { ws.close(); } catch { /* ignore */ }
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${bad.length === 0 ? '✅ 全部通过' : '❌ 有失败项'}：${results.length - bad.length}/${results.length}`);
  if (bad.length) process.exitCode = 1;
}
