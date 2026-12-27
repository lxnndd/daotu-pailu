// ─────────── 覆盖层与工具 ───────────
function showOverlay(html, titleMode) {
  G.potionReplaceOpen = false;
  if (typeof resetDragState === 'function') resetDragState();
  closeDeckCompare();
  closeCmpDetail();
  const _ob = document.getElementById('ovBox');
  _ob.innerHTML = html;
  _ob.classList.remove('wide', 'shopMode', 'restMode', 'rewardMode', 'eventMode', 'eventResMode', 'deckMode', 'cmpMode', 'relicPickMode', 'relicGainMode', 'hasExtras');
  const ov = document.getElementById('ov');
  ov.classList.add('on');
  ov.classList.toggle('titleMode', !!titleMode);
  document.body.classList.add('ov-on');
}
function hideOverlay() {
  G.potionReplaceOpen = false;
  closeDeckCompare();
  closeCmpDetail();
  document.getElementById('ov').classList.remove('on');
  document.getElementById('ovBox')?.classList.remove('wide', 'shopMode', 'restMode', 'rewardMode', 'eventMode', 'eventResMode', 'deckMode', 'cmpMode', 'relicPickMode', 'relicGainMode', 'hasExtras');
  document.body.classList.remove('ov-on');
}

/**
 * 开局补结算：先古遗物在「拾取瞬间」可能挂起选择类效果
 *（万宝囊的金卡三选一、星系仪的卡牌奖励队列、变化/移除/升级牌），
 * 过去要等第一场战斗结束走 afterNode 才弹，玩家会以为遗物没生效。
 * 这里在进入地图前依次消费掉。
 */
function playerStartPending(next) {
  const run = G.run || {};
  if ((run.pendingRelicShow || []).length) { renderTop(); showPendingRelics(() => playerStartPending(next)); return; }
  if ((run.pendingCardRewards || []).length) { showCardRewardPick(() => playerStartPending(next)); return; }
  if (run.pendingPacks) { showPackChoice(() => playerStartPending(next)); return; }
  if ((run.pendingRareChoice || []).length) { showRareChoice(() => playerStartPending(next)); return; }
  if (run.pendingChoice) { showRemovalPick(() => playerStartPending(next)); return; }
  if (run.pendingPotion) { maybeShowPotionReplace(() => playerStartPending(next)); return; }
  hideOverlay();
  next();
}

/** 节点处理完毕：推进并进入下一个 */
function afterNode() {
  G.battleMapOpen = false;
  G.mapFromReward = false;
  hideOverlay();
  // ① 刚拾到遗物：先弹一次放大的确认面板，玩家点「收下」才真正推进节点。
  //    放在最前面 —— 它比「选了哪张牌」更值得被看到，而且必须在 advanceNode
  //    把它清掉之前消费。
  if ((G.run.pendingRelicShow || []).length) {
    render();
    showPendingRelics(() => afterNode());
    return;
  }
  // ② 万宝囊这类「拾取时挂起的选择」要在这里补弹一次：
  // 它可能在宝箱/精英/事件里被拾取，那时并没有战斗奖励面板可以承载。
  if ((G.run.pendingCardRewards ?? []).length) { render(); showCardRewardPick(); return; }
  if (G.run.pendingPacks) { render(); showPackChoice(); return; }
  if ((G.run.pendingRareChoice ?? []).length) { render(); showRareChoice(); return; }
  if (G.run.pendingChoice) { render(); showRemovalPick(() => afterNode()); return; }
  if (G.run.pendingPotion) { render(); maybeShowPotionReplace(() => afterNode()); return; }
  advanceNode(data, G.run);
  render();
  if (G.run.phase === 'victory') { showVictory(); return; }
  step();
}

/** 当前难度档生效的修正清单（累积：选 N5 就把第 1~5 条全列出来） */
function ascDescHtml(lv) {
  if (lv <= 0) return '<span class="ascNone">无额外修正 —— 这一档是给"先通关一次"准备的，建议从这里开始</span>';
  return ascensionLevels(data)
    .filter((l) => l.level <= lv)
    .map((l) => `<div class="ascLine"><b>第 ${l.level} 条</b>${l.zh}</div>`)
    .join('');
}

function renderAscPick() {
  const box = document.getElementById('ovAsc');
  if (!box) return;
  box.querySelectorAll('.ascBtn').forEach((b) => {
    b.classList.toggle('on', Number(b.dataset.lv) === G.ascension);
    b.onclick = () => { G.ascension = Number(b.dataset.lv); try { localStorage.setItem(ASC_KEY, String(G.ascension)); } catch (e) { /* ignore */ } renderAscPick(); };
  });
  const now = document.getElementById('ascNow');
  if (now) now.textContent = ascThemeOf(G.ascension);
}

function showClassSelect() {
  delete document.body.dataset.battleBg;
  const btns = CLASSES.map((c) => `<button class="classCard" data-id="${c.id}" data-tip="<b>${c.zh}</b>${c.desc}">
      <div class="seal">${classAvatar(c.id)}</div>
      <div class="cname">${c.zh}</div>
    </button>`).join('');
  const lvBtns = [0, ...ascensionLevels(data).map((l) => l.level)]
    .map((lv) => {
      const tip = `<b>${ascThemeOf(lv)}${lv === 0 ? '（基准）' : ' · 飞升 ' + lv}</b>${ascDescHtml(lv).replace(/"/g, '&quot;')}`;
      return `<button class="ascBtn" data-lv="${lv}" data-tip="${tip}"><b>${ascThemeOf(lv)}</b></button>`;
    })
    .join('');
  const sv = resumeTip;
  const resumeHtml = sv ? `<div class="resumeBox">
      <div class="resumeTitle">有未完成的进度</div>
      <div class="resumeInfo">${saveSummary(sv)}</div>
      <div class="classRow" style="margin-top:10px">
        <button class="primary" id="ovResume">继续上次</button>
        <button class="btn" id="ovDiscard">放弃存档</button>
      </div>
    </div>` : '';
  const pvpSess = pvpLoadSession();
  const pvpResumeHtml = pvpSess ? `<div class="classRow" style="margin-bottom:8px">
      <button class="primary" id="ovPvpResume">🔄 恢复上次 PvP 对局（房间 ${pvpSess.roomId}）</button>
    </div>` : '';
  showOverlay(`<div class="titleWrap">
    <div class="titleRule"></div>
    <div class="gameTitle">道途牌录</div>
    <div class="titleSub">东方修仙 · 爬塔试炼</div>
    <div class="titlePoem">一念道心起 · 万法随牌生</div>
    <div class="classCards" id="ovClasses">${btns}</div>
    <details class="titleAsc">
      <summary><span class="ascIco">☯</span> 难度 · <b id="ascNow">${ascThemeOf(G.ascension)}</b></summary>
      <div class="ascRow" id="ovAsc">${lvBtns}</div>
    </details>
    <div class="titleActions">
      <button class="tBtn accent" id="ovPvp">⚔ 对战模式</button>
      <button class="tBtn endless${isEndlessUnlocked() ? '' : ' locked'}" id="ovEndless"${isEndlessUnlocked() ? '' : ' disabled title="通关 N10（渡劫）后解锁"'}>♾ 无尽模式</button>
      <button class="tBtn" id="ovHistory">战绩</button>
      <button class="tBtn" id="ovTestBench">测试台</button>
      <button class="tBtn" id="ovEncyclopedia">百科</button>
    </div>
    <div class="resumeDock">${resumeHtml}${pvpResumeHtml}</div>
    <div class="titleVer">${VERSION}</div>
  </div>`, true);
  if (sv) {
    document.getElementById('ovResume').onclick = () => resumeRun();
    document.getElementById('ovDiscard').onclick = () => { clearSave(); showClassSelect(); };
  }
  document.querySelectorAll('#ovClasses .classCard').forEach((el) => {
    el.onclick = () => startRun(el.dataset.id);
  });
  document.getElementById('ovEncyclopedia').onclick = () => showCompendium();
  document.getElementById('ovPvp').onclick = () => { hideOverlay(); pvpOpenLobby(); };
  const endlessBtn = document.getElementById('ovEndless');
  if (endlessBtn && !endlessBtn.disabled) endlessBtn.onclick = () => showEndlessLobby();
  const pvpResumeBtn = document.getElementById('ovPvpResume');
  if (pvpResumeBtn) pvpResumeBtn.onclick = () => { hideOverlay(); pvpResumeSession(); };
  document.getElementById('ovTestBench').onclick = () => showTestSetup();
  document.getElementById('ovHistory').onclick = () => showHistoryWall();
  document.getElementById('ovBox').classList.remove('wide');
  renderAscPick();
}

/* ===== 卡牌大全 / 遗物大全 / 药水大全（用户 m07160，药水入口 v180 独立）=====
 * 「首页加上一个遗物和卡牌（分类）大全，让我看看。」
 * 只读浏览：卡牌按职业分类、同类内按稀有度分组；遗物按稀有度分组；药水按稀有度分组。
 * 数据直接来自 `data.cards` / `data.relics` / `data.potions`，不额外维护一张表 —— 加卡就自动出现。
 */
const CLASS_ZH = {
  sword: '剑修', talisman: '符修', alchemy: '丹修', body: '体修', demon: '魔修',
  neutral: '中立', minion: '随从', curse: '状态与诅咒',
};
const CLASS_ORDER = ['sword', 'talisman', 'alchemy', 'body', 'demon', 'neutral', 'minion', 'curse'];
/** 图鉴分组：随从牌只进「随从」；诅咒单列；状态牌与特殊牌并入「中立」 */
const cmpGroupOf = (def) => {
  if (!def) return 'neutral';
  if (def.type === 'minion') return 'minion';
  if (def.type === 'curse' || def.type === 'status') return 'curse';
  if (def.class === 'special') return 'neutral';
  return def.class;
};
const CARD_RARITY_ORDER = ['basic', 'common', 'uncommon', 'rare', 'special'];
const CARD_RARITY_ZH = { basic: '基础卡', common: '普通卡', uncommon: '罕见卡', rare: '稀有卡', special: '特殊牌' };
// 2026-10-22 遗物去品质化（照搬 STS 且不分稀有度）：只分「初始」与「遗物」两组
const RELIC_RARITY_ORDER = ['ancient', 'rare', 'uncommon', 'common', 'shop', 'event', 'starter', 'special', 'relic'];
// 注意：上面 `RELIC_RARITY_ZH` 已经被「获得遗物」弹窗用掉了（值是「初始/普通/…」），
// 这里的分组标题要「初始遗物/普通遗物/…」，所以另起一个名字，别重名 —— 重名是 SyntaxError，整页脚本会全挂。
const RELIC_GROUP_ZH = { starter: '初始遗物', relic: '遗物', basic: '初始遗物', common: '普通遗物', uncommon: '罕见遗物', rare: '稀有遗物', boss: 'Boss 遗物', shop: '商店遗物', event: '事件遗物', ancient: '先古遗物', special: '特殊遗物' };
/** 遗物触发时机的中文名（遗物大全里显示用，免得玩家看见 combat_start 这种内部 id） */
const RELIC_TRIGGER_ZH = {
  combat_start: '每场战斗开始时', combat_end: '每场战斗结束时', combat_win: '战斗胜利时',
  turn_start: '你的回合开始时', turn_end: '你的回合结束时',
  on_pickup: '拾取时', on_hurt: '你受伤时', on_lose_hp: '你失去生命时',
  on_kill: '击杀敌人时', on_death: '你濒死时', floor_climb: '每爬一层',
  shop_enter: '进入商店时', count_trigger: '累计计数达标时', on_zero_cost_played: '每回合打出第 1 张 0 费牌时',
};
const CMP = { mode: 'cards', tab: 'all', race: 'all', q: '', relicTab: 'ancient', relicSub: 'all', potionTab: 'all', up: false, onlyCol: false };
// 遗物大全分类（用户 m00544）：先古 / 基础 / 初始 / 商店 / 事件；基础再按普通→罕见→稀有分组
const RELIC_TAB_ORDER = ['ancient', 'basic', 'starter', 'shop', 'event'];
const RELIC_TAB_ZH = { ancient: '先古', basic: '基础', starter: '初始', shop: '商店', event: '事件' };
const RELIC_BASIC_RARITIES = ['common', 'uncommon', 'rare'];
const RELIC_SHORT_ZH = { starter: '初始', common: '普通', uncommon: '罕见', rare: '稀有', shop: '商店', event: '事件', ancient: '先古' };
const POTION_TABS = [['all', '全部'], ['common', '普通'], ['uncommon', '罕见'], ['rare', '稀有']];
const relicTabOf = (r) => {
  const k = r.rarity_key ?? r.rarity;
  return RELIC_BASIC_RARITIES.includes(k) ? 'basic' : k;
};

function closeCmpDetail() {
  document.getElementById('cmpDetailPop')?.remove();
}

function cmpGroupHtml(title, count) {
  return `<div class="cmpGroup"><span class="cgTitle">${escapeHtml(title)}（${count}）</span><span class="cgLine"></span></div>`;
}

function updateCmpCount(n, unit) {
  const el = document.getElementById('cmpCount');
  if (el) el.textContent = `共 ${n} ${unit}`;
}

function resetCmpScroll() {
  const sc = document.getElementById('cmpScroll');
  if (sc) sc.scrollTop = 0;
}

function cmpShellHtml(mode, placeholder, rightCtrlHtml, filterRowHtml, bodyId) {
  const sw = [
    ['cards', '卡牌', data.cards.size],
    ['relics', '遗物', data.relics.size],
    ['potions', '药水', data.potions.size],
  ].map(([k, lbl, cnt]) =>
    `<button type="button" class="cmpSwBtn${mode === k ? ' on' : ''}" data-cmpmode="${k}">${lbl}<i>${cnt}</i></button>`
  ).join('');
  return `<div class="cmpHead">
      <div class="cmpHeadRow">
        <div class="cmpSwitch">${sw}</div>
        <div class="cmpCtrl">
          <div class="cmpSearchWrap">
            <input class="cmpSearch" id="cmpSearch" placeholder="${placeholder}" autocomplete="off">
            <button type="button" class="cmpSearchClear" id="cmpSearchClear" aria-label="清空搜索">✕</button>
          </div>
          ${rightCtrlHtml}
          <span class="cmpCount" id="cmpCount"></span>
          <button type="button" class="deckCloseBtn" id="cmpBack">关闭</button>
        </div>
      </div>
      ${filterRowHtml}
    </div>
    <div class="cmpScroll" id="cmpScroll"><div id="${bodyId}"></div></div>`;
}

function bindCmpShell(onSearch) {
  document.querySelectorAll('.cmpSwBtn').forEach((b) => {
    b.onclick = () => {
      const m = b.dataset.cmpmode;
      if (m === 'cards') showCompendium();
      else if (m === 'relics') showRelicCompendium();
      else if (m === 'potions') showPotionCompendium();
    };
  });
  const box = document.getElementById('cmpSearch');
  const clr = document.getElementById('cmpSearchClear');
  const syncClr = () => clr && clr.classList.toggle('show', !!(box && box.value));
  if (box) {
    box.oninput = () => { CMP.q = box.value; syncClr(); onSearch(); };
  }
  if (clr) {
    clr.onclick = () => {
      if (box) { box.value = ''; box.focus(); }
      CMP.q = '';
      syncClr();
      onSearch();
    };
  }
  document.getElementById('cmpBack').onclick = () => { hideOverlay(); showClassSelect(); };
}

function openCmpCardDetail(id) {
  const def = data.cards.get(id);
  if (!def) return;
  closeCmpDetail();
  const owned = getCollectedSet().has(id);
  const rarZh = CARD_RARITY_ZH[def.rarity || 'common'] || (def.rarity || '');
  const raceMeta = def.race ? (data.balance?.races || []).find((r) => r.id === def.race) : null;
  const grpZh = raceMeta ? `${raceIconOf(def.race)} ${raceMeta.zh}` : (CLASS_ZH[cmpGroupOf(def)] || '');
  let synHtml = '';
  if (raceMeta) {
    if (raceMeta.unique_pool) {
      synHtml = `<div class="cmpDetSyn"><b>${raceIconOf(def.race)} ${raceMeta.zh} · 绝对唯一</b>每副牌组仅限携带 1 张，10 费扭转战局。</div>`;
    } else if ((raceMeta.tiers || []).length) {
      synHtml = `<div class="cmpDetSyn"><b>${raceIconOf(def.race)} ${raceMeta.zh}羁绊</b>${raceMeta.tiers.map((t) => `${t.count} 张：${escapeHtml(t.zh)}`).join('<br>')}</div>`;
    }
  }
  const pop = document.createElement('div');
  pop.id = 'cmpDetailPop';
  pop.className = 'cmpDetailBackdrop';
  pop.innerHTML = `<div class="cmpDetailPanel" role="dialog" aria-label="卡牌详情">
      <div class="cmpDetCardZoom">${renderPreviewCardHtml(id, false)}</div>
      <div class="cmpDetMeta">
        <span class="cmpDetPill">${escapeHtml(grpZh)}</span>
        <span class="cmpDetPill">${escapeHtml(rarZh)}</span>
        <span class="cmpDetPill ${owned ? 'owned' : 'unowned'}">${owned ? '✓ 已收录' : '未收录'}</span>
      </div>
      ${synHtml}
      <button type="button" class="deckCloseBtn" id="cmpDetClose">关闭</button>
    </div>`;
  document.body.appendChild(pop);
  pop.onclick = (e) => { if (e.target === pop) closeCmpDetail(); };
  document.getElementById('cmpDetClose').onclick = closeCmpDetail;
}

function openCmpRelicDetail(id) {
  const r = data.relics.get(id);
  if (!r) return;
  closeCmpDetail();
  const rk = r.rarity_key ?? r.rarity ?? 'common';
  const icon = (data.relicIcons && data.relicIcons[r.id]) || '';
  const emo = icon ? '' : (RELIC_EMOJI[r.id] || '🏺');
  const art = icon ? `<img src="${icon}" alt="">` : `<span style="font-size:44px">${emo}</span>`;
  const rarZh = RELIC_GROUP_ZH[rk] || RELIC_SHORT_ZH[rk] || rk;
  const pop = document.createElement('div');
  pop.id = 'cmpDetailPop';
  pop.className = 'cmpDetailBackdrop';
  pop.innerHTML = `<div class="cmpDetailPanel" role="dialog" aria-label="遗物详情">
      <div class="cmpDetArt">${art}</div>
      <h3 class="cmpDetTitle">${escapeHtml(r.zh)}</h3>
      <div class="cmpDetMeta"><span class="cmpDetPill">${escapeHtml(rarZh)}</span></div>
      <div class="cmpDetDesc">${escapeHtml(relicDesc(r.id) || '（无说明）')}</div>
      <button type="button" class="deckCloseBtn" id="cmpDetClose">关闭</button>
    </div>`;
  document.body.appendChild(pop);
  pop.onclick = (e) => { if (e.target === pop) closeCmpDetail(); };
  document.getElementById('cmpDetClose').onclick = closeCmpDetail;
}

function openCmpPotionDetail(id) {
  const def = data.potions.get(id);
  if (!def) return;
  closeCmpDetail();
  const rar = def.rarity || 'common';
  const rarZh = RARITY_ZH[rar] || rar;
  const pop = document.createElement('div');
  pop.id = 'cmpDetailPop';
  pop.className = 'cmpDetailBackdrop';
  pop.innerHTML = `<div class="cmpDetailPanel" role="dialog" aria-label="药水详情">
      <div class="cmpDetArt">${potionIcon(id, '')}</div>
      <h3 class="cmpDetTitle">${escapeHtml(T('potion.' + id + '.name'))}</h3>
      <div class="cmpDetMeta"><span class="cmpDetPill">${escapeHtml(rarZh)}药水</span></div>
      <div class="cmpDetDesc">${escapeHtml(T('potion.' + id + '.desc'))}</div>
      <button type="button" class="deckCloseBtn" id="cmpDetClose">关闭</button>
    </div>`;
  document.body.appendChild(pop);
  pop.onclick = (e) => { if (e.target === pop) closeCmpDetail(); };
  document.getElementById('cmpDetClose').onclick = closeCmpDetail;
}

function cmpCardHtml(id, collectedSet) {
  const def = data.cards.get(id);
  if (!def) return '';
  const up = !!(CMP.up && def.upgrade);
  const owned = collectedSet && collectedSet.has(id);
  return `<div class="cmpCardSlot" data-cid="${id}">${renderPreviewCardHtml(id, up, {
    cardTail: owned ? '<span class="cmpOwnedMark" title="已收录">✓</span>' : '',
  })}</div>`;
}

function cmpPotionHtml(id) {
  const def = data.potions.get(id);
  if (!def) return '';
  const rar = def.rarity || 'common';
  const img = data.potionIcons && data.potionIcons[id];
  const sym = POTION_ICON[id] ?? '💧';
  const inner = img ? `<img class="piImg" src="${img}" alt="" loading="lazy" decoding="async">` : sym;
  const iconHtml = `<span class="potionIcon r-${rar}${img ? ' hasImg' : ''}">${inner}</span>`;
  return `<div class="potionCmp r-${rar}" data-pid="${id}">
      <span class="pcRarTag">${RARITY_ZH[rar] || rar}</span>
      <div class="pcArt">${iconHtml}</div>
      <div class="pcName">${escapeHtml(T('potion.' + id + '.name'))}</div>
      <div class="pcDesc">${escapeHtml(T('potion.' + id + '.desc'))}</div>
    </div>`;
}

function renderPotionTabs() {
  const host = document.getElementById('potionTabs');
  if (!host) return;
  const countOf = (k) => k === 'all' ? data.potions.size
    : [...data.potions.values()].filter((p) => (p.rarity || 'common') === k).length;
  host.innerHTML = POTION_TABS.map(([k, lbl]) =>
    `<div class="cmpTab${CMP.potionTab === k ? ' on' : ''}" data-ptab="${k}">${lbl}（${countOf(k)}）</div>`
  ).join('');
  host.querySelectorAll('[data-ptab]').forEach((el) => {
    el.onclick = () => { CMP.potionTab = el.dataset.ptab; resetCmpScroll(); renderPotionTabs(); renderPotionBody(); };
  });
}

function renderPotionBody() {
  const q = (CMP.q || '').trim().toLowerCase();
  const tab = CMP.potionTab || 'all';
  const ids = [...data.potions.keys()].filter((id) => {
    const rar = data.potions.get(id)?.rarity || 'common';
    if (tab !== 'all' && rar !== tab) return false;
    if (!q) return true;
    const name = T('potion.' + id + '.name').toLowerCase();
    const desc = T('potion.' + id + '.desc').toLowerCase();
    return name.includes(q) || desc.includes(q) || id.toLowerCase().includes(q);
  });
  updateCmpCount(ids.length, '瓶');
  const host = document.getElementById('potionBody');
  if (!host) return;
  if (!ids.length) { host.innerHTML = '<div class="cmpEmpty">没有符合条件的药水。</div>'; return; }
  const order = tab === 'all' ? ['common', 'uncommon', 'rare'] : [tab];
  let html = '';
  for (const rar of order) {
    const group = ids
      .filter((id) => (data.potions.get(id)?.rarity || 'common') === rar)
      .sort((a, b) => T('potion.' + a + '.name').localeCompare(T('potion.' + b + '.name'), 'zh'));
    if (!group.length) continue;
    html += cmpGroupHtml((RARITY_ZH[rar] || rar) + '药水', group.length)
      + `<div class="cmpPotionGrid">${group.map(cmpPotionHtml).join('')}</div>`;
  }
  host.innerHTML = html;
  host.querySelectorAll('.potionCmp[data-pid]').forEach((el) => {
    el.onclick = () => openCmpPotionDetail(el.dataset.pid);
  });
}

function renderCmpTabs() {
  const sel = document.getElementById('cmpClassSel');
  if (sel && sel.value !== CMP.tab) sel.value = CMP.tab;
  const raceBox = document.getElementById('cmpRaceTabs');
  if (!raceBox) return;
  if (CMP.tab !== 'minion') { raceBox.innerHTML = ''; return; }
  const allMinions = [...data.cards.values()].filter((d) => cmpGroupOf(d) === 'minion');
  const races = (data.balance?.races || []);
  const btns = [
    `<button type="button" class="cmpSubTab${CMP.race === 'all' ? ' on' : ''}" data-r="all">全部（${allMinions.length}）</button>`,
    ...races.map((r) => {
      const cnt = allMinions.filter((d) => d.race === r.id).length;
      return `<button type="button" class="cmpSubTab raceIconTab${CMP.race === r.id ? ' on' : ''}" style="--rc:${r.color}" data-r="${r.id}" title="${r.zh}（${cnt}）">${raceIconOf(r.id)}<span>${r.zh}</span></button>`;
    }),
  ];
  raceBox.innerHTML = btns.join('');
  raceBox.querySelectorAll('.cmpSubTab').forEach((el) => {
    el.onclick = () => { CMP.race = el.dataset.r; resetCmpScroll(); renderCmpTabs(); renderCmpBody(); };
  });
}

function renderCmpBody() {
  const q = CMP.q.trim().toLowerCase();
  const col = collectionSummaryStats();
  const colSet = col.set;
  const hit = (id) => {
    const def = data.cards.get(id);
    if (!def) return false;
    if (CMP.tab && cmpGroupOf(def) !== CMP.tab) return false;
    if (CMP.tab === 'minion' && CMP.race && CMP.race !== 'all' && def.race !== CMP.race) return false;
    if (CMP.onlyCol && !colSet.has(id)) return false;
    if (!q) return true;
    return cardName(id, false).toLowerCase().includes(q)
      || cardDesc(id, false).toLowerCase().includes(q)
      || (def.upgrade && cardDesc(id, true).toLowerCase().includes(q))
      || id.toLowerCase().includes(q);
  };
  const list = [...data.cards.keys()].filter(hit);
  updateCmpCount(list.length, '张');
  const host = document.getElementById('cmpBody');
  if (!host) return;
  if (!list.length) { host.innerHTML = '<div class="cmpEmpty">没有符合条件的卡牌。</div>'; return; }
  let html = '';
  for (const rarity of CARD_RARITY_ORDER) {
    const group = list.filter((id) => (data.cards.get(id)?.rarity ?? 'common') === rarity);
    if (!group.length) continue;
    group.sort((a, b) => ((data.cards.get(a)?.cost ?? 0) - (data.cards.get(b)?.cost ?? 0))
      || cardName(a, false).localeCompare(cardName(b, false), 'zh'));
    html += cmpGroupHtml(CARD_RARITY_ZH[rarity] ?? rarity, group.length)
      + `<div class="cmpGrid">${group.map((id) => cmpCardHtml(id, colSet)).join('')}</div>`;
  }
  host.innerHTML = html;
  host.querySelectorAll('.cmpCardSlot[data-cid]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.cid;
      const def = data.cards.get(id);
      if (def && def.upgrade) openDeckCompare(id, false, '关闭');
      else openCmpCardDetail(id);
    };
  });
}

function showCompendium() {
  CMP.mode = 'cards';
  CMP.q = '';
  const col = collectionSummaryStats();
  const countOf = (c) => [...data.cards.values()].filter((d) => cmpGroupOf(d) === c).length;
  const avail = CLASS_ORDER.filter((c) => countOf(c) > 0);
  if (!CMP.tab || !avail.includes(CMP.tab)) CMP.tab = avail[0];
  const optsHtml = avail
    .map((c) => `<option value="${c}"${c === CMP.tab ? ' selected' : ''}>${CLASS_ZH[c]}（${countOf(c)}）</option>`)
    .join('');
  const rightCtrl = `<button type="button" class="upSwitch${CMP.up ? ' on' : ''}" id="cmpUpToggle" role="switch" aria-checked="${CMP.up ? 'true' : 'false'}">
      <span class="upTrack"><i class="upThumb"></i></span>
      <span class="upLbl">查看升级</span>
    </button>
    <button type="button" class="cmpChipBtn${CMP.onlyCol ? ' on' : ''}" id="cmpColOnly">${CMP.onlyCol ? '已收录 ✓' : '仅看已收录'}</button>`;
  const filterRow = `<div class="cmpFilterRow cmpTwoRow">
      <select class="cmpClassSel" id="cmpClassSel" aria-label="选择道途或分类">${optsHtml}</select>
      <div class="cmpSubTabs inlineRaceBar" id="cmpRaceTabs"></div>
      <div class="cmpColBar"><span class="cmpColPill">已收录 ${col.owned}/${col.total} · 魔神 ${col.dgOwned}/${col.dgTotal}</span></div>
    </div>`;
  showOverlay(cmpShellHtml('cards', '搜索卡名或效果…', rightCtrl, filterRow, 'cmpBody'));
  document.getElementById('ovBox').classList.add('wide', 'cmpMode');
  bindCmpShell(renderCmpBody);
  const classSel = document.getElementById('cmpClassSel');
  if (classSel) classSel.onchange = () => { CMP.tab = classSel.value; CMP.race = 'all'; resetCmpScroll(); renderCmpTabs(); renderCmpBody(); };
  const colBtn = document.getElementById('cmpColOnly');
  if (colBtn) colBtn.onclick = () => {
    CMP.onlyCol = !CMP.onlyCol;
    colBtn.textContent = CMP.onlyCol ? '已收录 ✓' : '仅看已收录';
    colBtn.classList.toggle('on', CMP.onlyCol);
    renderCmpBody();
  };
  const upBtn = document.getElementById('cmpUpToggle');
  if (upBtn) upBtn.onclick = () => {
    CMP.up = !CMP.up;
    upBtn.classList.toggle('on', CMP.up);
    upBtn.setAttribute('aria-checked', CMP.up ? 'true' : 'false');
    renderCmpBody();
  };
  renderCmpTabs();
  renderCmpBody();
}

function showPotionCompendium() {
  CMP.mode = 'potions';
  CMP.q = '';
  const filterRow = '<div class="cmpFilterRow"><div class="cmpTabs" id="potionTabs"></div></div>';
  showOverlay(cmpShellHtml('potions', '搜索药水名或效果…', '', filterRow, 'potionBody'));
  document.getElementById('ovBox').classList.add('wide', 'cmpMode');
  bindCmpShell(renderPotionBody);
  renderPotionTabs();
  renderPotionBody();
}

function relicCmpCardHtml(r) {
  const rk = r.rarity_key ?? r.rarity ?? 'common';
  const icon = (data.relicIcons && data.relicIcons[r.id]) || '';
  const emo = icon ? '' : (RELIC_EMOJI[r.id] || '🏺');
  const mark = icon ? `<img class="ri" src="${icon}" alt="" loading="lazy" decoding="async">`
    : `<span class="remoji">${emo}</span>`;
  return `<div class="relicCmpCard r-${rk}" data-rid="${r.id}">
      <div class="rcArt">${mark}</div>
      <div class="rcInfo">
        <div class="rcHead"><div class="rn">${escapeHtml(r.zh)}</div><span class="rcTag">${RELIC_SHORT_ZH[rk] || rk}</span></div>
        <div class="rd">${escapeHtml(relicDesc(r.id) || '（无说明）')}</div>
      </div>
    </div>`;
}

function renderRelicTabs() {
  const countOf = (t) => [...data.relics.values()].filter((r) => relicTabOf(r) === t).length;
  const host = document.getElementById('relicTabs');
  if (!host) return;
  host.innerHTML = RELIC_TAB_ORDER.map((t) =>
    `<div class="cmpTab${t === CMP.relicTab ? ' on' : ''}" data-rtab="${t}">${RELIC_TAB_ZH[t]}（${countOf(t)}）</div>`).join('');
  host.querySelectorAll('[data-rtab]').forEach((el) => {
    el.onclick = () => { CMP.relicTab = el.dataset.rtab; CMP.relicSub = 'all'; resetCmpScroll(); renderRelicTabs(); renderRelicBody(); };
  });
  const sub = document.getElementById('relicSubTabs');
  if (!sub) return;
  if (CMP.relicTab !== 'basic') { sub.innerHTML = ''; return; }
  const basics = [...data.relics.values()].filter((r) => relicTabOf(r) === 'basic');
  sub.innerHTML = [
    `<div class="cmpSubTab${CMP.relicSub === 'all' ? ' on' : ''}" data-rsub="all">全部（${basics.length}）</div>`,
    ...RELIC_BASIC_RARITIES.map((k) => {
      const cnt = basics.filter((r) => (r.rarity_key ?? r.rarity) === k).length;
      return `<div class="cmpSubTab${CMP.relicSub === k ? ' on' : ''}" data-rsub="${k}">${RELIC_SHORT_ZH[k]}（${cnt}）</div>`;
    }),
  ].join('');
  sub.querySelectorAll('[data-rsub]').forEach((el) => {
    el.onclick = () => { CMP.relicSub = el.dataset.rsub; resetCmpScroll(); renderRelicTabs(); renderRelicBody(); };
  });
}

function renderRelicBody() {
  const q = (CMP.q || '').trim().toLowerCase();
  const tab = CMP.relicTab || 'ancient';
  const all = [...data.relics.values()].filter((r) => {
    if (relicTabOf(r) !== tab) return false;
    const rk = r.rarity_key ?? r.rarity;
    if (tab === 'basic' && CMP.relicSub && CMP.relicSub !== 'all' && rk !== CMP.relicSub) return false;
    if (!q) return true;
    return r.zh.toLowerCase().includes(q)
      || (relicDesc(r.id) || '').toLowerCase().includes(q)
      || r.id.toLowerCase().includes(q);
  });
  updateCmpCount(all.length, '件');
  const host = document.getElementById('relicBody');
  if (!host) return;
  if (!all.length) { host.innerHTML = '<div class="cmpEmpty">没有符合条件的遗物。</div>'; return; }
  let html = '';
  const rarities = tab === 'basic'
    ? (CMP.relicSub && CMP.relicSub !== 'all' ? [CMP.relicSub] : RELIC_BASIC_RARITIES)
    : null;
  if (rarities) {
    for (const rarity of rarities) {
      const group = all.filter((r) => (r.rarity_key ?? r.rarity) === rarity);
      if (!group.length) continue;
      group.sort((a, b) => a.zh.localeCompare(b.zh, 'zh'));
      html += cmpGroupHtml(RELIC_GROUP_ZH[rarity], group.length)
        + '<div class="relicCmpGrid">' + group.map(relicCmpCardHtml).join('') + '</div>';
    }
  } else {
    all.sort((a, b) => a.zh.localeCompare(b.zh, 'zh'));
    html = cmpGroupHtml(RELIC_GROUP_ZH[tab] || RELIC_TAB_ZH[tab], all.length)
      + '<div class="relicCmpGrid">' + all.map(relicCmpCardHtml).join('') + '</div>';
  }
  host.innerHTML = html;
  host.querySelectorAll('.relicCmpCard[data-rid]').forEach((el) => {
    el.onclick = () => openCmpRelicDetail(el.dataset.rid);
  });
}

function showRelicCompendium() {
  CMP.mode = 'relics';
  CMP.q = '';
  if (!RELIC_TAB_ORDER.includes(CMP.relicTab)) CMP.relicTab = 'ancient';
  const filterRow = '<div class="cmpFilterRow"><div class="cmpTabs" id="relicTabs"></div></div><div class="cmpSubTabs" id="relicSubTabs"></div>';
  showOverlay(cmpShellHtml('relics', '搜索遗物名或效果…', '', filterRow, 'relicBody'));
  document.getElementById('ovBox').classList.add('wide', 'cmpMode');
  bindCmpShell(renderRelicBody);
  renderRelicTabs();
  renderRelicBody();
}

let flashTimer = null;
function flash(msg) {
  let el = document.getElementById('flash');
  if (!el) {
    el = document.createElement('div');
    el.id = 'flash';
    el.style.cssText = 'position:fixed;left:50%;top:60px;transform:translateX(-50%);background:#3a2020;color:#f0c0c0;border:1px solid #6a3a3a;padding:7px 16px;border-radius:8px;z-index:99;font-size:14.5px';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.style.display = 'none'; }, 1600);
}

/**
 * 手机上把「随从 / 符」区从战场里搬到手牌区上方（m07481）。
 * 原因：战场要放「敌人 + 玩家 + 随从」三块，在 390×844 里怎么压都放不下，
 * 而随从恰恰是玩家要不停点选的东西 —— 让它跟手牌一起固定在屏幕下半部分，
 * 战场就只剩敌人与玩家两块，正好一屏放得下。桌面维持原样（随从在玩家卡片右侧）。
 */
function layoutForScreen() {
  const col = document.getElementById('summonCol');
  const playerRow = document.getElementById('playerRow');
  const handArea = document.getElementById('handArea');
  const handRow = document.getElementById('handRow');
  const potionBar = document.getElementById('potionBar');
  const handSide = document.getElementById('handSide');
  const btnEnd = document.getElementById('btnEnd');
  if (!col || !playerRow || !handArea || !handRow || !potionBar || !handSide || !btnEnd) return;
  if (touchMode()) {
    if (col.parentElement !== handArea) handArea.insertBefore(col, handRow);
    // 药水槽挪进「牌堆计数 + 结束回合」那一行，省下一整行高度
    if (potionBar.parentElement !== handSide) handSide.insertBefore(potionBar, btnEnd);
  } else {
    if (col.parentElement !== playerRow) playerRow.appendChild(col);
    if (potionBar.parentElement !== handRow) handRow.insertBefore(potionBar, document.getElementById('hand'));
  }
  // 牌堆计数在手机上只用单字（抽/弃/耗），否则「抽牌堆 5 弃牌堆 0 消耗堆 0 + 药水 + 结束回合」
  // 一行放不下，会折行并把「结束回合」挤成两行。
  document.querySelectorAll('#handSide .pileBtn').forEach((sp) => {
    const b = sp.querySelector('b');
    if (!b) return;
    if (sp.dataset.full === undefined) sp.dataset.full = sp.textContent.replace(/\s*\d+\s*$/, '');
    sp.firstChild.textContent = touchMode() ? sp.dataset.full.slice(0, 1) : sp.dataset.full;
  });
}

document.getElementById('btnEnd').onclick = endTurn;
// 手机上「结束回合」不该还写着键盘快捷键（m07481）。顺带把选中/取消的提示补上。
if (touchMode()) {
  document.getElementById('btnEnd').textContent = '结束回合';
  // 点战场空白处 = 取消选中（点到敌人或随从由它们自己的 handler 处理）
  document.getElementById('board').addEventListener('click', (ev) => {
    if (ev.target.closest && ev.target.closest('.enemy,.unit')) return;
    clearTapSelection();
  });
}
window.addEventListener('resize', () => { layoutForScreen(); if (G.state) render(); });
document.getElementById('btnRestart').onclick = () => { resetUiTransientState(); hideOverlay(); G.run = null; G.state = null; showClassSelect(); };
document.getElementById('btnMap').onclick = showBattleMap;
document.getElementById('btnDeck').onclick = showDeck;
document.querySelectorAll('.pileBtn').forEach((b) => { b.onclick = () => showPile(b.dataset.pile); });
document.getElementById('btnLog').onclick = () => document.getElementById('logPanel').classList.toggle('on');
const muteBtn = document.getElementById('btnMute');
if (muteBtn) muteBtn.onclick = () => SFX.toggle();
SFX.syncBtn();
document.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const ovOn = document.getElementById('ov')?.classList.contains('on');
  const mapOn = document.getElementById('mapPanel')?.classList.contains('on');
  if (e.code === 'Escape') {
    if (document.getElementById('cmpDetailPop')) { closeCmpDetail(); return; }
    if (document.getElementById('deckCmpPop')) { closeDeckCompare(); return; }
    if (ovOn) {
      const cb = document.getElementById('ovClose') || document.getElementById('cmpBack') || document.getElementById('ovErr');
      if (cb) cb.click();
      return;
    }
    if (mapOn && G.battleMapOpen) { closeBattleMap(); return; }
    cancelDrag(); G.sel = null; G.atkMinion = null; G.potionSel = null; render();
    return;
  }
  if (ovOn || mapOn) return;
  if (PVP.stage === 'battle') {
    if (e.code === 'Space') { e.preventDefault(); pvpEndTurn(); }
    return;
  }
  const st = G.state;
  if (!st || G.busy || isOver(st)) return;
  if (e.code === 'Space' || e.code === 'KeyE') {
    e.preventDefault();
    endTurn();
    return;
  }
  if (e.code === 'KeyD') { e.preventDefault(); showDeck(); return; }
  if (e.code === 'KeyM') { e.preventDefault(); showBattleMap(); return; }
  if (/^[1-9]$/.test(e.key)) {
    const idx = Number(e.key) - 1;
    const card = st.hand[idx];
    if (!card) return;
    if (st.pendingPick) { onHandPick(idx); return; }
    const def = data.cards.get(card.defId);
    if (!def || def.unplayable) { flash('这张牌不能打出'); return; }
    const cost = effectiveCardCost(card, st);
    if (cost !== -1 && st.energy < cost) { flash('法力不够'); return; }
    if (getStatus(st.player, 'entangle') > 0 && def.type === 'attack') { flash('纠缠状态本回合不能打出攻击牌'); return; }
    if (G.sel && G.sel.uid === card.uid) {
      if (!isSingleTarget(card) || loneEnemy()) {
        const c = G.sel; G.sel = null;
        doPlay(c, isSingleTarget(c) ? loneEnemy() : null, document.querySelector('#hand .card[data-i="' + idx + '"]'));
      } else {
        flash('请点击一个敌方目标');
      }
      return;
    }
    G.sel = card; G.potionSel = null; G.atkMinion = null;
    SFX.play('card');
    render();
    return;
  }
  if (e.code === 'Enter' && G.sel && !st.pendingPick) {
    if (!isSingleTarget(G.sel) || loneEnemy()) {
      const c = G.sel; G.sel = null;
      doPlay(c, isSingleTarget(c) ? loneEnemy() : null);
    } else {
      flash('多个敌人时请点击目标');
    }
  }
});

layoutForScreen();
resumeTip = loadSave();
showClassSelect();

// 仅保留只读控制台访问钩子（战斗中不在页面插入任何导出按钮，仅胜利/失败结算界面提供导出）
window.__REC = { get: () => G.actionLog, download: () => downloadHumanTrace() };
// v70b：全局错误兜底 —— 运行期异常在页面内显示出来，避免出现「空白界面」无从反馈
window.addEventListener('error', (ev) => {
  try {
    const msg = (ev && (ev.message || (ev.error && ev.error.message))) || '未知错误';
    console.error('[全局错误]', ev && ev.error ? ev.error : ev);
    if (typeof showOverlay === 'function') {
      showOverlay(`<h2>出错了</h2><p style="color:#f0a0a0">${msg}</p>
        <p style="color:var(--fg3)">请把这条错误信息（或按 F12 看 Console）发给开发者。</p>
        <button class="primary" id="ovErr">关闭</button>`);
      const b = document.getElementById('ovErr');
      if (b) b.onclick = () => hideOverlay();
    }
  } catch { /* ignore */ }
});

// 战斗录制已整合进 G.actionLog，仅胜利/失败结算页提供导出。

