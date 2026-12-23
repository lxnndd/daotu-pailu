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

