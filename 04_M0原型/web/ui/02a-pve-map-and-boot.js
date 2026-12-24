// ─────────── 启动 ───────────
function startRun(classId) {
  G.rng = newRng();
  G.run = createRun(data, { classId, seed: (Math.random() * 1e9) >>> 0, rng: G.rng, ascension: G.ascension });
  G.state = null; G.sel = null; G.busy = false;
  G.classId = classId; G.trace = []; recReset(G.run);
  recordDiscoveredCards(G.run.deck || []);
  clearSave();          // 新开局：旧存档作废
  delete document.body.dataset.battleBg;
  hideOverlay();
  renderTop();
  // 第一层开局也有先古遗物（玩家反馈）：先让玩家选一件，再进地图
  if ((G.run.relicChoices ?? []).length) { showRelicPick(() => playerStartPending(() => step())); return; }
  playerStartPending(() => step());
}

/** 先古遗物选择面板（开局用；Boss 战后走 showReward 里的候选区块） */
function showRelicPick(next) {
  const run = G.run;
  const picks = run.relicChoices ?? [];
  if (!picks.length) { next(); return; }
  showOverlay(`<div class="ancHead"><span class="ancTag">先古赐福</span><h2>择一先古遗物</h2></div>
    <div class="relicPickRow ancPickRow" id="ovStartRelics">${picks.map((id, i) => {
      const desc = escapeHtml(relicDesc(id) || '（无说明）');
      const tip = `<b>${relicName(id)}</b>${relicDesc(id)}`.replace(/"/g, '&quot;');
      return `<button class="relicPick ancCard" data-i="${i}" data-tip="${tip}">
        <div class="rpIconWrap">${relicMark(id, 'big')}</div>
        <div class="rpName">${escapeHtml(relicName(id))}</div>
        <div class="rpDesc">${desc}</div>
        <span class="rpChoose">选择随行</span>
      </button>`;
    }).join('')}</div>`);
  document.getElementById('ovBox').classList.add('relicPickMode');
  document.querySelectorAll('#ovStartRelics .relicPick').forEach((el) => {
    el.onclick = () => {
      const chosenId = G.run.relicChoices[Number(el.dataset.i)];
      recStep('pick_start_relic', { choices: [...picks], chosen: chosenId });
      takeRelicChoice(data, G.run, G.rng, chosenId);
      renderTop();
      // 选完立即弹「获得遗物」告诉玩家拿到了什么（玩家反馈：要打完一关后才看到）
      if ((G.run.pendingRelicShow || []).length) {
        showPendingRelics(() => { hideOverlay(); renderTop(); next(); });
        return;
      }
      hideOverlay();
      next();
    };
  });
}

/** 路线地图：整屏展示，只有「这一行可达」的节点能点 */
function showMap() {
  const run = G.run;
  const map = run.maps[run.act - 1];
  if (!map) return;
  if (!G.battleMapOpen) { hideOverlay(); delete document.body.dataset.battleBg; }
  document.getElementById('logPanel')?.classList.remove('on');
  document.getElementById('mapPanel').dataset.act = String(Math.max(1, Math.min(3, Number(run.act || 1))));
  document.getElementById('mapTitle').textContent = ACT_NAMES[run.act - 1] ?? '';
  document.getElementById('mapHint').textContent =
    '';
  // 局内信息条：紧凑状态胶囊（血量/金币/迷你药水圆槽）+ 卡组主按钮 + 遗物图标带
  const stats = document.getElementById('mapStats');
  const slotCount = Math.max(run.potionSlots || 0, (run.potions || []).length);
  const potSlotsHtml = Array.from({ length: slotCount }, (_, i) => {
    const pid = run.potions && run.potions[i];
    if (!pid) return '<span class="mPotSlot empty" title="药水槽（空 · 点击管理）"></span>';
    const img = data.potionIcons && data.potionIcons[pid];
    const sym = POTION_ICON[pid] ?? '💧';
    const inner = img ? `<img src="${img}" alt="">` : sym;
    const tip = `<b>${potionName(pid)}</b>${potionDesc(pid)}`.replace(/"/g, '&quot;');
    return `<span class="mPotSlot" data-tip="${tip}">${inner}</span>`;
  }).join('');
  const curHp = G.state ? G.state.player.hp : run.hp;
  const curMaxHp = G.state ? G.state.player.maxHp : run.maxHp;
  const curGold = G.state ? (G.state.gold ?? run.gold) : run.gold;
  const hpLow = curHp <= curMaxHp * 0.35;
  stats.innerHTML =
    `<span class="mPill mHp${hpLow ? ' warn' : ''}" title="当前生命 / 上限"><i class="mIco">♥</i><b>${curHp}/${curMaxHp}</b></span>`
    + `<span class="mPill mGold" title="金币"><i class="mIco">◈</i><b>${curGold}</b></span>`
    + (slotCount > 0 ? `<span class="mPotions" data-a="potion" title="点击使用或丢弃药水">${potSlotsHtml}</span>` : '');
  stats.querySelectorAll('[data-a="potion"]').forEach((el) => {
    el.onclick = () => showPotionBag();
  });
  const relicBar = document.getElementById('mapRelicBar');
  if (relicBar) {
    relicBar.innerHTML = (run.relics || []).map((id) => {
      const d = relicDesc(id);
      const body = d && !d.startsWith('relic.') ? d : '';
      let badge = '';
      if (id === 'relic_winged_boots') {
        const left = (run.flags && run.flags.wingedBoots) || 0;
        if (left > 0) badge = `<i class="relicN">${left}</i>`;
      }
      const tip = `<b>${relicName(id)}</b>${body || '（无说明）'}`.replace(/"/g, '&quot;');
      return `<span class="relicChip hasIcon" data-tip="${tip}">` + relicMark(id) + badge + '</span>';
    }).join('');
  }
  const raceBar = document.getElementById('mapRaceBar');
  if (raceBar) raceBar.innerHTML = renderRaceSynergyHtml(run.deck || []);
  const actions = document.getElementById('mapActions');
  actions.innerHTML = (G.battleMapOpen
    ? '<button class="mBtn mBack" data-a="back">✕ 返回战斗</button>'
    : '')
    + `<button class="mBtn mDeck" data-a="deck">卡组 <span class="mCnt">${run.deck.length}</span></button>`
    + '<button class="mBtn" data-a="log">日志</button><button class="mBtn" data-a="restart">重开</button>';
  actions.querySelectorAll('[data-a]').forEach((el) => {
    el.onclick = () => {
      if (el.dataset.a === 'deck') showDeck();
      else if (el.dataset.a === 'log') showLogOverlay();
      else if (el.dataset.a === 'back') closeBattleMap();
      else document.getElementById('btnRestart').click();
    };
  });
  const reach = new Set(reachableCols(run));
  const actPath = run.path.filter((p) => p.act === run.act);
  const done = new Set(actPath.map((p) => `${p.row}:${p.col}`));
  const lastVisited = actPath.length ? actPath[actPath.length - 1] : null;
  const futureReach = new Set();
  const bfsQ = [...reach].map((c) => [run.nodeIndex, c]);
  while (bfsQ.length) {
    const [rr, cc] = bfsQ.shift();
    const k = `${rr}:${cc}`;
    if (futureReach.has(k)) continue;
    futureReach.add(k);
    const node = map.rows[rr]?.[cc];
    if (!node) continue;
    for (const nc of node.next || []) bfsQ.push([rr + 1, nc]);
  }
  const host = document.getElementById('mapRows');
  host.innerHTML = '';
  // 从最上面一行（Boss）往下画，玩家的起点在最底部 —— 与《杀戮尖塔》一致。
  // 每行固定渲染 MAP_WIDTH 个站位，空位用 .mGap 占位，保证同一列在所有行都对齐（连线才不歪）。
  for (let r = map.rows.length - 1; r >= 0; r--) {
    const rowEl = document.createElement('div');
    rowEl.className = 'mRow';
    map.rows[r].forEach((n, c) => {
      if (!n) {
        const gap = document.createElement('div');
        gap.className = 'mGap';
        rowEl.appendChild(gap);
        return;
      }
      const el = document.createElement('div');
      const isReach = r === run.nodeIndex && reach.has(c);
      const isDone = done.has(`${r}:${c}`);
      const isCurrent = !!lastVisited && lastVisited.row === r && lastVisited.col === c;
      const isDim = !isDone && !isReach && !futureReach.has(`${r}:${c}`);
      el.className = `mNode t-${n.type}${isReach ? ' reach' : ''}${isDone ? ' visited' : ''}${isCurrent ? ' current' : ''}${isDim ? ' dim' : ''}`;
      el.dataset.r = String(r);
      el.dataset.c = String(c);
      const shortLb = n.type === 'boss' ? '首领' : NODE_LABEL[n.type];
      el.innerHTML = `<span class="ic">${NODE_ICON[n.type]}</span><span class="lb">${shortLb}</span>`;
      el.title = r === map.rows.length - 1 ? '层末 Boss' : `第 ${r + 1} 行 · ${NODE_LABEL[n.type]}`;
      if (isReach && !G.battleMapOpen) el.onclick = () => {
        recStep('choose_map_node', {
          row: run.nodeIndex,
          col: c,
          nodeType: n.type,
          reachable: [...reach].map((rc) => ({ col: rc, type: map.rows[run.nodeIndex][rc]?.type })),
        });
        chooseNode(run, c);
        step();
      };
      rowEl.appendChild(el);
    });
    host.appendChild(rowEl);
  }
  document.getElementById('mapPanel').classList.add('on');
  const panel = document.getElementById('mapScroll');
  const wrapEl = document.getElementById('mapWrap');
  // 先在 1:1 下把连线画好（连线的坐标、SVG 的尺寸都按未缩放算），
  // 再整体等比缩放 —— zoom 会同时缩放假 SVG，所以线不会和圆点错位。
  wrapEl.style.zoom = '1';
  drawMapEdges(map, { actPath, reach, currentRow: run.nodeIndex, lastVisited, futureReach });
  // 一层是 15 行房间 + 1 行 Boss，1:1 下总高度远超一屏。而玩家最需要一眼看到的是
  // 「中间那排固定的宝箱」和「Boss 前面那排固定的火堆」，所以整张图等比缩到一屏内。
  // 宽度也要一起算：地图是 7 列 × 62px，在 390px 的手机上不缩就会横向溢出、最右一列被切掉。
  const availH = panel.clientHeight - 24;
  const availW = panel.clientWidth - 20;
  const naturalH = wrapEl.scrollHeight || 1;
  const naturalW = wrapEl.scrollWidth || 1;
  const s = Math.max(0.42, Math.min(1, availH / naturalH, availW / naturalW));
  wrapEl.style.zoom = String(s);
  // 缩完还是放不下（窗口很矮）就退回到原来的「自动滚到当前行」。
  if (s <= 0.501) {
    const first = host.querySelector('.mNode.reach');
    if (first) {
      const pr = panel.getBoundingClientRect();
      const fr = first.getBoundingClientRect();
      panel.scrollTop += (fr.top - pr.top) - panel.clientHeight / 2 + fr.height / 2;
    }
  }
}

/**
 * 战斗中的「地图」按钮：只读查看当前层全图，不改变任何进度。
 * 复用 showMap() 的渲染，但摘掉节点点击，并在右上角提供「返回战斗」。
 */
function showBattleMap() {
  if (!G.run) return;
  G.battleMapOpen = true;
  showMap();
  document.getElementById('mapHint').textContent = '';
}

/** 关闭「战斗中的只读地图」：按来源回到战斗或奖励面板 */
function closeBattleMap() {
  document.getElementById('mapPanel').classList.remove('on');
  G.battleMapOpen = false;
  if (G.mapFromReward) { G.mapFromReward = false; showReward(); return; }
  if (G.state) render(); else step();
}

/** 把地图连线画成 SVG（必须在 #mapPanel 显示出来、元素有尺寸之后调用） */
function drawMapEdges(map, ctx) {
  const svg = document.getElementById('mapSvg');
  const wrap = document.getElementById('mapWrap');
  const wb = wrap.getBoundingClientRect();
  // 玩家反馈：「地图的连线只有上半部分」。根因是 #mapScroll 是 flex 容器，
  // #mapWrap 作为子项被 align-items:stretch 拉成**可视高度**，而节点实际排布在内容高度上；
  // 于是 SVG 的 viewBox 只覆盖上面一截，下半部分的连线全在画布外被裁掉。
  // 修法：尺寸取内容尺寸（scrollWidth/scrollHeight），并且给 #mapWrap 加 align-self:flex-start。
  const w = Math.max(wrap.scrollWidth, Math.ceil(wb.width));
  const h = Math.max(wrap.scrollHeight, Math.ceil(wb.height));
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const mid = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2 - wb.left, y: r.top + r.height / 2 - wb.top };
  };
  const actPath = (ctx && ctx.actPath) || [];
  const reach = (ctx && ctx.reach) || new Set();
  const currentRow = ctx ? ctx.currentRow : -1;
  const lastVisited = ctx ? ctx.lastVisited : null;
  const futureReach = (ctx && ctx.futureReach) || new Set();
  const walkedEdges = new Set();
  for (let i = 0; i + 1 < actPath.length; i++) {
    const p1 = actPath[i], p2 = actPath[i + 1];
    walkedEdges.add(`${p1.row}:${p1.col}->${p2.row}:${p2.col}`);
  }
  const nextEdges = new Set();
  if (lastVisited) {
    for (const c2 of reach) nextEdges.add(`${lastVisited.row}:${lastVisited.col}->${currentRow}:${c2}`);
  }
  const dimLines = [];
  const futureLines = [];
  const walkedLines = [];
  const nextLines = [];
  for (let r = 0; r < map.rows.length; r++) {
    map.rows[r].forEach((n, c) => {
      if (!n) return;
      const a = document.querySelector(`.mNode[data-r="${r}"][data-c="${c}"]`);
      if (!a) return;
      const pa = mid(a);
      for (const c2 of n.next) {
        const b = document.querySelector(`.mNode[data-r="${r + 1}"][data-c="${c2}"]`);
        if (!b) continue;
        const pb = mid(b);
        const key = `${r}:${c}->${r + 1}:${c2}`;
        const wobble = (((r * 13 + c * 7 + c2 * 11) % 9) - 4) * 3.5;
        const cx = (pa.x + pb.x) / 2 + wobble;
        const cy = (pa.y + pb.y) / 2 + (((r * 5 + c2 * 3) % 5) - 2) * 2;
        const dPath = `M ${pa.x.toFixed(1)} ${pa.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${pb.x.toFixed(1)} ${pb.y.toFixed(1)}`;
        if (walkedEdges.has(key)) {
          walkedLines.push(`<path d="${dPath}" fill="none" stroke="rgba(91,227,166,0.28)" stroke-width="9" stroke-linecap="round"/>`);
          walkedLines.push(`<path d="${dPath}" fill="none" stroke="#62eab0" stroke-width="4" stroke-linecap="round"/>`);
        } else if (nextEdges.has(key)) {
          nextLines.push(`<path d="${dPath}" fill="none" stroke="rgba(227,176,75,0.38)" stroke-width="10" stroke-linecap="round"/>`);
          nextLines.push(`<path d="${dPath}" fill="none" stroke="#f0c869" stroke-width="4.2" stroke-dasharray="10 6" stroke-linecap="round"/>`);
        } else if (futureReach.has(`${r}:${c}`) && futureReach.has(`${r + 1}:${c2}`)) {
          futureLines.push(`<path d="${dPath}" fill="none" stroke="rgba(6,9,15,0.75)" stroke-width="6.5" stroke-linecap="round"/>`);
          futureLines.push(`<path d="${dPath}" fill="none" stroke="#c8d8f6" stroke-width="3.2" stroke-opacity="0.92" stroke-linecap="round"/>`);
        } else {
          dimLines.push(`<path d="${dPath}" fill="none" stroke="#2b3348" stroke-width="1.6" stroke-opacity="0.24" stroke-linecap="round"/>`);
        }
      }
    });
  }
  svg.innerHTML = [...dimLines, ...futureLines, ...walkedLines, ...nextLines].join('');
}

/** 状态机：按 run.phase 决定展示什么 */
function stepInner() {
  const run = G.run;
  if (!run) return;
  if (run.phase !== 'map') document.getElementById('mapPanel').classList.remove('on');
  switch (run.phase) {
    case 'map': {
      // 这一行还没选路 → 先把地图摆出来让玩家挑
      if (run.nodeCol < 0) { renderTop(); showMap(); return; }
      const type = enterNode(data, run, G.rng);
      if (type) G.trace.push({ act: run.act, node: run.nodeIndex + 1, type, hp: run.hp, maxHp: run.maxHp });
      renderTop();
      if (type === null) { showVictory(); return; }
      step();
      return;
    }
    case 'battle': beginBattle(); return;
    case 'reward': showReward(); return;
    case 'rest': showRest(); return;
    case 'event': showEvent(); return;
    case 'event_result':
      showOverlay(`<h2>事件战斗 · 结算</h2><p>战斗已结算，点击继续前进。</p><button class="primary" id="ovNext">继续</button>`);
      document.getElementById('ovNext').onclick = () => afterNode();
      return;
    case 'shop': showShop(); return;
    case 'treasure': showTreasure(); return;
    case 'victory': showVictory(); return;
    case 'defeat': showDefeat(); return;
  }
}

/** 对外的入口：走完状态机后落一次存档（战斗中的 phase 会被 saveRun 自动跳过） */
function step() {
  if (G.run && G.run.deck) recordDiscoveredCards(G.run.deck);
  stepInner();
  saveRun();
}

