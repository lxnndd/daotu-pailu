// 临时：伪造 PvP 对战视图截图（headless Edge + CDP，file:// 打开单文件产物）
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const USERDATA = (process.env.TEMP || '/tmp') + '/pvp-shot';
const DEBUG_PORT = 9336;
const FILE = 'file:///C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/三层试玩.html';
const OUT = process.argv[2] || '_shot-pvp.png';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let proc, ws, msgId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res) => {
  const id = ++msgId; pending.set(id, res); ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('页面异常：' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
  return r.result?.result?.value;
};

(async () => {
  try { rmSync(USERDATA, { recursive: true, force: true }); } catch {}
  proc = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${USERDATA}`,
    '--no-first-run', '--disable-gpu', '--disable-extensions', '--window-size=1600,1000', FILE], { stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
        break;
      }
    } catch {}
    await wait(250);
  }
  if (!ws) throw new Error('浏览器没起来');
  await send('Runtime.enable'); await send('Page.enable');
  await wait(1500);
  const ok = await evalJs(`(typeof PVP === 'object' && typeof pvpRenderBattle === 'function')`);
  if (!ok) throw new Error('页面模块未就绪');
  const view = {
    seat: 1, active: 1, phase: 'turn', round: 4,
    me: {
      classId: 'sword', hp: 58, maxHp: 90, block: 0,
      statuses: [{ id: 'strength', stacks: 2 }], energy: 3, energyMax: 3,
      hand: [
        { uid: 1, defId: 'sword_dragon', upgraded: false, cost: 1 },
        { uid: 2, defId: 'sword_heart', upgraded: false, cost: 1 },
        { uid: 3, defId: 'summon_voidwalker', upgraded: false, cost: 1 },
        { uid: 4, defId: 'summon_mogushan_warden', upgraded: false, cost: 2 },
      ],
      handCount: 4, drawCount: 16, discardCount: 5, exhaustCount: 0, relics: [], potions: [],
      summons: [{ uid: 11, defId: 'summon_emerald_skytalon', hp: 1, maxHp: 1, atk: 2, canAttack: true }],
      pendingPick: null, pendingCardChoose: null,
    },
    foe: {
      classId: 'demon', hp: 87, maxHp: 90, block: 4,
      statuses: [{ id: 'strength', stacks: 6 }], energy: 3, energyMax: 3, hand: [], handCount: 5,
      drawCount: 19, discardCount: 6, exhaustCount: 0, relics: [], potions: [],
      summons: [{ uid: 21, defId: 'summon_vilefiend', hp: 2, maxHp: 2, atk: 2, canAttack: false }],
    },
    log: ['随从「翡翠天爪枭」攻击「对手」，造成 2 点伤害', '对手打出「血刃」：造成 10 点伤害，失去 3 点生命', '你打出「吸命」'],
  };
  await evalJs(`(() => {
    hideOverlay();
    document.body.classList.add('pvp-mode');
    document.getElementById('pvpView').style.display = 'flex';
    PVP.stage = 'battle'; PVP.intent = 'join'; PVP.classId = 'sword'; PVP.seat = 1; PVP.roomId = '8899';
    PVP.seq = 9; PVP.online = [true, true]; PVP.msg = '';
    PVP.view = ${JSON.stringify(view)};
    pvpRenderBattle();
    return 'ok';
  })()`);
  await wait(600);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
  console.log('截图：', OUT);
  try { proc.kill(); } catch {}
  process.exit(0);
})().catch((e) => { console.error('失败：', e.message); try { proc?.kill(); } catch {} process.exit(1); });
