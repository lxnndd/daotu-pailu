// 符修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（32 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 12 张（召唤流 6 + 伟力归于自己 6）
//
// 符（rune）机制：单独召唤格、没有血量、不可被攻击；每张同名符只存在一个，
// 再次召唤同名符会叠加回合数；符在「敌人回合后、自己回合前」自动触发。

const D = (amount, target = 'target', extra = {}) => ({ op: 'damage', amount, target, ...extra });
const B = (amount, extra = {}) => ({ op: 'block', amount, target: 'self', ...extra });
const ST = (status, stacks, target = 'target') => ({ op: 'apply_status', status, stacks, target });
const DR = (count) => ({ op: 'draw', count });
const EN = (amount) => ({ op: 'gain_energy', amount });
const HEAL = (amount) => ({ op: 'heal', amount, target: 'self' });
const EXH = () => ({ op: 'exhaust', target: 'self' });
const COND = (cond, thenE, elseE) => ({ op: 'conditional', if: cond, then: thenE, else: elseE });
const SUM = (unit, count = 1) => ({ op: 'summon', unit, count });
const HAS_SUMMON = { type: 'summon_count', min: 1 };
const NO_SUMMON = { type: 'summon_count', min: 0, max: 0 };
const LOSE = (amount) => ({ op: 'lose_hp', amount, target: 'self', ignore_block: true });

export const talismanCards = [
  // ═══════════════ 起始卡（3 种，不进奖励）═══════════════
  {
    id: 'talisman_strike', zh: '符击', en: 'Talisman Strike',
    type: 'attack', rarity: 'basic', cost: 1, target: 'single_enemy',
    effects: [D(6)], upgrade: { effects: [D(9)] }, tags: ['strike'],
  },
  {
    id: 'talisman_ward', zh: '凝符', en: 'Talisman Ward',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [B(5)], upgrade: { effects: [B(8)] },
  },
  {
    id: 'talisman_call', zh: '召符', en: 'Call Talisman',
    type: 'skill', rarity: 'basic', cost: 1, target: 'self',
    effects: [{ op: 'refresh_rune' }, { op: 'trigger_rune' }, B(4)],
    upgrade: { effects: [{ op: 'refresh_rune' }, { op: 'trigger_rune' }, B(7)] },
    tags: ['rune'],
  },

  // ═══════════════ 通用 · 普通（6）═══════════════
  {
    id: 'talisman_return', zh: '归符', en: 'Returning Talisman',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [DR(2), { op: 'discard', count: 1, mode: 'choose' }],
    upgrade: { effects: [DR(3), { op: 'discard', count: 1, mode: 'choose' }] },
  },
  {
    id: 'talisman_wall', zh: '符壁', en: 'Talisman Wall',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(8)], upgrade: { effects: [B(11)] },
  },
  {
    id: 'talisman_frost', zh: '霜符', en: 'Frost Rune',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [SUM('summon_frost_rune')], upgrade: { effects: [SUM('summon_frost_rune'), B(4)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_blood', zh: '血符', en: 'Blood Rune',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [SUM('summon_blood_rune'), B(4)], upgrade: { effects: [SUM('summon_blood_rune'), B(6), HEAL(3)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_command', zh: '号令', en: 'Command',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [{ op: 'trigger_rune' }, B(4)], upgrade: { effects: [{ op: 'trigger_rune' }, B(6), DR(1)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_force', zh: '力符', en: 'Force Rune',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [SUM('summon_rune_totem')], upgrade: { effects: [SUM('summon_rune_totem'), B(4)] },
    tags: ['rune'],
  },

  // ═══════════════ 通用 · 稀有（9）═══════════════
  {
    id: 'talisman_haste', zh: '速成符', en: 'Hastening Talisman',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'hasten_charge', amount: 2 }, { op: 'trigger_rune' }],
    upgrade: { effects: [{ op: 'hasten_charge', amount: 3 }, { op: 'trigger_rune' }, DR(1)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_surge', zh: '灵涌', en: 'Spirit Surge',
    type: 'power', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [ST('energy_if_summons', 1, 'self')], upgrade: { cost: 0 },
    tags: ['rune'],
  },
  {
    id: 'talisman_shift', zh: '转符', en: 'Shift Talisman',
    type: 'skill', rarity: 'uncommon', cost: 0, target: 'self',
    effects: [{ op: 'discard', count: 1, mode: 'choose' }, DR(1), EN(1), EXH()],
    upgrade: { effects: [{ op: 'discard', count: 1, mode: 'choose' }, DR(2), EN(1), EXH()] },
  },
  {
    id: 'talisman_guard', zh: '符阵护体', en: 'Warding Array',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [B(15), ST('summon_regen', 2, 'self')],
    upgrade: { effects: [B(20), ST('summon_regen', 3, 'self')] },
  },
  {
    id: 'talisman_resonance', zh: '共鸣', en: 'Resonance',
    type: 'power', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [ST('on_summon_aoe', 5, 'self')], upgrade: { effects: [ST('on_summon_aoe', 8, 'self')] },
    tags: ['rune'],
  },
  {
    id: 'talisman_thunder', zh: '雷符', en: 'Thunder Rune',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [SUM('summon_thunder_seal')], upgrade: { effects: [SUM('summon_thunder_seal'), B(6)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_sacrifice', zh: '献祭', en: 'Sacrifice',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [{ op: 'sacrifice_summon', damage_from_hp: true, target: 'all_enemies' }],
    upgrade: { effects: [{ op: 'sacrifice_summon', damage_from_hp: true, target: 'all_enemies' }, DR(1)] },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_shield', zh: '护符', en: 'Guard Rune',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [SUM('summon_ward_rune')], upgrade: { effects: [SUM('summon_ward_rune'), B(5)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_suicide', zh: '舍身', en: 'Selflessness',
    type: 'power', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [ST('summon_death_aoe', 8, 'self')], upgrade: { effects: [ST('summon_death_aoe', 12, 'self')] },
    tags: ['summon_synergy'],
  },

  // ═══════════════ 通用 · 传说（5）═══════════════
  {
    id: 'talisman_lifelink', zh: '命链', en: 'Life Chain',
    type: 'power', rarity: 'rare', cost: 2, target: 'self',
    effects: [ST('summon_lifesteal', 1, 'self')], upgrade: { cost: 1 },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_eternal', zh: '永符', en: 'Eternal Talisman',
    type: 'power', rarity: 'rare', cost: 2, target: 'self',
    effects: [ST('summon_limit_up', 1, 'self')], upgrade: { effects: [ST('summon_limit_up', 2, 'self')] },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_purify', zh: '净化符', en: 'Purifying Talisman',
    type: 'skill', rarity: 'rare', cost: 2, target: 'self',
    effects: [{ op: 'heal_summons', amount: 5 }, { op: 'refresh_all_runes' }, B(10)],
    upgrade: { effects: [{ op: 'heal_summons', amount: 8 }, { op: 'refresh_all_runes' }, B(14), DR(1)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_immortal', zh: '不朽符', en: 'Immortal Talisman',
    type: 'power', rarity: 'rare', cost: 2, target: 'self',
    effects: [ST('summon_revive', 1, 'self')], upgrade: { cost: 1 },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_ascend', zh: '飞升符', en: 'Ascending Talisman',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('summon_strength_up', 2, 'self')], upgrade: { effects: [ST('summon_strength_up', 3, 'self')] },
    tags: ['summon_synergy'],
  },

  // ═══════════════ 特色 · 召唤流（6）═══════════════
  {
    id: 'talisman_bolt', zh: '灵符弹', en: 'Talisman Bolt',
    type: 'attack', rarity: 'common', cost: 1, target: 'single_enemy',
    effects: [COND(HAS_SUMMON, [D(11)], [D(6)])],
    upgrade: { effects: [COND(HAS_SUMMON, [D(15)], [D(8)])] },
  },
  {
    id: 'talisman_fury', zh: '符怒', en: 'Rune Fury',
    type: 'power', rarity: 'common', cost: 1, target: 'self',
    effects: [ST('rune_damage_bonus', 3, 'self')], upgrade: { effects: [ST('rune_damage_bonus', 5, 'self')] },
    tags: ['rune'],
  },
  {
    id: 'talisman_scribe', zh: '书符', en: 'Scribing Talisman',
    type: 'power', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [ST('draw_if_summons', 1, 'self')], upgrade: { effects: [ST('draw_if_summons', 2, 'self')] },
    tags: ['rune'],
  },
  {
    id: 'talisman_array', zh: '符阵', en: 'Rune Array',
    type: 'skill', rarity: 'uncommon', cost: 3, target: 'self',
    effects: [{ op: 'summon_random', count: 2, kind: 'rune' }],
    upgrade: { effects: [{ op: 'summon_random', count: 3, kind: 'rune' }] },
    tags: ['rune'],
  },
  {
    id: 'talisman_myriad', zh: '万符齐发', en: 'Myriad Talismans',
    type: 'skill', rarity: 'rare', cost: 1, target: 'self',
    effects: [{ op: 'trigger_all_runes' }], upgrade: { effects: [{ op: 'trigger_all_runes' }, DR(1)] },
    tags: ['rune'],
  },
  {
    id: 'talisman_grand', zh: '大衍符阵', en: 'Grand Rune Array',
    type: 'skill', rarity: 'rare', cost: 4, target: 'self',
    effects: [{ op: 'summon_random', count: 4, kind: 'rune' }],
    upgrade: { effects: [{ op: 'summon_random', count: 5, kind: 'rune' }, DR(1)] },
    tags: ['rune'],
  },

  // ═══════════════ 特色 · 伟力归于自己（6）═══════════════
  {
    id: 'talisman_bind', zh: '缚灵', en: 'Bind Spirit',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [COND({ type: 'has_rune' }, [{ op: 'destroy_random_rune' }, B(5), ST('vulnerable', 2, 'all_enemies'), ST('weak', 2, 'all_enemies')], [ST('vulnerable', 1, 'all_enemies'), ST('weak', 1, 'all_enemies')])],
    zh_desc: '引爆 1 个随机符，获得 5 点格挡并对所有敌人施加 2 层易伤与 2 层虚弱（无符时仅施加 1 层）。',
    en_desc: 'Detonate 1 random Rune to gain 5 Block and apply 2 Vulnerable & 2 Weak to ALL enemies (1 stack if no Rune).',
    upgrade: {
      effects: [COND({ type: 'has_rune' }, [{ op: 'destroy_random_rune' }, B(7), ST('vulnerable', 3, 'all_enemies'), ST('weak', 3, 'all_enemies')], [ST('vulnerable', 2, 'all_enemies'), ST('weak', 2, 'all_enemies')])],
      zh_desc: '引爆 1 个随机符，获得 7 点格挡并对所有敌人施加 3 层易伤与 3 层虚弱（无符时仅施加 2 层）。',
      en_desc: 'Detonate 1 random Rune to gain 7 Block and apply 3 Vulnerable & 3 Weak to ALL enemies (2 stacks if no Rune).',
    },
  },
  {
    id: 'talisman_sacrifice_slot', zh: '祭符', en: 'Ritual Talisman',
    type: 'power', rarity: 'common', cost: 1, target: 'self',
    effects: [ST('summon_death_buff', 4, 'self')],
    zh_desc: '每当你的符消散、被引爆或随从阵亡时，获得 1 点力量与 4 点格挡。',
    en_desc: 'Whenever a Rune expires/detonates or a summon dies, gain 1 Strength and 4 Block.',
    upgrade: {
      effects: [ST('summon_death_buff', 6, 'self')],
      zh_desc: '每当你的符消散、被引爆或随从阵亡时，获得 1 点力量与 6 点格挡。',
      en_desc: 'Whenever a Rune expires/detonates or a summon dies, gain 1 Strength and 6 Block.',
    },
  },
  {
    id: 'talisman_blast', zh: '符爆', en: 'Rune Blast',
    type: 'attack', rarity: 'uncommon', cost: 1, target: 'all_enemies',
    effects: [D(13, 'all_enemies'), { op: 'destroy_random_rune' }],
    upgrade: { effects: [D(18, 'all_enemies'), { op: 'destroy_random_rune' }] },
    tags: ['rune'],
  },
  {
    id: 'talisman_bigseal', zh: '巨符', en: 'Giant Talisman',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'single_enemy',
    effects: [COND({ type: 'has_rune' }, [{ op: 'destroy_random_rune' }, D(28)], [D(14)])],
    zh_desc: '引爆 1 个随机符，造成 28 点伤害（无符时改为 14 点）。',
    en_desc: 'Detonate 1 random Rune to deal 28 damage (14 if no Rune).',
    upgrade: {
      effects: [COND({ type: 'has_rune' }, [{ op: 'destroy_random_rune' }, D(36)], [D(18)])],
      zh_desc: '引爆 1 个随机符，造成 36 点伤害（无符时改为 18 点）。',
      en_desc: 'Detonate 1 random Rune to deal 36 damage (18 if no Rune).',
    },
  },
  {
    id: 'talisman_unity', zh: '万法同源', en: 'One Origin',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('summon_kind_bonus', 2, 'self')], upgrade: { effects: [ST('summon_kind_bonus', 3, 'self')] },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_overload', zh: '灵爆', en: 'Spirit Detonation',
    type: 'attack', rarity: 'rare', cost: 2, target: 'all_enemies',
    effects: [{ op: 'damage_per_summon', amount: 10, target: 'all_enemies' }],
    upgrade: { effects: [{ op: 'damage_per_summon', amount: 13, target: 'all_enemies' }] },
    tags: ['summon_synergy'],
  },
];
