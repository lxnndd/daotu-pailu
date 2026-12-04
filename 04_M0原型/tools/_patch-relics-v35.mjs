// v35 遗物忠实化补丁（第一批：常驻被动 / 负面半句 / 常驻攻击加成 / 首次触发类）
// 只改 03_数据与原型/参考/STS2_遗物_映射.json，改完再跑 _import-relics-sts2.mjs 重新生成 entities.mjs。
// 约定：note 以「忠实：」开头表示与原著语义一致；仍有余量写「近似：原因」。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  // ── 能量 + 负面半句（passives）──
  relic_bowler_hat: {
    trigger: 'passive', effects: [], passives: { gold_mul: 1.25 },
    zh_desc: '获得的金币 +25%。',
    note: '忠实：金币获取 +25%（引擎 gainGold 统一倍率）',
  },
  relic_ectoplasm: {
    passives: { no_gold: true },
    zh_desc: '每回合 +1 能量，但不能再获得金币。',
    note: '忠实：每回合 +1 能量且不能再获得金币（passives.no_gold）',
  },
  relic_sozu: {
    passives: { no_potion: true },
    zh_desc: '每回合 +1 能量，但不能再获得药水。',
    note: '忠实：每回合 +1 能量且不能再获得药水（passives.no_potion）',
  },
  relic_philosophers_stone: {
    extra_triggers: [{ trigger: 'combat_start', effects: [{ op: 'apply_status', status: 'strength', stacks: 1, target: 'all_enemies' }] }],
    zh_desc: '每回合 +1 能量，所有敌人开局 +1 力量。',
    note: '忠实：每回合 +1 能量且所有敌人开局 +1 力量',
  },
  relic_spiked_gauntlets: {
    passives: { power_cost_plus: 1 },
    zh_desc: '每回合 +1 能量，能力牌耗能 +1。',
    note: '忠实：每回合 +1 能量且能力牌耗能 +1（passives.power_cost_plus）',
  },
  relic_velvet_choker: {
    passives: { max_cards_per_turn: 6 },
    zh_desc: '每回合 +1 能量，但每回合最多打出 6 张牌。',
    note: '忠实：每回合 +1 能量且每回合最多打出 6 张牌（passives.max_cards_per_turn）',
  },
  relic_snecko_eye: {
    passives: { confused: true },
    zh_desc: '每回合额外抽 2 张牌，战斗开始时获得混乱（抽到的牌费用随机）。',
    note: '忠实：每回合额外抽 2 张且战斗开始获得混乱（passives.confused）',
  },
  relic_fiddle: {
    passives: { no_draw_mid_turn: true },
    zh_desc: '每回合额外抽 2 张牌，但回合开始后不能再抽牌。',
    note: '忠实：每回合额外抽 2 张，但回合进行中不能再抽牌（passives.no_draw_mid_turn）',
  },
  relic_blessed_antler: {
    extra_triggers: [{ trigger: 'combat_start', effects: [{ op: 'add_card', card_id: 'status_dazed', count: 3, to: 'draw_pile' }] }],
    zh_desc: '每回合 +1 能量，战斗开始时洗入 3 张「晕眩」。',
    note: '忠实：每回合 +1 能量且战斗开始时洗入 3 张晕眩',
  },
  relic_blood_soaked_rose: {
    extra_triggers: [{ trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'curse_enthralled', count: 1 }] }],
    zh_desc: '每回合 +1 能量，拾取时加入 1 张「执迷」。',
    note: '忠实：每回合 +1 能量，拾取时加入 1 张执迷',
  },
  relic_prismatic_gem: {
    zh_desc: '每回合 +1 能量，卡牌奖励可以包含其他角色的牌。',
    note: '近似：每回合 +1 能量已实现；「奖励包含其他颜色」需要卡牌颜色体系，未实现',
  },
  relic_yummy_cookie: {
    zh_desc: '拾取时，升级 4 张牌。',
    note: '近似：升级 4 张随机牌（原版为休息处自选 4 张，待自选面板扩展）',
  },

  // ── 常驻格挡 / 能量保留 ──
  relic_sturdy_clamp: {
    trigger: 'passive', effects: [], passives: { block_retain: 10 },
    zh_desc: '回合结束时最多保留 10 点格挡。',
    note: '忠实：最多 10 点格挡可跨回合保留（passives.block_retain）',
  },
  relic_diamond_diadem: {
    passives: { block_retain: 20 },
    zh_desc: '战斗开始时获得 20 点格挡，该格挡在第 2 回合开始前不被移除。',
    note: '忠实：开局 20 点格挡保留到第 2 回合（passives.block_retain）',
  },
  relic_ice_cream: {
    trigger: 'passive', effects: [], passives: { energy_retain: true },
    zh_desc: '能量可以跨回合保留。',
    note: '忠实：能量可跨回合保留（passives.energy_retain）',
  },
  relic_tungsten_rod: {
    trigger: 'passive', effects: [],
    zh_desc: '每当你失去生命时，少失去 1 点。',
    note: '忠实：每次失去生命 -1（damage.ts 特判）',
  },
  relic_paper_phrog: {
    trigger: 'passive', effects: [],
    zh_desc: '易伤敌人受到的伤害增加 75%（而非 50%）。',
    note: '忠实：易伤敌人受到 75% 额外伤害（damage.ts 特判）',
  },
  relic_paper_krane: {
    trigger: 'passive', effects: [],
    zh_desc: '虚弱敌人造成的伤害减少 40%（而非 25%）。',
    note: '忠实：虚弱敌人造成 40% 更少伤害（damage.ts 特判）',
  },
  relic_white_beast_statue: {
    trigger: 'passive', effects: [],
    zh_desc: '战斗奖励必定出现药水。',
    note: '忠实：战斗奖励必定出现药水（run.ts finishBattle 特判）',
  },
  relic_winged_boots: {
    trigger: 'passive', effects: [],
    zh_desc: '获得 3 次无视路线限制的机会。',
    note: '忠实：3 次无视路线（run.ts flags.wingedBoots）',
  },

  // ── 常驻攻击加成 ──
  relic_red_skull: {
    trigger: 'passive', effects: [],
    zh_desc: '生命值不高于 50% 时，攻击牌额外造成 3 点伤害。',
    note: '忠实：生命 ≤50% 时常驻 +3 攻击伤害（damage.ts 特判）',
  },
  relic_strike_dummy: {
    trigger: 'passive', effects: [], passives: { strike_flat: 3 },
    zh_desc: '名称含「打击」的牌额外造成 3 点伤害。',
    note: '忠实：打击类牌 +3 伤害（passives.strike_flat，按 tag:strike 判定）',
  },
  relic_strike_dummy_fake: {
    trigger: 'passive', effects: [], passives: { strike_flat: 1 },
    zh_desc: '名称含「打击」的牌额外造成 1 点伤害。',
    note: '忠实：打击类牌 +1 伤害（passives.strike_flat）',
  },
  relic_miniature_cannon: {
    trigger: 'passive', effects: [], passives: { attack_flat_upgraded: 3 },
    zh_desc: '已升级的攻击牌额外造成 3 点伤害。',
    note: '忠实：已升级攻击牌 +3 伤害（passives.attack_flat_upgraded）',
  },
  relic_the_boot: {
    trigger: 'passive', effects: [], passives: { boot_min: 5 },
    zh_desc: '你造成的未被格挡的攻击伤害不会低于 5 点。',
    note: '忠实：未被格挡伤害 ≤4 时提升到 5（passives.boot_min）',
  },
  relic_pen_nib: {
    trigger: 'passive', effects: [], passives: { pen_nib: true },
    zh_desc: '每第 10 张攻击牌造成双倍伤害。',
    note: '忠实：每 10 张攻击牌双倍伤害（passives.pen_nib）',
  },
  relic_chemical_x: {
    trigger: 'passive', effects: [], passives: { x_cost_bonus: 2 },
    zh_desc: 'X 费牌的效果数值 +2。',
    note: '忠实：X 费牌效果数值 +2（passives.x_cost_bonus，伤害/格挡）',
  },
  relic_snecko_skull: {
    trigger: 'passive', effects: [], passives: { envenom_bonus: 1 },
    zh_desc: '每次对敌人施加中毒时，额外 +1 层。',
    note: '忠实：施加中毒时 +1 层（passives.envenom_bonus）',
  },
  relic_vambrace: {
    trigger: 'passive', effects: [], passives: { first_block_double: true },
    zh_desc: '每场战斗中第一次通过卡牌获得格挡时，数值翻倍。',
    note: '忠实：每场首次从卡牌获得格挡翻倍（passives.first_block_double）',
  },
  relic_beating_remnant: {
    trigger: 'passive', effects: [], passives: { hp_loss_cap_turn: 20 },
    zh_desc: '每回合你失去的生命值不超过 20 点。',
    note: '忠实：单回合失去生命上限 20（passives.hp_loss_cap_turn）',
  },

  // ── 首次触发 / 每次触发类（extra_triggers + once_per_combat）──
  relic_centennial_puzzle: {
    limit: { once_per_combat: true },
    zh_desc: '每场战斗第一次失去生命时，抽 3 张牌。',
    note: '忠实：每场战斗首次失去生命抽 3（limit.once_per_combat）',
  },
  relic_permafrost: {
    trigger: 'passive', effects: [],
    extra_triggers: [{ trigger: 'on_play_power', limit: { once_per_combat: true }, effects: [{ op: 'block', amount: 7, target: 'self' }] }],
    zh_desc: '每场战斗第一次打出能力牌时，获得 7 点格挡。',
    note: '忠实：本场首次能力牌获得 7 格挡（extra_triggers + once_per_combat）',
  },
  relic_game_piece: {
    zh_desc: '每当你打出能力牌，抽 1 张牌。',
    note: '忠实：每打出能力牌抽 1 张',
  },
  relic_mummified_hand: {
    trigger: 'passive', effects: [],
    extra_triggers: [{ trigger: 'on_play_power', effects: [{ op: 'cost_zero_random_hand' }] }],
    zh_desc: '每当你打出能力牌，手牌中随机 1 张本回合费用变为 0。',
    note: '忠实：能力牌 → 手牌随机 1 张本回合免费（cost_zero_random_hand）',
  },
  relic_unceasing_top: {
    trigger: 'passive', effects: [],
    extra_triggers: [{ trigger: 'on_card_played', condition: { type: 'hand_empty' }, effects: [{ op: 'draw', count: 1 }] }],
    zh_desc: '每当你的手牌为空时，抽 1 张牌。',
    note: '忠实：手牌为空时抽 1 张（on_card_played + hand_empty）',
  },
  relic_hand_drill: {
    trigger: 'passive', effects: [],
    zh_desc: '每当你突破敌人格挡时，给予其 2 层易伤。',
    note: '忠实：破格挡时给 2 层易伤（damage.ts 特判）',
  },
  relic_intimidating_helmet: {
    trigger: 'passive', effects: [],
    extra_triggers: [{ trigger: 'on_card_played', condition: { type: 'card_cost_at_least', value: 2 }, effects: [{ op: 'block', amount: 4, target: 'self' }] }],
    zh_desc: '每当你打出耗能 ≥2 的牌，获得 4 点格挡。',
    note: '忠实：打出耗能 ≥2 的牌获得 4 格挡（on_card_played + card_cost_at_least）',
  },
  relic_joss_paper: {
    trigger: 'count_trigger', count: { what: 'cards_exhausted', every: 5 },
    effects: [{ op: 'draw', count: 1 }],
    zh_desc: '每消耗 5 张牌，抽 1 张牌。',
    note: '忠实：每消耗 5 张抽 1（count_trigger cards_exhausted）',
  },
  relic_akabeko: {
    // 活力：下一张攻击牌 +8 伤害 → 用「战斗开始 8 点一次性攻击加成」近似
    zh_desc: '战斗开始时获得 8 点活力（下一张攻击牌额外造成 8 点伤害）。',
    note: '近似：8 点一次性攻击加成（原版「活力」为下一张攻击 +8，用首张攻击加伤近似）',
  },

  // ── 战斗奖励 / 休息 / 宝箱类（run 层钩子）──
  relic_meat_on_the_bone: {
    condition: { type: 'hp_below_pct', value: 50 },
    zh_desc: '战斗结束时若你的生命值不高于 50%，回复 12 点生命。',
    note: '忠实：战斗结束生命 ≤50% 时回复 12（run 层条件）',
  },
  relic_white_star: {
    trigger: 'combat_win', condition: { type: 'enemy_is_elite' },
    effects: [{ op: 'extra_card_reward', count: 2, rarity: 'rare' }],
    zh_desc: '精英敌人额外掉落 1 次稀有卡牌奖励。',
    note: '忠实：精英战额外 1 次卡牌奖励（extra_card_reward）',
  },
  relic_prayer_wheel: {
    trigger: 'combat_win', condition: { type: 'enemy_is_normal' },
    effects: [{ op: 'extra_card_reward', count: 2 }],
    zh_desc: '普通战斗额外掉落 1 次卡牌奖励。',
    note: '忠实：普通战斗额外 1 次卡牌奖励（extra_card_reward）',
  },
  relic_lava_lamp: {
    trigger: 'combat_win', condition: { type: 'no_damage_taken' },
    effects: [{ op: 'upgrade_next_reward' }],
    zh_desc: '若本场战斗未受到伤害，卡牌奖励中的牌全部已升级。',
    note: '忠实：未受伤则本次卡牌奖励全部升级（upgrade_next_reward）',
  },
  relic_regal_pillow: {
    trigger: 'passive', effects: [], passives: { rest_heal_bonus: 15 },
    zh_desc: '休息时额外回复 15 点生命。',
    note: '忠实：休息额外回复 15（passives.rest_heal_bonus）',
  },
  relic_shovel: {
    trigger: 'rest', effects: [{ op: 'grant_relic' }],
    zh_desc: '在休息处可以挖掘，获得 1 件随机遗物。',
    note: '忠实：休息时挖掘获得随机遗物（grant_relic）',
  },
  relic_dream_catcher: {
    trigger: 'rest', effects: [{ op: 'add_random_card', count: 1, rarity: 'common' }],
    zh_desc: '休息时，可以将 1 张牌加入牌组。',
    note: '近似：休息时随机加入 1 张普通牌（原版为自选，待休息面板扩展）',
  },
  relic_darkstone_periapt: {
    trigger: 'passive', effects: [],
    zh_desc: '每当你获得 1 张诅咒，最大生命 +6。',
    note: '忠实：获得诅咒时最大生命 +6（run.ts card_added 特判）',
  },
  relic_circlet: {
    zh_desc: '无任何效果（纯占位遗物）。',
    note: '忠实：无效果占位遗物',
  },
  relic_wongo_customer_appreciation_badge: {
    zh_desc: '无任何效果。',
    note: '忠实：无效果',
  },
  relic_the_merchants_rug_fake: {
    zh_desc: '劣质仿制品，无任何作用。',
    note: '忠实：劣质仿制品，无效果',
  },

  // ── 修正现有近似/错误实现 ──
  relic_lantern: {
    trigger: 'combat_start', effects: [{ op: 'gain_energy', amount: 1 }],
    zh_desc: '战斗第一回合额外获得 1 点能量。',
    note: '忠实：战斗第一回合 +1 能量（此前误做成每回合 +1）',
  },
  relic_candelabra: {
    trigger: 'turn_start', condition: { type: 'turn_number', value: 2 },
    effects: [{ op: 'gain_energy', amount: 2 }],
    zh_desc: '第 2 回合开始时获得 2 点能量。',
    note: '忠实：仅第 2 回合获得 2 能量（此前误做成每回合 +2）',
  },
  relic_gambling_chip: {
    trigger: 'combat_start', effects: [{ op: 'draw', count: 2 }],
    zh_desc: '战斗开始时，弃掉任意数量的牌，然后抽等量的牌。',
    note: '近似：开局额外抽 2 张（未做「弃任意张再抽等量」的交互）',
  },
  relic_the_courier: {
    trigger: 'passive', effects: [], passives: { shop_discount: 0.8, shop_restock: true },
    zh_desc: '商店商品不再售罄，且所有商品降价 20%。',
    note: '忠实：商店降价 20% 且购买后补货（passives.shop_discount / shop_restock）',
  },
  relic_membership_card: {
    trigger: 'passive', effects: [], passives: { shop_discount: 0.5 },
    zh_desc: '所有商店商品半价。',
    note: '忠实：商店 5 折（passives.shop_discount）',
  },
};

let n = 0;
const missing = [];
for (const r of relics) {
  const f = fixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  n++;
}
for (const id of Object.keys(fixes)) {
  if (!relics.some((r) => r.id === id)) missing.push(id);
}

writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log(`v35 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
