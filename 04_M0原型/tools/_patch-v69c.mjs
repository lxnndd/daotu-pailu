// v69 续 2：fullRun（正则）+ 事件数据
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SIM = join(ROOT, '04_M0原型', 'src', 'sim');
const EV = join(ROOT, '03_数据与原型', 'source', 'events.sts2.mjs');

let fr = readFileSync(join(SIM, 'fullRun.ts'), 'utf8');
const re = /(          const r = applyEventOption\(data, run, pick, rng\);\r?\n          botResolveRemoval\(data, run\);\r?\n          log\(`  事件「\$\{ev\.zh\}」→ \$\{pick\.zh\}（\$\{r\.success \? '成功' : '失败'\}）`\);)/;
const m = fr.match(re);
if (!m) throw new Error('fullRun event anchor not found (regex)');
if (!fr.includes('事件战斗')) {
  fr = fr.replace(re, (s) => s + `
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
console.log('fullRun：事件战斗（正则）');

let ev = readFileSync(EV, 'utf8');
const swap = (pattern, replacement, label) => {
  const re2 = new RegExp(pattern);
  if (!re2.test(ev)) { console.log('⚠ 事件选项未找到:', label); return; }
  ev = ev.replace(re2, replacement);
};
swap("\\{ id: 'tier1',[\\s\\S]*?\\},\\n",
  "      { id: 'tier1', zh: '第 1 档', en: 'Tier 1', effects: [], battle: { enemyIds: ['act1_gargoyle'], onWin: [POTION(1)], onLose: [HURT(6)] }, zh_result: '与 75 血训练假人战斗（以石像鬼代打）。胜利获得 1 瓶随机药水；失败失去 6 点生命。', en_result: 'Fight the training dummy. Win: gain a Potion. Lose: lose 6 HP.' },\n", 'tier1');
swap("\\{ id: 'tier2',[\\s\\S]*?\\},\\n",
  "      { id: 'tier2', zh: '第 2 档', en: 'Tier 2', effects: [], battle: { enemyIds: ['act1_iron_guard'], onWin: [UP(2)], onLose: [HURT(12)] }, zh_result: '与 150 血训练假人战斗（以铁甲卫代打）。胜利随机升级 2 张牌；失败失去 12 点生命。', en_result: 'Fight the dummy. Win: upgrade 2 cards. Lose: lose 12 HP.' },\n", 'tier2');
swap("\\{ id: 'tier3',[\\s\\S]*?\\},\\n",
  "      { id: 'tier3', zh: '第 3 档', en: 'Tier 3', effects: [], battle: { enemyIds: ['act2_bronze_puppet'], onWin: [RELIC(1)], onLose: [HURT(20)] }, zh_result: '与 300 血训练假人战斗（以青铜傀儡代打）。胜利获得 1 件随机遗物；失败失去 20 点生命。', en_result: 'Fight the dummy. Win: gain a Relic. Lose: lose 20 HP.' },\n", 'tier3');
swap("\\{ id: 'keep', zh: '留下钥匙',[\\s\\S]*?\\},\\n",
  "      { id: 'keep', zh: '留下钥匙', en: 'Keep the Key', effects: [], battle: { enemyIds: ['act1_bandit'], onWin: [RELIC(1)], onLose: [HURT(8)] }, zh_result: '留下一把发光钥匙，山匪前来争夺（战斗）。胜利获得 1 件随机遗物；失败失去 8 点生命。', en_result: 'Keep the key and fight the bandit. Win: gain a Relic. Lose: lose 8 HP.' },\n", 'keep');
swap("\\{ id: 'fight', zh: '挑事斗殴',[\\s\\S]*?\\},\\n",
  "      { id: 'fight', zh: '挑事斗殴', en: 'Start a Brawl', effects: [], battle: { enemyIds: ['act2_blood_crow'], onWin: [RELIC(1)], onLose: [HURT(11)] }, zh_result: '你在茶会上挑事，与血羽鸦缠斗。胜利获得 1 件随机遗物；失败失去 11 点生命。', en_result: 'Start a brawl. Win: gain a Relic. Lose: lose 11 HP.' },\n", 'fight');
swap("\\{ id: 'grab', zh: '抓住这团鬼火',[\\s\\S]*?\\},\\n",
  "      { id: 'grab', zh: '抓住这团鬼火', en: 'Grab the Wisp', effects: [], battle: { enemyIds: ['act1_bat'], onWin: [CURSE('curse_decay'), RELIC(1)], onLose: [] }, zh_result: '鬼火化作洞蝠扑来（战斗）。胜利获得「腐朽」与迷失鬼火（随机遗物）。', en_result: 'Fight the wisp. Win: add Decay and gain a Relic.' },\n", 'grab');
writeFileSync(EV, ev, 'utf8');
console.log('事件数据：6 个选项改为真正战斗');
