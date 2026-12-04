// v61：中立牌 A 级第一批 —— 勒紧(Fasten) / 永恒铠甲(Eternal Armor) / 准备时间(Prep Time)
//   fasten：本场所有「防御」牌额外 4/6 格挡（状态 defense_block_bonus）
//   eternal_armor：9/12 层覆甲，每回合结束获得等量格挡并递减（状态 plating）
//   prep_time：每回合开始获得 4/6 点活力（状态 prep_time → vigor；下一张攻击牌 +N 伤害）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) rules.mjs：新状态 ─────────
let rules = readFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), 'utf8');
const rAnchor = /  \{ id: 'retain_hand', zh: '符文金字塔'/;
if (!rules.match(rAnchor)) throw new Error('rules anchor not found');
const rInsert = [
  '  // 勒紧（Fasten）：本场战斗所有「防御」牌额外格挡',
  "  { id: 'defense_block_bonus', zh: '防御强化', en: 'Fasten', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '本场战斗中，防御牌额外获得等量格挡。', en_desc: 'Defend cards grant this much extra Block this combat.' },",
  '  // 永恒铠甲（Eternal Armor）：覆甲 —— 回合结束获得格挡并递减',
  "  { id: 'plating', zh: '覆甲', en: 'Plating', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '回合结束时获得等量格挡，然后减少 1 层。', en_desc: 'At end of turn, gain this much Block, then lose 1 stack.' },",
  '  // 活力（Vigor）：下一张攻击牌额外伤害，打出后清除',
  "  { id: 'vigor', zh: '活力', en: 'Vigor', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '你的下一张攻击牌额外造成等量伤害。', en_desc: 'Your next Attack deals this much extra damage.' },",
  '  // 准备时间（Prep Time）：每回合开始获得活力',
  "  { id: 'prep_time', zh: '准备时间', en: 'Prep Time', is_debuff: false,",
  "    stacking: 'intensity_permanent', decay: 'none',",
  "    zh_desc: '每回合开始时获得等量活力。', en_desc: 'At the start of each turn, gain this much Vigor.' },",
  '',
].join('\n');
rules = rules.replace(rAnchor, rInsert + '  { id: \'retain_hand\', zh: \'符文金字塔\'');
writeFileSync(join(ROOT, '03_数据与原型', 'source', 'rules.mjs'), rules, 'utf8');
console.log('rules.mjs：新增 defense_block_bonus / plating / vigor / prep_time');

// ───────── 2) damage.ts：vigor 加伤 ─────────
let dmg = readFileSync(join(SRC, 'damage.ts'), 'utf8');
const d1 = `  // 黑暗镣铐：本回合内攻击方力量降低（临时减益，回合结束清除）
  v -= getStatus(attacker, 'temp_strength_down');`;
const d2 = `  // 黑暗镣铐：本回合内攻击方力量降低（临时减益，回合结束清除）
  v -= getStatus(attacker, 'temp_strength_down');
  // 活力（Vigor）：下一张攻击牌额外伤害
  v += getStatus(attacker, 'vigor');`;
if (!dmg.includes(d1)) throw new Error('damage anchor not found');
dmg = dmg.replace(d1, d2);
writeFileSync(join(SRC, 'damage.ts'), dmg, 'utf8');
console.log('damage.ts：活力加入攻击伤害');

// ───────── 3) effects.ts：fasten 格挡 + 清 vigor ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');
const e1 = `      // STS2 附魔「伶俐」：格挡牌额外格挡
      amount += ctx.enchantBlock ?? 0;`;
const e2 = `      // STS2 附魔「伶俐」：格挡牌额外格挡
      amount += ctx.enchantBlock ?? 0;
      // 勒紧（Fasten）：本场战斗所有「防御」牌额外格挡
      if (ctx.self === state.player && ctx.source === 'card' && state.lastPlayedCardId) {
        const fasten = getStatus(state.player, 'defense_block_bonus');
        const playedDef = data.cards.get(state.lastPlayedCardId);
        if (fasten > 0 && playedDef?.tags?.includes('defense')) amount += fasten;
      }`;
if (!eff.includes(e1)) throw new Error('block anchor not found');
eff = eff.replace(e1, e2);

const e3 = `  // 投斧（Throwing Axe）：每场战斗打出的第一张牌额外结算一次（不重复扣费/计数）`;
const e4 = `  // 活力（Vigor）：下一张攻击牌额外伤害，打出后清除
  if (def.type === 'attack' && state.player.statuses.get('vigor') && (state.player.statuses.get('vigor') ?? 0) > 0) {
    state.player.statuses.set('vigor', 0);
  }
  // 投斧（Throwing Axe）：每场战斗打出的第一张牌额外结算一次（不重复扣费/计数）`;
if (!eff.includes(e3)) throw new Error('playCard anchor not found');
eff = eff.replace(e3, e4);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects.ts：fasten 格挡 + 攻击后清活力');

// ───────── 4) engine.ts：prep_time 每回合给活力 + plating 回合末结算 ─────────
let eng = readFileSync(join(SRC, 'engine.ts'), 'utf8');
const g1 = `  // 记录「上回合失去的生命」（玩家回合 + 敌人回合的失血都算），供剑修「逆鳞」判断`;
const g2 = `  // 准备时间（Prep Time）：每回合开始获得活力
  const prep = getStatus(state.player, 'prep_time');
  if (prep > 0) addStatus(state.player, 'vigor', prep);
  // 记录「上回合失去的生命」（玩家回合 + 敌人回合的失血都算），供剑修「逆鳞」判断`;
if (!eng.includes(g1)) throw new Error('engine startPlayerTurn anchor not found');
eng = eng.replace(g1, g2);

const g3 = `  // 坚固钳子 / 钻石头冠：**回合结束时**就最多保留 N 点格挡`;
const g4 = `  // 永恒铠甲（Plating）：回合结束获得格挡并递减
  const plating = getStatus(state.player, 'plating');
  if (plating > 0) {
    gainBlock(data, state, plating);
    setStatus(state.player, 'plating', plating - 1);
    state.log.push(\`覆甲：获得 \${plating} 点格挡（剩余 \${plating - 1} 层）\`);
  }
  // 坚固钳子 / 钻石头冠：**回合结束时**就最多保留 N 点格挡`;
if (!eng.includes(g3)) throw new Error('engine endPlayerTurn anchor not found');
eng = eng.replace(g3, g4);
writeFileSync(join(SRC, 'engine.ts'), eng, 'utf8');
console.log('engine.ts：prep_time 活力 + plating 回合末结算');

// ───────── 5) 卡牌数据 ─────────
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_fasten', {
  type: 'power', cost: 1,
  effects: [{ op: 'apply_status', status: 'defense_block_bonus', stacks: 4, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'defense_block_bonus', stacks: 6, target: 'self' }] },
  note: '忠实：本场战斗中所有「防御」牌额外获得 4 点格挡（升级 6）',
});
patch('neutral_eternal_armor', {
  type: 'power', cost: 3,
  effects: [{ op: 'apply_status', status: 'plating', stacks: 9, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'plating', stacks: 12, target: 'self' }] },
  note: '忠实：获得 9 层覆甲（回合结束获得格挡并递减，升级 12）',
});
patch('neutral_prep_time', {
  type: 'power', cost: 1,
  effects: [{ op: 'apply_status', status: 'prep_time', stacks: 4, target: 'self' }],
  upgrade: { effects: [{ op: 'apply_status', status: 'prep_time', stacks: 6, target: 'self' }] },
  note: '忠实：每回合开始时获得 4 点活力（升级 6）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：勒紧 / 永恒铠甲 / 准备时间 已按官方还原');
