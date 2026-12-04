// v62：中立牌 A 级第二批 —— 神气制胜(Panache) / 滚石(Rolling Boulder) / 劫难(Calamity) / 连射(Volley) / 撕咬(Maul 递增)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) rules：新状态 ─────────
let rules = readFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), 'utf8');
const rAnchor = /  \{ id: 'retain_hand', zh: '符文金字塔'/;
const rInsert = [
  '  // 神气制胜（Panache）：每回合每打出 5 张牌，对所有敌人造成等量伤害',
  "  { id: 'panache', zh: '神气制胜', en: 'Panache', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '每当你在一回合内打出 5 张牌，对所有敌人造成等量伤害。', en_desc: 'Whenever you play 5 cards in a turn, deal this much damage to ALL enemies.' },",
  '  // 滚石（Rolling Boulder）：每回合开始造成伤害并递增',
  "  { id: 'rolling_boulder', zh: '滚石', en: 'Rolling Boulder', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '每回合开始时对所有敌人造成等量伤害，然后该伤害 +5。', en_desc: 'At the start of each turn, deal this much damage to ALL enemies, then increase by 5.' },",
  '  // 劫难（Calamity）：每当你打出攻击牌，将一张随机攻击牌加入手牌',
  "  { id: 'calamity', zh: '劫难', en: 'Calamity', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '每当你打出一张攻击牌，将一张随机攻击牌加入手牌。', en_desc: 'Whenever you play an Attack, add a random Attack to your hand.' },",
  '  // 撕咬（Maul）：本场战斗中所有「撕咬」额外伤害',
  "  { id: 'maul_bonus', zh: '撕咬强化', en: 'Maul Bonus', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '本场战斗中「撕咬」额外造成等量伤害。', en_desc: 'Your Mauls deal this much extra damage this combat.' },",
  '',
].join('\n');
if (!rules.match(rAnchor)) throw new Error('rules anchor not found');
rules = rules.replace(rAnchor, rInsert + "  { id: 'retain_hand', zh: '符文金字塔'");
writeFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), rules, 'utf8');
console.log('rules：panache / rolling_boulder / calamity / maul_bonus');

// ───────── 2) effects：evalCount per_energy + maul 加伤 + panache/calamity 触发 ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');

// evalCount：加 per_energy
const c1 = `function evalCount(ctx: EffectContext, spec: Record<string, any>): number {
  const { state, data } = ctx;
  switch (spec.type) {`;
const c2 = `function evalCount(ctx: EffectContext, spec: Record<string, any>): number {
  const { state, data } = ctx;
  switch (spec.type) {
    case 'per_energy':
      // 连射（Volley）：X 费 → 命中 X 次
      return Math.max(1, ctx.perEnergy ?? 1);`;
if (!eff.includes(c1)) throw new Error('evalCount anchor not found');
eff = eff.replace(c1, c2);

// damage op：撕咬加伤（在 base 计算后面）
const m1 = `      if (typeof e.amount_from === 'string') {
        if (e.amount_from === 'draw_pile') {`;
const m2 = `      // 撕咬（Maul）：本场战斗中所有「撕咬」牌额外伤害
      if (ctx.source === 'card' && state.lastPlayedCardId === 'neutral_maul') {
        base += getStatus(state.player, 'maul_bonus');
      }
      if (typeof e.amount_from === 'string') {
        if (e.amount_from === 'draw_pile') {`;
if (!eff.includes(m1)) throw new Error('damage base anchor not found');
eff = eff.replace(m1, m2);

// playCard 后：panache 每 5 张触发；calamity 攻击牌后加随机攻击牌
const p1 = `  // 活力（Vigor）：下一张攻击牌额外伤害，打出后清除`;
const p2 = `  // 神气制胜（Panache）：每回合每打出 5 张牌，对所有敌人造成 AoE
  {
    const pan = getStatus(state.player, 'panache');
    if (pan > 0 && state.cardsPlayedThisTurn > 0 && state.cardsPlayedThisTurn % 5 === 0) {
      state.log.push('神气制胜：本回合第 ' + state.cardsPlayedThisTurn + ' 张牌，对所有敌人造成 ' + pan + ' 点伤害');
      for (const e of [...state.enemies]) {
        if (e.hp > 0) applyDamage(data, state, e, pan, { ignoreBlock: false });
      }
      checkBattleEnd(state);
    }
  }
  // 劫难（Calamity）：每当你打出一张攻击牌，将一张随机攻击牌加入手牌
  if (def.type === 'attack' && getStatus(state.player, 'calamity') > 0) {
    const pool = [...data.cards.values()].filter((c) => c.type === 'attack' && c.class !== 'special' && c.rarity !== 'basic');
    if (pool.length) {
      const pick = pool[rng.int(0, pool.length - 1)]!;
      state.hand.push(makeCard(pick.id));
      state.log.push('劫难：将「' + pick.zh + '」加入手牌');
    }
  }
  // 活力（Vigor）：下一张攻击牌额外伤害，打出后清除`;
if (!eff.includes(p1)) throw new Error('playCard vigor anchor not found');
eff = eff.replace(p1, p2);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：per_energy / 撕咬加伤 / 神气制胜 / 劫难');

// ───────── 3) engine：滚石每回合开始结算并递增 ─────────
let eng = readFileSync(join(SRC, 'engine.ts'), 'utf8');
const e1 = `  // 准备时间（Prep Time）：每回合开始获得活力`;
const e2 = `  // 滚石（Rolling Boulder）：每回合开始对所有敌人造成伤害，然后递增 5
  {
    const rb = getStatus(state.player, 'rolling_boulder');
    if (rb > 0) {
      for (const e of [...state.enemies]) {
        if (e.hp > 0) applyDamage(data, state, e, rb, { ignoreBlock: false });
      }
      addStatus(state.player, 'rolling_boulder', 5);
      state.log.push('滚石：对所有敌人造成 ' + rb + ' 点伤害（下次 ' + (rb + 5) + '）');
      checkBattleEnd(state);
    }
  }
  // 准备时间（Prep Time）：每回合开始获得活力`;
if (!eng.includes(e1)) throw new Error('engine prep anchor not found');
eng = eng.replace(e1, e2);
writeFileSync(join(SRC, 'engine.ts'), eng, 'utf8');
console.log('engine：滚石');

// ───────── 4) 卡牌数据 ─────────
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_panache', {
  type: 'power', cost: 1,
  effects: [{ op: 'apply_status', status: 'panache', stacks: 10, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'panache', stacks: 14, target: 'self' }] },
  note: '忠实：每当你在一回合内打出 5 张牌，对所有敌人造成 10 点伤害（升级 14）',
});
patch('neutral_rolling_boulder', {
  type: 'power', cost: 1,
  effects: [{ op: 'apply_status', status: 'rolling_boulder', stacks: 5, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'rolling_boulder', stacks: 10, target: 'self' }] },
  note: '忠实：每回合开始时对所有敌人造成 5 点伤害，然后递增 5（升级起始 10）',
});
patch('neutral_calamity', {
  zh: '劫难', type: 'power', cost: 3,
  effects: [{ op: 'apply_status', status: 'calamity', stacks: 1, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'calamity', stacks: 1, target: 'self' }], cost: 2 },
  note: '忠实：每当你打出攻击牌，将一张随机攻击牌加入手牌（升级费用 3→2）',
});
patch('neutral_volley', {
  type: 'attack', cost: 'X', target: 'none',
  effects: [{
    op: 'repeat',
    times_from: { type: 'per_energy' },
    effects: [{ op: 'damage', amount: 10, target: 'random_enemy' }],
  }],
  upgrade: {
    effects: [{
      op: 'repeat',
      times_from: { type: 'per_energy' },
      effects: [{ op: 'damage', amount: 14, target: 'random_enemy' }],
    }],
  },
  note: '忠实：X 费，随机对敌人造成 10 点伤害 X 次（升级 14）',
});
patch('neutral_maul', {
  type: 'attack', cost: 1, rarity: 'rare',
  effects: [
    { op: 'damage', amount: 5, times: 2, target: 'target' },
    { op: 'apply_status', status: 'maul_bonus', stacks: 2, target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 6, times: 2, target: 'target' },
      { op: 'apply_status', status: 'maul_bonus', stacks: 3, target: 'self' },
    ],
  },
  note: '忠实：造成 5 点伤害两次；本场战斗中所有「撕咬」伤害 +2（升级 +3，对齐 beta）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：神气制胜 / 滚石 / 劫难 / 连射 / 撕咬');
