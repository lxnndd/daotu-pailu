// ─────────── 战后奖励（v216 重做：防空壳状态收口 + 暗金分区UI）───────────
function hasPendingReward(run) {
  return !!(run && (
    (run.rewardChoices && run.rewardChoices.length > 0)
    || (run.relicChoices && run.relicChoices.length > 0)
    || run.lastPotion
  ));
}
function finishOrRefreshReward() {
  renderTop();
  renderPotions();
  if (hasPendingReward(G.run)) showReward();
  else afterNode();
}
function showReward() {
  const run = G.run;
  if (!hasPendingReward(run)) { afterNode(); return; }
  const cards = (run.rewardChoices || []).map((id, i) => {
    const def = data.cards.get(id);
    const eggId = def && (def.type === 'attack' ? 'relic_molten_egg'
      : def.type === 'skill' ? 'relic_toxic_egg'
        : def.type === 'power' ? 'relic_frozen_egg' : null);
    const up = !!(def && def.upgrade && def.type !== 'minion'
      && (run.flags?.rewardUpgrade || (eggId && (run.relics || []).includes(eggId))));
    const cost = cardDisplayCost(def, up);
    const artCss = cardArtStyle(id) ? ';' + cardArtStyle(id).slice(8, -1) : '';
    return `<div class="card${rarityClass(id)}${cardNoDescClass(id, up)}${up ? ' up' : ''}" data-i="${i}" style="cursor:pointer${artCss}">
      <div class="cost${costBadgeClass(cost, def, up)}">${cost}</div>
      <div class="cn">${cardNameHtml(id, up)}</div>
      <div class="ct">${cardTypeLabel(def)}</div>
      <div class="cd">${up ? descHtmlUpDiff(id) : descHtml(id, false)}</div>${enchantBadgeOf(id)}${innateBadgeOf(up ? { defId: id, upgraded: true } : id)}${minionStats(id, up)}</div>`;
  }).join('');
  const relicChoices = run.relicChoices ?? [];
  const tags = [];
  if (relicChoices.length) tags.push('<span class="rwTag gold">先古遗物</span>');
  if (run.lastPotion) tags.push('<span class="rwTag pot">1 瓶药水</span>');
  if ((run.rewardChoices || []).length) tags.push(`<span class="rwTag">卡牌 ${run.rewardChoices.length} 选 1</span>`);
  const titleText = run.currentType === 'boss' ? '斩破层主' : (run.currentType === 'elite' ? '强敌伏诛' : '战斗胜利');

  let potionHtml = '';
  if (run.lastPotion) {
    const pid = run.lastPotion;
    const potDef = data.potions.get(pid);
    const potImg = data.potionIcons && data.potionIcons[pid];
    const potSym = POTION_ICON[pid] ?? '💧';
    const potIconHtml = potImg ? `<img src="${potImg}" alt="">` : `<span>${potSym}</span>`;
    const potRarity = potDef?.rarity || 'common';
    const curPot = (run.potions || []).length;
    const maxPot = run.potionSlots || 3;
    const potFull = curPot >= maxPot;
    potionHtml = `<div class="rwSection rwPotion">
      <div class="rwPotCard r-${potRarity}">
        <div class="rwPotIcon">${potIconHtml}</div>
        <div class="rwPotInfo">
          <div class="rwPotTop">
            <b>${potionName(pid)}</b>
            <span class="rwPotBag${potFull ? ' full' : ''}">药水栏 ${curPot}/${maxPot}${potFull ? ' · 已满可替换' : ''}</span>
          </div>
          <div class="rwPotDesc">${potionDesc(pid)}</div>
        </div>
        <div class="rwPotActs">
          <button class="rwBtn gold" id="ovTakePotion">拾取</button>
          <button class="rwBtn ghost" id="ovDropPotion">放弃</button>
        </div>
      </div>
    </div>`;
  }

  const relicHtml = relicChoices.length ? `<div class="rwSection rwRelic">
    <div class="rwSecHead"><span class="rwSecTitle">先古遗物 · 择一随行</span></div>
    <div class="relicPickRow ancPickRow" id="ovRelicPick">${relicChoices.map((id, i) => {
      const desc = escapeHtml(relicDesc(id) || '（无说明）');
      const tip = `<b>${relicName(id)}</b>${relicDesc(id)}`.replace(/"/g, '&quot;');
      return `<button class="relicPick ancCard inReward" data-i="${i}" data-tip="${tip}">
        <div class="rpIconWrap">${relicMark(id, 'big')}</div>
        <div class="rpName">${escapeHtml(relicName(id))}</div>
        <div class="rpDesc">${desc}</div>
        <span class="rpChoose">选择随行</span>
      </button>`;
    }).join('')}</div>
  </div>` : '';

  const rerollBtnHtml = (run.flags && run.flags.driftwoodRerolls > 0)
    ? `<button class="rwBtn sm" id="ovReroll">重掷（剩 ${run.flags.driftwoodRerolls}）</button>` : '';
  const sacBtnHtml = run.relics.includes('relic_paels_wing')
    ? `<button class="rwBtn sm" id="ovSacrifice">献祭给佩尔（${(run.flags && run.flags.paelsWing) || 0}/2）</button>` : '';
  const upNote = upgradedNoteHtml().replace('<p style="', '<p class="rwUpNote" style="display:block;');
  const cardsHtml = (run.rewardChoices || []).length ? `<div class="rwSection rwCards">
    <div class="rwSecHead">
      <span class="rwSecTitle">选择一张加入卡组</span>
      ${(rerollBtnHtml || sacBtnHtml) ? `<div class="rwSecActs">${rerollBtnHtml}${sacBtnHtml}</div>` : ''}
    </div>
    ${upNote}
    <div class="choiceRow" id="ovCards">${cards}</div>
  </div>` : '';

  showOverlay(`<div class="rwHead"><h2>${titleText}</h2><div class="rwTags">${tags.join('')}</div></div>
    ${relicHtml}
    ${potionHtml}
    ${cardsHtml}
    <div class="rwFoot">
      <button class="rwBtn" id="ovRewardMap">查看地图</button>
      <button class="rwBtn ghost" id="ovSkip" ${relicChoices.length ? 'disabled' : ''}>${relicChoices.length ? '先选一件先古遗物' : '跳过剩余奖励'}</button>
    </div>`);
  document.getElementById('ovBox').classList.add('rewardMode');

  document.querySelectorAll('#ovRelicPick .relicPick').forEach((el) => {
    el.onclick = () => {
      const chosenId = G.run.relicChoices[Number(el.dataset.i)];
      recStep('pick_boss_relic', { choices: [...relicChoices], chosen: chosenId });
      takeRelicChoice(data, G.run, G.rng, chosenId);
      renderTop();
      if ((G.run.pendingRelicShow || []).length) { showPendingRelics(() => finishOrRefreshReward()); return; }
      finishOrRefreshReward();
    };
  });
  document.querySelectorAll('#ovCards .card').forEach((el) => {
    el.onclick = () => {
      const chosen = G.run.rewardChoices[Number(el.dataset.i)];
      recStep('reward_take_card', { choices: [...G.run.rewardChoices], chosen });
      takeReward(data, G.run, chosen);
      finishOrRefreshReward();
    };
  });
  const rerollBtn = document.getElementById('ovReroll');
  if (rerollBtn) rerollBtn.onclick = () => {
    const oldChoices = [...G.run.rewardChoices];
    if (rerollReward(data, G.run, G.rng)) {
      recStep('reward_reroll', { choices: oldChoices, newChoices: [...G.run.rewardChoices] });
      showReward();
    }
  };
  const sacBtn = document.getElementById('ovSacrifice');
  if (sacBtn) sacBtn.onclick = () => {
    const oldChoices = [...G.run.rewardChoices];
    if (sacrificeReward(data, G.run, G.rng)) {
      recStep('reward_sacrifice', { choices: oldChoices });
      if ((G.run.pendingRelicShow || []).length) { showPendingRelics(() => finishOrRefreshReward()); return; }
      finishOrRefreshReward();
    }
  };
  const takePotionBtn = document.getElementById('ovTakePotion');
  if (takePotionBtn) takePotionBtn.onclick = () => {
    const pid = G.run.lastPotion;
    if (!pid) return;
    recStep('reward_take_potion', { potionId: pid });
    G.run.lastPotion = null;
    addPotionById(data, G.run, pid);
    if (G.run.pendingPotion) { maybeShowPotionReplace(() => finishOrRefreshReward()); return; }
    finishOrRefreshReward();
  };
  const dropPotionBtn = document.getElementById('ovDropPotion');
  if (dropPotionBtn) dropPotionBtn.onclick = () => {
    const pid = G.run.lastPotion;
    if (!pid) return;
    recStep('reward_drop_potion', { potionId: pid });
    G.run.lastPotion = null;
    finishOrRefreshReward();
  };
  document.getElementById('ovRewardMap').onclick = () => { G.mapFromReward = true; hideOverlay(); showBattleMap(); };
  document.getElementById('ovSkip').onclick = () => {
    recStep('reward_skip', { choices: [...G.run.rewardChoices], skippedPotion: G.run.lastPotion || null });
    G.run.lastPotion = null;
    takeReward(data, G.run, null);
    afterNode();
  };
}

// ─────────── 休息点 ───────────
function showRest() {
  const run = G.run;
  let healBonus = Number(runPassives(data, run).rest_heal_bonus ?? 0);
  if (run.relics.includes('relic_eternal_feather')) healBonus += Math.floor(run.deck.length / 5) * 3;
  const heal = Math.max(0, Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100) * (1 + (run.mods?.rest_heal_pct ?? 0)))) + healBonus;
  // 微型帐篷：休息处可做任意数量选项 —— 做过的选项不再显示，可继续做另一项，最后点「离开」
  const tent = run.relics.includes('relic_miniature_tent');
  const doneHeal = !!(run.flags && run.flags.restHealDone);
  const doneUp = !!(run.flags && run.flags.restUpgradeDone);
  const healBtn = `<button class="optBtn" id="ovHeal"><b>调息养神</b><span>回复 ${heal} 点生命</span></button>`;
  const upBtn = `<button class="optBtn" id="ovUpgrade"><b>参悟功法</b><span>从卡组里自选一张牌升级</span></button>`;
  // 切肉刀：休息处烹饪（移除 2 张牌，最大生命 +5）
  const doneCook = !!(run.flags && run.flags.restCookDone);
  const canCook = run.relics.includes('relic_meat_cleaver') && !doneCook;
  const cookBtn = canCook ? `<button class="optBtn" id="ovCook"><b>烹饪</b><span>移除 2 张牌，最大生命 +5</span></button>` : '';
  let btns;
  if (tent) {
    btns = (doneHeal ? '' : healBtn) + (doneUp ? '' : upBtn) + cookBtn;
    if (doneHeal || doneUp || doneCook) btns += `<button class="optBtn" id="ovLeave"><b>离开</b><span>结束本次休息</span></button>`;
  } else {
    btns = healBtn + upBtn + cookBtn;
  }
  showOverlay(`<div class="restInner"><div class="rwHead"><h2>休息点</h2><button class="rwBtn sm" id="ovUpPreview">查看升级效果</button></div>
    <p>你在灵气汇聚处坐下。生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张${tent ? ' · 微型帐篷：可做任意数量选项' : ''}</p>
    <div class="optRow">${btns}</div></div>`);
  document.getElementById('ovBox').classList.add('restMode');
  if (!doneHeal || !tent) document.getElementById('ovHeal').onclick = () => {
    const hpBefore = run.hp;
    restHeal(data, run);
    recStep('rest_heal', { hpBefore, hpAfter: run.hp, hpPct: Math.round((hpBefore / run.maxHp) * 100) });
    if (tent) { run.flags.restHealDone = true; showRest(); } else afterNode();
  };
  if (!doneUp || !tent) document.getElementById('ovUpgrade').onclick = () => {
    // 玩家反馈：升级应该自己选（以前是自动挑最强的那张）
    const ok = restUpgrade(data, run);
    if (!ok) { flash('没有可以升级的牌'); return; }
    recStep('rest_upgrade_open', { hpPct: Math.round((run.hp / run.maxHp) * 100) });
    showRemovalPick(() => {
      if (tent) { run.flags.restUpgradeDone = true; showRest(); } else afterNode();
    });
  };
  const leave = document.getElementById('ovLeave');
  const upPrev = document.getElementById('ovUpPreview');
  if (upPrev) upPrev.onclick = () => {
    showOverlay(`<div class="deckHead">
        <div class="deckHeadL"><h2 class="deckTitle">升级预览</h2><span class="deckTotal">${run.deck.length} 张</span></div>
        <div class="deckHeadR"><button class="deckCloseBtn" id="ovClosePreview">返回休息</button></div>
      </div>
      <div id="deckBody">${deckListHtml(true)}</div>`);
    document.getElementById('ovBox').classList.add('wide', 'deckMode');
    bindDeckCardCompare();
    document.getElementById('ovClosePreview').onclick = () => showRest();
  };
  if (leave) leave.onclick = () => {
    recStep('rest_leave', { hpPct: Math.round((run.hp / run.maxHp) * 100) });
    afterNode();
  };
  // 南瓜蜡烛：添火按钮（熄灭时显示，休息处限一次）
  const canRefuel = run.relics.includes('relic_pumpkin_candle') && !!(run.flags && run.flags.pumpkinExpired);
  if (canRefuel) {
    const row = document.querySelector('#ovBox .optRow');
    if (row) {
      const el = document.createElement('button');
      el.className = 'optBtn';
      el.id = 'ovRefuel';
      el.innerHTML = '<b>添火</b><span>重新点燃南瓜蜡烛（5 场）</span>';
      row.appendChild(el);
    }
    const refuel = document.getElementById('ovRefuel');
    if (refuel) refuel.onclick = () => {
      if (restRefuelCandle(G.run)) {
        recStep('rest_refuel', { hpPct: Math.round((run.hp / run.maxHp) * 100) });
        flash('南瓜蜡烛重新点燃'); showRest();
      }
    };
  }
  // 切肉刀：烹饪（移除 1 张牌 → 最大生命 +4）
  const cook = document.getElementById('ovCook');
  if (cook) cook.onclick = () => {
    const ok = restCook(data, run);
    if (!ok) { flash('无法烹饪（牌组太空）'); return; }
    recStep('rest_cook_open', { hpPct: Math.round((run.hp / run.maxHp) * 100) });
    showRemovalPick(() => {
      if (tent) { run.flags.restCookDone = true; showRest(); } else afterNode();
    });
  };
}

/** 休息点升级完成后的确认面板：直接展示升级前 ➜ 升级后双卡对比 */
function showUpgraded(id, onDone) {
  SFX.play('upgrade');
  const tags = upgradeDeltaTags(id);
  const tagHtml = tags.length ? `<div class="deckCmpTags">${tags.map((t) => `<span class="upDeltaTag">${escapeHtml(t)}</span>`).join('')}</div>` : '';
  showOverlay(`<h2>参悟有成</h2>
    <div class="deckCmpRow">
      <div class="deckCmpCol"><span class="deckCmpLab">升级前</span>${renderPreviewCardHtml(id, false)}</div>
      <div class="deckCmpMid"><span class="deckCmpArrow">➜</span></div>
      <div class="deckCmpCol"><span class="deckCmpLab after">升级后</span>${renderPreviewCardHtml(id, true)}</div>
    </div>
    ${tagHtml}
    <div style="margin-top:10px"><button class="primary" id="ovUpDone">继续</button></div>`);
  const done = onDone || afterNode;
  document.getElementById('ovUpDone').onclick = () => {
    if (G.run.pendingChoice && (G.run.pendingChoice.count ?? 0) > 0) showRemovalPick(done);
    else { hideOverlay(); done(); }
  };
}

// ─────────── 事件 ───────────
// ─────────── 删卡选牌（事件 / 商店） ───────────
/**
 * 事件与商店的「删除一张牌」由玩家自己挑。
 * 之所以单独做一屏：旧实现是引擎自动删（优先诅咒、其次打击），
 * 玩家在 18 处事件里从来没有真正选过要删哪张。
 */
let pickShowUpgrade = false;
function showRemovalPick(onDone) {
  const run = G.run;
  const pc = run.pendingChoice;
  if (!pc || pc.count <= 0) { pickShowUpgrade = false; hideOverlay(); onDone(); return; }
  // 「移除 / 复制 / 升级」共用这个卡组选择面板
  const isDup = pc.kind === 'duplicate';
  const isUp = pc.kind === 'upgrade';
  const isEnchant = pc.kind === 'enchant';
  if (!isUp) pickShowUpgrade = false;
  const pickWord = isEnchant ? '附魔' : isDup ? '复制' : isUp ? '升级' : '移除';
  const costOf = (id) => { const c = data.cards.get(id)?.cost; return typeof c === 'number' ? c : 99; };
  const list = deckSummary(data, run).slice()
    .sort((a, b) => costOf(a.id) - costOf(b.id) || a.zh.localeCompare(b.zh));
  let okCount = 0;
  const rows = list.map((d) => {
    const def = data.cards.get(d.id);
    const ok = isEnchant
      ? (!pc.filter || (def?.type === pc.filter))
      : isDup
        ? (def?.type !== 'minion')
        : isUp
          ? (!d.upgraded && canUpgradeCard(data, G.run, d.id))
          : canRemoveCard(data, d.id, pc.filter, pc.excludeIds);
    if (ok) okCount++;
    const up = d.upgraded;
    const showUp = up || (isUp && pickShowUpgrade && ok);
    const cost = cardDisplayCost(def, showUp);
    const typeZh = cardTypeLabel(def);
    return `<div class="pickWrap${ok ? '' : ' no'}" data-id="${d.id}" data-up="${up ? 1 : 0}">
      <div class="card${rarityClass(d.id)}${cardNoDescClass(d.id, showUp)}${showUp ? ' up' : ''}"${cardArtStyle(d.id)}>
        <div class="cost${costBadgeClass(cost, def, showUp)}">${cost}</div>
        <div class="cn">${cardNameHtml(d.id, showUp)}</div>
        <div class="ct">${typeZh}</div>
        <div class="cd">${showUp ? descHtmlUpDiff(d.id) : descHtml(d.id, false)}</div>
        ${minionStats(d.id, showUp)}
      </div>
      ${d.n > 1 ? `<div class="pickCount">×${d.n}</div>` : ''}
    </div>`;
  }).join('');
  const filterNote = pc.filter === 'curse' ? '（只能选诅咒）'
    : pc.filter === 'attack' ? '（只能选攻击牌）'
    : pc.filter === 'skill' ? '（只能选技能牌）'
    : pc.filter === 'power' ? '（只能选能力牌）' : '';
  const upToggleHtml = isUp ? `<button type="button" class="upSwitch${pickShowUpgrade ? ' on' : ''}" id="ovPickUpToggle" role="switch" aria-checked="${pickShowUpgrade ? 'true' : 'false'}"><span class="upTrack"><i class="upThumb"></i></span><span class="upLbl">查看升级</span></button>` : '';
  const emptySkipHtml = okCount === 0
    ? `<p style="color:var(--fg3)">没有符合条件的牌可${pickWord}</p><div style="margin-top:12px"><button class="primary" id="ovPickSkip">跳过/继续</button></div>`
    : '';
  showOverlay(`<div class="rwHead"><h2>${isEnchant ? '选择要附魔的牌' : isDup ? '复制一张牌' : isUp ? '参悟功法 · 选择要升级的牌' : '从卡组中移除'}</h2>${upToggleHtml}</div>
    <p>请点击要${pickWord}的牌 · 还需${pickWord} <b style="color:#ffd479">${pc.count}</b> 张 <span style="color:var(--fg3)">${filterNote}</span></p>
    ${emptySkipHtml || `<div class="pickGrid" id="ovPick">${rows}</div>`}`);
  const upToggle = document.getElementById('ovPickUpToggle');
  if (upToggle) upToggle.onclick = () => { pickShowUpgrade = !pickShowUpgrade; showRemovalPick(onDone); };
  const skipBtn = document.getElementById('ovPickSkip');
  if (skipBtn) skipBtn.onclick = () => { G.run.pendingChoice = null; pickShowUpgrade = false; hideOverlay(); onDone(); };
  document.querySelectorAll('#ovPick .pickWrap').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.id;
      const up = el.dataset.up === '1';
      const cur = G.run.pendingChoice;
      if (isDup) {
        if (data.cards.get(id)?.type === 'minion') { flash('随从牌每局仅限 1 张，不能复制'); return; }
        if (resolveDuplicate(data, G.run, id, up)) {
          recStep('deck_choice', { choiceKind: 'duplicate', cardId: id, upgraded: up });
          renderTop();
          if (G.run.pendingChoice) showRemovalPick(onDone);
          else { hideOverlay(); onDone(); }
        }
        return;
      }
      if (isUp) {
        if (up || !canUpgradeCard(data, G.run, id)) { flash('这张牌已经升满了'); return; }
        if (resolveUpgrade(data, G.run, id)) {
          recStep('deck_choice', { choiceKind: 'upgrade', cardId: id, upgraded: up });
          renderTop();
          pickShowUpgrade = false;
          // 升级完给一张确认面板（顺手展示升级前后的效果）
          showUpgraded(id, onDone);
        }
        return;
      }
      if (isEnchant) {
        const typeOk = !cur?.filter || data.cards.get(id)?.type === cur.filter;
        if (!typeOk) { flash('这张牌不符合条件'); return; }
        if (resolveEnchantChoice(data, G.run, id)) {
          recStep('deck_choice', { choiceKind: 'enchant', cardId: id, upgraded: up });
          renderTop();
          if (G.run.pendingChoice) showRemovalPick(onDone);
          else { hideOverlay(); onDone(); }
        }
        return;
      }
      if (!canRemoveCard(data, id, cur?.filter, cur?.excludeIds)) { flash('这张牌不符合条件'); return; }
      if (resolveRemove(data, G.run, id, up)) {
        recStep('deck_choice', { choiceKind: 'remove', cardId: id, upgraded: up });
        flash('已移除：' + (data.cards.get(id)?.zh ?? id));
        renderTop();
        if (G.run.pendingChoice && (G.run.pendingChoice.count ?? 0) > 0) { showRemovalPick(onDone); return; }
        G.run.pendingChoice = null;
        hideOverlay();
        onDone();
      }
    };
  });
}

function formatEventResultHtml(text) {
  if (!text) return '';
  const safe = escapeHtml(text);
  const re = /((?:失去|受到|减少|扣除|支付|花费)\s*\d+%?\s*(?:点)?(?:最大生命|生命|血量|金币)|诅咒|「(?:睡眠不佳|孢子心灵|疼痛|悔恨|羞耻|疑虑|笨拙|寄生|腐朽|缠绕|贪婪|傲慢|厄运|狂躁|虚弱|恶咒)[^」]*」|触发战斗|（战斗）)|(获得\s*\d+\s*金币)|(生命回满|回复\s*\d+%?\s*(?:点)?生命|获得\s*\d+\s*点最大生命|升级[^，。；]*牌|移除[^，。；]*牌|变化[^，。；]*牌|附魔[^，。；]*|获得[^，。；]*(?:遗物|药水|牌))/g;
  return safe.replace(re, (m, neg, gold, pos) => {
    if (neg) return `<span class="evNeg">${neg}</span>`;
    if (gold) return `<span class="evGold">${gold}</span>`;
    if (pos) return `<span class="evPos">${pos}</span>`;
    return m;
  });
}

function eventOptItemRefsHtml(o) {
  const seen = new Set();
  const items = [];
  const pushItem = (key, cls, icon, name, meta, desc) => {
    if (!key || seen.has(key)) return;
    seen.add(key);
    const cleanDesc = String(desc || '').replace(/^[：:\s]+/, '').trim();
    items.push(`<div class="evItemRef ${cls}"><span class="evRefHead">${icon} <b>${escapeHtml(name)}</b>${meta}</span>${cleanDesc ? `<span class="evRefSep">·</span><span class="evRefDesc">${escapeHtml(cleanDesc)}</span>` : ''}</div>`);
  };
  const walk = (arr) => {
    for (const e of arr || []) {
      if (!e || typeof e !== 'object') continue;
      if (e.op === 'grant_specific_relic' && e.relic_id) {
        pushItem('r:' + e.relic_id, 'relic', '🏺', relicName(e.relic_id), '', relicDesc(e.relic_id));
      } else if (e.op === 'grant_specific_potion' && e.potion_id) {
        pushItem('p:' + e.potion_id, 'pot', '🧪', potionName(e.potion_id), '', potionDesc(e.potion_id));
      } else if (e.op === 'add_specific_card' && Array.isArray(e.card_ids)) {
        for (const cid of e.card_ids) {
          const def = data.cards.get(cid);
          if (!def) continue;
          const isCurse = def.type === 'curse';
          const cost = (!isCurse && !def.unplayable) ? `（${cardDisplayCost(def, false)}费）` : '';
          pushItem('c:' + cid, isCurse ? 'curse' : 'card', isCurse ? '☠' : '🃏', cardName(cid, false), cost, cardDesc(cid, false));
        }
      } else if ((e.op === 'add_card' || e.op === 'transform_to_card') && e.card_id) {
        const def = data.cards.get(e.card_id);
        if (def) {
          const isCurse = def.type === 'curse';
          const cost = (!isCurse && !def.unplayable) ? `（${cardDisplayCost(def, false)}费）` : '';
          pushItem('c:' + e.card_id, isCurse ? 'curse' : 'card', isCurse ? '☠' : '🃏', cardName(e.card_id, false), cost, cardDesc(e.card_id, false));
        }
      }
      if (e.then) walk(e.then);
      if (e.else) walk(e.else);
    }
  };
  if (o.cost?.curse) {
    const def = data.cards.get(o.cost.curse);
    if (def) pushItem('c:' + o.cost.curse, 'curse', '☠', cardName(o.cost.curse, false), '', cardDesc(o.cost.curse, false));
  }
  walk(o.effects);
  walk(o.failEffects);
  if (o.battle) walk(o.battle.onWin);
  return items.length ? `<div class="evItemRefs">${items.join('')}</div>` : '';
}

function showEvent() {
  const run = G.run;
  // 玩家反馈「连续遇到同一个事件三次」：优先抽没见过的；本层都见过就重置一轮。
  const allActEvents = eventsForAct(data, run.act);
  if (!allActEvents.length) { afterNode(); return; }
  // 先在未过滤列表里找当前正在进行中的 eventId，避免重开/读档时把当前事件重抽掉
  let ev = run.eventId ? allActEvents.find((e) => e.id === run.eventId) : null;
  if (!ev) {
    const seen = new Set(run.seenEvents ?? []);
    let pool = allActEvents.filter((e) => !seen.has(e.id));
    if (!pool.length) {
      run.seenEvents = [];
      pool = allActEvents;
    }
    ev = G.rng.pick(pool);
    run.eventId = ev.id;
    if (!Array.isArray(run.seenEvents)) run.seenEvents = [];
    if (!run.seenEvents.includes(ev.id)) run.seenEvents.push(ev.id);
    saveRun();
  }
  const actIdx = Math.max(1, Math.min(3, Number(run.act || 1)));
  const hpLow = run.hp / run.maxHp < 0.35;
  const opts = ev.options.map((o, i) => {
    const ok = canAfford(run, o);
    const costTxt = o.cost ? Object.entries(o.cost).map(([k, v]) =>
      ({ gold: `${v} 金币`, hp: `${v} 生命`, max_hp: `${v} 最大生命`, curse: `诅咒`, remove_card: `移除 ${v} 张卡` }[k] ?? `${k} ${v}`)).join('、') : '';
    const badges = [];
    if (costTxt) badges.push(`<span class="evBadge cost">代价：${escapeHtml(costTxt)}</span>`);
    if (o.chance !== undefined) badges.push(`<span class="evBadge chance">概率 ${Math.round(o.chance * 100)}%</span>`);
    if (o.battle) badges.push('<span class="evBadge battle">⚔ 战斗</span>');
    if (!ok) badges.push('<span class="evBadge no">条件不足</span>');
    const resultTxt = optResult(ev, o);
    return `<button class="evOpt optBtn" data-i="${i}" ${ok ? '' : 'disabled'}>
      <div class="evOptHead"><b>${escapeHtml(optText(ev, o))}</b>${badges.length ? `<div class="evBadges">${badges.join('')}</div>` : ''}</div>
      ${resultTxt ? `<div class="evOptRes">${formatEventResultHtml(resultTxt)}</div>` : ''}
      ${eventOptItemRefsHtml(o)}
    </button>`;
  }).join('');

  showOverlay(`<div class="evLayout">
      <div class="evArtCol">
        <img src="assets/event-act${actIdx}.webp?v=217" alt="">
        <span class="evActTag">${ACT_NAMES[actIdx - 1] || '秘境奇遇'}</span>
      </div>
      <div class="evMain">
        <div class="evHeader">
          <h2>${escapeHtml(eventTitle(ev))}</h2>
          <div class="evMeta">
            <span class="evMetaPill hp${hpLow ? ' warn' : ''}"><i>♥</i>${run.hp}/${run.maxHp}</span>
            <span class="evMetaPill gold"><i>◈</i>${run.gold}</span>
            <button type="button" class="evDeckBtn" id="evDeckBtn">卡组 ${run.deck.length}</button>
          </div>
        </div>
        <div class="evStory">${escapeHtml(eventText(ev))}</div>
        <div class="evOpts" id="ovOpts">${opts}</div>
      </div>
    </div>`);
  document.getElementById('ovBox').classList.add('eventMode');
  const evDeckBtn = document.getElementById('evDeckBtn');
  if (evDeckBtn) evDeckBtn.onclick = () => showDeck();

  document.querySelectorAll('#ovOpts .optBtn').forEach((el) => {
    el.onclick = () => {
      const chosenIdx = Number(el.dataset.i);
      const o = ev.options[chosenIdx];
      const optsSnap = ev.options.map((op, i) => ({
        idx: i, id: op.id, text: optText(ev, op), affordable: canAfford(run, op),
      }));
      // 先清掉上一次的 lastRelic / lastCardGained，避免事件没给东西却弹出旧面板
      run.lastRelic = null;
      run.lastCardGained = null;
      run.lastUpgraded = [];
      run.lastTransformed = [];
      run.lastGainedCards = [];
      const r = applyEventOption(data, run, o, G.rng);
      recStep('event_choice', {
        eventId: ev.id,
        eventTitle: eventTitle(ev),
        options: optsSnap,
        chosenIdx,
        chosenId: o.id,
        chosenText: optText(ev, o),
        success: r.success,
      });
      renderTop();
      // v69：这个选项会触发事件战斗 → 直接进战斗（结果面板等打完再显示）
      if (run.pendingEventBattle) {
        hideOverlay();
        beginBattle();
        return;
      }
      // 玩家反馈：「事件说给我一张罕见卡，但是并没有弹窗」+「获取东西要有弹窗」——
      // 结果页现在展示：结算文本（含获得清单）、获得的卡牌详情、升级了哪张牌，遗物再弹一次面板。
      const gainedCard = run.lastCardGained;
      const cardHtml = gainedCard ? (() => {
        const def = data.cards.get(gainedCard);
        const cost = cardDisplayCost(def, false);
        return `<p style="color:var(--accent);margin:4px 0 8px;font-weight:700">获得卡牌</p>
        <div class="choiceRow" style="margin-bottom:10px"><div class="card${rarityClass(gainedCard)}${cardNoDescClass(gainedCard, false)}"${cardArtStyle(gainedCard)}>
          <div class="cost${costBadgeClass(cost, def, false)}">${cost}</div>
          <div class="cn">${cardName(gainedCard)}</div>
          <div class="ct">${cardTypeLabel(def)}</div>
          <div class="cd">${descHtml(gainedCard, false)}</div>${enchantBadgeOf(gainedCard)}${innateBadgeOf(gainedCard)}${minionStats(gainedCard, false)}
        </div></div>`;
      })() : '';
      const nextFromEvent = () => {
        G.run.lastUpgraded = [];
        G.run.lastTransformed = null;
        G.run.lastGainedCards = null;
        if (G.run.pendingChoice) showRemovalPick(afterNode);
        else afterNode();
      };
      showOverlay(`<div class="evResHead">
          <h2>${escapeHtml(eventTitle(ev))}</h2>
          <span class="evResStatus ${r.success ? 'ok' : 'fail'}">${r.success ? '✔ 奇遇结算' : '✘ 遭遇挫折'}</span>
        </div>
        <div class="evStory">${formatEventResultHtml(r.text)}</div>
        ${cardHtml}
        ${upgradedNoteHtml()}
        ${transformedHtml()}
        ${((G.run.pendingRelicShow || []).length) ? '' : '<div style="margin-top:14px"><button class="rwBtn gold" id="ovNext">继续赶路</button></div>'}`);
      document.getElementById('ovBox').classList.add('eventMode', 'eventResMode');
      if ((G.run.pendingRelicShow || []).length) {
        showPendingRelics(nextFromEvent);
        return;
      }
      document.getElementById('ovNext').onclick = nextFromEvent;
    };
  });
}

// ─────────── 商店（v208 仿杀戮尖塔2 商人锦毯五列货架）───────────
function showShop() {
  const run = G.run;
  const idx = (kind) => run.shop.map((it, i) => ({ it, i })).filter((x) => x.it.kind === kind || (kind === 'removal' && !['card', 'potion', 'relic'].includes(x.it.kind)));
  const isNeutral = (id) => data.cards.get(id)?.class === 'neutral';
  const origOf = (it) => (it.saleBasePrice && it.saleBasePrice > it.price)
    ? it.saleBasePrice
    : (it.basePrice && it.basePrice > it.price ? it.basePrice : 0);
  const tagHtml = (it, cant) => {
    if (it.sold) return '<div class="shopTag sold">已售</div>';
    const orig = origOf(it);
    const cls = cant ? ' cant' : (it.onSale || orig ? ' sale' : '');
    const origHtml = orig ? `<span class="orig">${orig}</span>` : '';
    return `<div class="shopTag${cls}">${origHtml}<span>${it.price} 金</span></div>`;
  };
  const cardSlot = (c, it, i) => {
    const cost = cardDisplayCost(c, false);
    const cant = !it.sold && run.gold < it.price;
    const saleBadge = it.onSale && !it.sold ? '<span class="shopSaleBadge">特惠 5折</span>' : '';
    return `<div class="shopCardSlot">
      <div class="shopCardWrap">
        ${saleBadge}
        <div class="card shopCard${rarityClass(it.id)}${cardNoDescClass(it.id, false)}${it.sold ? ' sold' : ''}${cant ? ' cantAfford' : ''}" data-i="${i}"${cardArtStyle(it.id)}>
          <div class="cost${costBadgeClass(cost, c, false)}">${cost}</div>
          <div class="cn">${cardName(it.id)}${it.sold ? '（已售）' : ''}</div>
          <div class="ct">${cardTypeLabel(c)}</div>
          <div class="cd">${descHtml(it.id, false)}</div>${enchantBadgeOf(it.id)}${innateBadgeOf(it.id)}${minionStats(it.id, false)}
        </div>
      </div>
      ${tagHtml(it, cant)}
    </div>`;
  };

  const classCards = idx('card').filter(({ it }) => !isNeutral(it.id));
  const classRowHtml = classCards.map(({ it, i }) => cardSlot(data.cards.get(it.id), it, i)).join('')
    || '<span style="color:var(--fg3)">（暂无职业牌）</span>';

  const neutralCards = idx('card').filter(({ it }) => isNeutral(it.id));
  const neutralHtml = neutralCards.map(({ it, i }) => cardSlot(data.cards.get(it.id), it, i)).join('');

  const cell = (kind, { it, i }) => {
    const name = kind === 'potion' ? potionName(it.id) : relicName(it.id);
    const desc = kind === 'potion'
      ? potionDesc(it.id) + (data.potions.get(it.id)?.out_of_combat ? '（战斗外可用）' : '')
      : relicDesc(it.id);
    const mark = kind === 'potion' ? potionIcon(it.id) : `<span class="sicRelic">${relicMark(it.id)}</span>`;
    const cant = !it.sold && run.gold < it.price ? ' cantAfford' : '';
    const orig = !it.sold ? origOf(it) : 0;
    const tip = `${name}｜${desc}${it.sold ? '｜已售出' : ''}`;
    const priceHtml = it.sold ? '已售' : `${orig ? `<span class="orig">${orig}</span>` : ''}${it.price} 金`;
    return `<div class="shopIconCard${it.sold ? ' sold' : ''}${cant}" data-i="${i}" data-tip="${tip.replace(/"/g, '&quot;')}">
      <div class="sicMark">${mark}</div>
      <div class="sicPrice">${priceHtml}</div>
    </div>`;
  };
  const relicCells = idx('relic').map((x) => cell('relic', x)).join('');
  const potionCells = idx('potion').map((x) => cell('potion', x)).join('');

  const rmEntry = idx('removal')[0];
  let removalHtml = '';
  if (rmEntry) {
    const { it, i } = rmEntry;
    const cant = !it.sold && run.gold < it.price;
    const tip = `移除卡牌｜从卡组中永久移除一张牌${it.sold ? '｜已用过' : ''}`;
    const sealSvg = `<svg width="42" height="42" viewBox="0 0 48 48" fill="none" stroke="#ffd479" stroke-width="2.4" stroke-linecap="round"><circle cx="24" cy="24" r="18" stroke-opacity=".55" stroke-dasharray="4 4"/><path d="M15 33 L33 15 M15 15 L33 33" stroke="#ff7a7a" stroke-width="3"/><circle cx="24" cy="24" r="6" fill="rgba(224,169,74,.2)"/></svg>`;
    removalHtml = `<div class="shopCardSlot shopRemoveSlot">
      <div class="shopIconCard shopRemoveCard${it.sold ? ' sold' : ''}${cant ? ' cantAfford' : ''}" data-i="${i}" data-tip="${tip.replace(/"/g, '&quot;')}">
        <div class="shopRmSeal">${sealSvg}</div>
        <div>
          <div class="shopRmTitle">移除卡牌</div>
          <div class="shopRmSub">删去 1 张牌</div>
        </div>
      </div>
      ${tagHtml(it, cant)}
    </div>`;
  }

  const potionChips = (run.potions || []).map((id) => {
    const dropBtn = touchMode() ? `<button class="tipBtn" data-discard="${id}">丢弃这瓶药水</button>` : '';
    const tip = `<b>${potionName(id)}</b>${potionDesc(id)}${dropBtn}`.replace(/"/g, '&quot;');
    return `<button class="shopPot" data-potion="${id}" data-tip="${tip}">${potionIcon(id, 'sm')}</button>`;
  }).join('') || '<span style="color:var(--fg3)">（空）</span>';

  showOverlay(`<div class="shopTopBar">
      <div class="shopHeadMeta">
        <h2>商铺</h2>
        <span class="shopMetaPill gold">🪙 ${run.gold} 金</span>
        <span class="shopMetaPill">❤ ${run.hp}/${run.maxHp}</span>
      </div>
      <div class="shopPotions"><span>药水 ${(run.potions || []).length}/${run.potionSlots}：</span>${potionChips}</div>
      <div class="shopTopActs">
        <button type="button" class="mBtn mDeck" id="ovShopDeck">卡组 <span class="mCnt">${run.deck.length}</span></button>
        <button class="primary" id="ovLeave">离开商店</button>
      </div>
    </div>
    <div class="shopRug">
      <div class="shopRowTop">${classRowHtml}</div>
      <div class="shopRugDivider"></div>
      <div class="shopRowBot">
        <div class="shopNeutralPair">${neutralHtml}</div>
        <div class="shopMidShelf">
          <div class="shopShelfBlock"><div class="shopShelfLbl">遗物</div><div class="shopShelfRow">${relicCells}</div></div>
          <div class="shopShelfBlock"><div class="shopShelfLbl">丹药</div><div class="shopShelfRow">${potionCells}</div></div>
        </div>
        ${removalHtml}
      </div>
    </div>`);

  const buy = (i) => {
    const it = run.shop[i];
    if (!it || it.sold) return;
    if (run.gold < it.price) { flash('金币不够：需要 ' + it.price + ' 金，你有 ' + run.gold); return; }
    const goldBefore = run.gold;
    const inv = run.shop.filter((x) => !x.sold).map((x) => ({
      kind: x.kind, id: x.id, price: x.price, onSale: !!x.onSale,
    }));
    const itemSnap = { kind: it.kind, id: it.id, price: it.price, onSale: !!it.onSale };
    const r = buyFromShop(data, run, it, G.rng);
    if (!r.ok) { flash(r.msg); showShop(); return; }
    recStep('shop_buy', { goldBefore, goldAfter: run.gold, item: itemSnap, inventory: inv });
    SFX.play('coin');
    flash(r.msg);
    saveRun();
    renderTop();
    if (run.pendingChoice) { showRemovalPick(() => showShop()); return; }
    if (run.pendingPotion) { maybeShowPotionReplace(() => showShop()); return; }
    if ((run.pendingRelicShow || []).length) {
      showPendingRelics(() => showShop());
      return;
    }
    showShop();
  };
  document.getElementById('ovBox').classList.add('shopMode');
  document.querySelectorAll('#ovBox .shopPot[data-potion]').forEach((el) => {
    el.oncontextmenu = (ev) => {
      ev.preventDefault();
      recStep('discard_potion', { potionId: el.dataset.potion });
      discardPotion(G.run, el.dataset.potion);
      flash('已丢弃药水');
      renderTop();
      showShop();
    };
    el.onclick = () => flash(touchMode() ? '点一次看说明，气泡里有「丢弃」' : '右键点击药水可以丢弃');
  });
  document.querySelectorAll('#ovBox .shopCard[data-i], #ovBox .shopIconCard[data-i]').forEach((el) => {
    el.onclick = () => buy(Number(el.dataset.i));
  });
  document.getElementById('ovShopDeck').onclick = () => showDeck();
  document.getElementById('ovLeave').onclick = () => {
    recStep('shop_leave', { goldLeft: run.gold });
    document.getElementById('ovBox').classList.remove('wide', 'shopMode');
    afterNode();
  };
}

