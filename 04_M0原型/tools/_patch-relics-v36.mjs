// v36 遗物忠实化补丁（第二批：每 N 场计数 / 药水生成 / 蛋类升级 / 战斗内钩子 / 奖励类）
// 只改 03_数据与原型/参考/STS2_遗物_映射.json，改完再跑 _import-relics-sts2.mjs。
// 依赖 v35 的 passives / extra_triggers，以及 v36 新增的 run 条件（all / act_number 等）、
// 新 op（exhaust_draw_top / copy_played_card_ethereal / copy_last_played_card / grant_* count /
// fill_potions / add_random_curse / upgrade_cards_with_tag / duplicate_card / upgrade_card_choose）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  // ── 每 N 场 / 计数类 ──
  relic_fishing_rod: {
    trigger: 'combat_win',
    condition: { type: 'all', of: [{ type: 'enemy_is_normal' }, { type: 'battle_count_mod', value: 3 }] },
    effects: [{ op: 'upgrade_random_cards', count: 1 }],
    zh_desc: '每 3 场普通战斗后，随机升级 1 张牌。',
    note: '忠实：每 3 场普通战斗随机升级 1 张（run 层组合条件）',
  },
  relic_war_hammer: {
    trigger: 'combat_win', condition: { type: 'enemy_is_elite' },
    effects: [{ op: 'upgrade_random_cards', count: 4 }],
    zh_desc: '每击败 1 名精英，随机升级 4 张牌。',
    note: '忠实：每击败精英随机升级 4 张',
  },
  relic_wongos_mystery_ticket: {
    trigger: 'combat_win', condition: { type: 'battle_count_mod', value: 5 },
    effects: [{ op: 'grant_relic', count: 3 }],
    zh_desc: '每 5 场战斗后，获得 3 件随机遗物。',
    note: '忠实：5 场战斗后获得 3 件随机遗物',
  },
  relic_lasting_candy: {
    trigger: 'combat_win', condition: { type: 'battle_count_mod', value: 2 },
    effects: [{ op: 'extra_card_reward', count: 1, type: 'power' }],
    zh_desc: '每 2 场战斗，卡牌奖励额外多 1 张能力牌。',
    note: '忠实：每两场战斗的卡牌奖励额外 +1 能力牌候选',
  },
  relic_black_star: {
    trigger: 'combat_win', condition: { type: 'enemy_is_elite' },
    effects: [{ op: 'grant_relic', count: 1 }],
    zh_desc: '精英敌人被击败时额外掉落 1 件遗物。',
    note: '忠实：精英战额外掉落 1 件遗物',
  },
  relic_lava_rock: {
    trigger: 'combat_win',
    condition: { type: 'all', of: [{ type: 'enemy_is_boss' }, { type: 'act_number', value: 1 }] },
    effects: [{ op: 'grant_relic', count: 2 }],
    zh_desc: '第一阶段 Boss 额外掉落 2 件遗物。',
    note: '忠实：第一阶段 Boss 额外 2 件遗物',
  },
  relic_small_capsule: {
    trigger: 'pick_up', effects: [{ op: 'grant_relic', count: 1 }],
    zh_desc: '拾取时，获得 1 件随机遗物。',
    note: '忠实：拾取时获得 1 件随机遗物',
  },
  relic_large_capsule: {
    trigger: 'pick_up',
    effects: [
      { op: 'grant_relic', count: 2 },
      { op: 'add_card', card_id: 'sword_strike' },
      { op: 'add_card', card_id: 'sword_guard' },
    ],
    zh_desc: '拾取时，获得 2 件随机遗物，并加入 1 张「打击」与 1 张「防御」。',
    note: '近似：2 件遗物忠实；打击/防御固定用剑修基础牌（原版按职业取各自基础牌）',
  },
  relic_calling_bell: {
    trigger: 'pick_up',
    effects: [{ op: 'grant_relic', count: 3 }, { op: 'add_random_curse', count: 1 }],
    zh_desc: '拾取时，获得 1 张独有诅咒和 3 件遗物。',
    note: '近似：3 件遗物忠实；「独有诅咒」用随机诅咒代替',
  },
  relic_neows_bones: {
    trigger: 'pick_up',
    effects: [{ op: 'grant_relic', count: 2 }, { op: 'add_random_curse', count: 1 }],
    zh_desc: '拾取时，获得 2 件随机涅奥遗物，并加入 1 张诅咒。',
    note: '近似：2 件遗物（无涅奥分类）+ 1 张随机诅咒',
  },
  relic_toy_box: {
    trigger: 'pick_up', effects: [{ op: 'grant_relic', count: 4 }],
    zh_desc: '拾取时，获得 4 件蜡制遗物（每 3 场战斗融化 1 件）。',
    note: '近似：拾取时获得 4 件随机遗物；蜡制融化的限时机制未实现',
  },
  relic_maw_bank: {
    trigger: 'floor_climb', effects: [{ op: 'gain_gold', amount: 12 }],
    zh_desc: '每攀爬 1 层获得 12 金币；一旦在商店消费，此效果永久失效。',
    note: '忠实：每层 +12 金币，商店消费后失效（run.ts 特判）',
  },

  // ── 药水生成类 ──
  relic_cauldron: {
    trigger: 'pick_up', effects: [{ op: 'grant_potion', count: 5 }],
    zh_desc: '拾取时，制作 5 瓶随机药水。',
    note: '忠实：拾取时获得 5 瓶随机药水',
  },
  relic_petrified_toad: {
    trigger: 'pick_up', effects: [{ op: 'grant_potion', count: 1 }],
    zh_desc: '拾取时，获得 1 瓶随机药水。',
    note: '近似：石头形状药水不存在，给 1 瓶随机药水',
  },
  relic_alchemical_coffer: {
    trigger: 'pick_up',
    effects: [{ op: 'potion_slots', amount: 4 }, { op: 'fill_potions' }],
    zh_desc: '拾取时，获得 4 个装满随机药水的药水栏位。',
    note: '忠实：+4 药水栏并立即用随机药水填满',
  },
  relic_phial_holster: {
    trigger: 'pick_up',
    effects: [{ op: 'potion_slots', amount: 1 }, { op: 'grant_potion', count: 2 }],
    zh_desc: '拾取时，获得 1 个药水栏位和 2 瓶随机药水。',
    note: '忠实：+1 药水栏 + 2 瓶随机药水',
  },
  relic_delicate_frond: {
    trigger: 'pick_up', effects: [{ op: 'fill_potions' }],
    zh_desc: '拾取时，用随机药水填满所有空药水栏位。',
    note: '忠实：填满所有空药水栏位',
  },
  relic_tiny_mailbox: {
    trigger: 'rest', effects: [{ op: 'grant_potion', count: 2 }],
    zh_desc: '在休息处休息时，获得 2 瓶随机药水。',
    note: '忠实：休息时获得 2 瓶随机药水',
  },

  // ── 拾取时失血/升级/复制/自选类 ──
  relic_fragrant_mushroom: {
    trigger: 'pick_up',
    effects: [{ op: 'lose_hp', amount: 15 }, { op: 'upgrade_random_cards', count: 2 }],
    zh_desc: '拾取时，失去 15 点生命，随机升级 2 张牌。',
    note: '忠实：拾取时失去 15 生命 + 随机升级 2 张',
  },
  relic_lees_waffle_fake: {
    trigger: 'pick_up', effects: [{ op: 'heal_pct', pct: 10 }],
    zh_desc: '拾取时，回复 10% 生命。',
    note: '忠实：回复 10% 最大生命',
  },
  relic_dollys_mirror: {
    trigger: 'pick_up', effects: [{ op: 'duplicate_card', count: 1 }],
    zh_desc: '拾取时，复制牌组中任意 1 张牌。',
    note: '忠实：拾取时复制 1 张牌（玩家自选）',
  },
  relic_pomander: {
    trigger: 'pick_up', effects: [{ op: 'upgrade_card_choose', count: 1 }],
    zh_desc: '拾取时，升级任意 1 张牌。',
    note: '忠实：拾取时升级 1 张牌（玩家自选）',
  },
  relic_neows_talisman: {
    trigger: 'pick_up',
    effects: [
      { op: 'upgrade_cards_with_tag', tag: 'strike', count: 1 },
      { op: 'upgrade_cards_with_tag', tag: 'defense', count: 1 },
    ],
    zh_desc: '拾取时，升级 1 张「打击」和 1 张「防御」。',
    note: '忠实：按 tag 升级 1 张打击 + 1 张防御',
  },
  relic_sand_castle: {
    trigger: 'pick_up', effects: [{ op: 'upgrade_random_cards', count: 6 }],
    zh_desc: '拾取时，随机升级 6 张牌。',
    note: '忠实：随机升级 6 张',
  },
  relic_arcane_scroll: {
    trigger: 'pick_up', effects: [{ op: 'add_random_card', count: 1, rarity: 'rare' }],
    zh_desc: '拾取时，获得 1 张随机稀有牌加入牌组。',
    note: '忠实：加入 1 张随机稀有牌',
  },
  relic_planisphere: {
    trigger: 'event_enter', effects: [{ op: 'heal', amount: 5 }],
    zh_desc: '进入「?」房间时，回复 5 点生命。',
    note: '忠实：进入问号房间回复 5 点',
  },
  relic_eternal_feather: {
    trigger: 'rest', effects: [],
    zh_desc: '休息时，牌组每 5 张牌额外回复 3 点生命。',
    note: '忠实：休息时按牌组每 5 张回 3（run.ts restHeal 特判）',
  },
  relic_lees_waffle: {
    zh_desc: '拾取时，最大生命 +7 并回满生命。',
    note: '忠实：最大生命 +7 并回满',
  },
  relic_royal_poison: {
    zh_desc: '每场战斗开始时失去 4 点生命。',
    note: '忠实：每场战斗开始失去 4 点生命',
  },

  // ── 蛋类：获得对应类型的牌时升级 ──
  relic_frozen_egg: {
    trigger: 'passive', effects: [],
    zh_desc: '获得能力牌时，将其升级。',
    note: '忠实：获得能力牌时升级（run.ts addCardToRunDeck 特判）',
  },
  relic_molten_egg: {
    trigger: 'passive', effects: [],
    zh_desc: '获得攻击牌时，将其升级。',
    note: '忠实：获得攻击牌时升级（run.ts addCardToRunDeck 特判）',
  },
  relic_toxic_egg: {
    trigger: 'passive', effects: [],
    zh_desc: '获得技能牌时，将其升级。',
    note: '忠实：获得技能牌时升级（run.ts addCardToRunDeck 特判）',
  },

  // ── 战斗内触发 / 条件类 ──
  relic_parrying_shield: {
    trigger: 'turn_end', condition: { type: 'block_at_least', value: 10 },
    effects: [{ op: 'damage', amount: 6, target: 'random_enemy' }],
    zh_desc: '回合结束时若你有至少 10 点格挡，对随机敌人造成 6 点伤害。',
    note: '忠实：回合末格挡 ≥10 时对随机敌人 6 伤害',
  },
  relic_screaming_flagon: {
    trigger: 'turn_end', condition: { type: 'hand_empty' },
    effects: [{ op: 'damage', amount: 20, target: 'all_enemies' }],
    zh_desc: '回合结束时若你的手牌为空，对所有敌人造成 20 点伤害。',
    note: '忠实：回合末无手牌时全体 20 伤害',
  },
  relic_orichalcum_fake: {
    trigger: 'turn_end', condition: { type: 'block_at_most', value: 0 },
    effects: [{ op: 'block', amount: 3, target: 'self' }],
    zh_desc: '回合结束时若你没有格挡，获得 3 点格挡。',
    note: '忠实：无格挡时回合末获得 3 格挡',
  },
  relic_bread: {
    trigger: 'turn_start', effects: [{ op: 'gain_energy', amount: 1 }],
    extra_triggers: [{ trigger: 'turn_start', condition: { type: 'turn_number', value: 1 }, effects: [{ op: 'gain_energy', amount: -2 }] }],
    zh_desc: '每回合 +1 能量，但第 1 回合会失去 2 点能量。',
    note: '忠实：每回合 +1 能量、第 1 回合额外 -2 能量',
  },
  relic_paels_flesh: {
    trigger: 'turn_start', condition: { type: 'turn_number_at_least', value: 3 },
    effects: [{ op: 'gain_energy', amount: 1 }],
    zh_desc: '从第 3 回合开始，每回合额外获得 1 点能量。',
    note: '忠实：第 3 回合起每回合 +1 能量',
  },
  relic_happy_flower_fake: {
    trigger: 'turn_start', condition: { type: 'turn_number_mod', value: 5 },
    effects: [{ op: 'gain_energy', amount: 1 }],
    zh_desc: '每 5 个回合获得 1 点能量。',
    note: '忠实：每 5 回合 +1 能量',
  },
  relic_pollinous_core: {
    trigger: 'turn_start', condition: { type: 'turn_number_mod', value: 4 },
    effects: [{ op: 'draw', count: 2 }],
    zh_desc: '每 4 个回合额外抽 2 张牌。',
    note: '忠实：每 4 回合抽 2',
  },
  relic_pocketwatch: {
    trigger: 'turn_start', condition: { type: 'last_turn_cards_at_most', value: 3 },
    effects: [{ op: 'draw', count: 3 }],
    zh_desc: '若你上回合打出的牌不超过 3 张，本回合额外抽 3 张。',
    note: '忠实：上回合 ≤3 张时本回合 +3 抽',
  },
  relic_paels_tears: {
    trigger: 'turn_start', condition: { type: 'last_turn_energy_at_least', value: 1 },
    effects: [{ op: 'gain_energy', amount: 2 }],
    zh_desc: '若你上回合结束时还有未花费的能量，本回合额外获得 2 点能量。',
    note: '忠实：上回合有剩余能量则本回合 +2 能量',
  },
  relic_snecko_eye_fake: {
    trigger: 'combat_start', passives: { confused: true },
    zh_desc: '战斗开始时获得混乱（抽到的牌费用随机）。',
    note: '忠实：战斗开始获得混乱',
  },
  relic_sling_of_courage: {
    trigger: 'combat_start', condition: { type: 'enemy_is_elite' },
    effects: [{ op: 'apply_status', status: 'strength', stacks: 2, target: 'self' }],
    zh_desc: '仅精英战开始时，获得 2 点力量。',
    note: '忠实：仅精英战开始 +2 力量',
  },
  relic_booming_conch: {
    trigger: 'combat_start', condition: { type: 'enemy_is_elite' },
    effects: [{ op: 'draw', count: 2 }, { op: 'gain_energy', amount: 1 }],
    zh_desc: '仅精英战开始时，额外抽 2 张牌并获得 1 点能量。',
    note: '忠实：仅精英战开始 +2 抽 +1 能量',
  },
  relic_toasty_mittens: {
    trigger: 'turn_start', effects: [{ op: 'exhaust_draw_top', strength: 1 }],
    zh_desc: '回合开始时，消耗抽牌堆顶 1 张牌并获得 1 点力量。',
    note: '忠实：回合开始消耗牌堆顶 + 1 力量',
  },
  relic_music_box: {
    trigger: 'on_attack_played', limit: { per_turn: true },
    effects: [{ op: 'copy_played_card_ethereal' }],
    zh_desc: '本回合打出第 1 张攻击牌时，将其「虚无」复制品加入手牌。',
    note: '忠实：每回合首张攻击牌的虚无复制品入手',
  },
  relic_history_course: {
    trigger: 'turn_start', effects: [{ op: 'copy_last_played_card' }],
    zh_desc: '回合开始时，将上回合最后打出的攻击/技能牌的复制品加入手牌。',
    note: '忠实：复制上回合最后打出的攻击/技能牌',
  },
  relic_bellows: {
    trigger: 'passive', effects: [],
    zh_desc: '本场战斗中第一次抽到的手牌全部升级。',
    note: '忠实：起手全部升级（engine startPlayerTurn 特判）',
  },
  relic_ruined_helmet: {
    trigger: 'passive', effects: [],
    zh_desc: '本场战斗中第一次获得力量时，数值翻倍。',
    note: '忠实：本场首次获得力量翻倍（effects.apply_status 特判）',
  },
  relic_unsettling_lamp: {
    trigger: 'passive', effects: [],
    zh_desc: '本场战斗中第一次施加负面状态时，效果翻倍。',
    note: '忠实：本场首次施加负面状态翻倍（effects.apply_status 特判）',
  },
  relic_demon_tongue: {
    trigger: 'passive', effects: [],
    zh_desc: '每回合第一次失去生命时，回复等量生命。',
    note: '忠实：每回合首次失血回复等量（effects.onPlayerLosesHp 特判）',
  },
  relic_the_abacus: {
    trigger: 'passive', effects: [],
    zh_desc: '每当你洗牌时，获得 6 点格挡。',
    note: '忠实：每次洗牌获得 6 格挡（engine 回合末特判）',
  },
};

let n = 0;
for (const r of relics) {
  const f = fixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  n++;
}
const missing = Object.keys(fixes).filter((id) => !relics.some((r) => r.id === id));
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log(`v36 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
