// PvP 房间服务器（M1 通信层，零依赖）
//
// 挂在 web/server.mjs 的 /api/pvp/* 路由下，负责：
//   · 房间创建 / 加入 / 双方就绪 → 开局
//   · HTTP 长轮询（poll）：有变化立即返回，无变化挂起至多 20s
//   · 动作提交：seq 幂等校验 → applyAction → 广播给两个客户端
//   · 回合超时 90s：自动结束回合（M2 再升级为 bot 代打）
//
// 引擎本身来自 pvp-bundle.mjs（tools/build-pvp.mjs 由 TS 源码生成），
// 本文件不 import TypeScript、不依赖任何第三方包。

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createPvpBattle, applyAction, toView, loadGameData, playableCards, scoreCard, incomingDamage, chooseTarget } from './pvp-bundle.mjs';

const DATA = loadGameData();

const ROOM_TTL = 30 * 60_000;      // 房间闲置 30 分钟回收
const POLL_HOLD_MS = 20_000;       // 长轮询挂起上限
const TURN_TIMEOUT_MS = 90_000;    // 单回合超时
const OFFLINE_MS = 25_000;         // 超过该时长没有任何请求视为离线（长轮询挂起 20s，留余量）
const MAX_BODY = 1 << 20;          // 1 MB
const MAX_ROOMS = 200;             // 同时存在的房间上限（防内存打爆）
const ACTION_RATE_PER_SEC = 12;    // 单座位每秒最多动作数（防脚本刷）
const IP_RATE_PER_MIN = 30;        // 单 IP 每分钟最多建房/加入次数

/** 简易 IP 限流：ip → { start, count } */
const IP_RATES = new Map();

/** 常量时间比较 token（防时序攻击） */
function tokenEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

function ipRateOk(req) {
  const ip = req.socket?.remoteAddress ?? 'unknown';
  const now = Date.now();
  const rec = IP_RATES.get(ip);
  if (!rec || now - rec.start > 60_000) {
    IP_RATES.set(ip, { start: now, count: 1 });
    return true;
  }
  rec.count += 1;
  return rec.count <= IP_RATE_PER_MIN;
}

/** @type {Map<string, Room>} */
const ROOMS = new Map();

const CLASS_IDS = new Set(['sword', 'talisman', 'alchemy', 'body', 'demon']);

let roomSeq = 0;
/** 房号：4 位纯数字（如 0427），便于口头报/手输 */
function newRoomId() {
  for (let attempt = 0; attempt < 200; attempt++) {
    const id = String(randomBytes(3).readUIntBE(0, 3) % 10000).padStart(4, '0');
    if (!ROOMS.has(id)) return id;
  }
  roomSeq += 1;
  return String(roomSeq % 10000).padStart(4, '0');
}

function newToken() {
  return randomBytes(24).toString('hex');
}

// ─────────────── HTTP 小工具 ───────────────

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('JSON 解析失败'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

// ─────────────── 卡组校验 ───────────────

function validateDeck(classId, deck) {
  if (typeof classId !== 'string' || !CLASS_IDS.has(classId)) {
    return { ok: false, error: '职业无效' };
  }
  if (!Array.isArray(deck) || deck.length !== 30) {
    return { ok: false, error: '卡组必须是 30 张' };
  }
  const count = new Map();
  let uniqueCount = 0;
  for (const id of deck) {
    if (typeof id !== 'string') return { ok: false, error: '卡牌 id 必须是字符串' };
    const def = DATA.cards.get(id);
    if (!def) return { ok: false, error: `未知卡牌：${id}` };
    if (def.unplayable) return { ok: false, error: `不可用卡牌：${id}` };
    if (def.type === 'status' || def.type === 'curse') {
      return { ok: false, error: `状态/诅咒牌不能携带：${id}` };
    }
    // PvP 允许：本职业牌、中立牌、随从牌（随从是符修等流派的核心，M0 已确认可安全投影）
    if (def.class !== classId && def.class !== 'neutral' && def.class !== 'minion') {
      return { ok: false, error: `卡牌 ${id} 不属于该职业` };
    }
    if (def.keywords?.includes('absolute_unique') || def.race === 'demongod') {
      uniqueCount += 1;
      if (uniqueCount > 1) return { ok: false, error: '绝对唯一（魔神）牌最多携带 1 张' };
    }
    const n = (count.get(id) ?? 0) + 1;
    const cap = def.rarity === 'rare' ? 1 : 2;
    if (n > cap) return { ok: false, error: `卡牌 ${id} 超出可携带上限（${cap} 张）` };
    count.set(id, n);
  }
  return { ok: true };
}

// ─────────────── 房间 ───────────────

function makeRoom(hostToken, hostClassId, hostDeck) {
  const room = {
    id: newRoomId(),
    createdAt: Date.now(),
    players: [
      { token: hostToken, ready: false, classId: hostClassId, deck: hostDeck, lastSeen: Date.now() },
      null,
    ],
    battle: null,
    seq: 0,
    events: [],          // 最近 200 条 {seq, seat, text}
    waiters: [],         // 长轮询挂起者 [{seat, since, res, timer}]
    phase: 'waiting',    // waiting | ready | battle | finished
    winner: null,
    turnTimer: null,
    offlineNotified: false,
    rates: [{ start: 0, count: 0 }, { start: 0, count: 0 }], // 每座位动作频率
  };
  ROOMS.set(room.id, room);
  return room;
}

function seatOfPlayer(room, token) {
  if (room.players[0] && tokenEq(room.players[0].token, token)) return 0;
  if (room.players[1] && tokenEq(room.players[1].token, token)) return 1;
  return -1;
}

function pushEvent(room, seat, text) {
  room.seq += 1;
  room.events.push({ seq: room.seq, seat, text });
  if (room.events.length > 200) room.events.splice(0, room.events.length - 200);
}

function onlineFlags(room) {
  const now = Date.now();
  return room.players.map((p) => (p ? now - p.lastSeen <= OFFLINE_MS : false));
}

function buildPayload(room, seat) {
  const online = onlineFlags(room);
  if (room.phase === 'waiting' || room.phase === 'ready') {
    return {
      ok: true,
      seq: room.seq,
      phase: room.phase,
      view: null,
      events: room.events.slice(),
      online,
      players: room.players.map((p) => (p ? { joined: true, ready: p.ready } : { joined: false, ready: false })),
    };
  }
  return {
    ok: true,
    seq: room.seq,
    phase: room.phase,
    view: toView(room.battle, seat),
    events: room.events.slice(),
    online,
    result: room.phase === 'finished' ? { winner: room.winner } : undefined,
  };
}

function flushWaiters(room) {
  const pending = room.waiters.splice(0);
  for (const w of pending) {
    clearTimeout(w.timer);
    try {
      sendJson(w.res, 200, buildPayload(room, w.seat));
    } catch {
      // 客户端已断开，忽略
    }
  }
}

// ─────────────── AI 托管（回合超时代打） ───────────────

const FOE_TARGET = 'foe_player';
const AUTO_MAX_STEPS = 14;

/**
 * 用 PvE 的 bot 评分替当前行动方打完这一回合（超时/断线托管）。
 * 返回 true 表示对局已结束。
 */
function autoPlayTurn(room) {
  const b = room.battle;
  if (!b || room.phase !== 'battle') return false;
  const seat = b.active;
  const st = b.sides[seat].state;
  for (let step = 0; step < AUTO_MAX_STEPS; step++) {
    if (b.phase !== 'turn' || b.active !== seat) break;
    // ① 选牌待办：候选牌挑第一张；弃牌逐张弃，弃不动就收尾
    if (st.pendingCardChoose) {
      const id = st.pendingCardChoose.choices[0];
      if (!id) { st.pendingCardChoose = null; continue; }
      applyAction(b, seat, { type: 'choose_card', cardId: id });
      continue;
    }
    if (st.pendingPick) {
      const card = st.hand[0];
      if (card && applyAction(b, seat, { type: 'pick_hand', handUid: card.uid }).ok) continue;
      if (!applyAction(b, seat, { type: 'finish_discard' }).ok) st.pendingPick = null;
      continue;
    }
    // ② 随从先攻击
    let attacked = false;
    for (const s of st.summons) {
      if (s.hp > 0 && s.canAttack && !s.hasAttacked) {
        if (applyAction(b, seat, { type: 'minion_attack', uid: s.uid, targetId: FOE_TARGET }).ok) attacked = true;
      }
    }
    if (attacked) continue;
    // ③ 出牌：用 bot 评分挑最高分
    let played = false;
    try {
      const playable = playableCards(DATA, st);
      const incoming = incomingDamage(DATA, st);
      let best = null;
      for (const c of playable) {
        let s = 0;
        try { s = scoreCard(DATA, st, c, 'greedy', incoming); } catch { s = 0; }
        if (!best || s > best.s) best = { c, s };
      }
      if (best && best.s > 0) {
        const idx = st.hand.findIndex((c) => c.uid === best.c.uid);
        const target = chooseTarget(st, 0);
        played = applyAction(b, seat, {
          type: 'play_card', handIndex: idx, targetId: target ? target.id : undefined,
        }).ok;
      }
    } catch { /* 评分异常：放弃本回合剩余出牌 */ }
    if (!played) break;
  }
  if (b.phase === 'turn' && b.active === seat) applyAction(b, seat, { type: 'end_turn' });
  return b.phase === 'finished';
}

function startTurnTimer(room) {
  if (room.turnTimer) clearTimeout(room.turnTimer);
  if (room.phase !== 'battle') return;
  room.turnTimer = setTimeout(() => {
    if (room.phase !== 'battle' || !room.battle) return;
    const seat = room.battle.active;
    const finished = autoPlayTurn(room);
    pushEvent(room, seat, '回合超时，已由 AI 托管出牌');
    if (finished || room.battle.phase === 'finished') {
      room.phase = 'finished';
      room.winner = room.battle.winner;
      if (room.turnTimer) clearTimeout(room.turnTimer);
    }
    flushWaiters(room);
    startTurnTimer(room);
  }, TURN_TIMEOUT_MS);
  // 不阻塞进程退出
  if (typeof room.turnTimer.unref === 'function') room.turnTimer.unref();
}

function joinRoom(room, token, classId, deck) {
  room.players[1] = { token, ready: false, classId, deck, lastSeen: Date.now() };
  room.phase = 'ready';
  pushEvent(room, 1, '挑战者已加入');
  flushWaiters(room);
}

function tryStartBattle(room) {
  if (room.battle || !room.players[1]) return false;
  const seed = (Date.now() % 1_000_000) + room.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  try {
    room.battle = createPvpBattle(DATA, {
      seed,
      players: [
        { classId: room.players[0].classId, deckCardIds: room.players[0].deck, upgraded: true },
        { classId: room.players[1].classId, deckCardIds: room.players[1].deck, upgraded: true },
      ],
    });
  } catch (e) {
    pushEvent(room, -1, '开局失败：' + String(e && e.message ? e.message : e));
    room.phase = 'ready';
    return false;
  }
  room.phase = 'battle';
  room.seq += 1;
  room.events.push({ seq: room.seq, seat: -1, text: '对战开始：' + room.players[0].classId + ' vs ' + room.players[1].classId });
  flushWaiters(room);
  startTurnTimer(room);
  return true;
}

function touch(room) {
  room.lastSeen = Date.now();
}

// 房间回收（惰性检查：每次请求时清理过期房间）
function sweepRooms() {
  const now = Date.now();
  for (const [id, room] of ROOMS) {
    // 双方都长时间离线（如两个浏览器都关掉）→ 提前回收，不等 30 分钟
    const bothOffline = room.phase === 'battle'
      && room.players.every((p) => !p || now - p.lastSeen > 10 * 60_000);
    if (now - room.lastSeen > ROOM_TTL || bothOffline) {
      if (room.turnTimer) clearTimeout(room.turnTimer);
      for (const w of room.waiters) {
        clearTimeout(w.timer);
        try { sendJson(w.res, 200, { ok: false, error: '房间已过期' }); } catch { /* ignore */ }
      }
      ROOMS.delete(id);
    }
  }
}

// ─────────────── 路由入口 ───────────────

/**
 * 处理 /api/pvp/* 请求。由 web/server.mjs 调用。
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {URL} url
 */
export async function handlePvp(req, res, url) {
  sweepRooms();
  const path = url.pathname;
  try {
    if (path === '/api/pvp/room' && req.method === 'POST') {
      if (!ipRateOk(req)) return sendJson(res, 429, { ok: false, error: '操作过于频繁，请稍后再试' });
      if (ROOMS.size >= MAX_ROOMS) return sendJson(res, 503, { ok: false, error: '服务器房间已满，请稍后再试' });
      const body = await readBody(req);
      const v = validateDeck(body.classId, body.deck);
      if (!v.ok) return sendJson(res, 400, { ok: false, error: v.error });
      const token = newToken();
      const room = makeRoom(token, body.classId, body.deck);
      touch(room);
      pushEvent(room, 0, '房间已创建');
      console.log(`[pvp] 房间 ${room.id} 创建（${body.classId}）`);
      return sendJson(res, 200, { ok: true, roomId: room.id, seat: 0, token });
    }

    if (path === '/api/pvp/join' && req.method === 'POST') {
      if (!ipRateOk(req)) return sendJson(res, 429, { ok: false, error: '操作过于频繁，请稍后再试' });
      const body = await readBody(req);
      const room = ROOMS.get(body.roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      if (room.players[1]) return sendJson(res, 409, { ok: false, error: '房间已满' });
      if (room.phase !== 'waiting' && room.phase !== 'ready') {
        return sendJson(res, 409, { ok: false, error: '对局已开始' });
      }
      const v = validateDeck(body.classId, body.deck);
      if (!v.ok) return sendJson(res, 400, { ok: false, error: v.error });
      const token = newToken();
      joinRoom(room, token, body.classId, body.deck);
      touch(room);
      console.log(`[pvp] 房间 ${room.id} 加入（${body.classId}）`);
      return sendJson(res, 200, { ok: true, roomId: room.id, seat: 1, token });
    }

    if (path === '/api/pvp/ready' && req.method === 'POST') {
      const body = await readBody(req);
      const room = ROOMS.get(body.roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      const seat = seatOfPlayer(room, body.token);
      if (seat < 0) return sendJson(res, 403, { ok: false, error: 'token 无效' });
      room.players[seat].ready = true;
      room.players[seat].lastSeen = Date.now();
      pushEvent(room, seat, '已准备');
      if (room.players[0]?.ready && room.players[1]?.ready) tryStartBattle(room);
      touch(room);
      flushWaiters(room);
      return sendJson(res, 200, { ok: true, seq: room.seq, phase: room.phase });
    }

    // 断线重连：客户端刷新/断网后用同一 token 恢复座位与视图
    if (path === '/api/pvp/reconnect' && req.method === 'POST') {
      const body = await readBody(req);
      const room = ROOMS.get(body.roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      const seat = seatOfPlayer(room, body.token);
      if (seat < 0) return sendJson(res, 403, { ok: false, error: 'token 无效' });
      room.players[seat].lastSeen = Date.now();
      room.offlineNotified = false;
      touch(room);
      pushEvent(room, seat, '已重新连接');
      flushWaiters(room);
      return sendJson(res, 200, { ...buildPayload(room, seat), roomId: room.id, seat });
    }

    if (path === '/api/pvp/poll' && req.method === 'GET') {
      const roomId = url.searchParams.get('room') ?? '';
      const token = url.searchParams.get('token') ?? '';
      const since = Number(url.searchParams.get('since') ?? '0');
      const room = ROOMS.get(roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      const seat = seatOfPlayer(room, token);
      if (seat < 0) return sendJson(res, 403, { ok: false, error: 'token 无效' });
      room.players[seat].lastSeen = Date.now();
      touch(room);
      // 对手离线提示（只推一次；对手回来后复位）
      const foe = room.players[1 - seat];
      const foeOffline = room.phase === 'battle' && foe && Date.now() - foe.lastSeen > OFFLINE_MS;
      if (foeOffline && !room.offlineNotified) {
        room.offlineNotified = true;
        pushEvent(room, -1, '对手已离线，等待重连（超时将由 AI 托管）');
      } else if (!foeOffline) {
        room.offlineNotified = false;
      }
      if (room.seq > since || room.phase === 'finished' || room.phase === 'waiting' || room.phase === 'ready') {
        return sendJson(res, 200, buildPayload(room, seat));
      }
      // 挂起等待变化
      const waiter = {
        seat,
        since,
        res,
        timer: setTimeout(() => {
          const idx = room.waiters.indexOf(waiter);
          if (idx >= 0) room.waiters.splice(idx, 1);
          try { sendJson(res, 200, buildPayload(room, seat)); } catch { /* ignore */ }
        }, POLL_HOLD_MS),
      };
      if (typeof waiter.timer.unref === 'function') waiter.timer.unref();
      room.waiters.push(waiter);
      req.on('close', () => {
        const idx = room.waiters.indexOf(waiter);
        if (idx >= 0) room.waiters.splice(idx, 1);
        clearTimeout(waiter.timer);
      });
      return; // 响应延后
    }

    if (path === '/api/pvp/action' && req.method === 'POST') {
      const body = await readBody(req);
      const room = ROOMS.get(body.roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      const seat = seatOfPlayer(room, body.token);
      if (seat < 0) return sendJson(res, 403, { ok: false, error: 'token 无效' });
      // 频率限制：单座位每秒最多 ACTION_RATE_PER_SEC 次（防脚本狂刷）
      const now = Date.now();
      const rate = room.rates[seat];
      if (now - rate.start > 1000) { rate.start = now; rate.count = 0; }
      rate.count += 1;
      if (rate.count > ACTION_RATE_PER_SEC) {
        return sendJson(res, 429, { ok: false, error: '操作过于频繁' });
      }
      if (room.phase !== 'battle') return sendJson(res, 409, { ok: false, error: '对局未在进行中' });
      if (Number(body.seq) !== room.seq) {
        return sendJson(res, 409, { ok: false, error: 'seq 已过期，请先 poll', seq: room.seq });
      }
      const r = applyAction(room.battle, seat, body.action ?? { type: 'end_turn' });
      room.players[seat].lastSeen = Date.now();
      if (!r.ok) {
        sendJson(res, 200, { ok: false, error: r.error, seq: room.seq });
        flushWaiters(room);
        return;
      }
      pushEvent(room, seat, `动作：${body.action?.type ?? 'end_turn'}`);
      if (r.finished) {
        room.phase = 'finished';
        room.winner = room.battle.winner;
        if (room.turnTimer) clearTimeout(room.turnTimer);
        pushEvent(room, -1, '对局结束');
      }
      touch(room);
      flushWaiters(room);
      startTurnTimer(room);
      return sendJson(res, 200, {
        ok: true,
        seq: room.seq,
        phase: room.phase,
        pendingChoice: r.pendingChoice === true,
        view: toView(room.battle, seat),
      });
    }

    if (path === '/api/pvp/leave' && req.method === 'POST') {
      const body = await readBody(req);
      const room = ROOMS.get(body.roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      const seat = seatOfPlayer(room, body.token);
      if (seat < 0) return sendJson(res, 403, { ok: false, error: 'token 无效' });
      if (room.battle && room.phase === 'battle') {
        const r = applyAction(room.battle, seat, { type: 'concede' });
        if (r.ok) {
          room.phase = 'finished';
          room.winner = room.battle.winner;
          pushEvent(room, seat, '离开对局（判负）');
        }
      }
      if (room.turnTimer) clearTimeout(room.turnTimer);
      flushWaiters(room);
      if (ROOMS.has(room.id)) ROOMS.delete(room.id);
      return sendJson(res, 200, { ok: true });
    }

    if (path === '/api/pvp/status' && req.method === 'GET') {
      const roomId = url.searchParams.get('room') ?? '';
      const room = ROOMS.get(roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在' });
      return sendJson(res, 200, {
        ok: true,
        id: room.id,
        phase: room.phase,
        seq: room.seq,
        players: room.players.map((p) => (p ? { classId: p.classId, ready: p.ready, deck: p.deck.length } : null)),
        winner: room.winner,
        events: room.events.slice(-20),
      });
    }

    return sendJson(res, 404, { ok: false, error: '未知 PvP 接口：' + path });
  } catch (e) {
    const status = e && e.status ? e.status : 500;
    try { sendJson(res, status, { ok: false, error: String(e && e.message ? e.message : e) }); } catch { /* ignore */ }
  }
}

/** 供调试/测试：当前房间数 */
export function roomCount() {
  return ROOMS.size;
}
