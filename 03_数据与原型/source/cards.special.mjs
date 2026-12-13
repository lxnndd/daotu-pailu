// 「特殊牌」源表（v48 造牌批）：STS2 先古牌 + 遗物专属衍生牌
// ─────────────────────────────────────────────────────────────────────────
// 为什么单独一个文件：这批牌**不进入任何奖励/商店池**（classOf 会按 id 前缀判成 'special'，
// 而 cardPoolOf / discover / 商店都只收 class==='neutral'|'minion'|职业牌），
// 只能由遗物（珠宝盒/故事书/发光珍珠/忍术卷轴…）直接加入牌组或手牌。
// rarity 统一 'special'，build-data 会单独输出 data/cards/special.json。
// ─────────────────────────────────────────────────────────────────────────
const D = (amount, target = 'target', extra = {}) => ({ op: 'damage', amount, target, ...extra });
const B = (amount, extra = {}) => ({ op: 'block', amount, target: 'self', ...extra });
const ST = (status, stacks, target = 'target') => ({ op: 'apply_status', status, stacks, target });
const DR = (count) => ({ op: 'draw', count });
const EXH = () => ({ op: 'exhaust', target: 'self' });

export const specialCards = [
  // ─────────── 先古牌（4 张，对应 STS2 的 Ancient 卡池）───────────
  {
    id: 'special_apotheosis', zh: '神化', en: 'Apotheosis',
    type: 'skill', rarity: 'special', cost: 2, target: 'self',
    effects: [{ op: 'upgrade_all_cards' }],
    keywords: ['exhaust', 'innate'],
    tags: ['scaling', 'exhaust', 'innate'],
    upgrade: { cost: 1 },
  },
  {
    id: 'special_apparition', zh: '灵体', en: 'Apparition',
    type: 'skill', rarity: 'special', cost: 1, target: 'self',
    effects: [ST('intangible', 1, 'self'), EXH()],
    keywords: ['exhaust', 'ethereal'],
    tags: ['defense', 'exhaust', 'ethereal'],
    upgrade: { keywords: ['exhaust'] },
  },
  {
    id: 'special_chrysalis', zh: '蝶蛹', en: 'Chrysalis',
    type: 'skill', rarity: 'special', cost: 2, target: 'self',
    effects: [{ op: 'add_random_card', count: 3, type: 'skill', rarity: 'any', to: 'draw_pile', free: true }, EXH()],
    keywords: ['exhaust'],
    tags: ['random', 'engine', 'exhaust'],
    upgrade: { effects: [{ op: 'add_random_card', count: 5, type: 'skill', rarity: 'any', to: 'draw_pile', free: true }, EXH()] },
  },
  {
    id: 'special_metamorphosis', zh: '蜕变', en: 'Metamorphosis',
    type: 'skill', rarity: 'special', cost: 2, target: 'self',
    effects: [{ op: 'add_random_card', count: 3, type: 'attack', rarity: 'any', to: 'draw_pile', free: true }, EXH()],
    keywords: ['exhaust'],
    tags: ['random', 'play', 'exhaust'],
    upgrade: { effects: [{ op: 'add_random_card', count: 5, type: 'attack', rarity: 'any', to: 'draw_pile', free: true }, EXH()] },
  },

  // ─────────── 遗物专属牌（8 张）───────────
  {
    id: 'special_brightest_flame', zh: '至亮之焰', en: 'Brightest Flame',
    type: 'skill', rarity: 'special', cost: 0, target: 'self',
    effects: [DR(2), { op: 'gain_energy', amount: 2 }, { op: 'max_hp', amount: -1 }],
    tags: ['draw', 'energy', 'risk'],
    upgrade: { effects: [DR(3), { op: 'gain_energy', amount: 3 }, { op: 'max_hp', amount: -1 }] },
  },
  {
    id: 'special_whistle', zh: '吹哨', en: 'Whistle',
    type: 'attack', rarity: 'special', cost: 3, target: 'single_enemy',
    effects: [D(33), ST('stun', 1), EXH()],
    keywords: ['exhaust'],
    tags: ['debuff', 'finisher', 'exhaust'],
    upgrade: { effects: [D(44), ST('stun', 1), EXH()] },
  },
  {
    id: 'special_cold_light', zh: '冷光', en: 'Cold Light',
    type: 'skill', rarity: 'special', cost: 0, target: 'self',
    effects: [{ op: 'gain_energy', amount: 2 }],
    keywords: ['retain', 'exhaust'],
    tags: ['energy', 'retain', 'exhaust'],
    upgrade: { effects: [{ op: 'gain_energy', amount: 3 }] },
  },
  {
    id: 'special_neows_fury', zh: '涅奥之怒', en: "Neow's Fury",
    type: 'attack', rarity: 'special', cost: 1, target: 'single_enemy',
    effects: [D(10), { op: 'reclaim_discard', count: 2 }, EXH()],
    keywords: ['exhaust'],
    tags: ['draw', 'exhaust'],
    upgrade: { effects: [D(14), { op: 'reclaim_discard', count: 3 }, EXH()] },
  },
  {
    id: 'special_relax', zh: '放松', en: 'Relax',
    type: 'skill', rarity: 'special', cost: 3, target: 'self',
    effects: [B(15), { op: 'next_turn_draw', count: 2 }, { op: 'next_turn_energy', amount: 2 }, EXH()],
    keywords: ['exhaust'],
    tags: ['block', 'draw', 'exhaust'],
    upgrade: { effects: [B(17), { op: 'next_turn_draw', count: 3 }, { op: 'next_turn_energy', amount: 3 }, EXH()] },
  },
  {
    id: 'special_wish', zh: '许愿', en: 'Wish',
    type: 'skill', rarity: 'special', cost: 0, target: 'self',
    effects: [{ op: 'search_draw_pile', card_type: 'any' }, EXH()],
    keywords: ['exhaust'],
    tags: ['search', 'exhaust'],
    upgrade: { keywords: ['exhaust', 'retain'] },
  },

  // ─────────── v86：Event 稀有度牌（只能由事件获得，不进任何奖励池）───────────
  {
    id: 'special_squash', zh: '压扁', en: 'Squash',
    type: 'attack', rarity: 'special', cost: 1, target: 'single_enemy',
    effects: [D(10), ST('vulnerable', 2)],
    tags: ['attack', 'debuff'],
    upgrade: { effects: [D(12), ST('vulnerable', 3)] },
  },
  {
    id: 'special_exterminate', zh: '杀灭', en: 'Exterminate',
    type: 'attack', rarity: 'special', cost: 1, target: 'all_enemies',
    effects: [D(3, 'all_enemies', { times: 4 })],
    tags: ['attack', 'aoe'],
    upgrade: { effects: [D(4, 'all_enemies', { times: 4 })] },
  },
  {
    id: 'special_enlightenment', zh: '开悟', en: 'Enlightenment',
    type: 'skill', rarity: 'special', cost: 0, target: 'self',
    effects: [{ op: 'hand_cost_set', cost: 1 }],
    keywords: ['exhaust'],
    tags: ['skill', 'engine', 'exhaust'],
    upgrade: { effects: [{ op: 'hand_cost_set', cost: 1, this_combat: true }] },
  },
  {
    id: 'special_flying_sword', zh: '飞剑', en: 'Flying Sword',
    type: 'attack', rarity: 'special', cost: 0, target: 'single_enemy',
    effects: [D(4), EXH()],
    keywords: ['exhaust'],
    tags: ['flying_sword', 'exhaust'],
    upgrade: { effects: [D(6), EXH()] },
  },
];
