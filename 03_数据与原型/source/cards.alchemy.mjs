// 丹修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（53 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 30 张（5 流派 × 6 张）
//
// 轴心：中毒 / 灼烧（DoT）+ 丹药（治疗/格挡/消耗）

const D = (amount, target = 'target', extra = {}) => ({ op: 'damage', amount, target, ...extra });
const B = (amount, extra = {}) => ({ op: 'block', amount, target: 'self', ...extra });
const ST = (status, stacks, target = 'target') => ({ op: 'apply_status', status, stacks, target });
const DR = (count) => ({ op: 'draw', count });
const HEAL = (amount) => ({ op: 'heal', amount, target: 'self' });
const EXH = () => ({ op: 'exhaust', target: 'self' });
const COND = (cond, thenE, elseE) => ({ op: 'conditional', if: cond, then: thenE, else: elseE });
const HAS_POISON = { type: 'has_status', status_id: 'poison', min_stacks: 1 };

export const alchemyCards = [
  // ═══════════════ 起始卡（3 种，不进奖励）═══════════════
  {
    id: 'alchemy_toss', zh: '掷丹', en: 'Toss Pellet',
    type: 'attack', rarity: 'basic', cost: 1, target: 'single_enemy',
    effects: [D(6)], upgrade: { effects: [D(9)] }, tags: ['strike'],
  },
  {
    id: 'alchemy_brew', zh: '炼丹', en: 'Brew',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [B(5)], upgrade: { effects: [B(8)] },
  },
  {
    id: 'alchemy_fume', zh: '丹烟', en: 'Pill Smoke',
    type: 'skill', rarity: 'basic', cost: 2, target: 'all_enemies',
    effects: [ST('poison', 2, 'all_enemies')], upgrade: { effects: [ST('poison', 3, 'all_enemies')] },
    tags: ['debuff'],
  },

  // ═══════════════ 通用 · 普通（6）═══════════════
  {
    id: 'alchemy_needle', zh: '毒针', en: 'Poison Needle',
    type: 'attack', rarity: 'common', cost: 0, target: 'single_enemy',
    effects: [D(3), ST('poison', 1)], upgrade: { effects: [D(4), ST('poison', 1)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_bottle', zh: '药瓶', en: 'Medicine Bottle',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(6), HEAL(2)], upgrade: { effects: [B(8), HEAL(3)] },
  },
  {
    id: 'alchemy_scatter', zh: '散毒', en: 'Scatter Venom',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [COND(HAS_POISON, [D(9)], [D(6)])],
    upgrade: { effects: [COND(HAS_POISON, [D(12)], [D(8)])] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_heartburn', zh: '烧心', en: 'Heartburn',
    type: 'skill', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [ST('burn', 3)], upgrade: { effects: [ST('burn', 4)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_distill', zh: '蒸馏', en: 'Distill',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [DR(2), { op: 'discard', count: 1, mode: 'choose' }],
    upgrade: { effects: [DR(3), { op: 'discard', count: 1, mode: 'choose' }] },
  },
  {
    id: 'alchemy_mist', zh: '迷烟', en: 'Bewildering Smoke',
    type: 'skill', rarity: 'common', cost: 1, target: 'all_enemies',
    effects: [B(3), ST('weak', 1, 'all_enemies'), ST('poison', 1, 'all_enemies')],
    upgrade: { effects: [B(4), ST('weak', 2, 'all_enemies'), ST('poison', 2, 'all_enemies')] },
    tags: ['debuff'],
  },

  // ═══════════════ 通用 · 稀有（9）═══════════════
  {
    id: 'alchemy_venom', zh: '剧毒', en: 'Virulent Poison',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [ST('poison', 5)], upgrade: { effects: [ST('poison', 8)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_catalyst', zh: '催化剂', en: 'Catalyst',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [{ op: 'double_status', status: 'poison', target: 'target' }, EXH()],
    upgrade: { cost: 1 },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_blast', zh: '毒炎爆', en: 'Venom Blast',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'has_any_debuff', target: 'target' }, [D(16)], [D(10)])],
    upgrade: { effects: [COND({ type: 'has_any_debuff', target: 'target' }, [D(20)], [D(12)])] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_ash', zh: '焚灰', en: 'Burn Ashes',
    type: 'skill', rarity: 'uncommon', cost: 0, target: 'self',
    effects: [{ op: 'exhaust_status_and_curses' }, EXH()],
    upgrade: { effects: [{ op: 'exhaust_status_and_curses' }, DR(1), EXH()] },
  },
  {
    id: 'alchemy_blade', zh: '药刃', en: 'Poisoned Blade',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [D(10), ST('poison', 2)], upgrade: { effects: [D(13), ST('poison', 3)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_extract', zh: '提取', en: 'Extract',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'remove_one_debuff' }, HEAL(3), DR(1)],
    zh_desc: '移除自身 1 个减益，回复 3 点生命，抽 1 张牌。',
    en_desc: 'Remove 1 debuff, heal 3 HP, draw 1 card.',
    upgrade: {
      effects: [{ op: 'remove_all_debuffs' }, HEAL(5), DR(1)],
      zh_desc: '移除自身全部减益，回复 5 点生命，抽 1 张牌。',
      en_desc: 'Remove all debuffs, heal 5 HP, draw 1 card.',
    },
  },
  {
    id: 'alchemy_plague', zh: '瘟疫', en: 'Plague',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [ST('poison', 4, 'all_enemies')], upgrade: { effects: [ST('poison', 6, 'all_enemies')] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_transfer', zh: '毒引', en: 'Venom Draw',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'single_enemy',
    effects: [{ op: 'transfer_poison', amount: 4 }],
    upgrade: { effects: [{ op: 'transfer_poison', amount: 6 }] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_foundation', zh: '固本', en: 'Firm Foundation',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(8), HEAL(5)], upgrade: { effects: [B(11), HEAL(7)] },
  },

  // ═══════════════ 通用 · 传说（5）═══════════════
  {
    id: 'alchemy_devour', zh: '万毒噬心', en: 'Devouring Venom',
    type: 'attack', rarity: 'rare', cost: 3, target: 'single_enemy',
    effects: [D(6), ST('poison', 6)], upgrade: { effects: [D(9), ST('poison', 9)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_inferno', zh: '焚天', en: 'Heaven Fire',
    type: 'attack', rarity: 'rare', cost: 3, target: 'all_enemies',
    effects: [D(8, 'all_enemies'), ST('burn', 3, 'all_enemies')],
    upgrade: { effects: [D(11, 'all_enemies'), ST('burn', 4, 'all_enemies')] },
    tags: ['aoe', 'debuff'],
  },
  {
    id: 'alchemy_revive', zh: '九转还魂丹', en: 'Nine-Turn Reviving Pill',
    type: 'skill', rarity: 'rare', cost: 2, target: 'self',
    effects: [HEAL(20), EXH()], upgrade: { effects: [HEAL(28), EXH()] },
  },
  {
    id: 'alchemy_ageless', zh: '不老丹', en: 'Ageless Pill',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('regen_per_turn', 3, 'self')], upgrade: { effects: [ST('regen_per_turn', 4, 'self')] },
    tags: ['heal'],
  },
  {
    id: 'alchemy_toxinbody', zh: '毒体', en: 'Toxic Body',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('poison_death_spread', 1, 'self')], upgrade: { effects: [ST('poison_death_spread', 2, 'self')] },
    tags: ['debuff'],
  },

  // ═══════════════ 特色 · 毒爆流（6）═══════════════
  {
    id: 'alchemy_fang', zh: '毒牙', en: 'Venom Fang',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(4), ST('poison', 2)], upgrade: { effects: [D(6), ST('poison', 3)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_corrode', zh: '腐蚀', en: 'Corrode',
    type: 'skill', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [ST('poison', 2), DR(1)], upgrade: { effects: [ST('poison', 3), DR(1)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_detonate', zh: '助毒', en: 'Detonate Venom',
    type: 'skill', rarity: 'uncommon', cost: 3, target: 'single_enemy',
    keywords: ['exhaust'],
    effects: [{ op: 'detonate_poison', target: 'target' }],
    upgrade: { effects: [{ op: 'detonate_poison', target: 'target' }, DR(1)] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_miasma', zh: '瘴气', en: 'Miasma',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('poison_on_turn_start', 1, 'self')], upgrade: { effects: [ST('poison_on_turn_start', 2, 'self')] },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_deathcloud', zh: '死亡之云', en: 'Cloud of Death',
    type: 'skill', rarity: 'rare', cost: 3, target: 'all_enemies',
    effects: [ST('poison', 3, 'all_enemies'), ST('burn', 5, 'all_enemies')],
    upgrade: { effects: [ST('poison', 4, 'all_enemies'), ST('burn', 6, 'all_enemies')] },
    tags: ['aoe', 'debuff'],
  },
  {
    id: 'alchemy_endless', zh: '无尽丹', en: 'Endless Pill',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('dot_on_turn_start', 1, 'self')], upgrade: { cost: 3 },
    tags: ['debuff'],
  },

  // ═══════════════ 特色 · 大丹流（6）═══════════════
  {
    id: 'alchemy_tonic', zh: '补气丹', en: 'Qi Tonic',
    type: 'skill', rarity: 'common', cost: 0, target: 'self',
    effects: [HEAL(3), DR(1)], upgrade: { effects: [HEAL(5), DR(1)] },
  },
  {
    id: 'alchemy_dregs', zh: '药渣', en: 'Medicine Dregs',
    type: 'skill', rarity: 'common', cost: 0, target: 'self',
    effects: [B(10), EXH()], upgrade: { effects: [B(13), EXH()] },
  },
  {
    id: 'alchemy_borrowfire', zh: '借火', en: 'Borrow Fire',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [{ op: 'exhaust_hand_deal_damage', damage_per_card: 14, target: 'all_enemies' }],
    upgrade: { effects: [{ op: 'exhaust_hand_deal_damage', damage_per_card: 18, target: 'all_enemies' }] },
  },
  {
    id: 'alchemy_recover', zh: '回天', en: 'Turn the Tide',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [COND({ type: 'self_hp_below_pct', value: 50 }, [HEAL(13), B(6)], [HEAL(8), B(5)])],
    upgrade: { effects: [COND({ type: 'self_hp_below_pct', value: 50 }, [HEAL(17), B(8)], [HEAL(11), B(7)])] },
    tags: ['heal'],
  },
  {
    id: 'alchemy_canon', zh: '药王真经', en: 'Pill King Canon',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('heal_bonus', 2, 'self')],
    zh_desc: '所有治疗额外 +2，且每次回血对随机敌人造成等量伤害。',
    en_desc: 'Your healing increases by 2, and whenever you heal deal equal damage to a random enemy.',
    upgrade: {
      effects: [ST('heal_bonus', 3, 'self')],
      zh_desc: '所有治疗额外 +3，且每次回血对随机敌人造成等量伤害。',
      en_desc: 'Your healing increases by 3, and whenever you heal deal equal damage to a random enemy.',
    },
    tags: ['heal'],
  },
  {
    id: 'alchemy_furnace', zh: '丹霞炉', en: 'Pill Furnace',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('dot_amp', 50, 'self')], upgrade: { effects: [ST('dot_amp', 75, 'self')] },
    tags: ['debuff'],
  },

  // ═══════════════ 特色 · 丹火流（6）═══════════════
  {
    id: 'alchemy_fire_spark', zh: '火引', en: 'Kindle Spark',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(5), ST('burn', 2)],
    zh_desc: '造成 5 点伤害，施加 2 层灼烧。',
    en_desc: 'Deal 5 damage. Apply 2 Burn.',
    upgrade: {
      effects: [D(7), ST('burn', 3)],
      zh_desc: '造成 7 点伤害，施加 3 层灼烧。',
      en_desc: 'Deal 7 damage. Apply 3 Burn.',
    },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_fire_flare', zh: '炙炉', en: 'Blazing Crucible',
    type: 'skill', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [ST('burn', 2), B(3)],
    zh_desc: '获得 3 点格挡，对目标施加 2 层灼烧。',
    en_desc: 'Gain 3 Block. Apply 2 Burn.',
    upgrade: {
      effects: [ST('burn', 3), B(5)],
      zh_desc: '获得 5 点格挡，对目标施加 3 层灼烧。',
      en_desc: 'Gain 5 Block. Apply 3 Burn.',
    },
    tags: ['debuff', 'defense'],
  },
  {
    id: 'alchemy_fire_blast', zh: '爆燃术', en: 'Deflagration',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [ST('burn', 1, 'all_enemies'), { op: 'trigger_dot_once', kind: 'burn', times: 1 }, EXH()],
    keywords: ['exhaust'],
    zh_desc: '对所有敌人施加 1 层灼烧，并立刻触发所有敌人身上的灼烧伤害 1 次。消耗。',
    en_desc: 'Apply 1 Burn to ALL enemies and trigger Burn damage once. Exhaust.',
    upgrade: {
      effects: [ST('burn', 2, 'all_enemies'), { op: 'trigger_dot_once', kind: 'burn', times: 1 }, EXH()],
      zh_desc: '对所有敌人施加 2 层灼烧，并立刻触发所有敌人身上的灼烧伤害 1 次。消耗。',
      en_desc: 'Apply 2 Burn to ALL enemies and trigger Burn damage once. Exhaust.',
    },
    tags: ['debuff', 'aoe', 'exhaust'],
  },
  {
    id: 'alchemy_fire_blaze', zh: '炎龙吐息', en: 'Flame Dragon Breath',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'has_status', status_id: 'burn', min_stacks: 1 }, [D(13), ST('burn', 2)], [D(8), ST('burn', 2)])],
    zh_desc: '施加 2 层灼烧并造成 8 点伤害；若目标已有灼烧，改为造成 13 点伤害。',
    en_desc: 'Apply 2 Burn and deal 8 damage (13 if target already has Burn).',
    upgrade: {
      effects: [COND({ type: 'has_status', status_id: 'burn', min_stacks: 1 }, [D(17), ST('burn', 2)], [D(11), ST('burn', 2)])],
      zh_desc: '施加 2 层灼烧并造成 11 点伤害；若目标已有灼烧，改为造成 17 点伤害。',
      en_desc: 'Apply 2 Burn and deal 11 damage (17 if target already has Burn).',
    },
    tags: ['debuff'],
  },
  {
    id: 'alchemy_fire_samadhi', zh: '三昧真火', en: 'Samadhi True Fire',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('burn_no_decay', 1, 'self'), ST('burn_amp', 1, 'self')],
    zh_desc: '敌人身上的灼烧不再衰减，且每层灼烧伤害 +1。',
    en_desc: 'Enemy Burn no longer decays at end of turn, and deals +1 damage.',
    upgrade: {
      effects: [ST('burn_no_decay', 1, 'self'), ST('burn_amp', 2, 'self')],
      zh_desc: '敌人身上的灼烧不再衰减，且每层灼烧伤害 +2。',
      en_desc: 'Enemy Burn no longer decays at end of turn, and deals +2 damage.',
    },
    tags: ['debuff', 'scaling'],
  },
  {
    id: 'alchemy_fire_nova', zh: '业火红莲', en: 'Karma Fire Lotus',
    type: 'skill', rarity: 'rare', cost: 4, target: 'all_enemies',
    effects: [ST('burn', 3, 'all_enemies'), { op: 'trigger_dot_once', kind: 'burn', times: 1 }, EXH()],
    keywords: ['exhaust'],
    zh_desc: '对所有敌人施加 3 层灼烧，并立刻触发所有敌人身上的灼烧伤害 1 次。消耗。',
    en_desc: 'Apply 3 Burn to ALL enemies and trigger Burn damage once. Exhaust.',
    upgrade: {
      effects: [ST('burn', 4, 'all_enemies'), { op: 'trigger_dot_once', kind: 'burn', times: 2 }, EXH()],
      zh_desc: '对所有敌人施加 4 层灼烧，并立刻触发所有敌人身上的灼烧伤害 2 次。消耗。',
      en_desc: 'Apply 4 Burn to ALL enemies and trigger Burn damage 2 times. Exhaust.',
    },
    tags: ['debuff', 'aoe', 'finisher', 'exhaust'],
  },

  // ═══════════════ 特色 · 炼渣流（6）═══════════════
  {
    id: 'alchemy_slag_refine', zh: '化渣', en: 'Refine Dregs',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(6), { op: 'exhaust', target: 'hand', count: 1 }, DR(1)],
    zh_desc: '获得 6 点格挡，抽 1 张牌，消耗 1 张手牌。',
    en_desc: 'Gain 6 Block and draw 1 card. Exhaust 1 card in hand.',
    upgrade: {
      effects: [B(9), { op: 'exhaust', target: 'hand', count: 1 }, DR(1)],
      zh_desc: '获得 9 点格挡，抽 1 张牌，消耗 1 张手牌。',
      en_desc: 'Gain 9 Block and draw 1 card. Exhaust 1 card in hand.',
    },
    tags: ['exhaust', 'defense'],
  },
  {
    id: 'alchemy_slag_spark', zh: '炉渣飞溅', en: 'Slag Splash',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [D(7), { op: 'exhaust', target: 'hand', count: 1 }, ST('poison', 2)],
    zh_desc: '造成 7 点伤害并施加 2 层中毒，消耗 1 张手牌。',
    en_desc: 'Deal 7 damage and apply 2 Poison. Exhaust 1 card in hand.',
    upgrade: {
      effects: [D(10), { op: 'exhaust', target: 'hand', count: 1 }, ST('poison', 3)],
      zh_desc: '造成 10 点伤害并施加 3 层中毒，消耗 1 张手牌。',
      en_desc: 'Deal 10 damage and apply 3 Poison. Exhaust 1 card in hand.',
    },
    tags: ['exhaust'],
  },
  {
    id: 'alchemy_slag_armor', zh: '残丹护体', en: 'Dreg Shield',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('exhaust_block', 4, 'self')],
    zh_desc: '每当你消耗 1 张牌时，获得 4 点格挡。',
    en_desc: 'Whenever you Exhaust a card, gain 4 Block.',
    upgrade: {
      effects: [ST('exhaust_block', 6, 'self')],
      zh_desc: '每当你消耗 1 张牌时，获得 6 点格挡。',
      en_desc: 'Whenever you Exhaust a card, gain 6 Block.',
    },
    tags: ['exhaust', 'scaling'],
  },
  {
    id: 'alchemy_slag_reclaim', zh: '回炉重炼', en: 'Reforge Pill',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'reclaim', count: 1 }, B(5), EXH()],
    keywords: ['exhaust'],
    zh_desc: '获得 5 点格挡，从消耗堆取回 1 张牌加入手牌。消耗。',
    en_desc: 'Gain 5 Block. Return 1 card from your Exhaust pile to hand. Exhaust.',
    upgrade: { cost: 0 },
    tags: ['exhaust', 'reclaim'],
  },
  {
    id: 'alchemy_slag_fire', zh: '薪火熔炉', en: 'Kindling Furnace',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('exhaust_burn', 2, 'self'), ST('exhaust_energy', 1, 'self')],
    zh_desc: '每消耗 1 张牌，对所有敌人施加 2 层灼烧并回 1 点能量（每回合最多 2 点）。',
    en_desc: 'Whenever you Exhaust a card, apply 2 Burn to ALL enemies and gain 1 Energy (max 2/turn).',
    upgrade: {
      effects: [ST('exhaust_burn', 3, 'self'), ST('exhaust_energy', 1, 'self')],
      zh_desc: '每消耗 1 张牌，对所有敌人施加 3 层灼烧并回 1 点能量（每回合最多 2 点）。',
      en_desc: 'Whenever you Exhaust a card, apply 3 Burn to ALL enemies and gain 1 Energy (max 2/turn).',
    },
    tags: ['exhaust', 'scaling'],
  },
  {
    id: 'alchemy_slag_purify', zh: '百炼成丹', en: 'Hundred-Refined Elixir',
    type: 'skill', rarity: 'rare', cost: 3, target: 'self',
    effects: [{ op: 'exhaust_status_and_curses' }, HEAL(5), B(8), DR(2), EXH()],
    keywords: ['exhaust'],
    zh_desc: '消耗手中所有状态与诅咒牌，回复 5 点生命，获得 8 点格挡并抽 2 张牌。消耗。',
    en_desc: 'Exhaust all Status/Curse cards in hand. Heal 5 HP, gain 8 Block, draw 2. Exhaust.',
    upgrade: {
      effects: [{ op: 'exhaust_status_and_curses' }, HEAL(8), B(11), DR(2), EXH()],
      zh_desc: '消耗手中所有状态与诅咒牌，回复 8 点生命，获得 11 点格挡并抽 2 张牌。消耗。',
      en_desc: 'Exhaust all Status/Curse cards in hand. Heal 8 HP, gain 11 Block, draw 2. Exhaust.',
    },
    tags: ['exhaust', 'heal'],
  },

  // ═══════════════ 特色 · 金丹流（6）═══════════════
  {
    id: 'alchemy_elixir_brew', zh: '凝丹术', en: 'Condense Elixir',
    type: 'skill', rarity: 'common', cost: 2, target: 'self',
    effects: [B(4), { op: 'grant_potion_battle' }, EXH()],
    keywords: ['exhaust'],
    zh_desc: '获得 4 点格挡并随机获得 1 瓶药水。消耗。',
    en_desc: 'Gain 4 Block and 1 random potion in combat. Exhaust.',
    upgrade: {
      effects: [B(7), { op: 'grant_potion_battle' }, EXH()],
      zh_desc: '获得 7 点格挡并随机获得 1 瓶药水。消耗。',
      en_desc: 'Gain 7 Block and 1 random potion in combat. Exhaust.',
    },
    tags: ['potion'],
  },
  {
    id: 'alchemy_elixir_ward', zh: '药囊护身', en: 'Pouch Ward',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [{ op: 'bonus_per_potion', mode: 'block', base: 4, per_potion: 2 }],
    zh_desc: '获得 4 点格挡；每持有 1 瓶药水额外获得 2 点格挡。',
    en_desc: 'Gain 4 Block (+2 per potion held).',
    upgrade: {
      effects: [{ op: 'bonus_per_potion', mode: 'block', base: 6, per_potion: 3 }],
      zh_desc: '获得 6 点格挡；每持有 1 瓶药水额外获得 3 点格挡。',
      en_desc: 'Gain 6 Block (+3 per potion held).',
    },
    tags: ['potion', 'defense'],
  },
  {
    id: 'alchemy_elixir_strike', zh: '丹气斩', en: 'Elixir Strike',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [{ op: 'bonus_per_potion', mode: 'damage', base: 7, per_potion: 3, target: 'target' }, ST('poison', 2)],
    zh_desc: '造成 7 点伤害（每持有 1 瓶药水额外 +3），并施加 2 层中毒。',
    en_desc: 'Deal 7 damage (+3 per potion held) and apply 2 Poison.',
    upgrade: {
      effects: [{ op: 'bonus_per_potion', mode: 'damage', base: 10, per_potion: 4, target: 'target' }, ST('poison', 3)],
      zh_desc: '造成 10 点伤害（每持有 1 瓶药水额外 +4），并施加 3 层中毒。',
      en_desc: 'Deal 10 damage (+4 per potion held) and apply 3 Poison.',
    },
    tags: ['potion'],
  },
  {
    id: 'alchemy_elixir_purity', zh: '洗髓丹', en: 'Marrow-Cleansing Pill',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'cleanse', target: 'self' }, HEAL(5), DR(1), EXH()],
    keywords: ['exhaust'],
    zh_desc: '移除自身所有减益状态，回复 5 点生命并抽 1 张牌。消耗。',
    en_desc: 'Remove ALL debuffs from yourself, heal 5 HP, and draw 1 card. Exhaust.',
    upgrade: {
      effects: [{ op: 'cleanse', target: 'self' }, HEAL(7), DR(2), EXH()],
      zh_desc: '移除自身所有减益状态，回复 7 点生命并抽 2 张牌。消耗。',
      en_desc: 'Remove ALL debuffs from yourself, heal 7 HP, and draw 2 cards. Exhaust.',
    },
    tags: ['heal', 'cleanse', 'exhaust'],
  },
  {
    id: 'alchemy_elixir_golden', zh: '九转金丹', en: 'Nine-Turn Golden Pill',
    type: 'skill', rarity: 'rare', cost: 3, target: 'self',
    effects: [{ op: 'max_hp', amount: 3 }, HEAL(7), { op: 'grant_potion_battle' }, EXH()],
    keywords: ['exhaust'],
    zh_desc: '最大生命 +3，回复 7 点生命，并随机获得 1 瓶药水。消耗。',
    en_desc: 'Gain 3 Max HP, heal 7 HP, and gain 1 random potion. Exhaust.',
    upgrade: {
      effects: [{ op: 'max_hp', amount: 4 }, HEAL(10), { op: 'grant_potion_battle' }, EXH()],
      zh_desc: '最大生命 +4，回复 10 点生命，并随机获得 1 瓶药水。消耗。',
      en_desc: 'Gain 4 Max HP, heal 10 HP, and gain 1 random potion. Exhaust.',
    },
    tags: ['heal', 'potion'],
  },
  {
    id: 'alchemy_elixir_domain', zh: '丹道宗师', en: 'Grand Alchemist',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('dot_on_turn_start', 1, 'self'), ST('regen_per_turn', 2, 'self')],
    zh_desc: '每回合开始时回复 2 点生命，并对所有敌人施加 1 层中毒与 1 层灼烧。',
    en_desc: 'At the start of each turn, heal 2 HP and apply 1 Poison & 1 Burn to ALL enemies.',
    upgrade: {
      effects: [ST('dot_on_turn_start', 2, 'self'), ST('regen_per_turn', 2, 'self')],
      zh_desc: '每回合开始时回复 2 点生命，并对所有敌人施加 2 层中毒与 2 层灼烧。',
      en_desc: 'At the start of each turn, heal 2 HP and apply 2 Poison & 2 Burn to ALL enemies.',
    },
    tags: ['scaling', 'heal'],
  },
];
