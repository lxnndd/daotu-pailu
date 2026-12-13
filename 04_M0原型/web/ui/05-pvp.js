// ═══════════════════════════════════════════════════════════════════
// PvP 对战模式（M2）：大厅 → 组卡 → 房间 → 对战
// 前端只负责「显示 + 收集动作」，所有规则与结算都在服务器
// （web/pvp.mjs 房间协议 + web/pvp-bundle.mjs 里的引擎，二者与 PvE 共用 core）。
// ═══════════════════════════════════════════════════════════════════
const PVP_MAX_DECK = 30;
const PVP = {
  stage: null,        // null | 'lobby' | 'deck' | 'room' | 'battle' | 'over'
  intent: null,       // 'create' | 'join'
  classId: null, deck: [], joinCode: '',
  roomId: null, token: null, seat: 0,
  seq: 0, phase: null, view: null, players: null,
  pollTimer: null, polling: false,
  picked: -1, pickedMinion: null,
  busy: false, deckTab: 'class', minionRace: 'all', msg: '', online: null, scrollY: 0,
};
window.addEventListener('scroll', () => { if (window.scrollY > 4) PVP.scrollY = window.scrollY; }, { passive: true });
document.getElementById('pvpView').addEventListener('scroll', (ev) => {
  const el = ev.target;
  if (el && el.scrollTop > 4) PVP.scrollY = el.scrollTop;
}, { passive: true });

function pvpIsUniqueDemonGod(id) {
  const c = data.cards.get(id);
  return !!c && ((c.keywords || []).includes('absolute_unique') || c.race === 'demongod');
}
function pvpHasUniqueInDeck() {
  return PVP.deck.some(pvpIsUniqueDemonGod);
}
function pvpCapOf(id) {
  if (pvpIsUniqueDemonGod(id)) return 1;
  const r = data.cards.get(id) && data.cards.get(id).rarity;
  return r === 'rare' ? 1 : 2;
}
function pvpCountOf(id) {
  let n = 0;
  for (const x of PVP.deck) if (x === id) n++;
  return n;
}
/** 可进 PvP 卡组的牌：本职业 + 中立 + 随从，排除状态/诅咒/特殊与不可用牌 */
function pvpDeckPool() {
  const out = [];
  for (const c of data.cards.values()) {
    if (c.unplayable) continue;
    if (c.type === 'status' || c.type === 'curse') continue;
    if (c.class === 'special') continue;
    if (c.class === PVP.classId || c.class === 'neutral' || c.class === 'minion') out.push(c.id);
  }
  return out;
}

// ─────────────── 会话保存/恢复（断线重连） ───────────────
// 注意：这里不放 const（初始化时 showClassSelect 会先调用 pvpLoadSession，const 会命中 TDZ），直接用字面量 key。
function pvpSaveSession() {
  try {
    if (PVP.roomId && PVP.token) localStorage.setItem('dfxx.pvp.v1', JSON.stringify({ roomId: PVP.roomId, token: PVP.token, seat: PVP.seat }));
    else localStorage.removeItem('dfxx.pvp.v1');
  } catch (e) { /* 隐私模式禁 localStorage 时忽略 */ }
}
function pvpClearSession() { try { localStorage.removeItem('dfxx.pvp.v1'); } catch (e) { /* ignore */ } }
function pvpLoadSession() {
  try {
    const s = localStorage.getItem('dfxx.pvp.v1');
    if (!s) return null;
    const o = JSON.parse(s);
    return o && o.roomId && o.token ? o : null;
  } catch (e) { return null; }
}
/** 刷新/断线后：用保存的会话恢复上次对局 */
async function pvpResumeSession() {
  const s = pvpLoadSession();
  if (!s) { flash('没有可恢复的对局'); return; }
  if (PVP.busy) return;
  PVP.busy = true;
  try {
    const j = await pvpReq('reconnect', { roomId: s.roomId, token: s.token });
    if (!j.ok) { pvpClearSession(); flash('上次对局已失效：' + (j.error || '房间已关闭')); return; }
    PVP.roomId = j.roomId; PVP.token = s.token; PVP.seat = j.seat;
    PVP.seq = typeof j.seq === 'number' ? j.seq : 0;
    PVP.phase = j.phase;
    if (Array.isArray(j.players)) PVP.players = j.players;
    if (Array.isArray(j.online)) PVP.online = j.online;
    document.body.classList.add('pvp-mode');
    if (j.phase === 'battle' || j.phase === 'finished') {
      PVP.stage = 'battle';
      hideOverlay();
      if (j.view) PVP.view = j.view;
      pvpRenderBattle();
      if (j.phase === 'finished') pvpShowResult();
    } else {
      PVP.stage = 'room';
      pvpSaveSession();
      pvpRenderRoom();
    }
    if (j.phase !== 'finished') pvpStartPoll();
    flash('已恢复对局 · 房间 ' + PVP.roomId);
  } catch (e) {
    flash('恢复失败：' + (e && e.message ? e.message : e));
  } finally {
    PVP.busy = false;
  }
}

function pvpMsg(t) {
  PVP.msg = t || '';
  const el = document.getElementById('pvpHint');
  if (el) el.textContent = PVP.msg;
  if (PVP.msgTimer) clearTimeout(PVP.msgTimer);
  if (PVP.msg) {
    PVP.msgTimer = setTimeout(() => {
      PVP.msg = '';
      const e2 = document.getElementById('pvpHint');
      if (e2) e2.textContent = '';
    }, 3500);
  }
}

async function pvpReq(path, body) {
  const opt = { headers: { 'Content-Type': 'application/json' } };
  if (body === undefined) { opt.method = 'GET'; } else { opt.method = 'POST'; opt.body = JSON.stringify(body); }
  const r = await fetch('/api/pvp/' + path, opt);
  let j;
  try { j = await r.json(); } catch (e) { j = { ok: false, error: '服务器返回异常（HTTP ' + r.status + '）' }; }
  if (!j || typeof j !== 'object') j = { ok: false, error: '服务器返回异常' };
  return j;
}

// ─────────────── 大厅 ───────────────
function pvpOpenLobby() {
  pvpStopPoll();
  PVP.stage = 'lobby';
  PVP.intent = null; PVP.deck = []; PVP.classId = null; PVP.joinCode = '';
  PVP.roomId = null; PVP.token = null; PVP.view = null; PVP.players = null;
  PVP.seq = 0; PVP.phase = null; PVP.picked = -1; PVP.pickedMinion = null; PVP.msg = '';
  document.body.classList.add('pvp-mode');
  pvpRenderLobby();
}

function pvpRenderLobby() {
  showOverlay(`<h2>对战模式 · PvP</h2>
    <p class="tagline">与另一位玩家实时同场对决：双方各 30 张卡组，轮流行动，先把对手生命打到 0 的一方获胜。</p>
    <div class="classRow">
      <button class="classBtn" id="pvpCreateBtn"><b>创建房间</b><span>选职业 → 组 30 张卡组 → 生成 4 位房号</span></button>
      <button class="classBtn" id="pvpJoinBtn"><b>加入房间</b><span>输入好友的房号 → 选职业 → 组卡</span></button>
    </div>
    <p style="color:var(--fg3);font-size:13px;margin-top:14px">PvP 需要联网访问线上站点（本页由服务器提供时才能用）。对局开始前可在组卡界面反复调整卡组。</p>
    <p><button class="btn" id="pvpBackBtn">返回</button></p>`);
  document.getElementById('pvpCreateBtn').onclick = () => pvpDeckScreen('create');
  document.getElementById('pvpJoinBtn').onclick = () => pvpJoinForm();
  document.getElementById('pvpBackBtn').onclick = () => pvpExit();
}

function pvpJoinForm() {
  showOverlay(`<h2>加入房间</h2>
    <p class="tagline">输入房主给你的 4 位数字房号（如 0427）。</p>
    <p><input id="pvpCodeInput" maxlength="4" placeholder="例如 0427" autocomplete="off" inputmode="numeric"
        style="font:700 26px/1.4 Consolas,monospace;letter-spacing:8px;text-align:center;background:#0d1017;color:var(--accent);border:1px solid var(--line2);border-radius:8px;padding:6px 14px;width:170px"></p>
    <p><button class="primary" id="pvpCodeOk">下一步：选职业 · 组卡</button> <button class="btn" id="pvpCodeBack">返回</button></p>`);
  const inp = document.getElementById('pvpCodeInput');
  const ok = () => {
    const code = (inp.value || '').replace(/[^0-9]/g, '').slice(0, 4);
    inp.value = code;
    if (code.length !== 4) { inp.style.borderColor = 'var(--red)'; return; }
    PVP.joinCode = code;
    pvpDeckScreen('join');
  };
  inp.oninput = () => {
    const v = (inp.value || '').replace(/[^0-9]/g, '').slice(0, 4);
    if (inp.value !== v) inp.value = v;
    inp.style.borderColor = '';
  };
  document.getElementById('pvpCodeOk').onclick = ok;
  inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  document.getElementById('pvpCodeBack').onclick = () => pvpRenderLobby();
  inp.focus();
}

// ─────────────── 组卡 ───────────────
function pvpDeckScreen(intent) {
  PVP.stage = 'deck';
  PVP.intent = intent;
  if (!PVP.classId) { PVP.classId = 'sword'; PVP.deck = []; }
  pvpRenderDeck();
}

function pvpDeckCardHtml(id) {
  const c = data.cards.get(id);
  const n = pvpCountOf(id);
  const cap = pvpCapOf(id);
  const blockedUnique = n === 0 && pvpIsUniqueDemonGod(id) && pvpHasUniqueInDeck();
  const max = n >= cap || blockedUnique;
  return `<div class="pvpDeckCard r-${c.rarity}${n ? ' picked' : ''}${max ? ' max' : ''}" data-id="${id}">
    <div class="dc">${c.cost ?? '–'}</div>
    <div class="dn">${cardName(id, false)}</div>
    <div class="dt">${cardTypeLabel(c)}</div>
    <div class="dd">${descHtml(id, false)}</div>
    <div class="dq">${n}/${cap}</div>
    <button class="pvpMinus" data-id="${id}" style="position:absolute;left:6px;bottom:6px;padding:0 7px;font-size:14px;line-height:18px;display:${n > 0 ? 'block' : 'none'}">−</button>
  </div>`;
}

function pvpRenderDeck(keepScroll) {
  const ovBox = document.getElementById('ovBox');
  const keptY = keepScroll && ovBox ? ovBox.scrollTop : 0;
  const clsBtns = CLASSES.map((c) => `<button class="btn${PVP.classId === c.id ? ' primary' : ''}" data-cls="${c.id}">${c.zh}</button>`).join('');
  const tabs = [['class', '本职业'], ['neutral', '中立'], ['minion', '随从']];
  const pool = pvpDeckPool();
  const list = pool.filter((id) => {
    const c = data.cards.get(id);
    if (PVP.deckTab === 'class') return c.class === PVP.classId;
    if (PVP.deckTab === 'neutral') return c.class === 'neutral';
    if (c.class !== 'minion') return false;
    return !PVP.minionRace || PVP.minionRace === 'all' || c.race === PVP.minionRace;
  });
  let raceTabsHtml = '';
  if (PVP.deckTab === 'minion') {
    const allM = pool.map((id) => data.cards.get(id)).filter((c) => c && c.class === 'minion');
    const races = data.balance?.races || [];
    raceTabsHtml = `<div class="cmpSubTabs" id="pvpRaceTabs"><div class="cmpSubTab${PVP.minionRace === 'all' ? ' on' : ''}" data-pr="all">全部（${allM.length}）</div>`
      + races.map((r) => {
        const cnt = allM.filter((c) => c.race === r.id).length;
        return `<div class="cmpSubTab${PVP.minionRace === r.id ? ' on' : ''}" style="--rc:${r.color}" data-pr="${r.id}">${r.icon} ${r.zh}（${cnt}）</div>`;
      }).join('')
      + '</div>';
  }
  const cards = list.map(pvpDeckCardHtml).join('');
  const full = PVP.deck.length === PVP_MAX_DECK && !!PVP.classId;
  showOverlay(`<h2>组卡 · ${PVP_MAX_DECK} 张</h2>
    <p class="tagline">${PVP.intent === 'join' ? '加入房间 <b style="color:var(--accent)">' + (PVP.joinCode || '') + '</b> · ' : ''}点卡牌加入（每张上限：稀有 1 张、其它 2 张；魔神限 1 张）。</p>
    <div class="pvpDeckBar">职业：${clsBtns}</div>
    <div class="pvpDeckTabs">${tabs.map(([t, l]) => `<div class="tab${PVP.deckTab === t ? ' on' : ''}" data-tab="${t}">${l}</div>`).join('')}</div>
    ${raceTabsHtml}
    <div class="pvpDeckGrid">${cards || '<span style="color:var(--fg3)">先选职业</span>'}</div>
    <div class="pvpDeckBar">已选 <b id="pvpDeckCount">${PVP.deck.length}</b> / ${PVP_MAX_DECK} 张 <span id="pvpDeckMsg" style="color:var(--red)">${PVP.msg || ''}</span></div>
    <p>
      <button class="primary" id="pvpDeckOk" ${full ? '' : 'disabled'}>${PVP.intent === 'create' ? '创建房间' : '加入房间并准备'}</button>
      <button class="btn" id="pvpDeckClear">清空</button>
      <button class="btn" id="pvpDeckBack">返回</button>
    </p>`);
  document.getElementById('ovBox').classList.add('wide');
  if (keptY > 0 && ovBox) {
    ovBox.scrollTop = keptY;
    requestAnimationFrame(() => { ovBox.scrollTop = keptY; });
  } else if (ovBox) {
    ovBox.scrollTop = 0;
  }
  document.querySelectorAll('#ovBox [data-cls]').forEach((el) => {
    el.onclick = () => {
      if (PVP.classId !== el.dataset.cls) { PVP.classId = el.dataset.cls; PVP.deck = []; PVP.msg = ''; }
      pvpRenderDeck();
    };
  });
  document.querySelectorAll('#ovBox .pvpDeckTabs .tab').forEach((el) => {
    el.onclick = () => { PVP.deckTab = el.dataset.tab; PVP.minionRace = 'all'; pvpRenderDeck(); };
  });
  document.querySelectorAll('#pvpRaceTabs .cmpSubTab').forEach((el) => {
    el.onclick = () => { PVP.minionRace = el.dataset.pr; pvpRenderDeck(); };
  });
  document.querySelectorAll('#ovBox .pvpDeckCard').forEach((el) => {
    el.onclick = (ev) => {
      if (ev.target.closest('.pvpMinus')) { pvpDeckRemove(el.dataset.id); return; }
      pvpDeckAdd(el.dataset.id);
    };
  });
  document.getElementById('pvpDeckOk').onclick = () => pvpConfirmDeck();
  document.getElementById('pvpDeckClear').onclick = () => { PVP.deck = []; PVP.msg = ''; pvpDeckPool().forEach(pvpUpdateCard); pvpUpdateDeckBar(); };
  document.getElementById('pvpDeckBack').onclick = () => { PVP.msg = ''; pvpRenderLobby(); };
}

function pvpUpdateCard(id) {
  const el = document.querySelector('#ovBox .pvpDeckCard[data-id="' + id + '"]');
  if (!el) return;
  const n = pvpCountOf(id);
  const cap = pvpCapOf(id);
  const blockedUnique = n === 0 && pvpIsUniqueDemonGod(id) && pvpHasUniqueInDeck();
  el.classList.toggle('picked', n > 0);
  el.classList.toggle('max', n >= cap || blockedUnique);
  const dq = el.querySelector('.dq');
  if (dq) dq.textContent = n + '/' + cap;
  const minus = el.querySelector('.pvpMinus');
  if (minus) minus.style.display = n > 0 ? 'block' : 'none';
}

function pvpUpdateDeckBar() {
  const cnt = document.getElementById('pvpDeckCount');
  if (cnt) cnt.textContent = String(PVP.deck.length);
  const msg = document.getElementById('pvpDeckMsg');
  if (msg) msg.textContent = PVP.msg || '';
  const ok = document.getElementById('pvpDeckOk');
  if (ok) ok.disabled = !(PVP.deck.length === PVP_MAX_DECK && !!PVP.classId);
}

function pvpDeckAdd(id) {
  if (PVP.deck.length >= PVP_MAX_DECK) { PVP.msg = '卡组已满 30 张'; pvpUpdateDeckBar(); return; }
  if (pvpIsUniqueDemonGod(id) && pvpHasUniqueInDeck()) { PVP.msg = '卡组中只能携带 1 张魔神（绝对唯一）'; pvpUpdateDeckBar(); return; }
  if (pvpCountOf(id) >= pvpCapOf(id)) { PVP.msg = '这张牌已达携带上限'; pvpUpdateDeckBar(); return; }
  PVP.deck.push(id);
  PVP.msg = '';
  if (pvpIsUniqueDemonGod(id)) pvpDeckPool().forEach(pvpUpdateCard);
  else pvpUpdateCard(id);
  pvpUpdateDeckBar();
}

function pvpDeckRemove(id) {
  const i = PVP.deck.lastIndexOf(id);
  if (i >= 0) PVP.deck.splice(i, 1);
  PVP.msg = '';
  if (pvpIsUniqueDemonGod(id)) pvpDeckPool().forEach(pvpUpdateCard);
  else pvpUpdateCard(id);
  pvpUpdateDeckBar();
}

async function pvpConfirmDeck() {
  if (PVP.deck.length !== PVP_MAX_DECK || !PVP.classId) return;
  if (PVP.busy) return;
  PVP.busy = true;
  try {
    if (PVP.intent === 'create') {
      const j = await pvpReq('room', { classId: PVP.classId, deck: PVP.deck });
      if (!j.ok) { PVP.msg = j.error || '创建失败'; pvpRenderDeck(); return; }
      PVP.roomId = j.roomId; PVP.token = j.token; PVP.seat = j.seat;
      PVP.stage = 'room';
      pvpSaveSession();
      pvpRenderRoom();
      const r = await pvpReq('ready', { roomId: PVP.roomId, token: PVP.token });
      if (!r.ok) { PVP.msg = r.error || '准备失败'; }
      pvpStartPoll();
    } else {
      const j = await pvpReq('join', { roomId: PVP.joinCode, classId: PVP.classId, deck: PVP.deck });
      if (!j.ok) { PVP.msg = j.error || '加入失败'; pvpRenderDeck(); return; }
      PVP.roomId = j.roomId; PVP.token = j.token; PVP.seat = j.seat;
      PVP.stage = 'room';
      pvpSaveSession();
      pvpRenderRoom();
      const r = await pvpReq('ready', { roomId: PVP.roomId, token: PVP.token });
      if (!r.ok) { PVP.msg = r.error || '准备失败'; }
      pvpStartPoll();
    }
  } catch (e) {
    PVP.msg = '网络错误：' + (e && e.message ? e.message : e);
    if (PVP.stage === 'deck') pvpRenderDeck();
  } finally {
    PVP.busy = false;
  }
}

// ─────────────── 房间等待 ───────────────
function pvpRenderRoom() {
  showOverlay(`<h2>房间已创建</h2>
    <p class="tagline">把下面的房号发给好友；对方加入并准备后自动开局。</p>
    <div class="pvpRoomCode">${PVP.roomId}</div>
    <div id="pvpRoomStatus" style="color:var(--fg2);margin:6px 0 12px">等待对手加入…</div>
    <p><button class="btn" id="pvpRoomCancel">取消并返回</button></p>`);
  document.getElementById('pvpRoomCancel').onclick = () => pvpExit();
  pvpRenderRoomStatus();
}

function pvpRenderRoomStatus() {
  const el = document.getElementById('pvpRoomStatus');
  if (!el || !PVP.players) return;
  const [p0, p1] = PVP.players;
  el.innerHTML = `房主：${p0 && p0.joined ? (p0.ready ? '<b style="color:var(--green)">已准备</b>' : '未准备') : '无'}`
    + ' · '
    + `对手：${p1 && p1.joined ? (p1.ready ? '<b style="color:var(--green)">已准备</b>' : '未准备') : '等待加入…'}`
    + (PVP.online && PVP.online[1] === false ? ' · <span style="color:var(--red)">对手已离线</span>' : '');
}

// ─────────────── 轮询 ───────────────
function pvpStopPoll() {
  if (PVP.pollTimer) { clearTimeout(PVP.pollTimer); PVP.pollTimer = null; }
  PVP.polling = false;
}

function pvpStartPoll() {
  pvpStopPoll();
  const tick = async () => {
    if (PVP.stage !== 'room' && PVP.stage !== 'battle') return;
    if (!PVP.roomId || !PVP.token) return;
    if (PVP.polling) { PVP.pollTimer = setTimeout(tick, 900); return; }
    PVP.polling = true;
    let next = PVP.stage === 'battle' ? 1000 : 1200;
    try {
      const j = await pvpReq('poll?room=' + encodeURIComponent(PVP.roomId) + '&token=' + PVP.token + '&since=' + PVP.seq);
      if (!j.ok && j.error) {
        if (/过期|不存在/.test(String(j.error))) { pvpStopPoll(); pvpExit(); flash('房间已失效：' + j.error); return; }
        pvpMsg(j.error);
      } else {
        pvpHandlePayload(j);
      }
    } catch (e) { /* 网络抖动：下一轮重试 */ }
    PVP.polling = false;
    if (PVP.stage === 'room' || PVP.stage === 'battle') PVP.pollTimer = setTimeout(tick, next);
  };
  PVP.pollTimer = setTimeout(tick, 500);
}

function pvpHandlePayload(j) {
  if (!j || !j.ok) return;
  const before = PVP.view;
  const prevSeq = PVP.seq;
  if (typeof j.seq === 'number') PVP.seq = j.seq;
  PVP.phase = j.phase;
  if (Array.isArray(j.players)) PVP.players = j.players;
  if (Array.isArray(j.online)) PVP.online = j.online;
  if (j.phase === 'waiting' || j.phase === 'ready') {
    if (PVP.stage === 'room') pvpRenderRoomStatus();
    return;
  }
  if (j.view) PVP.view = j.view;
  if (j.phase === 'battle') {
    if (PVP.stage !== 'battle') { PVP.stage = 'battle'; hideOverlay(); }
    // 序号没变（没有新动作/事件）时不要整页重绘：否则用户正在滚动或选牌时会每秒被打断
    if (typeof j.seq === 'number' && j.seq === prevSeq && PVP.view && PVP.stage === 'battle') return;
    pvpRenderBattle();
    pvpFx(before, PVP.view);
    // 回合刚轮到自己时给一个明确提示（否则机器人连续动作会让人误以为没有自己的回合）
    const wasMine = !!(before && before.active === PVP.seat);
    const nowMine = !!(PVP.view && PVP.view.active === PVP.seat && PVP.view.phase === 'turn');
    if (!wasMine && nowMine) {
      PVP.msg = '';
      const h = document.getElementById('pvpHint');
      if (h) h.textContent = '';
      flash('⚔ 你的回合：出牌，或按空格结束回合');
    }
    return;
  }
  if (j.phase === 'finished') {
    PVP.stage = 'battle';
    if (j.view) { hideOverlay(); pvpRenderBattle(); pvpFx(before, PVP.view); }
    pvpShowResult();
  }
}

// ─────────────── 拖拽出牌 ───────────────
let PVP_DRAG = null;
function pvpClearDropHints() {
  hideAim();
  document.querySelectorAll('#pvpView .pvpDropHint').forEach((e) => e.classList.remove('pvpDropHint'));
}
function pvpStartDrag(ev, i, el) {
  const v = PVP.view; if (!v || v.phase !== 'turn' || v.active !== PVP.seat) return;
  const me = v.me; const c = (me.hand || [])[i]; if (!c) return;
  if (me.pendingPick || me.pendingCardChoose) return; // 选牌待办走点击
  const def = data.cards.get(c.defId);
  if (!def || def.unplayable) { pvpMsg('这张牌不能打出'); return; }
  if (c.cost !== -1 && me.energy < c.cost) { pvpMsg('能量不足：需要 ' + c.cost + ' 点能量'); return; }
  if (c.cost === -1 && me.energy <= 0) { pvpMsg('能量不足：X 费牌至少需要 1 点能量'); return; }
  PVP_DRAG = { i, el, needTarget: def.target === 'single_enemy', x: ev.clientX, y: ev.clientY, moved: false, ghost: null };
}
function pvpMoveDrag(ev) {
  const d = PVP_DRAG; if (!d) return;
  const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
  if (!d.moved) {
    if (Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    const r = d.el.getBoundingClientRect();
    const g = d.el.cloneNode(true);
    g.classList.add('pvpGhost');
    g.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;pointer-events:none;z-index:9999;opacity:.92;margin:0;transition:none;transform-origin:center;transform:scale(.78)';
    document.body.appendChild(g);
    d.ghost = g;
    d.el.classList.add('dragging');
  }
  if (d.ghost) d.ghost.style.transform = 'translate(' + (dx + 22) + 'px,' + (dy - 14) + 'px) rotate(-3deg) scale(.78)';
  pvpClearDropHints();
  const hit = document.elementFromPoint(ev.clientX, ev.clientY);
  const tgt = hit ? (hit.closest('#pvpFoeUnit') || hit.closest('#pvpView .pvpMinion[data-foeuid]')) : null;
  if (tgt && d.needTarget) tgt.classList.add('pvpDropHint');
  if (d.needTarget) drawAim(d.el, ev.clientX, ev.clientY, !!tgt);
}
function pvpEndDrag(ev) {
  const d = PVP_DRAG; PVP_DRAG = null; if (!d) return;
  if (d.ghost) d.ghost.remove();
  if (d.el) d.el.classList.remove('dragging');
  pvpClearDropHints();
  if (!d.moved) return; // 未移动 → 交给 click 处理
  PVP.suppressClick = true;
  const hit = document.elementFromPoint(ev.clientX, ev.clientY);
  if (!hit) return;
  const heroEl = hit.closest('#pvpFoeUnit');
  const minEl = hit.closest('#pvpView .pvpMinion[data-foeuid]');
  const onBoard = !!hit.closest('.pvpBoard') || !!hit.closest('#pvpHand');
  if (d.needTarget) {
    // 攻击牌：必须拖到对手英雄或随从
    if (heroEl) pvpDo({ type: 'play_card', handIndex: d.i, targetId: 'foe_player' });
    else if (minEl) pvpDo({ type: 'play_card', handIndex: d.i, targetId: 'foe_minion_' + minEl.dataset.foeuid });
    else pvpMsg('把攻击牌拖到对手头像或随从上');
  } else {
    // 非目标牌：拖到战场或对手区域即可打出
    if (onBoard || heroEl || minEl) {
      let targetId;
      if (heroEl) targetId = 'foe_player';
      else if (minEl) targetId = 'foe_minion_' + minEl.dataset.foeuid;
      const act = targetId ? { type: 'play_card', handIndex: d.i, targetId } : { type: 'play_card', handIndex: d.i };
      pvpDo(act);
    }
  }
}
document.addEventListener('pointermove', (ev) => { if (PVP_DRAG) pvpMoveDrag(ev); });
document.addEventListener('pointerup', (ev) => { if (PVP_DRAG) pvpEndDrag(ev); });
document.addEventListener('pointercancel', () => {
  if (PVP_DRAG) {
    if (PVP_DRAG.ghost) PVP_DRAG.ghost.remove();
    if (PVP_DRAG.el) PVP_DRAG.el.classList.remove('dragging');
    pvpClearDropHints();
    PVP_DRAG = null;
  }
});

// ─────────────── 对战渲染 ───────────────
function pvpChips(statuses) {
  if (!statuses || !statuses.length) return '';
  return chipHtml({ statuses: new Map(statuses.map((s) => [s.id, s.stacks])) });
}

function pvpCardHtml(c, i, myTurn, picking, choosing) {
  const def = data.cards.get(c.defId);
  const cost = c.cost;
  const playable = choosing ? false
    : picking ? true
    : myTurn && (cost === -1 || (PVP.view && PVP.view.me.energy >= cost)) && !def.unplayable;
  const cls = (playable ? '' : 'no') + rarityClass(c.defId) + (c.upgraded ? ' up' : '') + (PVP.picked === i ? ' sel' : '');
  return `<div class="card ${cls}" data-i="${i}">
    <div class="cost${costBadgeClass(cost, def, c.upgraded)}">${cost === -1 ? 'X' : cost}</div>
    <div class="cn">${cardNameHtml(c.defId, c.upgraded)}</div>
    <div class="ct">${cardTypeLabel(def)}</div>
    <div class="cd">${c.upgraded ? descHtmlUpDiff(c.defId) : descHtml(c.defId, false)}</div>
    ${enchantBadgeOf(c)}${innateBadgeOf(c)}
    ${minionStats(c.defId, c.upgraded)}
  </div>`;
}

function pvpFx(before, after) {
  if (!before || !after) return;
  let cue = '';
  const hit = (el, b, a, isMe) => {
    if (!el || !b || !a) return;
    let n = 0;
    const d = b.hp - a.hp;
    if (d > 0) { floatNum(el, '−' + d, 'dmg', n++); shakeEl(el); cue = isMe ? 'hurt' : (cue !== 'hurt' ? 'hit' : cue); }
    else if (a.hp > b.hp) { floatNum(el, '+' + (a.hp - b.hp), 'heal', n++); cue = cue || 'heal'; }
    const db = a.block - b.block;
    if (db > 0) { floatNum(el, '🛡 +' + db, 'blk', n++); cue = cue || 'block'; }
  };
  hit(document.getElementById('pvpFoeUnit'), before.foe, after.foe, false);
  hit(document.getElementById('pvpMeUnit'), before.me, after.me, true);
  if (cue) SFX.play(cue);
}

/** 选牌待办：候选牌卡面（点击加入手牌） */
function pvpChoiceCardHtml(defId) {
  const def = data.cards.get(defId);
  if (!def) return '';
  const cost = cardDisplayCost(def, false);
  return `<div class="card ${rarityClass(defId)}" data-choose="${defId}">
    <div class="cost${costBadgeClass(cost, def, false)}">${cost}</div>
    <div class="cn">${cardName(defId, false)}</div>
    <div class="ct">${cardTypeLabel(def)}</div>
    <div class="cd">${descHtml(defId, false)}</div>
    ${minionStats(defId, false)}
  </div>`;
}

function pvpRenderBattle() {
  const v = PVP.view;
  if (!v || PVP.stage !== 'battle') return;
  const me = v.me, foe = v.foe;
  const myTurn = v.phase === 'turn' && v.active === PVP.seat;
  const pick = me.pendingPick;
  const choose = me.pendingCardChoose;
  const picking = !!pick;
  const choosing = !!choose;
  const zhOf = (id) => { const c = CLASSES.find((x) => x.id === id); return c ? c.zh : (id || '？'); };
  const minionHtml = (s, side) => {
    const def = data.summons.get(s.defId);
    const raceCounts = side === 'me' ? me.raceCounts : foe.raceCounts;
    const kb = minionKeywordBadges(s, def, raceCounts);
    const baseAtk = s.baseAtk != null ? s.baseAtk : (def && def.atk != null ? def.atk : s.atk);
    const baseHp = def && def.hp != null ? def.hp : s.maxHp;
    const atkCls = s.atk > baseAtk ? ' buffed' : '';
    const hpCls = s.hp < s.maxHp ? ' hurt' : (s.maxHp > baseHp ? ' buffed' : '');
    const nm = cardName(s.defId, false);
    const iconData = data.minionIcons && data.minionIcons[s.defId];
    const fig = iconData ? `<img src="${iconData}" loading="lazy" decoding="async" draggable="false" alt="">` : (MINION_FIG[s.defId] || (side === 'me' ? raceIconOf(s.race) : '👹'));
    const tip = `<b>${nm}</b>（${s.atk}攻 / ${s.hp}/${s.maxHp}血${kb.kwTags.length ? ' · ' + kb.kwTags.join(' / ') : ''}）${def ? def.zh_desc : ''}`.replace(/"/g, '&quot;');
    const cls = [
      'pvpMinion',
      side === 'me' && PVP.pickedMinion === s.uid ? 'sel' : '',
      side === 'me' && !s.canAttack ? 'dead' : '',
      ...kb.extraCls,
    ].filter(Boolean).join(' ');
    return `<div class="${cls}" ${side === 'me' ? `data-myuid="${s.uid}"` : `data-foeuid="${s.uid}"`} data-tip="${tip}">
      <div class="pmRing"></div>
      <div class="ic">${fig}</div>
      ${kb.badgesHtml ? `<div class="ukwRow">${kb.badgesHtml}</div>` : ''}
      <div class="mn">${nm}</div>
      <span class="atk${atkCls}">${s.atk}</span><span class="hp${hpCls}">${s.hp}</span>
    </div>`;
  };
  const foeMinions = (foe.summons || []).map((s) => minionHtml(s, 'foe')).join('');
  const myMinions = (me.summons || []).map((s) => minionHtml(s, 'me')).join('');
  const mana = Array.from({ length: Math.max(me.energyMax, me.energy) }, (_, i) => `<i class="${i < me.energy ? 'on' : ''}${i >= me.energyMax ? ' extra' : ''}"></i>`).join('');
  const top = `<span class="t">⚔ 对战</span>
    <span class="stat">房间 <b>${PVP.roomId}</b></span>
    <span class="stat">回合 <b>${v.round}</b></span>
    <span class="stat">${myTurn ? '<b style="color:var(--green)">你的回合</b>' : '<b style="color:var(--fg3)">对手回合…</b>'}</span>
    ${PVP.online && PVP.online[1 - PVP.seat] === false ? '<span class="stat" style="color:var(--red)">⚠ 对手已离线</span>' : ''}
    <span class="spacer"></span>
    <button id="pvpLeave">退出对局</button>`;
  const foeHero = `<div class="pvpHero foe${PVP.picked >= 0 ? ' targeting' : ''}" id="pvpFoeUnit">
      ${PVP.picked >= 0 ? '<div class="tgtHint">⬇ 点击这里打出</div>' : ''}
      <div class="portrait">${classAvatar(foe.classId)}</div>
      <div class="hpOrb" style="--pct:${Math.round(Math.max(0, foe.hp) / Math.max(1, foe.maxHp) * 100)}%"><span>${Math.max(0, foe.hp)}</span></div>
      ${foe.block > 0 ? `<div class="blk">🛡 ${foe.block}</div>` : ''}
      <div class="nm">${zhOf(foe.classId)} · 对手${v.active !== PVP.seat ? ' · 行动中' : ''}</div>
      <div class="chips">${pvpChips(foe.statuses)}</div>
    </div>`;
  const meHero = `<div class="pvpHero me" id="pvpMeUnit">
      <div class="portrait">${classAvatar(me.classId)}</div>
      <div class="hpOrb" style="--pct:${Math.round(Math.max(0, me.hp) / Math.max(1, me.maxHp) * 100)}%"><span>${Math.max(0, me.hp)}</span></div>
      ${me.block > 0 ? `<div class="blk">🛡 ${me.block}</div>` : ''}
      <div class="nm">${zhOf(me.classId)} · 你</div>
      <div class="chips">${pvpChips(me.statuses)}</div>
    </div>`;
  const foeRaceHtml = renderRaceSynergyFromCounts(foe.raceCounts, true);
  const meRaceHtml = renderRaceSynergyFromCounts(me.raceCounts, true);
  const foeSide = `<div class="pvpSide foe">
      <div class="pvpLine">
        ${foeHero}
        <div class="pvpPiles">手牌 <b>${foe.handCount}</b><br>牌堆 <b>${foe.drawCount}</b><br>弃牌 <b>${foe.discardCount}</b></div>
      </div>
      ${foeRaceHtml ? `<div class="pvpRaceRow raceSynBar">${foeRaceHtml}</div>` : ''}
      <div class="pvpMinionRow foe">${foeMinions}</div>
    </div>`;
  const meSide = `<div class="pvpSide me">
      <div class="pvpMinionRow me">${myMinions}</div>
      ${meRaceHtml ? `<div class="pvpRaceRow raceSynBar">${meRaceHtml}</div>` : ''}
      <div class="pvpLine">
        <div class="pvpPiles">手牌 <b>${me.hand.length}</b><br>牌堆 <b>${me.drawCount}</b><br>弃牌 <b>${me.discardCount}</b></div>
        ${meHero}
        <div class="pvpMana"><div class="pvpManaOrb"><b>${me.energy}</b><span>/${me.energyMax}</span></div><div class="pvpManaPips">${mana}</div></div>
      </div>
    </div>`;
  let pickBar = '';
  if (choosing) {
    pickBar = `<div class="pvpPickBar">请选择一张牌加入手牌 →</div>
      <div class="pvpChoice">${choose.choices.map((id) => pvpChoiceCardHtml(id)).join('')}</div>`;
  } else if (picking) {
    const parts = [];
    if (pick.exhaust > 0) parts.push(`消耗 ${pick.exhaust} 张`);
    if (pick.discard > 0) parts.push(`弃掉 ${pick.discard} 张`);
    if (pick.returnTop > 0) parts.push(`放 ${pick.returnTop} 张回抽牌堆顶`);
    if (pick.anyDiscard != null) parts.push(`最多弃 ${pick.anyDiscard} 张（已弃 ${pick.chosen}）`);
    const fin = pick.anyDiscard != null ? '<button class="primary" id="pvpFinishPick">完成</button>' : '';
    pickBar = `<div class="pvpPickBar">请点击手牌完成选择：<span class="cnt">${parts.join(' · ')}</span>${fin}</div>`;
  }
  const handHtml = (me.hand || []).map((c, i) => pvpCardHtml(c, i, myTurn || picking, picking, choosing)).join('');
  const actions = `<button class="primary" id="pvpEnd" ${myTurn && !picking && !choosing ? '' : 'disabled'}>结束回合（空格）</button>
    <button id="pvpConcede">认输</button>`;
  const logs = (v.log || []).slice(-4).map((x) => `<div class="logline">· ${x}</div>`).join('');
  document.getElementById('pvpView').innerHTML = `
    <div id="pvpTop">${top}</div>
    <div class="pvpBoard">
      ${foeSide}
      <div class="pvpCenter">${logs || '<span style="color:var(--fg3)">对局开始</span>'}</div>
      ${meSide}
    </div>
    ${pickBar}
    ${PVP.msg ? '<div id="pvpHint">' + PVP.msg + '</div>' : ''}
    <div id="pvpHand">${handHtml || '<span style="color:var(--fg3)">（无手牌）</span>'}</div>
    <div id="pvpActions">${actions}</div>`;
  document.getElementById('pvpEnd').onclick = pvpEndTurn;
  document.getElementById('pvpConcede').onclick = pvpConcede;
  document.getElementById('pvpLeave').onclick = () => {
    if (!confirm('退出对局视为认输，确定？')) return;
    pvpDo({ type: 'concede' });
    setTimeout(() => pvpExit(), 300);
  };
  const foeHeroEl = document.getElementById('pvpFoeUnit');
  if (foeHeroEl) foeHeroEl.onclick = () => pvpTargetFoe('foe_player');
  document.querySelectorAll('#pvpView .pvpMinion[data-foeuid]').forEach((el) => {
    el.onclick = (ev) => { ev.stopPropagation(); pvpTargetFoe('foe_minion_' + el.dataset.foeuid); };
  });
  document.querySelectorAll('#pvpHand .card').forEach((el) => {
    el.onclick = () => {
      if (PVP.suppressClick) { PVP.suppressClick = false; return; }
      pvpOnCard(Number(el.dataset.i), el);
    };
    el.onpointerdown = (ev) => { if (ev.button === undefined || ev.button === 0) pvpStartDrag(ev, Number(el.dataset.i), el); };
  });
  document.querySelectorAll('#pvpView .card[data-choose]').forEach((el) => {
    el.onclick = () => pvpDo({ type: 'choose_card', cardId: el.dataset.choose });
  });
  const finBtn = document.getElementById('pvpFinishPick');
  if (finBtn) finBtn.onclick = () => pvpDo({ type: 'finish_discard' });
  document.querySelectorAll('#pvpView .pvpMinion[data-myuid]').forEach((el) => {
    el.onclick = (ev) => {
      ev.stopPropagation();
      const v2 = PVP.view;
      if (!v2 || !(v2.phase === 'turn' && v2.active === PVP.seat)) { pvpMsg('还没轮到你'); return; }
      if (v2.me.pendingPick || v2.me.pendingCardChoose) { pvpMsg('请先完成手牌选择'); return; }
      const uid = Number(el.dataset.myuid);
      const s = v2.me.summons.find((x) => x.uid === uid);
      if (!s || !s.canAttack) { pvpMsg('这个随从本回合不能攻击'); return; }
      PVP.pickedMinion = uid; PVP.picked = -1;
      pvpMsg('已选中随从：点击对手头像或随从发起攻击');
      pvpRenderBattle();
    };
  });
}

// ─────────────── 对战操作 ───────────────
function pvpOnCard(i, el) {
  const v = PVP.view;
  if (!v) return;
  const me = v.me;
  const c = me.hand[i];
  if (!c) return;
  // 选牌待办：点手牌 = 弃掉 / 消耗 / 放回抽牌堆顶
  if (me.pendingCardChoose) { pvpMsg('请先选择要加入手牌的牌'); return; }
  if (me.pendingPick) {
    if (el) flyCard(el);
    pvpDo({ type: 'pick_hand', handUid: c.uid });
    return;
  }
  if (!(v.phase === 'turn' && v.active === PVP.seat)) { pvpMsg('还没轮到你行动'); return; }
  const def = data.cards.get(c.defId);
  if (def && def.unplayable) { pvpMsg('这张牌不能打出'); return; }
  if (c.cost !== -1 && me.energy < c.cost) { pvpMsg('能量不足：需要 ' + c.cost + ' 点能量'); return; }
  if (c.cost === -1 && me.energy <= 0) { pvpMsg('能量不足：X 费牌至少需要 1 点能量'); return; }
  const needTarget = def && def.target === 'single_enemy';
  if (needTarget) {
    PVP.picked = PVP.picked === i ? -1 : i;
    PVP.pickedMinion = null;
    pvpMsg(PVP.picked >= 0 ? '已选中「' + cardName(c.defId, c.upgraded) + '」：点击对手目标打出' : '');
    pvpRenderBattle();
    return;
  }
  PVP.picked = -1;
  if (el) flyCard(el);
  pvpDo({ type: 'play_card', handIndex: i });
}

function pvpTargetFoe(targetId) {
  const v = PVP.view;
  if (!v) return;
  if (v.me && (v.me.pendingPick || v.me.pendingCardChoose)) { pvpMsg('请先完成手牌选择'); return; }
  if (!(v.phase === 'turn' && v.active === PVP.seat)) { pvpMsg('还没轮到你行动'); return; }
  if (PVP.pickedMinion != null) {
    const uid = PVP.pickedMinion;
    PVP.pickedMinion = null;
    PVP.msg = '';
    pvpDo({ type: 'minion_attack', uid, targetId });
    return;
  }
  if (PVP.picked >= 0) {
    const i = PVP.picked;
    PVP.picked = -1;
    PVP.msg = '';
    pvpDo({ type: 'play_card', handIndex: i, targetId });
    return;
  }
  pvpMsg('先点一张手牌，或点自己的随从发起攻击');
}

function pvpEndTurn() {
  const v = PVP.view;
  if (!v) return;
  if (v.me && (v.me.pendingPick || v.me.pendingCardChoose)) { pvpMsg('请先完成手牌选择'); return; }
  if (!(v.phase === 'turn' && v.active === PVP.seat)) { pvpMsg('还没轮到你'); return; }
  PVP.picked = -1; PVP.pickedMinion = null; PVP.msg = '';
  pvpDo({ type: 'end_turn' });
}
function pvpConcede() {
  if (!confirm('确定认输？')) return;
  pvpDo({ type: 'concede' });
}

async function pvpDo(action, retry = 0) {
  if (PVP.busy) return;
  if (!PVP.roomId || !PVP.token) return;
  PVP.busy = true;
  try {
    const j = await pvpReq('action', { roomId: PVP.roomId, token: PVP.token, seq: PVP.seq, action });
    if (j.ok) {
      const before = PVP.view;
      if (typeof j.seq === 'number') PVP.seq = j.seq;
      if (j.view) PVP.view = j.view;
      if (j.phase === 'finished') { pvpRenderBattle(); pvpFx(before, PVP.view); pvpShowResult(); return; }
      pvpRenderBattle();
      pvpFx(before, PVP.view);
    } else {
      const err = String(j.error || '操作失败');
      if (typeof j.seq === 'number') PVP.seq = Math.max(PVP.seq, j.seq);
      // seq 冲突（对手刚行动、轮询还没追上）：先拉最新状态，再自动重发一次，用户不必重复点击
      if (retry < 1 && /seq/i.test(err)) {
        try {
          const s = await pvpReq('poll?room=' + encodeURIComponent(PVP.roomId) + '&token=' + PVP.token + '&since=0');
          if (s && s.ok) pvpHandlePayload(s);
        } catch (e) { /* ignore */ }
        PVP.busy = false;
        return pvpDo(action, retry + 1);
      }
      pvpMsg(err);
      pvpRenderBattle();
    }
  } catch (e) {
    pvpMsg('网络错误：' + (e && e.message ? e.message : e));
  } finally {
    PVP.busy = false;
  }
}

// ─────────────── 结算 / 退出 ───────────────
function pvpShowResult() {
  const v = PVP.view;
  if (!v) return;
  pvpStopPoll();
  PVP.stage = 'over';
  const win = v.winner === PVP.seat;
  const draw = v.winner === 'draw';
  showOverlay(`<h2>${draw ? '平局' : win ? '胜利！' : '败北'}</h2>
    <p class="tagline">房间 ${PVP.roomId} · 共 ${v.round} 回合${draw ? '' : ' · 对手生命已归零'}</p>
    <div class="classRow">
      <button class="primary" id="pvpAgainBtn">再来一局（回大厅）</button>
      <button class="btn" id="pvpHomeBtn">返回主菜单</button>
    </div>`);
  document.getElementById('pvpAgainBtn').onclick = () => { pvpCleanupLeave(); pvpOpenLobby(); };
  document.getElementById('pvpHomeBtn').onclick = () => pvpExit();
}

function pvpCleanupLeave() {
  const roomId = PVP.roomId, token = PVP.token;
  if (roomId && token) { pvpReq('leave', { roomId, token }).catch(() => {}); }
  PVP.roomId = null; PVP.token = null; PVP.view = null; PVP.seq = 0; PVP.players = null;
  PVP.phase = null; PVP.stage = null; PVP.msg = ''; PVP.picked = -1; PVP.pickedMinion = null; PVP.online = null; PVP.scrollY = 0;
  document.documentElement.style.overflowAnchor = '';
  pvpClearSession();
  pvpStopPoll();
}

function pvpExit() {
  const roomId = PVP.roomId, token = PVP.token;
  if (roomId && token) { pvpReq('leave', { roomId, token }).catch(() => {}); }
  pvpCleanupLeave();
  document.body.classList.remove('pvp-mode');
  hideOverlay();
  showClassSelect();
}

