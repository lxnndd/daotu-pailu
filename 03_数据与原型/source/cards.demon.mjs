// 魔修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（32 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 12 张（卖血流 6 + 咒印流 6）
//
// 轴心：以生命为代价换爆发 + 低血量增益 + 诅咒协同

const D = (amount, target = 'target', extra = {}) => ({ op: 'damage', amount, target, ...extra });
const B = (amount, extra = {}) => ({ op: 'block', amount, target: 'self', ...extra });
const ST = (status, stacks, target = 'target') => ({ op: 'apply_status', status, stacks, target });
const DR = (count) => ({ op: 'draw', count });
const EN = (amount) => ({ op: 'gain_energy', amount });
const HEAL = (amount) => ({ op: 'heal', amount, target: 'self' });
const EXH = () => ({ op: 'exhaust', target: 'self' });
const LOSE = (amount) => ({ op: 'lose_hp', amount, target: 'self', ignore_block: true });
const COND = (cond, thenE, elseE) => ({ op: 'conditional', if: cond, then: thenE, else: elseE });

export const demonCards = [
  // ═══════════════ 起始卡（3 种，不进奖励）═══════════════
  {
    id: 'demon_claw', zh: '魔爪', en: 'Demonic Claw',
    type: 'attack', rarity: 'basic', cost: 1, target: 'single_enemy',
    effects: [D(6)], upgrade: { effects: [D(9)] }, tags: ['strike'],
  },
  {
    id: 'demon_shroud', zh: '魔气', en: 'Demonic Aura',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [B(5)], upgrade: { effects: [B(8)] },
  },
  {
    id: 'demon_bloodrite', zh: '血祭', en: 'Blood Rite',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [LOSE(2), ST('strength', 3, 'self')], upgrade: { effects: [LOSE(2), ST('strength', 4, 'self')] },
    tags: ['drawback'],
  },

  // ═══════════════ 通用 · 普通（6）═══════════════
  {
    id: 'demon_strike', zh: '魔击', en: 'Demonic Strike',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(8), LOSE(1)], upgrade: { effects: [D(11), LOSE(1)] }, tags: ['drawback'],
  },
  {
    id: 'demon_frenzy', zh: '狂乱', en: 'Frenzy',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(5, 'target', { times: 2 }), LOSE(2)],
    upgrade: { effects: [D(7, 'target', { times: 2 }), LOSE(2)] }, tags: ['multi', 'drawback'],
  },
  {
    id: 'demon_armor', zh: '魔甲', en: 'Demonic Armor',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(7), LOSE(1)], upgrade: { effects: [B(10), LOSE(1)] }, tags: ['drawback'],
  },
  {
    id: 'demon_pain', zh: '痛击', en: 'Pain Strike',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(14), LOSE(2)], upgrade: { effects: [D(18), LOSE(2)] }, tags: ['drawback'],
  },
  {
    id: 'demon_whip', zh: '血鞭', en: 'Blood Whip',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(11), HEAL(4)], upgrade: { effects: [D(15), HEAL(5)] }, tags: ['heal'],
  },
  {
    id: 'demon_peek', zh: '窥探', en: 'Pry',
    type: 'skill', rarity: 'common', cost: 0, target: 'self',
    effects: [DR(2), LOSE(2)], upgrade: { effects: [DR(3), LOSE(2)] }, tags: ['drawback'],
  },

  // ═══════════════ 通用 · 稀有（9）═══════════════
  {
    id: 'demon_blade', zh: '血刃', en: 'Blood Blade',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(14), LOSE(3)], upgrade: { effects: [D(19), LOSE(3)] }, tags: ['drawback'],
  },
  {
    id: 'demon_drain', zh: '吸命', en: 'Drain Life',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(7, 'target', { lifesteal: true })], upgrade: { effects: [D(10, 'target', { lifesteal: true })] },
    tags: ['heal'],
  },
  {
    id: 'demon_chain', zh: '诅咒链', en: 'Curse Chain',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'all_enemies',
    effects: [ST('weak', 3, 'all_enemies'), { op: 'add_card', card_id: 'curse_obsession', to: 'deck', count: 2 }],
    upgrade: { effects: [ST('weak', 3, 'all_enemies'), { op: 'add_card', card_id: 'curse_obsession', to: 'deck', count: 1 }] },
    tags: ['curse_synergy'],
  },
  {
    id: 'demon_insanity', zh: '疯狂', en: 'Madness',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [ST('strength', 3, 'self'), LOSE(3)], upgrade: { effects: [ST('strength', 5, 'self'), LOSE(3)] },
    tags: ['drawback'],
  },
  {
    id: 'demon_heal', zh: '魔疗', en: 'Demonic Healing',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [HEAL(5), DR(1)], upgrade: { effects: [HEAL(7), DR(1)] }, tags: ['heal'],
  },
  {
    id: 'demon_soulreap', zh: '收魂', en: 'Reap Soul',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(12), { op: 'on_kill', effects: [EN(1)] }],
    upgrade: { effects: [D(16), { op: 'on_kill', effects: [EN(1)] }] }, tags: ['finisher'],
  },
  {
    id: 'demon_splash', zh: '血溅', en: 'Blood Splatter',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('damage_on_self_damage', 3, 'self')], upgrade: { effects: [ST('damage_on_self_damage', 5, 'self')] },
    tags: ['drawback'],
  },
  {
    id: 'demon_cursepower', zh: '魔障', en: 'Demonic Barrier',
    type: 'power', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [ST('strength_per_curse', 1, 'self')], upgrade: { effects: [ST('strength_per_curse', 2, 'self')] },
    tags: ['curse_synergy'],
  },
  {
    id: 'demon_bloodgod', zh: '血神化身', en: 'Blood God Incarnation',
    type: 'power', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [ST('turn_start_self_damage_aoe', 9, 'self')],
    upgrade: { effects: [ST('turn_start_self_damage_aoe', 13, 'self')] },
    tags: ['aoe', 'drawback'],
  },

  // ═══════════════ 通用 · 传说（5）═══════════════
  {
    id: 'demon_descent', zh: '天魔降临', en: 'Descent of the Heavenly Demon',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('strength', 5, 'self'), { op: 'max_hp', amount: -10 }, EXH()],
    upgrade: { effects: [ST('strength', 7, 'self'), { op: 'max_hp', amount: -10 }, EXH()] },
    tags: ['drawback'],
  },
  {
    id: 'demon_deathwish', zh: '死愿', en: 'Death Wish',
    type: 'power', rarity: 'rare', cost: 2, target: 'self',
    effects: [ST('revive_with_strength', 5, 'self')],
    upgrade: { effects: [ST('revive_with_strength', 8, 'self')] },
    tags: ['comeback'],
  },
  {
    id: 'demon_soulpact', zh: '灵魂契约', en: 'Soul Contract',
    type: 'power', rarity: 'rare', cost: 5, target: 'self',
    effects: [ST('hurt_to_strength', 1, 'self')], upgrade: { cost: 4 },
    tags: ['drawback', 'scaling'],
  },
  {
    id: 'demon_finalpact', zh: '终极魔契', en: 'Final Pact',
    type: 'skill', rarity: 'rare', cost: 0, target: 'self',
    effects: [LOSE(12), EN(3), DR(4), EXH()],
    upgrade: { effects: [LOSE(12), EN(4), DR(5), EXH()] },
    tags: ['energy', 'drawback', 'exhaust'],
  },
  {
    id: 'demon_eternalnight', zh: '永夜', en: 'Eternal Night',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('debuff_all_turn_start', 1, 'self')], upgrade: { effects: [ST('debuff_all_turn_start', 2, 'self')] },
    tags: ['debuff'],
  },

  // ═══════════════ 特色 · 卖血流（6）═══════════════
  {
    id: 'demon_bloodprice', zh: '血价', en: 'Blood Price',
    type: 'skill', rarity: 'common', cost: 0, target: 'self',
    effects: [LOSE(3), EN(2)], upgrade: { effects: [LOSE(2), EN(2)] }, tags: ['energy', 'drawback'],
  },
  {
    id: 'demon_bloodarmor', zh: '血甲', en: 'Blood Armor',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [LOSE(2), B(10)], upgrade: { effects: [LOSE(2), B(14)] }, tags: ['drawback'],
  },
  {
    id: 'demon_thirst', zh: '嗜血', en: 'Blood Thirst',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'self_hp_below_pct', value: 50 }, [D(22)], [D(12)])],
    upgrade: { effects: [COND({ type: 'self_hp_below_pct', value: 50 }, [D(28)], [D(16)])] },
    tags: ['finisher'],
  },
  {
    id: 'demon_bloodrage', zh: '血怒', en: 'Blood Rage',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'self_damage_to_strength', amount: 1 }],
    upgrade: { effects: [{ op: 'self_damage_to_strength', amount: 2 }] },
    tags: ['drawback', 'scaling'],
  },
  {
    id: 'demon_bloodsea', zh: '血海', en: 'Sea of Blood',
    type: 'attack', rarity: 'rare', cost: 3, target: 'single_enemy',
    effects: [{ op: 'damage', amount_from_hp_lost: 0.6, target: 'target' }],
    upgrade: { effects: [{ op: 'damage', amount_from_hp_lost: 0.8, target: 'target' }] },
    tags: ['finisher'],
  },
  {
    id: 'demon_bloodshield', zh: '魂盾', en: 'Soul Shield',
    type: 'skill', rarity: 'rare', cost: 2, target: 'self',
    effects: [{ op: 'block_from_hp_lost', ratio: 0.6 }],
    upgrade: { effects: [{ op: 'block_from_hp_lost', ratio: 0.8 }] },
    tags: ['defense'],
  },

  // ═══════════════ 特色 · 咒印流（6）═══════════════
  {
    id: 'demon_hex', zh: '诅咒术', en: 'Hex',
    type: 'skill', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [ST('weak', 2), ST('vulnerable', 2)],
    upgrade: { effects: [ST('weak', 3), ST('vulnerable', 3)] }, tags: ['debuff'],
  },
  {
    id: 'demon_curse', zh: '魔咒', en: 'Demonic Curse',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(5), DR(2), COND({ type: 'has_curse_in_hand' }, [EN(1)], [{ op: 'add_card', card_id: 'curse_obsession', to: 'discard_pile', count: 1 }])],
    zh_desc: '获得 5 点格挡并抽 2 张牌；若手中已有诅咒则额外获得 1 点能量，否则将 1 张「诅咒·执念」加入弃牌堆。',
    en_desc: 'Gain 5 Block and draw 2. Gain 1 Energy if you hold a Curse, else add 1 Curse of Obsession to discard.',
    upgrade: {
      effects: [B(7), DR(3), COND({ type: 'has_curse_in_hand' }, [EN(1)], [{ op: 'add_card', card_id: 'curse_obsession', to: 'discard_pile', count: 1 }])],
      zh_desc: '获得 7 点格挡并抽 3 张牌；若手中已有诅咒则额外获得 1 点能量，否则将 1 张「诅咒·执念」加入弃牌堆。',
      en_desc: 'Gain 7 Block and draw 3. Gain 1 Energy if you hold a Curse, else add 1 Curse of Obsession to discard.',
    },
    tags: ['curse_synergy'],
  },
  {
    id: 'demon_ritual', zh: '黑暗仪式', en: 'Dark Ritual',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [B(6), { op: 'block_per_curse', amount: 3 }],
    upgrade: { effects: [B(8), { op: 'block_per_curse', amount: 5 }] },
    tags: ['curse_synergy'],
  },
  {
    id: 'demon_erode', zh: '蚀命', en: 'Erode Life',
    type: 'attack', rarity: 'uncommon', cost: 1, target: 'single_enemy',
    effects: [D(11), { op: 'discard_curses_draw_bonus', max_count: 2, draw_per: 1, damage_per: 8, target: 'target' }],
    zh_desc: '造成 11 点伤害；弃置手中最多 2 张诅咒，每弃 1 张抽 1 张牌并额外造成 8 点伤害。',
    en_desc: 'Deal 11 damage. Discard up to 2 Curses in hand: draw 1 and deal +8 damage per Curse.',
    upgrade: {
      effects: [D(15), { op: 'discard_curses_draw_bonus', max_count: 2, draw_per: 1, damage_per: 8, target: 'target' }],
      zh_desc: '造成 15 点伤害；弃置手中最多 2 张诅咒，每弃 1 张抽 1 张牌并额外造成 8 点伤害。',
      en_desc: 'Deal 15 damage. Discard up to 2 Curses in hand: draw 1 and deal +8 damage per Curse.',
    },
    tags: ['curse_synergy'],
  },
  {
    id: 'demon_darketernity', zh: '魔道永昌', en: 'Eternal Demonic Path',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [{ op: 'max_hp_per_curse', amount: 5 }],
    upgrade: { effects: [{ op: 'max_hp_per_curse', amount: 8 }] },
    tags: ['curse_synergy', 'scaling'],
  },
  {
    id: 'demon_curseburst', zh: '咒印爆发', en: 'Curse Burst',
    type: 'attack', rarity: 'rare', cost: 3, target: 'all_enemies',
    effects: [D(5, 'all_enemies'), { op: 'damage_per_curse', amount: 6, target: 'all_enemies' }],
    upgrade: { effects: [D(7, 'all_enemies'), { op: 'damage_per_curse', amount: 8, target: 'all_enemies' }] },
    tags: ['curse_synergy', 'aoe'],
  },
];
