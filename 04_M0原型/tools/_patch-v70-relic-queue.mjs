// v70：修「巨大扭蛋等多遗物拾取只弹一次」——遗物获得弹窗改成队列逐个弹；
//      给战斗初始化加防御（事件敌人无效/空则回退普通编队，createBattle 失败给出提示而不是空白界面）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');

// ───────── 1) run.ts：pendingRelicShow 队列 ─────────
let run = readFileSync(join(SRC, 'run.ts'), 'utf8');
const r1 = `  /** v69：事件触发战斗的待结算数据（enemyIds + 胜负效果 + 结果文案） */`;
const r2 = `  /** v70：待展示「获得遗物」弹窗的委托队列（巨大扭蛋等一次给多件时逐个弹） */
  pendingRelicShow?: string[];
  /** v69：事件触发战斗的待结算数据（enemyIds + 胜负效果 + 结果文案） */`;
if (!run.includes('pendingRelicShow?: string[]')) {
  if (!run.includes(r1)) throw new Error('run pendingEventBattle anchor not found');
  run = run.replace(r1, r2);
}
const a1 = `  run.relics.push(relic.id);`;
const a2 = `  run.relics.push(relic.id);
  // v70：获得遗物进入「待弹窗」队列（巨大扭蛋本体 + 连锁获得的遗物会依次弹）
  run.pendingRelicShow = [...(run.pendingRelicShow ?? []), relic.id];`;
if (!run.includes('pendingRelicShow ?? []')) {
  if (!run.includes(a1)) throw new Error('addRelic push anchor not found');
  run = run.replace(a1, a2);
}
writeFileSync(join(SRC, 'run.ts'), run, 'utf8');
console.log('run.ts：pendingRelicShow 队列');

// ───────── 2) template ─────────
let html = readFileSync(WEB, 'utf8');

// 2.1 新增 showPendingRelics（放在 showRelicGained 之前）
const s1 = `const RELIC_RARITY_ZH = { starter: '初始', relic: '遗物', basic: '初始', common: '普通', uncommon: '罕见', rare: '稀有', boss: 'Boss' };`;
const s2 = `/** v70：把队列里的「获得遗物」依次弹完（巨大扭蛋一次给多件时逐个弹） */
function showPendingRelics(next) {
  const q = (G.run && G.run.pendingRelicShow) ? G.run.pendingRelicShow : [];
  if (!q.length) { G.run.lastRelic = null; next(); return; }
  const id = q.shift();
  G.run.lastRelic = null;
  showRelicGained(id, () => showPendingRelics(next));
}

const RELIC_RARITY_ZH = { starter: '初始', relic: '遗物', basic: '初始', common: '普通', uncommon: '罕见', rare: '稀有', boss: 'Boss' };`;
if (!html.includes('function showPendingRelics')) {
  if (!html.includes(s1)) throw new Error('RELIC_RARITY_ZH anchor not found');
  html = html.replace(s1, s2);
}

// 2.2 弹窗调用点改队列（正则兼容 CRLF）
const c1 = /if \(G\.run\.lastRelic\) \{ showRelicGained\(G\.run\.lastRelic, \(\) => \{ hideOverlay\(\); renderTop\(\); next\(\); \}\); \}/;
if (html.match(c1)) {
  html = html.replace(c1, 'if ((G.run.pendingRelicShow || []).length) { showPendingRelics(() => { hideOverlay(); renderTop(); next(); }); }');
  console.log('template：afterNode 遗物弹窗 → 队列');
}
const c2 = /if \(G\.run\.lastRelic\) \{ showRelicGained\(G\.run\.lastRelic, \(\) => showReward\(\)\); return; \}/;
if (html.match(c2)) {
  html = html.replace(c2, 'if ((G.run.pendingRelicShow || []).length) { showPendingRelics(() => showReward()); return; }');
  console.log('template：奖励面板遗物弹窗 → 队列');
}
const c3 = /      if \(G\.run\.lastRelic\) \{\r?\n        showRelicGained\(G\.run\.lastRelic, nextFromEvent\);\r?\n        return;\r?\n      \}/;
if (html.match(c3)) {
  html = html.replace(c3, `      if ((G.run.pendingRelicShow || []).length) {
        showPendingRelics(nextFromEvent);
        return;
      }`);
  console.log('template：事件结果遗物弹窗 → 队列');
}
const c4 = /    if \(run\.lastRelic\) \{\r?\n      const id = run\.lastRelic;\r?\n      run\.lastRelic = null;\r?\n      showRelicGained\(id, \(\) => showShop\(\)\);\r?\n      return;\r?\n    \}/;
if (html.match(c4)) {
  html = html.replace(c4, `    if ((run.pendingRelicShow || []).length) {
      showPendingRelics(() => showShop());
      return;
    }`);
  console.log('template：商店遗物弹窗 → 队列');
}

// 2.3 beginBattle：敌人防御 + createBattle 失败提示
const b1 = `  const enemyIds = (run.pendingEventBattle && run.pendingEventBattle.enemyIds.length)
    ? run.pendingEventBattle.enemyIds
    : pickEncounter(data, run, G.rng);
  G.state = createBattle(data, { classId: run.classId, enemyIds, seed: G.rng.int(1, 1e9), rng: G.rng, ascension: run.mods, reviveAllowed: !run.reviveUsed });`;
const b2 = `  let enemyIds = (run.pendingEventBattle && run.pendingEventBattle.enemyIds.length)
    ? run.pendingEventBattle.enemyIds
    : pickEncounter(data, run, G.rng);
  // v70：敌人 id 必须都存在且非空，否则回退普通编队（防止出现「敌方空、手牌空」的空白战斗）
  if (!enemyIds.length || enemyIds.some((id) => !data.enemies.get(id))) {
    enemyIds = pickEncounter(data, run, G.rng);
  }
  try {
    G.state = createBattle(data, { classId: run.classId, enemyIds, seed: G.rng.int(1, 1e9), rng: G.rng, ascension: run.mods, reviveAllowed: !run.reviveUsed });
  } catch (err) {
    console.error('战斗初始化失败', err);
    alert('战斗初始化失败：' + (err && err.message ? err.message : err));
    return;
  }`;
if (!html.includes(b2)) {
  if (!html.includes(b1)) throw new Error('beginBattle anchor not found');
  html = html.replace(b1, b2);
  console.log('template：beginBattle 防御');
}
writeFileSync(WEB, html, 'utf8');
console.log('template：遗物队列弹窗 + 战斗防御完成');
