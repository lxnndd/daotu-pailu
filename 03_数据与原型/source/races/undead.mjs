// 亡灵族随从（10 张）—— 严格对照 03_数据与原型/随从牌设定.md
const SPECS = [
  {
    id: 'summon_undead_skeleton', zh: '复苏骷髅', en: 'Risen Skeleton', rarity: 'common', cost: 1, atk: 1, hp: 1,
    zh_desc: '复活。', en_desc: 'Reborn.',
    keywords: ['reborn'],
  },
  {
    id: 'summon_undead_ghoul', zh: '蚀骨食尸鬼', en: 'Blight Ghoul', rarity: 'common', cost: 2, atk: 2, hp: 2,
    zh_desc: '毒素（2）；死歌：随机敌人 4 伤害。', en_desc: 'Poison (2). Deathrattle: deal 4 damage to a random enemy.',
    on_hit_poison: 2, keywords: ['poison_hit', 'deathrattle'],
    deathrattle: [{ op: 'damage', amount: 4, target: 'random_enemy' }],
  },
  {
    id: 'summon_undead_banshee', zh: '哭嚎女妖', en: 'Wailing Banshee', rarity: 'common', cost: 2, atk: 1, hp: 3,
    zh_desc: '迷失；战吼：全体 1 虚弱。', en_desc: 'Confuse. Battlecry: apply 1 Weak to ALL enemies.',
    keywords: ['confuse', 'battlecry'],
    effects: [{ op: 'apply_status', status: 'weak', stacks: 1, target: 'all_enemies' }],
  },
  {
    id: 'summon_undead_boneguard', zh: '白骨卫士', en: 'Bone Sentinel', rarity: 'common', cost: 3, atk: 1, hp: 6,
    zh_desc: '挑衅；复活。', en_desc: 'Taunt. Reborn.',
    keywords: ['taunt', 'reborn'],
  },
  {
    id: 'summon_undead_shade', zh: '幽影刺客', en: 'Shadow Assassin', rarity: 'common', cost: 3, atk: 3, hp: 2,
    zh_desc: '遁形；流血（2）。', en_desc: 'Evade. Bleed (2).',
    on_hit_bleed: 2, keywords: ['evade', 'bleed_hit'],
  },
  {
    id: 'summon_undead_vampire', zh: '血族伯爵', en: 'Crimson Count', rarity: 'common', cost: 4, atk: 3, hp: 4,
    zh_desc: '吸血；战吼：随机 5 伤害并回复等量生命。', en_desc: 'Lifesteal. Battlecry: deal 5 damage to a random enemy with Lifesteal.',
    keywords: ['lifesteal', 'battlecry'],
    effects: [{ op: 'damage', amount: 5, target: 'random_enemy', lifesteal: true }],
  },
  {
    id: 'summon_undead_abom', zh: '疫病缝合怪', en: 'Plague Abomination', rarity: 'uncommon', cost: 4, atk: 2, hp: 7,
    zh_desc: '挑衅；毒素（3）；死歌：全体 4 中毒与 2 流血。', en_desc: 'Taunt. Poison (3). Deathrattle: apply 4 Poison & 2 Bleed to ALL enemies.',
    on_hit_poison: 3, keywords: ['taunt', 'poison_hit', 'deathrattle'],
    deathrattle: [
      { op: 'apply_status', status: 'poison', stacks: 4, target: 'all_enemies' },
      { op: 'apply_status', status: 'bleed', stacks: 2, target: 'all_enemies' },
    ],
  },
  {
    id: 'summon_undead_lich', zh: '冰霜巫妖', en: 'Frost Lich', rarity: 'uncommon', cost: 5, atk: 3, hp: 5,
    zh_desc: '智慧（1）；迷失；死歌：+10 格挡并抽 2 张牌。', en_desc: 'Wisdom (1). Confuse. Deathrattle: gain 10 Block and draw 2 cards.',
    wisdom: 1, keywords: ['wisdom', 'confuse', 'deathrattle'],
    deathrattle: [{ op: 'block', amount: 10 }, { op: 'draw', count: 2 }],
  },
  {
    id: 'summon_undead_dk', zh: '死亡骑士', en: 'Death Knight', rarity: 'uncommon', cost: 6, atk: 5, hp: 5,
    zh_desc: '突击；吸血；复活；流血（2）。', en_desc: 'Rush. Lifesteal. Reborn. Bleed (2).',
    on_hit_bleed: 2, keywords: ['rush', 'lifesteal', 'reborn', 'bleed_hit'],
  },
  {
    id: 'summon_undead_reaper', zh: '冥界死神', en: 'Underworld Reaper', rarity: 'rare', cost: 8, atk: 7, hp: 9,
    zh_desc: '遁形；连击；死歌：全体 18（无视格挡）并触发其他亡灵死歌。', en_desc: 'Evade. Multi. Deathrattle: deal 18 piercing to ALL enemies and trigger other Undead Deathrattles.',
    keywords: ['evade', 'multi', 'deathrattle'],
    deathrattle: [
      { op: 'damage', amount: 18, target: 'all_enemies', ignore_block: true },
      { op: 'trigger_race_deathrattles', race: 'undead' },
    ],
  },
];

const cards = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  type: 'minion', rarity: s.rarity, cost: s.cost, target: 'self',
  race: 'undead', atk: s.atk, hp: s.hp,
  effects: s.effects ?? [],
  tags: ['minion', 'undead', ...(s.keywords ?? [])],
  zh_desc: s.zh_desc, en_desc: s.en_desc,
}));

const summons = SPECS.map((s) => ({
  id: s.id, zh: s.zh, en: s.en,
  kind: 'minion', race: 'undead', atk: s.atk, hp: s.hp,
  keywords: s.keywords ?? [],
  action: { type: 'guard', absorb_pct: 0 },
  ...(s.wisdom ? { wisdom: s.wisdom } : {}),
  ...(s.on_hit_bleed ? { on_hit_bleed: s.on_hit_bleed } : {}),
  ...(s.on_hit_poison ? { on_hit_poison: s.on_hit_poison } : {}),
  ...(s.deathrattle ? { deathrattle: s.deathrattle } : {}),
  zh_desc: `${s.atk} 攻 / ${s.hp} 血。亡灵。${s.zh_desc}`,
  en_desc: `${s.atk} Attack / ${s.hp} Health. Undead. ${s.en_desc}`,
}));

export default { race: 'undead', cards, summons };
