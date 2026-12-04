// v63：中立牌 A 级最后 3 张 —— 狠揍(Beat Down) / 乱战(Mayhem) / 未掘宝石(Hidden Gem, Replay 附魔)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) rules：乱战状态 ─────────
let rules = readFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), 'utf8');
if (!rules.includes("id: 'mayhem'")) {
  const anchor = /  \{ id: 'retain_hand', zh: '符文金字塔'/;
  const insert = [
    '  // 乱战（Mayhem）：每回合开始时打出抽牌堆顶部的牌',
    "  { id: 'mayhem', zh: '乱战', en: 'Mayhem', is_debuff: false,",
    "    stacking: 'intensity_permanent', decay: 'none',",
    "    zh_desc: '每回合开始时，打出你抽牌堆顶部的牌。', en_desc: 'At the start of each turn, play the top card of your draw pile.' },",
    '',
  ].join('\n');
  rules = rules.replace(anchor, insert + "  { id: 'retain_hand', zh: '符文金字塔'");
  writeFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), rules, 'utf8');
  console.log('rules：mayhem');
}

// ───────── 2) types：附魔 replay ─────────
let types = readFileSync(join(SRC, 'types.ts'), 'utf8');
types = types.replace(
  "enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam'; value: number };",
  "enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay'; value: number };",
);
types = types.replace(
  "enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam'; value: number }[];",
  "enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay'; value: number }[];",
);
writeFileSync(join(SRC, 'types.ts'), types, 'utf8');
console.log('types：附魔 replay');

// ───────── 3) effects：glam 旁加 replay + 公共「不扣费打出」helper + 三个新 op ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');

// 3.1 playCard 中的 glam 处理旁：replay（每次打出额外结算 value 次）
const g1 = `  // 迅捷（swift）：第一次打出这张牌时抽 N 张牌`;
const g2 = `  // 重放（replay）：这张牌额外结算 N 次（未掘宝石）
  if (card.enchant?.type === 'replay') {
    const n = Math.max(1, card.enchant.value ?? 2);
    state.log.push(\`重放：\${def.id} 额外结算 \${n} 次\`);
    for (let i = 0; i < n; i++) runEffects(ctx, effectsOf(data, playInst));
  }
  // 迅捷（swift）：第一次打出这张牌时抽 N 张牌`;
if (!eff.includes(g1)) throw new Error('swift anchor not found');
eff = eff.replace(g1, g2);

// 3.2 helper + 新 op（放在 playCard 之前）
const helperAnchor = `export function playCard(
  data: GameData,`;
const helper = `/**
 * 不扣费地「打出」一张牌（狠揍 / 乱战用）：结算效果，然后按牌的类型归位（消耗/弃牌堆）。
 * 不占用手牌、不扣能量，但会正常计入出牌统计并触发击杀/胜负判定。
 */
export function playCardWithoutCost(
  data: GameData,
  state: BattleState,
  rng: Rng,
  card: CardInstance,
  tracker: { unimplemented: Set<string>; warnings: string[] },
): void {
  const def = data.cards.get(card.defId);
  if (!def) return;
  const alive = state.enemies.filter((e) => e.hp > 0);
  const target = alive.length ? alive[rng.int(0, alive.length - 1)]! : null;
  const ctx = {
    data, state, rng, self: state.player, cardTarget: target, source: 'card' as const, tracker,
  };
  state.lastPlayedCardId = def.id;
  state.lastPlayedCost = 0;
  state.cardsPlayedThisTurn++;
  state.cardsPlayedThisCombat++;
  if (def.type === 'attack') { state.attacksPlayedThisTurn++; state.attacksPlayedThisCombat++; }
  runEffects(ctx, effectsOf(data, card));
  // 去向
  const exhausts = def.type === 'power'
    || def.keywords?.includes('exhaust') || def.upgrade?.keywords?.includes('exhaust')
    || def.effects.some((e) => e.op === 'exhaust' && e.target === 'self');
  if (exhausts) {
    state.exhaustPile.push(card);
    state.lastExhaustedCardId = def.id;
    onPlayerExhausts(data, state, rng, 1);
  } else {
    state.discardPile.push(card);
  }
  checkBattleEnd(state);
}

export function playCard(
  data: GameData,`;
if (!eff.includes(helperAnchor)) throw new Error('playCard anchor not found');
eff = eff.replace(helperAnchor, helper);

// 3.3 op：play_random_discard_attacks / enchant_random_drawpile
const opAnchor = `    case 'search_rare_from_draw': {`;
const opAdd = `    case 'play_random_discard_attacks': {
      // 狠揍（Beat Down）：从弃牌堆随机打出 N 张攻击牌
      const n = Math.max(1, num('count', 3));
      for (let i = 0; i < n; i++) {
        const cands = state.discardPile.filter((c) => data.cards.get(c.defId)?.type === 'attack');
        if (!cands.length) break;
        const card = cands[ctx.rng.int(0, cands.length - 1)]!;
        state.discardPile.splice(state.discardPile.indexOf(card), 1);
        playCardWithoutCost(data, state, ctx.rng, card, ctx.tracker);
        if (state.phase === 'victory' || state.phase === 'defeat') break;
      }
      break;
    }
    case 'enchant_random_drawpile': {
      // 未掘宝石（Hidden Gem）：给抽牌堆里一张没有重放的随机牌附魔「重放 N」
      const type = String(e.enchant_type ?? 'replay');
      const value = Math.max(1, num('value', 2));
      const cands = state.drawPile.filter((c) => !c.enchant);
      if (!cands.length) { state.log.push('未掘宝石：抽牌堆里没有可附魔的牌'); break; }
      const card = cands[ctx.rng.int(0, cands.length - 1)]!;
      card.enchant = { type: type as 'replay', value };
      state.log.push(\`未掘宝石：抽牌堆中的 \${card.defId} 获得「重放 \${value}」\`);
      break;
    }
    case 'search_rare_from_draw': {`;
if (!eff.includes(opAnchor)) throw new Error('search_rare op anchor not found');
eff = eff.replace(opAnchor, opAdd);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：replay 附魔 + playCardWithoutCost + 狠揍/未掘宝石 op');

// ───────── 4) engine：乱战每回合开始打顶牌 ─────────
let eng = readFileSync(join(SRC, 'engine.ts'), 'utf8');
const e1 = `  // 准备时间（Prep Time）：每回合开始获得活力`;
const e2 = `  // 乱战（Mayhem）：每回合开始时打出抽牌堆顶部的牌
  if (getStatus(state.player, 'mayhem') > 0 && state.drawPile.length) {
    const card = state.drawPile.pop()!;
    state.log.push('乱战：打出抽牌堆顶部的牌');
    playCardWithoutCost(data, state, rng, card, tracker);
  }
  // 准备时间（Prep Time）：每回合开始获得活力`;
if (!eng.includes(e1)) throw new Error('engine prep anchor not found');
eng = eng.replace(e1, e2);
// import playCardWithoutCost
const imp = `import { runEffects, fireRelicTrigger, tryRevive, pendingPickCount, triggerStatuses, spreadPoisonOnDeaths, runRuneAction, processDeathrattles, collectRelicPassives, passiveOf, flushHpLossTriggers, type EffectContext } from './effects.ts';`;
const imp2 = `import { runEffects, fireRelicTrigger, tryRevive, pendingPickCount, triggerStatuses, spreadPoisonOnDeaths, runRuneAction, processDeathrattles, collectRelicPassives, passiveOf, flushHpLossTriggers, playCardWithoutCost, type EffectContext } from './effects.ts';`;
if (eng.includes(imp)) eng = eng.replace(imp, imp2);
writeFileSync(join(SRC, 'engine.ts'), eng, 'utf8');
console.log('engine：乱战 + 导入 playCardWithoutCost');

// ───────── 5) 卡牌数据 ─────────
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_beat_down', {
  type: 'skill', cost: 1,
  effects: [{ op: 'play_random_discard_attacks', count: 3 }],
  upgrade: { effects: [{ op: 'play_random_discard_attacks', count: 4 }] },
  note: '忠实：打出你弃牌堆中的 3 张随机攻击牌（升级 4）',
});
patch('neutral_mayhem', {
  type: 'power', cost: 2,
  effects: [{ op: 'apply_status', status: 'mayhem', stacks: 1, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'mayhem', stacks: 1, target: 'self' }], cost: 1 },
  note: '忠实：在你的回合开始时，打出你抽牌堆顶部的牌（升级费用 2→1）',
});
patch('neutral_hidden_gem', {
  type: 'skill', cost: 1,
  effects: [{ op: 'enchant_random_drawpile', enchant_type: 'replay', value: 2 }],
  upgrade: { effects: [{ op: 'enchant_random_drawpile', enchant_type: 'replay', value: 3 }] },
  note: '忠实：你抽牌堆中的一张没有重放的随机牌获得 2 层重放（升级 3）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：狠揍 / 乱战 / 未掘宝石');
