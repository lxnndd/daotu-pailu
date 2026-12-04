// v69：事件触发战斗系统 —— 事件选项可进战斗，胜利/失败后结算并继续
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const SIM = join(ROOT, '04_M0原型', 'src', 'sim');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');
const EV = join(ROOT, '03_数据与原型', 'source', 'events.sts2.mjs');

// ───────── 1) run.ts：EventOption.battle + RunState.pendingEventBattle + apply/resolve ─────────
let run = readFileSync(join(SRC, 'run.ts'), 'utf8');

const e1 = `export interface EventOption {
  id: string; zh: string; en: string;
  cost?: { gold?: number; hp?: number; max_hp?: number; curse?: string; remove_card?: number };
  effects: { op: string; [k: string]: unknown }[];`;
const e2 = `export interface EventOption {
  id: string; zh: string; en: string;
  cost?: { gold?: number; hp?: number; max_hp?: number; curse?: string; remove_card?: number };
  effects: { op: string; [k: string]: unknown }[];
  /** v69：事件触发战斗（胜利/失败后结算对应效果），打完回到事件结果 */
  battle?: {
    enemyIds: string[];
    onWin?: { op: string; [k: string]: unknown }[];
    onLose?: { op: string; [k: string]: unknown }[];
  };`;
if (!run.includes('battle?: {')) {
  if (!run.includes(e1)) throw new Error('EventOption anchor not found');
  run = run.replace(e1, e2);
}

const r1 = `  /** 药水槽满时待玩家决定替换/丢弃的新药水（界面弹替换面板） */
  pendingPotion?: { id: string } | null;`;
const r2 = `  /** 药水槽满时待玩家决定替换/丢弃的新药水（界面弹替换面板） */
  pendingPotion?: { id: string } | null;
  /** v69：事件触发战斗的待结算数据（enemyIds + 胜负效果 + 结果文案） */
  pendingEventBattle?: {
    enemyIds: string[];
    onWin?: { op: string; [k: string]: unknown }[];
    onLose?: { op: string; [k: string]: unknown }[];
    text?: string;
  } | null;`;
if (!run.includes('pendingEventBattle?: {')) {
  if (!run.includes(r1)) throw new Error('RunState potion anchor not found');
  run = run.replace(r1, r2);
}

// applyEventOption：结算后进入事件战斗
const a1 = `  // 日志要写清「具体发生了什么」：只写「事件：XX → 成功」玩家无从核对
  run.log.push(\`事件：\${opt.zh} → \${success ? '成功' : '失败'}\${notes.length ? '：' + notes.join('、') : ''}\`);
  return { text, success };`;
const a2 = `  // 日志要写清「具体发生了什么」：只写「事件：XX → 成功」玩家无从核对
  run.log.push(\`事件：\${opt.zh} → \${success ? '成功' : '失败'}\${notes.length ? '：' + notes.join('、') : ''}\`);
  // v69：事件触发战斗 —— 挂起战斗数据，由界面/机器人进入战斗，胜负后再结算
  if (opt.battle) {
    run.pendingEventBattle = { ...opt.battle, text };
    run.phase = 'battle';
    run.log.push(\`事件战斗：\${opt.zh}（敌人：\${opt.battle.enemyIds.join('、')}）\`);
  }
  return { text, success };`;
if (!run.includes('pendingEventBattle = { ...opt.battle')) {
  if (!run.includes(a1)) throw new Error('applyEventOption anchor not found');
  run = run.replace(a1, a2);
}

// 新增 resolveEventBattle（放在 applyEventOption 后）
const f1 = `/** 执行「局内」效果（与战斗内效果分开：这些作用于卡组/金币/生命/遗物） */`;
const f2 = `/**
 * v69：事件战斗结束后的结算 —— 按胜负执行 onWin/onLose，清空待办并返回事件结果文案。
 * 界面在 onBattleEnd 里调用；机器人 fullRun 的事件分支也会调用。
 */
export function resolveEventBattle(
  data: GameData, run: RunState, rng: Rng, victory: boolean,
): string {
  const eb = run.pendingEventBattle;
  if (!eb) return '';
  run.pendingEventBattle = null;
  const effects = victory ? (eb.onWin ?? []) : (eb.onLose ?? []);
  const notes = effects.length ? applyRunEffects(data, run, effects, rng) : [];
  run.log.push(\`事件战斗\${victory ? '胜利' : '失败'}\${notes.length ? '：' + notes.join('、') : ''}\`);
  run.phase = victory ? 'event_result' : 'defeat';
  return eb.text ?? '';
}

/** 执行「局内」效果（与战斗内效果分开：这些作用于卡组/金币/生命/遗物） */`;
if (!run.includes('export function resolveEventBattle')) {
  if (!run.includes(f1)) throw new Error('applyRunEffects anchor not found');
  run = run.replace(f1, f2);
}
writeFileSync(join(SRC, 'run.ts'), run, 'utf8');
console.log('run.ts：事件战斗（EventOption.battle / pendingEventBattle / resolveEventBattle）');

// ───────── 2) template：开始战斗用事件敌人、事件选项进战斗、战后结算 ─────────
let html = readFileSync(WEB, 'utf8');
const t1 = `  const enemyIds = pickEncounter(data, run, G.rng);`;
const t2 = `  // v69：事件触发的战斗优先使用事件指定的敌人
  const enemyIds = (run.pendingEventBattle && run.pendingEventBattle.enemyIds.length)
    ? run.pendingEventBattle.enemyIds
    : pickEncounter(data, run, G.rng);`;
if (!html.includes(t1)) throw new Error('template enemyIds anchor not found');
if (!html.includes('pendingEventBattle && run.pendingEventBattle.enemyIds')) html = html.replace(t1, t2);

const t3 = `      const r = applyEventOption(data, run, o, G.rng);
      renderTop();`;
const t4 = `      const r = applyEventOption(data, run, o, G.rng);
      renderTop();
      // v69：这个选项会触发事件战斗 → 直接进战斗（结果面板等打完再显示）
      if (run.pendingEventBattle) {
        hideOverlay();
        beginBattle();
        return;
      }`;
if (!html.includes(t3)) throw new Error('template applyEventOption anchor not found');
if (!html.includes('beginBattle();\n        return;')) html = html.replace(t3, t4);

// onBattleEnd：战斗结束后若有事件战斗待结算 → 结算并显示结果
const t5 = `  finishBattle(data, G.run, G.rng, st.phase === 'victory', st.player.hp, st.gold);
  G.state = null;
  render();`;
const t6 = `  // v69：事件战斗 → 结算胜负并回到事件结果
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
  render();`;
if (!html.includes(t5)) throw new Error('template onBattleEnd anchor not found');
if (!html.includes('事件战斗 · 胜利')) html = html.replace(t5, t6);
writeFileSync(WEB, html, 'utf8');
console.log('template：事件战斗入口 + 战后结算');

// ───────── 3) fullRun：事件选项进战斗 ─────────
let fr = readFileSync(join(SIM, 'fullRun.ts'), 'utf8');
const s1 = `          const r = applyEventOption(data, run, pick, rng);
          botResolveRemoval(data, run);
          log(\`  事件「\${ev.zh}」→ \${pick.zh}（\${r.success ? '成功' : '失败'}）\`);`;
const s2 = `          const r = applyEventOption(data, run, pick, rng);
          botResolveRemoval(data, run);
          log(\`  事件「\${ev.zh}」→ \${pick.zh}（\${r.success ? '成功' : '失败'}）\`);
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
          }`;
if (!fr.includes(s1)) throw new Error('fullRun event anchor not found');
if (!fr.includes('事件战斗')) fr = fr.replace(s1, s2);
// import resolveEventBattle
fr = fr.replace('  restHeal, restUpgrade, eventsForAct, applyEventOption, canAfford, buyFromShop, cardValueOf,',
  '  restHeal, restUpgrade, eventsForAct, applyEventOption, resolveEventBattle, canAfford, buyFromShop, cardValueOf,');
writeFileSync(join(SIM, 'fullRun.ts'), fr, 'utf8');
console.log('fullRun：事件战斗');

// ───────── 4) 事件数据：改造 6 个选项为真正战斗 ─────────
let ev = readFileSync(EV, 'utf8');
const swap = (re, replacement, label) => {
  if (!re.test(ev)) { console.log('⚠ 事件选项未找到:', label); return; }
  ev = ev.replace(re, replacement);
};
swap(
  /\{ id: 'tier1',[\s\S]*?\},\n/,
  "      { id: 'tier1', zh: '第 1 档', en: 'Tier 1', effects: [], battle: { enemyIds: ['act1_gargoyle'], onWin: [POTION(1)], onLose: [HURT(6)] }, zh_result: '与 75 血训练假人战斗（以石像鬼代打）。胜利获得 1 瓶随机药水；失败失去 6 点生命。', en_result: 'Fight the training dummy. Win: gain a Potion. Lose: lose 6 HP.' },\n",
  'tier1',
);
swap(
  /\{ id: 'tier2',[\s\S]*?\},\n/,
  "      { id: 'tier2', zh: '第 2 档', en: 'Tier 2', effects: [], battle: { enemyIds: ['act1_iron_guard'], onWin: [UP(2)], onLose: [HURT(12)] }, zh_result: '与 150 血训练假人战斗（以铁甲卫代打）。胜利随机升级 2 张牌；失败失去 12 点生命。', en_result: 'Fight the dummy. Win: upgrade 2 cards. Lose: lose 12 HP.' },\n",
  'tier2',
);
swap(
  /\{ id: 'tier3',[\s\S]*?\},\n/,
  "      { id: 'tier3', zh: '第 3 档', en: 'Tier 3', effects: [], battle: { enemyIds: ['act2_bronze_puppet'], onWin: [RELIC(1)], onLose: [HURT(20)] }, zh_result: '与 300 血训练假人战斗（以青铜傀儡代打）。胜利获得 1 件随机遗物；失败失去 20 点生命。', en_result: 'Fight the dummy. Win: gain a Relic. Lose: lose 20 HP.' },\n",
  'tier3',
);
swap(
  /\{ id: 'keep', zh: '留下钥匙', en: 'Keep the Key',[\s\S]*?\},\n/,
  "      { id: 'keep', zh: '留下钥匙', en: 'Keep the Key', effects: [], battle: { enemyIds: ['act1_bandit'], onWin: [RELIC(1)], onLose: [HURT(8)] }, zh_result: '留下一把发光钥匙，山匪前来争夺（战斗）。胜利获得 1 件随机遗物；失败失去 8 点生命。', en_result: 'Keep the key and fight the bandit. Win: gain a Relic. Lose: lose 8 HP.' },\n",
  'keep',
);
swap(
  /\{ id: 'fight', zh: '挑事斗殴', en: 'Start a Brawl',[\s\S]*?\},\n/,
  "      { id: 'fight', zh: '挑事斗殴', en: 'Start a Brawl', effects: [], battle: { enemyIds: ['act2_blood_crow'], onWin: [RELIC(1)], onLose: [HURT(11)] }, zh_result: '你在茶会上挑事，与血羽鸦缠斗。胜利获得 1 件随机遗物；失败失去 11 点生命。', en_result: 'Start a brawl. Win: gain a Relic. Lose: lose 11 HP.' },\n",
  'fight',
);
swap(
  /\{ id: 'grab', zh: '抓住这团鬼火', en: 'Grab the Wisp',[\s\S]*?\},\n/,
  "      { id: 'grab', zh: '抓住这团鬼火', en: 'Grab the Wisp', effects: [], battle: { enemyIds: ['act1_bat'], onWin: [CURSE('curse_decay'), RELIC(1)], onLose: [] }, zh_result: '鬼火化作洞蝠扑来（战斗）。胜利获得「腐朽」与迷失鬼火（随机遗物）。', en_result: 'Fight the wisp. Win: add Decay and gain a Relic.' },\n",
  'grab',
);
writeFileSync(EV, ev, 'utf8');
console.log('事件数据：训练假人 3 档 / 灯火钥匙 / 圆桌茶会 / 迷失鬼火 改为真正战斗');
