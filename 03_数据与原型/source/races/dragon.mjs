// 龙族随从（10 张 + 衍生幼龙）—— 严格对照 03_数据与原型/随从牌设定.md
const SPECS = [
  {
    id: 'summon_dragon_egg', zh: '龙族幼蛋', en: 'Dragon Egg', rarity: 'common', cost: 1, atk: 0, hp: 3,
    zh_desc: '挑衅；死歌：召唤 3/3 突击幼龙。', en_desc: 'Taunt. Deathrattle: summon a 3/3 Rush Whelp.',
    keywords: ['taunt', 'deathrattle'],
    deathrattle: [{ op: 'summon', unit: 'summon_dragon_whelp', count: 1 }],
  },
  {
    id: 'summon_dragon_whelp_card', zh: '烈焰雏龙', en: 'Flame Whelp', rarity: 'common', cost: 2, atk: 2, hp: 2,
    zh_desc: '突击；点燃（2）。', en_desc: 'Rush. Burn (2).',
    on_hit_burn: 2, keywords: ['rush', 'burn_hit'],
  },
  {
    id: 'summon_dragon_emerald', zh: '翡翠林龙', en: 'Emerald Forest Dragon', rarity: 'common', cost: 3, atk: 2, hp: 4,
    zh_desc: '酿酒；战吼：回 4 血并 +4 格挡。', en_desc: 'Brew. Battlecry: heal 4 HP and gain 4 Block.',
    keywords: ['brew', 'battlecry'],
    effects: [{ op: 'heal', amount: 4, target: 'self' }, { op: 'block', amount: 4 }],
  },
  {
    id: 'summon_dragon_scale', zh: '护鳞巨龙', en: 'Scalewarden Wyrm', rarity: 'common', cost: 4, atk: 3, hp: 6,
    zh_desc: '挑衅；金身。', en_desc: 'Taunt. Divine Shield.',
    keywords: ['taunt', 'divine_shield'],
  },
  {
    id: 'summon_dragon_mirage', zh: '幻影迷龙', en: 'Mirage Drake', rarity: 'common', cost: 4, atk: 3, hp: 4,
    zh_desc: '迷失；遁形。', en_desc: 'Confuse. Evade.',
    keywords: ['confuse', 'evade'],
  },
  {
    id: 'summon_dragon_bronze', zh: '青铜龙守卫', en: 'Bronze Keeper', rarity: 'common', cost: 5, atk: 4, hp: 5,
    zh_desc: '智慧（1）；超限（1）；战吼：抽 1 张牌。', en_desc: 'Wisdom (1). Overload (1). Battlecry: draw 1 card.',
    wisdom: 1, overload: 1, keywords: ['wisdom', 'overload', 'battlecry'],
    effects: [{ op: 'draw', count: 1 }],
  },
  {
    id: 'summon_dragon_storm', zh: '狂雷翼龙', en: 'Stormwing Wyvern', rarity: 'uncommon', cost: 5, atk: 4, hp: 5,
    zh_desc: '突击；连击；超限（2）。', en_desc: 'Rush. Multi. Overload (2).',
    overload: 2, keywords: ['rush', 'multi', 'overload'],
  },
  {
    id: 'summon_dragon_molten', zh: '熔岩毁灭龙', en: 'Molten Destroyer', rarity: 'uncommon', cost: 6, atk: 5, hp: 7,
    zh_desc: '点燃（4）；战吼：全体 8 伤害并 2 燃烧。', en_desc: 'Burn (4). Battlecry: deal 8 & apply 2 Burn to ALL enemies.',
    on_hit_burn: 4, keywords: ['burn_hit', 'battlecry'],
    effects: [
      { op: 'damage', amount: 8, target: 'all_enemies' },
      { op: 'apply_status', status: 'burn', stacks: 2, target: 'all_enemies' },
    ],
  },
  {
    id: 'summon_dragon_chrono', zh: '时光秘龙', en: 'Chrono Dragon', rarity: 'uncommon', cost: 7, atk: 4, hp: 8,
    zh_desc: '鉴宝；智慧（1）；屏蔽。', en_desc: 'Appraise. Wisdom (1). Shield Break.',
    wisdom: 1, keywords: ['appraise', 'wisdom', 'shield_break'],
  },
  {
    id: 'summon_dragon_emperor', zh: '太古龙皇', en: 'Primordial Dragon Emperor', rarity: 'rare', cost: 9, atk: 9, hp: 11,
    zh_desc: '超限（2）；金身；连击；点燃（5）；战吼：+5 力量与 10 格挡。', en_desc: 'Overload (2). Divine Shield. Multi. Burn (5). Battlecry: gain 5 Strength & 10 Block.',
    overload: 2, on_hit_burn: 5, keywords: ['overload', 'divine_shield', 'multi', 'burn_hit', 'battlecry'],
    effects: [
      { op: 'apply_status', status: 'strength', stacks: 5, target: 'self' },
      { op: 'block', amount: 10 },
    ],
  },
];

const cards = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  type: 'minion', rarity: s.rarity, cost: s.cost, target: 'self',
  race: 'dragon', atk: s.atk, hp: s.hp,
  ...(s.overload ? { overload: s.overload } : {}),
  effects: s.effects ?? [],
  tags: ['minion', 'dragon', ...(s.keywords ?? [])],
  zh_desc: s.zh_desc, en_desc: s.en_desc,
}));

const summons = [
  ...SPECS.map((s) => ({
    id: s.id, zh: s.zh, en: s.en,
    kind: 'minion', race: 'dragon', atk: s.atk, hp: s.hp,
    keywords: s.keywords ?? [],
    action: { type: 'guard', absorb_pct: 0 },
    ...(s.wisdom ? { wisdom: s.wisdom } : {}),
    ...(s.on_hit_burn ? { on_hit_burn: s.on_hit_burn } : {}),
    ...(s.deathrattle ? { deathrattle: s.deathrattle } : {}),
    zh_desc: `${s.atk} 攻 / ${s.hp} 血。龙族。${s.zh_desc}`,
    en_desc: `${s.atk} Attack / ${s.hp} Health. Dragon. ${s.en_desc}`,
  })),
  {
    id: 'summon_dragon_whelp', zh: '龙族幼雏', en: 'Dragon Whelp',
    kind: 'minion', race: 'dragon', atk: 3, hp: 3,
    keywords: ['rush'],
    action: { type: 'guard', absorb_pct: 0 },
    zh_desc: '3 攻 / 3 血。龙族。突击。',
    en_desc: '3 Attack / 3 Health. Dragon. Rush.',
  },
];

export default { race: 'dragon', cards, summons };
