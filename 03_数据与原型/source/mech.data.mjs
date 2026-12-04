// 机械随从召唤数据（v190）—— 设定见 03_数据与原型/随从牌设定.md
// 卡牌 id 与 summons id 必须一致（build-data.mjs 会校验）。
// 特殊效果说明：
//   - action.type 'random_buff'：在场时每回合随机给玩家 +1 力量或敏捷（混乱的机械工匠）
//   - action.type 'energy'：在场时每回合给玩家 +N 可用费用（圣水采集器）
//   - keywords 'reborn'：阵亡时满血复活一次（伊娃）
//   - keywords 'multi'：连续攻击两次（马克999）
export const mechSummons = [
  {
    id: 'summon_wally', zh: '瓦力', en: 'Wally',
    kind: 'minion', race: 'mech', hp: 1, atk: 1, keywords: [],
    action: { type: 'guard', absorb_pct: 0 },
    zh_desc: '1 攻 / 1 血。机械。', en_desc: '1 Attack / 1 Health. Mech.',
  },
  {
    id: 'summon_eve', zh: '伊娃', en: 'Eva',
    kind: 'minion', race: 'mech', hp: 6, atk: 2, keywords: ['reborn'],
    action: { type: 'guard', absorb_pct: 0 },
    zh_desc: '2 攻 / 6 血。机械。复活。战吼：召唤一个瓦力。', en_desc: '2 Attack / 6 Health. Mech. Reborn. Battlecry: summon a Wally.',
  },
  {
    id: 'summon_chaos_smith', zh: '混乱的机械工匠', en: 'Chaos Smith',
    kind: 'minion', race: 'mech', hp: 6, atk: 1, keywords: [],
    action: { type: 'random_buff', stacks: 1 },
    zh_desc: '1 攻 / 6 血。机械。在场时，每回合随机为你增加 1 点力量或敏捷。', en_desc: '1 Attack / 6 Health. Mech. Each turn, gain 1 random Strength or Dexterity.',
  },
  {
    id: 'summon_mechanic', zh: '机械养护工', en: 'Mechanic',
    kind: 'minion', race: 'mech', hp: 8, atk: 1, keywords: [],
    action: { type: 'guard', absorb_pct: 0 },
    zh_desc: '1 攻 / 8 血。机械。战吼：清除你身上的所有负面效果。', en_desc: '1 Attack / 8 Health. Mech. Battlecry: remove all your debuffs.',
  },
  {
    id: 'summon_holy_water', zh: '圣水采集器', en: 'Holy Water Collector',
    kind: 'minion', race: 'mech', hp: 3, atk: 0, keywords: [],
    action: { type: 'energy', amount: 2 },
    zh_desc: '0 攻 / 3 血。机械。在场时，每回合为你提供 2 点可用费用。', en_desc: '0 Attack / 3 Health. Mech. Each turn, gain 2 Energy.',
  },
  {
    id: 'summon_alphago', zh: '阿尔法狗', en: 'AlphaGo',
    kind: 'minion', race: 'mech', hp: 4, atk: 4, keywords: [],
    action: { type: 'guard', absorb_pct: 0 },
    zh_desc: '4 攻 / 4 血。机械。战吼：场上的机械牌获得 +4/+4。', en_desc: '4 Attack / 4 Health. Mech. Battlecry: your Mechs gain +4/+4.',
  },
  {
    id: 'summon_mech_bunny', zh: '机械蹦蹦兔', en: 'Mech Bunny',
    kind: 'minion', race: 'mech', hp: 1, atk: 1, keywords: [],
    action: { type: 'guard', absorb_pct: 0 },
    zh_desc: '1 攻 / 1 血。机械。本场战斗中每打出一张机械蹦蹦兔，场上的机械获得 +2/+2。', en_desc: '1 Attack / 1 Health. Mech. Each Mech Bunny played gives your Mechs +2/+2 this combat.',
  },
  {
    id: 'summon_war_machine', zh: '战争机器', en: 'War Machine',
    kind: 'minion', race: 'mech', hp: 1, atk: 1, keywords: [],
    action: { type: 'guard', absorb_pct: 0 },
    on_draw_mech: { atk: 3, hp: 3 },
    zh_desc: '1 攻 / 1 血。机械。超限（4）。在场时，你每抽到一张机械随从牌，它获得 +3/+3。', en_desc: '1 Attack / 1 Health. Mech. Overload (4). Whenever you draw a Mech, gain +3/+3.',
  },
  {
    id: 'summon_rusty_shield', zh: '生锈的叹息之盾', en: 'Rusty Sighing Shield',
    kind: 'minion', race: 'mech', hp: 4, atk: 0, keywords: ['taunt', 'divine_shield'],
    action: { type: 'guard', absorb_pct: 50 },
    deathrattle: [{ op: 'trigger_poison_once', target: 'all_enemies' }],
    zh_desc: '0 攻 / 4 血。机械。挑衅。金身。敌方触发中毒时自身加等量生命。死歌：立刻触发敌方全体中毒一次。', en_desc: '0 Attack / 4 Health. Mech. Taunt. Divine Shield. Gains HP when enemies take Poison. Deathrattle: trigger all enemies\' Poison once.',
  },
  {
    id: 'summon_mark999', zh: '马克999', en: 'Mark 999',
    kind: 'minion', race: 'mech', hp: 12, atk: 8, keywords: ['divine_shield', 'multi'],
    action: { type: 'attack', damage: 8, target: 'single_enemy' },
    deathrattle: [{ op: 'damage', amount: 20, target: 'all_enemies', ignore_block: true }],
    zh_desc: '8 攻 / 12 血。机械。战吼：你获得 10 点力量。金身。连击。死歌：对敌方全体造成 20 点伤害（无视格挡）。', en_desc: '8 Attack / 12 Health. Mech. Battlecry: gain 10 Strength. Divine Shield. Multi. Deathrattle: deal 20 to all enemies, ignoring Block.',
  },
];
