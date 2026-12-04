// v59：把战斗录制器内嵌进游戏页面 —— 访问 ?rec=1 自动录制，右下角有「导出日志」按钮
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'web', 'template.html');
let s = readFileSync(p, 'utf8');

const anchor = ['layoutForScreen();', 'resumeTip = loadSave();', 'showClassSelect();'].join('\r\n');
if (!s.includes(anchor)) throw new Error('template init anchor not found');

const code = `layoutForScreen();
resumeTip = loadSave();
showClassSelect();

// ═══════════════════════════════════════════════════════════════════════
// 战斗录制器（v59）：访问  ?rec=1  自动开启，右下角有「导出日志」按钮。
// 与 tools/battle-recorder.user.js 等价（F12 console 手动粘贴也能用）。
// 记录：seed/职业/难度/遗物/卡组/敌人、逐次快照、逐行日志、无限循环 anomaly。
// ═══════════════════════════════════════════════════════════════════════
function initBattleRecorder() {
  if (window.__REC) return;
  const REC = { version: 2, startedAt: new Date().toISOString(), battles: [], anomalies: [] };
  window.__REC = REC;
  let cur = null;
  let lastLog = 0;
  let lastSig = '';
  let lastHand = '';
  let sameHand = 0;

  const snap = (st) => ({
    t: st.turn, phase: st.phase, hp: st.player.hp, maxHp: st.player.maxHp,
    block: st.player.block, energy: st.energy,
    hand: st.hand.map((c) => c.defId + (c.upgraded ? '+' : '')),
    draw: st.drawPile.length, discard: st.discardPile.length, exhaust: st.exhaustPile.length,
    enemies: st.enemies.map((e) => ({ id: e.defId, hp: e.hp, block: e.block, next: e.nextMoveId, statuses: e.statuses ? [...e.statuses] : [] })),
    statuses: st.player.statuses ? [...st.player.statuses] : [],
  });

  const startBattle = (st, run) => {
    cur = {
      startedAt: new Date().toISOString(), seed: st.seed, classId: run.classId,
      ascension: run.ascension || 0, relics: [...run.relics], deck: [...run.deck],
      upgraded: [...((run.upgraded) || [])], enemyIds: st.enemies.map((e) => e.defId),
      snapshots: [], log: [], anomalies: [],
    };
    lastLog = (st.log || []).length;
    lastSig = '';
    cur.snapshots.push(snap(st));
  };

  const finishBattle = (st, result) => {
    if (!cur) return;
    cur.result = result;
    cur.finishedAt = new Date().toISOString();
    cur.final = st ? snap(st) : null;
    REC.battles.push(cur);
    cur = null;
  };

  const tick = () => {
    if (!G || !G.state || !G.run) { if (cur) finishBattle(null, 'interrupted'); return; }
    const st = G.state;
    const run = G.run;
    if (!cur) startBattle(st, run);
    if (!cur) return;
    if (st.phase === 'victory' || st.phase === 'defeat') {
      cur.snapshots.push(snap(st));
      finishBattle(st, st.phase);
      return;
    }
    const log = st.log || [];
    for (let i = lastLog; i < log.length; i++) cur.log.push({ turn: st.turn, line: log[i] });
    lastLog = log.length;
    const s = snap(st);
    const sig = [s.t, s.energy, s.hp, s.block, s.hand.join(',')].join('|');
    if (sig !== lastSig) { cur.snapshots.push(s); lastSig = sig; }
    const hand = s.hand.join(',');
    if (hand === lastHand && hand !== '') sameHand++; else { sameHand = 0; lastHand = hand; }
    const logsThisTurn = cur.log.filter((l) => l.turn === st.turn).length;
    if (sameHand >= 8 || logsThisTurn > 120) {
      const anomaly = {
        at: new Date().toISOString(), turn: st.turn, hand: s.hand, energy: st.energy,
        logsThisTurn, snapshot: s, recentLog: cur.log.slice(-40).map((l) => l.line),
      };
      cur.anomalies.push(anomaly);
      REC.anomalies.push(anomaly);
      sameHand = 0;
      console.warn('[录制器] 疑似无限循环，已记录 anomaly', anomaly);
    }
  };

  REC.download = () => {
    const blob = new Blob([JSON.stringify(REC, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'daotu-battlelog-' + Date.now() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  REC.reset = () => { REC.battles = []; REC.anomalies = []; cur = null; };
  REC.status = () => ({ battles: REC.battles.length, anomalies: REC.anomalies.length });

  setInterval(tick, 300);

  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:#1c2030;color:#ffd479;padding:8px 12px;border:1px solid #8a6d2f;border-radius:8px;font-size:13px;display:flex;gap:8px;align-items:center;box-shadow:0 4px 16px rgba(0,0,0,.5)';
  bar.innerHTML = '<span>● 战斗录制中</span>';
  const btn = document.createElement('button');
  btn.textContent = '导出日志';
  btn.style.cssText = 'padding:4px 10px;border-radius:6px;border:1px solid #8a6d2f;background:#2a2f3f;color:#ffd479;cursor:pointer';
  btn.onclick = () => REC.download();
  bar.appendChild(btn);
  document.body.appendChild(bar);
  console.log('[录制器] 已启动（?rec=1）：右下角「导出日志」下载 JSON');
}
if (location.search.indexOf('rec=1') >= 0) {
  try { initBattleRecorder(); } catch (e) { console.warn('录制器启动失败', e); }
}`;

s = s.replace(anchor, code);
writeFileSync(p, s, 'utf8');
console.log('template：已内嵌战斗录制器（?rec=1 自动开启）');
