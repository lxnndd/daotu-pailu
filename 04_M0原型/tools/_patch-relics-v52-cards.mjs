// v52 造牌批：把「卡池缺 STS2 专有牌」的遗物改为指向新造的 special 牌（先古牌 + 遗物专属牌）
// 新增牌见 03_数据与原型/source/cards.special.mjs（12 张）与 source/potions.mjs（2 瓶）。
// 依赖 v48 引擎：upgrade_all_cards / reclaim_discard / next_turn_draw / card_id 条件 /
// grant_specific_potion / intangible 状态。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_jewelry_box: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_apotheosis' }],
    zh_desc: '拾取时，将 1 张「神化」加入牌组。',
    note: '忠实：加入先古牌「神化」（2 费升级本场所有牌）',
  },
  relic_storybook: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_brightest_flame' }],
    zh_desc: '拾取时，将 1 张「至亮之焰」加入牌组。',
    note: '忠实：加入先古牌「至亮之焰」（抽 2、+2 能量、失去 1 最大生命）',
  },
  relic_radiant_pearl: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_cold_light' }],
    zh_desc: '拾取时，将 1 张「冷光」加入牌组。',
    note: '忠实：加入「冷光」（0 费 +2 能量、保留、消耗）',
  },
  relic_neows_torment: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_neows_fury' }],
    zh_desc: '拾取时，将 1 张「涅奥之怒」加入牌组。',
    note: '忠实：加入「涅奥之怒」（1 费 10 伤 + 弃牌堆回收 2 张、消耗）',
  },
  relic_paels_horn: {
    trigger: 'pick_up',
    effects: [{ op: 'add_specific_card', card_ids: ['special_relax'], count: 2 }],
    zh_desc: '拾取时，将 2 张「放松」加入牌组。',
    note: '忠实：加入 2 张「放松」（3 费 15 格挡 + 下回合抽 2）',
  },
  relic_sere_talon: {
    trigger: 'pick_up',
    effects: [
      { op: 'add_random_curse', count: 2 },
      { op: 'add_specific_card', card_ids: ['special_wish'], count: 3 },
    ],
    zh_desc: '拾取时，将 2 张随机诅咒和 3 张「许愿」加入牌组。',
    note: '忠实：2 张随机诅咒 + 3 张「许愿」（0 费检索抽牌堆 1 张、消耗）',
  },
  relic_ninja_scroll: {
    trigger: 'combat_start',
    effects: [{ op: 'add_card', card_id: 'special_shiv', count: 3, to: 'hand' }],
    zh_desc: '战斗开始时，将 3 张「小刀」加入手牌。',
    note: '忠实：战斗开始加入 3 张小刀（0 费 4 伤、消耗）',
  },
  relic_helical_dart: {
    trigger: 'passive', effects: [],
    extra_triggers: [{
      trigger: 'on_card_played',
      condition: { type: 'card_id', value: 'special_shiv' },
      effects: [{ op: 'apply_status', status: 'dexterity', stacks: 1, target: 'self' }],
    }],
    zh_desc: '每当你打出「小刀」，本回合获得 1 点敏捷。',
    note: '忠实：打出小刀时本回合 +1 敏捷（on_card_played + card_id 条件）',
  },
  relic_dusty_tome: {
    trigger: 'pick_up',
    effects: [{
      op: 'add_specific_card',
      card_ids: ['special_apotheosis', 'special_apparition', 'special_chrysalis', 'special_metamorphosis'],
      count: 1,
    }],
    zh_desc: '拾取时，获得 1 张随机先古牌。',
    note: '忠实：从 4 张先古牌中随机获得 1 张',
  },
  relic_distinguished_cape: {
    trigger: 'pick_up',
    effects: [
      { op: 'max_hp', amount: -9 },
      { op: 'add_specific_card', card_ids: ['special_apparition'], count: 3 },
    ],
    zh_desc: '拾取时，失去 9 点最大生命，并将 3 张「灵体」加入牌组。',
    note: '忠实：最大生命 -9 + 3 张「灵体」（1 费获得无相、消耗）',
  },
  relic_petrified_toad: {
    trigger: 'pick_up', effects: [{ op: 'grant_specific_potion', potion_id: 'potion_stone_skin' }],
    zh_desc: '拾取时，获得 1 瓶「石肤药水」。',
    note: '忠实：获得专属药水「石肤药水」（+10 格挡；原版石头药水效果未公开，取同义石肤）',
  },
  relic_neows_sacrifice: {
    trigger: 'pick_up',
    effects: [
      { op: 'grant_specific_potion', potion_id: 'potion_ambergris' },
      { op: 'add_card', card_id: 'curse_guilty' },
    ],
    zh_desc: '拾取时，获得 1 瓶「龙涎香」，并将 1 张「愧疚」加入牌组。',
    note: '忠实：专属药水「龙涎香」+ 愧疚诅咒（龙涎香效果为自拟：+2 力量、回 10 生命）',
  },
  relic_byrdpip: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_byrd_swoop' }],
    zh_desc: '拾取时，将 1 张「异鸟扑击」加入牌组。',
    note: '近似：加入「异鸟扑击」（0 费 14 伤）忠实；「幼年异鸟在战斗中陪伴」无对应机制',
  },
  relic_tanxs_whistle: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_whistle' }],
    zh_desc: '拾取时，将 1 张「吹哨」加入牌组。',
    note: '近似：加入「吹哨」（2 费 33 伤、消耗）忠实；「眩晕」本作无对应状态，牌内以 2 层虚弱代替',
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
console.log(`v52 造牌批补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
