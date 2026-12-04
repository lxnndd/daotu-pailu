#!/usr/bin/env node
// 临时测试工具：一个机器人加入/创建 PvP 房间，与人类对战（用于线上实战测试）
// 用法：
//   node tools/_pvp-bot.mjs <房间号> [职业]     加入已有房间
//   node tools/_pvp-bot.mjs --create [职业]     创建房间并打印房号（机器人坐 0 号位，先手）
// 机器人会在本地记录 token（tools/_pvp-bot.state.json），重启后可直接续接同一对局。
import { loadGameData } from '../web/pvp-bundle.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.PVP_BASE || 'http://47.105.123.182:8728';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.join(HERE, '_pvp-bot.state.json');
const data = loadGameData();

const CLASSES = ['sword', 'talisman', 'alchemy', 'body', 'demon'];
const args = process.argv.slice(2);
const CREATE = args[0] === '--create' || args[0] === '-c';
const ROOM_ARG = CREATE ? '' : (args[0] || '');
const CLASS_ARG = CREATE ? (args[1] || 'demon') : (args[1] || 'demon');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function req(p, body) {
  const opt = body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'GET' };
  const r = await fetch(BASE + p, opt);
  let j = {};
  try { j = await r.json(); } catch { /* 非 JSON */ }
  return { status: r.status, ...j };
}

function buildDeck(classId) {
  const capOf = (rarity) => (rarity === 'rare' ? 1 : 2);
  const pool = [...data.cards.values()].filter((c) =>
    !c.unplayable && c.type !== 'status' && c.type !== 'curse'
    && (c.class === classId || c.class === 'neutral' || c.class === 'minion'));
  const cnt = new Map();
  const deck = [];
  const orders = [(c) => c.class === classId, (c) => c.class === 'minion', (c) => c.class === 'neutral'];
  for (const f of orders) {
    for (const c of pool.filter(f)) {
      if (deck.length >= 30) break;
      const cur = cnt.get(c.id) || 0;
      if (cur < capOf(c.rarity)) { deck.push(c.id); cnt.set(c.id, cur + 1); }
    }
  }
  return deck;
}

function decide(v) {
  const me = v.me;
  if (me.pendingCardChoose) return { type: 'choose_card', cardId: me.pendingCardChoose.choices[0] };
  if (me.pendingPick) {
    const h = me.hand[0];
    return h ? { type: 'pick_hand', handUid: h.uid } : { type: 'finish_discard' };
  }
  const s = (me.summons || []).find((x) => x.canAttack);
  if (s) return { type: 'minion_attack', uid: s.uid, targetId: 'foe_player' };
  const cands = me.hand.map((c, index) => ({ ...c, index })).filter((c) => c.cost <= me.energy);
  const rank = (c) => {
    const d = data.cards.get(c.defId) || {};
    return d.type === 'attack' ? 3 : d.type === 'skill' ? 2 : d.type === 'power' ? 1 : 0;
  };
  cands.sort((a, b) => rank(b) - rank(a) || b.cost - a.cost);
  for (const c of cands) {
    const d = data.cards.get(c.defId) || {};
    const targetId = d.type === 'attack' || d.target === 'single_enemy' ? 'foe_player' : undefined;
    return { type: 'play_card', handIndex: c.index, targetId };
  }
  return { type: 'end_turn' };
}

function saveState(o) { try { fs.writeFileSync(STATE, JSON.stringify(o)); } catch { /* ignore */ } }
function loadState() { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return null; } }
function clearState() { try { fs.unlinkSync(STATE); } catch { /* ignore */ } }

async function main() {
  const classId = CLASSES.includes(CLASS_ARG) ? CLASS_ARG : 'demon';
  let roomId = ROOM_ARG, token = '', seat = 0, seq = 0;

  const st = loadState();
  if (st && st.base === BASE && (!ROOM_ARG || st.roomId === ROOM_ARG)) {
    roomId = st.roomId; token = st.token; seat = st.seat; seq = st.seq || 0;
    console.log(`续接上次对局：room=${roomId} seat=${seat}`);
  } else if (CREATE) {
    const deck = buildDeck(classId);
    if (deck.length < 30) { console.error('卡组不足 30 张：', deck.length); process.exit(1); }
    const c = await req('/api/pvp/room', { classId, deck });
    if (!c.ok) { console.error('建房失败：', c.error); process.exit(1); }
    roomId = c.roomId; token = c.token; seat = 0;
    console.log(`== 机器人已创建房间：${roomId} ==`);
    console.log(`请在游戏里「对战模式 → 加入房间」输入 ${roomId}（机器人职业：${classId}，坐 0 号位先手）`);
    await req('/api/pvp/ready', { roomId, token });
    saveState({ base: BASE, roomId, token, seat, seq });
  } else {
    const deck = buildDeck(classId);
    if (deck.length < 30) { console.error('卡组不足 30 张：', deck.length); process.exit(1); }
    const j = await req('/api/pvp/join', { roomId: ROOM_ARG, classId, deck });
    if (j.status === 404) { console.error(`房间 ${ROOM_ARG} 不存在`); process.exit(1); }
    if (!j.ok) { console.error('加入失败：', j.status, j.error); process.exit(1); }
    roomId = j.roomId; token = j.token; seat = j.seat;
    const r = await req('/api/pvp/ready', { roomId, token });
    console.log(`已加入房间 ${roomId}，座位 ${seat}，职业 ${classId}，ready=${r.ok ? 'ok' : (r.error || '失败')}`);
    saveState({ base: BASE, roomId, token, seat, seq: 0 });
  }
  console.log(`机器人就绪：room=${roomId} seat=${seat}，等待对局…`);

  // 主循环：有视图就决策；没有视图才发起长轮询（避免每出一张牌都等满 20 秒长轮询）
  let view = null;
  let lastTag = '';
  while (true) {
    if (!view) {
      const p2 = await req(`/api/pvp/poll?room=${roomId}&token=${token}&since=${seq}`).catch(() => null);
      if (!p2 || !p2.ok) { console.log('轮询失败，重试…', p2 && p2.error); await sleep(1200); continue; }
      if (typeof p2.seq === "number") { seq = p2.seq; saveState({ base: BASE, roomId, token, seat, seq }); }
      if (p2.phase === 'finished') { console.log('对局结束：', JSON.stringify(p2.result || (p2.view && { winner: p2.view.winner }))); clearState(); break; }
      if (p2.phase !== 'battle' || !p2.view) { await sleep(400); continue; }
      view = p2.view;
    }
    const v = view;
    const tag = `[bot] 轮${v.round} 我方hp=${v.me.hp}能=${v.me.energy}牌=${v.me.hand.length} 对手hp=${v.foe.hp}`;
    if (tag !== lastTag) { console.log(tag); lastTag = tag; }
    if (v.phase === 'finished') { console.log('对局结束：', JSON.stringify({ winner: v.winner })); clearState(); break; }
    if (v.active !== seat) { view = null; await sleep(400); continue; }
    const act = decide(v);
    const r = await req('/api/pvp/action', { roomId, token, seq, action: act }).catch(() => null);
    if (!r || !r.ok) {
      console.log('动作被拒：', act.type, r && r.error);
      if (typeof r?.seq === "number") seq = r.seq;
      view = null;
      await sleep(700);
      continue;
    }
    if (typeof r.seq === "number") { seq = r.seq; saveState({ base: BASE, roomId, token, seat, seq }); }
    view = r.view || null;
    await sleep(600);
  }
}

main().catch((e) => { console.error('异常：', e); process.exit(1); });
