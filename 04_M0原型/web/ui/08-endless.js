// ═══════════════════════════════════════════════════════════════
// v1.6.0 无尽模式：N10 通关存档保留、解锁、无尽大厅、档案查看与标题工具
// ═══════════════════════════════════════════════════════════════

const N10_CLEARS_KEY = 'daotu.n10clears.v1';
const ENDLESS_UNLOCK_KEY = 'daotu.endless.unlocked.v1';
const N10_CLEARS_MAX = 15;

function getN10Clears() {
  try {
    const raw = localStorage.getItem(N10_CLEARS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function writeN10Clears(list) {
  try {
    localStorage.setItem(N10_CLEARS_KEY, JSON.stringify(list.slice(0, N10_CLEARS_MAX)));
  } catch (e) { /* 隐私模式忽略 */ }
}

function isEndlessUnlocked() {
  try {
    if (localStorage.getItem(ENDLESS_UNLOCK_KEY) === '1') return true;
  } catch (e) { /* ignore */ }
  return getN10Clears().length > 0;
}

function unlockEndlessFlag() {
  try { localStorage.setItem(ENDLESS_UNLOCK_KEY, '1'); } catch (e) { /* ignore */ }
}

function endlessArchiveSig(snap) {
  const deck = [...(snap.deck || [])].sort().join(',');
  const up = [...(snap.upgraded || [])].sort().join(',');
  const rel = [...(snap.relics || [])].sort().join(',');
  return `${snap.classId}|${snap.maxHp}|${snap.gold}|${deck}|${up}|${rel}`;
}

/** 生成用于无尽模式的当前层/轮标题 */
function runActTitle(run) {
  if (!run) return '';
  const act = Math.max(1, Math.min(3, Number(run.act || 1)));
  if (run.endless) {
    const loop = Math.max(1, Math.floor(run.endlessLoop || 1));
    const names = (typeof ENDLESS_ACT_NAMES !== 'undefined' && ENDLESS_ACT_NAMES.length)
      ? ENDLESS_ACT_NAMES
      : ['妖域余劫', '深渊劫阵', '混沌天劫'];
    return `无尽第 ${loop} 轮 · 第 ${act} 层 · ${names[act - 1] || ''}`;
  }
  return ACT_NAMES[act - 1] ?? '';
}

/** 将 N10 通关构筑保存为可反复读取的无尽档案（去重，最多 15 份） */
function saveN10ClearArchive(run) {
  if (!run || G.testMode || run.endless || (run.ascension ?? 0) < 10) return null;
  unlockEndlessFlag();
  const snapshot = {
    classId: run.classId,
    maxHp: Math.max(1, Math.floor(run.maxHp || 80)),
    gold: Math.max(0, Math.floor(run.gold || 0)),
    deck: [...(run.deck || [])],
    upgraded: [...(run.upgraded || [])],
    relics: [...(run.relics || [])],
    potions: [...(run.potions || [])],
    potionSlots: Math.max(0, Math.floor(run.potionSlots ?? 3)),
    enchants: Array.isArray(run.enchants) ? run.enchants.map((e) => ({ ...e })) : [],
    cardRemovalCost: Math.max(0, Math.floor(run.cardRemovalCost ?? 75)),
    flags: run.flags ? JSON.parse(JSON.stringify(run.flags)) : {},
  };
  const sig = endlessArchiveSig(snapshot);
  const list = getN10Clears();
  const dup = list.find((a) => a && a.sig === sig);
  if (dup) {
    dup.ts = Date.now();
    dup.ver = VERSION;
    writeN10Clears(list);
    return dup;
  }
  const synergies = typeof activeRaceSynergies === 'function'
    ? activeRaceSynergies(data, snapshot.deck).filter((r) => r.activeTier > 0).map((r) => `${r.icon}${r.zh}(${r.count})`)
    : [];
  const entry = {
    id: `n10_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    sig,
    ts: Date.now(),
    ver: VERSION,
    bestLoop: 0,
    bestFloors: 0,
    synergies,
    snapshot,
  };
  list.unshift(entry);
  if (list.length > N10_CLEARS_MAX) list.length = N10_CLEARS_MAX;
  writeN10Clears(list);
  return entry;
}

/** 无尽失败结算时刷新对应档案的最高轮次/节点记录 */
function updateN10ClearBest(run) {
  if (!run || !run.endless || !run.endlessSourceId) return;
  const list = getN10Clears();
  const item = list.find((a) => a && a.id === run.endlessSourceId);
  if (!item) return;
  const loop = Math.max(1, Math.floor(run.endlessLoop || 1));
  const floors = Math.max(0, Math.floor(run.floorsCleared || 0));
  if (loop > (item.bestLoop || 0) || (loop === (item.bestLoop || 0) && floors > (item.bestFloors || 0))) {
    item.bestLoop = loop;
    item.bestFloors = floors;
    writeN10Clears(list);
  }
}

function deleteN10ClearArchive(id) {
  const list = getN10Clears().filter((a) => a && a.id !== id);
  writeN10Clears(list);
}

/** 从指定 N10 档案克隆一份全新的无尽模式开局（原档案保持不变） */
function startEndlessFromClear(id) {
  const entry = getN10Clears().find((a) => a && a.id === id);
  if (!entry || !entry.snapshot) {
    flash('未找到对应通关存档');
    return;
  }
  G.rng = newRng();
  G.run = createEndlessRunFromClear(data, entry.snapshot, G.rng, entry.id);
  G.state = null;
  G.sel = null;
  G.busy = false;
  G.classId = G.run.classId;
  G.ascension = G.run.ascension ?? 10;
  G.trace = [];
  recReset(G.run);
  recordDiscoveredCards(G.run.deck || []);
  clearSave();
  delete document.body.dataset.battleBg;
  hideOverlay();
  renderTop();
  playerStartPending(() => step());
}

/** 预览某份 N10 通关存档的卡组 */
function showEndlessDeck(id) {
  const entry = getN10Clears().find((a) => a && a.id === id);
  if (!entry || !entry.snapshot) return;
  const snap = entry.snapshot;
  const clsZh = CLASSES.find((c) => c.id === snap.classId)?.zh || snap.classId;
  const ups = new Map();
  for (const cid of snap.upgraded || []) ups.set(cid, (ups.get(cid) || 0) + 1);
  const grouped = new Map();
  for (const cid of snap.deck || []) {
    const nUp = ups.get(cid) || 0;
    const isUp = nUp > 0;
    if (isUp) ups.set(cid, nUp - 1);
    const key = `${cid}#${isUp ? 1 : 0}`;
    const prev = grouped.get(key);
    if (prev) prev.n++;
    else grouped.set(key, { id: cid, up: isUp, n: 1 });
  }
  const costOf = (cid) => { const c = data.cards.get(cid)?.cost; return typeof c === 'number' ? c : 99; };
  const items = [...grouped.values()].sort((a, b) => costOf(a.id) - costOf(b.id) || cardName(a.id).localeCompare(cardName(b.id)));
  const cardsHtml = items.map((d) => {
    const countBadge = d.n > 1 ? `<span class="deckCount">×${d.n}</span>` : '';
    const html = renderPreviewCardHtml(d.id, d.up, { attr: ' style="cursor:default"', cardTail: countBadge });
    return `<div class="deckCardWrap">${html}</div>`;
  }).join('');
  showOverlay(`<h2>${escapeHtml(clsZh)} · 通关存档卡组（${(snap.deck || []).length} 张）</h2>
    <div class="deckGrid deckGridCard">${cardsHtml}</div>
    <div style="margin-top:14px;display:flex;gap:10px;justify-content:center">
      <button class="primary" id="edStart">开启无尽</button>
      <button class="btn" id="edBack">返回档案列表</button>
    </div>`);
  document.getElementById('ovBox').classList.add('wide');
  document.getElementById('edStart').onclick = () => startEndlessFromClear(id);
  document.getElementById('edBack').onclick = () => showEndlessLobby();
}

/** 无尽模式存档选择大厅 */
function showEndlessLobby() {
  const list = getN10Clears();
  const unlocked = isEndlessUnlocked();
  const cardsHtml = list.map((a) => {
    const snap = a.snapshot || {};
    const clsZh = CLASSES.find((c) => c.id === snap.classId)?.zh || snap.classId || '未知';
    const d = new Date(a.ts || Date.now());
    const dt = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const bestTxt = a.bestLoop > 0
      ? `最佳无尽：第 ${a.bestLoop} 轮 · ${a.bestFloors || 0} 节点`
      : '尚未挑战无尽';
    const synTxt = (a.synergies && a.synergies.length)
      ? `<div class="elSyn">${a.synergies.map((s) => `<span>${escapeHtml(s)}</span>`).join('')}</div>`
      : '';
    const relHtml = (snap.relics || []).slice(0, 14).map((rid) => {
      const tip = `<b>${escapeHtml(relicName(rid))}</b>${escapeHtml(relicDesc(rid) || '')}`.replace(/"/g, '&quot;');
      return `<span class="relicChip hasIcon" data-tip="${tip}">${relicMark(rid)}</span>`;
    }).join('') + ((snap.relics || []).length > 14 ? `<span class="elMore">+${snap.relics.length - 14}</span>` : '');
    return `<div class="elCard" data-id="${escapeHtml(a.id)}">
      <div class="elHead">
        <div class="elAvatar">${classAvatar(snap.classId)}</div>
        <div class="elTitle">
          <b>${escapeHtml(clsZh)} · 渡劫存档</b>
          <span class="elDate">${dt}</span>
        </div>
        <span class="elBest${a.bestLoop > 0 ? ' hasBest' : ''}">${escapeHtml(bestTxt)}</span>
      </div>
      <div class="elStats">
        <span>♥ 上限 ${snap.maxHp || 0}</span>
        <span>🃏 卡组 ${(snap.deck || []).length} 张</span>
        <span>🏺 遗物 ${(snap.relics || []).length} 件</span>
        <span>◈ 金币 ${snap.gold || 0}</span>
      </div>
      ${synTxt}
      <div class="elRelics">${relHtml || '<span class="elDate">无遗物</span>'}</div>
      <div class="elBtns">
        <button class="primary" data-act="start" data-id="${escapeHtml(a.id)}">开启无尽</button>
        <button class="btn" data-act="deck" data-id="${escapeHtml(a.id)}">查看卡组</button>
        <button class="btn elDel" data-act="del" data-id="${escapeHtml(a.id)}">删除</button>
      </div>
    </div>`;
  }).join('');

  const emptyHtml = unlocked
    ? '<p class="elEmpty">暂无保留的渡劫通关存档。再次通关 N10 后会自动保存在这里。</p>'
    : '<p class="elEmpty">通关一次 N10（渡劫）后解锁无尽模式，并自动保留你的通关存档。</p>';

  showOverlay(`<div class="elWrap">
    <h2>♾ 无尽模式</h2>
    <p class="elSub">选择一份渡劫通关存档开启无尽试炼；每轮敌方生命 +45%、伤害 +20% 并叠加强化词缀。原始存档始终保留。</p>
    <div class="elList">${cardsHtml || emptyHtml}</div>
    <div style="margin-top:14px;display:flex;justify-content:center">
      <button class="btn" id="elBack">返回主界面</button>
    </div>
  </div>`);
  document.getElementById('ovBox').classList.add('wide');
  document.getElementById('elBack').onclick = () => { hideOverlay(); showClassSelect(); };
  document.querySelectorAll('.elCard button[data-act]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.id;
      const act = btn.dataset.act;
      if (act === 'start') startEndlessFromClear(id);
      else if (act === 'deck') showEndlessDeck(id);
      else if (act === 'del') {
        if (!window.confirm('确定删除这份渡劫通关存档？删除后无法恢复。')) return;
        deleteN10ClearArchive(id);
        showEndlessLobby();
      }
    };
  });
}
