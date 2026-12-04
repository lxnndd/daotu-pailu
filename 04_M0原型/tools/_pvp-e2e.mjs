// M1 端到端验证：起本地服务器，两个 HTTP 客户端通过 /api/pvp/* 打完整一局
//
// 验证点：
//   · 建房 / 加入 / 双方 ready 开局
//   · 长轮询能拿到视图与事件
//   · action 的 seq 幂等校验
//   · 整局能分出胜负（真实伤害穿过投影/回写/网络序列化）
//
// 用法：node tools/_pvp-e2e.mjs [端口=8799]
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameData } from '../web/pvp-bundle.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

const PORT = Number(process.argv[2] ?? 8799);
const BASE = `http://127.0.0.1:${PORT}`;

const data = loadGameData();

/** 职业池 + 中立池构筑 30 张（稀有 1、其它 2） */
function buildDeck(classId) {
  const ids = [];
  const take = (pool) => {
    for (const c of pool) {
      const cap = c.rarity === 'rare' ? 1 : 2;
      for (let i = 0; i < cap && ids.length < 30; i++) ids.push(c.id);
    }
  };
  const own = [...data.cards.values()].filter(
    (c) => c.class === classId && !c.unplayable && c.type !== 'status' && c.type !== 'curse',
  );
  take(own);
  if (ids.length < 30) {
    const neutral = [...data.cards.values()].filter(
      (c) => c.class === 'neutral' && !c.unplayable && c.type !== 'status' && c.type !== 'curse',
    );
    take(neutral);
  }
  return ids.slice(0, 30);
}

async function post(path, body) {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}
async function get(path) {
  const r = await fetch(BASE + path);
  return r.json();
}

function waitHealth(timeoutMs = 15_000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const j = await get('/health');
        if (j.ok) return resolve(j);
      } catch { /* not up yet */ }
      if (Date.now() - t0 > timeoutMs) return reject(new Error('服务器启动超时'));
      setTimeout(tick, 150);
    };
    tick();
  });
}

// ── 起服务器 ──
const child = spawn(process.execPath, ['web/server.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), ROOT: join(ROOT, 'web') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
child.stdout.on('data', (d) => { serverLog += d; });
child.stderr.on('data', (d) => { serverLog += d; });

let failed = false;
try {
  const health = await waitHealth();
  console.log('服务器就绪：', JSON.stringify(health));

  const deckA = buildDeck('sword');
  const deckB = buildDeck('body');
  console.log(`卡组：剑修 ${deckA.length} 张 / 体修 ${deckB.length} 张`);

  // 建房
  const room = await post('/api/pvp/room', { classId: 'sword', deck: deckA });
  if (!room.ok) throw new Error('建房失败：' + room.error);
  console.log(`房间 ${room.roomId}，房主 seat=${room.seat}`);

  // 加入
  const join = await post('/api/pvp/join', { roomId: room.roomId, classId: 'body', deck: deckB });
  if (!join.ok) throw new Error('加入失败：' + join.error);
  console.log(`加入 seat=${join.seat}`);

  // 双方 ready
  const r0 = await post('/api/pvp/ready', { roomId: room.roomId, token: room.token });
  const r1 = await post('/api/pvp/ready', { roomId: room.roomId, token: join.token });
  if (!r0.ok || !r1.ok) throw new Error('ready 失败');
  console.log(`双方就绪，phase=${r1.phase}`);

  // 两个客户端各自的序号与视图
  const clients = [
    { seat: 0, token: room.token, seq: -1, view: null },
    { seat: 1, token: join.token, seq: -1, view: null },
  ];

  // 第一次 poll：拿到开局视图
  for (const c of clients) {
    const p = await get(`/api/pvp/poll?room=${room.roomId}&token=${c.token}&since=0`);
    if (!p.ok) throw new Error('poll 失败：' + p.error);
    c.seq = p.seq;
    c.view = p.view;
  }
  if (clients[0].view?.phase !== 'turn') throw new Error('开局视图异常');

  // ── 对局循环 ──
  let steps = 0;
  let actions = 0;
  let finished = false;
  let staleSeqProbe = false;

  while (!finished && steps++ < 400) {
    const active = clients[0].view?.active === 0 ? clients[0] : clients[1];
    const v = active.view;
    if (!v || v.phase === 'finished') { finished = v?.phase === 'finished'; break; }

    // 决策：优先出一张可负担的牌（试带目标 → 不带目标），否则结束回合
    let action = { type: 'end_turn' };
    const playable = v.me.hand.filter((c) => c.cost <= v.me.energy);
    if (playable.length > 0 && actions < 60) {
      const card = playable[0];
      action = { type: 'play_card', handIndex: v.me.hand.indexOf(card), targetId: 'foe_player' };
    }

    // 顺带验证 seq 幂等：故意先发一个过期 seq，应被 409 拒绝
    if (!staleSeqProbe && active === clients[0]) {
      staleSeqProbe = true;
      const bad = await post('/api/pvp/action', {
        roomId: room.roomId, token: active.token, seq: 0, action: { type: 'end_turn' },
      });
      if (bad.ok !== false) throw new Error('过期 seq 未被拒绝');
    }

    const res = await post('/api/pvp/action', {
      roomId: room.roomId, token: active.token, seq: active.seq, action,
    });
    if (!res.ok) {
      // 出牌失败则改结束回合
      if (action.type !== 'end_turn') {
        const res2 = await post('/api/pvp/action', {
          roomId: room.roomId, token: active.token, seq: active.seq, action: { type: 'end_turn' },
        });
        if (!res2.ok) throw new Error('end_turn 也失败：' + res2.error);
        active.seq = res2.seq;
        active.view = res2.view;
      } else {
        throw new Error('动作失败：' + res.error);
      }
    } else {
      active.seq = res.seq;
      active.view = res.view;
      actions++;
    }

    if (res.phase === 'finished' || active.view?.phase === 'finished') {
      finished = true;
      break;
    }

    // 让另一个客户端也 poll 到最新视图（模拟真实双端）
    const other = clients[1 - active.seat];
    const p = await get(`/api/pvp/poll?room=${room.roomId}&token=${other.token}&since=${other.seq}`);
    if (!p.ok) throw new Error('poll 失败：' + p.error);
    other.seq = p.seq;
    other.view = p.view;
  }

  // 结束后双方各 poll 一次，拿真实终局视图
  for (const c of clients) {
    const p = await get(`/api/pvp/poll?room=${room.roomId}&token=${c.token}&since=${c.seq}`);
    if (p.ok && p.view) { c.seq = p.seq; c.view = p.view; }
  }

  const status = await get(`/api/pvp/status?room=${room.roomId}`);
  console.log('\n=== 对局结果 ===');
  console.log('phase:', status.phase, ' seq:', status.seq, ' winner:', status.winner);
  console.log('步数:', steps, ' 动作数:', actions);
  console.log('双方 HP:', clients.map((c) => c.view?.me?.hp).join(' / '));
  console.log('事件尾部:', status.events.slice(-4).map((e) => e.text).join(' | '));

  if (!finished) throw new Error('对局未在 400 步内结束');
  if (status.phase !== 'finished') throw new Error('服务器 phase 未结束');
  if (status.winner === null) throw new Error('没有胜者');
  console.log('\n✅ M1 端到端通过：建房 → 加入 → 对局 → 结算 全链路正常');
} catch (e) {
  failed = true;
  console.error('❌ M1 端到端失败：' + (e && e.message ? e.message : e));
  console.error('--- 服务器日志 ---\n' + serverLog.slice(-2000));
} finally {
  child.kill();
  process.exit(failed ? 1 : 0);
}
