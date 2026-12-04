// v67：B 级第三批（熵/计策/怀旧/孤注一掷/应急按钮/深谋远虑）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) rules：5 个状态 ─────────
let rules = readFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), 'utf8');
if (!rules.includes("id: 'entropy'")) {
  const anchor = /  \{ id: 'retain_hand', zh: '符文金字塔'/;
  const insert = [
    '  // 熵（Entropy）：每回合开始变化手牌中的 1 张牌',
    "  { id: 'entropy', zh: '熵', en: 'Entropy', is_debuff: false,",
    "    stacking: 'intensity_permanent', decay: 'none',",
    "    zh_desc: '每回合开始时，变化你手牌中的 1 张牌。', en_desc: 'At the start of each turn, transform a card in your hand.' },",
    '  // 计策（Stratagem）：抽牌堆洗牌时，从随机 3 张中选 1 张加入手牌',
    "  { id: 'stratagem', zh: '计策', en: 'Stratagem', is_debuff: false,",
    "    stacking: 'intensity_permanent', decay: 'none',",
    "    zh_desc: '每当你洗牌时，从抽牌堆随机 3 张中选 1 张加入手牌。', en_desc: 'Whenever you shuffle your draw pile, choose 1 of 3 random cards to put into your hand.' },",
    '  // 怀旧（Nostalgia）：每回合首次打出的攻击/技能牌置于抽牌堆顶',
    "  { id: 'nostalgia', zh: '怀旧', en: 'Nostalgia', is_debuff: false,",
    "    stacking: 'intensity_permanent', decay: 'none',",
    "    zh_desc: '每回合首次打出攻击或技能牌时，将其置于抽牌堆顶部。', en_desc: 'The first Attack or Skill you play each turn is placed on top of your draw pile.' },",
    '  // 孤注一掷（The Gambit）：受到未被格挡的攻击伤害会立刻死亡',
    "  { id: 'gambit', zh: '孤注一掷', en: 'The Gambit', is_debuff: true,",
    "    stacking: 'intensity_permanent', decay: 'none',",
    "    zh_desc: '如果你在本场战斗中受到未被格挡的攻击伤害，则立刻死亡。', en_desc: 'If you take unblocked attack damage this combat, you die.' },",
    '  // 应急按钮（Panic Button）：N 回合内无法从卡牌获得格挡',
    "  { id: 'no_card_block', zh: '禁格挡', en: 'No Card Block', is_debuff: true,",
    "    stacking: 'intensity_then_expire', decay: 'none',",
    "    zh_desc: '在剩余回合内无法从卡牌获得格挡。', en_desc: 'You cannot gain Block from cards for the remaining turns.' },",
    '',
  ].join('\n');
  rules = rules.replace(anchor, insert + "  { id: 'retain_hand', zh: '符文金字塔'");
  writeFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), rules, 'utf8');
  console.log('rules：entropy/stratagem/nostalgia/gambit/no_card_block');
}

// ───────── 2) types：pendingPick.returnTop + state 字段 ─────────
let types = readFileSync(join(SRC, 'types.ts'), 'utf8');
types = types.replace(
  'pendingPick: { discard: number; exhaust: number; anyDiscard?: number; drawAfter?: number } | null;',
  'pendingPick: { discard: number; exhaust: number; anyDiscard?: number; drawAfter?: number; returnTop?: number } | null;',
);
const tAnchor = `  /** 下回合额外抽牌（放松 Relax） */`;
const tAdd = `  /** 下回合开始时回到手牌（无休手斧/流星锤） */
  returnToHandNextTurn?: string[];
  /** 怀旧：本回合是否已经触发过 */
  nostalgiaUsedThisTurn?: boolean;
  /** 下回合额外抽牌（放松 Relax） */`;
if (!types.includes('returnToHandNextTurn')) {
  if (!types.includes(tAnchor)) throw new Error('types anchor not found');
  types = types.replace(tAnchor, tAdd);
}
writeFileSync(join(SRC, 'types.ts'), types, 'utf8');
console.log('types：returnTop / returnToHandNextTurn / nostalgiaUsedThisTurn');

// ───────── 3) effects：block 禁格挡 / 洗牌选牌 op / 回手标记 / 放回牌堆顶 / 怀旧去向 ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');

// 3.1 block：禁格挡（卡牌来源）
const b1 = `      // 勒紧（Fasten）：本场战斗所有「防御」牌额外格挡`;
const b2 = `      // 应急按钮（Panic Button）：接下来 N 回合无法从卡牌获得格挡
      if (ctx.source === 'card' && getStatus(state.player, 'no_card_block') > 0) {
        state.log.push('应急按钮：本回合无法从卡牌获得格挡');
        break;
      }
      // 勒紧（Fasten）：本场战斗所有「防御」牌额外格挡`;
if (!eff.includes(b1)) throw new Error('block fasten anchor not found');
eff = eff.replace(b1, b2);

// 3.2 新 op：return_next_turn（标记下回合回手）/ return_hand_to_top（放回抽牌堆顶）
const o1 = `    case 'kill_gold': {`;
const o2 = `    case 'return_next_turn': {
      // 无休手斧 / 流星锤：下回合开始时回到手牌
      state.returnToHandNextTurn = state.returnToHandNextTurn ?? [];
      const id = state.lastPlayedCardId ?? '';
      if (id) state.returnToHandNextTurn.push(id);
      break;
    }
    case 'return_hand_to_top': {
      // 深谋远虑：选择 1 张手牌放到抽牌堆顶端
      state.pendingPick = { discard: 0, exhaust: 0, returnTop: 1 };
      state.log.push('请选择 1 张手牌放回抽牌堆顶');
      break;
    }
    case 'kill_gold': {`;
if (!eff.includes(o1)) throw new Error('kill_gold anchor not found');
eff = eff.replace(o1, o2);

// 3.3 pickFromHand：returnTop 分支（放在 anyDiscard 分支后）
const p1 = `  // 赌博筹码：任意弃牌模式（弃几张由玩家决定，弃完点「完成」再抽等量）`;
const p2 = `  // 深谋远虑：把选中的手牌放到抽牌堆顶端
  if ((p.returnTop ?? 0) > 0) {
    state.hand.splice(idx, 1);
    state.drawPile.push(card);
    p.returnTop = (p.returnTop ?? 0) - 1;
    state.log.push(\`深谋远虑：\${card.defId} 被放回抽牌堆顶\`);
    if (p.returnTop <= 0) state.pendingPick = null;
    return 'return_top';
  }
  // 赌博筹码：任意弃牌模式（弃几张由玩家决定，弃完点「完成」再抽等量）`;
if (!eff.includes(p1)) throw new Error('pickFromHand anchor not found');
eff = eff.replace(p1, p2);

// 3.4 怀旧：打出后的去向（在「卡牌去向」段前）
const n1 = `  // 卡牌去向
  if (def.type === 'power') {`;
const n2 = `  // 怀旧（Nostalgia）：每回合首次打出的攻击/技能牌置于抽牌堆顶
  if (getStatus(state.player, 'nostalgia') > 0 && !state.nostalgiaUsedThisTurn
    && (def.type === 'attack' || def.type === 'skill')) {
    state.nostalgiaUsedThisTurn = true;
    state.drawPile.push(card);
    state.log.push(\`怀旧：\${def.id} 被置于抽牌堆顶部\`);
    checkBattleEnd(state);
    return { ok: true, energySpent };
  }
  // 卡牌去向
  if (def.type === 'power') {`;
if (!eff.includes(n1)) throw new Error('card destination anchor not found');
eff = eff.replace(n1, n2);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：禁格挡 / 回手 / 放回牌堆顶 / 怀旧');

// ───────── 4) damage：孤注一掷即死 ─────────
let dmg = readFileSync(join(SRC, 'damage.ts'), 'utf8');
const d1 = `  // 玩家实际失去生命 → 攒一次「owner_loses_hp」触发（血溅：受到攻击掉血时对敌人造成伤害）。`;
const d2 = `  // 孤注一掷（The Gambit）：受到未被格挡的攻击伤害 → 立刻死亡
  if (opts.isAttack && target === state.player && hpLost > 0 && getStatus(state.player, 'gambit') > 0) {
    state.log.push('孤注一掷：受到未被格挡的攻击伤害，立刻死亡');
    state.player.hp = 0;
  }
  // 玩家实际失去生命 → 攒一次「owner_loses_hp」触发（血溅：受到攻击掉血时对敌人造成伤害）。`;
if (!dmg.includes(d1)) throw new Error('damage anchor not found');
dmg = dmg.replace(d1, d2);
writeFileSync(join(SRC, 'damage.ts'), dmg, 'utf8');
console.log('damage：孤注一掷');

// ───────── 5) engine：回合开始的 entropy / nostalgia重置 / 禁格挡递减 / 回手 ─────────
let eng = readFileSync(join(SRC, 'engine.ts'), 'utf8');
const e1 = `  // 滚石（Rolling Boulder）：每回合开始对所有敌人造成伤害，然后递增 5`;
const e2 = `  // 怀旧：每回合重置首张牌标记
  state.nostalgiaUsedThisTurn = false;
  // 禁格挡：回合数递减
  if (getStatus(state.player, 'no_card_block') > 0) {
    setStatus(state.player, 'no_card_block', getStatus(state.player, 'no_card_block') - 1);
  }
  // 熵（Entropy）：每回合开始变化手牌中的 1 张
  if (getStatus(state.player, 'entropy') > 0 && state.hand.length) {
    const idx = rng.int(0, state.hand.length - 1);
    const old = state.hand[idx]!;
    const pool = [...data.cards.values()].filter((c) => c.class !== 'special' && c.rarity !== 'basic'
      && c.type !== 'status' && c.type !== 'curse' && (c.class === state.classId || c.class === 'neutral'));
    if (pool.length) {
      const pick = pool[rng.int(0, pool.length - 1)]!;
      state.hand[idx] = makeCard(pick.id);
      state.log.push('熵：变化了 1 张手牌');
    }
  }
  // 回手（无休手斧 / 流星锤）：下回合开始把牌放回手牌
  if (state.returnToHandNextTurn?.length) {
    for (const id of state.returnToHandNextTurn) state.hand.push(makeCard(id));
    state.log.push('回手：下回合取回了牌');
    state.returnToHandNextTurn = [];
  }
  // 滚石（Rolling Boulder）：每回合开始对所有敌人造成伤害，然后递增 5`;
if (!eng.includes(e1)) throw new Error('engine rolling anchor not found');
eng = eng.replace(e1, e2);
writeFileSync(join(SRC, 'engine.ts'), eng, 'utf8');
console.log('engine：entropy/怀旧重置/禁格挡/回手');

// ───────── 6) state：计策（洗牌时选牌）─────────
let st = readFileSync(join(SRC, 'state.ts'), 'utf8');
const s1 = `      // 算盘（The Abacus）：本回合洗过牌 → 回合结束获得 6 格挡（由 engine 结算）
      (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn = true;`;
const s2 = `      // 算盘（The Abacus）：本回合洗过牌 → 回合结束获得 6 格挡（由 engine 结算）
      (state as { __shuffledThisTurn?: boolean }).__shuffledThisTurn = true;
      // 计策（Stratagem）：洗牌时从抽牌堆随机 3 张中选 1 张加入手牌
      if (getStatus(state.player, 'stratagem') > 0 && !state.pendingCardChoose && state.drawPile.length) {
        const bag = [...state.drawPile];
        const picks: string[] = [];
        for (let k = 0; k < 3 && bag.length; k++) picks.push(bag.splice(rng.int(0, bag.length - 1), 1)[0]!.defId);
        state.pendingCardChoose = { choices: picks };
        state.log.push('计策：洗牌，从抽牌堆随机 3 张中选择 1 张');
      }`;
if (!st.includes(s1)) throw new Error('state shuffle anchor not found');
st = st.replace(s1, s2);
writeFileSync(join(SRC, 'state.ts'), st, 'utf8');
console.log('state：计策');

// ───────── 7) 卡牌数据 ─────────
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_entropy', {
  type: 'power', cost: 1, target: 'self',
  effects: [{ op: 'apply_status', status: 'entropy', stacks: 1, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'entropy', stacks: 1, target: 'self' }], cost: 0 },
  note: '忠实：在你的回合开始时，变化你手牌中的 1 张牌（升级：固有 + 降费）',
});
patch('neutral_stratagem', {
  type: 'power', cost: 0, target: 'self',
  effects: [{ op: 'apply_status', status: 'stratagem', stacks: 1, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'stratagem', stacks: 1, target: 'self' }], cost: 0 },
  note: '忠实：每当你洗牌时，从抽牌堆随机 3 张中选 1 张加入手牌（升级费用 1→0）',
});
patch('neutral_nostalgia', {
  type: 'power', cost: 1, target: 'self',
  effects: [{ op: 'apply_status', status: 'nostalgia', stacks: 1, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'nostalgia', stacks: 1, target: 'self' }], cost: 0 },
  note: '忠实：每回合首次打出攻击或技能牌时，将其置于抽牌堆顶部（升级费用 1→0）',
});
patch('neutral_the_gambit', {
  type: 'skill', cost: 0, target: 'self',
  effects: [
    { op: 'block', amount: 50, target: 'self' },
    { op: 'apply_status', status: 'gambit', stacks: 1, target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'block', amount: 75, target: 'self' },
      { op: 'apply_status', status: 'gambit', stacks: 1, target: 'self' },
    ],
  },
  note: '忠实：获得 50 点格挡；如果你在本场战斗中受到未被格挡的攻击伤害，则立刻死亡（升级 75）',
});
patch('neutral_panic_button', {
  type: 'skill', cost: 0, target: 'self',
  effects: [
    { op: 'block', amount: 30, target: 'self' },
    { op: 'apply_status', status: 'no_card_block', stacks: 2, target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'block', amount: 40, target: 'self' },
      { op: 'apply_status', status: 'no_card_block', stacks: 2, target: 'self' },
    ],
  },
  note: '忠实：获得 30 点格挡；你在接下来的 2 回合内无法再从卡牌中获得格挡（升级 40）',
});
patch('neutral_thinking_ahead', {
  type: 'skill', cost: 0, target: 'self',
  effects: [
    { op: 'draw', count: 2 },
    { op: 'return_hand_to_top' },
    { op: 'exhaust', target: 'self' },
  ],
  upgrade: {
    effects: [
      { op: 'draw', count: 2 },
      { op: 'return_hand_to_top' },
    ],
    keywords: [],
  },
  keywords: ['exhaust'],
  note: '忠实：抽 2 张牌，将 1 张手牌放到抽牌堆顶端，消耗（升级移除消耗）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：熵/计策/怀旧/孤注一掷/应急按钮/深谋远虑');
