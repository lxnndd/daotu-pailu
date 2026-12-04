// 药水表 · 东方修仙 PVE
// ─────────────────────────────────────────────────────────────────────────
// 设计约定（与 source/cards.*.mjs 同构，便于复用描述生成器与效果引擎）：
//   · target：'none'（对自己/无需目标） | 'single_enemy'（需选敌人） | 'all_enemies'
//   · effects 的 target 用 'self' / 'target' / 'all_enemies'，与卡牌完全一致
//   · 描述文本由 tools/build-data.mjs 从 effects 反推生成，不手写，避免"数值改了描述没改"
//   · rarity 用于掉落权重（rules.mjs 的 potions.rarity_weights = 65/25/10）与商店定价
//   · out_of_combat 标记的药水允许在非战斗节点使用（见 rules.mjs 的 potions.usable_out_of_combat）
//
// 数值口径（对齐《杀戮尖塔》药水强度，并按本作"敌人伤害已两轮下调"的现状微调）：
//   · 普通药水 ≈ 0.8 张普通卡的收益（不占费用，这是它相对卡牌的价值）
//   · 罕见药水 ≈ 1.2 张普通卡
//   · 稀有药水 ≈ 1 张稀有卡 + 额外效果
//   · 药水是「一次性保险」，强度刻意低于同稀有度卡牌 —— 它不该成为主要输出手段
// ─────────────────────────────────────────────────────────────────────────

export const potions = [
  // ─────────────── 普通（10 种 · 全部取自《杀戮尖塔 2》官方）───────────────
  {
    id: 'potion_heal_small', zh: '血瓶', en: 'Blood Potion', rarity: 'common', target: 'none',
    out_of_combat: true,
    effects: [{ op: 'heal_pct_max', pct: 20 }],
  },
  {
    id: 'potion_strength', zh: '力量药水', en: 'Strength Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'apply_status', status: 'strength', stacks: 2, target: 'self' }],
  },
  {
    id: 'potion_dexterity', zh: '敏捷药水', en: 'Dexterity Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'apply_status', status: 'dexterity', stacks: 2, target: 'self' }],
  },
  {
    id: 'potion_block', zh: '格挡药水', en: 'Block Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'block', amount: 12, target: 'self' }],
  },
  {
    id: 'potion_energy', zh: '能量药水', en: 'Energy Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'gain_energy', amount: 2 }],
  },
  {
    id: 'potion_draw', zh: '迅捷药水', en: 'Swift Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'draw', count: 3 }],
  },
  {
    id: 'potion_fire', zh: '火焰药水', en: 'Fire Potion', rarity: 'common', target: 'single_enemy',
    effects: [{ op: 'damage', amount: 20, target: 'target' }],
  },
  {
    id: 'potion_poison', zh: '毒药水', en: 'Poison Potion', rarity: 'common', target: 'single_enemy',
    effects: [{ op: 'apply_status', status: 'poison', stacks: 6, target: 'target' }],
  },
  {
    id: 'potion_weak', zh: '虚弱药水', en: 'Weak Potion', rarity: 'common', target: 'single_enemy',
    effects: [{ op: 'apply_status', status: 'weak', stacks: 3, target: 'target' }],
  },
  {
    id: 'potion_vulnerable', zh: '易伤药水', en: 'Vulnerable Potion', rarity: 'common', target: 'single_enemy',
    effects: [{ op: 'apply_status', status: 'vulnerable', stacks: 3, target: 'target' }],
  },

  // ─────────────── 罕见（6 种 · 官方）───────────────
  {
    id: 'potion_heal_big', zh: '灵药', en: 'Cure All', rarity: 'uncommon', target: 'none',
    effects: [
      { op: 'gain_energy', amount: 1 },
      { op: 'draw', count: 2 },
    ],
  },
  {
    id: 'potion_strength_big', zh: '鱼油', en: 'Fysh Oil', rarity: 'uncommon', target: 'none',
    effects: [
      { op: 'apply_status', status: 'strength', stacks: 1, target: 'self' },
      { op: 'apply_status', status: 'dexterity', stacks: 1, target: 'self' },
    ],
  },
  {
    id: 'potion_thorns', zh: '液态青铜', en: 'Liquid Bronze', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'apply_status', status: 'thorns', stacks: 3, target: 'self' }],
  },
  {
    id: 'potion_regen', zh: '再生药水', en: 'Regen Potion', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'apply_status', status: 'regen', stacks: 5, target: 'self' }],
  },
  {
    id: 'potion_stone_skin', zh: '束缚药水', en: 'Potion of Binding', rarity: 'uncommon', target: 'all_enemies',
    effects: [
      { op: 'apply_status', status: 'weak', stacks: 1, target: 'all_enemies' },
      { op: 'apply_status', status: 'vulnerable', stacks: 1, target: 'all_enemies' },
    ],
  },

  // ─────────────── 稀有（4 种 · 官方）───────────────
  {
    id: 'potion_fruit_juice', zh: '果汁', en: 'Fruit Juice', rarity: 'rare', target: 'none',
    out_of_combat: true,
    effects: [{ op: 'max_hp', amount: 5, target: 'self' }],
  },
  {
    id: 'potion_aggression', zh: '爆炸安瓿', en: 'Explosive Ampoule', rarity: 'rare', target: 'all_enemies',
    effects: [{ op: 'damage', amount: 10, target: 'all_enemies' }],
  },
  {
    id: 'potion_thunder', zh: '束缚链', en: 'Shackling Potion', rarity: 'rare', target: 'all_enemies',
    effects: [{ op: 'apply_status', status: 'strength', stacks: 7, negative: true, target: 'all_enemies' }],
  },
  {
    id: 'potion_fairy', zh: '瓶中仙', en: 'Fairy in a Bottle', rarity: 'rare', target: 'none',
    out_of_combat: true,
    effects: [{ op: 'heal_pct_max', pct: 30 }],
  },
  // 涅奥的牺牲「龙涎香」：先古药水（官方）。回复最大生命 50%；战斗中使用额外获得一个回合。
  {
    id: 'potion_ambergris', zh: '龙涎香', en: 'Ambergris', rarity: 'rare', target: 'none',
    effects: [
      { op: 'heal_pct_max', pct: 50 },
      { op: 'extra_turn' },
    ],
  },
  // ─────────────── 官方药水（v178 补齐：shared 池可实现项）───────────────
  {
    id: 'potion_attack_potion', zh: '攻击药水', en: 'Attack Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'discover', count: 3, choose: true, card_type: 'attack', free: true }],
  },
  {
    id: 'potion_skill_potion', zh: '技能药水', en: 'Skill Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'discover', count: 3, choose: true, card_type: 'skill', free: true }],
  },
  {
    id: 'potion_power_potion', zh: '能力药水', en: 'Power Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'discover', count: 3, choose: true, card_type: 'power', free: true }],
  },
  {
    id: 'potion_colorless_potion', zh: '无色药水', en: 'Colorless Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'discover', count: 3, choose: true, free: true, class_filter: 'neutral' }],
  },
  {
    id: 'potion_rock', zh: '药水形石头', en: 'Potion-Shaped Rock', rarity: 'common', target: 'single_enemy',
    effects: [{ op: 'damage', amount: 15, target: 'target' }],
  },
  {
    id: 'potion_flex', zh: '柔韧药水', en: 'Flex Potion', rarity: 'common', target: 'none',
    effects: [
      { op: 'apply_status', status: 'strength', stacks: 5, target: 'self' },
      { op: 'apply_status', status: 'temp_strength', stacks: 5, target: 'self' },
    ],
  },
  {
    id: 'potion_speed', zh: '迅捷药剂', en: 'Speed Potion', rarity: 'common', target: 'none',
    effects: [{ op: 'apply_status', status: 'dexterity', stacks: 5, target: 'self' }],
  },
  {
    id: 'potion_blessing_forge', zh: '锻造祝福', en: 'Blessing of the Forge', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'upgrade_all_cards' }],
  },
  {
    id: 'potion_heart_iron', zh: '铁心药水', en: 'Heart of Iron', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'apply_status', status: 'plating', stacks: 7, target: 'self' }],
  },
  {
    id: 'potion_stable_serum', zh: '稳定血清', en: 'Stable Serum', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'apply_status', status: 'retain_hand', stacks: 2, target: 'self' }],
  },
  {
    id: 'potion_radiant_tincture', zh: '光辉酊', en: 'Radiant Tincture', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'gain_energy', amount: 1 }],
  },
  {
    id: 'potion_clarity', zh: '澄明萃取', en: 'Clarity Extract', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'draw', count: 1 }],
  },
  {
    id: 'potion_beetle_juice', zh: '甲虫汁', en: 'Beetle Juice', rarity: 'uncommon', target: 'all_enemies',
    effects: [{ op: 'apply_status', status: 'weak', stacks: 2, target: 'all_enemies' }],
  },
  {
    id: 'potion_foul', zh: '污秽药水', en: 'Foul Potion', rarity: 'uncommon', target: 'all_enemies',
    effects: [{ op: 'damage', amount: 12, target: 'all_enemies' }],
  },
  {
    id: 'potion_fortifier', zh: '加固药水', en: 'Fortifier', rarity: 'uncommon', target: 'none',
    effects: [{ op: 'double_block' }],
  },
  {
    id: 'potion_bottled_potential', zh: '瓶装潜能', en: 'Bottled Potential', rarity: 'rare', target: 'none',
    effects: [{ op: 'draw', count: 5 }],
  },
  {
    id: 'potion_distilled_chaos', zh: '混沌蒸馏', en: 'Distilled Chaos', rarity: 'rare', target: 'none',
    effects: [{ op: 'play_random_from_draw', count: 3 }],
  },
  {
    id: 'potion_ghost_jar', zh: '瓶中幽魂', en: 'Ghost in a Jar', rarity: 'rare', target: 'none',
    effects: [{ op: 'apply_status', status: 'intangible', stacks: 1, target: 'self' }],
  },
  {
    id: 'potion_lucky_tonic', zh: '幸运补剂', en: 'Lucky Tonic', rarity: 'rare', target: 'none',
    effects: [{ op: 'apply_status', status: 'buffer', stacks: 1, target: 'self' }],
  },
  {
    id: 'potion_ship_bottle', zh: '瓶中船', en: 'Ship in a Bottle', rarity: 'rare', target: 'none',
    effects: [
      { op: 'block', amount: 10, target: 'self' },
      { op: 'block_next_turn', amount: 10 },
    ],
  },
  {
    id: 'potion_snecko_oil', zh: '蛇油', en: 'Snecko Oil', rarity: 'rare', target: 'none',
    effects: [{ op: 'draw', count: 7 }],
  },
  {
    id: 'potion_mazaleth', zh: '玛扎莱斯的馈赠', en: "Mazaleth's Gift", rarity: 'rare', target: 'none',
    effects: [{ op: 'apply_status', status: 'ritual', stacks: 1, target: 'self' }],
  },
  {
    id: 'potion_orobic_acid', zh: '奥罗比酸', en: 'Orobic Acid', rarity: 'rare', target: 'none',
    effects: [{ op: 'add_random_card', count: 3, rarity: 'common' }],
  },

];
