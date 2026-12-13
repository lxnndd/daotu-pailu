// 体修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（32 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 12 张（反伤流 6 + 铁壁流 6）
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
];
