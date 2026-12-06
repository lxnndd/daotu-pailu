// 自然族随从（10 张）—— 严格对照 03_数据与原型/随从牌设定.md
const SPECS = [
  {
    id: 'summon_nature_sprout', zh: '荆棘幼芽', en: 'Thorn Sprout', rarity: 'common', cost: 1, atk: 1, hp: 2,
    zh_desc: '流血（1）。', en_desc: 'Bleed (1).',
    on_hit_bleed: 1, keywords: ['bleed_hit'],
  },
  {
    id: 'summon_nature_wasp', zh: '毒刺蜂', en: 'Venom Wasp', rarity: 'common', cost: 2, atk: 2, hp: 1,
    zh_desc: '突击；毒素（2）。', en_desc: 'Rush. Poison (2).',
    on_hit_poison: 2, keywords: ['rush', 'poison_hit'],
  },
  {
    id: 'summon_nature_bear', zh: '酿蜜熊崽', en: 'Honey Cub', rarity: 'common', cost: 2, atk: 1, hp: 3,
    zh_desc: '挑衅；酿酒。', en_desc: 'Taunt. Brew.',
    keywords: ['taunt', 'brew'],
  },
  {
    id: 'summon_nature_dryad', zh: '迷雾花妖', en: 'Mist Dryad', rarity: 'common', cost: 3, atk: 2, hp: 4,
    zh_desc: '迷失；每回合：回复 2 生命。', en_desc: 'Confuse. End of turn: heal 2 HP.',
    keywords: ['confuse'],
    on_turn_end: [{ op: 'heal', amount: 2, target: 'self' }],
  },
  {
    id: 'summon_nature_wolf', zh: '刃爪青狼', en: 'Blade Wolf', rarity: 'common', cost: 3, atk: 3, hp: 3,
    zh_desc: '突击；流血（2）。', en_desc: 'Rush. Bleed (2).',
    on_hit_bleed: 2, keywords: ['rush', 'bleed_hit'],
  },
  {
    id: 'summon_nature_treant', zh: '苍木守卫', en: 'Timber Guardian', rarity: 'common', cost: 4, atk: 2, hp: 7,
    zh_desc: '挑衅；战吼：获得 6 格挡。', en_desc: 'Taunt. Battlecry: gain 6 Block.',
    keywords: ['taunt', 'battlecry'],
    effects: [{ op: 'block', amount: 6 }],
  },
  {
    id: 'summon_nature_mandrake', zh: '曼陀罗毒花', en: 'Mandrake Bloom', rarity: 'uncommon', cost: 4, atk: 2, hp: 5,
    zh_desc: '毒素（3）；死歌：全体 3 中毒。', en_desc: 'Poison (3). Deathrattle: apply 3 Poison to ALL enemies.',
    on_hit_poison: 3, keywords: ['poison_hit', 'deathrattle'],
    deathrattle: [{ op: 'apply_status', status: 'poison', stacks: 3, target: 'all_enemies' }],
  },
  {
    id: 'summon_nature_druid', zh: '古藤德鲁伊', en: 'Elder Vine Druid', rarity: 'uncommon', cost: 5, atk: 3, hp: 6,
    zh_desc: '吸血；战吼：自然随从 +2/+2，回复 5 生命。', en_desc: 'Lifesteal. Battlecry: Nature minions +2/+2; heal 5 HP.',
    keywords: ['lifesteal', 'battlecry'],
    effects: [
      { op: 'buff_all_summons', atk: 2, hp: 2, race: 'nature', exclude_self: true },
      { op: 'heal', amount: 5, target: 'self' },
    ],
  },
  {
    id: 'summon_nature_stag', zh: '翡翠角鹿', en: 'Jade Stag', rarity: 'uncommon', cost: 6, atk: 4, hp: 6,
    zh_desc: '连携；金身；每回合：+5 格挡。', en_desc: 'Co-op. Divine Shield. Each turn: gain 5 Block.',
    keywords: ['coop', 'divine_shield'],
    on_turn_end: [{ op: 'block', amount: 5 }],
  },
  {
    id: 'summon_nature_worldtree', zh: '息壤世界树', en: 'Worldtree Avatar', rarity: 'rare', cost: 8, atk: 5, hp: 12,
    zh_desc: '挑衅；金身；遁形；每回合：回 5 血并全体 2 中毒。', en_desc: 'Taunt. Divine Shield. Evade. Turn end: heal 5 HP & apply 2 Poison to ALL enemies.',
    keywords: ['taunt', 'divine_shield', 'evade'],
    on_turn_end: [
      { op: 'heal', amount: 5, target: 'self' },
      { op: 'apply_status', status: 'poison', stacks: 2, target: 'all_enemies' },
    ],
  },
];

const cards = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  type: 'minion', rarity: s.rarity, cost: s.cost, target: 'self',
  race: 'nature', atk: s.atk, hp: s.hp,
  effects: s.effects ?? [],
  tags: ['minion', 'nature', ...(s.keywords ?? [])],
  zh_desc: s.zh_desc, en_desc: s.en_desc,
}));

const summons = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  kind: 'minion', race: 'nature', atk: s.atk, hp: s.hp,
  keywords: s.keywords ?? [],
  action: { type: 'guard', absorb_pct: 0 },
  ...(s.on_hit_bleed ? { on_hit_bleed: s.on_hit_bleed } : {}),
  ...(s.on_hit_poison ? { on_hit_poison: s.on_hit_poison } : {}),
  ...(s.on_turn_end ? { on_turn_end: s.on_turn_end } : {}),
  ...(s.deathrattle ? { deathrattle: s.deathrattle } : {}),
  zh_desc: `${s.atk} 攻 / ${s.hp} 血。自然。${s.zh_desc}`,
  en_desc: `${s.atk} Attack / ${s.hp} Health. Nature. ${s.en_desc}`,
}));

export default { race: 'nature', cards, summons };
