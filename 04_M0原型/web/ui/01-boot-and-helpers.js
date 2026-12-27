// ═══════════════════════════════════════════════════════════════
// 三层试玩 UI —— 局内逻辑全部来自 core/run.ts（与自动模拟器共用同一套）
// ═══════════════════════════════════════════════════════════════
const data = loadGameData();
const tracker = newTracker();
const T = (k) => data.i18n[k] ?? k;
const cardName = (id, up) => T('card.' + id + '.name') + (up ? '+' : '');
const cardNameHtml = (id, up) => escapeHtml(T('card.' + id + '.name')) + (up ? '<i class="upPlus">+</i>' : '');
/** 稀有度：卡面配色 + 文字标签，两者都要 —— 配色让人一眼扫到，文字让人第一次就懂 */
const RARITY_ZH = { basic: '基础', common: '普通', uncommon: '罕见', rare: '稀有' };
const rarityOf = (id) => data.cards.get(id)?.rarity || 'common';
const cardGainsBlock = (d) => {
  const hit = (list) => (list || []).some((e) => {
    if (!e || typeof e !== 'object') return false;
    const op = String(e.op || '');
    if (op === 'block' || op === 'block_from_hp_lost' || op === 'block_per_curse') return true;
    return hit(e.effects) || hit(e.else) || hit(e.failEffects);
  });
  if (!d) return false;
  return hit(d.effects) || (d.upgrade ? hit(d.upgrade.effects) : false);
};
const rarityClass = (id) => {
  const d = data.cards.get(id);
  const t = d ? ' t-' + (d.type || 'skill') : '';
  const specialAsNeutral = d && d.class === 'special' && d.type !== 'status' && d.type !== 'curse';
  const neutral = d && (d.class === 'neutral' || specialAsNeutral) ? ' c-neutral' : '';
  const clsTag = d && d.class && d.class !== 'neutral' ? ' c-' + d.class : '';
  const isBlk = !!(d && d.type === 'skill' && cardGainsBlock(d));
  const blk = isBlk ? ' has-block' : '';
  let artTag = '';
  if (d && d.type !== 'minion') {
    let artKey = '';
    if (d.type === 'status') artKey = 'status';
    else if (d.type === 'curse') artKey = 'curse';
    else {
      const grp = (d.class === 'sword' || d.class === 'talisman' || d.class === 'alchemy' || d.class === 'body' || d.class === 'demon') ? d.class : 'neutral';
      const sub = d.type === 'attack' ? 'attack' : (d.type === 'power' ? 'power' : (isBlk ? 'block' : 'skill'));
      artKey = grp + '-' + sub;
    }
    artTag = ' art-' + artKey;
  }
  const raceTag = d && d.race ? ' race-' + d.race : '';
  return ' r-' + rarityOf(id) + t + neutral + clsTag + blk + artTag + raceTag;
};
const rarityZh = (id) => RARITY_ZH[rarityOf(id)] || '';
const rarityTag = (id) => `<span class="rTag${rarityClass(id)}">${rarityZh(id)}</span>`;
const cardDesc = (id, up) => (up && data.i18n['card.' + id + '.desc_upgraded']) || T('card.' + id + '.desc');
function cardDisplayCost(def, up) {
  const raw = (up && def && def.upgrade && def.upgrade.cost !== undefined) ? def.upgrade.cost : (def ? def.cost : undefined);
  if (raw === 'X' || raw === -1) return 'X';
  return typeof raw === 'number' ? raw : '–';
}
function costBadgeClass(shownCost, def, upgraded) {
  if (shownCost === 'X' || shownCost === -1) return ' cost-x';
  if (shownCost === '–' || shownCost == null || (def && def.unplayable)) return ' cost-none';
  if (def && typeof shownCost === 'number') {
    const origBase = typeof def.cost === 'number' ? def.cost : null;
    const upBase = (upgraded && def.upgrade && typeof def.upgrade.cost === 'number') ? def.upgrade.cost : origBase;
    if (upBase !== null && shownCost > upBase) return ' cost-up';
    if (origBase !== null && shownCost < origBase) return ' cost-down';
  }
  return '';
}
// v200：卡面只写「特效名 + 层数」，特效名统一上色，玩家默认知道含义（不再把整句解释塞进卡面）
const DESC_KEYWORDS = [
  '绝对唯一', '挑衅', '金身', '复活', '连击', '死歌', '战吼', '超限', '吸血', '突袭', '过载', '多重', '狂风',
  '连携', '智慧', '屏蔽', '酿酒', '鉴宝', '迷失', '遁形', '流血', '中毒', '灼烧',
];
const escapeHtml = (x) => x.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const highlightDescKeywords = (escaped) => {
  let out = escaped.replace(/\{绝对唯一\}/g, '绝对唯一');
  for (const kw of DESC_KEYWORDS) out = out.split(kw).join(`<span class="kw">${kw}</span>`);
  return out;
};
/** 统一计算手牌实际可打出费用（含尖刺护手 +1 能力费 与 璀璨围巾第 5 张免费） */
function effectiveCardCost(card, st) {
  const def = data.cards.get(card.defId);
  if (!def) return 0;
  let cost = computeCost(data, card, st);
  if (!st || cost < 0) return cost;
  const P = st.relicPassives || {};
  if ((P.power_cost_plus || 0) > 0 && def.type === 'power') cost += Number(P.power_cost_plus);
  if ((P.nth_card_free || 0) > 0 && st.cardsPlayedThisTurn + 1 === Number(P.nth_card_free)) cost = 0;
  return cost;
}
/** 统一清理前端临时状态与延迟定时器（重开 / 新开局时调用） */
function resetUiTransientState() {
  if (G._endTimer) { clearTimeout(G._endTimer); G._endTimer = null; }
  if (G._turnTimer) { clearTimeout(G._turnTimer); G._turnTimer = null; }
  G.testMode = false;
  G.battleMapOpen = false;
  G.mapFromReward = false;
  G.potionReplaceOpen = false;
  G.chooseOpen = false;
  G.atkMinion = null;
  G.potionSel = null;
  G.sel = null;
  G.busy = false;
  const mp = document.getElementById('mapPanel');
  if (mp) mp.classList.remove('on');
}
const descHtml = (id, up) => {
  const text = cardDesc(id, up);
  if (!text) return '';
  return highlightDescKeywords(escapeHtml(text));
};
function descHtmlUpDiff(id) {
  const baseText = cardDesc(id, false) || '';
  const upText = cardDesc(id, true) || '';
  if (!upText) return '';
  if (!baseText || baseText === upText) return descHtml(id, true);
  const re = /(\d+|[A-Za-z]+|[\u4e00-\u9fa5]|[^\dA-Za-z\u4e00-\u9fa5])/g;
  const a = baseText.match(re) || [];
  const b = upText.match(re) || [];
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const matched = new Array(n).fill(false);
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { matched[j] = true; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  let html = '', buf = '', bufDiff = false;
  const flush = () => {
    if (!buf) return;
    const esc = highlightDescKeywords(escapeHtml(buf));
    html += (bufDiff && /[\dA-Za-z\u4e00-\u9fa5]/.test(buf)) ? `<span class="upVal">${esc}</span>` : esc;
    buf = '';
  };
  for (let k = 0; k < n; k++) {
    const isDiff = !matched[k];
    if (k > 0 && isDiff !== bufDiff) flush();
    bufDiff = isDiff;
    buf += b[k];
  }
  flush();
  return html;
}
function upgradeDeltaTags(id) {
  const def = data.cards.get(id);
  if (!def || !def.upgrade) return [];
  const up = def.upgrade;
  const tags = [];
  const c0 = cardDisplayCost(def, false), c1 = cardDisplayCost(def, true);
  if (String(c0) !== String(c1)) tags.push(`费用 ${c0}→${c1}`);
  if (def.type === 'minion') {
    if (up.atk != null && up.atk !== def.atk) tags.push(`攻击 ${def.atk}→${up.atk}`);
    if (up.hp != null && up.hp !== def.hp) tags.push(`生命 ${def.hp}→${up.hp}`);
  }
  const d0 = cardDesc(id, false) || '', d1 = cardDesc(id, true) || '';
  const kw0 = new Set(def.keywords || []), kw1 = new Set(up.keywords || def.keywords || []);
  if ((def.exhaust && up.exhaust === false) || (/消耗/.test(d0) && !/消耗/.test(d1))) tags.push('移除消耗');
  if ((def.ethereal && up.ethereal === false) || (/虚无/.test(d0) && !/虚无/.test(d1))) tags.push('移除虚无');
  if ((!kw0.has('innate') && kw1.has('innate')) || (!/固有/.test(d0) && /固有/.test(d1))) tags.push('新增固有');
  if ((!kw0.has('retain') && kw1.has('retain')) || (!/保留/.test(d0) && /保留/.test(d1))) tags.push('新增保留');
  return tags;
}
function collectCardNumOps(effects, out) {
  out = out || { dmgs: [], blks: [] };
  for (const e of effects || []) {
    if (!e || typeof e !== 'object') continue;
    if (e.op === 'damage' && typeof e.amount === 'number' && !e.ignore_block && !e.per_energy) {
      out.dmgs.push({ base: e.amount, target: e.target });
    }
    if (e.op === 'block' && typeof e.amount === 'number') {
      out.blks.push(e.amount);
    }
    collectCardNumOps(e.effects, out);
    collectCardNumOps(e.else, out);
    collectCardNumOps(e.failEffects, out);
    collectCardNumOps(e.then, out);
  }
  return out;
}
function previewAttackDmg(st, cardInst, base, defender) {
  const def = data.cards.get(cardInst.defId);
  const P = st.relicPassives;
  let relicFlat = 0;
  if (P) {
    relicFlat += P.attack_flat ?? 0;
    if (cardInst.upgraded) relicFlat += P.attack_flat_upgraded ?? 0;
    const strikeFlat = P.strike_flat ?? 0;
    if (strikeFlat > 0 && def?.tags?.includes('strike')) relicFlat += strikeFlat;
  }
  if (st.relics.includes('relic_akabeko') && !st.relicCounters.has('__akabeko')) relicFlat += 8;
  let ench = 0;
  if (cardInst.enchant?.type === 'sharp') ench += cardInst.enchant.value;
  if (cardInst.enchant?.type === 'vigorous' && !st.relicCounters.has('__vig_' + cardInst.uid)) ench += cardInst.enchant.value;
  if (cardInst.retainDamageBonus) ench += cardInst.retainDamageBonus;
  if (cardInst.defId === 'special_flying_sword') ench += getStatus(st.player, 'flying_sword_bonus');
  const maul = cardInst.defId === 'neutral_maul' ? getStatus(st.player, 'maul_bonus') : 0;
  const bonus = getStatus(st.player, 'attack_bonus_turn');
  const pct = getStatus(st.player, 'first_attack_bonus') + (st.attacksPlayedThisTurn === 0 ? getStatus(st.player, 'first_attack_bonus_hp_cost') : 0);
  const tgt = defender || { hp: 100, maxHp: 100, block: 0, statuses: new Map() };
  let dmg = computeAttackDamage({
    data, attacker: st.player, defender: tgt,
    base: base + ench + maul + bonus, flatBonus: relicFlat, pctBonus: pct, relics: st.relics, state: st,
  });
  const bootMin = P?.boot_min ?? 0;
  if (bootMin > 0 && dmg > 0 && dmg < bootMin) dmg = bootMin;
  if (P?.pen_nib && def?.type === 'attack' && (st.attacksPlayedThisCombat + 1) % 10 === 0) dmg *= 2;
  return dmg;
}
function previewBlockGain(st, cardInst, base) {
  let amt = base;
  if (cardInst.enchant?.type === 'nimble') amt += cardInst.enchant.value;
  if (cardInst.retainBlockBonus) amt += cardInst.retainBlockBonus;
  if (getStatus(st.player, 'no_card_block') > 0) return 0;
  const def = data.cards.get(cardInst.defId);
  const fasten = getStatus(st.player, 'defense_block_bonus');
  if (fasten > 0 && def?.tags?.includes('defense')) amt += fasten;
  const P = st.relicPassives;
  if (P?.first_block_double && !st.relicCounters.has('__first_block_used')) amt *= 2;
  if (st.relics.includes('relic_paels_legion') && st.legionReady) amt *= 2;
  let dex = getStatus(st.player, 'dexterity');
  const dnp = Number(P?.dex_when_no_potion ?? 0);
  if (dnp > 0 && Number(st.potionCount ?? 0) === 0) dex += dnp;
  if (amt <= 0) return 0;
  let total = amt + dex;
  if (getStatus(st.player, 'frail') > 0) total = Math.floor(total * 0.75);
  return Math.max(0, total);
}
function liveDescHtml(cardInst, defender) {
  const st = G.state;
  if (!st || !cardInst) return descHtml(cardInst.defId, cardInst.upgraded);
  const def0 = data.cards.get(cardInst.defId);
  const useUp = cardInst.upgraded || (st.relics.includes('relic_razor_tooth') && (def0?.type === 'attack' || def0?.type === 'skill'));
  const text = cardDesc(cardInst.defId, useUp);
  if (!text) return '';
  let out = escapeHtml(text).replace(/\{绝对唯一\}/g, '绝对唯一');
  const ops = collectCardNumOps(effectsOf(data, useUp ? { ...cardInst, upgraded: true } : cardInst));
  const dmgSet = new Set(ops.dmgs.map((d) => d.base));
  const blkSet = new Set(ops.blks);
  if (dmgSet.size > 0) {
    out = out.replace(/造成 (\d+) 点(真实)?伤害/g, (full, nStr, isTrue, off, whole) => {
      if (isTrue) return full;
      const pre = whole.slice(Math.max(0, off - 12), off);
      if (/开始时|每点能量|召唤|攻击者|符（/.test(pre)) return full;
      const base = Number(nStr);
      if (!dmgSet.has(base)) return full;
      const tgt = defender || loneEnemy();
      const val = previewAttackDmg(st, cardInst, base, tgt);
      if (val === base) return full;
      const cls = val > base ? 'numUp' : 'numDown';
      return `造成 <span class="${cls}">${val}</span> 点伤害`;
    });
    out = out.replace(/造成 (\d+) 次 (\d+) 点伤害/g, (full, tStr, nStr) => {
      const base = Number(nStr);
      if (!dmgSet.has(base)) return full;
      const tgt = defender || loneEnemy();
      const val = previewAttackDmg(st, cardInst, base, tgt);
      if (val === base) return full;
      const cls = val > base ? 'numUp' : 'numDown';
      return `造成 ${tStr} 次 <span class="${cls}">${val}</span> 点伤害`;
    });
    out = out.replace(/造成 (\d+) 伤/g, (full, nStr) => {
      const base = Number(nStr);
      if (!dmgSet.has(base)) return full;
      const tgt = defender || loneEnemy();
      const val = previewAttackDmg(st, cardInst, base, tgt);
      if (val === base) return full;
      const cls = val > base ? 'numUp' : 'numDown';
      return `造成 <span class="${cls}">${val}</span> 伤`;
    });
  }
  if (blkSet.size > 0) {
    out = out.replace(/获得 (\d+) 点格挡/g, (full, nStr, off, whole) => {
      const pre = whole.slice(Math.max(0, off - 12), off);
      if (/开始时$|牌额外$|回合给予你$/.test(pre)) return full;
      const base = Number(nStr);
      if (!blkSet.has(base)) return full;
      const val = previewBlockGain(st, cardInst, base);
      if (val === base) return full;
      const cls = val > base ? 'numUp' : 'numDown';
      return `获得 <span class="${cls}">${val}</span> 点格挡`;
    });
  }
  for (const kw of DESC_KEYWORDS) out = out.split(kw).join(`<span class="kw">${kw}</span>`);
  return out;
}
/** 卡牌类型中文名（随从牌按所属种族名展示） */
const TYPE_ZH = { attack: '攻击', skill: '技能', power: '能力', minion: '随从', status: '状态', curse: '诅咒' };
const cardTypeLabel = (def) => {
  if (!def) return '';
  if (def.type === 'minion' && def.race) return raceMetaOf(def.race)?.zh || '随从';
  return TYPE_ZH[def.type] || def.type;
};
/**
 * 随从牌的攻/血角标。
 * 炉石习惯是「左下攻、右下血」，这里做成卡面底部的对开一行，
 * 数值跟着升级走（def.upgrade.atk / .hp）。
 */
// 随从卡圆圈里的形象（没有原画资源，先用符号；换种族时外环样式走 .card.t-minion[data-race]）
const MINION_FIG = {
  summon_wally: '🤖',
  summon_eve: '🧒',
  summon_chaos_smith: '🔧',
  summon_mechanic: '🧰',
  summon_holy_water: '🏺',
  summon_alphago: '🐕',
  summon_mech_bunny: '🐰',
  summon_war_machine: '🦾',
  summon_rusty_shield: '🛡️',
  summon_mark999: '👾',
};
const RACE_FALLBACK_ICON = {
  mech: '⚙', nature: '🌿', human: '⚔', undead: '💀', dragon: '🐉', elemental: '💠', demon: '😈', demongod: '👑',
};
const raceMetaOf = (raceId) => (data.balance?.races || []).find((r) => r.id === raceId) || null;
const raceIconOf = (raceId) => (typeof RACE_SVG !== 'undefined' && RACE_SVG[raceId]) || raceMetaOf(raceId)?.icon || RACE_FALLBACK_ICON[raceId] || '🐾';
function renderRaceSynergyHtml(cardIds, compact) {
  if (!cardIds || !cardIds.length || typeof countDeckRaces !== 'function') return '';
  return renderRaceSynergyFromCounts(countDeckRaces(data, cardIds), compact);
}
const minionStats = (id, up) => {
  const def = data.cards.get(id);
  if (!def || def.type !== 'minion') return '';
  const atk = (up && def.upgrade && def.upgrade.atk != null) ? def.upgrade.atk : def.atk;
  const hp = (up && def.upgrade && def.upgrade.hp != null) ? def.upgrade.hp : def.hp;
  const atkUp = !!(up && def.upgrade && def.upgrade.atk != null && def.upgrade.atk !== def.atk);
  const hpUp = !!(up && def.upgrade && def.upgrade.hp != null && def.upgrade.hp !== def.hp);
  const iconData = data.minionIcons && data.minionIcons[id];
  const fig = iconData ? `<img class="mfigImg" src="${iconData}" loading="lazy" decoding="async" alt="">` : (MINION_FIG[id] || raceIconOf(def.race));
  return `<div class="mfig"><div class="mfigRing"></div><div class="mfigPort">${fig}</div><i class="mGem" aria-hidden="true"></i></div><div class="mstats"><span class="matk${atkUp ? ' upStat' : ''}">${atk}</span><span class="mhp${hpUp ? ' upStat' : ''}">${hp}</span></div>`;
};
const statusName = (id) => T('status.' + id + '.name');
const statusDesc = (id) => T('status.' + id + '.desc');
const enemyName = (id) => T('enemy.' + id + '.name');
const moveName = (eid, mid) => T('enemy.' + eid + '.move.' + mid);
const moveFx = (eid, mid) => T('enemy.' + eid + '.move.' + mid + '.fx');
const moveDesc = (eid, mid) => T('enemy.' + eid + '.move.' + mid + '.desc');
const relicName = (id) => T('relic.' + id + '.name');
const relicDesc = (id) => T('relic.' + id + '.desc');
const potionName = (id) => T('potion.' + id + '.name');
const potionDesc = (id) => T('potion.' + id + '.desc');
const eventText = (ev) => T('event.' + ev.id + '.text') || ev.zh_text;
const eventTitle = (ev) => T('event.' + ev.id + '.title') || ev.zh;
const optText = (ev, o) => T('event.' + ev.id + '.opt.' + o.id) || o.zh;
const optResult = (ev, o) => T('event.' + ev.id + '.opt.' + o.id + '.result') || o.zh_result;


// ══════════ v207 五职业与全怪物原画头像 ══════════
const AVATAR_IMG = {
  sword:    'assets/avatar-sword.webp?v=207',
  talisman: 'assets/avatar-talisman.webp?v=207',
  alchemy:  'assets/avatar-alchemy.webp?v=207',
  body:     'assets/avatar-body.webp?v=207',
  demon:    'assets/avatar-demon.webp?v=207',
};
function classAvatar(id) {
  const src = AVATAR_IMG[id];
  const cls = CLASSES.find((c) => c.id === id);
  const ch = cls ? cls.zh.slice(0, 1) : '道';
  if (!src) return `<span class="avFallback" style="display:flex">${ch}</span>`;
  return `<span class="cAvatar hasImg"><img src="${src}" alt="" decoding="async" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="avFallback">${ch}</span></span>`;
}
const ENEMY_AVATAR_ALIAS = {
  event_dummy_75: 'test_dummy',
  event_dummy_150: 'test_dummy',
  event_dummy_300: 'test_dummy',
};
function enemyAvatar(defId) {
  const key = ENEMY_AVATAR_ALIAS[defId] || defId;
  const ch = enemyName(defId).slice(0, 1);
  return `<span class="cAvatar hasImg"><img src="assets/enemy-${key}.webp?v=207" alt="" decoding="async" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="avFallback">${ch}</span></span>`;
}

// 难度的主题化称谓（基准 → N10，对应修仙境界由低到高）
const ASC_THEME = ['道心初定', '淬骨', '凝气', '筑基', '开光', '心动', '灵寂', '金丹', '元婴', '化神', '渡劫'];
function ascThemeOf(lv) { return ASC_THEME[Math.max(0, Math.min(10, lv))]; }

const CLASSES = [
  { id:'sword',    zh:'剑修', desc:'力量堆叠 · 多段攻击 · 格挡反击' },
  { id:'talisman', zh:'符修', desc:'召唤随从 · 符自动增益 · 后期爆发' },
  { id:'alchemy',  zh:'丹修', desc:'中毒灼烧 · 削弱 · 消耗回收' },
  { id:'body',     zh:'体修', desc:'护体格挡 · 荆棘反伤 · 生命续航' },
  { id:'demon',    zh:'魔修', desc:'自伤换爆发 · 低血增益 · 诅咒协同' },
];
const ACT_NAMES = ['第一层 · 妖域边缘', '第二层 · 万妖深域', '第三层 · 天劫仙墟'];
// 版本号：来自 rules.mjs 的 balance.version。界面上显眼展示，玩家手打试玩记录时带上，
// 方便定位「这条难度/手感反馈是哪一版」。
// ⚠️ 模板是**纯 JS**，不经过 stripTypeScriptTypes —— 这里绝不能写 TS 语法（如 `as string`），
// 否则会原样进产物、整页 SyntaxError（2026-10-21 线上白屏就是这样挂的）。
const VERSION = data.balance.version ?? 'v0';
const NODE_LABEL = { battle:'战斗', elite:'精英', rest:'休息', treasure:'宝箱', shop:'商店', event:'事件', boss:'Boss' };
const NODE_ICON  = { battle:'⚔️', elite:'☠️', rest:'🔥', treasure:'🎁', shop:'🏪', event:'❓', boss:'👑' };
const NODE_TEXT_ICON = { battle:'战', elite:'精', rest:'休', treasure:'宝', shop:'商', event:'奇', boss:'王' };

const ASC_KEY = 'dfxx.asc.v1';
const G = { run: null, state: null, rng: null, sel: null, busy: false, classId: null, trace: [], actionLog: null, potionSel: null,
  ascension: (() => { try { return Number(localStorage.getItem(ASC_KEY) || 0) || 0; } catch (e) { return 0; } })(), atkMinion: null };
// 卡组/图鉴面板的「显示升级效果」开关（玩家要求：方便看升级前后对比）
let deckShowUpgrade = false;

// ─────────── v205 轻量 Web Audio 音效 ───────────
const SFX = (() => {
  const KEY = 'dfxx.mute.v1';
  let ctx = null, muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch {}
  const ac = () => {
    if (muted) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!ctx) ctx = new Ctx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  const tone = (c, freq, freqEnd, dur, type = 'sine', gain = 0.08, delay = 0) => {
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd && freqEnd !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  };
  const play = (kind) => {
    try {
      const c = ac(); if (!c) return;
      if (kind === 'card') tone(c, 520, 260, 0.07, 'triangle', 0.06);
      else if (kind === 'hit') tone(c, 220, 72, 0.11, 'sawtooth', 0.08);
      else if (kind === 'hurt') tone(c, 150, 58, 0.14, 'square', 0.07);
      else if (kind === 'block') tone(c, 440, 620, 0.09, 'triangle', 0.07);
      else if (kind === 'heal') { tone(c, 523, 659, 0.1, 'sine', 0.06); tone(c, 659, 784, 0.14, 'sine', 0.06, 0.06); }
      else if (kind === 'upgrade') { tone(c, 523, 523, 0.09, 'triangle', 0.07); tone(c, 659, 659, 0.09, 'triangle', 0.07, 0.07); tone(c, 784, 1046, 0.18, 'triangle', 0.08, 0.14); }
      else if (kind === 'coin') { tone(c, 987, 1318, 0.08, 'sine', 0.06); tone(c, 1318, 1568, 0.1, 'sine', 0.05, 0.05); }
      else if (kind === 'turn') tone(c, 330, 440, 0.12, 'triangle', 0.06);
    } catch {}
  };
  const syncBtn = () => {
    const b = document.getElementById('btnMute');
    if (b) { b.textContent = muted ? '🔇' : '🔊'; b.title = muted ? '音效已关（点击开启）' : '音效已开（点击静音）'; }
  };
  const toggle = () => {
    muted = !muted;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch {}
    syncBtn();
    if (!muted) play('card');
  };
  return { play, toggle, syncBtn };
})();

// ─────────── 全流程人类决策轨迹记录器（用于复盘与模仿学习，仅结算页导出 JSON）───────────
function recReset(run) {
  if (!run) { G.actionLog = null; return; }
  G.actionLog = {
    format: 'daotu-human-trace-v1',
    version: VERSION,
    startedAt: new Date().toISOString(),
    startedMs: Date.now(),
    finishedAt: null,
    result: null,
    classId: run.classId,
    ascension: run.ascension || 0,
    runSeed: run.seed,
    battleSeq: 0,
    steps: [],
  };
}
function recMoveIntent(e) {
  if (!e || !e.nextMoveId) return null;
  const def = data.enemies.get(e.defId);
  const mv = def && def.moves ? def.moves.find((m) => m.id === e.nextMoveId) : null;
  return mv ? { id: mv.id, intent: mv.intent, dmg: mv.damage || 0, times: mv.times || 1, blk: mv.block || 0 } : { id: e.nextMoveId };
}
function recBattleObs(st) {
  if (!st) return null;
  return {
    turn: st.turn,
    energy: st.energy,
    hp: st.player.hp,
    maxHp: st.player.maxHp,
    block: st.player.block,
    statuses: st.player.statuses ? [...st.player.statuses] : [],
    hand: st.hand.map((c) => ({ id: c.defId, up: !!c.upgraded, cost: computeCost(data, c, st) })),
    drawCount: st.drawPile.length,
    discardCount: st.discardPile.length,
    exhaustCount: st.exhaustPile.length,
    summons: st.summons.filter((s) => s.hp > 0).map((s) => ({
      id: s.defId, kind: s.kind, hp: s.hp, atk: s.atk || 0,
      canAtk: s.kind === 'minion' && !!s.canAttack && !s.hasAttacked,
    })),
    enemies: st.enemies.map((e, idx) => ({
      idx, id: e.defId, hp: e.hp, maxHp: e.maxHp, block: e.block,
      intent: recMoveIntent(e),
      statuses: e.statuses ? [...e.statuses] : [],
    })),
    potions: [...((G.run && G.run.potions) || [])],
  };
}
function recBattleDelta(st) {
  if (!st) return null;
  return {
    hp: st.player.hp,
    block: st.player.block,
    energy: st.energy,
    handCount: st.hand.length,
    enemies: st.enemies.map((e) => ({ hp: e.hp, block: e.block })),
  };
}
function recStep(kind, payload) {
  if (G.testMode || !G.run) return;
  if (!G.actionLog) recReset(G.run);
  const log = G.actionLog;
  log.steps.push({
    seq: log.steps.length + 1,
    t: Math.round((Date.now() - (log.startedMs || Date.now())) / 100) / 10,
    act: G.run.act,
    node: G.run.nodeIndex + 1,
    nodeType: G.run.currentType || G.run.phase,
    hp: G.state ? G.state.player.hp : G.run.hp,
    maxHp: G.state ? G.state.player.maxHp : G.run.maxHp,
    gold: G.state ? (G.state.gold ?? G.run.gold) : G.run.gold,
    deckSize: G.run.deck.length,
    kind,
    ...(payload || {}),
  });
}
function recBuildExport(result) {
  const run = G.run;
  const base = G.actionLog ? { ...G.actionLog } : { format: 'daotu-human-trace-v1', version: VERSION, steps: [] };
  delete base.startedMs;
  base.finishedAt = new Date().toISOString();
  base.result = result || (run && (run.phase === 'victory' || run.phase === 'defeat') ? run.phase : 'ended');
  if (run) {
    base.classId = run.classId;
    base.ascension = run.ascension || 0;
    base.runSeed = run.seed;
    base.final = {
      act: run.act,
      node: run.nodeIndex + 1,
      nodeType: run.currentType || run.phase,
      hp: run.hp,
      maxHp: run.maxHp,
      gold: run.gold,
      deck: [...run.deck],
      upgraded: [...(run.upgraded || [])],
      relics: [...(run.relics || [])],
      potions: [...(run.potions || [])],
    };
  }
  base.trace = [...(G.trace || [])];
  return base;
}

// ─────────── 本地存档（刷新 / 切后台后继续上次进度）───────────
// 只存 RunState + RNG 位置，不存战场：战斗打到一半退出，回到「进这场战斗之前」，
// 重新选那一格再打一次。这样不会出现「读档读出一个半截的战斗状态」。
const SAVE_KEY = 'dfxx.save.v1';
let resumeTip = null;

function saveRun() {
  try {
    const run = G.run;
    if (!run || !G.rng) return;
    // 战斗中的战场状态不在 RunState 里；胜利/失败已成定局，都不需要存
    if (run.phase === 'battle' || run.phase === 'victory' || run.phase === 'defeat') return;
    const basePayload = {
      v: 1,
      ts: Date.now(),
      rng: G.rng.getState(),
      run,
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...basePayload, trace: G.trace, actionLog: G.actionLog }));
    } catch (quotaErr) {
      localStorage.setItem(SAVE_KEY, JSON.stringify(basePayload));
    }
  } catch (e) {
    // 隐私模式 / 存储配额满：静默跳过，不能因为存档把游戏弄挂
  }
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || obj.v !== 1 || !obj.run || !obj.run.deck || !obj.run.maps) return null;
    const ph = obj.run.phase;
    if (ph === 'battle' || ph === 'victory' || ph === 'defeat') return null;
    return obj;
  } catch (e) { return null; }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 同上 */ }
  resumeTip = null;
}

function resumeRun() {
  const sv = resumeTip || loadSave();
  if (!sv) { showClassSelect(); return; }
  G.rng = new Rng(sv.rng || 1);
  G.run = sv.run;
  G.state = null; G.sel = null; G.busy = false;
  G.classId = sv.run.classId;
  G.trace = Array.isArray(sv.trace) ? sv.trace : [];
  if (sv.actionLog && Array.isArray(sv.actionLog.steps)) {
    G.actionLog = sv.actionLog;
    G.actionLog.startedMs = Date.now();
  } else {
    recReset(G.run);
  }
  G.ascension = sv.run.ascension ?? 0;
  resumeTip = null;
  hideOverlay();
  renderTop();
  // 存档里如果还挂着开局的先古遗物候选（选之前就刷新/退出了），补弹一次
  if ((G.run.relicChoices ?? []).length) { showRelicPick(() => playerStartPending(() => step())); return; }
  playerStartPending(() => step());
}

function saveSummary(sv) {
  const run = sv.run;
  const cls = CLASSES.find((c) => c.id === run.classId);
  return `${cls ? cls.zh : run.classId} · ${typeof runActTitle === 'function' ? runActTitle(run) : (ACT_NAMES[run.act - 1] ?? '')} · 第 ${run.nodeIndex + 1}/${NODES_PER_ACT} 行 · 生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张`;
}

function newRng() { return new Rng((Date.now() ^ (Math.random() * 1e9)) >>> 0); }

