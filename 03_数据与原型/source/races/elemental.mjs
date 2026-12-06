// 元素族随从（10 张）—— 严格对照 03_数据与原型/随从牌设定.md
const SPECS = [
  {
    id: 'summon_elem_spark', zh: '跃动火星', en: 'Dancing Spark', rarity: 'common', cost: 1, atk: 1, hp: 1,
    zh_desc: '突击；点燃（1）。', en_desc: 'Rush. Burn (1).',
    on_hit_burn: 1, keywords: ['rush', 'burn_hit'],
  },
  {
    id: 'summon_elem_spring', zh: '灵泉水灵', en: 'Spirit Spring', rarity: 'common', cost: 2, atk: 1, hp: 3,
    zh_desc: '战吼：回 3 血并 +4 格挡。', en_desc: 'Battlecry: heal 3 HP and gain 4 Block.',
    keywords: ['battlecry'],
    effects: [{ op: 'heal', amount: 3, target: 'self' }, { op: 'block', amount: 4 }],
  },
  {
    id: 'summon_elem_zephyr', zh: '轻语风精', en: 'Whispering Zephyr', rarity: 'common', cost: 2, atk: 2, hp: 2,
    zh_desc: '遁形；迷失。', en_desc: 'Evade. Confuse.',
    keywords: ['evade', 'confuse'],
  },
  {
    id: 'summon_elem_crag', zh: '磐石地灵', en: 'Crag Elemental', rarity: 'common', cost: 3, atk: 1, hp: 6,
    zh_desc: '挑衅；金身。', en_desc: 'Taunt. Divine Shield.',
    keywords: ['taunt', 'divine_shield'],
  },
  {
    id: 'summon_elem_arcane', zh: '奥术魔灵', en: 'Arcane Spirit', rarity: 'common', cost: 4, atk: 2, hp: 4,
    zh_desc: '智慧（1）；战吼：抽 1 张牌。', en_desc: 'Wisdom (1). Battlecry: draw 1 card.',
    wisdom: 1, keywords: ['wisdom', 'battlecry'],
    effects: [{ op: 'draw', count: 1 }],
  },
  {
    id: 'summon_elem_mist', zh: '寒霜雾灵', en: 'Frost Mist Spirit', rarity: 'common', cost: 4, atk: 3, hp: 4,
    zh_desc: '迷失；战吼：全体 1 虚弱与 1 易伤。', en_desc: 'Confuse. Battlecry: apply 1 Weak & 1 Vulnerable to ALL enemies.',
    keywords: ['confuse', 'battlecry'],
    effects: [
      { op: 'apply_status', status: 'weak', stacks: 1, target: 'all_enemies' },
      { op: 'apply_status', status: 'vulnerable', stacks: 1, target: 'all_enemies' },
    ],
  },
  {
    id: 'summon_elem_magma', zh: '熔火巨像', en: 'Molten Colossus', rarity: 'uncommon', cost: 5, atk: 4, hp: 6,
    zh_desc: '挑衅；点燃（3）；超限（1）；死歌：全体 10 伤害。', en_desc: 'Taunt. Burn (3). Overload (1). Deathrattle: deal 10 to ALL enemies.',
    overload: 1, on_hit_burn: 3, keywords: ['taunt', 'burn_hit', 'overload', 'deathrattle'],
    deathrattle: [{ op: 'damage', amount: 10, target: 'all_enemies' }],
  },
  {
    id: 'summon_elem_tempest', zh: '奔雷风暴灵', en: 'Tempest Storm', rarity: 'uncommon', cost: 5, atk: 4, hp: 4,
    zh_desc: '连击；突击；超限（2）。', en_desc: 'Multi. Rush. Overload (2).',
    overload: 2, keywords: ['multi', 'rush', 'overload'],
  },
  {
    id: 'summon_elem_astral', zh: '星界秘灵', en: 'Astral Mystic', rarity: 'uncommon', cost: 6, atk: 3, hp: 7,
    zh_desc: '鉴宝；遁形；智慧（1）。', en_desc: 'Appraise. Evade. Wisdom (1).',
    wisdom: 1, keywords: ['appraise', 'evade', 'wisdom'],
  },
  {
    id: 'summon_elem_chaosking', zh: '混沌元素之王', en: 'Chaos Elemental Lord', rarity: 'rare', cost: 8, atk: 6, hp: 10,
    zh_desc: '屏蔽；金身；连击；点燃（4）；每回合：+1 能量并抽 1 牌。', en_desc: 'Shield Break. Divine Shield. Multi. Burn (4). Turn start: +1 Energy & draw 1.',
    on_hit_burn: 4, keywords: ['shield_break', 'divine_shield', 'multi', 'burn_hit'],
    on_turn_start: [{ op: 'gain_energy', amount: 1 }, { op: 'draw', count: 1 }],
  },
];

const cards = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  type: 'minion', rarity: s.rarity, cost: s.cost, target: 'self',
  race: 'elemental', atk: s.atk, hp: s.hp,
  ...(s.overload ? { overload: s.overload } : {}),
  effects: s.effects ?? [],
  tags: ['minion', 'elemental', ...(s.keywords ?? [])],
  zh_desc: s.zh_desc, en_desc: s.en_desc,
}));

const summons = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  kind: 'minion', race: 'elemental', atk: s.atk, hp: s.hp,
  keywords: s.keywords ?? [],
  action: { type: 'guard', absorb_pct: 0 },
  ...(s.wisdom ? { wisdom: s.wisdom } : {}),
  ...(s.on_hit_burn ? { on_hit_burn: s.on_hit_burn } : {}),
  ...(s.on_turn_start ? { on_turn_start: s.on_turn_start } : {}),
  ...(s.deathrattle ? { deathrattle: s.deathrattle } : {}),
  zh_desc: `${s.atk} 攻 / ${s.hp} 血。元素。${s.zh_desc}`,
  en_desc: `${s.atk} Attack / ${s.hp} Health. Elemental. ${s.en_desc}`,
}));

export default { race: 'elemental', cards, summons };
