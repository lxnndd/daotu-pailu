// v86：附魔扩展（蛇行/完美契合/活力/稳定）+ 指定遗物/牌发放 + 选牌附魔 + 变化为指定牌
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;
const SIM = `${ROOT}/04_M0原型/src/sim`;
const WEB = `${ROOT}/04_M0原型/web/template.html`;

// ───────── 1) types：附魔类型扩展 ─────────
let types = readFileSync(`${SRC}/types.ts`, 'utf8');
types = types.replace(/"enchant\?: \{ type: 'sharp' \| 'nimble' \| 'swift' \| 'glam' \| 'replay'; value: number \};"/,
  "\"enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number };\"");
types = types.replace(/'sharp' \| 'nimble' \| 'swift' \| 'glam' \| 'replay'; value: number \}\[\]/g,
  "'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[]");
writeFileSync(`${SRC}/types.ts`, types, 'utf8');
console.log('types：附魔类型扩展');

// ───────── 2) state.ts：slither（抽到随机费）+ perfect_fit（洗牌置顶） ─────────
let st = readFileSync(`${SRC}/state.ts`, 'utf8');
// 2.1 洗牌后：完美契合牌放到牌堆顶
const shuffleAnchor = "      state.log.push(`洗牌：弃牌堆 ${state.drawPile.length} 张回到抽牌堆`);";
if (st.includes(shuffleAnchor) && !st.includes('完美契合')) {
  st = st.replace(shuffleAnchor, shuffleAnchor + `
      // v86：附魔「完美契合」——洗牌时置于抽牌堆顶
      {
        const perfect = state.drawPile.filter((c) => c.enchant?.type === 'perfect_fit');
        if (perfect.length) {
          const set = new Set(perfect);
          state.drawPile = state.drawPile.filter((c) => !set.has(c));
          state.drawPile.push(...perfect);
          state.log.push('完美契合：洗牌时置于抽牌堆顶');
        }
      }`);
  console.log('state.ts：perfect_fit');
}
// 2.2 抽牌后：蛇行随机费用
const drawAnchor = "    const card = state.drawPile.pop()!;";
if (st.includes(drawAnchor) && !st.includes('蛇行')) {
  st = st.replace(drawAnchor, drawAnchor + `
    // v86：附魔「蛇行」——抽到时费用随机 0~3
    if (card.enchant?.type === 'slither') {
      card.costOverride = rng.int(0, 3);
      state.log.push(`蛇行：${card.defId} 的费用变为 ${card.costOverride}`);
    }`);
  console.log('state.ts：slither');
}
writeFileSync(`${SRC}/state.ts`, st, 'utf8');

// ───────── 3) effects.ts：vigorous（首次打出额外伤害） ─────────
let eff = readFileSync(`${SRC}/effects.ts`, 'utf8');
const vigAnchor = "    enchantAtk: card.enchant?.type === 'sharp' ? card.enchant.value : undefined,";
if (eff.includes(vigAnchor) && !eff.includes('vigorous')) {
  const vigCode = `    // v86：附魔「活力」——第一次打出这张牌时额外造成 value 伤害
    enchantAtk: (card.enchant?.type === 'sharp' ? card.enchant.value : 0)
      + (card.enchant?.type === 'vigorous' && !state.relicCounters.has('__vig_' + card.uid)
        ? (() => { state.relicCounters.set('__vig_' + card.uid, 1); return card.enchant.value; })()
        : 0) || undefined,`;
  eff = eff.replace(vigAnchor, vigCode);
  console.log('effects.ts：vigorous');
}
writeFileSync(`${SRC}/effects.ts`, eff, 'utf8');

// ───────── 4) bot.ts：附魔类型 + 稳定（retain）─────────
let bot = readFileSync(`${SIM}/bot.ts`, 'utf8');
bot = bot.replace(/enchants: \{ id: string; type: 'sharp' \| 'nimble'; value: number \}\[\] \| undefined/,
  "enchants: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[] | undefined");
bot = bot.replace(/const left = new Map<string, \{ type: 'sharp' \| 'nimble'; value: number \}\[\]>\(\);/,
  "const left = new Map<string, { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[]>();");
const botLoop = `    const arr = left.get(c.defId);
    if (arr?.length) c.enchant = arr.pop()!;`;
if (bot.includes(botLoop)) {
  bot = bot.replace(botLoop, `    const arr = left.get(c.defId);
    if (arr?.length) {
      c.enchant = arr.pop()!;
      // v86：附魔「稳定」——获得「保留」
      if (c.enchant.type === 'steady') c.retain = true;
    }`);
  console.log('bot.ts：steady');
}
writeFileSync(`${SIM}/bot.ts`, bot, 'utf8');

// ───────── 5) template：ENCHANT_ZH + beginBattle 附魔挂载（steady）+ showRemovalPick enchant 分支 ─────────
let html = readFileSync(WEB, 'utf8');
html = html.replace("const ENCHANT_ZH = { sharp: '锋利', nimble: '伶俐', swift: '迅捷', glam: '华彩', replay: '重放' };",
  "const ENCHANT_ZH = { sharp: '锋利', nimble: '伶俐', swift: '迅捷', glam: '华彩', replay: '重放', slither: '蛇行', perfect_fit: '完美契合', vigorous: '活力', steady: '稳定' };");
// beginBattle 挂载循环（v58）：加 steady
const tmplLoop = `      if (arr && arr.length) c.enchant = arr.pop();`;
if (html.includes(tmplLoop)) {
  html = html.replace(tmplLoop, `      if (arr && arr.length) {
        c.enchant = arr.pop();
        if (c.enchant.type === 'steady') c.retain = true;
      }`);
  console.log('template：steady 挂载');
}
writeFileSync(WEB, html, 'utf8');
console.log('template ENCHANT_ZH 更新');
