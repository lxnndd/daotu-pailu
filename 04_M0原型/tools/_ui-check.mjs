// 临时：用 headless Edge + CDP 验证 PvP 前端 UI 全流程（本地 server 需已在 8799 运行）
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const USERDATA = (process.env.TEMP || '/tmp') + '/pvp-ui-check';
const DEBUG_PORT = 9333;
const BASE = process.argv[2] || 'http://127.0.0.1:8799';
const host = BASE.replace('http://', '').replace('https://', '').split('/')[0];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const out = [];
function say(s) { out.push(s); console.log(s); }

let proc;
let ws;
let msgId = 0;
const pending = new Map();

async function startBrowser() {
  try { rmSync(USERDATA, { recursive: true, force: true }); } catch {}
  proc = spawn(EDGE, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USERDATA}`,
    '--no-first-run',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    BASE + '/',
  ], { stdio: 'ignore' });
}

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes(host));
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        ws.onmessage = (ev) => {
          const m = JSON.parse(ev.data);
          if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
        };
        return;
      }
    } catch {}
    await wait(250);
  }
  throw new Error('headless Edge 没起来');
}

function send(method, params = {}) {
  const id = ++msgId;
  return new Promise((res) => {
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.error) throw new Error('CDP 错误：' + JSON.stringify(r.error));
  const d = r.result;
  if (d.exceptionDetails) throw new Error('页面异常：' + JSON.stringify(d.exceptionDetails.exception?.description || d.exceptionDetails.text));
  return d.result?.value;
}

async function api(path, body) {
  const r = await fetch(BASE + '/api/pvp/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

async function main() {
  await startBrowser();
  await connect();
  await send('Runtime.enable');

  // 等页面脚本执行完（主菜单渲染）
  let ready = false;
  for (let i = 0; i < 40; i++) {
    if (await evalJs('typeof document.getElementById === "function" && !!document.getElementById("ovPvp")').catch(() => false)) { ready = true; break; }
    await wait(250);
  }
  if (!ready) throw new Error('页面没有渲染出主菜单（#ovPvp 不存在）');
  say('1) 主菜单「对战模式」按钮存在 ✓');

  let stage = await evalJs('document.getElementById("ovPvp").click(); PVP.stage');
  say('2) 点击进入大厅 → stage=' + stage + (stage === 'lobby' ? ' ✓' : ' ✗'));

  // 组卡（剑修 30 张）并建房
  const deck = await evalJs(`(async () => {
    PVP.intent = 'create';
    pvpDeckScreen('create');
    PVP.classId = 'sword';
    pvpRenderDeck();
    const pool = pvpDeckPool();
    PVP.deck = pool.slice(0, 30);
    pvpRenderDeck();
    await pvpConfirmDeck();
    return { stage: PVP.stage, roomId: PVP.roomId, seat: PVP.seat, deckLen: PVP.deck.length, poolLen: pool.length };
  })()`);
  say('3) 组卡+建房 → ' + JSON.stringify(deck));
  if (!deck.roomId) throw new Error('建房失败，stage=' + deck.stage);
  await wait(1200);
  say('4) 房主等待状态 → stage=' + await evalJs('PVP.stage') + '，提示=' + await evalJs('(document.getElementById("pvpHint")||{}).textContent || ""'));

  // 第二个玩家：加入 + ready
  const other = { classId: 'sword', deck: deck.poolLen ? (await evalJs('pvpDeckPool().slice(0,30)')) : [] };
  const j = await api('join', { roomId: deck.roomId, classId: other.classId, deck: other.deck });
  say('5) 第二个玩家加入 → ' + JSON.stringify({ ok: j.ok, seat: j.seat, error: j.error }));
  if (!j.ok) throw new Error('加入失败：' + j.error);
  const rdy = await api('ready', { roomId: deck.roomId, token: j.token });
  say('6) 第二个玩家 ready → ' + JSON.stringify({ ok: rdy.ok, phase: rdy.phase, error: rdy.error }));

  // 等页面轮询到 battle
  let v = null;
  for (let i = 0; i < 20; i++) {
    await wait(500);
    v = await evalJs(`(() => ({ stage: PVP.stage, phase: PVP.phase, hasView: !!PVP.view,
      hand: document.querySelectorAll('#pvpHand .card').length,
      foeHp: PVP.view ? PVP.view.foe.hp : null, meHp: PVP.view ? PVP.view.me.hp : null,
      active: PVP.view ? PVP.view.active : null,
      logLines: document.querySelectorAll('#pvpLog .line').length,
      foeName: (document.getElementById('pvpFoeName')||{}).textContent || '',
      endBtn: !!document.getElementById('pvpEnd') }))()`).catch(() => null);
    if (v && v.stage === 'battle' && v.hand > 0) break;
  }
  say('7) 对战界面 → ' + JSON.stringify(v));
  if (!v || v.stage !== 'battle') throw new Error('页面没有进入对战界面');
  if (v.hand < 1) throw new Error('手牌为空');
  if (!v.endBtn) throw new Error('缺少结束回合按钮');
  if (v.foeHp !== 90 || v.meHp !== 90) say('   （注：HP 非 90/90，可能是先手补偿或自定义血量）');

  // 对手保持轮询：自己回合就 end_turn（简单 bot）
  let botSeat = j.seat;
  let botStop = false;
  const botLoop = (async () => {
    let since = 0;
    while (!botStop) {
      try {
        const p = await fetch(`${BASE}/api/pvp/poll?room=${deck.roomId}&token=${j.token}&since=${since}`);
        const pb = await p.json();
        if (!pb.ok) { await wait(500); continue; }
        since = pb.seq;
        if (pb.phase === 'battle' && pb.view && pb.view.active === botSeat) {
          await api('action', { roomId: deck.roomId, token: j.token, seq: pb.seq, action: { type: 'end_turn' } });
        }
        if (pb.phase === 'finished') break;
      } catch { await wait(500); }
      await wait(300);
    }
  })();

  // 页面：结束回合
  const seqBefore = await evalJs('PVP.seq');
  await evalJs('pvpEndTurn(); 1');
  let moved = null;
  for (let i = 0; i < 12; i++) {
    await wait(500);
    moved = await evalJs(`({ seq: PVP.seq, active: PVP.view ? PVP.view.active : null, logLines: document.querySelectorAll('#pvpLog .line').length })`);
    if (moved && moved.seq > seqBefore) break;
  }
  say('8) 点「结束回合」→ seq ' + seqBefore + ' → ' + JSON.stringify(moved) + (moved && moved.seq > seqBefore ? ' ✓' : ' ✗'));

  // 等 bot 回合结束，回到我方
  let back = null;
  for (let i = 0; i < 20; i++) {
    await wait(600);
    back = await evalJs(`({ active: PVP.view ? PVP.view.active : null, stage: PVP.stage, seq: PVP.seq, hand: document.querySelectorAll('#pvpHand .card').length })`);
    if (back && back.active === 0 && back.stage === 'battle') break;
  }
  say('9) 轮回到我方 → ' + JSON.stringify(back));

  // 点一张手牌（可能因能量不足/需要目标失败，只记录）
  const click = await evalJs(`(() => {
    const el = document.querySelector('#pvpHand .card');
    if (!el) return { clicked: false };
    const before = PVP.seq;
    el.click();
    return { clicked: true, before };
  })()`);
  await wait(1500);
  const afterClick = await evalJs(`({ seq: PVP.seq, hand: document.querySelectorAll('#pvpHand .card').length, msg: (document.getElementById("pvpHint")||{}).textContent || "" })`);
  say('10) 点击手牌 → ' + JSON.stringify({ ...click, after: afterClick }));

  botStop = true;
  await botLoop.catch(() => {});

  // 认输结算
  const fins = await evalJs('pvpDo({ type: "concede" }); 1').catch((e) => String(e));
  await wait(1000);
  const over = await evalJs(`({ stage: PVP.stage, phase: PVP.phase, winner: PVP.view ? PVP.view.winner : null, hasResult: !!document.querySelector('#ovBox') })`);
  say('11) 认输 → ' + JSON.stringify({ fins, over }));

  say('=== 完成 ===');
}

main()
  .catch((e) => { say('❌ 失败：' + e.message); process.exitCode = 1; })
  .finally(() => {
    try { ws && ws.close(); } catch {}
    try { proc && proc.kill(); } catch {}
    try { rmSync(USERDATA, { recursive: true, force: true }); } catch {}
    setTimeout(() => process.exit(process.exitCode || 0), 800);
  });
