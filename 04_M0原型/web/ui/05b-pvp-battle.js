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
    document.body.classList.add('dragging-active');
    try { window.getSelection?.()?.removeAllRanges?.(); } catch {}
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
  const d = PVP_DRAG; PVP_DRAG = null;
  document.body.classList.remove('dragging-active');
  if (!d) return;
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
    document.body.classList.remove('dragging-active');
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
  return `<div class="card ${cls}${cardNoDescClass(c.defId, c.upgraded)}" data-i="${i}"${cardArtStyle(c.defId)}>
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


