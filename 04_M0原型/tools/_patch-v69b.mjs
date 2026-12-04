// v69 续：template + fullRun + 事件数据（run.ts 已在 _patch-v69-event-battle.mjs 里改好）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');
const SIM = join(ROOT, '04_M0原型', 'src', 'sim');
const EV = join(ROOT, '03_数据与原型', 'source', 'events.sts2.mjs');

let html = readFileSync(WEB, 'utf8');

// 1) beginBattle：事件敌人
const r1 = /  const enemyIds = pickEncounter\(data, run, G\.rng\);\r?\n/;
if (!html.match(r1)) throw new Error('enemyIds anchor not found');
if (!html.includes('run.pendingEventBattle && run.pendingEventBattle.enemyIds')) {
  html = html.replace(r1, `  // v69：事件触发的战斗优先使用事件指定的敌人
  const enemyIds = (run.pendingEventBattle && run.pendingEventBattle.enemyIds.length)
    ? run.pendingEventBattle.enemyIds
    : pickEncounter(data, run, G.rng);
`);
  console.log('template：beginBattle 事件敌人');
}

// 2) 事件选项 → 进战斗
const r2 = /      const r = applyEventOption\(data, run, o, G\.rng\);\r?\n      renderTop\(\);\r?\n/;
if (!html.match(r2)) throw new Error('applyEventOption anchor not found');
if (!html.includes('if (run.pendingEventBattle) {\n        hideOverlay();')) {
  html = html.replace(r2, (m) => m + `      // v69：这个选项会触发事件战斗 → 直接进战斗（结果面板等打完再显示）
      if (run.pendingEventBattle) {
        hideOverlay();
        beginBattle();
        return;
      }
`);
  console.log('template：事件选项进战斗');
}

// 3) onBattleEnd：事件战斗结算
const r3 = /  finishBattle\(data, G\.run, G\.rng, st\.phase === 'victory', st\.player\.hp, st\.gold\);\r?\n  G\.state = null;\r?\n  render\(\);\r?\n/;
if (!html.match(r3)) throw new Error('onBattleEnd anchor not found');
if (!html.includes('事件战斗 · 胜利')) {
  html = html.replace(r3, `  // v69：事件战斗 → 结算胜负并回到事件结果
  if (G.run.pendingEventBattle) {
    const victory = st.phase === 'victory';
    const text = resolveEventBattle(data, G.run, G.rng, victory);
    G.state = null;
    render();
    if (!victory) { showDefeat(); return; }
    showOverlay(\`<h2>事件战斗 · 胜利</h2><p>\${text}</p>
      <p style="color:var(--fg3)">战斗结果已结算，继续前进。</p>
      <button class="primary" id="ovNext">继续</button>\`);
    document.getElementById('ovNext').onclick = () => afterNode();
    return;
  }
  finishBattle(data, G.run, G.rng, st.phase === 'victory', st.player.hp, st.gold);
  G.state = null;
  render();
`);
  console.log('template：战后事件结算');
}
writeFileSync(WEB, html, 'utf8');

// 4) fullRun：事件战斗
let fr = readFileSync(join(SIM, 'fullRun.ts'), 'utf8');
const s1 = `          const r = applyEventOption(data, run, pick, rng);
          botResolveRemoval(data, run);
          log(\`  事件「\${ev.zh}」→ \${pick.zh}（\${r.success ? '成功' : '失败'}）\`);`;
if (!fr.includes(s1)) throw new Error('fullRun event anchor not found');
if (!fr.includes('事件战斗')) {
  fr = fr.replace(s1, s1 + `
          // v69：事件触发战斗 → 机器人打一场
          if (run.pendingEventBattle) {
            const eb = run.pendingEventBattle;
            const res = runBattle(data, {
              classId: run.classId,
              enemyIds: eb.enemyIds,
              seed: rng.int(1, 1e9),
              rng,
              deckCardIds: run.deck,
              upgradedIds: run.upgraded,
              relicIds: run.relics,
              ascension: run.mods,
              startHp: run.hp,
              reviveAllowed: !run.reviveUsed,
              potionIds: [...run.potions],
              startGold: run.gold,
              potionCount: run.potions.length,
            });
            run.hp = res.hpLeft;
            if (typeof res.goldLeft === 'number') run.gold = res.goldLeft;
            resolveEventBattle(data, run, rng, res.victory);
            log(\`  事件战斗：\${res.victory ? '胜利' : '失败'}（\${res.turns} 回合）\`);
            if (!res.victory) break;
          }`);
}
fr = fr.replace('  restHeal, restUpgrade, eventsForAct, applyEventOption, canAfford, buyFromShop, cardValueOf,',
  '  restHeal, restUpgrade, eventsForAct, applyEventOption, resolveEventBattle, canAfford, buyFromShop, cardValueOf,');
writeFileSync(join(SIM, 'fullRun.ts'), fr, 'utf8');
console.log('fullRun：事件战斗');

// 5) 事件数据
let ev = readFileSync(EV, 'utf8');
const swap = (re, replacement, label) => {
  if (!re.test(ev)) { console.log('⚠ 事件选项未找到:', label); return; }
  ev = ev.replace(re, replacement);
};
swap(/\{ id: 'tier1',[\s\S]*?\},\n/,
  "      { id: 'tier1', zh: '第 1 档', en: 'Tier 1', effects: [], battle: { enemyIds: ['act1_gargoyle'], onWin: [POTION(1)], onLose: [HURT(6)] }, zh_result: '与 75 血训练假人战斗（以石像鬼代打）。胜利获得 1 瓶随机药水；失败失去 6 点生命。', en_result: 'Fight the training dummy. Win: gain a Potion. Lose: lose 6 HP.' },\n", 'tier1');
swap(/\{ id: 'tier2',[\s\S]*?\},\n/,
  "      { id: 'tier2', zh: '第 2 档', en: 'Tier 2', effects: [], battle: { enemyIds: ['act1_iron_guard'], onWin: [UP(2)], onLose: [HURT(12)] }, zh_result: '与 150 血训练假人战斗（以铁甲卫代打）。胜利随机升级 2 张牌；失败失去 12 点生命。', en_result: 'Fight the dummy. Win: upgrade 2 cards. Lose: lose 12 HP.' },\n", 'tier2');
swap(/\{ id: 'tier3',[\s\S]*?\},\n/,
  "      { id: 'tier3', zh: '第 3 档', en: 'Tier 3', effects: [], battle: { enemyIds: ['act2_bronze_puppet'], onWin: [RELIC(1)], onLose: [HURT(20)] }, zh_result: '与 300 血训练假人战斗（以青铜傀儡代打）。胜利获得 1 件随机遗物；失败失去 20 点生命。', en_result: 'Fight the dummy. Win: gain a Relic. Lose: lose 20 HP.' },\n", 'tier3');
swap(/\{ id: 'keep', zh: '留下钥匙',[\s\S]*?\},\n/,
  "      { id: 'keep', zh: '留下钥匙', en: 'Keep the Key', effects: [], battle: { enemyIds: ['act1_bandit'], onWin: [RELIC(1)], onLose: [HURT(8)] }, zh_result: '留下一把发光钥匙，山匪前来争夺（战斗）。胜利获得 1 件随机遗物；失败失去 8 点生命。', en_result: 'Keep the key and fight the bandit. Win: gain a Relic. Lose: lose 8 HP.' },\n", 'keep');
swap(/\{ id: 'fight', zh: '挑事斗殴',[\s\S]*?\},\n/,
  "      { id: 'fight', zh: '挑事斗殴', en: 'Start a Brawl', effects: [], battle: { enemyIds: ['act2_blood_crow'], onWin: [RELIC(1)], onLose: [HURT(11)] }, zh_result: '你在茶会上挑事，与血羽鸦缠斗。胜利获得 1 件随机遗物；失败失去 11 点生命。', en_result: 'Start a brawl. Win: gain a Relic. Lose: lose 11 HP.' },\n", 'fight');
swap(/\{ id: 'grab', zh: '抓住这团鬼火',[\s\S]*?\},\n/,
  "      { id: 'grab', zh: '抓住这团鬼火', en: 'Grab the Wisp', effects: [], battle: { enemyIds: ['act1_bat'], onWin: [CURSE('curse_decay'), RELIC(1)], onLose: [] }, zh_result: '鬼火化作洞蝠扑来（战斗）。胜利获得「腐朽」与迷失鬼火（随机遗物）。', en_result: 'Fight the wisp. Win: add Decay and gain a Relic.' },\n", 'grab');
writeFileSync(EV, ev, 'utf8');
console.log('事件数据：6 个选项改为真正战斗');
