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
    G.state = createBattle(data, { classId: run.classId, enemyIds, seed: G.rng.int(1, 1e9), rng: G.rng, ascension: effectiveRunMods(run), reviveAllowed: !run.reviveUsed });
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
  // 先设真实 maxHp 再裁 hp（修复加过血上限后每回进战被默认 90 上限砍掉）
  G.state.player.maxHp = run.maxHp;
  G.state.player.hp = Math.min(run.hp, run.maxHp);
  G.state.potions = [...(run.potions || [])];
  G.state.potionsAutoUsed = [];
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
  // 古茶具套装 / 无礼之茶 / 骨茶 / 壶铃 / 诅咒水壶 / 南瓜蜡烛：run 层一次性战斗效果
  var rf = run.flags || {};
  G.state.__afterRest = !!rf.restedLastNode;
  G.state.__run = {
    afterRest: !!rf.restedLastNode,
    teaDiscourtesy: !!rf.teaDiscourtesy,
    boneTea: !!rf.boneTea,
    giryaStrength: Number(rf.giryaStrength || 0),
    eliteBuffStrength: Number(rf.eliteBuffStrength || 0),
    pumpkinExpired: !!rf.pumpkinExpired,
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
  if (run.endless) applyEndlessEnemyAffixes(G.state, run.endlessLoop || 1);
  G.sel = null; G.atkMinion = null; G.potionSel = null; G.busy = false;
  if (typeof resetDragState === 'function') resetDragState();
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
  const bgKind = kind === 'boss' ? 'boss' : kind === 'elite' ? 'elite' : 'normal';
  document.body.dataset.battleBg = `act${Math.max(1, Math.min(3, Number(run.act || 1)))}-${bgKind}`;
  banner(kind === 'boss' ? 'BOSS 战' : kind === 'elite' ? '精英战' : '战斗开始');
}

function renderTop() {
  const run = G.run;
  if (!run) return;
  // 玩家（m01145）：战斗左上角只留金币、难度、生命
  // 战斗中 run.hp 还是进战斗前的值，必须读战场上的实时生命，否则顶栏一直不动
  const hp = G.state ? G.state.player.hp : run.hp;
  const maxHp = G.state ? G.state.player.maxHp : run.maxHp;
  const gold = G.state ? (G.state.gold ?? run.gold) : run.gold;
  document.getElementById('tGold').innerHTML = `${STAT_SVG.gold}<b>${gold}</b>`;
  const ascLv = run.ascension ?? 0;
  document.getElementById('tAsc').innerHTML = run.endless
    ? `${STAT_SVG.asc}<b class="endlessBadge">♾ 无尽 ${run.endlessLoop || 1} 轮</b>`
    : `${STAT_SVG.asc}<b style="color:${ascLv > 0 ? 'var(--accent)' : 'var(--fg2)'}">${ascLv > 0 ? 'N' + ascLv : '基准'}</b>`;
  document.getElementById('tHp').innerHTML = `${STAT_SVG.hp}<b>${hp}/${maxHp}</b>`;
  // 顶栏进度带：明确层数与当前行数（桌面端隐藏无说明小方块，保留进度胶囊）
  const map = run.maps[run.act - 1];
  const curFloor = Math.min((run.nodeIndex ?? 0) + 1, NODES_PER_ACT);
  const floorLabel = run.endless
    ? `第 ${run.endlessLoop || 1} 轮 · 第 ${run.act} 层 · ${curFloor}/${NODES_PER_ACT}`
    : `第 ${run.act} 层 · ${curFloor}/${NODES_PER_ACT}`;
  const floorBadge = `<span class="floorBadge" title="${escapeHtml(runActTitle(run))}">${floorLabel}</span>`;
  document.getElementById('track').innerHTML = floorBadge + (map ? map.rows.slice(0, NODES_PER_ACT) : []).map((_row, r) => {
    const picked = run.path.find((p) => p.act === run.act && p.row === r);
    if (picked) return `<div class="nd done" title="第 ${r + 1} 行：${NODE_LABEL[picked.type]}">${NODE_ICON[picked.type]}</div>`;
    if (r === run.nodeIndex) return `<div class="nd cur" title="第 ${r + 1} 行：待选择">?</div>`;
    return `<div class="nd" title="第 ${r + 1} 行">·</div>`;
  }).join('');
  const battleRaceBar = document.getElementById('battleRaceBar');
  if (battleRaceBar) {
    if (G.state && G.state.raceCounts) {
      battleRaceBar.innerHTML = renderRaceSynergyFromCounts(G.state.raceCounts, true);
    } else {
      battleRaceBar.innerHTML = renderRaceSynergyHtml(run.deck || [], true);
    }
  }
}

function chipHtml(holder) {
  if (!holder.statuses || holder.statuses.size === 0) return '';
  const out = [];
  for (const [id, n] of holder.statuses) {
    if (n === 0 || (n < 0 && id !== 'strength' && id !== 'dexterity')) continue;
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
  if (!st) { box.innerHTML = ''; return; }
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
    const isStunned = getStatus(e, 'stun') > 0;
    if (isStunned) {
      intentTxt = '💫 眩晕（跳过行动）';
    } else if (move) {
      const parts = [moveName(e.defId, move.id)];
      if (move.damage) {
        const mods = st.mods || {};
        const dmgPct = ((def.kind === 'boss' ? mods.boss_dmg : def.kind === 'elite' ? mods.elite_dmg : mods.enemy_dmg) ?? 0) * 100;
        let shown = move.damage;
        if (typeof computeAttackDamage === 'function') {
          try {
            shown = computeAttackDamage({ data, attacker: e, defender: st.player, base: move.damage, difficultyPct: dmgPct, relics: st.relics, state: st });
          } catch (err) {
            shown = move.damage + getStatus(e, 'strength');
          }
        }
        parts.push(`⚔ ${shown}${move.times ? '×' + move.times : ''}${move.ignore_block ? '（无视格挡）' : ''}`);
      }
      if (move.block) parts.push(`🛡 ${move.block}`);
      intentTxt = parts.join(' ');
      intentFx = moveFx(e.defId, move.id);
    }
    return `<div class="enemy kind-${def.kind || 'normal'} ${e.hp <= 0 ? 'dead' : ''} ${canTarget ? 'targetable' : ''}" data-i="${i}">
      <div class="eIntentBox">
        <div class="eIntent ${move ? move.intent : ''}">下回合：${intentTxt}</div>
        ${intentFx ? `<div class="eIntentFx">✦ ${intentFx}</div>` : ''}
      </div>
      ${enemySpriteHtml(e.defId)}
      <div class="eAvWrap">
        <div class="eAvatar">${enemyAvatar(e.defId)}</div>
        <div class="hpOrb" style="--pct:${Math.round(pct)}%"><span>${Math.max(0, e.hp)}</span></div>
        ${e.block > 0 ? `<div class="blk">🛡 ${e.block}</div>` : ''}
      </div>
      <div class="stHpBar">
        <i style="width:${Math.round(pct)}%"></i>
        <span>${Math.max(0, e.hp)} / ${e.maxHp}</span>
        ${e.block > 0 ? `<b class="stBlk">${e.block}</b>` : ''}
      </div>
      <div class="enm"><span>${enemyName(e.defId)}</span>
        <span class="kind ${def.kind}">${def.kind === 'boss' ? 'BOSS' : def.kind === 'elite' ? '精英' : '普通'}</span></div>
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
    const manaRow0 = document.getElementById('manaRow');
    if (manaRow0) manaRow0.innerHTML = '';
    return;
  }
  const p = st.player;
  const pct = Math.max(0, (p.hp / p.maxHp) * 100);
  const clsZh = CLASSES.find((c) => c.id === G.run.classId).zh;
  const energyUpper = st.energyMax + (p.statuses.get('energy_cap_up') || 0);
  const pips = Array.from({ length: Math.max(energyUpper, st.energy) }, (_, i) => `<i class="${i < st.energy ? 'on' : ''}${i >= energyUpper ? ' extra' : ''}"></i>`).join('');
  box.classList.add('pveFight');
  box.innerHTML = `${heroSpriteHtml(G.run.classId)}
    <div class="eAvWrap">
      <div class="eAvatar me">${classAvatar(G.run.classId)}</div>
      <div class="hpOrb" style="--pct:${Math.round(pct)}%"><span>${p.hp}</span></div>
      ${p.block > 0 ? `<div class="blk">🛡 ${p.block}</div>` : ''}
    </div>
    <div class="stHpBar heroBar">
      <i style="width:${Math.round(pct)}%"></i>
      <span>${p.hp} / ${p.maxHp}</span>
      ${p.block > 0 ? `<b class="stBlk">${p.block}</b>` : ''}
    </div>
    <div class="heroNameTag">${clsZh}</div>
    <div class="chips">${chipHtml(p)}</div>`;
  const manaRow = document.getElementById('manaRow');
  const isFullMana = st.energy >= energyUpper;
  if (manaRow) manaRow.innerHTML = `<div class="mOrb" data-full="${isFullMana ? '1' : '0'}" title="真元 ${st.energy}/${energyUpper}"><i class="mTaiji" aria-hidden="true"></i><b>${st.energy}</b><span>/${energyUpper}</span></div><div class="manaPips">${pips}</div>`;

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
    const liveAtk = Math.max(0, s.atk + getStatus(s, 'strength') + getStatus(st.player, 'summon_boost'));
    const baseHp = def && def.hp != null ? def.hp : s.maxHp;
    const atkCls = liveAtk > baseAtk ? ' buffed' : '';
    const hpCls = s.hp < s.maxHp ? ' hurt' : (s.maxHp > baseHp ? ' buffed' : '');
    const iconData = data.minionIcons && data.minionIcons[s.defId];
    const fig = iconData ? `<img src="${iconData}" loading="lazy" decoding="async" draggable="false" alt="">` : (MINION_FIG[s.defId] || raceIconOf(s.race || def?.race));
    const kb = minionKeywordBadges(s, def, st.raceCounts);
    const tip = `<b>${nm}</b>（${liveAtk}攻 / ${s.hp}/${s.maxHp}血${kb.kwTags.length ? ' · ' + kb.kwTags.join(' / ') : ''}）${def ? def.zh_desc : ''}`.replace(/"/g, '&quot;');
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
      <div class="ustats"><span class="uatk${atkCls}">${liveAtk}</span><span class="uhp${hpCls}">${s.hp}</span></div>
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
    const cost = effectiveCardCost(c, st);
    const pp = st.pendingPick;
    const picking = !!pp;
    const anyDiscard = !!(pp && pp.anyDiscard !== undefined);
    const playable = !picking && !G.busy && (cost === -1 || st.energy >= cost) && !def.unplayable
      && !(getStatus(st.player, 'entangle') > 0 && def.type === 'attack');
    const typeZh = cardTypeLabel(def);
    const canPick = picking && (anyDiscard
      ? !def.flags?.cannot_discard
      : ((pp.exhaust > 0 && !def.flags?.cannot_exhaust) ||
        (pp.discard > 0 && !def.flags?.cannot_discard) ||
        ((pp.returnTop ?? 0) > 0)));
    const cls = picking
      ? (canPick ? 'pickable' : 'no')
      : (playable ? '' : 'no');
    return `<div class="card ${cls}${rarityClass(c.defId)}${cardNoDescClass(c.defId, c.upgraded)}${c.upgraded ? ' up' : ''} ${G.sel && G.sel.uid === c.uid ? 'sel' : ''}" data-i="${i}"${cardArtStyle(c.defId)}>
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
      if ((st.pendingPick.returnTop ?? 0) > 0) parts.push(`放回抽牌堆顶 <b>${st.pendingPick.returnTop}</b> 张`);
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
  const measuredW = !narrow ? (box.querySelector('.card')?.offsetWidth || 168) : 118;
  const CARD_W = measuredW, GAP = narrow ? 8 : 9;
  const avail = box.clientWidth || box.getBoundingClientRect().width || 0;
  const innerAvail = Math.max(200, avail - 16);
  let ovh = 0;
  if (!narrow && n > 1 && innerAvail > 0) {
    const need = n * CARD_W + (n - 1) * GAP;
    if (need > innerAvail) {
      const needMargin = Math.ceil((need - innerAvail) / (2 * (n - 1)));
      ovh = -Math.min(Math.round(CARD_W * 0.56), needMargin);
    }
  }
  box.style.setProperty('--ovh', ovh + 'px');
  const cardEls = box.querySelectorAll('.card');
  // 出牌交互：**只有拖动**（攻击拖到敌人、技能/能力/随从向上拖，只剩一个敌人时攻击牌也向上拖）
  cardEls.forEach((el) => {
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
  document.getElementById('btnEnd').disabled = !st || G.busy || !!st.pendingPick || !!st.pendingCardChoose;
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
  if (!run || !run.pendingPotion || G.state || G.potionReplaceOpen) return;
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
    G.potionReplaceOpen = true;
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
  G.potionReplaceOpen = true;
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

