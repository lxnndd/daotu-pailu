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
    return `<div class="card${rarityClass(id)}${up ? ' up' : ''}" data-i="${i}" style="cursor:pointer">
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
    <div class="relicPickRow" id="ovRelicPick">${relicChoices.map((id, i) =>
      `<button class="relicPick" data-i="${i}" data-tip="<b>${relicName(id)}</b>${relicDesc(id).replace(/"/g, '&quot;')}">${relicMark(id, 'big')}<span class="rpName">${relicName(id)}</span></button>`).join('')}</div>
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
  const heal = Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100));
  // 微型帐篷：休息处可做任意数量选项 —— 做过的选项不再显示，可继续做另一项，最后点「离开」
  const tent = run.relics.includes('relic_miniature_tent');
  const doneHeal = !!(run.flags && run.flags.restHealDone);
  const doneUp = !!(run.flags && run.flags.restUpgradeDone);
  const healBtn = `<button class="optBtn" id="ovHeal"><b>调息养神</b><span>回复 ${heal} 点生命</span></button>`;
  const upBtn = `<button class="optBtn" id="ovUpgrade"><b>参悟功法</b><span>从卡组里自选一张牌升级</span></button>`;
  const upPreviewBtn = `<button class="optBtn" id="ovUpPreview"><b>查看升级效果</b><span>先看看每张牌升级后会变成什么样</span></button>`;
  // 切肉刀：休息处烹饪（移除 1 张牌，最大生命 +4）
  const doneCook = !!(run.flags && run.flags.restCookDone);
  const canCook = run.relics.includes('relic_meat_cleaver') && !doneCook;
  const cookBtn = canCook ? `<button class="optBtn" id="ovCook"><b>烹饪</b><span>移除 1 张牌，最大生命 +4</span></button>` : '';
  let btns;
  if (tent) {
    btns = (doneHeal ? '' : healBtn) + (doneUp ? '' : upBtn) + upPreviewBtn + cookBtn;
    if (doneHeal || doneUp || doneCook) btns += `<button class="optBtn" id="ovLeave"><b>离开</b><span>结束本次休息</span></button>`;
  } else {
    btns = healBtn + upBtn + upPreviewBtn + cookBtn;
  }
  showOverlay(`<h2>休息点</h2>
    <p>你在灵气汇聚处坐下。生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张${tent ? ' · 微型帐篷：可做任意数量选项' : ''}</p>
    <div class="optRow">${btns}</div>`);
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
    else done();
  };
}

// ─────────── 事件 ───────────
// ─────────── 删卡选牌（事件 / 商店） ───────────
/**
 * 事件与商店的「删除一张牌」由玩家自己挑。
 * 之所以单独做一屏：旧实现是引擎自动删（优先诅咒、其次打击），
 * 玩家在 18 处事件里从来没有真正选过要删哪张。
 */
function showRemovalPick(onDone) {
  const run = G.run;
  const pc = run.pendingChoice;
  if (!pc || pc.count <= 0) { onDone(); return; }
  // 「移除 / 复制 / 升级」共用这个卡组选择面板
  const isDup = pc.kind === 'duplicate';
  const isUp = pc.kind === 'upgrade';
  const isEnchant = pc.kind === 'enchant';
  const pickWord = isEnchant ? '附魔' : isDup ? '复制' : isUp ? '升级' : '移除';
  const costOf = (id) => { const c = data.cards.get(id)?.cost; return typeof c === 'number' ? c : 99; };
  const list = deckSummary(data, run).slice()
    .sort((a, b) => costOf(a.id) - costOf(b.id) || a.zh.localeCompare(b.zh));
  const rows = list.map((d) => {
    const ok = isEnchant ? (!pc.filter || (data.cards.get(d.id)?.type === pc.filter)) : isDup ? true : isUp ? canUpgradeCard(data, G.run, d.id) : canRemoveCard(data, d.id, pc.filter);
    const up = d.upgraded;
    const def = data.cards.get(d.id);
    const cost = cardDisplayCost(def, up);
    const typeZh = cardTypeLabel(def);
    return `<div class="pickWrap${ok ? '' : ' no'}" data-id="${d.id}" data-up="${up ? 1 : 0}">
      <div class="card${rarityClass(d.id)}${up ? ' up' : ''}">
        <div class="cost${costBadgeClass(cost, def, up)}">${cost}</div>
        <div class="cn">${cardNameHtml(d.id, up)}</div>
        <div class="ct">${typeZh}</div>
        <div class="cd">${up ? descHtmlUpDiff(d.id) : descHtml(d.id, false)}</div>
        ${minionStats(d.id, up)}
      </div>
      ${d.n > 1 ? `<div class="pickCount">×${d.n}</div>` : ''}
    </div>`;
  }).join('');
  const filterNote = pc.filter === 'curse' ? '（只能选诅咒）'
    : pc.filter === 'attack' ? '（只能选攻击牌）'
    : pc.filter === 'skill' ? '（只能选技能牌）'
    : pc.filter === 'power' ? '（只能选能力牌）' : '';
  showOverlay(`<h2>${isEnchant ? '选择要附魔的牌' : isDup ? '复制一张牌' : isUp ? '参悟功法 · 选择要升级的牌' : '从卡组中移除'}</h2>
    <p>请点击要${pickWord}的牌 · 还需${pickWord} <b style="color:#ffd479">${pc.count}</b> 张 <span style="color:var(--fg3)">${filterNote}</span></p>
    <div class="pickGrid" id="ovPick">${rows}</div>`);
  document.querySelectorAll('#ovPick .pickWrap').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.id;
      const up = el.dataset.up === '1';
      const cur = G.run.pendingChoice;
      if (isDup) {
        if (resolveDuplicate(data, G.run, id, up)) {
          recStep('deck_choice', { choiceKind: 'duplicate', cardId: id, upgraded: up });
          renderTop();
          if (G.run.pendingChoice) showRemovalPick(onDone);
          else onDone();
        }
        return;
      }
      if (isUp) {
        if (!canUpgradeCard(data, G.run, id)) { flash('这张牌已经升满了'); return; }
        if (resolveUpgrade(data, G.run, id)) {
          recStep('deck_choice', { choiceKind: 'upgrade', cardId: id, upgraded: up });
          renderTop();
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
          else onDone();
        }
        return;
      }
      if (!canRemoveCard(data, id, cur?.filter)) { flash('这张牌不符合条件'); return; }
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

function showEvent() {
  const run = G.run;
  // 玩家反馈「连续遇到同一个事件三次」：优先抽没见过的；本层都见过就重置一轮。
  const seen = new Set(run.seenEvents ?? []);
  let pool = eventsForAct(data, run.act).filter((e) => !seen.has(e.id));
  if (!pool.length) {
    run.seenEvents = [];
    pool = eventsForAct(data, run.act);
  }
  if (!pool.length) { afterNode(); return; }
  // 事件是进节点时抽的：记在 run.eventId 上，存档刷新后还是同一个事件（否则会「重抽」成另一个）
  let ev = run.eventId ? pool.find((e) => e.id === run.eventId) : null;
  if (!ev) {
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
        <div class="choiceRow" style="margin-bottom:10px"><div class="card${rarityClass(gainedCard)}">
          <div class="cost${costBadgeClass(cost, def, false)}">${cost}</div>
          <div class="cn">${cardName(gainedCard)}</div>
          <div class="ct">${cardTypeLabel(def)}</div>
          <div class="cd">${descHtml(gainedCard, false)}</div>${enchantBadgeOf(gainedCard)}${innateBadgeOf(gainedCard)}${minionStats(gainedCard, false)}
        </div></div>`;
      })() : '';
      const nextFromEvent = () => {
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
        <div class="card shopCard${rarityClass(it.id)}${it.sold ? ' sold' : ''}${cant ? ' cantAfford' : ''}" data-i="${i}">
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
      <button class="primary" id="ovLeave">离开商店</button>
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
    recStep('shop_buy', { goldBefore, goldAfter: run.gold, item: itemSnap, inventory: inv });
    SFX.play('coin');
    flash(r.msg);
    renderTop();
    if (run.pendingChoice) { showRemovalPick(() => showShop()); return; }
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
  document.getElementById('ovLeave').onclick = () => {
    recStep('shop_leave', { goldLeft: run.gold });
    document.getElementById('ovBox').classList.remove('wide', 'shopMode');
    afterNode();
  };
}

// ─────────── 宝箱 ───────────
function showTreasure() {
  const run = G.run;
  const last = run.log.filter((l) => l.startsWith('宝箱')).slice(-1)[0] ?? '';
  showOverlay(`<h2>宝箱</h2>
    <p>你撬开一只落满灰尘的箱子。${last.replace('宝箱：', '')}</p>
    ${upgradedNoteHtml()}
    <button class="primary" id="ovNext">继续前进</button>`);
  document.getElementById('ovNext').onclick = () => afterNode();
}

/**
 * 「获得遗物」的放大确认面板。
 * 玩家反馈「获得一个新物品，最好有个放大的弹窗让玩家明确知道得到了什么」——
 * 原来顶栏只多一个小 chip、日志里写一行，绝大多数人根本不会注意到。
 * 所以这里用一张大牌把名字、稀有度和效果完整摊开，玩家点「收下」才继续。
 */
/** v70：把队列里的「获得遗物」依次弹完（巨大扭蛋一次给多件时逐个弹） */
function showPendingRelics(next) {
  const q = (G.run && G.run.pendingRelicShow) ? G.run.pendingRelicShow : [];
  if (!q.length) { G.run.lastRelic = null; next(); return; }
  const id = q.shift();
  G.run.lastRelic = null;
  showRelicGained(id, () => showPendingRelics(next));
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
function enchantBadgeOf(cardOrId) {
  let list = [];
  if (cardOrId && typeof cardOrId === 'object') {
    if (cardOrId.enchant) list = [cardOrId.enchant];
  } else if (typeof cardOrId === 'string') {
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
function transformedHtml() {
  const list = (G.run && G.run.lastTransformed) || [];
  if (!list.length) return '';
  return '<div class="transBox">'
    + '<div class="transTitle">变化结果</div>'
    + list.map((t) => `<div class="transRow">${cmpCardHtml(t.from)}<span class="transArrow">→</span>${cmpCardHtml(t.to)}</div>`).join('')
    + '</div>';
}

function gainedCardsHtml() {
  const list = (G.run && G.run.lastGainedCards) ? G.run.lastGainedCards : [];
  if (!list.length) return '';
  return `<div class="gainBox"><div class="gainTitle">同时获得卡牌</div><div class="gainCards">${list.map((id) => cmpCardHtml(id)).join('')}</div></div>`;
}
function showRelicGained(id, next) {
  const r = data.relics.get(id);
  if (!r) { (next ?? afterNode)(); return; }
  // 玩家反馈：「第一层打完一间后还是会弹出之前选的遗物」——
  // lastRelic 是「最近获得的遗物」，展示过就必须清掉；否则之后的事件/宝箱面板
  // 看到它非空，会再弹一次「获得遗物」（其实是开局选的那件）。
  G.run.lastRelic = null;
  // v76：显示官方品质（rarity_key），旧数据回退到 rarity
  const rar = r.rarity_key ?? r.rarity ?? 'common';
  showOverlay(`<h2>获得遗物</h2>
    <div class="relicBig ${rar}">
      <div class="rbRarity">${RELIC_RARITY_ZH[rar] ?? rar}</div>
      <div class="rbIcon">${relicMark(id, 'big')}</div>
      <div class="rbName">${relicName(id)}</div>
      <div class="rbDesc">${relicDesc(id)}</div>
    </div>
    ${upgradedNoteHtml()}
    ${transformedHtml()}
    ${gainedCardsHtml()}
    <button class="primary" id="ovNext">收下</button>`);
  document.getElementById('ovNext').onclick = () => { G.run.lastGainedCards = null; G.run.lastTransformed = null; (next ?? afterNode)(); };
}

/**
 * 「拾取时升级卡牌」类遗物（残卷）的反馈条。
 * 玩家反馈「残卷捡起并没有升级两张」—— 除了效果本身是空壳，生效了也没有任何提示，
 * 所以这里必须把具体升了哪两张写出来。
 */
function upgradedNoteHtml() {
  const ids = (G.run.lastUpgraded ?? []).filter((id) => data.cards.get(id));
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
    return `<div class="card${rarityClass(id)}" data-i="${i}" style="cursor:pointer">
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
        return `<div class="card${rarityClass(id)}">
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
  clearSave();   // 这局已经结束，不能再"继续上次"
  showOverlay(`<h2>🎉 通关三层！</h2>
    <p style="color:var(--fg3)">版本 ${VERSION} · 难度 ${run.ascension > 0 ? 'N' + run.ascension : '基准'}</p>
    <p>你击破了天劫仙墟，天道化身在你面前崩解。</p>
    <p>生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张 · 遗物 ${run.relics.length} 件 · 金币 ${run.gold}</p>
    <div style="margin-top:12px">${deckListHtml()}</div>
    ${traceHtml()}
    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局</button></div>`);
  wireTrace('victory');
  document.getElementById('ovAgain').onclick = () => { hideOverlay(); showClassSelect(); };
}

function showDefeat() {
  const run = G.run;
  recordRunHistory('defeat');
  clearSave();   // 同上：死了就没有可续的进度
  showOverlay(`<h2>💀 倒下了</h2>
    <p style="color:var(--fg3)">版本 ${VERSION} · 难度 ${run.ascension > 0 ? 'N' + run.ascension : '基准'}</p>
    <p>你在${ACT_NAMES[run.act - 1]}的第 ${run.nodeIndex + 1} 个节点（${NODE_LABEL[run.currentType] ?? '—'}）倒下。</p>
    <p>生命 ${run.hp}/${run.maxHp} · 卡组 ${run.deck.length} 张 · 遗物 ${run.relics.length} 件 · 金币 ${run.gold}</p>
    <div style="margin-top:12px">${deckListHtml()}</div>
    ${traceHtml()}
    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局</button></div>`);
  wireTrace('defeat');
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
  return `<div class="card${rarityClass(id)}${showUp ? ' up' : ''}"${opts.attr || ' style="cursor:default"'}>
    <div class="cost${costBadgeClass(cost, def, showUp)}">${cost}</div>
    <div class="cn">${cardNameHtml(id, showUp)}</div>
    <div class="ct">${cardTypeLabel(def)}</div>
    <div class="cd">${cdBody}${deltaHtml}</div>
    ${enchantBadgeOf(id)}${innateBadgeOf(showUp ? { defId: id, upgraded: true } : id)}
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
    lines.push('  ' + list.map((e) => `${NODE_ICON[e.type] ?? '?'}${e.hp}`).join(' '));
  }
  const result = run.phase === 'victory'
    ? '✔ 通关三层'
    : run.phase === 'defeat'
      ? `✘ 倒在${ACT_NAMES[run.act - 1]} 第 ${run.nodeIndex + 1} 节点（${NODE_LABEL[run.currentType] ?? '—'}）`
      : `… 进行中（${ACT_NAMES[run.act - 1]} 第 ${run.nodeIndex + 1} 节点）`;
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
    if (G.run && G.run.phase !== 'battle') step();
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
  window.addEventListener('scroll', () => {
    const b = document.getElementById('ovBox');
    if (b && b.scrollTop > 0) window.__testScroll = b.scrollTop;
  }, { passive: true });
  if (ovBox) ovBox.addEventListener('scroll', () => { window.__testScroll = ovBox.scrollTop; }, { passive: true });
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
      <input id="testSearch" placeholder="搜索卡名" value="${kw}" style="margin-left:8px;padding:2px 8px;background:#0d1017;color:#cfd6e4;border:1px solid #2a3140;border-radius:6px">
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
    if (G.run.phase === 'battle') { render(); return; }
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
    // 关闭后回到当前 phase 的界面（战斗则什么都不做）
    if (G.run.phase !== 'battle') step();
  };
}

// ─────────── 牌堆查看（v187）：点右下角抽牌堆/弃牌堆/消耗堆打开内容 ───────────
const PILE_META = { draw: '抽牌堆', discard: '弃牌堆', exhaust: '消耗堆' };

function pileListHtml(pile) {
  const cards = pile.map((c) => {
    const def = data.cards.get(c.defId);
    const cc = computeCost(data, c);
    const cost = cc < 0 ? 'X' : cc;
    return `<div class="deckCardWrap"><div class="card${rarityClass(c.defId)}${c.upgraded ? ' up' : ''}" style="cursor:default">
      <div class="cost${costBadgeClass(cost, def, c.upgraded)}">${cost}</div>
      <div class="cn">${cardNameHtml(c.defId, c.upgraded)}</div>
      <div class="ct">${cardTypeLabel(def)}</div>
      <div class="cd">${c.upgraded ? descHtmlUpDiff(c.defId) : descHtml(c.defId, false)}</div>
      ${minionStats(c.defId, c.upgraded)}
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

