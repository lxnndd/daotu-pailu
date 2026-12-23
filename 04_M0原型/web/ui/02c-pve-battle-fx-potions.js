// ─────────── 悬浮提示（遗物 / 状态）───────────
// 统一的 [data-tip] 悬停提示。用事件委托挂在 document 上，所以渲染函数
// 重画多少次都不用重新绑定；内容允许写 <b> 与 <br>。
let TIP_ON = null;
function showTip(el) {
  const box = document.getElementById('tip');
  if (!box) return;
  box.innerHTML = el.dataset.tip;
  box.classList.add('on');
  const a = el.getBoundingClientRect();
  const r = box.getBoundingClientRect();
  const left = Math.min(Math.max(8, a.left), Math.max(8, window.innerWidth - r.width - 8));
  let top = a.bottom + 8;
  if (touchMode()) {
    // 手机点选：气泡放目标上方，避免盖住「再点一次」要点的目标本身
    const up = a.top - r.height - 8;
    top = up >= 8 ? up : Math.min(a.bottom + 8, window.innerHeight - r.height - 8);
  } else if (top + r.height > window.innerHeight - 8) top = Math.max(8, a.top - r.height - 8);
  box.style.left = left + 'px';
  box.style.top = top + 'px';
  TIP_ON = el;
}
function hideTip() {
  const box = document.getElementById('tip');
  if (box) box.classList.remove('on');
  TIP_ON = null;
}
document.addEventListener('mouseover', (ev) => {
  const el = ev.target && ev.target.closest ? ev.target.closest('[data-tip]') : null;
  if (el === TIP_ON) return;
  if (el) showTip(el); else hideTip();
});
document.addEventListener('mouseout', (ev) => {
  const el = ev.target && ev.target.closest ? ev.target.closest('[data-tip]') : null;
  if (!el) return;
  if (!ev.relatedTarget || !el.contains(ev.relatedTarget)) hideTip();
});
window.addEventListener('scroll', hideTip, true);

// ─────────── v181：手机（触屏）点选查看 ───────────
// 手机上原本只有「鼠标悬停」才能看说明。现在统一成：
//   · 纯展示元素（遗物条、状态、符）—— 点一下弹气泡；
//   · 可操作元素（商店卡、药水、遗物选择、职业卡、难度、随从）——
//     第一下只弹气泡 + 提示，第二下才执行原动作，避免误买/误用。
// 只在触屏（touchMode()）生效；桌面鼠标仍走上面的 mouseover 分支，行为不变。
const TAP_CONFIRM_SEL = '.shopCard[data-i], .shopIconCard[data-i], .shopPot[data-potion], .relicPick, .classCard, .ascBtn, .unit[data-uid]';
let TAP_ARMED = null;
let TAP_ARM_AT = 0;
const TAP_ARM_MS = 4000;

document.addEventListener('click', (ev) => {
  if (!touchMode()) return;
  const t = ev.target;
  const el = t && t.closest ? t.closest('[data-tip]') : null;
  if (!el) { hideTip(); TAP_ARMED = null; return; }
  // 药水槽有自己的一套「先看再点」（onPotionClick），别抢它
  if (el.closest('.potion[data-id]')) return;
  const act = el.closest(TAP_CONFIRM_SEL);
  if (!act) { showTip(el); return; }
  if (TAP_ARMED === act && Date.now() - TAP_ARM_AT < TAP_ARM_MS) {
    TAP_ARMED = null; hideTip(); return;   // 第二下：放行原动作
  }
  ev.stopPropagation(); ev.preventDefault();
  showTip(act);
  TAP_ARMED = act; TAP_ARM_AT = Date.now();
  flash((act.classList.contains('shopCard') || act.classList.contains('shopIconCard')) ? '再点一次即可购买' : '再点一次即可选择');
}, true);

// 气泡里的操作按钮（丢弃药水）：#tip 整体 pointer-events:none，按钮单独放开
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest ? ev.target.closest('#tip [data-discard]') : null;
  if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  const id = b.dataset.discard;
  hideTip(); TAP_ARMED = null;
  if (id && G.run) askDiscardPotion(id);
}, true);

// ─────────── 药水面板（地图/非战斗：可使用 + 可丢弃） ───────────
/** 玩家反馈：地图界面看得到药水却不能使用/丢弃 —— 点顶栏药水打开这个面板 */
function showPotionBag() {
  const run = G.run;
  if (!run) return;
  const cells = (run.potions || []).map((id) => {
    const def = data.potions.get(id);
    const usable = !!def && def.out_of_combat === true && !G.busy && !G.state;
    return `<div class="potionRow">
      <div class="prMain"><b>${potionName(id)}</b><div class="prDesc">${potionDesc(id)}</div></div>
      <div class="prBtns">
        ${usable ? `<button class="prUse" data-id="${id}">使用</button>` : ''}
        <button class="prDrop" data-id="${id}">丢弃</button>
      </div>
    </div>`;
  }).join('') || '<p style="color:var(--fg3)">药水槽是空的</p>';
  showOverlay(`<h2>药水</h2>
    <p>药水 ${run.potions.length}/${run.potionSlots}　（回血、加护盾这类标了「战斗外可用」的可以现在使用）</p>
    <div class="potionBagList">${cells}</div>
    <div style="margin-top:16px"><button class="primary" id="ovClose">关闭</button></div>`);
  document.querySelectorAll('#ovBox .prUse').forEach((el) => {
    el.onclick = () => {
      const ok = usePotionOutOfCombat(data, G.run, G.rng, el.dataset.id);
      flash(ok ? '已使用药水' : '无法使用这瓶药水');
      renderTop();
      showPotionBag();
    };
  });
  document.querySelectorAll('#ovBox .prDrop').forEach((el) => {
    el.onclick = () => {
      discardPotion(G.run, el.dataset.id);
      flash('已丢弃药水');
      renderTop();
      showPotionBag();
    };
  });
  document.getElementById('ovClose').onclick = () => {
    hideOverlay(); renderTop();
    if (G.battleMapOpen) showBattleMap(); else showMap();
  };
}

function askDiscardPotion(id) {
  showOverlay(`<h2>丢弃药水</h2>
    <p>确定丢弃「${potionName(id)}」吗？</p>
    <p style="color:var(--fg3)">丢弃后这瓶药水就没了，不能撤回。</p>
    <button id="ovDropYes">丢弃</button>
    <button class="primary" id="ovDropNo" style="margin-left:10px">取消</button>`);
  document.getElementById('ovDropYes').onclick = () => {
    discardPotion(G.run, id);
    if (G.state) {
      G.state.potionCount = G.run.potions.length;
      G.state.potions = [...G.run.potions];
    }
    flash('已丢弃药水');
    hideOverlay();
    if (!G.state && G.run?.phase === 'shop') { showShop(); return; }
    render();
  };
  document.getElementById('ovDropNo').onclick = () => {
    hideOverlay();
    if (!G.state && G.run?.phase === 'shop') { showShop(); return; }
    render();
  };
}

// ─────────── 药水槽 ───────────
function renderPotions() {
  const run = G.run;
  const box = document.getElementById('potionBar');
  if (!run) { box.innerHTML = ''; return; }
  const inBattle = !!G.state && G.state.phase !== 'victory' && G.state.phase !== 'defeat';
  const cells = [];
  for (let i = 0; i < run.potionSlots; i++) {
    const id = run.potions[i];
    if (!id) { cells.push('<div class="potion empty">＋</div>'); continue; }
    const def = data.potions.get(id);
    if (!def) { cells.push('<div class="potion empty">？</div>'); continue; }
    const usable = !G.busy && (inBattle || def.out_of_combat === true);
    const cls = `potion r-${def.rarity}${usable ? '' : ' no'}${G.potionSel === id ? ' sel' : ''}`;
    // 玩家反馈：「手机看不见丹药效果（电脑鼠标悬浮看得见）」——
    // 原来只有原生 title，触屏上永远弹不出来。现在挂 data-tip 走自绘提示，手机点一下先看说明。
    // v181：触屏气泡里再给一个「丢弃」按钮（手机上本来没有右键可用）。
    const dropBtn = touchMode() ? `<button class="tipBtn" data-discard="${id}">丢弃这瓶药水</button>` : '';
    const tip = `<b>${potionName(id)}</b>${potionDesc(id)}${dropBtn}`.replace(/"/g, '&quot;');
    cells.push(`<div class="${cls}" data-id="${id}" data-tip="${tip}" title="${potionDesc(id)}">${potionIcon(id, 'pSlot')}</div>`);
  }
  box.innerHTML = `<div class="zoneTitle">药水 ${run.potions.length}/${run.potionSlots}</div>
    <div class="potions">${cells.join('')}</div>`;
  box.querySelectorAll('.potion[data-id]').forEach((el) => {
    el.onclick = () => onPotionClick(el.dataset.id, el);
    // 右键丢弃（玩家反馈「药水没有丢弃选项」）
    el.oncontextmenu = (ev) => { ev.preventDefault(); askDiscardPotion(el.dataset.id); };
  });
}

/** 触屏上「第一次点 = 看说明，第二次点 = 使用」，避免手机上永远看不到药水效果 */
let potionTipShown = null;

function onPotionClick(id, el) {
  const run = G.run;
  if (!run || G.busy) return;
  const def = data.potions.get(id);
  if (!def) return;
  if (touchMode() && el && potionTipShown !== id) {
    potionTipShown = id;
    showTip(el);
    setTimeout(() => { hideTip(); potionTipShown = null; }, 3000);
    flash('再点一次即可使用');
    return;
  }
  potionTipShown = null;
  hideTip();
  const inBattle = !!G.state && G.state.phase === 'player_action';
  if (!inBattle) {
    if (!def.out_of_combat) { flash('这瓶药水只能在战斗中使用'); return; }
    const ok = usePotionOutOfCombat(data, run, G.rng, id);
    G.potionSel = null;
    render();
    if (!ok) flash('无法使用这瓶药水');
    return;
  }
  if (def.target === 'single_enemy') {
    G.potionSel = G.potionSel === id ? null : id;
    G.sel = null;
    render();
    return;
  }
  doUsePotion(id, null);
}

function doUsePotion(id, target) {
  const st = G.state, run = G.run;
  const before = snap();
  const obs = recBattleObs(st);
  const targetIdx = target ? st.enemies.indexOf(target) : -1;
  const r = usePotionInBattle(data, st, G.rng, id, tracker, target);
  G.potionSel = null;
  if (!r.ok) { flash(r.error || '无法使用药水'); render(); return; }
  const idx = run.potions.indexOf(id);
  if (idx >= 0) run.potions.splice(idx, 1);
  st.potionCount = run.potions.length;
  st.potions = [...run.potions];
  recStep('use_potion', {
    potionId: id,
    targetIdx,
    targetId: target ? target.defId : null,
    obs,
    delta: recBattleDelta(st),
  });
  render();
  showFx(before);
  if (isOver(st)) {
    if (G._endTimer) clearTimeout(G._endTimer);
    G._endTimer = setTimeout(() => { if (G.state === st) onBattleEnd(); }, 300);
  }
}

// ─────────── 战斗表现（状态快照差分） ───────────
function snap() {
  const st = G.state;
  if (!st) return null;
  return {
    hp: st.player.hp,
    block: st.player.block,
    enemies: st.enemies.map((e) => ({ hp: e.hp, block: e.block })),
  };
}

function shakeEl(el) {
  if (!el) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 430);
}

/** slot 让同一次结算里的多个数字纵向错开，避免叠在一起。 */
function floatNum(host, text, kind, slot) {
  if (!host) return;
  const s = document.createElement('span');
  s.className = 'float ' + kind;
  s.textContent = text;
  s.style.top = (4 + slot * 25) + 'px';
  host.appendChild(s);
  setTimeout(() => s.remove(), 1060);
}

function hurtFlash() {
  const b = document.getElementById('board');
  if (!b) return;
  b.classList.remove('hurt');
  void b.offsetWidth;
  b.classList.add('hurt');
  setTimeout(() => b.classList.remove('hurt'), 530);
}

/** 把一次操作造成的掉血 / 格挡变化飘到对应单位上。必须在 render() 之后调用。
 *  opts.absorb=true 时额外显示被格挡吸收的量（只在敌方回合用，避免回合末清空格挡刷屏）。 */
function spawnImpact(host, kind, withSlash) {
  const wrap = (host && host.querySelector('.eAvWrap')) || host;
  if (!wrap) return;
  const ring = document.createElement('i');
  ring.className = 'fxBurst ' + kind;
  wrap.appendChild(ring);
  setTimeout(() => ring.remove(), 440);
  if (withSlash) {
    const sl = document.createElement('i');
    sl.className = 'fxSlash';
    wrap.appendChild(sl);
    setTimeout(() => sl.remove(), 340);
  }
}

function showFx(before, opts) {
  const after = snap();
  if (!before || !after || !G.state) return;
  const absorb = !!(opts && opts.absorb);
  let cue = '';

  const pEl = document.getElementById('player');
  let slot = 0;
  const dHp = before.hp - after.hp;
  const dBlk = after.block - before.block;
  if (dHp > 0) { floatNum(pEl, '−' + dHp, 'dmg', slot++); shakeEl(pEl); hurtFlash(); spawnImpact(pEl, 'dmg', true); cue = 'hurt'; }
  else if (after.hp > before.hp) { floatNum(pEl, '+' + (after.hp - before.hp), 'heal', slot++); spawnImpact(pEl, 'heal', false); cue = cue || 'heal'; }
  if (dBlk > 0) { floatNum(pEl, '🛡 +' + dBlk, 'blk', slot++); spawnImpact(pEl, 'blk', false); cue = cue || 'block'; }
  else if (absorb && dBlk < 0) floatNum(pEl, '🛡 −' + (-dBlk), 'blk', slot++);

  const els = document.querySelectorAll('#enemies .enemy');
  after.enemies.forEach((e, i) => {
    const b = before.enemies[i];
    const el = els[i];
    if (!b || !el) return;
    let s = 0;
    const d = b.hp - e.hp;
    if (d > 0) { floatNum(el, '−' + d, 'dmg', s++); shakeEl(el); spawnImpact(el, 'dmg', true); if (cue !== 'hurt') cue = 'hit'; }
    const gb = e.block - b.block;
    if (gb > 0) { floatNum(el, '🛡 +' + gb, 'blk', s++); spawnImpact(el, 'blk', false); if (!cue) cue = 'block'; }
    else if (absorb && gb < 0) floatNum(el, '🛡 −' + (-gb), 'blk', s++);
  });
  if (cue) SFX.play(cue);
}

/** 打出的牌从手牌位置向上飞散。用克隆节点，所以不受 render() 重建 innerHTML 的影响。 */
function flyCard(el) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const c = el.cloneNode(true);
  c.className = 'card';
  c.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;`
    + 'margin:0;z-index:70;pointer-events:none;animation:cardPlay .34s ease-in forwards';
  document.body.appendChild(c);
  setTimeout(() => c.remove(), 380);
}

function banner(text, tone) {
  const b = document.getElementById('turnBanner');
  if (!b) return;
  b.textContent = text;
  b.classList.remove('on', 'enemy', 'player');
  if (tone === 'enemy' || tone === 'player') b.classList.add(tone);
  void b.offsetWidth;
  b.classList.add('on');
}

