// 道途牌录 · 战斗录制器（BROWSER CONSOLE 脚本）
// ═══════════════════════════════════════════════════════════════════════
// 用法：
//   1. 打开游戏页面（http://47.105.123.182:8728/ 或本地 三层试玩.html）
//   2. 按 F12 → Console → 把本文件全部内容粘贴进去 → 回车
//   3. 正常游玩；打完想导出时执行：__REC.download()
//   4. 想清空重来：__REC.reset()
//
// 录制内容（每场战斗）：
//   · seed / 职业 / 难度 / 遗物 / 完整卡组 / 敌人列表（可直接喂给 src/sim/bot.ts 的 runBattle 复现）
//   · 每回合核心快照（生命/格挡/能量/手牌/各牌堆数量/敌人血量与状态）
//   · 战斗日志增量（逐行）
//   · 无限循环检测：同一手牌指纹连续 8 次（约 2.4 秒）或单回合日志 >120 行时，
//     记录一条 anomaly（含最近 40 行日志与完整快照），导出后可直接定位无限触发。
//
// 隐私：只在本地内存里记录，不联网；导出为本地 JSON 文件。
// ═══════════════════════════════════════════════════════════════════════
(() => {
  if (window.__REC) {
    console.log('[录制器] 已开启。导出：__REC.download()；清空：__REC.reset()');
    return;
  }
  const REC = { version: 2, startedAt: new Date().toISOString(), battles: [], anomalies: [] };
  window.__REC = REC;

  let cur = null;
  let lastLog = 0;
  let lastSig = '';
  let lastHand = '';
  let sameHandCount = 0;

  const snapshot = (st) => ({
    t: st.turn,
    phase: st.phase,
    hp: st.player.hp,
    maxHp: st.player.maxHp,
    block: st.player.block,
    energy: st.energy,
    hand: st.hand.map((c) => c.defId + (c.upgraded ? '+' : '')),
    draw: st.drawPile.length,
    discard: st.discardPile.length,
    exhaust: st.exhaustPile.length,
    enemies: st.enemies.map((e) => ({
      id: e.defId,
      hp: e.hp,
      block: e.block,
      next: e.nextMoveId,
      statuses: e.statuses ? [...e.statuses] : [],
    })),
    statuses: st.player.statuses ? [...st.player.statuses] : [],
  });

  const startBattle = (st, run) => {
    cur = {
      startedAt: new Date().toISOString(),
      seed: st.seed,
      classId: run.classId,
      ascension: run.ascension ?? 0,
      relics: [...run.relics],
      deck: [...run.deck],
      upgraded: [...(run.upgraded ?? [])],
      enemyIds: st.enemies.map((e) => e.defId),
      snapshots: [],
      log: [],
      anomalies: [],
    };
    lastLog = (st.log || []).length;
    lastSig = '';
    cur.snapshots.push(snapshot(st));
    console.log(`[录制器] 开始录制战斗：${cur.classId} vs ${cur.enemyIds.join(',')} seed=${cur.seed}`);
  };

  const finishBattle = (st, result) => {
    if (!cur) return;
    cur.result = result;
    cur.finishedAt = new Date().toISOString();
    cur.final = st ? snapshot(st) : null;
    REC.battles.push(cur);
    console.log(`[录制器] 战斗结束（${result}），累计 ${REC.battles.length} 场`);
    cur = null;
  };

  const getG = () => {
    // 游戏页面的 G 是顶层 const（全局词法环境），console 可访问；
    // 若被包在别的作用域里，则退回 window.G。
    try { if (typeof G !== 'undefined' && G) return G; } catch { /* ignore */ }
    return window.G || null;
  };

  const tick = () => {
    const g = getG();
    const run = g && g.run;
    const st = g && g.state;
    if (!st || !run) {
      if (cur) finishBattle(null, 'interrupted');
      return;
    }
    if (!cur) startBattle(st, run);
    if (!cur) return;

    if (st.phase === 'victory' || st.phase === 'defeat') {
      cur.snapshots.push(snapshot(st));
      finishBattle(st, st.phase);
      return;
    }

    // 日志增量
    const log = st.log || [];
    for (let i = lastLog; i < log.length; i++) cur.log.push({ turn: st.turn, line: log[i] });
    lastLog = log.length;

    // 关键状态变化才记快照（避免每 300ms 一份）
    const s = snapshot(st);
    const sig = [s.t, s.energy, s.hp, s.block, s.hand.join(',')].join('|');
    if (sig !== lastSig) {
      cur.snapshots.push(s);
      lastSig = sig;
    }

    // 无限循环检测
    const hand = s.hand.join(',');
    if (hand === lastHand && hand !== '') sameHandCount++;
    else { sameHandCount = 0; lastHand = hand; }
    const logsThisTurn = cur.log.filter((l) => l.turn === st.turn).length;
    if (sameHandCount >= 8 || logsThisTurn > 120) {
      const anomaly = {
        at: new Date().toISOString(),
        turn: st.turn,
        hand: s.hand,
        energy: st.energy,
        logsThisTurn,
        snapshot: s,
        recentLog: cur.log.slice(-40).map((l) => l.line),
      };
      cur.anomalies.push(anomaly);
      REC.anomalies.push(anomaly);
      sameHandCount = 0;
      console.warn('[录制器] 检测到疑似无限循环，已记录 anomaly', anomaly);
    }
  };

  REC.download = () => {
    const payload = JSON.stringify(REC, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `daotu-battlelog-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    console.log(`[录制器] 已导出 ${REC.battles.length} 场战斗、${REC.anomalies.length} 条异常`);
  };
  REC.reset = () => {
    REC.battles = [];
    REC.anomalies = [];
    cur = null;
    console.log('[录制器] 已清空');
  };
  REC.status = () => ({
    battles: REC.battles.length,
    anomalies: REC.anomalies.length,
    current: cur ? { turn: cur.snapshots.length, enemyIds: cur.enemyIds } : null,
  });

  setInterval(tick, 300);
  console.log('[录制器] 已启动：自动记录每场战斗。导出：__REC.download()，查看：__REC.status()');
})();
