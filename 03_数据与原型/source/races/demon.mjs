// 恶魔族随从（10 张）—— 严格对照 03_数据与原型/随从牌设定.md
const SPECS = [
  {
    id: 'summon_demon_imp', zh: '嗜血小鬼', en: 'Bloodthirsty Imp', rarity: 'common', cost: 1, atk: 2, hp: 1,
    zh_desc: '突击；战吼：失去 2 点生命。', en_desc: 'Rush. Battlecry: lose 2 HP.',
    keywords: ['rush', 'battlecry'],
    effects: [{ op: 'lose_hp', amount: 2, target: 'self', ignore_block: true }],
  },
  {
    id: 'summon_demon_succubus', zh: '幻惑魅魔', en: 'Bewitching Succubus', rarity: 'common', cost: 2, atk: 2, hp: 3,
    zh_desc: '迷失；战吼：随机敌人 2 虚弱。', en_desc: 'Confuse. Battlecry: apply 2 Weak to a random enemy.',
    keywords: ['confuse', 'battlecry'],
    effects: [{ op: 'apply_status', status: 'weak', stacks: 2, target: 'random_enemy' }],
  },
  {
    id: 'summon_demon_hound', zh: '炼狱猎犬', en: 'Infernal Hound', rarity: 'common', cost: 2, atk: 3, hp: 2,
    zh_desc: '突击；流血（2）。', en_desc: 'Rush. Bleed (2).',
    on_hit_bleed: 2, keywords: ['rush', 'bleed_hit'],
  },
  {
    id: 'summon_demon_thrall', zh: '献祭魔仆', en: 'Sacrificial Thrall', rarity: 'common', cost: 3, atk: 3, hp: 3,
    zh_desc: '战吼：失去 3 生命，+2 能量。', en_desc: 'Battlecry: lose 3 HP, gain 2 Energy.',
    keywords: ['battlecry'],
    effects: [{ op: 'lose_hp', amount: 3, target: 'self', ignore_block: true }, { op: 'gain_energy', amount: 2 }],
  },
  {
    id: 'summon_demon_guard', zh: '痛苦卫士', en: 'Pain Guard', rarity: 'common', cost: 4, atk: 2, hp: 7,
    zh_desc: '挑衅；战吼：失去 3 生命，+10 格挡。', en_desc: 'Taunt. Battlecry: lose 3 HP, gain 10 Block.',
    keywords: ['taunt', 'battlecry'],
    effects: [{ op: 'lose_hp', amount: 3, target: 'self', ignore_block: true }, { op: 'block', amount: 10 }],
  },
  {
    id: 'summon_demon_pyre', zh: '焚焰魔将', en: 'Pyre Fiend', rarity: 'common', cost: 4, atk: 4, hp: 4,
    zh_desc: '点燃（3）；战吼：失去 2 生命，+2 力量。', en_desc: 'Burn (3). Battlecry: lose 2 HP, gain 2 Strength.',
    on_hit_burn: 3, keywords: ['burn_hit', 'battlecry'],
    effects: [
      { op: 'lose_hp', amount: 2, target: 'self', ignore_block: true },
      { op: 'apply_status', status: 'strength', stacks: 2, target: 'self' },
    ],
  },
  {
    id: 'summon_demon_mentor', zh: '噬魂导师', en: 'Soul Harvester', rarity: 'uncommon', cost: 5, atk: 4, hp: 5,
    zh_desc: '吸血；战吼：消耗至多 2 张手牌并抽等量牌。', en_desc: 'Lifesteal. Battlecry: exhaust up to 2 cards and draw equal.',
    keywords: ['lifesteal', 'battlecry'],
    effects: [{ op: 'exhaust', target: 'hand', count: 2 }, { op: 'draw', count: 2 }],
  },
  {
    id: 'summon_demon_dread', zh: '恐惧魔王', en: 'Dreadlord', rarity: 'uncommon', cost: 6, atk: 5, hp: 6,
    zh_desc: '吸血；迷失；遁形；每回合：随机敌人 -4 生命。', en_desc: 'Lifesteal. Confuse. Evade. Turn end: random enemy loses 4 HP.',
    keywords: ['lifesteal', 'confuse', 'evade'],
    on_turn_end: [{ op: 'lose_hp', amount: 4, target: 'random_enemy', ignore_block: true }],
  },
  {
    id: 'summon_demon_pitlord', zh: '深渊破坏领主', en: 'Abyssal Pitlord', rarity: 'uncommon', cost: 7, atk: 6, hp: 7,
    zh_desc: '超限（2）；突击；连击；流血（3）。', en_desc: 'Overload (2). Rush. Multi. Bleed (3).',
    overload: 2, on_hit_bleed: 3, keywords: ['overload', 'rush', 'multi', 'bleed_hit'],
  },
  {
    id: 'summon_demon_emperor', zh: '炼狱魔皇', en: 'Inferno Overlord', rarity: 'rare', cost: 9, atk: 8, hp: 10,
    zh_desc: '超限（2）；吸血；点燃（5）；连击；战吼：失去 6 生命，+6 力量。', en_desc: 'Overload (2). Lifesteal. Burn (5). Multi. Battlecry: lose 6 HP, gain 6 Strength.',
    overload: 2, on_hit_burn: 5, keywords: ['overload', 'lifesteal', 'burn_hit', 'multi', 'battlecry'],
    effects: [
      { op: 'lose_hp', amount: 6, target: 'self', ignore_block: true },
      { op: 'apply_status', status: 'strength', stacks: 6, target: 'self' },
    ],
  },
];

const cards = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  type: 'minion', rarity: s.rarity, cost: s.cost, target: 'self',
  race: 'demon', atk: s.atk, hp: s.hp,
  ...(s.overload ? { overload: s.overload } : {}),
  effects: s.effects ?? [],
  tags: ['minion', 'demon', ...(s.keywords ?? [])],
  zh_desc: s.zh_desc, en_desc: s.en_desc,
}));

const summons = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  kind: 'minion', race: 'demon', atk: s.atk, hp: s.hp,
  keywords: s.keywords ?? [],
  action: { type: 'guard', absorb_pct: 0 },
  ...(s.on_hit_bleed ? { on_hit_bleed: s.on_hit_bleed } : {}),
  ...(s.on_hit_burn ? { on_hit_burn: s.on_hit_burn } : {}),
  ...(s.on_turn_end ? { on_turn_end: s.on_turn_end } : {}),
  zh_desc: `${s.atk} 攻 / ${s.hp} 血。恶魔。${s.zh_desc}`,
  en_desc: `${s.atk} Attack / ${s.hp} Health. Demon. ${s.en_desc}`,
}));

export default { race: 'demon', cards, summons };
