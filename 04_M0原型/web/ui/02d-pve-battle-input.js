// ─────────── 出牌交互 ───────────
// 用户 m06682：「随从的攻击也要能拖动，只有一个敌人时，不需要拖到敌人身上，删除老的释放方式」。
// 所以现在**只有拖动这一种释放方式**，点一下手牌不再进入「选中 → 点敌人」的老流程。
// 唯一还保留点击的是「抽 N 弃 M / 消耗 N 张手牌」的待选状态 ——
// 那不是释放一个效果，而是在挑一张牌，用拖动表达不了。
function onHandPick(i) {
  const st = G.state;
  if (!st || G.busy || !st.pendingPick) return;
  const card = st.hand[i];
  if (!card) return;
  const def = data.cards.get(card.defId);
  const obs = recBattleObs(st);
  const r = pickFromHand(data, st, G.rng, card);
  if (r === 'exhaust' || r === 'discard' || r === 'return_top') {
    recStep('hand_pick', { mode: r, cardId: card.defId, upgraded: !!card.upgraded, obs, delta: recBattleDelta(st) });
    G.sel = null; render();
    if (!st.pendingPick) flash('选择完成');
    return;
  }
  flash(def.flags?.cannot_discard || def.flags?.cannot_exhaust ? '这张牌不能被弃掉或消耗' : '这张牌不能这样处理');
}

// ─────────── 手机（触屏）路线：点选 → 点目标 ───────────
// 用户 m07481：「要适配手机玩家」。
// 拖动在鼠标上很顺手，在手指上很别扭（手指会盖住目标、拖动中看不到敌人）。
// 所以窄屏/无悬停的设备**额外**开一条点击路线，拖动照旧可用，两条路并存：
//   · 点一张牌 = 选中它（浮起 + 金边）；需要目标的牌会顺手把敌人高亮：
//   · 选中后 —— 需要目标的牌点敌人打出；不需要目标的牌点手牌区上方的「打出」按钮。
//   · 点一个随从 = 选中它（金环），再点敌人发起攻击。
//   · 点战场空白处 = 取消选中。
// 注意：这些函数必须是**幂等**的（再点一次同一张牌不会被取消），
// 因为一次点击有可能既走 pointerup 又走 click 两条路径。
function touchMode() {
  return window.matchMedia('(max-width: 820px), (hover: none)').matches;
}

/** 点手牌：选中（需要目标时敌人会高亮），不直接打出 */
function onCardTap(i) {
  const st = G.state;
  if (!st || G.busy || isOver(st) || st.phase !== 'player_action') return;
  if (st.pendingPick) { onHandPick(i); return; }        // 挑牌那一步仍然是点击
  const card = st.hand[i];
  if (!card) return;
  const def = data.cards.get(card.defId);
  if (!def || def.unplayable) { flash('这张牌不能打出'); return; }
  const cost = effectiveCardCost(card, st);
  if (cost !== -1 && st.energy < cost) { flash('法力不够'); return; }
  if (getStatus(st.player, 'entangle') > 0 && def.type === 'attack') { flash('缠绕状态本回合不能打出攻击牌'); return; }
  G.potionSel = null;
  G.atkMinion = null;
  G.sel = card;
  render();
}

/** 点场上的随从：选中（金环），再点敌人就打它 */
function onUnitTap(uid) {
  const st = G.state;
  if (!st || G.busy || isOver(st) || st.phase !== 'player_action') return;
  const s = st.summons.find((x) => x.uid === uid);
  if (!s || s.kind === 'rune') return;
  if (!s.canAttack || s.hasAttacked) { flash('这个随从本回合不能再攻击了'); return; }
  G.sel = null;
  G.potionSel = null;
  G.atkMinion = uid;
  render();
  // 手机上战场要滚动才看得到随从，选中后把它滚进视野，否则「点了随从却看不到它」
  document.querySelector('#summons .unit.sel')?.scrollIntoView({ block: 'nearest' });
}

/** 选中的牌是不是「不需要瞄准」——是的话就给它一个「打出」按钮 */
function tapNeedsTarget() {
  if (!G.sel) return false;
  return isSingleTarget(G.sel) && !loneEnemy();
}

/** 点战场空白处 = 取消选中 */
function clearTapSelection() {
  if (!touchMode()) return;
  if (!G.sel && G.atkMinion == null) return;
  G.sel = null; G.atkMinion = null; render();
}

// ─────────── 拖动释放 ───────────
// 用户 m06114：「卡牌改为拖动，攻击是拖到敌人身上，能力技能和随从都是向上拖动释放」
// 用户 m06682：「随从的攻击也要能拖动，只有一个敌人时，不需要拖到敌人身上，删除老的释放方式」
//
// 规则：
//   · 手牌 —— 攻击牌拖到敌人身上；技能/能力/随从牌向上拖出释放。
//   · 场上随从 —— 拖到敌人身上发起攻击（符不可被攻击，也不参与攻击）。
//   · **场上只剩一个敌人时不需要瞄准**：攻击牌与随从都改成向上拖出即打它。
//   · m07481 起，窄屏/触屏设备另外开了一条「点选 → 点目标」的路线（见上），拖动照旧。
// 用 Pointer Events 一套代码同时覆盖鼠标与触摸。
const DRAG_MIN = 7;
// { key, src:'hand'|'minion', i?, uid?, card?, def, el, x0, y0, kind, ghost, moved, mode }
// mode: null(未定) | 'drag'(拖牌出牌) | 'scroll'(横向滑手牌，见 moveDrag)
let DRAG = null;
// 滑动手牌后紧跟着的那一下 click 不该被当成「点选这张牌」——置 1 吃掉一次点击。
let suppressTap = 0;

/** 场上还活着的敌人 */
function aliveEnemies() {
  return G.state ? G.state.enemies.filter((e) => e.hp > 0) : [];
}
/** 只剩一个敌人时返回它 —— 这时玩家不需要瞄准 */
function loneEnemy() {
  const a = aliveEnemies();
  return a.length === 1 ? a[0] : null;
}

/** 'enemy' = 要拖到敌人身上；'up' = 向上拖出释放；'no' = 这张牌现在不能出 */
function dragKind(card) {
  const def = data.cards.get(card.defId);
  if (!def || def.unplayable) return 'no';
  // 只有一个敌人时连攻击牌也不用瞄准，统一走「向上拖出」
  if (isSingleTarget(card)) return loneEnemy() ? 'up' : 'enemy';
  return 'up';
}
/** 随从攻击同理：只有一个敌人时不用瞄准 */
function minionDragKind() {
  return loneEnemy() ? 'up' : 'enemy';
}
const handKey = (i) => 'h' + i;
const minionKey = (uid) => 'm' + uid;

function startDrag(ev, i, el) {
  const st = G.state;
  if (!st || G.busy || isOver(st)) return;
  const card = st.hand[i];
  if (!card) return;
  if (st.pendingPick) return;             // 「弃 N / 消耗 N」待选时用点击挑牌，拖动没有语义
  const kind = dragKind(card);
  if (kind === 'no') return;
  const cost = effectiveCardCost(card, st);
  if (cost !== -1 && st.energy < cost) return;
  if (getStatus(st.player, 'entangle') > 0 && data.cards.get(card.defId)?.type === 'attack') return;
  DRAG = { key: handKey(i), src: 'hand', i, card, def: data.cards.get(card.defId), el,
           x0: ev.clientX, y0: ev.clientY, kind, ghost: null, moved: false, mode: null };
  try { el.setPointerCapture(ev.pointerId); } catch { /* 老浏览器不支持就算了 */ }
}

/** 场上随从的拖动：只有本回合还能攻击的随从才进入拖动 */
function startMinionDrag(ev, uid, el) {
  const st = G.state;
  if (!st || G.busy || isOver(st) || st.phase !== 'player_action') return;
  const s = st.summons.find((x) => x.uid === uid);
  if (!s || s.kind === 'rune') return;                 // 符不参与攻击
  if (!s.canAttack || s.hasAttacked) return;           // 打过了就不再能拖
  DRAG = { key: minionKey(uid), src: 'minion', uid, def: data.summons.get(s.defId), el,
           x0: ev.clientX, y0: ev.clientY, kind: minionDragKind(), ghost: null, moved: false };
  G.atkMinion = uid;                                   // 金环高亮正在拖的随从
  try { el.setPointerCapture(ev.pointerId); } catch { /* 老浏览器不支持就算了 */ }
}

/** 向上拖到这条线以上就算「释放」——手牌区上沿再往上一点 */
function dropLineY() {
  const hr = document.getElementById('handRow');
  return hr ? hr.getBoundingClientRect().top + 8 : window.innerHeight - 220;
}

/** 指针底下的敌人（幽灵牌设了 pointer-events:none，不会挡住命中测试） */
function enemyUnder(x, y) {
  const el = document.elementFromPoint(x, y);
  const e = el && el.closest ? el.closest('#enemies .enemy') : null;
  return e && !e.classList.contains('dead') ? e : null;
}

function drawAim(srcEl, x2, y2, hot) {
  const svg = document.getElementById('aimSvg');
  if (!svg || !srcEl) return;
  const r = srcEl.getBoundingClientRect();
  const x1 = r.left + r.width / 2, y1 = r.top + r.height / 2;
  const cx = (x1 + x2) / 2;
  const cy = Math.min(y1, y2) - Math.max(40, Math.abs(x2 - x1) * 0.25 + 35);
  const ang = (Math.atan2(y2 - cy, x2 - cx) * 180) / Math.PI;
  const path = document.getElementById('aimPath');
  const head = document.getElementById('aimHead');
  if (path) path.setAttribute('d', `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`);
  if (head) head.setAttribute('transform', `translate(${x2.toFixed(1)},${y2.toFixed(1)}) rotate(${ang.toFixed(1)})`);
  svg.classList.add('on');
  svg.classList.toggle('hot', !!hot);
}

function hideAim() {
  const svg = document.getElementById('aimSvg');
  if (svg) svg.classList.remove('on', 'hot');
}

function clearDragHints() {
  hideAim();
  const z = document.getElementById('dropZone');
  if (z) z.classList.remove('on', 'hot');
  document.querySelectorAll('#enemies .enemy').forEach((el) => el.classList.remove('dropTarget'));
  if (DRAG && DRAG.el) DRAG.el.classList.remove('dragging');
}

function moveDrag(ev, key) {
  if (!DRAG || DRAG.key !== key) return;
  if (!DRAG.moved) {
    const dx = ev.clientX - DRAG.x0, dy = ev.clientY - DRAG.y0;
    if (!DRAG.mode) {
      if (Math.hypot(dx, dy) < DRAG_MIN) return;
      // 手牌能横向滚、这一下又明显是横划 → 当成「滑手牌」，不做拖牌出牌。
      // 触屏上浏览器通常已经用原生 pan-x 接管并派 pointercancel，走不到这里；
      // 这条兜底是给不支持 pan-x 的浏览器、以及「窄窗口 + 鼠标」的情形用的。
      const hand0 = document.getElementById('hand');
      const canScroll = !!hand0 && hand0.scrollWidth > hand0.clientWidth + 4;
      DRAG.mode = (canScroll && Math.abs(dx) > Math.abs(dy) * 1.4) ? 'scroll' : 'drag';
      if (DRAG.mode === 'scroll') DRAG.lastX = DRAG.x0;
    }
    if (DRAG.mode === 'scroll') {
      const hand = document.getElementById('hand');
      if (hand) hand.scrollLeft -= ev.clientX - DRAG.lastX;
      DRAG.lastX = ev.clientX;
      DRAG.moved = true;          // 松手时别把它当成「点击选中」
      suppressTap = 1;
      ev.preventDefault();
      return;
    }
    DRAG.moved = true;
    document.body.classList.add('dragging-active');
    try { window.getSelection?.()?.removeAllRanges?.(); } catch {}
    DRAG.hoverEnemyIdx = -1;
    const g = DRAG.el.cloneNode(true);
    g.classList.add('ghost');
    g.style.width = DRAG.el.getBoundingClientRect().width + 'px';
    document.body.appendChild(g);
    DRAG.ghost = g;
    DRAG.el.classList.add('dragging');
    if (DRAG.kind === 'up') {
      const z = document.getElementById('dropZone');
      z.textContent = DRAG.src === 'minion' ? '松手攻击唯一的敌人'
        : (DRAG.def && DRAG.def.type === 'minion' ? '松手召唤随从' : '松手打出这张牌');
      z.classList.add('on');
      const hr = document.getElementById('handRow').getBoundingClientRect();
      z.style.bottom = (window.innerHeight - hr.top + 14) + 'px';
    } else {
      document.querySelectorAll('#enemies .enemy').forEach((el) => {
        if (!el.classList.contains('dead')) el.classList.add('targetable');
      });
    }
  }
  if (DRAG.ghost) {
    const r = DRAG.ghost.getBoundingClientRect();
    DRAG.ghost.style.left = (ev.clientX - r.width / 2) + 'px';
    DRAG.ghost.style.top = (ev.clientY - r.height / 2) + 'px';
  }
  if (DRAG.kind === 'up') {
    document.getElementById('dropZone').classList.toggle('hot', ev.clientY < dropLineY());
  } else {
    const over = enemyUnder(ev.clientX, ev.clientY);
    document.querySelectorAll('#enemies .enemy').forEach((el) => {
      el.classList.toggle('dropTarget', !!over && el === over);
    });
    drawAim(DRAG.el, ev.clientX, ev.clientY, !!over);
    if (DRAG.src === 'hand' && DRAG.ghost) {
      const overIdx = over ? Number(over.dataset.i) : -1;
      if (overIdx !== DRAG.hoverEnemyIdx) {
        DRAG.hoverEnemyIdx = overIdx;
        const overEnemy = overIdx >= 0 ? G.state.enemies[overIdx] : null;
        const cdEl = DRAG.ghost.querySelector('.cd');
        if (cdEl) cdEl.innerHTML = liveDescHtml(DRAG.card, overEnemy);
      }
    }
  }
  ev.preventDefault();
}

function endDrag(ev, key) {
  if (!DRAG || DRAG.key !== key) return;
  const d = DRAG;
  DRAG = null;
  document.body.classList.remove('dragging-active');
  hideAim();
  if (d.ghost) d.ghost.remove();
  if (d.el) d.el.classList.remove('dragging');
  const z = document.getElementById('dropZone');
  if (z) z.classList.remove('on', 'hot');
  document.querySelectorAll('#enemies .enemy').forEach((el) => el.classList.remove('dropTarget'));
  G.atkMinion = null;
  const isMinion = d.src === 'minion';
  // 刚才是在滑手牌：松手什么都不做（不打出、不选中）
  if (d.mode === 'scroll') return;
  // 没有位移 = 当成「点击」。窄屏/触屏下这一下就是点选（m07481 的手机路线），桌面上什么也不做。
  if (!d.moved) {
    if (touchMode()) { if (isMinion) onUnitTap(d.uid); else onCardTap(d.i); }
    else if (isMinion) render();
    return;
  }
  if (d.kind === 'up') {
    if (ev.clientY >= dropLineY()) {
      flash(isMinion ? '把随从向上拖出松手才能攻击' : '把牌向上拖到发光区域才能打出');
      render();
      return;
    }
    if (isMinion) { doMinionAttack(d.uid, loneEnemy()); return; }
    doPlay(d.card, isSingleTarget(d.card) ? loneEnemy() : null, d.el);
    return;
  }
  const over = enemyUnder(ev.clientX, ev.clientY);
  const target = over ? G.state.enemies[Number(over.dataset.i)] : null;
  if (!target || target.hp <= 0) {
    flash(isMinion ? '把随从拖到敌人身上才能攻击' : '把攻击牌拖到敌人身上才能打出');
    render();
    return;
  }
  if (isMinion) doMinionAttack(d.uid, target);
  else doPlay(d.card, target, d.el);
}

function resetDragState() {
  hideAim();
  const prev = DRAG;
  DRAG = null;
  document.body.classList.remove('dragging-active');
  document.querySelectorAll('.card.ghost, .unit.ghost').forEach((g) => g.remove());
  document.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
  if (prev && prev.ghost) prev.ghost.remove();
  if (prev && prev.el) prev.el.classList.remove('dragging');
  clearDragHints();
  G.atkMinion = null;
}

function cancelDrag() {
  hideAim();
  if (!DRAG) return;
  const d = DRAG;
  DRAG = null;
  document.body.classList.remove('dragging-active');
  if (d.ghost) d.ghost.remove();
  if (d.el) d.el.classList.remove('dragging');
  G.atkMinion = null;
  clearDragHints();
  // 原生横向滚动会派 pointercancel；这时绝不能 render()——重建手牌会把滚动打断、位置弹回最左
  if (d.moved || d.mode === 'drag' || d.src === 'minion') render();
}

/** 让一个随从攻击指定敌人（拖动松手时调用） */
function doMinionAttack(uid, target) {
  if (!target) { flash('没有可攻击的敌人'); render(); return; }
  const st = G.state;
  const before = snap();
  const obs = recBattleObs(st);
  const mObj = st.summons.find((s) => s.uid === uid);
  const targetIdx = st.enemies.indexOf(target);
  const ok = minionAttack(data, st, G.rng, tracker, uid, target.id);
  G.lastAtk = { uid, enemy: target.id, ok };
  if (!ok) flash('这个随从本回合无法攻击');
  else recStep('minion_attack', {
    summonId: mObj ? mObj.defId : null,
    targetIdx,
    targetId: target.defId,
    obs,
    delta: recBattleDelta(st),
  });
  render();
  if (ok) { showFx(before); if (isOver(G.state)) setTimeout(onBattleEnd, 300); }
}

/** 点敌人：药水 / 手机点选 / 桌面数字键选中后点目标打出（拖动不经过这里） */
function onEnemyClick(i) {
  const st = G.state;
  const target = st && st.enemies[i];
  if (!target || target.hp <= 0) return;
  if (G.potionSel) { doUsePotion(G.potionSel, target); return; }
  // 先随从后卡牌：同一时刻只会选中其中一个（onCardTap / onUnitTap 会互相清空）
  if (G.atkMinion != null) {
    const uid = G.atkMinion;
    G.atkMinion = null;
    doMinionAttack(uid, target);
    return;
  }
  if (G.sel && isSingleTarget(G.sel)) { const c = G.sel; G.sel = null; doPlay(c, target); }
}

function doPlay(card, target, cardEl) {
  const st = G.state;
  const before = snap();
  const obs = recBattleObs(st);
  const targetIdx = target ? st.enemies.indexOf(target) : -1;
  const r = playCard(data, st, G.rng, card, target, tracker);
  G.sel = null;
  if (!r.ok) { flash(r.error || '无法打出'); render(); return; }
  recStep('play_card', {
    cardId: card.defId,
    upgraded: !!card.upgraded,
    targetIdx,
    targetId: target ? target.defId : null,
    obs,
    delta: recBattleDelta(st),
  });
  SFX.play('card');
  flyCard(cardEl);
  render();
  showFx(before);
  if (isOver(st)) {
    if (G._endTimer) clearTimeout(G._endTimer);
    G._endTimer = setTimeout(() => { if (G.state === st) onBattleEnd(); }, 300);
  }
}

function endTurn() {
  const st = G.state;
  if (!st || G.busy || isOver(st)) return;
  if (st.pendingPick || st.pendingCardChoose) { flash('请先完成手牌选择'); return; }
  recStep('end_turn', {
    remainingEnergy: st.energy,
    unplayedHand: st.hand.map((c) => c.defId + (c.upgraded ? '+' : '')),
    obs: recBattleObs(st),
  });
  SFX.play('turn');
  G.busy = true; G.sel = null; G.atkMinion = null; G.potionSel = null;
  render();
  // 第一段：玩家回合结束时的自身结算（DoT、格挡清零）
  const before = snap();
  endPlayerTurn(data, st, G.rng, tracker);
  G.busy = !isOver(st) && st.phase !== 'player_action';
  render();
  showFx(before);
  if (isOver(st)) {
    if (G._endTimer) clearTimeout(G._endTimer);
    G._endTimer = setTimeout(() => { if (G.state === st) onBattleEnd(); }, 300);
    return;
  }
  // 额外回合（佩尔之眼/龙涎香）或中止：phase 仍为 player_action，不进入敌方回合
  if (st.phase === 'player_action') {
    banner('额外回合 ✨', 'player');
    return;
  }
  // 第二段：留出一拍让"敌人回合"看得见，再结算敌方行动
  banner('敌人回合 ⚔', 'enemy');
  if (G._turnTimer) clearTimeout(G._turnTimer);
  G._turnTimer = setTimeout(() => {
    G._turnTimer = null;
    if (G.state !== st) return;
    const b2 = snap();
    enemyTurn(data, st, G.rng, tracker);
    if (!isOver(st)) endOfRound(data, st, G.rng, tracker);
    G.busy = false;
    render();
    if (isOver(st)) {
      if (G._endTimer) clearTimeout(G._endTimer);
      G._endTimer = setTimeout(() => { if (G.state === st) onBattleEnd(); }, 300);
      return;
    }
    showFx(b2, { absorb: true });
    banner('你的回合 · 第 ' + st.turn + ' 回合', 'player');
  }, 520);
}

function onBattleEnd() {
  const st = G.state;
  if (!st) return;
  resetDragState();
  document.getElementById('logPanel')?.classList.remove('on');
  // v87：测试平台 —— 战斗结束直接显示结果并返回测试台
  if (G.testMode) {
    const victory = st.phase === 'victory';
    showOverlay('<h2>测试结束</h2>'
      + '<p>' + (victory ? '✔ 木桩人被打倒（你赢了）' : '✘ 你倒下了') + ' · 第 ' + st.turn + ' 回合</p>'
      + '<p>生命 ' + st.player.hp + '/' + st.player.maxHp + ' · 格挡 ' + st.player.block + ' · 能量 ' + st.energy + '</p>'
      + '<p>牌堆：抽牌堆 ' + st.drawPile.length + ' · 弃牌堆 ' + st.discardPile.length + ' · 消耗堆 ' + st.exhaustPile.length + '</p>'
      + '<div style="margin-top:12px"><button class="primary" id="ovBackTest">返回测试台</button></div>');
    G.state = null;
    render();
    document.getElementById('ovBackTest').onclick = () => { G.testMode = false; G.run = null; hideOverlay(); showTestSetup(); };
    return;
  }
  recStep('battle_end', {
    battleIdx: G.actionLog ? G.actionLog.battleSeq : 0,
    result: st.phase,
    turns: st.turn,
    hpAfter: st.player.hp,
    potionsLeft: [...(G.run.potions || [])],
  });
  G.run.reviveUsed = G.run.reviveUsed || st.reviveUsed;
  // 同步战斗中自动消耗的瓶中仙
  for (const pid of st.potionsAutoUsed || []) {
    const pi = G.run.potions.indexOf(pid);
    if (pi >= 0) G.run.potions.splice(pi, 1);
  }
  // 炼制药水：战斗内获得的药水回写背包（槽满则全部排队替换）
  for (const pid of st.potionsGranted || []) {
    if (G.run.potions.length < G.run.potionSlots) G.run.potions.push(pid);
    else if (!G.run.pendingPotion) G.run.pendingPotion = { id: pid };
    else { G.run.pendingPotions = G.run.pendingPotions ?? []; G.run.pendingPotions.push(pid); }
  }
  // v69：事件战斗 → 同步血量/上限/金币并结算胜负（避免先 render 抢弹换药窗）
  if (G.run.pendingEventBattle) {
    const victory = st.phase === 'victory';
    G.run.maxHp = Math.max(1, st.player.maxHp);
    G.run.hp = Math.max(0, Math.min(G.run.maxHp, st.player.hp));
    if (typeof st.gold === 'number') G.run.gold = Math.max(0, st.gold);
    const text = resolveEventBattle(data, G.run, G.rng, victory);
    G.state = null;
    if (G.run.phase === 'defeat') { render(); showDefeat(); return; }
    showOverlay(`<h2>${victory ? '事件战斗 · 胜利' : '事件战斗 · 战败'}</h2><p>${escapeHtml(text)}</p>
      <p style="color:var(--fg3)">战斗结果已结算，继续前进。</p>
      <button class="primary" id="ovNext">继续</button>`);
    document.getElementById('ovNext').onclick = () => afterNode();
    return;
  }
  finishBattle(data, G.run, G.rng, st.phase === 'victory', st.player.hp, st.gold, st.player.maxHp);
  G.state = null;
  render();
  if (G.run.phase === 'defeat') { showDefeat(); return; }
  if (G.run.phase === 'victory') { showVictory(); return; }
  step();
}


