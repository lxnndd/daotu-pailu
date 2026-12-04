// v81：中立卡对照官方修正（费用/大奖/撕咬递增/能力牌括号说明）+ 遗物修正（牡蛎/羊毛剪/口红）+ 休息升级预览 + 死亡界面去战绩复制 + 录制按钮置顶层
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const REF = `${ROOT}/03_数据与原型/参考`;
const SRC = `${ROOT}/04_M0原型/src/core`;
const WEB = `${ROOT}/04_M0原型/web/template.html`;

// ───────── 1) 中立卡数据 ─────────
const cp = `${REF}/STS2_无色牌_映射.json`;
const cards = JSON.parse(readFileSync(cp, 'utf8'));
const C = new Map(cards.map((c) => [c.id, c]));
const patch = (id, o) => { const c = C.get(id); if (!c) { console.log('⚠ 找不到', id); return; } Object.assign(c, o); };
// 官方费用
patch('neutral_panache', { cost: 0 });
patch('neutral_stratagem', { cost: 1 });
patch('neutral_beat_down', { cost: 3 });
patch('neutral_rolling_boulder', { cost: 3 });
// 大奖：3 张随机 0 费「无色牌」
patch('neutral_jackpot', {
  effects: [
    { op: 'damage', amount: 25, target: 'target' },
    { op: 'add_random_card', class_filter: 'neutral', cost_max: 0, count: 3, to: 'hand' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 30, target: 'target' },
      { op: 'add_random_card', class_filter: 'neutral', cost_max: 0, count: 3, to: 'hand', upgraded: true },
    ],
  },
  note: '忠实：造成 25 点伤害；将 3 张随机 0 费无色牌加入手牌（升级：已升级）',
});
// 撕咬：官方递增 +1（升级 +2）
patch('neutral_maul', {
  effects: [
    { op: 'damage', amount: 5, times: 2, target: 'target' },
    { op: 'apply_status', status: 'maul_bonus', stacks: 1, target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 6, times: 2, target: 'target' },
      { op: 'apply_status', status: 'maul_bonus', stacks: 2, target: 'self' },
    ],
  },
  note: '忠实：造成 5 点伤害两次；本场战斗中所有「撕咬」伤害 +1（升级 6 伤两次、+2）',
});
// 能力牌括号说明（本作增强：把实际机制写清楚）
const POWER_DESC = {
  neutral_rolling_boulder: '在你的回合开始时，对所有敌人造成 5 点伤害，然后该伤害每回合 +5（升级起始 10）。',
  neutral_mayhem: '在你的回合开始时，打出你抽牌堆顶部的牌（不消耗能量，按正常规则结算并进入弃牌堆）。',
  neutral_eternal_armor: '获得 9 层覆甲：每回合结束时获得等量格挡，然后覆甲减少 1 层（升级 12 层）。',
  neutral_entropy: '在你的回合开始时，将你手牌中的 1 张随机牌变化为另一张随机牌。',
  neutral_nostalgia: '每回合首次打出攻击或技能牌时，将其置于你的抽牌堆顶部（下回合会再次抽到）。',
  neutral_calamity: '每当你打出一张攻击牌，将一张随机攻击牌加入你的手牌（本场战斗有效）。',
  neutral_stratagem: '每当你洗牌时，从抽牌堆随机 3 张中选 1 张加入你的手牌。',
  neutral_panache: '每当你在一回合内打出 5 张牌，对所有敌人造成 10 点伤害（每回合可多次触发，升级 14）。',
  neutral_fasten: '本场战斗中，你的所有「防御」牌额外获得 4 点格挡（升级 6）。',
  neutral_prep_time: '每回合开始时获得 4 点活力；活力让你的下一张攻击牌额外造成等量伤害（升级 6 点活力）。',
  neutral_beacon_of_hope: '每当你在自己的回合获得格挡时，其他玩家获得等量一半的格挡。',
};
for (const [id, desc] of Object.entries(POWER_DESC)) {
  const c = C.get(id);
  if (c) c.zh_desc = desc;
}
writeFileSync(cp, JSON.stringify(cards, null, 2) + '\n', 'utf8');
console.log('中立卡：费用/大奖/撕咬/能力说明已修正');

// ───────── 2) 遗物数据 ─────────
const rp = `${REF}/STS2_遗物_映射.json`;
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const R = new Map(relics.map((r) => [r.id, r]));
const oyster = R.get('relic_nutritious_oyster');
if (oyster) {
  oyster.effects = [{ op: 'max_hp', amount: 11 }, { op: 'heal', amount: 11 }];
  oyster.note = '忠实：拾取时最大生命 +11 并回复 11 点生命（生命不会留空）';
  oyster.zh_desc = '拾取时，最大生命 +11，并回复 11 点生命。';
}
const shears = R.get('relic_precarious_shears');
if (shears) {
  shears.effects = [{ op: 'remove_cards', count: 2 }, { op: 'lose_hp', amount: 16 }];
  shears.note = '忠实：拾取时移除 2 张牌，并失去 16 点生命（当前生命，不是最大生命）';
  shears.zh_desc = '拾取时，从牌组中移除 2 张牌，并失去 16 点生命。';
}
const rouge = R.get('relic_sparkling_rouge');
if (rouge) {
  rouge.zh_desc = '在你的第 3 回合开始时，获得 1 点力量与 1 点敏捷。';
}
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log('遗物：牡蛎/羊毛剪/闪亮口红已修正');

// ───────── 3) run.ts：max_hp 减少时生命 clamp ─────────
let run = readFileSync(`${SRC}/run.ts`, 'utf8');
const oldMax = `    case 'max_hp': {
      const a = num('amount');
      run.maxHp += a;
      if (a > 0) run.hp += a;
      run.log.push(\`遗物「\${relic.zh}」最大生命 \${a >= 0 ? '+' : ''}\${a}\`);
      return true;
    }`;
const newMax = `    case 'max_hp': {
      const a = num('amount');
      run.maxHp += a;
      if (a > 0) run.hp += a;
      // v81：最大生命下降时，当前生命必须一起 clamp（否则会出现 90/74 这种非法状态）
      run.hp = Math.min(run.hp, run.maxHp);
      run.log.push(\`遗物「\${relic.zh}」最大生命 \${a >= 0 ? '+' : ''}\${a}\`);
      return true;
    }`;
if (run.includes(oldMax)) {
  run = run.replace(oldMax, newMax);
  writeFileSync(`${SRC}/run.ts`, run, 'utf8');
  console.log('run.ts：max_hp 减少时 clamp 当前生命');
}

// ───────── 4) template：休息升级预览 + 死亡去战绩 + 录制按钮置顶 ─────────
let html = readFileSync(WEB, 'utf8');
// 4.1 休息处「查看升级后效果」按钮
const upBtnAnchor = `  const upBtn = \`<button class="optBtn" id="ovUpgrade"><b>参悟功法</b><span>从卡组里自选一张牌升级</span></button>\`;`;
if (html.includes(upBtnAnchor) && !html.includes('ovUpPreview')) {
  html = html.replace(upBtnAnchor, upBtnAnchor + `
  const upPreviewBtn = \`<button class="optBtn" id="ovUpPreview"><b>查看升级效果</b><span>先看看每张牌升级后会变成什么样</span></button>\`;`);
  // 面板按钮拼接：在 upBtn 出现处（btns 组合）加 upPreviewBtn —— 用 healBtn + upBtn 的拼接处替换
  const combos = ['const btns = healBtn + upBtn + cookBtn;', 'btns = healBtn + upBtn + cookBtn;', 'healBtn + upBtn'];
  let added = false;
  for (const comb of ['const btns = healBtn + upBtn + cookBtn;', 'btns = healBtn + upBtn + cookBtn;']) {
    if (html.includes(comb)) {
      html = html.replace(comb, comb.replace('healBtn + upBtn', 'healBtn + upBtn + upPreviewBtn'));
      added = true;
    }
  }
  if (!added) html = html.replace('healBtn + upBtn', 'healBtn + upBtn + upPreviewBtn');
  // 点击处理：显示卡组升级预览后再回休息面板
  const leaveAnchor = `  const leave = document.getElementById('ovLeave');`;
  if (html.includes(leaveAnchor) && !html.includes("getElementById('ovUpPreview')")) {
    html = html.replace(leaveAnchor, leaveAnchor + `
  const upPrev = document.getElementById('ovUpPreview');
  if (upPrev) upPrev.onclick = () => {
    const prev = deckShowUpgrade;
    deckShowUpgrade = true;
    showOverlay('<h2>升级预览</h2><p style="color:var(--fg3)">下面是卡组中每张牌升级后的效果（绿色为变化）。</p>' + deckListHtml() + '<div style="margin-top:16px"><button class="primary" id="ovClosePreview">返回休息</button></div>');
    document.getElementById('ovClosePreview').onclick = () => { deckShowUpgrade = prev; showRest(); };
  };`);
    console.log('template：休息处升级预览按钮');
  }
}
// 4.2 死亡界面去掉「复制战绩」
const defeatTrace = `    \${traceHtml()}
    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局</button></div>`);
if (html.includes('```') === false) { /* noop */ }
const oldDefeat = html.match(/    \$\{traceHtml\(\)\}\r?\n    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局<\/button><\/div>`\);\r?\n  wireTrace\(\);/);
if (oldDefeat) {
  html = html.replace(oldDefeat[0], `    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局</button></div>`);`);
  console.log('template：死亡界面去掉战绩复制');
} else console.log('⚠ 死亡界面 trace 锚点未命中');
// 4.3 录制按钮：固定在顶栏区、z-index 高于 overlay（死亡后也能点）
if (html.includes("btn.style.cssText = 'color:#ffd479;border-color:#8a6d2f';")) {
  html = html.replace("btn.style.cssText = 'color:#ffd479;border-color:#8a6d2f';",
    "btn.style.cssText = 'position:fixed;right:170px;top:8px;z-index:99999;color:#ffd479;border-color:#8a6d2f;background:#1c2030;padding:2px 8px;border-radius:6px;font-size:12px;cursor:pointer';");
  console.log('template：录制按钮固定置顶（死亡后可见）');
}
writeFileSync(WEB, html, 'utf8');
console.log('template 修改完成');
