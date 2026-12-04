// v37 遗物忠实化补丁（第三批：常驻被动补全 / 限时遗物 / 回合条件 / 引擎特判）
// 依赖 v36 新增字段与机制：lastTurnAttacksPlayed / nextTurnBlock / lastExhaustedCardId /
// card_type_first_this_turn 条件 / block_next_turn / copy_last_exhausted_card / playable_status /
// ethereal_basics / draw_per_combat_minus / card_added_copy / nth_card_free / gold_to_maxhp /
// multihit_first_card / vigor(赤牛) / first_turn_skip。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  // ── 修正「条件恒真」的缺陷 ──
  relic_art_of_war: {
    trigger: 'turn_start',
    condition: { type: 'last_turn_attacks_at_most', value: 0 },
    effects: [{ op: 'gain_energy', amount: 1 }],
    zh_desc: '若你上回合没有打出攻击牌，本回合额外获得 1 点能量。',
    note: '忠实：上回合未出攻击才 +1 能量（修复此前条件恒真的缺陷）',
  },

  // ── 常驻被动（去近似）──
  relic_akabeko: {
    trigger: 'passive', effects: [],
    zh_desc: '战斗开始时获得 8 点活力：下一张攻击牌额外造成 8 点伤害。',
    note: '忠实：本场下一张攻击牌 +8 伤害（damage.ts 特判「活力」）',
  },
  relic_belt_buckle: {
    trigger: 'passive', effects: [], passives: { dex_when_no_potion: 2 },
    zh_desc: '当你没有药水时，获得 2 点敏捷。',
    note: '忠实：无药水时 +2 敏捷（passives.dex_when_no_potion）',
  },
  relic_medical_kit: {
    trigger: 'passive', effects: [], passives: { playable_status: true },
    zh_desc: '状态牌可以打出，打出后会被消耗。',
    note: '忠实：状态牌可打出并消耗（passives.playable_status）',
  },
  relic_ghost_seed: {
    trigger: 'passive', effects: [], passives: { ethereal_basics: true },
    zh_desc: '打击与防御获得「虚无」（本场战斗）。',
    note: '近似：本场战斗内基础牌获得虚无（原版永久改牌组）',
  },
  relic_big_mushroom: {
    trigger: 'pick_up',
    effects: [{ op: 'max_hp', amount: 20 }],
    passives: { draw_per_combat_minus: 2 },
    zh_desc: '拾取时最大生命 +20；每场战斗开始时少抽 2 张牌。',
    note: '忠实：最大生命 +20 且每场少抽 2 张（passives.draw_per_combat_minus）',
  },
  relic_bing_bong: {
    trigger: 'passive', effects: [], passives: { card_added_copy: true },
    zh_desc: '每当你往牌组中加入 1 张牌，额外加入 1 张相同的牌。',
    note: '忠实：加牌时额外复制 1 张（passives.card_added_copy）',
  },
  relic_dingy_rug: {
    trigger: 'passive', effects: [],
    zh_desc: '卡牌奖励可以包含无色牌。',
    note: '忠实：卡牌奖励池本就包含中立/无色牌（run.ts cardPoolOf）',
  },
  relic_brilliant_scarf: {
    trigger: 'passive', effects: [], passives: { nth_card_free: 5 },
    zh_desc: '每回合从手牌打出的第 5 张牌费用为 0。',
    note: '忠实：每回合第 5 张牌免费（passives.nth_card_free）',
  },
  relic_dragon_fruit: {
    trigger: 'passive', effects: [], passives: { gold_to_maxhp: 1 },
    zh_desc: '每当你获得金币，最大生命 +1。',
    note: '忠实：每获得一次金币最大生命 +1（passives.gold_to_maxhp）',
  },
  relic_throwing_axe: {
    trigger: 'passive', effects: [], passives: { multihit_first_card: true },
    zh_desc: '每场战斗中你打出的第一张牌会额外结算一次。',
    note: '忠实：本场第一张牌额外结算一次（passives.multihit_first_card）',
  },
  relic_ember_tea: {
    trigger: 'combat_start',
    effects: [{ op: 'apply_status', status: 'strength', stacks: 2, target: 'self' }],
    zh_desc: '接下来 5 场战斗开始时获得 2 点力量。',
    note: '忠实：5 场战斗内每场开始 +2 力量（run.ts flags 计时，用完移除）',
  },
  relic_pumpkin_candle: {
    trigger: 'turn_start',
    effects: [{ op: 'gain_energy', amount: 1 }],
    zh_desc: '每回合 +1 能量；5 场战斗后熄灭。',
    note: '近似：每回合 +1 能量且 5 场后失效；「休息处添火」未实现',
  },
  relic_whispering_earring: {
    trigger: 'turn_start',
    effects: [{ op: 'gain_energy', amount: 1 }],
    passives: { first_turn_skip: true },
    zh_desc: '每回合 +1 能量，但第一回合会被瓦库接管。',
    note: '近似：第一回合跳过（不发能量/不抽牌）；瓦库行为未模拟',
  },
  relic_cursed_kettle: {
    trigger: 'combat_win', condition: { type: 'enemy_is_elite' },
    effects: [{ op: 'upgrade_random_cards', count: 1 }],
    zh_desc: '每击败 1 名精英后，本幕其余精英战斗开始时获得 3 点力量。',
    note: '近似：精英战后随机升级 1 张（「后续精英 +3 力量」需要跨战斗注入）',
  },

  // ── 回合条件 / 新 op ──
  relic_self_forming_clay: {
    trigger: 'on_lose_hp', limit: { per_turn: true },
    effects: [{ op: 'block_next_turn', amount: 3 }],
    zh_desc: '每回合第一次失去生命时，下回合获得 3 点格挡。',
    note: '忠实：每回合首次失血 → 下回合 3 格挡（block_next_turn）',
  },
  relic_burning_sticks: {
    trigger: 'on_exhaust', limit: { once_per_combat: true },
    condition: { type: 'card_type', value: 'skill' },
    effects: [{ op: 'copy_last_exhausted_card' }],
    zh_desc: '每场战斗第一次消耗技能牌时，将其复制品加入手牌。',
    note: '忠实：本场首次消耗技能牌 → 复制入手',
  },
  relic_rainbow_ring: {
    trigger: 'passive', effects: [],
    extra_triggers: [
      { trigger: 'on_card_played', condition: { type: 'card_type_first_this_turn', value: 'attack' }, effects: [{ op: 'apply_status', status: 'strength', stacks: 1, target: 'self' }, { op: 'apply_status', status: 'dexterity', stacks: 1, target: 'self' }] },
      { trigger: 'on_card_played', condition: { type: 'card_type_first_this_turn', value: 'skill' }, effects: [{ op: 'apply_status', status: 'strength', stacks: 1, target: 'self' }, { op: 'apply_status', status: 'dexterity', stacks: 1, target: 'self' }] },
      { trigger: 'on_card_played', condition: { type: 'card_type_first_this_turn', value: 'power' }, effects: [{ op: 'apply_status', status: 'strength', stacks: 1, target: 'self' }, { op: 'apply_status', status: 'dexterity', stacks: 1, target: 'self' }] },
    ],
    zh_desc: '每回合首次各打出 1 张攻击/技能/能力牌时，获得 1 点力量和 1 点敏捷。',
    note: '忠实：每回合各类型首张牌 +1 力量 +1 敏捷（3 条 extra_triggers）',
  },
  relic_mr_struggles: {
    trigger: 'turn_start',
    effects: [{ op: 'damage', amount: 0, amount_from_turn: true, target: 'all_enemies' }],
    zh_desc: '回合开始时，对所有敌人造成等于当前回合数的伤害。',
    note: '忠实：伤害等于当前回合数（amount_from_turn）',
  },
  relic_crossbow: {
    trigger: 'turn_start',
    effects: [
      { op: 'add_random_card', rarity: 'common', type: 'attack', to: 'hand' },
      { op: 'cost_zero_random_hand' },
    ],
    zh_desc: '回合开始时，将 1 张随机攻击牌加入手牌；本回合有 1 张手牌费用为 0。',
    note: '近似：随机攻击牌入手忠实；免费的是随机手牌而非新抽到的那张',
  },
  relic_jeweled_mask: {
    trigger: 'combat_start',
    effects: [
      { op: 'search_draw_pile', card_type: 'power' },
      { op: 'cost_zero_random_hand' },
    ],
    zh_desc: '战斗开始时，将抽牌堆中 1 张随机能力牌加入手牌（本场可免费打出）。',
    note: '近似：能力牌入手忠实；免费的是随机手牌（本回合）',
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
console.log(`v37 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
