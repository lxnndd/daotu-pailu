// ─────────── 宝箱 ───────────
function showTreasure() {
  const run = G.run;
  if ((run.pendingRelicShow || []).length) {
    showPendingRelics(() => { G.run.lastUpgraded = []; afterNode(); }, '宝箱奇获');
    return;
  }
  const last = run.log.filter((l) => l.startsWith('宝箱') || l.startsWith('白银熔炉：第一个宝箱')).slice(-1)[0] ?? '';
  const gotGold = last.includes('金币');
  showOverlay(`<div class="rgHead"><span class="rgTag">宝箱</span></div>
    <div class="relicBig r-rare rare">
      <div class="rbName">${gotGold ? '金光闪闪' : '空空如也'}</div>
      <div class="rbDesc">${escapeHtml(last || '你撬开一只落满灰尘的箱子，里面什么也没有。')}</div>
    </div>
    ${upgradedNoteHtml()}
    <div class="rgFoot"><button class="rwBtn gold" id="ovNext">继续前进</button></div>`);
  document.getElementById('ovBox').classList.add('relicGainMode');
  document.getElementById('ovNext').onclick = () => { G.run.lastUpgraded = []; afterNode(); };
}

/**
 * 「获得遗物」的放大确认面板。
 * 玩家反馈「获得一个新物品，最好有个放大的弹窗让玩家明确知道得到了什么」——
 * 原来顶栏只多一个小 chip、日志里写一行，绝大多数人根本不会注意到。
 * 所以这里用一张大牌把名字、稀有度和效果完整摊开，玩家点「收下」才继续。
 */
/** v70：把队列里的「获得遗物」依次弹完（巨大扭蛋一次给多件时逐个弹） */
function showPendingRelics(next, customTag) {
  const q = (G.run && G.run.pendingRelicShow) ? G.run.pendingRelicShow : [];
  if (!q.length) {
    G.run.lastRelic = null;
    if (G.run) G.run.pendingRelicShowMeta = [];
    next();
    return;
  }
  const id = q.shift();
  const mq = (G.run && G.run.pendingRelicShowMeta) ? G.run.pendingRelicShowMeta : [];
  let meta = null;
  if (mq.length) {
    const mi = mq.findIndex((m) => m && m.id === id);
    if (mi >= 0) meta = mq.splice(mi, 1)[0];
  }
  G.run.lastRelic = null;
  showRelicGained(id, () => showPendingRelics(next, customTag), meta, customTag);
}

const RELIC_RARITY_ZH = { starter: '初始', relic: '遗物', basic: '初始', common: '普通', uncommon: '罕见', rare: '稀有', boss: 'Boss', shop: '商店', event: '事件', ancient: '先古', special: '特殊' };
// v78：附魔标志（锋利/伶俐/迅捷/华彩/重放）—— 卡面右下角显示，战斗中读卡牌实例、卡组读 run.enchants
const ENCHANT_ZH = { sharp: '锋利', nimble: '伶俐', swift: '迅捷', glam: '华彩', replay: '重放', slither: '蛇行', perfect_fit: '完美契合', vigorous: '活力', steady: '稳定' };
/** v80：固有（Innate）标签 —— 战斗开始时必定在起始手牌中 */
function innateBadgeOf(cardOrId) {
  let innate = false;
  if (cardOrId && typeof cardOrId === 'object') {
    const d = data.cards.get(cardOrId.defId);
    const kws = d ? (cardOrId.upgraded ? (d.upgrade?.keywords ?? d.keywords) : d.keywords) : null;
    innate = Array.isArray(kws) && kws.includes('innate');
  } else if (typeof cardOrId === 'string') {
    const d = data.cards.get(cardOrId);
    innate = !!d && Array.isArray(d.keywords) && d.keywords.includes('innate');
  }
  return innate ? '<div class="enchBadge"><span class="eb e-innate">固有</span></div>' : '';
}
function enchantBadgeOf(cardOrId, allowRunLookup = false) {
  let list = [];
  if (cardOrId && typeof cardOrId === 'object') {
    if (cardOrId.enchant) list = [cardOrId.enchant];
  } else if (allowRunLookup && typeof cardOrId === 'string') {
    const all = (G.run && G.run.enchants) ? G.run.enchants : [];
    list = all.filter((e) => e.id === cardOrId);
  }
  if (!list.length) return '';
  const inst = (cardOrId && typeof cardOrId === 'object') ? cardOrId : null;
  return '<div class="enchBadge">' + list.map((e) => {
    const used = e.type === 'glam' && inst && inst.glamUsed;
    return '<span class="eb e-' + e.type + (used ? ' used' : '') + '">'
      + (ENCHANT_ZH[e.type] || e.type) + (e.value > 1 ? ' ' + e.value : '') + (used ? '（已用）' : '') + '</span>';
  }).join('') + '</div>';
}
/** v85：「变化卡牌」结果明细（事件/遗物大量使用 transform，之前玩家看不到发生了什么） */
function transformedHtml(listOverride) {
  const list = listOverride ?? ((G.run && G.run.lastTransformed) || []);
  if (!list.length) return '';
  return '<div class="transBox">'
    + '<div class="transTitle">变化结果</div>'
    + '<div class="transRows">'
    + list.map((t) => `<div class="transRow">${renderPreviewCardHtml(t.from, false)}<span class="transArrow">→</span>${renderPreviewCardHtml(t.to, false)}</div>`).join('')
    + '</div></div>';
}

function gainedCardsHtml(listOverride) {
  const list = listOverride ?? ((G.run && G.run.lastGainedCards) ? G.run.lastGainedCards : []);
  if (!list.length) return '';
  return `<div class="gainBox"><div class="gainTitle">同时获得卡牌</div><div class="gainCards">${list.map((id) => renderPreviewCardHtml(id, false)).join('')}</div></div>`;
}
function showRelicGained(id, next, meta, customTag) {
  const r = data.relics.get(id);
  if (!r) { (next ?? afterNode)(); return; }
  // 玩家反馈：「第一层打完一间后还是会弹出之前选的遗物」——
  // lastRelic 是「最近获得的遗物」，展示过就必须清掉；否则之后的事件/宝箱面板
  // 看到它非空，会再弹一次「获得遗物」（其实是开局选的那件）。
  G.run.lastRelic = null;
  // v76：显示官方品质（rarity_key），旧数据回退到 rarity
  const rar = r.rarity_key ?? r.rarity ?? 'common';
  const ups = meta ? (meta.upgraded || []) : (G.run.lastUpgraded || []);
  const trans = meta ? (meta.transformed || []) : (G.run.lastTransformed || []);
  const gained = meta ? (meta.gainedCards || []) : (G.run.lastGainedCards || []);
  const hasExtras = !!(ups.length || trans.length || gained.length);
  showOverlay(`<div class="rgHead"><span class="rgTag">${escapeHtml(customTag || '获得遗物')}</span></div>
    <div class="relicBig r-${rar} ${rar}">
      <div class="rbPedestal">${relicMark(id, 'big')}</div>
      <span class="rbRarity">${RELIC_RARITY_ZH[rar] ?? rar}</span>
      <div class="rbName">${escapeHtml(relicName(id))}</div>
      <div class="rbDesc">${escapeHtml(relicDesc(id) || '（无说明）')}</div>
    </div>
    ${upgradedNoteHtml(ups)}
    ${transformedHtml(trans)}
    ${gainedCardsHtml(gained)}
    <div class="rgFoot"><button class="rwBtn gold" id="ovNext">收下</button></div>`);
  const ob = document.getElementById('ovBox');
  ob.classList.add('relicGainMode');
  if (hasExtras) ob.classList.add('hasExtras');
  document.getElementById('ovNext').onclick = () => {
    if (!(G.run.pendingRelicShow || []).length) {
      G.run.lastUpgraded = [];
      G.run.lastGainedCards = null;
      G.run.lastTransformed = null;
    }
    (next ?? afterNode)();
  };
}

/**
 * 「拾取时升级卡牌」类遗物（残卷）的反馈条。
 * 玩家反馈「残卷捡起并没有升级两张」—— 除了效果本身是空壳，生效了也没有任何提示，
 * 所以这里必须把具体升了哪两张写出来。
 */
function upgradedNoteHtml(idsOverride) {
  const ids = (idsOverride ?? (G.run.lastUpgraded ?? [])).filter((id) => data.cards.get(id));
  if (!ids.length) return '';
  return `<p style="color:#86e0a4;font-size:14.5px;font-weight:600">随机升级了：${ids.map((id) => cardName(id, true)).join('、')}</p>`;
}

/** 万宝囊：拾取时挂起的金卡三选一 */function showRareChoice(onDone) {
  const done = onDone || afterNode;
  const run = G.run;
  const pool = (run.pendingRareChoice ?? []).filter((id) => data.cards.get(id));
  if (!pool.length) { done(); return; }
  const cards = pool.map((id, i) => {
    const def = data.cards.get(id);
    const cost = cardDisplayCost(def, false);
    return `<div class="card${rarityClass(id)}${cardNoDescClass(id, false)}" data-i="${i}" style="cursor:pointer"${cardArtStyle(id).replace(' style="', ' data-art-pending="')}>`.replace(/ style="cursor:pointer" data-art-pending="([^"]+)"/, ` style="cursor:pointer;$1"`) + `
      <div class="cost${costBadgeClass(cost, def, false)}">${cost}</div>
      <div class="cn">${cardName(id)}</div>
      <div class="ct">${cardTypeLabel(def)}</div>
      <div class="cd">${descHtml(id, false)}</div>${enchantBadgeOf(id)}${innateBadgeOf(id)}${minionStats(id, false)}</div>`;
  }).join('');
  showOverlay(`<h2>万宝囊</h2>
    <p>锦囊里掉出 ${pool.length} 张金卡，你只能取走一张。</p>
    <div class="choiceRow" id="ovRare">${cards}</div>`);
  document.querySelectorAll('#ovRare .card').forEach((el) => {
    el.onclick = () => {
      const id = G.run.pendingRareChoice[Number(el.dataset.i)];
      recStep('pick_rare_card', { choices: [...pool], chosen: id });
      hideOverlay(); takeRareChoice(data, G.run, id); done();
    };
  });
}

/**
 * 挂起式卡牌奖励（v38）：星系仪 5 次 / 玻璃眼 2 普 2 罕 1 稀 / 失物盒 1 次 / 铅制镇纸 2 选 1。
 * 从第一组候选里选 1 张加入牌组，再把队列推进到下一组。
 */
/** 卷轴箱：N 包卡牌，选一包整包拿走（v154） */function showPackChoice(onDone) {
  const done = onDone || afterNode;
  const run = G.run;
  const pk = run.pendingPacks;
  if (!pk || !pk.packs.length) { run.pendingPacks = null; done(); return; }
  const col = (pack, idx) => `<div class="packCol" data-pk="${idx}">
      <div class="packTitle">卡牌包 ${String.fromCharCode(65 + idx)}</div>
      <div class="packCards">${pack.map((id) => {
        const def = data.cards.get(id);
        const cost = cardDisplayCost(def, false);
        return `<div class="card${rarityClass(id)}${cardNoDescClass(id, false)}"${cardArtStyle(id)}>
          <div class="cost${costBadgeClass(cost, def, false)}">${cost}</div>
          <div class="cn">${cardName(id)}</div>
          <div class="ct">${cardTypeLabel(def)}</div>
          <div class="cd">${descHtml(id, false)}</div>${minionStats(id, false)}</div>`;
      }).join('')}</div>
    </div>`;
  showOverlay(`<h2>卷轴箱</h2>
    <p>两包卡牌，选一包 —— 整包 3 张一起带走。</p>
    <div class="packRow">${pk.packs.map(col).join('')}</div>`);
  document.querySelectorAll('#ovBox .packCol').forEach((el) => {
    el.onclick = () => {
      const pkIdx = Number(el.dataset.pk);
      recStep('pick_pack', { packs: pk.packs.map((p) => [...p]), chosenIdx: pkIdx });
      const got = takePackChoice(data, G.run, pkIdx);
      hideOverlay();
      renderTop();
      flash(`整包加入：${got.map((id) => cardName(id)).join('、')}`);
      done();
    };
  });
}

function showCardRewardPick(onDone) {
  const done = onDone || afterNode;
  const run = G.run;
  const q = run.pendingCardRewards || [];
  const grp = q[0];
  if (!grp) { done(); return; }
  const pool = grp.choices.filter((id) => data.cards.get(id));
  if (!pool.length) { q.shift(); if (!q.length) run.pendingCardRewards = []; done(); return; }
  const cards = pool.map((id, i) => {
    const def = data.cards.get(id);
    const cost = cardDisplayCost(def, false);
    return `<div class="card${rarityClass(id)}" data-i="${i}" style="cursor:pointer">
      <div class="cost${costBadgeClass(cost, def, false)}">${cost}</div>
      <div class="cn">${cardName(id)}</div>
      <div class="ct">${cardTypeLabel(def)}</div>
      <div class="cd">${descHtml(id, false)}</div>${enchantBadgeOf(id)}${innateBadgeOf(id)}${minionStats(id, false)}</div>`;
  }).join('');
  showOverlay(`<h2>${grp.title || '卡牌奖励'}</h2>
    <p>选择 1 张加入牌组（还剩 ${q.length} 组奖励）。</p>
    <div class="choiceRow" id="ovCR">${cards}</div>`);
  document.querySelectorAll('#ovCR .card').forEach((el) => {
    el.onclick = () => {
      const chosen = pool[Number(el.dataset.i)];
      recStep('pick_card_reward', { title: grp.title || '卡牌奖励', choices: [...pool], chosen });
      hideOverlay();
      takeCardRewardPick(data, G.run, chosen);
      done();
    };
  });
}

// ─────────── 结算 ───────────
function showVictory() {
  const run = G.run;
  recordRunHistory('victory');
  const savedArchive = (run.ascension ?? 0) >= 10 && !run.endless ? saveN10ClearArchive(run) : null;
  clearSave();   // 这局已经结束，不能再"继续上次"
  const archiveNote = savedArchive
    ? `<p class="elUnlockNote">♾ 已解锁并保存渡劫通关存档，可直接携本局构筑进入无尽模式。</p>`
    : '';
  const endlessBtnHtml = savedArchive
    ? `<button class="primary" id="ovEnterEndless">♾ 进入无尽模式</button>`
    : '';
  showOverlay(`<h2>🎉 通关三层！</h2>
    <p style="color:var(--fg3)">版本 ${VERSION} · 难度 ${run.ascension > 0 ? 'N' + run.ascension : '基准'}</p>
    <p>你击破了天劫仙墟，天道化身在你面前崩解。</p>
    <p>生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张 · 遗物 ${run.relics.length} 件 · 金币 ${run.gold}</p>
    ${archiveNote}
    <div style="margin-top:12px">${deckListHtml()}</div>
    ${traceHtml()}
    <div style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">${endlessBtnHtml}<button class="${savedArchive ? 'btn' : 'primary'}" id="ovAgain">再来一局</button></div>`);
  wireTrace('victory');
  if (savedArchive) {
    document.getElementById('ovEnterEndless').onclick = () => startEndlessFromClear(savedArchive.id);
  }
  document.getElementById('ovAgain').onclick = () => { hideOverlay(); showClassSelect(); };
}

function showDefeat() {
  const run = G.run;
  recordRunHistory('defeat');
  if (run.endless) updateN10ClearBest(run);
  clearSave();   // 同上：死了就没有可续的进度
  const isEndless = !!run.endless;
  const heading = isEndless ? `💀 无尽止步于第 ${run.endlessLoop || 1} 轮` : '💀 倒下了';
  const diffTxt = isEndless ? `无尽第 ${run.endlessLoop || 1} 轮 · N${run.ascension || 10}` : (run.ascension > 0 ? 'N' + run.ascension : '基准');
  const posTxt = `${runActTitle(run)}的第 ${run.nodeIndex + 1} 个节点（${NODE_LABEL[run.currentType] ?? '—'}）`;
  const extraStats = isEndless ? ` · 累计 ${run.floorsCleared || 0} 节点 · 胜场 ${run.battlesWon || 0}` : '';
  const backBtn = isEndless ? `<button class="primary" id="ovEndlessLobby">返回无尽存档</button>` : '';
  showOverlay(`<h2>${heading}</h2>
    <p style="color:var(--fg3)">版本 ${VERSION} · 难度 ${diffTxt}</p>
    <p>你在${posTxt}倒下。</p>
    <p>生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张 · 遗物 ${run.relics.length} 件 · 金币 ${run.gold}${extraStats}</p>
    <div style="margin-top:12px">${deckListHtml()}</div>
    ${traceHtml()}
    <div style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">${backBtn}<button class="${isEndless ? 'btn' : 'primary'}" id="ovAgain">再来一局</button></div>`);
  wireTrace('defeat');
  const lobbyBtn = document.getElementById('ovEndlessLobby');
  if (lobbyBtn) lobbyBtn.onclick = () => showEndlessLobby();
  document.getElementById('ovAgain').onclick = () => { hideOverlay(); showClassSelect(); };
}

/** 升级差异文字：费用变化优先展示，再补描述（催化剂这类只降费的牌不再只是复述描述） */
function upgradeDiffOf(id) {
  const def = data.cards.get(id);
  if (!def) return '';
  // 诅咒 / 状态牌没有升级（玩家反馈「诅咒等牌没有升级预览」时至少给出明确说明）
  if (!def.upgrade) {
    if (def.type === 'curse' || def.type === 'status') return '不可升级';
    return '无升级效果';
  }
  const up = def.upgrade || {};
  const baseCost = def.cost === 'X' ? 'X' : (typeof def.cost === 'number' ? def.cost : '–');
  const newCost = up.cost !== undefined ? up.cost : baseCost;
  const costLine = String(baseCost) === String(newCost) ? '' : `${baseCost} 费 → ${newCost} 费；`;
  const baseDesc = cardDesc(id, false);
  const upDesc = cardDesc(id, true);
  const descLine = baseDesc === upDesc ? '仅费用降低' : upDesc;
  return costLine + descLine;
}

function renderPreviewCardHtml(id, up, opts = {}) {
  const def = data.cards.get(id);
  if (!def) return '';
  const showUp = !!(up && def.upgrade);
  const cost = cardDisplayCost(def, showUp);
  const cdBody = showUp ? descHtmlUpDiff(id) : descHtml(id, false);
  const deltaTags = opts.deltaTags ? upgradeDeltaTags(id) : [];
  const deltaHtml = deltaTags.length ? `<div class="upDeltaTag">${escapeHtml(deltaTags.join(' · '))}</div>` : '';
  const cardArtRaw = cardArtStyle(id);
  const cardArtCss = cardArtRaw ? ';' + cardArtRaw.slice(8, -1) : '';
  return `<div class="card${rarityClass(id)}${cardNoDescClass(id, showUp)}${showUp ? ' up' : ''}"${(opts.attr ? opts.attr + cardArtRaw : ` style="cursor:default${cardArtCss}"`)}>
    <div class="cost${costBadgeClass(cost, def, showUp)}">${cost}</div>
    <div class="cn">${cardNameHtml(id, showUp)}</div>
    <div class="ct">${cardTypeLabel(def)}</div>
    <div class="cd">${cdBody}${deltaHtml}</div>
    ${enchantBadgeOf(id, !!opts.showDeckEnchant)}${innateBadgeOf(showUp ? { defId: id, upgraded: true } : id)}
    ${minionStats(id, showUp)}${opts.cardTail || ''}
  </div>`;
}

function deckListHtml(forceUpgrade) {
  const run = G.run;
  const previewUp = forceUpgrade !== undefined ? !!forceUpgrade : !!deckShowUpgrade;
  const costOf = (id) => { const c = data.cards.get(id)?.cost; return typeof c === 'number' ? c : 99; };
  const list = deckSummary(data, run).slice().sort((a, b) => costOf(a.id) - costOf(b.id) || a.zh.localeCompare(b.zh));
  const cards = list.map((d) => {
    const def = data.cards.get(d.id);
    const canUp = !!(def && def.upgrade);
    const isUpNow = d.upgraded;
    const showUp = isUpNow || (previewUp && canUp);
    const countBadge = d.n > 1 ? `<span class="deckCount">×${d.n}</span>` : '';
    const statusTag = previewUp && canUp
      ? `<span class="deckTag ${isUpNow ? 'isDone' : 'isPrev'}">${isUpNow ? '已升级' : '升级预览'}</span>`
      : '';
    const wrapCls = 'deckCardWrap' + (canUp ? ' canCmp' : (previewUp ? ' noUpgrade' : ''));
    const dataAttr = canUp ? ` data-cid="${d.id}" data-up="${isUpNow ? '1' : '0'}"` : '';
    const cardHtml = renderPreviewCardHtml(d.id, showUp, {
      attr: canUp ? '' : ' style="cursor:default"',
      deltaTags: previewUp && !isUpNow && canUp,
      showDeckEnchant: true,
      cardTail: countBadge,
    });
    return `<div class="${wrapCls}"${dataAttr}>${cardHtml}${statusTag}</div>`;
  }).join('');
  return `<div class="deckGrid deckGridCard">${cards}</div>`;
}

function closeDeckCompare() {
  document.getElementById('deckCmpPop')?.remove();
}

function openDeckCompare(id, alreadyUp, closeLabel = '返回卡组') {
  const def = data.cards.get(id);
  if (!def || !def.upgrade) return;
  closeDeckCompare();
  const tags = upgradeDeltaTags(id);
  const tagHtml = tags.length ? `<div class="deckCmpTags">${tags.map((t) => `<span class="upDeltaTag">${escapeHtml(t)}</span>`).join('')}</div>` : '';
  const pop = document.createElement('div');
  pop.id = 'deckCmpPop';
  pop.className = 'deckCmpBackdrop';
  pop.innerHTML = `<div class="deckCmpPanel" role="dialog" aria-label="升级效果对比">
      <div class="deckCmpRow">
        <div class="deckCmpCol"><span class="deckCmpLab">升级前${alreadyUp ? '（原卡）' : '（当前）'}</span>${renderPreviewCardHtml(id, false)}</div>
        <div class="deckCmpMid"><span class="deckCmpArrow">➜</span></div>
        <div class="deckCmpCol"><span class="deckCmpLab after">升级后${alreadyUp ? '（当前）' : ''}</span>${renderPreviewCardHtml(id, true)}</div>
      </div>
      ${tagHtml}
      <button class="deckCloseBtn" id="deckCmpClose">${escapeHtml(closeLabel)}</button>
    </div>`;
  document.body.appendChild(pop);
  pop.onclick = (e) => { if (e.target === pop) closeDeckCompare(); };
  document.getElementById('deckCmpClose').onclick = closeDeckCompare;
}

function bindDeckCardCompare() {
  document.querySelectorAll('#deckBody .deckCardWrap.canCmp').forEach((el) => {
    el.onclick = () => openDeckCompare(el.dataset.cid, el.dataset.up === '1');
  });
}

function traceText() {
  const run = G.run;
  const cls = CLASSES.find((c) => c.id === G.classId);
  const byAct = new Map();
  for (const e of G.trace) {
    if (!byAct.has(e.act)) byAct.set(e.act, []);
    byAct.get(e.act).push(e);
  }
  const lines = [];
  for (const [act, list] of [...byAct.entries()].sort((a, b) => a[0] - b[0])) {
    const first = list[0], last = list[list.length - 1];
    lines.push(`第${act}层：进层 ${first.hp}/${first.maxHp} → 末节点 ${last.hp}/${last.maxHp}（${list.length} 节点）`);
    lines.push('  ' + list.map((e) => `${NODE_TEXT_ICON[e.type] ?? '?'}${e.hp}`).join(' '));
  }
  const result = run.phase === 'victory'
    ? '✔ 通关三层'
    : run.phase === 'defeat'
      ? `✘ 倒在${runActTitle(run)} 第 ${run.nodeIndex + 1} 节点（${NODE_LABEL[run.currentType] ?? '—'}）`
      : `… 进行中（${runActTitle(run)} 第 ${run.nodeIndex + 1} 节点）`;
  return [
    '【道途牌录 · 试玩战绩】',
    `职业：${cls ? cls.zh : G.classId}`,
    `难度：${(run.ascension ?? 0) > 0 ? 'N' + run.ascension + '（飞升）' : '基准'}`,
    `结果：${result}`,
    `最终：生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张 · 遗物 ${run.relics.length} 件 · 金币 ${run.gold}`,
    `遗物：${run.relics.map(relicName).join('、') || '无'}`,
    `卡组：${deckSummary(data, run).map((d) => d.zh + (d.upgraded ? '+' : '') + '×' + d.n).join('、')}`,
    '── 逐节点生命轨迹（图标+生命）──',
    ...lines,
  ].join('\n');
}

function traceHtml() {
  return `<div style="margin-top:14px">
    <button id="ovTrace">导出对局记录</button>
    <span id="traceHint" style="color:var(--fg3);font-size:13.5px;margin-left:8px"></span>
    <textarea id="traceBox" readonly style="display:none;width:100%;height:160px;margin-top:8px;background:#0d1017;color:#cfd6e4;border:1px solid #2a3140;border-radius:6px;padding:8px;font:11px/1.5 Consolas,monospace"></textarea>
  </div>`;
}

function downloadHumanTrace(result) {
  const run = G.run;
  const cls = CLASSES.find((c) => c.id === G.classId);
  const clsZh = cls ? cls.zh : (G.classId || '未知');
  const ascTag = run && (run.ascension ?? 0) > 0 ? 'N' + run.ascension : 'N0';
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const fname = `道途牌录_操作记录_${VERSION}_${clsZh}_${ascTag}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const text = JSON.stringify(recBuildExport(result), null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return text;
}

function wireTrace(result) {
  const btn = document.getElementById('ovTrace');
  if (!btn) return;
  btn.onclick = () => {
    const ta = document.getElementById('traceBox');
    const hint = document.getElementById('traceHint');
    try {
      downloadHumanTrace(result);
      hint.textContent = '已导出 JSON（浏览器下载目录）';
    } catch (e) {
      const text = JSON.stringify(recBuildExport(result), null, 2);
      ta.style.display = 'block';
      ta.value = text;
      try { ta.select(); } catch (e2) { /* ignore */ }
      hint.textContent = '导出失败，已选中文本，可按 Ctrl+C 复制';
    }
  };
}

// ─────────── 日志（地图上也能翻） ───────────
/** 整屏地图盖住了战斗日志面板，所以地图上单独开一个日志浮层 */
function showLogOverlay() {
  const lines = (G.run?.log ?? []).slice(-60).reverse();
  showOverlay(`<h2>日志</h2>
    <div style="text-align:left;max-width:760px;margin:0 auto;max-height:52vh;overflow-y:auto;
                font-size:13.5px;line-height:1.75;color:var(--fg2)">
      ${lines.map((l) => `<div>${l}</div>`).join('') || '<div style="color:var(--fg3)">暂无记录</div>'}
    </div>
    <div style="margin-top:16px"><button class="primary" id="ovClose">关闭</button></div>`);
  document.getElementById('ovClose').onclick = () => {
    hideOverlay();
    if (!G.battleMapOpen && G.run && G.run.phase !== 'battle') step();
  };
}

// ─────────── 测试平台（v87）：木桩人 + 自定义卡组/遗物 ───────────
let TEST_SETUP = null;
function testSetupInit() {
  if (TEST_SETUP) return;
  const rng = G.rng || new Rng(1);
  const base = createRun(data, { classId: 'sword', seed: 1, rng });
  TEST_SETUP = { classId: 'sword', deck: [...base.deck], relics: [], potions: [], allUpgraded: false, filter: 'class', search: '' };
}
function showTestSetup() {
  testSetupInit();
  const s = TEST_SETUP;
  // 点 ＋/－ 会重绘整个面板，先把滚动位置记下来（否则每次加牌都跳回顶端）
  const ovBox = document.getElementById('ovBox');
  const keepScroll = ovBox ? ovBox.scrollTop : (window.__testScroll || 0);
  // v196：卡牌/遗物列表是独立滚动容器（.testList），重绘后要按列表恢复，否则点一次 ＋ 就跳回顶端
  const keepListScroll = [...document.querySelectorAll('.testList')].map((el) => el.scrollTop);
  const keepFocusId = document.activeElement && document.activeElement.id;
  let keepSearchSel = null;
  if (keepFocusId === 'testSearch') {
    const si = document.getElementById('testSearch');
    if (si) keepSearchSel = [si.selectionStart, si.selectionEnd];
  }
  window.__testScroll = keepScroll;
  if (!window.__testScrollBound) {
    window.__testScrollBound = true;
    window.addEventListener('scroll', () => {
      const b = document.getElementById('ovBox');
      if (b && b.scrollTop > 0) window.__testScroll = b.scrollTop;
    }, { passive: true });
    if (ovBox) ovBox.addEventListener('scroll', () => { window.__testScroll = ovBox.scrollTop; }, { passive: true });
  }
  const deckCount = s.deck.length;
  const classes = CLASSES.filter((c) => c.id !== 'neutral');
  const tabBtn = (id, label) => `<button class="cmpTab${s.filter === id ? ' on' : ''}" data-tab="${id}">${label}</button>`;
  const inFilter = (c) => {
    if (s.filter === 'class') return c.class === s.classId;
    if (s.filter === 'neutral') return c.class === 'neutral';
    if (s.filter === 'special') return c.class === 'special' || c.rarity === 'special';
    if (s.filter === 'status') return c.type === 'status' || c.type === 'curse';
    if (s.filter === 'minion') return c.class === 'minion';
    return true;
  };
  const kw = s.search.trim();
  const all = [...data.cards.values()].filter((c) => inFilter(c) && (!kw || (cardName(c.id) || '').includes(kw) || c.id.includes(kw)));
  const shown = all.slice(0, 160);
  const rows = shown.map((c) => {
    const cnt = s.deck.filter((x) => x === c.id).length;
    return `<div class="testRow">
      <button data-add="${c.id}">＋</button>
      <span class="trName">${cardName(c.id) || c.id}</span>
      <span class="trMeta">${c.cost === 'X' ? 'X' : c.cost}费 · ${cardTypeLabel(c)}</span>
      <span class="trCnt">×${cnt}</span>
      <button data-del="${c.id}">－</button>
    </div>`;
  }).join('');
  const relicShown = [...data.relics.values()].filter((r) => !kw || (r.zh || '').includes(kw) || r.id.includes(kw)).slice(0, 140);
  const relicRows = relicShown.map((r) => {
    const on = s.relics.includes(r.id);
    return `<button class="testRelic${on ? ' on' : ''}" data-relic="${r.id}">${relicName(r.id)}</button>`;
  }).join('');
  // 用户 m00544：测试台要能自带药水（自测用，不必模拟真实场景）
  const potionRows = [...data.potions.keys()].map((id) => {
    const on = s.potions.includes(id);
    return `<button class="testRelic${on ? ' on' : ''}" data-potion="${id}">${potionName(id)}</button>`;
  }).join('');
  showOverlay(`<h2>测试台</h2>
    <p style="color:var(--fg3)">对面是木桩人（9999 血、不会攻击）。自定义卡组与遗物，直接开打验证机制。</p>
    <div style="margin:8px 0">
      ${classes.map((c) => `<button class="classBtn${s.classId === c.id ? ' on' : ''}" data-cls="${c.id}" style="display:inline-flex;padding:4px 10px;margin-right:6px"><b>${c.zh}</b></button>`).join('')}
    </div>
    <div style="margin:8px 0">
      ${tabBtn('class', '本职业')}${tabBtn('neutral', '中立')}${tabBtn('minion', '随从')}${tabBtn('special', '特殊')}${tabBtn('status', '状态诅咒')}${tabBtn('all', '全部')}
      <input id="testSearch" placeholder="搜索卡名" value="${escapeHtml(kw)}" style="margin-left:8px;padding:2px 8px;background:#0d1017;color:#cfd6e4;border:1px solid #2a3140;border-radius:6px">
    </div>
    <div class="testSplit">
      <div><div class="testTitle">卡牌（点 ＋/－ 调整）</div><div class="testList" data-list="cards">${rows || '（没有匹配的卡）'}</div></div>
      <div><div class="testTitle">遗物（点一下加入/移除）</div><div class="testList" data-list="relics">${relicRows || '（没有匹配的遗物）'}</div></div>
    </div>
    <div class="testTitle" style="margin-top:10px">药水（点一下加入/移除，最多 5 瓶）</div>
    <div class="testList" data-list="potions" style="max-height:110px">${potionRows || '（没有药水）'}</div>
    <p>卡组 <b>${deckCount}</b> 张 · 遗物 <b>${s.relics.length}</b> 件 · 药水 <b>${s.potions.length}</b> 瓶 ·
      <label><input type="checkbox" id="testUp" ${s.allUpgraded ? 'checked' : ''}> 全部升级</label></p>
    <div style="margin-top:10px">
      <button class="primary" id="testStart">开始测试</button>
      <button id="testClose">关闭</button>
    </div>`);
  // 事件
  document.querySelectorAll('#ovBox [data-cls]').forEach((el) => { el.onclick = () => { s.classId = el.dataset.cls; showTestSetup(); }; });
  document.querySelectorAll('#ovBox [data-tab]').forEach((el) => { el.onclick = () => { s.filter = el.dataset.tab; showTestSetup(); }; });
  const search = document.getElementById('testSearch');
  if (search) search.oninput = () => { s.search = search.value; showTestSetup(); };
  document.querySelectorAll('#ovBox [data-add]').forEach((el) => { el.onclick = () => { if (s.deck.length < 60) s.deck.push(el.dataset.add); showTestSetup(); }; });
  document.querySelectorAll('#ovBox [data-del]').forEach((el) => { el.onclick = () => { const i = s.deck.indexOf(el.dataset.del); if (i >= 0) s.deck.splice(i, 1); showTestSetup(); }; });
  document.querySelectorAll('#ovBox [data-relic]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.relic; const i = s.relics.indexOf(id);
      if (i >= 0) s.relics.splice(i, 1); else s.relics.push(id);
      showTestSetup();
    };
  });
  document.querySelectorAll('#ovBox [data-potion]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.potion; const i = s.potions.indexOf(id);
      if (i >= 0) s.potions.splice(i, 1);
      else if (s.potions.length < 5) s.potions.push(id);
      showTestSetup();
    };
  });
  const up = document.getElementById('testUp');
  if (up) up.onchange = () => { s.allUpgraded = up.checked; };
  // 恢复滚动位置（含首次进入时为 0）
  const nb = document.getElementById('ovBox');
  const restore = () => { const b2 = document.getElementById('ovBox'); if (b2) b2.scrollTop = keepScroll; };
  if (nb) {
    nb.scrollTop = keepScroll;
    requestAnimationFrame(restore);
    setTimeout(restore, 60);
    setTimeout(restore, 160);
  }
  const listEls = [...document.querySelectorAll('.testList')];
  const restoreLists = () => listEls.forEach((el, i) => { if (keepListScroll[i] != null) el.scrollTop = keepListScroll[i]; });
  restoreLists();
  requestAnimationFrame(restoreLists);
  setTimeout(restoreLists, 60);
  setTimeout(restoreLists, 160);
  if (keepFocusId === 'testSearch') {
    const si2 = document.getElementById('testSearch');
    if (si2) { si2.focus(); if (keepSearchSel) { try { si2.setSelectionRange(keepSearchSel[0], keepSearchSel[1]); } catch (e) {} } }
  }
  document.getElementById('testStart').onclick = () => startTestBattle();
  document.getElementById('testClose').onclick = () => {
    hideOverlay();
    // v93：从首页进入测试台时没有 run → 重新打开职业选择；游戏中则回到原界面
    if (!G.run) { showClassSelect(); return; }
    if (G.run.phase === 'battle' && G.state) { render(); return; }
    step();
  };
}
function startTestBattle() {
  const s = TEST_SETUP;
  if (!s) return;
  const rng = G.rng || new Rng(1);
  const run = createRun(data, { classId: s.classId, seed: (Math.random() * 1e9) >>> 0, rng, ascension: 0 });
  run.deck = [...s.deck];
  // v94：随从牌不能升级，测试台「全部升级」跳过随从
  run.upgraded = s.allUpgraded ? s.deck.filter((id) => data.cards.get(id)?.type !== 'minion') : [];
  run.relics = [...s.relics];
  run.hp = run.maxHp;
  run.potions = [...s.potions];
  if (run.potions.length > run.potionSlots) run.potionSlots = run.potions.length;
  run.gold = 999;
  run.pendingEventBattle = { enemyIds: ['test_dummy'] };
  run.currentType = 'battle';
  run.phase = 'battle';
  G.run = run;
  // v90：beginBattle 内部用 G.rng，首页进入测试时必须先赋值（否则 Cannot read properties of null (reading 'int')）
  G.rng = rng;
  G.testMode = true;
  hideOverlay();
  beginBattle();
}

function showDeck() {
  const run = G.run;
  if (!run) return;
  showOverlay(`<div class="deckHead">
      <div class="deckHeadL">
        <h2 class="deckTitle">卡组</h2>
        <span class="deckTotal">${run.deck.length} 张</span>
      </div>
      <div class="deckHeadR">
        <button type="button" class="upSwitch${deckShowUpgrade ? ' on' : ''}" id="ovUpToggle" role="switch" aria-checked="${deckShowUpgrade ? 'true' : 'false'}">
          <span class="upTrack"><i class="upThumb"></i></span>
          <span class="upLbl">查看升级</span>
        </button>
        <button class="deckCloseBtn" id="ovClose">关闭</button>
      </div>
    </div>
    <div id="deckRaceBar" class="raceSynBar">${renderRaceSynergyHtml(run.deck || [])}</div>
    <div id="deckBody">${deckListHtml()}</div>`);
  document.getElementById('ovBox').classList.add('wide', 'deckMode');
  bindDeckCardCompare();
  const upBtn = document.getElementById('ovUpToggle');
  upBtn.onclick = () => {
    deckShowUpgrade = !deckShowUpgrade;
    upBtn.classList.toggle('on', deckShowUpgrade);
    upBtn.setAttribute('aria-checked', deckShowUpgrade ? 'true' : 'false');
    const body = document.getElementById('deckBody');
    if (body) {
      body.innerHTML = deckListHtml();
      bindDeckCardCompare();
    }
  };
  document.getElementById('ovClose').onclick = () => {
    closeDeckCompare();
    hideOverlay();
    // 关闭后回到当前 phase 的界面（战斗中或打开了战斗地图则什么都不做）
    if (!G.battleMapOpen && G.run.phase !== 'battle') step();
  };
}

// ─────────── 牌堆查看（v187）：点右下角抽牌堆/弃牌堆/消耗堆打开内容 ───────────
const PILE_META = { draw: '抽牌堆', discard: '弃牌堆', exhaust: '消耗堆' };

function pileListHtml(pile) {
  const cards = pile.map((c) => {
    const def = data.cards.get(c.defId);
    const cc = computeCost(data, c, G.state);
    const cost = cc < 0 ? 'X' : cc;
    return `<div class="deckCardWrap"><div class="card${rarityClass(c.defId)}${c.upgraded ? ' up' : ''}" style="cursor:default">
      <div class="cost${costBadgeClass(cost, def, c.upgraded)}">${cost}</div>
      <div class="cn">${cardNameHtml(c.defId, c.upgraded)}</div>
      <div class="ct">${cardTypeLabel(def)}</div>
      <div class="cd">${c.upgraded ? descHtmlUpDiff(c.defId) : descHtml(c.defId, false)}</div>
      ${enchantBadgeOf(c)}${innateBadgeOf(c)}${minionStats(c.defId, c.upgraded)}
    </div></div>`;
  }).join('');
  return `<div class="deckGrid deckGridCard pileGrid">${cards || '<p style="color:var(--fg3)">（空）</p>'}</div>`;
}

function showPile(kind) {
  const st = G.state;
  if (!st || !PILE_META[kind]) return;
  const pile = (kind === 'draw' ? st.drawPile : kind === 'discard' ? st.discardPile : st.exhaustPile) || [];
  const order = kind === 'draw' ? '按抽取顺序排列，最上方是下一张'
    : kind === 'discard' ? '按进入弃牌堆的顺序排列' : '本场战斗中被消耗的牌';
  showOverlay(`<h2>${PILE_META[kind]}（${pile.length} 张）</h2>
    <p style="color:var(--fg3);margin:4px 0 8px">${order}</p>
    <div style="margin:0 0 12px"><button class="primary" id="ovClose">关闭</button></div>
    ${pileListHtml(pile)}`);
  document.getElementById('ovBox').classList.add('wide');
  document.getElementById('ovClose').onclick = () => hideOverlay();
}


