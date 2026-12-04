// v39 遗物忠实化补丁（第四批：free 参数接线 / 剃刀牙 / 迷失鬼火 / 巨大扭蛋 / 涅奥护符）
// 依赖 v39 引擎改动：add_random_card 的 count/free、search_draw_pile 的 free、
// 基础防御牌 tag:defense、剃刀牙本场升级特判、add_card 的 basic_attack/basic_defense。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_razor_tooth: {
    trigger: 'passive', effects: [],
    zh_desc: '你打出的攻击牌与技能牌在本场战斗内被视为已升级。',
    note: '忠实：打出的攻击/技能牌本场视为升级（playCard 特判）',
  },
  relic_lost_wisp: {
    trigger: 'passive', effects: [],
    extra_triggers: [{ trigger: 'on_play_power', effects: [{ op: 'damage', amount: 8, target: 'all_enemies' }] }],
    zh_desc: '每当你打出能力牌，对所有敌人造成 8 点伤害。',
    note: '忠实：每打出能力牌全体 8 伤害（extra_triggers on_play_power）',
  },
  relic_vexing_puzzlebox: {
    trigger: 'combat_start',
    effects: [{ op: 'add_random_card', count: 1, to: 'hand', free: true }],
    zh_desc: '战斗开始时，将 1 张随机牌加入手牌，本场可免费打出。',
    note: '近似：随机 1 张牌入手且整场免费（原版为本回合内免费）',
  },
  relic_crossbow: {
    trigger: 'turn_start',
    effects: [{ op: 'add_random_card', rarity: 'common', type: 'attack', to: 'hand', free: true }],
    zh_desc: '回合开始时，将 1 张随机攻击牌加入手牌，本回合可免费打出。',
    note: '忠实：随机攻击牌入手且免费（free 参数）',
  },
  relic_jeweled_mask: {
    trigger: 'combat_start',
    effects: [{ op: 'search_draw_pile', card_type: 'power', free: true }],
    zh_desc: '战斗开始时，将抽牌堆中 1 张随机能力牌加入手牌，本场可免费打出。',
    note: '忠实：抽牌堆随机能力牌入手且免费（free 参数）',
  },
  relic_hefty_tablet: {
    trigger: 'pick_up',
    effects: [{ op: 'grant_rare_card_choice', count: 3 }, { op: 'add_card', card_id: 'curse_pain', to: 'deck' }],
    zh_desc: '拾取时，从 3 张稀有牌中选择 1 张加入牌组，并加入 1 张「受伤」。',
    note: '忠实：稀有牌三选一（pendingRareChoice）+ 受伤诅咒',
  },
  relic_large_capsule: {
    trigger: 'pick_up',
    effects: [
      { op: 'grant_relic', count: 2 },
      { op: 'add_card', basic_attack: true },
      { op: 'add_card', basic_defense: true },
    ],
    zh_desc: '拾取时，获得 2 件随机遗物，并加入 1 张「打击」与 1 张「防御」。',
    note: '忠实：2 件遗物 + 当前职业基础打击/防御各 1 张',
  },
  relic_ghost_seed: {
    trigger: 'passive', effects: [], passives: { ethereal_basics: true },
    zh_desc: '打击与防御获得「虚无」。',
    note: '忠实：所有基础打击/防御每场战斗获得虚无（效果等价于永久改牌组）',
  },
  relic_neows_talisman: {
    trigger: 'pick_up',
    effects: [
      { op: 'upgrade_cards_with_tag', tag: 'strike', count: 1 },
      { op: 'upgrade_cards_with_tag', tag: 'defense', count: 1 },
    ],
    zh_desc: '拾取时，升级 1 张「打击」和 1 张「防御」。',
    note: '忠实：按 tag 升级 1 张打击 + 1 张防御（基础防御牌已补 tag:defense）',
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
console.log(`v39 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
