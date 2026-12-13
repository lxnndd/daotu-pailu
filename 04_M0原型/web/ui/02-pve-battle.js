// ─────────── 启动 ───────────
function startRun(classId) {
  G.rng = newRng();
  G.run = createRun(data, { classId, seed: (Math.random() * 1e9) >>> 0, rng: G.rng, ascension: G.ascension });
  G.state = null; G.sel = null; G.busy = false;
  G.classId = classId; G.trace = []; recReset(G.run);
  recordDiscoveredCards(G.run.deck || []);
  clearSave();          // 新开局：旧存档作废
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
  showOverlay(`<h2>先古遗物 · 选一件</h2>
    <p>从这些先古遗物里带走一件，它会一路跟着你。</p>
    <div class="relicPickRow" id="ovStartRelics">${picks.map((id, i) =>
      `<button class="relicPick" data-i="${i}" data-tip="<b>${relicName(id)}</b>${relicDesc(id)}">${relicMark(id, 'big')}<span class="rpName">${relicName(id)}</span></button>`).join('')}</div>`);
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
  document.getElementById('mapTitle').textContent = ACT_NAMES[run.act - 1] ?? '';
  document.getElementById('mapHint').textContent =
    '';
  // 局内信息条：紧凑状态胶囊（血量/金币/迷你药水圆槽）+ 卡组主按钮 + 遗物图标带
  const stats = document.getElementById('mapStats');
  const hpLow = run.hp / run.maxHp < 0.35;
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
  stats.innerHTML =
    `<span class="mPill mHp${hpLow ? ' warn' : ''}" title="当前生命 / 上限"><i class="mIco">♥</i><b>${run.hp}/${run.maxHp}</b></span>`
    + `<span class="mPill mGold" title="金币"><i class="mIco">◈</i><b>${run.gold}</b></span>`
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
  const done = new Set(run.path.filter((p) => p.act === run.act).map((p) => `${p.row}:${p.col}`));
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
      el.className = `mNode t-${n.type}${isReach ? ' reach' : ''}${isDone ? ' visited' : ''}`;
      el.dataset.r = String(r);
      el.dataset.c = String(c);
      el.innerHTML = `<span class="ic">${NODE_ICON[n.type]}</span>`;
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
  drawMapEdges(map);
  // 一层是 15 行房间 + 1 行 Boss，1:1 下总高度远超一屏。而玩家最需要一眼看到的是
  // 「中间那排固定的宝箱」和「Boss 前面那排固定的火堆」，所以整张图等比缩到一屏内。
  // 宽度也要一起算：地图是 7 列 × 62px，在 390px 的手机上不缩就会横向溢出、最右一列被切掉。
  const availH = panel.clientHeight - 16;
  const availW = panel.clientWidth - 12;
  const naturalH = wrapEl.scrollHeight || 1;
  const naturalW = wrapEl.scrollWidth || 1;
  const s = Math.max(0.5, Math.min(1, availH / naturalH, availW / naturalW));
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
function drawMapEdges(map) {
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
  let out = '';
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
        out += `<line x1="${pa.x}" y1="${pa.y}" x2="${pb.x}" y2="${pb.y}" stroke="#4a5470" stroke-width="2.5"/>`;
      }
    });
  }
  svg.innerHTML = out;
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

// ─────────── 战斗 ───────────
function beginBattle() {
  // v91：兜底 —— 没有 rng 时新建（测试台/异常路径）
  if (!G.rng) G.rng = new Rng((Math.random() * 1e9) >>> 0);
  const run = G.run;
  // v69：事件触发的战斗优先使用事件指定的敌人
  let enemyIds = (run.pendingEventBattle && run.pendingEventBattle.enemyIds.length)
    ? run.pendingEventBattle.enemyIds
    : pickEncounter(data, run, G.rng);
  // v70：敌人 id 必须都存在且非空，否则回退普通编队（防止出现「敌方空、手牌空」的空白战斗）
  if (!enemyIds.length || enemyIds.some((id) => !data.enemies.get(id))) {
    enemyIds = pickEncounter(data, run, G.rng);
  }
  try {
    G.state = createBattle(data, { classId: run.classId, enemyIds, seed: G.rng.int(1, 1e9), rng: G.rng, ascension: run.mods, reviveAllowed: !run.reviveUsed });
  } catch (err) {
    console.error('战斗初始化失败', err);
    alert('战斗初始化失败：' + (err && err.message ? err.message : err));
    return;
  }
  // run.upgraded 是多重集：同名副本升了几张就有几个条目（见 core/run.ts 的注释）
  const ups = new Map();
  for (const id of run.upgraded) ups.set(id, (ups.get(id) || 0) + 1);
  G.state.drawPile = run.deck.map((id) => {
    const n = ups.get(id) || 0;
    if (n > 0) { ups.set(id, n - 1); return makeCard(id, true); }
    return makeCard(id, false);
  });
  G.state.hand = []; G.state.discardPile = []; G.state.exhaustPile = [];
  G.state.player.hp = Math.min(run.hp, G.state.player.maxHp);
  G.state.player.maxHp = run.maxHp;
  // 事件「天雷·引雷入体」挂的「下一场战斗开始先受 N 点伤害」
  if (run.pendingBattleStartDamage > 0) {
    const dmg = run.pendingBattleStartDamage;
    run.pendingBattleStartDamage = 0;
    G.state.player.hp = Math.max(1, G.state.player.hp - dmg);
    G.state.log.push(`天雷余威：战斗开始受到 ${dmg} 点伤害`);
  }
  G.state.relics = [...run.relics];
  // 黄金印：战斗内可用金币（战斗结束回写 run.gold）
  G.state.gold = run.gold;
  G.state.potionCount = (run.potions || []).length;
  // 古茶具套装 / 无礼之茶 / 骨茶 / 壶铃 / 诅咒水壶：run 层一次性战斗效果
  var rf = run.flags || {};
  // 南瓜蜡烛：熄灭后本场不供能（必须在 rf 定义之后读，v71 修 var 提升崩溃）
  if (rf.pumpkinExpired) G.state.__run = { ...(G.state.__run || {}), pumpkinExpired: true };
  G.state.__afterRest = !!rf.restedLastNode;
  G.state.__run = {
    afterRest: !!rf.restedLastNode,
    teaDiscourtesy: !!rf.teaDiscourtesy,
    boneTea: !!rf.boneTea,
    giryaStrength: Number(rf.giryaStrength || 0),
    eliteBuffStrength: Number(rf.eliteBuffStrength || 0),
  };
  rf.restedLastNode = false;
  rf.teaDiscourtesy = false;
  rf.boneTea = false;
  // 持久附魔（羽翼护符/亮片/华美发束）：把 run 区的附魔挂到同名牌上
  var ench = run.enchants || [];
  if (ench.length) {
    var enchLeft = {};
    for (var ei = 0; ei < ench.length; ei++) {
      var en = ench[ei];
      (enchLeft[en.id] = enchLeft[en.id] || []).push({ type: en.type, value: en.value });
    }
    G.state.drawPile.forEach(function (c) {
      var arr = enchLeft[c.defId];
      if (arr && arr.length) {
        c.enchant = arr.pop();
        if (c.enchant.type === 'steady') c.retain = true;
      }
    });
  }
  G.rng.shuffle(G.state.drawPile);
  G.state.log.length = 0;
  G.sel = null; G.busy = false;
  startBattle(data, G.state, G.rng, tracker);
  if (!G.testMode) {
    if (!G.actionLog) recReset(run);
    G.actionLog.battleSeq = (G.actionLog.battleSeq || 0) + 1;
    recStep('battle_start', {
      battleIdx: G.actionLog.battleSeq,
      seed: G.state.seed,
      enemies: G.state.enemies.map((e) => ({ id: e.defId, hp: e.hp, maxHp: e.maxHp })),
      deck: [...run.deck],
      upgraded: [...(run.upgraded || [])],
      relics: [...(run.relics || [])],
      potions: [...(run.potions || [])],
    });
  }
  hideOverlay();
  render();
  maybeShowBattleGuide();
  const kind = G.state.enemies.length ? data.enemies.get(G.state.enemies[0].defId)?.kind : 'normal';
  banner(kind === 'boss' ? 'BOSS 战' : kind === 'elite' ? '精英战' : '战斗开始');
}

function renderTop() {
  const run = G.run;
  if (!run) return;
  // 玩家（m01145）：战斗左上角只留金币、难度、生命
  // 战斗中 run.hp 还是进战斗前的值，必须读战场上的实时生命，否则顶栏一直不动
  const hp = G.state ? G.state.player.hp : run.hp;
  const maxHp = G.state ? G.state.player.maxHp : run.maxHp;
  document.getElementById('tGold').innerHTML = `金币 <b>${run.gold}</b>`;
  const ascLv = run.ascension ?? 0;
  document.getElementById('tAsc').innerHTML =
    `难度 <b style="color:${ascLv > 0 ? 'var(--accent)' : 'var(--fg2)'}">${ascLv > 0 ? 'N' + ascLv : '基准'}</b>`;
  document.getElementById('tHp').innerHTML = `生命 <b>${hp}/${maxHp}</b>`;
  // 顶栏只放一条紧凑的进度带：走过的行显示实际节点类型，当前行显示 ?（待选路）
  const map = run.maps[run.act - 1];
  document.getElementById('track').innerHTML = (map ? map.rows.slice(0, NODES_PER_ACT) : []).map((_row, r) => {
    const picked = run.path.find((p) => p.act === run.act && p.row === r);
    if (picked) return `<div class="nd done" title="第 ${r + 1} 行：${NODE_LABEL[picked.type]}">${NODE_ICON[picked.type]}</div>`;
    if (r === run.nodeIndex) return `<div class="nd cur" title="第 ${r + 1} 行：待选择">?</div>`;
    return `<div class="nd" title="第 ${r + 1} 行">·</div>`;
  }).join('');
  const battleRaceBar = document.getElementById('battleRaceBar');
  if (battleRaceBar) {
    const ids = G.state
      ? [...G.state.hand, ...G.state.drawPile, ...G.state.discardPile].map((c) => c.defId)
      : (run.deck || []);
    battleRaceBar.innerHTML = renderRaceSynergyHtml(ids, true);
  }
}

function chipHtml(holder) {
  if (!holder.statuses || holder.statuses.size === 0) return '';
  const out = [];
  for (const [id, n] of holder.statuses) {
    if (n <= 0) continue;
    const def = data.statuses.get(id);
    const kind = def && def.is_debuff ? '减益' : '增益';
    // 玩家 m05865：「buff和debuff可以鼠标浮动显示效果」——原来只有一个名字加层数，
    // 玩家根本不知道「虚弱 3」到底意味着什么，现在悬停给出完整说明。
    const d = statusDesc(id);
    const body = d && !d.startsWith('status.') ? d : '';
    // 玩家反馈：「这种 buff 为什么会显示层数，只有敏捷力量这种 buff 和中毒灼烧这种 debuff 才有层数」。
    // 规则：强度型（strength/poison/thorns…）显示层数；纯持续型（barricade/confusion 这类
    // 「到战斗结束/下回合」的开关）不显示数字，除非它的描述模板本身用了 {stacks}（说明层数有意义）。
    const tpl = String(def?.power_template_zh ?? '');
    const showStacks = !!def && (def.stacking !== 'duration_only' || tpl.includes('{stacks}'));
    out.push(`<span class="chip ${def && def.is_debuff ? 'debuff' : 'buff'}"`
      + ` data-tip="<b>${statusName(id)} · ${kind}</b>当前 ${n} 层${body ? '<br>' + body : ''}">`
      + `${statusName(id)}${showStacks ? ' ' + n : ''}</span>`);
  }
  return out.join('');
}

function isSingleTarget(cardInst) {
  return data.cards.get(cardInst.defId).target === 'single_enemy';
}

function renderEnemies() {
  const st = G.state;
  const box = document.getElementById('enemies');
  if (!st) { box.innerHTML = '<span style="color:var(--fg3)">（非战斗节点）</span>'; return; }
  box.innerHTML = st.enemies.map((e, i) => {
    const def = data.enemies.get(e.defId);
    const move = def.moves.find((m) => m.id === e.nextMoveId);
    const pct = Math.max(0, (e.hp / e.maxHp) * 100);
    const cardPicking = G.sel && !G.busy && e.hp > 0 && isSingleTarget(G.sel);
    const potionPicking = G.potionSel && !G.busy && e.hp > 0
      && data.potions.get(G.potionSel)?.target === 'single_enemy';
    const canTarget = !!(cardPicking || potionPicking);
    let intentTxt = '—';
    let intentFx = '';
    if (move) {
      const parts = [moveName(e.defId, move.id)];
      if (move.damage) {
        // v74：意图显示直接复用结算函数 computeAttackDamage —— 以前只算了力量/虚弱/易伤，
        // 漏掉了「基础难度缩放（base_difficulty，敌人伤害 +35%）」与魔化等增伤，
        // 于是出现「意图显示 5、5 盾被打掉 2 血」的误解（用户实测洞蝠）。
        const mods = st.mods || {};
        const dmgPct = ((def.kind === 'boss' ? mods.boss_dmg : def.kind === 'elite' ? mods.elite_dmg : mods.enemy_dmg) ?? 0) * 100;
        let shown = move.damage;
        if (typeof computeAttackDamage === 'function') {
          try {
            shown = computeAttackDamage({ data, attacker: e, defender: st.player, base: move.damage, difficultyPct: dmgPct, relics: st.relics });
          } catch (err) {
            shown = move.damage + getStatus(e, 'strength');
          }
        }
        parts.push(`⚔ ${shown}${move.times ? '×' + move.times : ''}${move.ignore_block ? '（无视格挡）' : ''}`);
      }
      if (move.block) parts.push(`🛡 ${move.block}`);
      intentTxt = parts.join(' ');
      // 附加效果直接写出效果文本，不再只给一个「✦」
      intentFx = moveFx(e.defId, move.id);
    }
    return `<div class="enemy kind-${def.kind || 'normal'} ${e.hp <= 0 ? 'dead' : ''} ${canTarget ? 'targetable' : ''}" data-i="${i}">
      <div class="eAvWrap">
        <div class="eAvatar">${enemyAvatar(e.defId)}</div>
        <div class="hpOrb" style="--pct:${Math.round(pct)}%"><span>${Math.max(0, e.hp)}</span></div>
        ${e.block > 0 ? `<div class="blk">🛡 ${e.block}</div>` : ''}
      </div>
      <div class="enm"><span>${enemyName(e.defId)}</span>
        <span class="kind ${def.kind}">${def.kind === 'boss' ? 'BOSS' : def.kind === 'elite' ? '精英' : '普通'}</span></div>
      <div class="eIntent ${move ? move.intent : ''}">下回合：${intentTxt}</div>
      ${intentFx ? `<div class="eIntentFx">✦ ${intentFx}</div>` : ''}
      <div class="chips">${chipHtml(e)}</div>
    </div>`;
  }).join('');
  box.querySelectorAll('.enemy').forEach((el) => { el.onclick = () => onEnemyClick(Number(el.dataset.i)); });
}

function renderPlayer() {
  const st = G.state;
  const box = document.getElementById('player');
  if (!st) {
    const run = G.run;
    box.classList.remove('pveFight');
    box.innerHTML = `<div class="zoneTitle">你</div>
      <div style="font-size:16px;font-weight:700;margin:4px 0">${run.hp} / ${run.maxHp}</div>
      <div class="bar"><i style="width:${(run.hp / run.maxHp) * 100}%"></i></div>
      <div style="font-size:13.5px;color:var(--fg3);margin-top:6px">${CLASSES.find(c => c.id === run.classId)?.zh ?? ''} · 遗物 ${run.relics.map(relicName).join('、') || '无'}</div>`;
    return;
  }
  const p = st.player;
  const pct = Math.max(0, (p.hp / p.maxHp) * 100);
  const clsZh = CLASSES.find((c) => c.id === G.run.classId).zh;
  const energyUpper = st.energyMax + (p.statuses.get('energy_cap_up') || 0);
  const pips = Array.from({ length: Math.max(energyUpper, st.energy) }, (_, i) => `<i class="${i < st.energy ? 'on' : ''}${i >= energyUpper ? ' extra' : ''}"></i>`).join('');
  box.classList.add('pveFight');
  box.innerHTML = `<div class="eAvWrap">
      <div class="eAvatar me">${classAvatar(G.run.classId)}</div>
      <div class="hpOrb" style="--pct:${Math.round(pct)}%"><span>${p.hp}</span></div>
      ${p.block > 0 ? `<div class="blk">🛡 ${p.block}</div>` : ''}
    </div>
    <div class="chips">${chipHtml(p)}</div>`;
  const manaRow = document.getElementById('manaRow');
  if (manaRow) manaRow.innerHTML = `<div class="mOrb" title="法力 ${st.energy}/${energyUpper}"><b>${st.energy}</b><span>/${energyUpper}</span></div><div class="manaPips">${pips}</div>`;

  // 随从区 / 符区（2026-12 随从机制）：随从可点选→再点敌人攻击；符不可被攻击、显示剩余消散回合
  const minions = st.summons.filter((s) => s.kind !== 'rune');
  const runes = st.summons.filter((s) => s.kind === 'rune');
  const canAct = st.phase === 'player_action';
  const unitHtml = (s) => {
    const isRune = s.kind === 'rune';
    const def = data.summons.get(s.defId);
    const ready = !isRune && canAct && s.canAttack && !s.hasAttacked;
    const sel = G.atkMinion === s.uid;
    const nm = T('summon.' + s.defId + '.name');
    if (isRune) {
      // v157：符只保留名字，效果改悬浮显示，剩余消散回合做成右上角角标
      return `<div class="unit rune${sel ? ' sel' : ''}" data-rune="${s.defId}" data-tip="<b>${nm}</b>${def ? def.zh_desc : ''}">
        <i class="udecayBadge">${s.decayTurns ?? 0}</i>
        <div class="un">${nm}</div>
      </div>`;
    }
    const baseAtk = s.baseAtk != null ? s.baseAtk : (def && def.atk != null ? def.atk : s.atk);
    const baseHp = def && def.hp != null ? def.hp : s.maxHp;
    const atkCls = s.atk > baseAtk ? ' buffed' : '';
    const hpCls = s.hp < s.maxHp ? ' hurt' : (s.maxHp > baseHp ? ' buffed' : '');
    const iconData = data.minionIcons && data.minionIcons[s.defId];
    const fig = iconData ? `<img src="${iconData}" loading="lazy" decoding="async" draggable="false" alt="">` : (MINION_FIG[s.defId] || raceIconOf(s.race || def?.race));
    const kb = minionKeywordBadges(s, def, st.raceCounts);
    const tip = `<b>${nm}</b>（${s.atk}攻 / ${s.hp}/${s.maxHp}血${kb.kwTags.length ? ' · ' + kb.kwTags.join(' / ') : ''}）${def ? def.zh_desc : ''}`.replace(/"/g, '&quot;');
    const stateCls = [
      'unit', 'minion',
      ready ? 'ready' : 'idle',
      sel ? 'sel' : '',
      ...kb.extraCls,
    ].filter(Boolean).join(' ');
    return `<div class="${stateCls}" data-uid="${s.uid}" data-tip="${tip}">
      <div class="umfig">${fig}</div>
      ${kb.badgesHtml ? `<div class="ukwRow">${kb.badgesHtml}</div>` : ''}
      <div class="uname">${nm}</div>
      <div class="ustats"><span class="uatk${atkCls}">${s.atk}</span><span class="uhp${hpCls}">${s.hp}</span></div>
    </div>`;
  };
  const zone = (_, list) => (list.length
    ? `<div class="unitZone"><div class="unitRow">${list.map(unitHtml).join('')}</div></div>`
    : '');
  // 两个上限都按**真实值**显示（基础值 + 符修「永符」summon_limit_up 的加成）。
  // 之前这里把符的上限硬编码成 /3，而「永符」会把上限抬到 4 —— 于是玩家看到「符 4/3」
  // 这种自相矛盾的读数（用户 m06114 反馈）。现在两边都取真实上限，且两个区常驻显示，
  // 让玩家随时能看到自己离上限还有几个位置。
  const capOf = (kind) => (kind === 'rune' ? (st.runeLimit ?? 5) : st.summonLimit)
    + getStatus(st.player, 'summon_limit_up');
  document.getElementById('summons').innerHTML =
    (minions.length || runes.length)
      ? zone(`🗡 ${minions.length}/${capOf('minion')}`, minions)
        + zone(`✦ ${runes.length}/${capOf('rune')}`, runes)
      : '';
  // 场上随从：拖动到敌人身上发起攻击（用户 m06682）。
  // 只剩一个敌人时不用瞄准，向上拖出即可；符不参与攻击，所以没有 data-uid。
  document.querySelectorAll('#summons .unit[data-uid]').forEach((el) => {
    const uid = Number(el.dataset.uid);
    el.onpointerdown = (ev) => { if (ev.button === undefined || ev.button === 0) startMinionDrag(ev, uid, el); };
    el.onpointermove = (ev) => moveDrag(ev, minionKey(uid));
    el.onpointerup = (ev) => endDrag(ev, minionKey(uid));
    el.onpointercancel = () => cancelDrag();
    // 手指上「点一下」就是选中这个随从（m07481）；真的拖了的话元素会重绘，click 不会再来
    el.onclick = () => { if (touchMode()) onUnitTap(uid); };
  });

  document.getElementById('log').innerHTML =
    st.log.slice(-40).reverse().map((l) => `<div>${l}</div>`).join('') || '<div style="color:var(--fg3)">（无）</div>';
}

function renderHand() {
  const st = G.state;
  const box = document.getElementById('hand');
  if (!st) {
    box.innerHTML = '';
    const tp0 = document.getElementById('tapPreview');
    if (tp0) { tp0.classList.remove('on'); tp0.innerHTML = ''; }
    renderPiles();
    return;
  }
  // 手机上重绘手牌不能把手牌横滑位置弹回最左：每出一张牌都要 render()，
  // 一弹回去玩家就得重新滑一遍找剩下的牌。
  const keepScrollL = box.scrollLeft;
  const onlyFoe = loneEnemy();
  box.innerHTML = st.hand.map((c, i) => {
    const def = data.cards.get(c.defId);
    const cost = computeCost(data, c, st);
    const pp = st.pendingPick;
    const picking = !!pp;
    const anyDiscard = !!(pp && pp.anyDiscard !== undefined);
    const playable = !picking && !G.busy && (cost === -1 || st.energy >= cost) && !def.unplayable
      && !(getStatus(st.player, 'entangle') > 0 && def.type === 'attack');
    const typeZh = cardTypeLabel(def);
    const canPick = picking && (anyDiscard
      ? !def.flags?.cannot_discard
      : ((pp.exhaust > 0 && !def.flags?.cannot_exhaust) ||
        (pp.discard > 0 && !def.flags?.cannot_discard)));
    const cls = picking
      ? (canPick ? 'pickable' : 'no')
      : (playable ? '' : 'no');
    return `<div class="card ${cls}${rarityClass(c.defId)}${c.upgraded ? ' up' : ''} ${G.sel && G.sel.uid === c.uid ? 'sel' : ''}" data-i="${i}">
      <div class="cost${costBadgeClass(cost, def, c.upgraded)}">${cost === -1 ? 'X' : cost}</div>
      <div class="cn">${cardNameHtml(c.defId, c.upgraded)}</div>
      <div class="ct">${typeZh}</div>
      <div class="cd">${liveDescHtml(c, onlyFoe)}</div>
      ${enchantBadgeOf(c)}${innateBadgeOf(c)}
      ${minionStats(c.defId, c.upgraded)}
    </div>`;
  }).join('');
  if (keepScrollL && box.scrollLeft !== keepScrollL) box.scrollLeft = keepScrollL;
  // 「抽 N 弃 M」「消耗 N 张手牌」的待选提示条；
  // 手机上还兼作「选中了一张不需要瞄准的牌，点这里打出」的按钮（m07481）。
  const bar = document.getElementById('pickBar');
  if (bar) {
    if (st.pendingPick && st.pendingPick.anyDiscard !== undefined) {
      // 赌博筹码：弃任意张，弃几张抽几张；点「完成」结算
      bar.classList.add('on');
      bar.innerHTML = `赌博筹码：可弃任意张（已弃 <b>${st.pendingPick.drawAfter || 0}</b> 张，弃几张抽几张）
        <button class="primary" id="btnFinishDiscard">完成</button>`;
      const fb = document.getElementById('btnFinishDiscard');
      if (fb) fb.onclick = () => {
        const obs = recBattleObs(G.state);
        const discardedCount = G.state.pendingPick?.drawAfter || 0;
        finishAnyDiscard(data, G.state, G.rng);
        recStep('finish_any_discard', { discardedCount, obs, delta: recBattleDelta(G.state) });
        render();
      };
    } else if (st.pendingPick) {
      const parts = [];
      if (st.pendingPick.exhaust > 0) parts.push(`消耗 <b>${st.pendingPick.exhaust}</b> 张`);
      if (st.pendingPick.discard > 0) parts.push(`弃掉 <b>${st.pendingPick.discard}</b> 张`);
      bar.classList.add('on');
      bar.innerHTML = `请点击要处理的牌 · 还需${parts.join('、')}`;
    } else if (touchMode() && G.sel && !tapNeedsTarget()) {
      bar.classList.add('on');
      bar.innerHTML = `<span style="font-size:13.5px">已选中「${cardName(G.sel.defId, G.sel.upgraded)}」</span>
        <button class="primary" id="btnTapPlay">打出</button>
        <button id="btnTapCancel">取消</button>`;
      const play = document.getElementById('btnTapPlay');
      const cancel = document.getElementById('btnTapCancel');
      if (play) play.onclick = () => { const c = G.sel; G.sel = null; doPlay(c, isSingleTarget(c) ? loneEnemy() : null); };
      if (cancel) cancel.onclick = () => { G.sel = null; render(); };
    } else if (touchMode() && G.sel) {
      // 需要瞄准的牌：只给一句提示，目标由敌人卡片自己高亮
      bar.classList.add('on');
      bar.innerHTML = `<span style="font-size:13.5px">点敌方目标打出「${cardName(G.sel.defId, G.sel.upgraded)}」</span>
        <button id="btnTapCancel">取消</button>`;
      const cancel = document.getElementById('btnTapCancel');
      if (cancel) cancel.onclick = () => { G.sel = null; render(); };
    } else if (touchMode() && G.atkMinion != null) {
      bar.classList.add('on');
      bar.innerHTML = `<span style="font-size:13.5px">点敌方目标，让这个随从攻击</span>
        <button id="btnTapCancel">取消</button>`;
      const cancel = document.getElementById('btnTapCancel');
      if (cancel) cancel.onclick = () => { G.atkMinion = null; render(); };
    } else {
      bar.classList.remove('on');
      bar.innerHTML = '';
    }
  }
  const tp = document.getElementById('tapPreview');
  if (tp) {
    if (touchMode() && G.sel) {
      const sdef = data.cards.get(G.sel.defId);
      const scost = computeCost(data, G.sel, st);
      const satk = sdef.type === 'minion' ? ((G.sel.upgraded && sdef.upgrade?.atk != null) ? sdef.upgrade.atk : sdef.atk) : null;
      const shp = sdef.type === 'minion' ? ((G.sel.upgraded && sdef.upgrade?.hp != null) ? sdef.upgrade.hp : sdef.hp) : null;
      tp.classList.add('on');
      tp.innerHTML = `<div class="tpHead"><span class="tpCost">${scost === -1 ? 'X' : scost}</span>`
        + `<span>${cardName(G.sel.defId, G.sel.upgraded)}</span>`
        + `<span class="tpType">${cardTypeLabel(sdef)}</span></div>`
        + `<div class="tpDesc">${liveDescHtml(G.sel, onlyFoe)}</div>`
        + (sdef.type === 'minion' ? `<div class="tpStats">⚔ ${satk} · ♥ ${shp}</div>` : '');
    } else {
      tp.classList.remove('on');
      tp.innerHTML = '';
    }
  }
  // 按可用宽度自适应重叠：保证始终居中、不换行、多牌时从中间向两侧铺开。
  // 窄屏（手机）例外：那里手牌区是**横向滚动**的，重叠只会把牌压成一条缝，
  // 所以手机上直接不重叠，让玩家左右滑动手牌。
  const n = st.hand.length;
  const narrow = window.matchMedia('(max-width: 820px)').matches;
  const CARD_W = narrow ? 118 : 160, GAP = narrow ? 8 : 9;
  const avail = box.clientWidth || box.getBoundingClientRect().width || 0;
  let ovh = 0;
  if (!narrow && n > 1 && avail > 0) {
    const need = n * CARD_W + (n - 1) * GAP;
    if (need > avail) ovh = -Math.min(CARD_W * 0.5, Math.ceil((need - avail) / (2 * (n - 1))));
  }
  box.style.setProperty('--ovh', ovh + 'px');
  // 出牌交互：**只有拖动**（攻击拖到敌人、技能/能力/随从向上拖，只剩一个敌人时攻击牌也向上拖）
  box.querySelectorAll('.card').forEach((el) => {
    const i = Number(el.dataset.i);
    el.onpointerdown = (ev) => { if (ev.button === undefined || ev.button === 0) startDrag(ev, i, el); };
    el.onpointermove = (ev) => moveDrag(ev, handKey(i));
    el.onpointerup = (ev) => endDrag(ev, handKey(i));
    el.onpointercancel = () => cancelDrag();
    // 点击只在「弃 N / 消耗 N」待选时有用 —— 那一步是挑牌，不是释放
    // 点击只在两种情况有用：①「弃 N / 消耗 N」待选时挑牌 ②手机上选中这张牌（m07481）
    el.onclick = () => {
      if (suppressTap) { suppressTap = 0; return; }   // 刚滑过手牌，这一下 click 不算点选
      if (G.state && G.state.pendingPick) { onHandPick(i); return; }
      if (touchMode()) onCardTap(i);
    };
  });
  renderPiles();
}

function renderPiles() {
  const st = G.state;
  document.getElementById('pDraw').textContent = st ? st.drawPile.length : 0;
  document.getElementById('pDisc').textContent = st ? st.discardPile.length : 0;
  document.getElementById('pExh').textContent = st ? st.exhaustPile.length : 0;
  document.getElementById('btnEnd').disabled = !st || G.busy;
  document.querySelectorAll('.pileBtn').forEach((b) => { b.disabled = !st; });
}

function render() {
  const bd = document.getElementById('board');
  if (bd && G.run) bd.dataset.cls = G.run.classId;
  document.body.dataset.cls = (G.state && G.run) ? G.run.classId : '';
  document.documentElement.dataset.cls = (G.state && G.run) ? G.run.classId : '';
  renderTop(); renderRelics(); renderEnemies(); renderPlayer(); renderHand(); renderPotions(); maybeShowCardChoose(); maybeShowPotionReplace();
}

/**
 * 战斗内「从候选牌里选 1 张加入手牌」（v41：工具箱 / 选择悖论）。
 * 用覆盖层承载：手牌区仍显示，但必须先在这里选完才能继续出牌/结束回合。
 */
function maybeShowCardChoose() {
  const st = G.state;
  if (!st || !st.pendingCardChoose) { G.chooseOpen = false; return; }
  if (G.chooseOpen) return;
  G.chooseOpen = true;
  const pool = st.pendingCardChoose.choices.filter((id) => data.cards.get(id));
  if (!pool.length) { st.pendingCardChoose = null; G.chooseOpen = false; return; }
  const up = !!st.pendingCardChoose.upgraded;
  const cards = pool.map((id, i) => {
    const def = data.cards.get(id);
    const cost = cardDisplayCost(def, up);
    return `<div class="card${rarityClass(id)}${up ? ' up' : ''}" data-i="${i}" style="cursor:pointer">
      <div class="cost${costBadgeClass(cost, def, up)}">${cost}</div>
      <div class="cn">${cardNameHtml(id, up)}</div>
      <div class="ct">${cardTypeLabel(def)}</div>
      <div class="cd">${up ? descHtmlUpDiff(id) : descHtml(id, false)}</div>${enchantBadgeOf(id)}${innateBadgeOf(up ? { defId: id, upgraded: true } : id)}${minionStats(id, up)}</div>`;
  }).join('');
  showOverlay(`<h2>选择一张牌</h2>
    <p>从 ${pool.length} 张候选中选 1 张加入手牌${up ? '（已升级）' : ''}${st.pendingCardChoose.free ? '（本场免费）' : ''}。</p>
    <div class="choiceRow" id="ovChoose">${cards}</div>`);
  document.querySelectorAll('#ovChoose .card').forEach((el) => {
    el.onclick = () => {
      const chosen = pool[Number(el.dataset.i)];
      const obs = recBattleObs(G.state);
      choosePendingCard(data, G.state, G.rng, chosen);
      recStep('choose_discover_card', { choices: [...pool], chosen, upgraded: up, obs, delta: recBattleDelta(G.state) });
      G.chooseOpen = false;
      hideOverlay();
      render();
    };
  });
}

/** 药水槽满时：让玩家选择替换哪一瓶，或放弃新药水（玩家反馈「满了应该给替换选项」） */
function maybeShowPotionReplace(onDone) {
  const run = G.run;
  if (!run || !run.pendingPotion || G.battle || G.potionReplaceOpen) return;
  G.potionReplaceOpen = true;
  const pending = run.pendingPotion;
  const full = (run.potions || []).length >= run.potionSlots;
  const done = () => {
    G.potionReplaceOpen = false;
    hideOverlay();
    renderTop();
    renderPotions();
    if (typeof onDone === 'function') onDone();
  };
  if (!full) {
    // v171：槽位未满 —— 遗物/事件给的药水需要玩家自己拾取（不再自动入袋）
    showOverlay(`<h2>拾取药水</h2>
      <p>「${potionName(pending.id)}」：${potionDesc(pending.id)}。</p>
      <p style="color:var(--fg3)">药水栏 ${(run.potions || []).length}/${run.potionSlots}，还有空位。</p>
      <div style="margin-top:14px;display:flex;gap:10px;justify-content:center">
        <button class="btn accent" id="ovPotionTake">拾取</button>
        <button id="ovPotionDrop">放弃</button>
      </div>`);
    document.getElementById('ovPotionTake').onclick = () => {
      const id = pending.id;
      recStep('potion_decision', { action: 'take', potionId: id });
      G.run.pendingPotion = null;
      addPotionById(data, G.run, id);
      done();
    };
    document.getElementById('ovPotionDrop').onclick = () => {
      recStep('potion_decision', { action: 'drop', potionId: pending.id });
      G.run.pendingPotion = null;
      G.run.lastPotion = null;
      done();
    };
    return;
  }
  const cur = (run.potions || []).map((id) =>
    `<button class="classBtn" data-id="${id}"><b>${potionName(id)}</b><span>${potionDesc(id)}</span></button>`).join('');
  showOverlay(`<h2>药水槽已满</h2>
    <p>获得新药水「${potionName(pending.id)}」：${potionDesc(pending.id)}。</p>
    <p style="color:var(--fg3)">选择要丢弃的旧药水（用新药水替换），或放弃这瓶新药水。</p>
    <div class="classRow" id="ovPotionReplace">${cur}</div>
    <div style="margin-top:14px"><button id="ovPotionDrop">放弃新药水</button></div>`);
  document.querySelectorAll('#ovPotionReplace .classBtn').forEach((el) => {
    el.onclick = () => {
      recStep('potion_decision', { action: 'replace', potionId: pending.id, replacedId: el.dataset.id });
      resolvePotionReplace(data, G.run, el.dataset.id);
      done();
    };
  });
  document.getElementById('ovPotionDrop').onclick = () => {
    recStep('potion_decision', { action: 'drop', potionId: pending.id });
    resolvePotionReplace(data, G.run, null);
    done();
  };
}

/** 遗物条：顶栏下方常驻，鼠标悬停显示说明 */
// 无原画图标的遗物（国服起始遗物 / + 版 / 素材仓库未收录）用 emoji 兜底
const RELIC_EMOJI = {
  basic_sword_manual: '🗡️', basic_talisman_pouch: '🎴', basic_alchemy_cauldron: '⚗️',
  basic_body_mirror: '🪞', basic_demon_seal: '🩸',
  relic_sword_manual_plus: '🗡️', relic_talisman_pouch_plus: '🎴', relic_alchemy_cauldron_plus: '⚗️',
  relic_body_mirror_plus: '🪞', relic_demon_seal_plus: '🩸',
  relic_fishing_rod: '🎣', relic_hefty_tablet: '🪨', relic_kaleidoscope: '🔮',
  relic_neows_sacrifice: '💀', relic_neows_talisman: '🧿', relic_neows_bones: '🎲',
  relic_phial_holster: '🧪', relic_silken_tress: '🎀', relic_winged_boots: '👢',
};
// 遗物图标标记：原画 > emoji > 名字
// 药水图标（v172）：20 种药水各配一个符号，按稀有度配色圆底；名字/描述走悬浮提示
const POTION_ICON = {
  potion_heal_small: '🌸', potion_strength: '☀️', potion_dexterity: '🍃', potion_block: '🛡️',
  potion_energy: '⚡', potion_draw: '📜', potion_fire: '🔥', potion_poison: '☠️',
  potion_heal_big: '🏵️', potion_strength_big: '🐉', potion_weak: '💨', potion_vulnerable: '🔻',
  potion_thorns: '🌵', potion_regen: '🌱', potion_fruit_juice: '🍑', potion_aggression: '🩸',
  potion_thunder: '🌩️', potion_fairy: '🧿', potion_stone_skin: '🪨', potion_ambergris: '🫧',
  // v178 新增官方药水（暂无原画时用符号兜底）
  potion_attack_potion: '⚔️', potion_skill_potion: '📘', potion_power_potion: '🌟', potion_colorless_potion: '⚪',
  potion_rock: '🪨', potion_flex: '💪', potion_speed: '🌀',
  potion_blessing_forge: '🔨', potion_heart_iron: '🛡️', potion_stable_serum: '🧪',
  potion_radiant_tincture: '✨', potion_clarity: '💧', potion_beetle_juice: '🪲', potion_foul: '🤢',
  potion_fortifier: '🧱', potion_bottled_potential: '🍶', potion_distilled_chaos: '🌪️',
  potion_ghost_jar: '👻', potion_lucky_tonic: '🍀', potion_ship_bottle: '⛵',
  potion_snecko_oil: '🐍', potion_mazaleth: '🕯️', potion_orobic_acid: '🧫',
};
function potionIcon(id, cls) {
  const def = data.potions.get(id);
  const rar = def?.rarity ?? 'common';
  const img = data.potionIcons && data.potionIcons[id];
  const sym = POTION_ICON[id] ?? '💧';
  const tip = `${potionName(id)}｜${potionDesc(id)}`;
  const inner = img ? `<img class="piImg" src="${img}" alt="">` : sym;
  return `<span class="potionIcon r-${rar}${img ? ' hasImg' : ''}${cls ? ' ' + cls : ''}" data-tip="${tip.replace(/"/g, '&quot;')}">${inner}</span>`;
}
function relicMark(id, cls) {
  const icon = (data.relicIcons && data.relicIcons[id]) || '';
  if (icon) return `<img class="ri${cls ? ' ' + cls : ''}" src="${icon}" alt="">`;
  const emo = RELIC_EMOJI[id];
  if (emo) return `<span class="remoji${cls ? ' ' + cls : ''}">${emo}</span>`;
  return `<span class="rname${cls ? ' ' + cls : ''}">${relicName(id)}</span>`;
}
function renderRelics() {
  const run = G.run;
  const box = document.getElementById('relicBar');
  if (!run) { box.innerHTML = '<span style="color:var(--fg3);font-size:13.5px">无</span>'; return; }
  // 玩家 m06381：「卡组就只放卡，遗物还是在上面浮动鼠标看就行」——
  // 卡组面板里不再列遗物，所以这条悬停提示成了查看遗物效果的唯一入口，
  // 换成自绘的浮动提示（原生 title 延迟约 1 秒、不能换行也不能排版）。
  box.innerHTML = run.relics.map((id) => {
    const d = relicDesc(id);
    const body = d && !d.startsWith('relic.') ? d : '';
    // v156：有次数概念的遗物在图标右下角显示剩余次数（羽翼之靴 3 次无视路线）
    let badge = '';
    if (id === 'relic_winged_boots') {
      const left = (run.flags && run.flags.wingedBoots) || 0;
      if (left > 0) badge = `<i class="relicN">${left}</i>`;
    }
    return `<span class="relicChip hasIcon" data-tip="<b>${relicName(id)}</b>${body || '（无说明）'}">` + relicMark(id) + badge + '</span>';
  }).join('') || '<span style="color:var(--fg3);font-size:13.5px">无</span>';
}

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
    const usable = !!def && def.out_of_combat === true && !G.busy;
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
    flash('已丢弃药水');
    hideOverlay();
    render();
  };
  document.getElementById('ovDropNo').onclick = () => { hideOverlay(); render(); };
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
  recStep('use_potion', {
    potionId: id,
    targetIdx,
    targetId: target ? target.defId : null,
    obs,
    delta: recBattleDelta(st),
  });
  render();
  showFx(before);
  if (isOver(st)) setTimeout(onBattleEnd, 300);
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

function banner(text) {
  const b = document.getElementById('turnBanner');
  if (!b) return;
  b.textContent = text;
  b.classList.remove('on');
  void b.offsetWidth;
  b.classList.add('on');
}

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
  if (r === 'exhaust' || r === 'discard') {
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
  const cost = computeCost(data, card, st);
  if (cost !== -1 && st.energy < cost) { flash('法力不够'); return; }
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
  const cost = computeCost(data, card, st);
  if (cost !== -1 && st.energy < cost) return;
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

function cancelDrag() {
  hideAim();
  if (!DRAG) return;
  const d = DRAG;
  DRAG = null;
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
  if (G.atkMinion != null) { doMinionAttack(G.atkMinion, target); return; }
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
  if (isOver(st)) setTimeout(onBattleEnd, 300);
}

function endTurn() {
  const st = G.state;
  if (!st || G.busy || isOver(st)) return;
  recStep('end_turn', {
    remainingEnergy: st.energy,
    unplayedHand: st.hand.map((c) => c.defId + (c.upgraded ? '+' : '')),
    obs: recBattleObs(st),
  });
  SFX.play('turn');
  G.busy = true; G.sel = null;
  render();
  // 第一段：玩家回合结束时的自身结算（DoT、格挡清零）
  const before = snap();
  endPlayerTurn(data, st, G.rng, tracker);
  G.busy = false;
  render();
  showFx(before);
  if (isOver(st)) { setTimeout(onBattleEnd, 300); return; }
  // 第二段：留出一拍让"敌人回合"看得见，再结算敌方行动
  G.busy = true;
  render();
  banner('敌人回合 ⚔');
  setTimeout(() => {
    const b2 = snap();
    enemyTurn(data, st, G.rng, tracker);
    if (!isOver(st)) endOfRound(data, st, G.rng, tracker);
    G.busy = false;
    render();
    // 玩家反馈：敌人被荆棘反杀后不该再走一轮回合流程 —— 直接进结算，不再播放受击特效
    if (isOver(st)) { setTimeout(onBattleEnd, 300); return; }
    showFx(b2, { absorb: true });
  }, 520);
}

function onBattleEnd() {
  const st = G.state;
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
    document.getElementById('ovBackTest').onclick = () => { G.testMode = false; hideOverlay(); showTestSetup(); };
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
  // 炼制药水：战斗内获得的药水回写背包（槽满则挂起替换）
  for (const pid of st.potionsGranted || []) {
    if (G.run.potions.length < G.run.potionSlots) G.run.potions.push(pid);
    else if (!G.run.pendingPotion) G.run.pendingPotion = { id: pid };
  }
  // v69：事件战斗 → 结算胜负并回到事件结果
  if (G.run.pendingEventBattle) {
    const victory = st.phase === 'victory';
    const text = resolveEventBattle(data, G.run, G.rng, victory);
    G.state = null;
    render();
    if (!victory) { showDefeat(); return; }
    showOverlay(`<h2>事件战斗 · 胜利</h2><p>${text}</p>
      <p style="color:var(--fg3)">战斗结果已结算，继续前进。</p>
      <button class="primary" id="ovNext">继续</button>`);
    document.getElementById('ovNext').onclick = () => afterNode();
    return;
  }
  finishBattle(data, G.run, G.rng, st.phase === 'victory', st.player.hp, st.gold);
  G.state = null;
  render();
  if (G.run.phase === 'defeat') { showDefeat(); return; }
  step();
}

