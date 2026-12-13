// 丹修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（32 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 12 张（毒爆流 6 + 大丹流 6）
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
];
