// ═══════════════════════════════════════════════════════════════
// v1.3.0 拓展模块：战场全词条徽章 / PvP 羁绊 / 图鉴收藏 / 战绩墙 / 首次战斗引导
// ═══════════════════════════════════════════════════════════════

const COLLECTION_KEY = 'daotu.collection.v1';
const HISTORY_KEY = 'daotu.history.v1';
const GUIDE_KEY = 'daotu.guide.v1';

/** 收集已见过/获取过的卡牌 ID 到本地图鉴进度 */
function getCollectedSet() {
  try {
    const raw = localStorage.getItem(COLLECTION_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set();
  }
}

function recordDiscoveredCards(cardIds) {
  if (!Array.isArray(cardIds) || !cardIds.length) return;
  try {
    const set = getCollectedSet();
    let changed = false;
    for (const id of cardIds) {
      if (id && data.cards.has(id) && !set.has(id)) {
        set.add(id);
        changed = true;
      }
    }
    if (changed) localStorage.setItem(COLLECTION_KEY, JSON.stringify([...set]));
  } catch (e) { /* 隐私模式忽略 */ }
}

function collectionSummaryStats() {
  const set = getCollectedSet();
  let total = 0;
  let owned = 0;
  let dgTotal = 0;
  let dgOwned = 0;
  for (const c of data.cards.values()) {
    total++;
    if (set.has(c.id)) owned++;
    if (c.race === 'demongod') {
      dgTotal++;
      if (set.has(c.id)) dgOwned++;
    }
  }
  return { total, owned, dgTotal, dgOwned, set };
}

/** 战绩墙本地记录（最多保留最近 30 局） */
function getRunHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function recordRunHistory(outcome) {
  const run = G.run;
  if (!run || G.testMode || run.__histSaved) return;
  run.__histSaved = true;
  try {
    recordDiscoveredCards(run.deck || []);
    const list = getRunHistory();
    const synergies = typeof activeRaceSynergies === 'function'
      ? activeRaceSynergies(data, run.deck || []).filter((r) => r.activeTier > 0).map((r) => `${r.icon}${r.zh}(${r.count})`)
      : [];
    const entry = {
      ts: Date.now(),
      classId: run.classId,
      ascension: run.ascension ?? 0,
      endless: !!run.endless,
      endlessLoop: run.endless ? (run.endlessLoop || 1) : 0,
      outcome,
      act: run.act ?? 1,
      node: (run.nodeIndex ?? 0) + 1,
      deckCount: (run.deck || []).length,
      relicCount: (run.relics || []).length,
      synergies,
      ver: VERSION,
    };
    list.unshift(entry);
    if (list.length > 30) list.length = 30;
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch (e) { /* ignore */ }
}

function showHistoryWall() {
  const list = getRunHistory();
  const col = collectionSummaryStats();
  const wins = list.filter((x) => x.outcome === 'victory').length;
  const rate = list.length ? Math.round((wins / list.length) * 100) + '%' : '—';
  const rows = list.map((h) => {
    const clsZh = (CLASSES.find((c) => c.id === h.classId)?.zh) || h.classId;
    const isWin = h.outcome === 'victory';
    const d = new Date(h.ts);
    const dt = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const asc = h.endless ? `无尽第${h.endlessLoop || 1}轮` : (h.ascension > 0 ? `N${h.ascension}` : '基准');
    const synTxt = (h.synergies && h.synergies.length) ? ` · ${h.synergies.join(' ')}` : '';
    return `<div class="histItem ${isWin ? 'win' : 'lose'}">
      <div><b>${isWin ? '🎉 通关' : '💀 阵亡'} · ${clsZh}</b> <span class="histMeta">(${asc} · 第${h.act}层第${h.node}节)</span>
        <div class="histMeta">卡组 ${h.deckCount} 张 · 遗物 ${h.relicCount} 件${synTxt}</div>
      </div>
      <div class="histMeta">${dt}</div>
    </div>`;
  }).join('');
  showOverlay(`<h2>试炼战绩</h2>
    <div class="histSummary">
      <div class="histStat"><span>总场次</span><b>${list.length}</b></div>
      <div class="histStat"><span>通关次数</span><b>${wins}</b></div>
      <div class="histStat"><span>通关率</span><b>${rate}</b></div>
      <div class="histStat"><span>卡牌收录</span><b>${col.owned}/${col.total}</b></div>
      <div class="histStat"><span>魔神收录</span><b>${col.dgOwned}/${col.dgTotal}</b></div>
    </div>
    <div class="histList">${rows || '<p style="color:var(--fg3);text-align:center">暂无完整对局记录</p>'}</div>
    <div style="margin-top:14px;display:flex;gap:8px;justify-content:center">
      ${list.length ? '<button class="btn" id="histClear">清空战绩</button>' : ''}
      <button class="primary" id="ovClose">关闭</button>
    </div>`);
  document.getElementById('ovBox').classList.add('wide');
  const cb = document.getElementById('histClear');
  if (cb) cb.onclick = () => {
    try { localStorage.removeItem(HISTORY_KEY); } catch (e) {}
    showHistoryWall();
  };
  document.getElementById('ovClose').onclick = () => { hideOverlay(); showClassSelect(); };
}

/** 首次战斗 3 步轻引导条（可跳过，完成后持久化不再打扰） */
const BATTLE_GUIDE_STEPS = [
  '拖动或点击手牌打出，法力每回合自动 +1（上限 10）',
  '高亮己方随从可先点自己再点敌人攻击；同种族 2/3/5 张激活羁绊',
  '操作完成后按空格或点「结束回合」进入敌方回合',
];
let battleGuideStep = 0;

function dismissBattleGuide() {
  try { localStorage.setItem(GUIDE_KEY, '1'); } catch (e) {}
  document.getElementById('guideBar')?.remove();
}

function renderBattleGuideBar() {
  document.getElementById('guideBar')?.remove();
  try {
    if (localStorage.getItem(GUIDE_KEY) || G.testMode || !G.state) return;
  } catch (e) { return; }
  const board = document.getElementById('board');
  if (!board) return;
  const bar = document.createElement('div');
  bar.id = 'guideBar';
  const total = BATTLE_GUIDE_STEPS.length;
  const txt = BATTLE_GUIDE_STEPS[battleGuideStep] || BATTLE_GUIDE_STEPS[0];
  bar.innerHTML = `<span class="gStep">引导 ${battleGuideStep + 1}/${total}</span>`
    + `<span class="gTxt">${txt}</span>`
    + `<button class="primary" id="btnGuideNext">${battleGuideStep + 1 < total ? '下一步' : '知道了'}</button>`
    + `<button class="btn" id="btnGuideSkip">跳过</button>`;
  board.insertBefore(bar, board.firstChild);
  document.getElementById('btnGuideNext').onclick = () => {
    if (battleGuideStep + 1 < total) {
      battleGuideStep++;
      renderBattleGuideBar();
    } else {
      dismissBattleGuide();
    }
  };
  document.getElementById('btnGuideSkip').onclick = dismissBattleGuide;
}

function maybeShowBattleGuide() {
  battleGuideStep = 0;
  renderBattleGuideBar();
}

/** PvP / PvE 通用：按 raceCounts 生成种族羁绊胶囊条 */
function renderRaceSynergyFromCounts(counts, compact) {
  if (!counts || typeof counts !== 'object') return '';
  const metas = data.balance?.races || [];
  const out = [];
  for (const m of metas) {
    const cnt = counts[m.id] || 0;
    if (cnt <= 0) continue;
    const tiers = (m.tiers || []).map((t) => ({ ...t, active: cnt >= t.count }));
    const activeTier = tiers.reduce((acc, t) => (t.active ? Math.max(acc, t.count) : acc), 0);
    const active = activeTier > 0;
    const next = tiers.find((t) => !t.active);
    const tierBadge = m.unique_pool
      ? '<i class="rcTier">唯一</i>'
      : active
        ? `<i class="rcTier">${activeTier}阶</i>`
        : (next ? `<i class="rcTier">${cnt}/${next.count}</i>` : '');
    const tipLines = tiers.map((t) => `${t.active ? '✔' : '○'} ${t.count}张：${escapeHtml(t.zh)}`).join('<br>');
    const tip = `<b>${m.icon} ${m.zh}（${cnt}张）</b><br>${tipLines}`.replace(/"/g, '&quot;');
    out.push(`<span class="raceChip${active ? ' on' : ''}" style="--rc:${m.color}" data-tip="${tip}"><span>${m.icon}</span><span>${compact ? m.zh.slice(0, 2) : m.zh}</span><b class="rcCnt">${cnt}</b>${tierBadge}</span>`);
  }
  return out.join('');
}

/** PvE 与 PvP 共用：汇总随从战场全部词条角标、光环类与悬停名称 */
function minionKeywordBadges(s, def, raceCounts) {
  const kws = new Set([...((def && def.keywords) || []), ...(s.grantedKeywords || [])]);
  const race = s.race || (def && def.race);
  if (raceCounts) {
    if (race === 'human' && (raceCounts.human || 0) >= 3) kws.add('coop');
    if (race === 'demon' && (raceCounts.demon || 0) >= 3) kws.add('lifesteal');
  }
  const hasTaunt = kws.has('taunt');
  const hasShield = kws.has('divine_shield') && !s.shieldUsed;
  const hasReborn = kws.has('reborn') && !s.rebornUsed;
  const hasMulti = kws.has('multi') || kws.has('windfury');
  const hasEvadeKw = kws.has('evade');
  const evadeLeft = hasEvadeKw ? (s.evadeCharges ?? 2) : 0;
  const hasEvade = evadeLeft > 0;
  const hasShieldBreak = kws.has('shield_break');
  const hasConfuse = kws.has('confuse');
  const hasCoop = kws.has('coop');
  const hasLifesteal = kws.has('lifesteal');
  const hasAppraise = kws.has('appraise');
  const hasBrew = kws.has('brew');
  const wisdomVal = (def && def.wisdom) || 0;

  const extraCls = [
    hasTaunt ? 'taunt' : '',
    hasShield ? 'shield' : '',
    hasReborn ? 'reborn' : '',
    hasMulti ? 'multi' : '',
    hasEvade ? 'evade' : '',
    hasShieldBreak ? 'shieldbreak' : '',
  ].filter(Boolean);

  const kwTags = [
    hasTaunt ? '挑衅' : '',
    hasShield ? '金身' : '',
    hasReborn ? '复活' : '',
    hasMulti ? '连击' : '',
    hasEvade ? `遁形(${evadeLeft})` : '',
    hasShieldBreak ? '屏蔽' : '',
    hasConfuse ? '迷失' : '',
    hasCoop ? '连携' : '',
    wisdomVal > 0 ? `智慧(${wisdomVal})` : '',
    hasLifesteal ? '吸血' : '',
    hasAppraise ? '鉴宝' : '',
    hasBrew ? '酿酒' : '',
  ].filter(Boolean);

  const badges = [
    hasTaunt ? '<i class="ukw kw-taunt" title="挑衅">🛡</i>' : '',
    hasReborn ? '<i class="ukw kw-reborn" title="复活">✦</i>' : '',
    hasMulti ? '<i class="ukw kw-multi" title="连击">×2</i>' : '',
    hasEvade ? `<i class="ukw kw-evade" title="遁形：免疫剩余 ${evadeLeft} 次常规物理伤害">遁${evadeLeft}</i>` : '',
    hasShieldBreak ? '<i class="ukw kw-shieldbreak" title="屏蔽：每回合开始随机清除敌方 1 个增益最多 2 层">屏</i>' : '',
    hasConfuse ? '<i class="ukw kw-confuse" title="迷失：受击令攻击者迷失 1 回合（50% 落空）">迷</i>' : '',
    hasCoop ? '<i class="ukw kw-coop" title="连携：攻击牌联动攻击">携</i>' : '',
    wisdomVal > 0 ? `<i class="ukw kw-wisdom" title="智慧：手牌减 ${wisdomVal} 费（最低 1 费）">智${wisdomVal}</i>` : '',
    hasLifesteal ? '<i class="ukw kw-lifesteal" title="吸血">吸</i>' : '',
    hasAppraise ? '<i class="ukw kw-appraise" title="鉴宝：回合开始发现">鉴</i>' : '',
    hasBrew ? '<i class="ukw kw-brew" title="酿酒：上场得药水">酿</i>' : '',
  ].join('');

  return { extraCls, kwTags, badgesHtml: badges };
}
