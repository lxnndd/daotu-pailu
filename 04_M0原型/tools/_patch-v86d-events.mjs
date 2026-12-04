// v86d：新 Event 牌 + hand_cost_set + 事件近似 A/B 组修复 + 华美手镯 swift3
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = ROOT + '/03_数据与原型/source';
const EFF = ROOT + '/04_M0原型/src/core/effects.ts';

// ───────── 1) special 牌追加 4 张 Event 牌 ─────────
let sp = readFileSync(SRC + '/cards.special.mjs', 'utf8');
if (!sp.includes('special_peck')) {
  const add = `
  // ─────────── v86：Event 稀有度牌（只能由事件获得，不进任何奖励池）───────────
  {
    id: 'special_peck', zh: '啄击', en: 'Peck',
    type: 'attack', rarity: 'special', cost: 1, target: 'single_enemy',
    effects: [D(2, 'target', { times: 3 })],
    tags: ['attack', 'multi'],
  },
  {
    id: 'special_squash', zh: '压扁', en: 'Squash',
    type: 'attack', rarity: 'special', cost: 1, target: 'single_enemy',
    effects: [D(10), ST('vulnerable', 2)],
    tags: ['attack', 'debuff'],
  },
  {
    id: 'special_exterminate', zh: '杀灭', en: 'Exterminate',
    type: 'attack', rarity: 'special', cost: 1, target: 'all_enemies',
    effects: [D(3, 'all_enemies', { times: 4 })],
    tags: ['attack', 'aoe'],
  },
  {
    id: 'special_enlightenment', zh: '开悟', en: 'Enlightenment',
    type: 'skill', rarity: 'special', cost: 0, target: 'self',
    effects: [{ op: 'hand_cost_set', cost: 1 }],
    keywords: ['exhaust'],
    tags: ['skill', 'engine'],
  },
];
`;
  // 在 export const specialCards = [ ... ]; 的最后一个 ]; 前插入
  const marker = 'export const specialCards = [';
  const start = sp.indexOf(marker);
  const end = sp.lastIndexOf('];');
  if (start < 0 || end < 0) throw new Error('specialCards bounds');
  sp = sp.slice(0, end) + add + sp.slice(end);
  writeFileSync(SRC + '/cards.special.mjs', sp, 'utf8');
  console.log('special 牌：已加 4 张 Event 牌');
}

// ───────── 2) effects.ts：hand_cost_set op ─────────
let eff = readFileSync(EFF, 'utf8');
if (!eff.includes("case 'hand_cost_set'")) {
  const anchor = "    case 'upgrade_all_cards': {";
  eff = eff.replace(anchor, `    case 'hand_cost_set': {
      // v86：开悟（Enlightenment）——本回合手牌中所有牌费用降为 N
      const cost = Math.max(0, num('cost', 1));
      for (const c of state.hand) {
        c.costOverride = cost;
        c.freeThisTurn = true;
      }
      state.log.push(\`开悟：手牌费用降为 \${cost}\`);
      break;
    }
    case 'upgrade_all_cards': {`);
  writeFileSync(EFF, eff, 'utf8');
  console.log('effects.ts：hand_cost_set');
}

// ───────── 3) 事件数据：A/B 组修复 ─────────
let ev = readFileSync(SRC + '/events.sts2.mjs', 'utf8');
// 3.1 新增 helper（放在 RELIC helper 后）
const helperAnchor = "const RELIC = (count = 1, rarity = 'random') => ({ op: 'grant_relic', count, rarity, pool: 'event' });";
if (!ev.includes('SPECIFIC_RELIC')) {
  ev = ev.replace(helperAnchor, helperAnchor + `
// v86：事件近似修复用的 helper
const SPECIFIC_RELIC = (relic_id) => ({ op: 'grant_specific_relic', relic_id });
const SPECIFIC_CARD = (card_ids, count = 1) => ({ op: 'add_specific_card', card_ids: Array.isArray(card_ids) ? card_ids : [card_ids], count });
const ENCHANT_CHOOSE = (enchant_type, value = 2, filter) => ({ op: 'enchant_choose', enchant_type, value, ...(filter ? { filter } : {}) });
const TRANSFORM_TO = (card_id, scope) => ({ op: 'transform_to_card', card_id, ...(scope ? { scope } : {}) });
`);
  console.log('事件 helpers');
}
// 3.2 逐事件块替换选项
const patchOpt = (evId, optId, newLine, label) => {
  const start = ev.indexOf("id: '" + evId + "'");
  if (start < 0) { console.log('未找到事件', evId); return; }
  const next = ev.indexOf("id: 'sts2_", start + 5);
  const blockEnd = next > 0 ? next : ev.length;
  const block = ev.slice(start, blockEnd);
  const re = new RegExp("\\{ id: '" + optId + "',[^\\n]*\\},");
  if (!re.test(block)) { console.log('未找到选项', evId, optId, label || ''); return; }
  const nb = block.replace(re, newLine);
  ev = ev.slice(0, start) + nb + ev.slice(blockEnd);
  console.log('修复', evId, optId);
};

patchOpt('sts2_wood_carvings', 'snake',
  "      { id: 'snake', zh: '蛇', en: 'Snake', effects: [ENCHANT_CHOOSE('slither', 1)], zh_result: '为一张牌附魔「蛇行」（抽到这张牌时费用随机变为 0~3）。', en_result: 'Enchant a card with Slither.' },");
patchOpt('sts2_wood_carvings', 'bird',
  "      { id: 'bird', zh: '鸟', en: 'Bird', effects: [TRANSFORM_TO('special_peck', 'basic')], zh_result: '一张初始牌变化为「啄击」（造成 2 点伤害 3 次）。', en_result: 'Transform a starter card into Peck.' },");
patchOpt('sts2_spiral_vortex', 'observe',
  "      { id: 'observe', zh: '观察', en: 'Observe', effects: [ENCHANT_CHOOSE('replay', 1)], zh_result: '为一张牌附魔「涡旋」（获得重放 1：每次打出额外结算一次）。', en_result: 'Enchant a card with Spiral.' },");
patchOpt('sts2_flooded_scriptorium', 'quill',
  "      { id: 'quill', zh: '触手羽毛笔', en: 'Quill', cost: { gold: 55 }, effects: [ENCHANT_CHOOSE('steady', 1)], zh_result: '支付 55 金币，为一张牌附魔「稳定」（获得保留）。', en_result: 'Pay 55 Gold and enchant a card with Steady.' },");
patchOpt('sts2_drowning_beacon', 'climb',
  "      { id: 'climb', zh: '攀爬', en: 'Climb', cost: { max_hp: 13 }, effects: [SPECIFIC_RELIC('relic_fresnel_lens')], zh_result: '获得菲涅耳透镜，失去 13 点最大生命。', en_result: 'Obtain Fresnel Lens. Lose 13 Max HP.' },");
patchOpt('sts2_mushroom_hunger', 'big',
  "      { id: 'big', zh: '吃下大蘑菇', en: 'Eat the Big Mushroom', effects: [SPECIFIC_RELIC('relic_big_mushroom'), { op: 'max_hp', amount: 20 }], zh_result: '获得「大蘑菇」并 +20 最大生命。', en_result: 'Gain Big Mushroom and +20 Max HP.' },");
patchOpt('sts2_forgotten_tomb', 'take',
  "      { id: 'take', zh: '取走', en: 'Take', effects: [SPECIFIC_RELIC('relic_forgotten_soul')], zh_result: '获得「遗忘之魂」。', en_result: 'Obtain Forgotten Soul.' },");
patchOpt('sts2_cheese_room', 'search',
  "      { id: 'search', zh: '四处翻找', en: 'Search', cost: { hp: 14 }, effects: [SPECIFIC_RELIC('relic_the_chosen_cheese')], zh_result: '失去 14 点生命，获得「天选芝士」。', en_result: 'Lose 14 HP. Obtain The Chosen Cheese.' },");
patchOpt('sts2_amalgamator', 'strike',
  "      { id: 'strike', zh: '融合打击', en: 'Combine Strikes', effects: [{ op: 'remove_cards', count: 2 }, SPECIFIC_CARD('neutral_ultimate_strike')], zh_result: '移除 2 张牌，获得一张「究极打击」。', en_result: 'Remove 2 cards. Obtain Ultimate Strike.' },");
patchOpt('sts2_amalgamator', 'defend',
  "      { id: 'defend', zh: '融合防御', en: 'Combine Defends', effects: [{ op: 'remove_cards', count: 2 }, SPECIFIC_CARD('neutral_ultimate_defend')], zh_result: '移除 2 张牌，获得一张「究极防御」。', en_result: 'Remove 2 cards. Obtain Ultimate Defend.' },");
patchOpt('sts2_bugslayer', 'slay',
  "      { id: 'slay', zh: '学习杀灭的技巧', en: 'Learn Extermination Technique', effects: [SPECIFIC_CARD('special_exterminate')], zh_result: '获得一张「杀灭」（对所有敌人造成 3 点伤害 4 次）。', en_result: 'Obtain Exterminate.' },");
patchOpt('sts2_bugslayer', 'squash',
  "      { id: 'squash', zh: '学习压扁的技巧', en: 'Learn Squash Technique', effects: [SPECIFIC_CARD('special_squash')], zh_result: '获得一张「压扁」（造成 10 点伤害，施加 2 层易伤）。', en_result: 'Obtain Squash.' },");
patchOpt('sts2_zen_weaver', 'breath',
  "      { id: 'breath', zh: '呼吸法', en: 'Breathing Techniques', cost: { gold: 50 }, effects: [SPECIFIC_CARD('special_enlightenment', 2)], zh_result: '支付 50 金币，获得 2 张「开悟」。', en_result: 'Pay 50 Gold. Add 2 Enlightenment.' },");
patchOpt('sts2_field_of_holes', 'enter',
  "      { id: 'enter', zh: '进入你的洞', en: 'Enter Your Hole', effects: [ENCHANT_CHOOSE('perfect_fit', 1)], zh_result: '为一张牌附魔「完美契合」（洗牌时置于抽牌堆顶）。', en_result: 'Enchant a card with Perfect Fit.' },");
patchOpt('sts2_stone_of_all_time', 'push',
  "      { id: 'push', zh: '推一把', en: 'Push', cost: { hp: 6 }, effects: [ENCHANT_CHOOSE('vigorous', 8, 'attack')], zh_result: '失去 6 点生命，为一张攻击牌附魔「活力 8」（第一次打出额外 8 伤害）。', en_result: 'Lose 6 HP. Enchant an Attack with Vigorous 8.' },");
patchOpt('sts2_self_help_book', 'read',
  "      { id: 'read', zh: '读一读', en: 'Read', effects: [ENCHANT_CHOOSE('sharp', 2)], zh_result: '为一张牌附魔「锋利 2」（伤害 +2）。', en_result: 'Enchant a card with Sharp 2.' },");

// 3.3 删除「创作时间」与「水晶球占卜」选项（按用户判断）
for (const [evId, optId] of [['sts2_crafting_time', 'accept'], ['sts2_crystal_sphere', 'pay'], ['sts2_crystal_sphere', 'debt']]) {
  const start = ev.indexOf("id: '" + evId + "'");
  if (start < 0) { console.log('未找到事件', evId); continue; }
  const next = ev.indexOf("id: 'sts2_", start + 5);
  const blockEnd = next > 0 ? next : ev.length;
  const block = ev.slice(start, blockEnd);
  const re = new RegExp("\\{ id: '" + optId + "',[^\\n]*\\},\\n?");
  if (re.test(block)) {
    ev = ev.slice(0, start) + block.replace(re, '') + ev.slice(blockEnd);
    console.log('删除选项', evId, optId);
  }
}
writeFileSync(SRC + '/events.sts2.mjs', ev, 'utf8');

// ───────── 4) 华美手镯 → 迅捷 3 ─────────
const RP = ROOT + '/03_数据与原型/参考/STS2_遗物_映射.json';
const relics = JSON.parse(readFileSync(RP, 'utf8'));
const bracelet = relics.find((r) => r.id === 'relic_beautiful_bracelet');
if (bracelet) {
  bracelet.effects = [{ op: 'enchant_random', type: 'swift', value: 3, count: 3 }];
  bracelet.note = '忠实：拾取时给 3 张牌附魔「迅捷 3」（第一次打出抽 3 张牌）';
  bracelet.zh_desc = '拾取时，为 3 张牌附魔「迅捷 3」。';
  writeFileSync(RP, JSON.stringify(relics, null, 2) + '\n', 'utf8');
  console.log('华美手镯 → swift 3');
}
