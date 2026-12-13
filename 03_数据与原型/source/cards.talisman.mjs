// 符修卡池源表 —— 2026-10-22 按 03_数据与原型/设定.md 重做（53 张）
// 结构：起始 3 张（不进奖励）· 通用 20 张（普通 6 / 稀有 9 / 传说 5）· 特色 30 张（5 流派 × 6 张）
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

  // ═══════════════ 特色 · 御灵流（6，仅强化/调度随从卡，绝不造随从）═══════════════
  {
    id: 'talisman_spirit_order', zh: '御灵令', en: 'Spirit Command',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [COND({ type: 'has_minion' }, [{ op: 'buff_minion', mode: 'random', atk: 2, hp: 2 }, B(4)], [B(7)])],
    zh_desc: '若场上有随从，使 1 个随机随从 +2/+2 并获得 4 点格挡；否则获得 7 点格挡。',
    en_desc: 'If you control a minion, give 1 random minion +2/+2 and gain 4 Block; else gain 7 Block.',
    upgrade: {
      effects: [COND({ type: 'has_minion' }, [{ op: 'buff_minion', mode: 'random', atk: 3, hp: 3 }, B(5)], [B(10)])],
      zh_desc: '若场上有随从，使 1 个随机随从 +3/+3 并获得 5 点格挡；否则获得 10 点格挡。',
      en_desc: 'If you control a minion, give 1 random minion +3/+3 and gain 5 Block; else gain 10 Block.',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_spirit_call', zh: '引灵咒', en: 'Summoner Chant',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [{ op: 'reduce_minion_hand_cost', draw_minion: true, amount: 2, fallback: [SUM('summon_frost_rune', 1)] }, B(4)],
    zh_desc: '获得 4 点格挡；从抽牌堆或手牌中令 1 张随从牌费用 -2（无随从牌时改为召唤 1 个霜符）。',
    en_desc: 'Gain 4 Block. Draw/pick a Minion card and reduce its cost by 2 (summon a Frost Rune if none).',
    upgrade: {
      effects: [{ op: 'reduce_minion_hand_cost', draw_minion: true, amount: 3, fallback: [SUM('summon_frost_rune', 1)] }, B(6)],
      zh_desc: '获得 6 点格挡；从抽牌堆或手牌中令 1 张随从牌费用 -3（无随从牌时改为召唤 1 个霜符）。',
      en_desc: 'Gain 6 Block. Draw/pick a Minion card and reduce its cost by 3 (summon a Frost Rune if none).',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_spirit_rush', zh: '疾行符', en: 'Haste Talisman',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [{ op: 'ready_minion', mode: 'all' }, { op: 'buff_minion', mode: 'all', atk: 2, hp: 0 }, DR(1)],
    zh_desc: '抽 1 张牌；使所有场上随从本回合可立刻攻击且 +2 攻击。',
    en_desc: 'Draw 1 card. Ready all minions and give them +2 Attack.',
    upgrade: {
      effects: [{ op: 'ready_minion', mode: 'all' }, { op: 'buff_minion', mode: 'all', atk: 3, hp: 0 }, B(4), DR(1)],
      zh_desc: '获得 4 点格挡并抽 1 张牌；使所有场上随从本回合可立刻攻击且 +3 攻击。',
      en_desc: 'Gain 4 Block and draw 1 card. Ready all minions and give them +3 Attack.',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_spirit_shield', zh: '灵甲护主', en: 'Spirit Aegis',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [{ op: 'block_per_distinct_summon', amount: 6, bonus: 4 }, { op: 'heal_summons', amount: 4 }],
    zh_desc: '获得 6 点格挡，场上每有 1 种不同单位（符或随从）额外 +4 点格挡，并回复所有随从 4 点生命。',
    en_desc: 'Gain 6 Block (+4 per distinct summon/rune) and heal all minions for 4 HP.',
    upgrade: {
      effects: [{ op: 'block_per_distinct_summon', amount: 8, bonus: 5 }, { op: 'heal_summons', amount: 6 }],
      zh_desc: '获得 8 点格挡，场上每有 1 种不同单位（符或随从）额外 +5 点格挡，并回复所有随从 6 点生命。',
      en_desc: 'Gain 8 Block (+5 per distinct summon/rune) and heal all minions for 6 HP.',
    },
    tags: ['summon_synergy', 'defense'],
  },
  {
    id: 'talisman_spirit_march', zh: '万灵齐征', en: 'Unified Volley',
    type: 'skill', rarity: 'rare', cost: 3, target: 'self',
    effects: [{ op: 'buff_all_summons', atk: 2, hp: 2 }, { op: 'command_minions_attack', bonus_atk: 0, fallback: [SUM('summon_thunder_seal', 1), B(10)] }],
    zh_desc: '场上所有单位 +2/+2，并号令所有随从立刻对随机敌人齐攻 1 次（无随从时改为召唤 1 个雷符并获得 10 点格挡）。',
    en_desc: 'Give all summons +2/+2 and command minions to strike random enemies (summon Thunder Seal + 10 Block if none).',
    upgrade: {
      effects: [{ op: 'buff_all_summons', atk: 3, hp: 3 }, { op: 'command_minions_attack', bonus_atk: 2, fallback: [SUM('summon_thunder_seal', 1), B(14)] }],
      zh_desc: '场上所有单位 +3/+3，并号令所有随从额外 +2 攻齐攻 1 次（无随从时改为召唤 1 个雷符并获得 14 点格挡）。',
      en_desc: 'Give all summons +3/+3 and command minions to strike with +2 ATK (Thunder Seal + 14 Block if none).',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_spirit_ascend', zh: '仙灵共契', en: 'Celestial Pact',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('summon_swift', 4, 'self'), { op: 'buff_all_summons', atk: 1, hp: 2, grant_keywords: ['lifesteal'] }],
    zh_desc: '你的符与随从首次攻击额外 +4 伤，且当前场上随从获得 +1/+2 与「吸血」。',
    en_desc: 'Your summons deal +4 damage on their first hit each turn; current units gain +1/+2 and Lifesteal.',
    upgrade: { cost: 2 },
    tags: ['summon_synergy', 'scaling'],
  },

  // ═══════════════ 特色 · 雷劫流（6）═══════════════
  {
    id: 'talisman_thunder_spark', zh: '引雷咒', en: 'Spark Invocation',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [D(6), SUM('summon_thunder_seal', 1)],
    zh_desc: '造成 6 点伤害，并召唤 1 个「雷符」。',
    en_desc: 'Deal 6 damage and summon a Thunder Seal.',
    upgrade: {
      effects: [D(9), SUM('summon_thunder_seal', 1)],
      zh_desc: '造成 9 点伤害，并召唤 1 个「雷符」。',
      en_desc: 'Deal 9 damage and summon a Thunder Seal.',
    },
    tags: ['summon'],
  },
  {
    id: 'talisman_thunder_hasten', zh: '急雷令', en: 'Urgent Thunder Order',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [{ op: 'hasten_charge', amount: 1 }, B(6), COND({ type: 'has_minion' }, [{ op: 'buff_minion', mode: 'all', atk: 1, hp: 1 }], [])],
    zh_desc: '所有蓄能符倒计时减少 1 回合并获得 6 点格挡；若场上有随从，使所有随从 +1/+1。',
    en_desc: 'Hasten charging runes by 1 turn and gain 6 Block. If you control minions, give them +1/+1.',
    upgrade: {
      effects: [{ op: 'hasten_charge', amount: 1 }, B(8), COND({ type: 'has_minion' }, [{ op: 'buff_minion', mode: 'all', atk: 2, hp: 2 }], [])],
      zh_desc: '所有蓄能符倒计时减少 1 回合并获得 8 点格挡；若场上有随从，使所有随从 +2/+2。',
      en_desc: 'Hasten charging runes by 1 turn and gain 8 Block. If you control minions, give them +2/+2.',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_thunder_chain', zh: '连环劫雷', en: 'Chain Tribulation',
    type: 'attack', rarity: 'uncommon', cost: 2, target: 'all_enemies',
    effects: [D(10, 'all_enemies'), { op: 'hasten_charge', amount: 1 }, ST('vulnerable', 1, 'all_enemies')],
    zh_desc: '对所有敌人造成 10 点伤害并施加 1 层易伤，且所有蓄能符倒计时减少 1 回合。',
    en_desc: 'Deal 10 damage and apply 1 Vulnerable to ALL enemies. Hasten charging runes by 1 turn.',
    upgrade: {
      effects: [D(14, 'all_enemies'), { op: 'hasten_charge', amount: 1 }, ST('vulnerable', 2, 'all_enemies')],
      zh_desc: '对所有敌人造成 14 点伤害并施加 2 层易伤，且所有蓄能符倒计时减少 1 回合。',
      en_desc: 'Deal 14 damage and apply 2 Vulnerable to ALL enemies. Hasten charging runes by 1 turn.',
    },
    tags: ['aoe'],
  },
  {
    id: 'talisman_thunder_strike', zh: '天雷破', en: 'Skybolt Burst',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [{ op: 'trigger_all_runes' }, COND({ type: 'has_minion' }, [{ op: 'heal_summons', amount: 4 }, B(5)], [B(7)])],
    zh_desc: '立刻触发所有场上符的效果；若场上有随从，回复所有随从 4 点生命并获得 5 点格挡（否则获得 7 点格挡）。',
    en_desc: 'Trigger ALL active runes. If you control minions, heal them 4 HP and gain 5 Block (else 7 Block).',
    upgrade: {
      effects: [{ op: 'trigger_all_runes' }, COND({ type: 'has_minion' }, [{ op: 'heal_summons', amount: 6 }, B(8)], [B(10)])],
      zh_desc: '立刻触发所有场上符的效果；若场上有随从，回复所有随从 6 点生命并获得 8 点格挡（否则获得 10 点格挡）。',
      en_desc: 'Trigger ALL active runes. If you control minions, heal them 6 HP and gain 8 Block (else 10 Block).',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_thunder_tribulation', zh: '天劫引', en: 'Tribulation Conduit',
    type: 'power', rarity: 'rare', cost: 3, target: 'self',
    effects: [ST('thunder_amp', 12, 'self')],
    zh_desc: '每当蓄能符引爆时，额外对所有敌人造成 12 点伤害。',
    en_desc: 'Whenever a charging Rune detonates, deal 12 extra damage to ALL enemies.',
    upgrade: {
      effects: [ST('thunder_amp', 16, 'self')],
      zh_desc: '每当蓄能符引爆时，额外对所有敌人造成 16 点伤害。',
      en_desc: 'Whenever a charging Rune detonates, deal 16 extra damage to ALL enemies.',
    },
    tags: ['summon_synergy', 'scaling'],
  },
  {
    id: 'talisman_thunder_heaven', zh: '九霄神雷', en: 'Nine-Heavens Thunder',
    type: 'attack', rarity: 'rare', cost: 4, target: 'all_enemies',
    effects: [SUM('summon_thunder_seal', 1), { op: 'hasten_charge', amount: 2 }, { op: 'trigger_all_runes' }],
    zh_desc: '召唤 1 个「雷符」，使蓄能符倒计时减少 2 回合，并立刻触发所有场上符的效果。',
    en_desc: 'Summon a Thunder Seal, hasten charging runes by 2 turns, and trigger ALL active runes.',
    upgrade: { cost: 3 },
    tags: ['aoe', 'finisher'],
  },

  // ═══════════════ 特色 · 阵法流（6）═══════════════
  {
    id: 'talisman_array_step', zh: '踏罡步斗', en: 'Ritual Footwork',
    type: 'skill', rarity: 'common', cost: 1, target: 'self',
    effects: [B(5), DR(1), { op: 'discard', target: 'hand', count: 1 }],
    zh_desc: '获得 5 点格挡，抽 1 张牌，弃 1 张牌。',
    en_desc: 'Gain 5 Block. Draw 1 card, then discard 1 card.',
    upgrade: {
      effects: [B(7), DR(2), { op: 'discard', target: 'hand', count: 1 }],
      zh_desc: '获得 7 点格挡，抽 2 张牌，弃 1 张牌。',
      en_desc: 'Gain 7 Block. Draw 2 cards, then discard 1 card.',
    },
    tags: ['defense'],
  },
  {
    id: 'talisman_array_bolt', zh: '聚阵破邪', en: 'Formation Strike',
    type: 'attack', rarity: 'common', cost: 2, target: 'single_enemy',
    effects: [{ op: 'damage_per_distinct_summon', amount: 5, bonus: 3, target: 'target' }],
    zh_desc: '造成 5 点伤害，场上每有 1 种不同单位（符或随从）额外造成 3 点伤害。',
    en_desc: 'Deal 5 damage (+3 per distinct rune/minion on board).',
    upgrade: {
      effects: [{ op: 'damage_per_distinct_summon', amount: 7, bonus: 4, target: 'target' }],
      zh_desc: '造成 7 点伤害，场上每有 1 种不同单位（符或随从）额外造成 4 点伤害。',
      en_desc: 'Deal 7 damage (+4 per distinct rune/minion on board).',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_array_shield', zh: '八卦玄阵', en: 'Eight-Trigram Array',
    type: 'skill', rarity: 'uncommon', cost: 2, target: 'self',
    effects: [{ op: 'block_per_distinct_summon', amount: 6, bonus: 3 }, COND({ type: 'distinct_rune_kinds', min: 2 }, [DR(1)], [])],
    zh_desc: '获得 6 点格挡（每种不同单位额外 +3 格挡）；若场上有至少 2 种不同的符，抽 1 张牌。',
    en_desc: 'Gain 6 Block (+3 per distinct unit). Draw 1 card if you have 2+ distinct Runes.',
    upgrade: {
      effects: [{ op: 'block_per_distinct_summon', amount: 8, bonus: 4 }, COND({ type: 'distinct_rune_kinds', min: 2 }, [DR(1)], [])],
      zh_desc: '获得 8 点格挡（每种不同单位额外 +4 格挡）；若场上有至少 2 种不同的符，抽 1 张牌。',
      en_desc: 'Gain 8 Block (+4 per distinct unit). Draw 1 card if you have 2+ distinct Runes.',
    },
    tags: ['defense', 'summon_synergy'],
  },
  {
    id: 'talisman_array_shift', zh: '移星换斗', en: 'Shifting Constellations',
    type: 'skill', rarity: 'uncommon', cost: 1, target: 'self',
    effects: [DR(2), { op: 'refresh_all_runes' }, { op: 'trigger_rune' }],
    zh_desc: '抽 2 张牌，补满所有符的持续回合数，并随机触发 1 张符的效果。',
    en_desc: 'Draw 2 cards, refresh all Runes duration, and trigger 1 random Rune.',
    upgrade: {
      effects: [DR(3), { op: 'refresh_all_runes' }, { op: 'trigger_rune' }],
      zh_desc: '抽 3 张牌，补满所有符的持续回合数，并随机触发 1 张符的效果。',
      en_desc: 'Draw 3 cards, refresh all Runes duration, and trigger 1 random Rune.',
    },
    tags: ['summon_synergy'],
  },
  {
    id: 'talisman_array_grand', zh: '周天星斗阵', en: 'Celestial Star Array',
    type: 'power', rarity: 'rare', cost: 4, target: 'self',
    effects: [ST('on_summon_aoe', 5, 'self'), ST('summon_limit_up', 1, 'self'), SUM('summon_ward_rune', 1)],
    zh_desc: '召唤上限 +1，召唤 1 个「护符」；此后每召唤 1 个单位对所有敌人造成 5 点伤害。',
    en_desc: 'Summon limit +1, summon a Ward Rune; whenever you summon a unit, deal 5 damage to ALL enemies.',
    upgrade: { cost: 3 },
    tags: ['summon_synergy', 'scaling'],
  },
  {
    id: 'talisman_array_finale', zh: '混元归一阵', en: 'Primordial Convergence',
    type: 'attack', rarity: 'rare', cost: 3, target: 'all_enemies',
    effects: [{ op: 'damage_per_distinct_summon', amount: 10, bonus: 7, target: 'all_enemies' }, { op: 'trigger_all_runes' }],
    zh_desc: '对所有敌人造成 10 点伤害（每种不同单位额外 +7），并立刻触发所有场上符的效果。',
    en_desc: 'Deal 10 damage to ALL enemies (+7 per distinct unit) and trigger ALL active runes.',
    upgrade: {
      effects: [{ op: 'damage_per_distinct_summon', amount: 14, bonus: 9, target: 'all_enemies' }, { op: 'trigger_all_runes' }],
      zh_desc: '对所有敌人造成 14 点伤害（每种不同单位额外 +9），并立刻触发所有场上符的效果。',
      en_desc: 'Deal 14 damage to ALL enemies (+9 per distinct unit) and trigger ALL active runes.',
    },
    tags: ['aoe', 'finisher'],
  },
];
