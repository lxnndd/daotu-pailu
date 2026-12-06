// 人类英雄随从（10 张）—— 严格对照 03_数据与原型/随从牌设定.md
const SPECS = [
  {
    id: 'summon_human_ranger', zh: '斥候游侠', en: 'Scout Ranger', rarity: 'common', cost: 1, atk: 1, hp: 2,
    zh_desc: '突击；战吼：抽 1 张牌。', en_desc: 'Rush. Battlecry: draw 1 card.',
    keywords: ['rush', 'battlecry'],
    effects: [{ op: 'draw', count: 1 }],
  },
  {
    id: 'summon_human_swordsman', zh: '饮酒剑客', en: 'Drunken Swordsman', rarity: 'common', cost: 2, atk: 2, hp: 2,
    zh_desc: '连携；酿酒。', en_desc: 'Co-op. Brew.',
    keywords: ['coop', 'brew'],
  },
  {
    id: 'summon_human_appraiser', zh: '鉴宝学徒', en: 'Appraiser Initiate', rarity: 'common', cost: 2, atk: 1, hp: 3,
    zh_desc: '鉴宝。', en_desc: 'Appraise.',
    keywords: ['appraise'],
  },
  {
    id: 'summon_human_pikeman', zh: '铁壁枪兵', en: 'Ironwall Pikeman', rarity: 'common', cost: 3, atk: 2, hp: 5,
    zh_desc: '挑衅；战吼：获得 5 格挡。', en_desc: 'Taunt. Battlecry: gain 5 Block.',
    keywords: ['taunt', 'battlecry'],
    effects: [{ op: 'block', amount: 5 }],
  },
  {
    id: 'summon_human_mulan', zh: '花木兰', en: 'Hua Mulan', rarity: 'common', cost: 4, atk: 3, hp: 4,
    zh_desc: '突击；流血（2）；连携。', en_desc: 'Rush. Bleed (2). Co-op.',
    on_hit_bleed: 2, keywords: ['rush', 'bleed_hit', 'coop'],
  },
  {
    id: 'summon_human_libai', zh: '李白', en: 'Li Bai', rarity: 'common', cost: 5, atk: 4, hp: 4,
    zh_desc: '连击；酿酒；智慧（1）。', en_desc: 'Multi. Brew. Wisdom (1).',
    wisdom: 1, keywords: ['multi', 'brew', 'wisdom'],
  },
  {
    id: 'summon_human_joan', zh: '圣女贞德', en: 'Joan of Arc', rarity: 'uncommon', cost: 4, atk: 2, hp: 6,
    zh_desc: '挑衅；金身；战吼：玩家与友方随从回 4 血。', en_desc: 'Taunt. Divine Shield. Battlecry: heal you & friendly minions 4 HP.',
    keywords: ['taunt', 'divine_shield', 'battlecry'],
    effects: [{ op: 'heal_all_friendly', amount: 4 }],
  },
  {
    id: 'summon_human_guanyu', zh: '关羽', en: 'Guan Yu', rarity: 'uncommon', cost: 5, atk: 5, hp: 5,
    zh_desc: '突击；连击；连携。', en_desc: 'Rush. Multi. Co-op.',
    keywords: ['rush', 'multi', 'coop'],
  },
  {
    id: 'summon_human_arthur', zh: '亚瑟王', en: 'King Arthur', rarity: 'uncommon', cost: 6, atk: 4, hp: 7,
    zh_desc: '屏蔽；战吼：友方随从 +2/+2 与金身。', en_desc: 'Shield Break. Battlecry: friendly minions gain +2/+2 and Divine Shield.',
    keywords: ['shield_break', 'battlecry'],
    effects: [{ op: 'buff_all_summons', atk: 2, hp: 2, exclude_self: true, grant_keywords: ['divine_shield'] }],
  },
  {
    id: 'summon_human_zhuge', zh: '诸葛亮', en: 'Zhuge Liang', rarity: 'rare', cost: 7, atk: 3, hp: 8,
    zh_desc: '智慧（1）；屏蔽；鉴宝；每回合：额外抽 1 张牌。', en_desc: 'Wisdom (1). Shield Break. Appraise. Turn start: draw 1 extra card.',
    wisdom: 1, keywords: ['wisdom', 'shield_break', 'appraise'],
    on_turn_start: [{ op: 'draw', count: 1 }],
  },
];

const cards = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  type: 'minion', rarity: s.rarity, cost: s.cost, target: 'self',
  race: 'human', atk: s.atk, hp: s.hp,
  effects: s.effects ?? [],
  tags: ['minion', 'human', ...(s.keywords ?? [])],
  zh_desc: s.zh_desc, en_desc: s.en_desc,
}));

const summons = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  kind: 'minion', race: 'human', atk: s.atk, hp: s.hp,
  keywords: s.keywords ?? [],
  action: { type: 'guard', absorb_pct: 0 },
  ...(s.wisdom ? { wisdom: s.wisdom } : {}),
  ...(s.on_hit_bleed ? { on_hit_bleed: s.on_hit_bleed } : {}),
  ...(s.on_turn_start ? { on_turn_start: s.on_turn_start } : {}),
  zh_desc: `${s.atk} 攻 / ${s.hp} 血。人类英雄。${s.zh_desc}`,
  en_desc: `${s.atk} Attack / ${s.hp} Health. Human Hero. ${s.en_desc}`,
}));

export default { race: 'human', cards, summons };
