// 体修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（53 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 30 张（5 流派 × 6 张）
//
// 轴心：格挡（护体）+ 荆棘反伤 + 生命续航

const D = (amount, target = 'target', extra = {}) => ({ op: 'damage', amount, target, ...extra });
const B = (amount, extra = {}) => ({ op: 'block', amount, target: 'self', ...extra });
const ST = (status, stacks, target = 'target') => ({ op: 'apply_status', status, stacks, target });
const DR = (count) => ({ op: 'draw', count });
const HEAL = (amount) => ({ op: 'heal', amount, target: 'self' });
const EXH = () => ({ op: 'exhaust', target: 'self' });
const COND = (cond, thenE, elseE) => ({ op: 'conditional', if: cond, then: thenE, else: elseE });
const LOSE = (amount) => ({ op: 'lose_hp', amount, target: 'self', ignore_block: true });
const HAS_BLOCK = { type: 'block_at_least', value: 1 };

export const bodyCards = [
  // ═══════════════ 起始卡（3 种，不进奖励）═══════════════
  {
    id: 'body_punch', zh: '铁拳', en: 'Iron Fist',
    type: 'attack', rarity: 'basic', cost: 1, target: 'single_enemy',
    effects: [D(6)], upgrade: { effects: [D(9)] }, tags: ['strike'],
  },
  {
    id: 'body_guard', zh: '铁布衫', en: 'Iron Shirt',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [B(5)], upgrade: { effects: [B(8)] },
  },
  {
    id: 'body_stance', zh: '桩功', en: 'Stance Training',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [B(3), ST('thorns', 1, 'self')], upgrade: { effects: [B(5), ST('thorns', 1, 'self')] },
    tags: ['thorns'],
  },

  // ═══════════════ 通用 · 普通（6）═══════════════
  {
    id: 'body_ram', zh: '撞山', en: 'Mountain Ram',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [COND(HAS_BLOCK, [D(7)], [D(5)])],
    upgrade: { effects: [COND(HAS_BLOCK, [D(10)], [D(7)])] },
  },
  {
    id: 'body_taunt', zh: '挑衅', en: 'Taunt',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(6), ST('vulnerable', 1, 'all_enemies')],
    upgrade: { effects: [B(8), ST('vulnerable', 1, 'all_enemies')] },
  },
  {
    id: 'body_bonebreak', zh: '碎骨', en: 'Bone Breaker',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(12)], upgrade: { effects: [D(16)] },
  },
  {
    id: 'body_ironarm', zh: '铁臂', en: 'Iron Arm',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(4), ST('attack_bonus_turn', 2, 'self')],
    upgrade: { effects: [B(6), ST('attack_bonus_turn', 3, 'self')] },
  },
  {
    id: 'body_buffer', zh: '缓冲', en: 'Buffer',
    type: 'skill', rarity: 'common', cost: 0, target: 'self',
    effects: [B(3)], upgrade: { effects: [B(5)] },
  },
  {
    id: 'body_charge', zh: '蓄劲', en: 'Charge Up',
    type: 'skill', rarity: 'common', cost: 0, target: 'self',
    effects: [B(8), EXH()], upgrade: { effects: [B(11), EXH()] },
  },

  // ═══════════════ 通用 · 稀有（9）═══════════════
  {
    id: 'body_thornspike', zh: '铁刺', en: 'Iron Spikes',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(6), ST('thorns', 3, 'self')], upgrade: { effects: [B(8), ST('thorns', 4, 'self')] },
    tags: ['thorns'],
  },
  {
    id: 'body_breathe', zh: '调息', en: 'Breathing',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [HEAL(5), DR(1)], upgrade: { effects: [HEAL(8), DR(1)] },
    tags: ['heal'],
  },
  {
    id: 'body_posture', zh: '架势', en: 'Posture',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(10), ST('posture', 1, 'self')], upgrade: { effects: [B(13), ST('posture', 1, 'self')] },
    tags: ['defense'],
  },
  {
    id: 'body_counter', zh: '反击', en: 'Counter',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'lost_hp_last_turn', min: 1 }, [D(16)], [D(10)])],
    upgrade: { effects: [COND({ type: 'lost_hp_last_turn', min: 1 }, [D(20)], [D(13)])] },
  },
  {
    id: 'body_greatwall', zh: '铁壁长城', en: 'Great Wall',
    type: 'skill', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [B(16)], upgrade: { effects: [B(21)] },
  },
  {
    id: 'body_rockfall', zh: '巨石压顶', en: 'Rock Fall',
    type: 'attack', rarity: 'uncommon', cost: 3, target: 'single_enemy',
    effects: [COND({ type: 'block_at_least', value: 10 }, [D(24)], [D(12)])],
    upgrade: { effects: [COND({ type: 'block_at_least', value: 10 }, [D(30)], [D(15)])] },
  },
  {
    id: 'body_quake', zh: '震地', en: 'Quake',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [D(6, 'all_enemies'), ST('weak', 1, 'all_enemies')],
    upgrade: { effects: [D(8, 'all_enemies'), ST('weak', 2, 'all_enemies')] },
    tags: ['aoe'],
  },
  {
    id: 'body_nurture', zh: '养元', en: 'Nurture',
    type: 'skill', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [{ op: 'max_hp', amount: 2 }, EXH()], upgrade: { effects: [{ op: 'max_hp', amount: 3 }, EXH()] },
    tags: ['heal'],
  },
  {
    id: 'body_fossil', zh: '化石', en: 'Fossilize',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(8), ST('dexterity', 1, 'self'), EXH()],
    upgrade: { effects: [B(11), ST('dexterity', 1, 'self'), EXH()] },
  },

  // ═══════════════ 通用 · 传说（5）═══════════════
  {
    id: 'body_immovable', zh: '不动明王', en: 'Immovable Wisdom King',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('block_on_turn_start', 4, 'self')], upgrade: { effects: [ST('block_on_turn_start', 6, 'self')] },
    tags: ['defense'],
  },
  {
    id: 'body_thornking', zh: '荆棘之王', en: 'Thorn King',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('thorns_double', 1, 'self')], upgrade: { cost: 3 },
    tags: ['thorns'],
  },
  {
    id: 'body_avalanche', zh: '山崩', en: 'Avalanche',
    type: 'attack', rarity: 'rare', cost: 5, target: 'single_enemy',
    effects: [{ op: 'damage_from_block', multiplier: 1, target: 'target' }],
    upgrade: { effects: [{ op: 'damage_from_block', multiplier: 1.5, target: 'target' }] },
    tags: ['finisher'],
  },
  {
    id: 'body_diamond', zh: '金刚体', en: 'Diamond Body',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [B(10), ST('regen_per_turn', 2, 'self')],
    upgrade: { effects: [B(14), ST('regen_per_turn', 3, 'self')] },
    tags: ['defense', 'heal'],
  },
  {
    id: 'body_undying', zh: '不死身', en: 'Undying Body',
    type: 'power', rarity: 'rare', cost: 10, target: 'self',
    effects: [ST('revive_once', 50, 'self')], upgrade: { effects: [ST('revive_once', 60, 'self')] },
    tags: ['comeback'],
  },

  // ═══════════════ 特色 · 反伤流（6）═══════════════
  {
    id: 'body_rebound', zh: '反震', en: 'Rebound',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(5), { op: 'retaliate_on_hurt', amount: 2 }],
    upgrade: { effects: [B(7), { op: 'retaliate_on_hurt', amount: 3 }] },
    tags: ['thorns'],
  },
  {
    id: 'body_ironwill', zh: '铁意', en: 'Iron Will',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(4), ST('thorns', 1, 'self')], upgrade: { effects: [B(6), ST('thorns', 2, 'self')] },
    tags: ['thorns'],
  },
  {
    id: 'body_bonestrength', zh: '骨劲', en: 'Bone Strength',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'strength_from_block' }], upgrade: { cost: 0 },
    tags: ['defense'],
  },
  {
    id: 'body_ascetic', zh: '苦修', en: 'Asceticism',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [LOSE(2), ST('thorns', 3, 'self'), { op: 'damage_from_thorns', multiplier: 2, target: 'all_enemies' }],
    zh_desc: '失去 2 点生命，获得 3 层荆棘，并对所有敌人造成等同于自身荆棘 2 倍的伤害。',
    en_desc: 'Lose 2 HP, gain 3 Thorns, and deal damage equal to 2× your Thorns to ALL enemies.',
    upgrade: {
      effects: [LOSE(2), ST('thorns', 3, 'self'), { op: 'damage_from_thorns', multiplier: 3, target: 'all_enemies' }],
      zh_desc: '失去 2 点生命，获得 3 层荆棘，并对所有敌人造成等同于自身荆棘 3 倍的伤害。',
      en_desc: 'Lose 2 HP, gain 3 Thorns, and deal damage equal to 3× your Thorns to ALL enemies.',
    },
    tags: ['thorns'],
  },
  {
    id: 'body_invincible', zh: '万夫莫敌', en: 'Matchless',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('turn_start_damage_block', 4, 'self')],
    zh_desc: '每回合开始时获得 4 点格挡，并对所有敌人造成「3 + 当前荆棘层数」点伤害。',
    en_desc: 'At turn start, gain 4 Block and deal 3 + Thorns damage to ALL enemies.',
    upgrade: {
      effects: [ST('turn_start_damage_block', 6, 'self')],
      zh_desc: '每回合开始时获得 6 点格挡，并对所有敌人造成「3 + 当前荆棘层数」点伤害。',
      en_desc: 'At turn start, gain 6 Block and deal 3 + Thorns damage to ALL enemies.',
    },
    tags: ['thorns'],
  },
  {
    id: 'body_unmoving', zh: '不动如山', en: 'Unmoving as Mountain',
    type: 'power', rarity: 'rare', cost: 7, target: 'self',
    effects: [ST('barricade', 1, 'self')], upgrade: { cost: 6 },
    tags: ['defense'],
  },

  // ═══════════════ 特色 · 铁壁流（6）═══════════════
  {
    id: 'body_ironskin', zh: '铁铸之躯', en: 'Iron Body',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [COND({ type: 'cards_played_this_turn', card_type: 'attack', min: 0, max: 0 }, [B(8)], [B(5)])],
    upgrade: { effects: [COND({ type: 'cards_played_this_turn', card_type: 'attack', min: 0, max: 0 }, [B(11)], [B(7)])] },
  },
  {
    id: 'body_bearhug', zh: '熊抱', en: 'Bear Hug',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(7), B(7)], upgrade: { effects: [D(10), B(10)] },
  },
  {
    id: 'body_mountain', zh: '山岳', en: 'Mountain',
    type: 'skill', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [B(12), DR(2)], upgrade: { effects: [B(16), DR(2)] },
  },
  {
    id: 'body_protect', zh: '舍身护道', en: 'Sacrificial Guard',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(16), LOSE(4)], upgrade: { effects: [B(21), LOSE(4)] },
  },
  {
    id: 'body_titan', zh: '巨灵之躯', en: 'Titan Body',
    type: 'power', rarity: 'rare', cost: 5, target: 'self',
    effects: [ST('strength', 2, 'self'), ST('block_on_turn_start', 3, 'self')],
    upgrade: { effects: [ST('strength', 3, 'self'), ST('block_on_turn_start', 4, 'self')] },
    tags: ['defense'],
  },
  {
    id: 'body_perfection', zh: '圆满', en: 'Perfection',
    type: 'skill', rarity: 'rare', cost: 3, target: 'self',
    effects: [{ op: 'heal_from_block' }, EXH()], upgrade: { effects: [{ op: 'heal_from_block' }, DR(1), EXH()] },
    tags: ['heal'],
  },

  // ═══════════════ 特色 · 震岳流（6）═══════════════
  {
    id: 'body_quake_slam', zh: '盾击', en: 'Shield Slam',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [{ op: 'damage_from_block', multiplier: 0.45, target: 'target' }],
    zh_desc: '造成当前格挡值 45% 的伤害。',
    en_desc: 'Deal damage equal to 45% of your current Block.',
    upgrade: {
      effects: [{ op: 'damage_from_block', multiplier: 0.6, target: 'target' }],
      zh_desc: '造成当前格挡值 60% 的伤害。',
      en_desc: 'Deal damage equal to 60% of your current Block.',
    },
    tags: ['defense'],
  },
  {
    id: 'body_quake_stomp', zh: '震步', en: 'Earth Stomp',
    type: 'attack', rarity: 'common', cost: 2, target: 'all_enemies',
    effects: [D(5, 'all_enemies'), ST('weak', 1, 'all_enemies')],
    zh_desc: '对所有敌人造成 5 点伤害并施加 1 层虚弱。',
    en_desc: 'Deal 5 damage and apply 1 Weak to ALL enemies.',
    upgrade: {
      effects: [D(8, 'all_enemies'), ST('weak', 2, 'all_enemies')],
      zh_desc: '对所有敌人造成 8 点伤害并施加 2 层虚弱。',
      en_desc: 'Deal 8 damage and apply 2 Weak to ALL enemies.',
    },
    tags: ['aoe', 'debuff'],
  },
  {
    id: 'body_quake_breaker', zh: '裂山劲', en: 'Mountain Breaker',
    type: 'attack', rarity: 'uncommon', cost: 3, target: 'single_enemy',
    effects: [B(4), { op: 'damage_from_block', multiplier: 0.6, target: 'target' }, ST('vulnerable', 1)],
    zh_desc: '获得 4 点格挡，随后造成当前格挡值 60% 的伤害并施加 1 层易伤。',
    en_desc: 'Gain 4 Block, then deal damage equal to 60% of your Block and apply 1 Vulnerable.',
    upgrade: {
      effects: [B(6), { op: 'damage_from_block', multiplier: 0.75, target: 'target' }, ST('vulnerable', 2)],
      zh_desc: '获得 6 点格挡，随后造成当前格挡值 75% 的伤害并施加 2 层易伤。',
      en_desc: 'Gain 6 Block, then deal damage equal to 75% of your Block and apply 2 Vulnerable.',
    },
    tags: ['defense'],
  },
  {
    id: 'body_quake_shock', zh: '镇岳冲击', en: 'Seismic Shockwave',
    type: 'attack', rarity: 'uncommon', cost: 3, target: 'all_enemies',
    effects: [D(5, 'all_enemies'), { op: 'damage_per_block', per: 8, amount: 2, target: 'all_enemies' }, ST('weak', 1, 'all_enemies')],
    zh_desc: '对所有敌人造成 5 点伤害并施加 1 层虚弱；每有 8 点格挡额外造成 2 点群体伤害。',
    en_desc: 'Deal 5 damage + 2 per 8 Block and apply 1 Weak to ALL enemies.',
    upgrade: {
      effects: [D(7, 'all_enemies'), { op: 'damage_per_block', per: 8, amount: 3, target: 'all_enemies' }, ST('weak', 2, 'all_enemies')],
      zh_desc: '对所有敌人造成 7 点伤害并施加 2 层虚弱；每有 8 点格挡额外造成 3 点群体伤害。',
      en_desc: 'Deal 7 damage + 3 per 8 Block and apply 2 Weak to ALL enemies.',
    },
    tags: ['aoe', 'defense'],
  },
  {
    id: 'body_quake_stun', zh: '定山一击', en: 'Peak-Settling Blow',
    type: 'attack', rarity: 'rare', cost: 3, target: 'single_enemy',
    effects: [D(14), COND({ type: 'block_at_least', value: 12 }, [ST('stun', 1)], [B(8)]), EXH()],
    keywords: ['exhaust'],
    zh_desc: '造成 14 点伤害；若你的格挡不低于 12 点则击晕目标 1 回合（否则获得 8 点格挡）。消耗。',
    en_desc: 'Deal 14 damage. If you have 12+ Block, Stun the target (else gain 8 Block). Exhaust.',
    upgrade: {
      effects: [D(19), COND({ type: 'block_at_least', value: 10 }, [ST('stun', 1)], [B(11)]), EXH()],
      zh_desc: '造成 19 点伤害；若你的格挡不低于 10 点则击晕目标 1 回合（否则获得 11 点格挡）。消耗。',
      en_desc: 'Deal 19 damage. If you have 10+ Block, Stun the target (else gain 11 Block). Exhaust.',
    },
    tags: ['finisher'],
  },
  {
    id: 'body_quake_collapse', zh: '地动山摇', en: 'Heavenly Quake',
    type: 'attack', rarity: 'rare', cost: 5, target: 'all_enemies',
    effects: [B(8), { op: 'damage_from_block', multiplier: 1, target: 'all_enemies' }],
    zh_desc: '获得 8 点格挡，随后对所有敌人造成等同于你当前格挡值的伤害。',
    en_desc: 'Gain 8 Block, then deal damage equal to your Block to ALL enemies.',
    upgrade: { cost: 4 },
    tags: ['aoe', 'finisher'],
  },

  // ═══════════════ 特色 · 锻体流（6）═══════════════
  {
    id: 'body_vital_breath', zh: '吐纳桩', en: 'Vital Breathing',
    type: 'skill', rarity: 'common', cost: 2, target: 'self',
    effects: [B(4), HEAL(3), EXH()],
    keywords: ['exhaust'],
    zh_desc: '获得 4 点格挡，回复 3 点生命。消耗。',
    en_desc: 'Gain 4 Block and heal 3 HP. Exhaust.',
    upgrade: {
      effects: [B(6), HEAL(4), EXH()],
      zh_desc: '获得 6 点格挡，回复 4 点生命。消耗。',
      en_desc: 'Gain 6 Block and heal 4 HP. Exhaust.',
    },
    tags: ['heal', 'defense', 'exhaust'],
  },
  {
    id: 'body_vital_palm', zh: '气血掌', en: 'Vitality Palm',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [COND({ type: 'self_hp_at_least_pct', value: 75 }, [D(8)], [D(5), B(2)])],
    zh_desc: '若生命不低于 75% 则造成 8 点伤害；否则造成 5 点伤害并获得 2 点格挡。',
    en_desc: 'If >=75% HP deal 8 damage; else deal 5 damage & gain 2 Block.',
    upgrade: {
      effects: [COND({ type: 'self_hp_at_least_pct', value: 75 }, [D(11)], [D(7), B(4)])],
      zh_desc: '若生命不低于 75% 则造成 11 点伤害；否则造成 7 点伤害并获得 4 点格挡。',
      en_desc: 'If >=75% HP deal 11 damage; else deal 7 damage & gain 4 Block.',
    },
    tags: ['defense'],
  },
  {
    id: 'body_vital_temper', zh: '淬体灵诀', en: 'Body Tempering Art',
    type: 'skill', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [{ op: 'max_hp', amount: 1 }, HEAL(3), B(5), EXH()],
    keywords: ['exhaust'],
    zh_desc: '最大生命 +1，回复 3 点生命并获得 5 点格挡。消耗。',
    en_desc: 'Gain 1 Max HP, heal 3 HP, and gain 5 Block. Exhaust.',
    upgrade: {
      effects: [{ op: 'max_hp', amount: 2 }, HEAL(4), B(7), EXH()],
      zh_desc: '最大生命 +2，回复 4 点生命并获得 7 点格挡。消耗。',
      en_desc: 'Gain 2 Max HP, heal 4 HP, and gain 7 Block. Exhaust.',
    },
    tags: ['heal', 'exhaust'],
  },
  {
    id: 'body_vital_forging', zh: '锻骨经', en: 'Bone-Forging Sutra',
    type: 'power', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [ST('heal_to_strength', 1, 'self')],
    zh_desc: '每当你回复生命时获得 1 点力量。',
    en_desc: 'Whenever you heal HP, gain 1 Strength.',
    upgrade: { cost: 2 },
    tags: ['heal', 'scaling'],
  },
  {
    id: 'body_vital_crush', zh: '泰山压身', en: 'Mountain Crush',
    type: 'attack', rarity: 'rare', cost: 3, target: 'single_enemy',
    effects: [{ op: 'damage_from_max_hp', pct: 16, target: 'target' }],
    zh_desc: '对目标造成等同于你最大生命 16% 的伤害。',
    en_desc: 'Deal damage equal to 16% of your Max HP.',
    upgrade: {
      effects: [{ op: 'damage_from_max_hp', pct: 22, target: 'target' }, B(5)],
      zh_desc: '获得 5 点格挡，并对目标造成等同于你最大生命 22% 的伤害。',
      en_desc: 'Gain 5 Block. Deal damage equal to 22% of your Max HP.',
    },
    tags: ['finisher'],
  },
  {
    id: 'body_vital_immortal', zh: '不灭金身', en: 'Immortal Golden Body',
    type: 'power', rarity: 'rare', cost: 5, target: 'self',
    effects: [ST('damage_reduction', 1, 'self'), ST('artifact', 1, 'self')],
    zh_desc: '受到的所有伤害减少 1 点，并获得 1 层人工制品。',
    en_desc: 'Reduce ALL damage taken by 1 and gain 1 Artifact.',
    upgrade: {
      effects: [ST('damage_reduction', 2, 'self'), ST('artifact', 2, 'self')],
      zh_desc: '受到的所有伤害减少 2 点，并获得 2 层人工制品。',
      en_desc: 'Reduce ALL damage taken by 2 and gain 2 Artifact.',
    },
    tags: ['defense', 'scaling'],
  },

  // ═══════════════ 特色 · 武道流（6）═══════════════
  {
    id: 'body_martial_stance', zh: '阴阳步', en: 'Yin-Yang Step',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(3), COND({ type: 'played_attack_this_turn', min: 1 }, [B(2)], [ST('attack_bonus_turn', 2, 'self')])],
    zh_desc: '获得 3 点格挡；若本回合已出过攻击牌则额外 +2 格挡，否则本回合攻击 +2 伤害。',
    en_desc: 'Gain 3 Block. If Attack played this turn: +2 Block; else +2 Attack damage this turn.',
    upgrade: {
      effects: [B(5), COND({ type: 'played_attack_this_turn', min: 1 }, [B(3)], [ST('attack_bonus_turn', 4, 'self')])],
      zh_desc: '获得 5 点格挡；若本回合已出过攻击牌则额外 +3 格挡，否则本回合攻击 +4 伤害。',
      en_desc: 'Gain 5 Block. If Attack played this turn: +3 Block; else +4 Attack damage this turn.',
    },
    tags: ['defense'],
  },
  {
    id: 'body_martial_combo', zh: '连环寸劲', en: 'Chain Inch Punch',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(4), COND({ type: 'played_skill_this_turn', min: 1 }, [D(3)], [])],
    zh_desc: '造成 4 点伤害；若本回合已出过技能牌，额外造成 3 点伤害。',
    en_desc: 'Deal 4 damage. If a Skill was played this turn, deal 3 more damage.',
    upgrade: {
      effects: [D(6), COND({ type: 'played_skill_this_turn', min: 1 }, [D(4)], [])],
      zh_desc: '造成 6 点伤害；若本回合已出过技能牌，额外造成 4 点伤害。',
      en_desc: 'Deal 6 damage. If a Skill was played this turn, deal 4 more damage.',
    },
    tags: ['multi'],
  },
  {
    id: 'body_martial_perfect', zh: '无懈反手', en: 'Flawless Riposte',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'no_hp_lost_last_turn' }, [D(11)], [D(7), B(4)])],
    zh_desc: '若上回合未受生命伤害则造成 11 伤，否则造成 7 伤并获得 4 点格挡。',
    en_desc: 'If you took no HP damage last turn, deal 11 damage; else deal 7 & gain 4 Block.',
    upgrade: {
      effects: [COND({ type: 'no_hp_lost_last_turn' }, [D(14)], [D(9), B(6)])],
      zh_desc: '若上回合未受生命伤害则造成 14 伤，否则造成 9 伤并获得 6 点格挡。',
      en_desc: 'If you took no HP damage last turn, deal 14 damage; else deal 9 & gain 6 Block.',
    },
    tags: ['defense'],
  },
  {
    id: 'body_martial_tempo', zh: '刚柔并济', en: 'Hard & Soft Flow',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(5), DR(1), ST('strength', 1, 'self'), ST('dexterity', 1, 'self'), EXH()],
    keywords: ['exhaust'],
    zh_desc: '获得 5 点格挡，抽 1 张牌，并获得 1 点力量与 1 点敏捷。消耗。',
    en_desc: 'Gain 5 Block, draw 1 card, and gain 1 Strength and 1 Dexterity. Exhaust.',
    upgrade: {
      effects: [B(8), DR(1), ST('strength', 1, 'self'), ST('dexterity', 1, 'self'), EXH()],
      zh_desc: '获得 8 点格挡，抽 1 张牌，并获得 1 点力量与 1 点敏捷。消耗。',
      en_desc: 'Gain 8 Block, draw 1 card, and gain 1 Strength and 1 Dexterity. Exhaust.',
    },
    tags: ['scaling', 'defense', 'exhaust'],
  },
  {
    id: 'body_martial_aura', zh: '武道宗意', en: 'Martial Grandmaster',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('block_bonus_first', 2, 'self'), ST('damage_on_block', 1, 'self')],
    zh_desc: '每回合首次获得格挡时额外 +2 点，且每当你获得格挡时对随机敌人造成 1 点伤害。',
    en_desc: 'First Block gained each turn +2; whenever you gain Block, deal 1 damage to a random enemy.',
    upgrade: {
      effects: [ST('block_bonus_first', 3, 'self'), ST('damage_on_block', 2, 'self')],
      zh_desc: '每回合首次获得格挡时额外 +3 点，且每当你获得格挡时对随机敌人造成 2 点伤害。',
      en_desc: 'First Block gained each turn +3; whenever you gain Block, deal 2 damage to a random enemy.',
    },
    tags: ['defense', 'scaling'],
  },
  {
    id: 'body_martial_finale', zh: '天罡破阵掌', en: 'Dipper Breaking Palm',
    type: 'attack', rarity: 'rare', cost: 4, target: 'single_enemy',
    effects: [D(7, 'target', { times: 2 }), B(5)],
    zh_desc: '造成 2 次 7 点伤害并获得 5 点格挡。',
    en_desc: 'Deal 7 damage 2 times and gain 5 Block.',
    upgrade: {
      effects: [D(9, 'target', { times: 2 }), B(8)],
      zh_desc: '造成 2 次 9 点伤害并获得 8 点格挡。',
      en_desc: 'Deal 9 damage 2 times and gain 8 Block.',
    },
    tags: ['multi', 'finisher'],
  },
];
