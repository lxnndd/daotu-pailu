// 剑修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（32 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 12 张（段数流 6 + 大伤流 6）
// 数值基准：1 费 ≈ 6 伤 / 5 防；buff / debuff ≈ 2 伤 / 1 防；稀有与传说有更好的转换比
//
// 稀有度：basic(起始) / common(普通=白) / uncommon(稀有=蓝) / rare(传说=橙)
// 目标：self / target(单体敌人) / all_enemies / random_enemy

const D = (amount, target = 'target', extra = {}) => ({ op: 'damage', amount, target, ...extra });
const B = (amount, extra = {}) => ({ op: 'block', amount, target: 'self', ...extra });
const ST = (status, stacks, target = 'target') => ({ op: 'apply_status', status, stacks, target });
const DR = (count) => ({ op: 'draw', count });
const EN = (amount) => ({ op: 'gain_energy', amount });
const HEAL = (amount) => ({ op: 'heal', amount, target: 'self' });
const LOSE = (amount) => ({ op: 'lose_hp', amount, target: 'self', ignore_block: true });
const EXH = () => ({ op: 'exhaust', target: 'self' });
const COND = (cond, thenE, elseE) => ({ op: 'conditional', if: cond, then: thenE, else: elseE });
const ALL_ATTACK = { type: 'cards_played_this_turn', card_type: 'attack', min: 1 };

export const swordCards = [
  // ═══════════════ 起始卡（3 种，不进奖励）═══════════════
  {
    id: 'sword_strike', zh: '剑击', en: 'Sword Strike',
    type: 'attack', rarity: 'basic', cost: 1, target: 'single_enemy',
    effects: [D(6)], upgrade: { effects: [D(9)] }, tags: ['strike'],
  },
  {
    id: 'sword_guard', zh: '凝神', en: 'Gather Qi',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [B(5)], upgrade: { effects: [B(8)] },
  },
  {
    id: 'sword_thrust', zh: '突刺', en: 'Thrust',
    type: 'attack', rarity: 'basic', cost: 2, target: 'single_enemy',
    effects: [D(8), ST('vulnerable', 2)], upgrade: { effects: [D(10), ST('vulnerable', 3)] },
    tags: ['debuff'],
  },

  // ═══════════════ 通用 · 普通（6）═══════════════
  {
    id: 'sword_shadow', zh: '影袭', en: 'Shadow Strike',
    type: 'attack', rarity: 'common', cost: 0, target: 'single_enemy',
    effects: [D(4)], upgrade: { effects: [D(6)] },
  },
  {
    id: 'sword_array', zh: '布阵', en: 'Formation',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(4), ST('dexterity', 1, 'self')], upgrade: { effects: [B(6), ST('dexterity', 1, 'self')] },
  },
  {
    id: 'sword_armorbreak', zh: '破甲', en: 'Armor Break',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(4), ST('vulnerable', 1)], upgrade: { effects: [D(6), ST('vulnerable', 1)] },
  },
  {
    id: 'sword_cleave', zh: '剑气回旋', en: 'Sword Cyclone',
    type: 'attack', rarity: 'common', cost: 2, target: 'all_enemies',
    effects: [D(5, 'all_enemies')], upgrade: { effects: [D(7, 'all_enemies')] },
  },
  {
    id: 'sword_dragonstep', zh: '游龙', en: 'Dragon Step',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(4), DR(1)], upgrade: { effects: [B(7), DR(1)] },
  },
  {
    id: 'sword_whet', zh: '磨锋', en: 'Whetstone',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [{ op: 'temp_strength', amount: 3, target: 'self' }],
    upgrade: { effects: [{ op: 'temp_strength', amount: 5, target: 'self' }] },
  },

  // ═══════════════ 通用 · 稀有（9）═══════════════
  {
    id: 'sword_breath', zh: '屏息', en: 'Hold Breath',
    type: 'skill', rarity: 'uncommon', cost: 0, target: 'self',
    effects: [EN(1), DR(1), EXH()], upgrade: { effects: [EN(1), DR(2), EXH()] },
  },
  {
    id: 'sword_practice', zh: '剑术修行', en: 'Sword Practice',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('strength_per_turn', 1, 'self')], upgrade: { effects: [ST('strength_per_turn', 2, 'self')] },
    tags: ['scaling'],
  },
  {
    id: 'sword_bleed', zh: '裂伤斩', en: 'Rending Slash',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(8), ST('bleed', 3)], upgrade: { effects: [D(8), ST('bleed', 5)] },
    tags: ['debuff', 'bleed'],
  },
  {
    id: 'sword_insight', zh: '顿悟', en: 'Epiphany',
    type: 'skill', rarity: 'uncommon', cost: 0, target: 'self',
    effects: [ST('strength', 2, 'self'), EXH()], upgrade: { effects: [ST('strength', 3, 'self'), EXH()] },
  },
  {
    id: 'sword_kill', zh: '杀意', en: 'Killing Intent',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('draw_on_kill', 2, 'self')], upgrade: { effects: [ST('draw_on_kill', 3, 'self')] },
  },
  {
    id: 'sword_caltrop', zh: '铁蒺藜', en: 'Caltrops',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [ST('bleed', 3, 'all_enemies')], upgrade: { effects: [ST('bleed', 5, 'all_enemies')] },
    tags: ['bleed'],
  },
  {
    id: 'sword_counter', zh: '反击姿态', en: 'Counter Stance',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(8), ST('thorns', 3, 'self')], upgrade: { effects: [B(10), ST('thorns', 4, 'self')] },
  },
  {
    id: 'sword_valor', zh: '越战越勇', en: 'Growing Ferocity',
    type: 'power', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [ST('rage_on_hurt', 1, 'self')], upgrade: { effects: [ST('rage_on_hurt', 2, 'self')] },
    tags: ['scaling'],
  },
  {
    id: 'sword_ironarmor', zh: '玄铁甲', en: 'Iron Armor',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(14)], upgrade: { effects: [B(18)] },
  },

  // ═══════════════ 通用 · 传说（5）═══════════════
  {
    id: 'sword_heart', zh: '剑心通明', en: 'Clear Sword Heart',
    type: 'power', rarity: 'rare', cost: 5, target: 'self',
    effects: [ST('strength_on_attack', 1, 'self')],
    upgrade: { effects: [ST('strength_on_attack', 1, 'self'), ST('block_on_attack', 1, 'self')] },
    tags: ['scaling'],
  },
  {
    id: 'sword_berserk', zh: '狂战之魂', en: 'Berserker Soul',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('first_attack_bonus', 50, 'self')],
    upgrade: { effects: [ST('first_attack_bonus', 75, 'self')] },
    tags: ['scaling'],
  },
  {
    id: 'sword_unfallen', zh: '不败', en: 'Unfallen',
    type: 'power', rarity: 'rare', cost: 6, target: 'self',
    effects: [ST('half_damage_low_hp', 1, 'self'), ST('undying_rage', 1, 'self')],
    upgrade: { cost: 5 },
    tags: ['comeback'],
  },
  {
    id: 'sword_dragon', zh: '逆鳞', en: "Dragon's Reversal",
    type: 'attack', rarity: 'rare', cost: 5, target: 'single_enemy',
    effects: [D(40), ST('strength', 3, 'self')],
    upgrade: { effects: [D(48), ST('strength', 3, 'self')] },
    play_condition: { type: 'lost_hp_last_turn' },
    tags: ['comeback', 'finisher'],
  },
  {
    id: 'sword_void', zh: '无我', en: 'No Self',
    type: 'skill', rarity: 'rare', cost: 0, target: 'self',
    effects: [DR(3), ST('strength', 2, 'self'), EN(2), EXH()],
    upgrade: { effects: [DR(4), ST('strength', 2, 'self'), EN(2), EXH()] },
  },

  // ═══════════════ 特色 · 段数流（6）═══════════════
  {
    id: 'sword_twinfang', zh: '双牙', en: 'Twin Fangs',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(5, 'target', { times: 2 })], upgrade: { effects: [D(7, 'target', { times: 2 })] },
    tags: ['multi'],
  },
  {
    id: 'sword_chase', zh: '追风剑', en: 'Wind-Chasing Sword',
    type: 'attack', rarity: 'common', cost: 3, target: 'single_enemy',
    effects: [COND(ALL_ATTACK, [D(9, 'target', { times: 2 })], [D(6, 'target', { times: 2 })])],
    upgrade: { effects: [COND(ALL_ATTACK, [D(11, 'target', { times: 2 })], [D(8, 'target', { times: 2 })])] },
    tags: ['multi'],
  },
  {
    id: 'sword_gale', zh: '狂风连打', en: 'Gale Barrage',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [{ op: 'damage', amount: 4, target: 'target', times_from: 'attacks_played_this_turn', times_bonus: 1, times_cap: 5 }],
    upgrade: { effects: [{ op: 'damage', amount: 4, target: 'target', times_from: 'attacks_played_this_turn', times_bonus: 1, times_cap: 6 }] },
    tags: ['multi'],
  },
  {
    id: 'sword_double', zh: '双剑华斩', en: 'Twin Blade Flash',
    type: 'attack', rarity: 'uncommon', cost: 4, target: 'single_enemy',
    effects: [D(16, 'target', { times: 2 })], upgrade: { effects: [D(20, 'target', { times: 2 })] },
    tags: ['multi'],
  },
  {
    id: 'sword_whirl', zh: '旋风斩', en: 'Whirlwind',
    type: 'attack', rarity: 'rare', cost: 'X', target: 'single_enemy',
    effects: [{ op: 'damage', amount: 8, target: 'target', per_energy: true }],
    upgrade: { effects: [{ op: 'damage', amount: 10, target: 'target', per_energy: true }] },
    tags: ['multi', 'x_cost'],
  },
  {
    id: 'sword_myriad', zh: '万剑归宗', en: 'Myriad Swords Return',
    type: 'attack', rarity: 'rare', cost: 3, target: 'all_enemies',
    effects: [D(6, 'all_enemies', { times: 3 })], upgrade: { effects: [D(6, 'all_enemies', { times: 4 })] },
    tags: ['multi', 'aoe'],
  },

  // ═══════════════ 特色 · 大伤流（6）═══════════════
  {
    id: 'sword_heavy', zh: '重刃', en: 'Heavy Blade',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(14)], upgrade: { effects: [D(18)] },
  },
  {
    id: 'sword_charge', zh: '蓄力斩', en: 'Charged Slash',
    type: 'skill', rarity: 'common', cost: 2, target: 'self',
    effects: [B(8), ST('vigor', 6, 'self')],
    zh_desc: '获得 8 点格挡，下一张攻击牌额外造成 6 点伤害。',
    en_desc: 'Gain 8 Block. Your next Attack deals 6 extra damage.',
    upgrade: {
      effects: [B(10), ST('vigor', 9, 'self')],
      zh_desc: '获得 10 点格挡，下一张攻击牌额外造成 9 点伤害。',
      en_desc: 'Gain 10 Block. Your next Attack deals 9 extra damage.',
    },
    tags: ['defense'],
  },
  {
    id: 'sword_blood', zh: '舍身剑法', en: 'Blood Sacrifice Slash',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(20), LOSE(2)], upgrade: { effects: [D(24), LOSE(2)] },
    tags: ['drawback', 'finisher'],
  },
  {
    id: 'sword_execute', zh: '降维打击', en: 'Dimensional Strike',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'cards_played_this_turn', card_type: 'attack', min: 1, max: 1 }, [D(20)], [D(10)])],
    zh_desc: '造成 10 点伤害；若这是本回合打出的第 1 张攻击牌，伤害翻倍（20 点）。',
    en_desc: 'Deal 10 damage. Double damage (20) if this is your first Attack this turn.',
    upgrade: {
      effects: [COND({ type: 'cards_played_this_turn', card_type: 'attack', min: 1, max: 1 }, [D(26)], [D(13)])],
      zh_desc: '造成 13 点伤害；若这是本回合打出的第 1 张攻击牌，伤害翻倍（26 点）。',
      en_desc: 'Deal 13 damage. Double damage (26) if this is your first Attack this turn.',
    },
  },
  {
    id: 'sword_heaven', zh: '开天', en: 'Heaven Splitter',
    type: 'attack', rarity: 'rare', cost: 2, target: 'single_enemy',
    effects: [D(20), { op: 'on_kill', effects: [EN(1), ST('strength', 2, 'self')] }],
    upgrade: { effects: [D(26), { op: 'on_kill', effects: [EN(1), ST('strength', 2, 'self')] }] },
    tags: ['finisher'],
  },
  {
    id: 'sword_condemn', zh: '断罪', en: 'Condemn',
    type: 'attack', rarity: 'rare', cost: 0, target: 'single_enemy',
    effects: [D(24)], upgrade: { effects: [D(32)] }, keywords: ['innate'],
    tags: ['finisher'],
  },
];
