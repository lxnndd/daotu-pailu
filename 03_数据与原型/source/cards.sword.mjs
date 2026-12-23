// 剑修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（53 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 30 张（5 流派 × 6 张）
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
    zh_desc: '生命值低于 50% 时，你受到的伤害减半且造成的伤害翻倍。',
    en_desc: 'While below 50% HP, take half damage and deal double damage.',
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
    effects: [COND({ type: 'cards_played_this_turn', card_type: 'attack', min: 2 }, [D(9, 'target', { times: 2 })], [D(6, 'target', { times: 2 })])],
    upgrade: { effects: [COND({ type: 'cards_played_this_turn', card_type: 'attack', min: 2 }, [D(11, 'target', { times: 2 })], [D(8, 'target', { times: 2 })])] },
    tags: ['multi'],
  },
  {
    id: 'sword_gale', zh: '狂风连打', en: 'Gale Barrage',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [{ op: 'damage', amount: 4, target: 'target', times_from: 'attacks_played_this_turn', times_bonus: 0, times_cap: 5 }],
    upgrade: { effects: [{ op: 'damage', amount: 4, target: 'target', times_from: 'attacks_played_this_turn', times_bonus: 0, times_cap: 6 }] },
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

  // ═══════════════ 特色 · 流血流（6）═══════════════
  {
    id: 'sword_bleed_cut', zh: '割裂', en: 'Lacerate',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(5), ST('bleed', 3)],
    zh_desc: '造成 5 点伤害，施加 3 层流血。',
    en_desc: 'Deal 5 damage. Apply 3 Bleed.',
    upgrade: {
      effects: [D(7), ST('bleed', 4)],
      zh_desc: '造成 7 点伤害，施加 4 层流血。',
      en_desc: 'Deal 7 damage. Apply 4 Bleed.',
    },
    tags: ['bleed'],
  },
  {
    id: 'sword_bleed_flurry', zh: '疾风破伤', en: 'Gale Gash',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(4, 'target', { times: 2 }), COND({ type: 'has_status', status_id: 'bleed', min_stacks: 1 }, [ST('bleed', 2)], [ST('bleed', 1)])],
    zh_desc: '造成 2 次 4 点伤害；若目标已有流血则施加 2 层流血，否则施加 1 层流血。',
    en_desc: 'Deal 4 damage 2 times. Apply 2 Bleed if target has Bleed, else 1.',
    upgrade: {
      effects: [D(5, 'target', { times: 2 }), COND({ type: 'has_status', status_id: 'bleed', min_stacks: 1 }, [ST('bleed', 3)], [ST('bleed', 2)])],
      zh_desc: '造成 2 次 5 点伤害；若目标已有流血则施加 3 层流血，否则施加 2 层流血。',
      en_desc: 'Deal 5 damage 2 times. Apply 3 Bleed if target has Bleed, else 2.',
    },
    tags: ['bleed', 'multi'],
  },
  {
    id: 'sword_bleed_burst', zh: '血爆斩', en: 'Crimson Burst',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(8), { op: 'damage_per_status', status: 'bleed', multiplier: 2, target: 'target' }],
    zh_desc: '造成 8 点伤害，并额外造成等同于目标流血层数 2 倍的伤害。',
    en_desc: 'Deal 8 damage plus 2 damage per Bleed on the target.',
    upgrade: {
      effects: [D(11), { op: 'damage_per_status', status: 'bleed', multiplier: 3, target: 'target' }],
      zh_desc: '造成 11 点伤害，并额外造成等同于目标流血层数 3 倍的伤害。',
      en_desc: 'Deal 11 damage plus 3 damage per Bleed on the target.',
    },
    tags: ['bleed'],
  },
  {
    id: 'sword_bleed_sweep', zh: '横扫裂创', en: 'Rending Sweep',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [D(7, 'all_enemies'), ST('bleed', 3, 'all_enemies')],
    zh_desc: '对所有敌人造成 7 点伤害并施加 3 层流血。',
    en_desc: 'Deal 7 damage and apply 3 Bleed to ALL enemies.',
    upgrade: {
      effects: [D(10, 'all_enemies'), ST('bleed', 4, 'all_enemies')],
      zh_desc: '对所有敌人造成 10 点伤害并施加 4 层流血。',
      en_desc: 'Deal 10 damage and apply 4 Bleed to ALL enemies.',
    },
    tags: ['bleed', 'aoe'],
  },
  {
    id: 'sword_bleed_intent', zh: '饮血剑意', en: 'Bloodthirsty Intent',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('bleed_on_attack', 2, 'self'), ST('strength', 2, 'self')],
    zh_desc: '获得 2 点力量；每次攻击对目标额外施加 2 层流血。',
    en_desc: 'Gain 2 Strength. Your attacks apply 2 extra Bleed.',
    upgrade: {
      effects: [ST('bleed_on_attack', 3, 'self'), ST('strength', 3, 'self')],
      zh_desc: '获得 3 点力量；每次攻击对目标额外施加 3 层流血。',
      en_desc: 'Gain 3 Strength. Your attacks apply 3 extra Bleed.',
    },
    tags: ['bleed', 'scaling'],
  },
  {
    id: 'sword_bleed_execute', zh: '万刃凌迟', en: 'Thousand Cuts',
    type: 'attack', rarity: 'rare', cost: 3, target: 'single_enemy',
    effects: [D(4, 'target', { times: 4 }), ST('bleed', 4)],
    zh_desc: '造成 4 次 4 点伤害，并施加 4 层流血。',
    en_desc: 'Deal 4 damage 4 times. Apply 4 Bleed.',
    upgrade: {
      effects: [D(5, 'target', { times: 5 }), ST('bleed', 5)],
      zh_desc: '造成 5 次 5 点伤害，并施加 5 层流血。',
      en_desc: 'Deal 5 damage 5 times. Apply 5 Bleed.',
    },
    tags: ['bleed', 'multi'],
  },

  // ═══════════════ 特色 · 飞剑流（6）═══════════════
  {
    id: 'sword_fly_release', zh: '御剑诀', en: 'Sword Manipulation',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [{ op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 2 }, B(5)],
    zh_desc: '获得 5 点格挡，将 2 张「飞剑」（0 费 4 伤，消耗）加入手牌。',
    en_desc: 'Gain 5 Block. Add 2 Flying Swords (0-cost, 4 dmg, Exhaust) to hand.',
    upgrade: {
      effects: [{ op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 3 }, B(7)],
      zh_desc: '获得 7 点格挡，将 3 张「飞剑」（0 费 4 伤，消耗）加入手牌。',
      en_desc: 'Gain 7 Block. Add 3 Flying Swords (0-cost, 4 dmg, Exhaust) to hand.',
    },
    tags: ['flying_sword'],
  },
  {
    id: 'sword_fly_draw', zh: '剑匣轻吟', en: 'Sword Case Hum',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [DR(2), { op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 1 }],
    zh_desc: '抽 2 张牌，将 1 张「飞剑」加入手牌。',
    en_desc: 'Draw 2 cards. Add 1 Flying Sword to hand.',
    upgrade: {
      effects: [DR(2), { op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 2 }],
      zh_desc: '抽 2 张牌，将 2 张「飞剑」加入手牌。',
      en_desc: 'Draw 2 cards. Add 2 Flying Swords to hand.',
    },
    tags: ['flying_sword', 'draw'],
  },
  {
    id: 'sword_fly_combo', zh: '剑舞千影', en: 'Thousand Shadow Dance',
    type: 'attack', rarity: 'uncommon', cost: 1, target: 'single_enemy',
    effects: [D(6), { op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 1 }, COND({ type: 'cards_played_this_turn', min: 3 }, [DR(1), EN(1)], [])],
    zh_desc: '造成 6 点伤害并将 1 张「飞剑」加入手牌；若本回合已打出至少 3 张牌，额外抽 1 张牌并回 1 能量。',
    en_desc: 'Deal 6 damage and add 1 Flying Sword. If 3+ cards played this turn, draw 1 and gain 1 Energy.',
    upgrade: {
      effects: [D(9), { op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 1 }, COND({ type: 'cards_played_this_turn', min: 3 }, [DR(1), EN(1)], [])],
      zh_desc: '造成 9 点伤害并将 1 张「飞剑」加入手牌；若本回合已打出至少 3 张牌，额外抽 1 张牌并回 1 能量。',
      en_desc: 'Deal 9 damage and add 1 Flying Sword. If 3+ cards played this turn, draw 1 and gain 1 Energy.',
    },
    tags: ['flying_sword'],
  },
  {
    id: 'sword_fly_shadow', zh: '剑影重重', en: 'Layered Sword Shadows',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('flying_sword_bonus', 3, 'self'), { op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 1 }],
    zh_desc: '你的「飞剑」额外造成 3 点伤害，并将 1 张「飞剑」加入手牌。',
    en_desc: 'Your Flying Swords deal 3 extra damage. Add 1 Flying Sword to hand.',
    upgrade: {
      effects: [ST('flying_sword_bonus', 5, 'self'), { op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 1 }],
      zh_desc: '你的「飞剑」额外造成 5 点伤害，并将 1 张「飞剑」加入手牌。',
      en_desc: 'Your Flying Swords deal 5 extra damage. Add 1 Flying Sword to hand.',
    },
    tags: ['flying_sword', 'scaling'],
  },
  {
    id: 'sword_fly_rack', zh: '万剑匣', en: 'Myriad Sword Rack',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('flying_sword_turn_start', 2, 'self')],
    zh_desc: '每回合开始时将 2 张「飞剑」加入手牌。',
    en_desc: 'At the start of each turn, add 2 Flying Swords to your hand.',
    upgrade: { cost: 2 },
    tags: ['flying_sword', 'scaling'],
  },
  {
    id: 'sword_fly_storm', zh: '十方剑雨', en: 'Ten-Direction Sword Rain',
    type: 'skill', rarity: 'rare', cost: 2, target: 'self',
    effects: [{ op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 4 }, ST('flying_sword_bonus', 2, 'self'), EXH()],
    keywords: ['exhaust'],
    zh_desc: '将 4 张「飞剑」加入手牌，且本场「飞剑」额外造成 2 点伤害。消耗。',
    en_desc: 'Add 4 Flying Swords to hand. Flying Swords deal +2 damage this combat. Exhaust.',
    upgrade: {
      effects: [{ op: 'add_card', card_id: 'special_flying_sword', to: 'hand', count: 5 }, ST('flying_sword_bonus', 3, 'self'), EXH()],
      zh_desc: '将 5 张「飞剑」加入手牌，且本场「飞剑」额外造成 3 点伤害。消耗。',
      en_desc: 'Add 5 Flying Swords to hand. Flying Swords deal +3 damage this combat. Exhaust.',
    },
    tags: ['flying_sword', 'exhaust'],
  },

  // ═══════════════ 特色 · 养剑流（6）═══════════════
  {
    id: 'sword_nurture_blade', zh: '养剑', en: 'Temper Blade',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(12)], keywords: ['retain'],
    flags: { retain_grow_dmg: 4, retain_grow_dmg_up: 6 },
    zh_desc: '造成 12 点伤害；保留在手中每过 1 回合伤害 +4。',
    en_desc: 'Deal 12 damage. Retain: gains +4 damage each turn held.',
    upgrade: {
      effects: [D(16)],
      zh_desc: '造成 16 点伤害；保留在手中每过 1 回合伤害 +6。',
      en_desc: 'Deal 16 damage. Retain: gains +6 damage each turn held.',
    },
    tags: ['retain'],
  },
  {
    id: 'sword_nurture_sheath', zh: '归鞘蓄势', en: 'Sheathed Focus',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(6)], keywords: ['retain'],
    flags: { retain_grow_blk: 3, retain_grow_blk_up: 4 },
    zh_desc: '获得 6 点格挡；保留在手中每过 1 回合格挡 +3。',
    en_desc: 'Gain 6 Block. Retain: gains +3 Block each turn held.',
    upgrade: {
      effects: [B(8)],
      zh_desc: '获得 8 点格挡；保留在手中每过 1 回合格挡 +4。',
      en_desc: 'Gain 8 Block. Retain: gains +4 Block each turn held.',
    },
    tags: ['retain', 'defense'],
  },
  {
    id: 'sword_nurture_focus', zh: '聚气剑胚', en: 'Focused Sword Embryo',
    type: 'attack', rarity: 'uncommon', cost: 3, target: 'single_enemy',
    effects: [D(18), ST('vigor', 5, 'self')], keywords: ['retain'],
    flags: { retain_grow_cost: 1 },
    zh_desc: '造成 18 点伤害并使下一张攻击牌 +5 伤害；保留在手中每过 1 回合费用 -1。',
    en_desc: 'Deal 18 damage and gain 5 Vigor. Retain: reduce cost by 1 each turn held.',
    upgrade: {
      effects: [D(24), ST('vigor', 7, 'self')],
      zh_desc: '造成 24 点伤害并使下一张攻击牌 +7 伤害；保留在手中每过 1 回合费用 -1。',
      en_desc: 'Deal 24 damage and gain 7 Vigor. Retain: reduce cost by 1 each turn held.',
    },
    tags: ['retain'],
  },
  {
    id: 'sword_nurture_wait', zh: '静待天时', en: 'Bide Time',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [B(6), ST('retain_this_turn', 1, 'self'), DR(1)],
    zh_desc: '获得 6 点格挡并抽 1 张牌，本回合结束时保留所有手牌。',
    en_desc: 'Gain 6 Block and draw 1 card. Retain your hand at end of turn.',
    upgrade: {
      effects: [B(9), ST('retain_this_turn', 1, 'self'), DR(2)],
      zh_desc: '获得 9 点格挡并抽 2 张牌，本回合结束时保留所有手牌。',
      en_desc: 'Gain 9 Block and draw 2 cards. Retain your hand at end of turn.',
    },
    tags: ['retain', 'defense'],
  },
  {
    id: 'sword_nurture_art', zh: '淬剑心经', en: 'Sword Tempering Sutra',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('retain_grow_power', 3, 'self')],
    zh_desc: '每当手牌在回合结束时被保留，其本场伤害与格挡永久 +3。',
    en_desc: 'Whenever a card is Retained at end of turn, permanently increase its damage and Block by 3.',
    upgrade: {
      effects: [ST('retain_grow_power', 4, 'self')],
      zh_desc: '每当手牌在回合结束时被保留，其本场伤害与格挡永久 +4。',
      en_desc: 'Whenever a card is Retained at end of turn, permanently increase its damage and Block by 4.',
    },
    tags: ['retain', 'scaling'],
  },
  {
    id: 'sword_nurture_one', zh: '人剑合一', en: 'Unity of Man and Sword',
    type: 'attack', rarity: 'rare', cost: 4, target: 'single_enemy',
    effects: [D(24), ST('strength', 2, 'self')], keywords: ['retain'],
    flags: { retain_grow_dmg: 6, retain_grow_dmg_up: 8, retain_grow_cost: 1 },
    zh_desc: '造成 24 点伤害并获得 2 点力量；保留在手中每过 1 回合伤害 +6 且费用 -1。',
    en_desc: 'Deal 24 damage and gain 2 Strength. Retain: +6 damage and -1 cost each turn held.',
    upgrade: {
      effects: [D(30), ST('strength', 3, 'self')],
      zh_desc: '造成 30 点伤害并获得 3 点力量；保留在手中每过 1 回合伤害 +8 且费用 -1。',
      en_desc: 'Deal 30 damage and gain 3 Strength. Retain: +8 damage and -1 cost each turn held.',
    },
    tags: ['retain', 'finisher'],
  },
];
