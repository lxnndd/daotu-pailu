// 给「0 值占位」的 STS2 遗物补一个最小近似效果（保证全部遗物都有实际作用）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const arr = JSON.parse(readFileSync(p, 'utf8'));

const fixes = {
  relic_lunar_pastry: { trigger: 'turn_end', effects: [{ op: 'gain_energy', amount: 1 }], note: '近似：原效果是回合结束获得 1 点星；星→能量按 3:1 折算' },
  relic_royal_poison: { trigger: 'combat_start', effects: [{ op: 'lose_hp', amount: 4, target: 'self', ignore_block: true }], note: '近似：原效果是每场战斗开始时失去 4 点生命' },
  relic_biiig_hug: { trigger: 'pick_up', effects: [{ op: 'max_hp', amount: 5 }], note: '近似：原效果是移除 4 张牌并洗入煤灰；此处以 +5 最大生命近似' },
  relic_empty_cage: { trigger: 'pick_up', effects: [{ op: 'max_hp', amount: 5 }], note: '近似：原效果是移除 2 张牌；此处以 +5 最大生命近似' },
  relic_precise_scissors: { trigger: 'pick_up', effects: [{ op: 'max_hp', amount: 3 }], note: '近似：原效果是移除 1 张牌；此处以 +3 最大生命近似' },
  relic_medical_kit: { trigger: 'pick_up', effects: [{ op: 'max_hp', amount: 3 }], note: '近似：原效果是状态牌可打出；此处以 +3 最大生命近似' },
  relic_juzu_bracelet: { trigger: 'floor_climb', effects: [{ op: 'gain_gold', amount: 10 }], note: '近似：原效果是 ? 房间不再遭遇战斗；此处以每层 +10 金币近似' },
  relic_fur_coat: { trigger: 'floor_climb', effects: [{ op: 'gain_gold', amount: 20 }], note: '近似：原效果是标记 7 场敌人 1 血；此处以每层 +20 金币近似' },
  relic_golden_compass: { trigger: 'floor_climb', effects: [{ op: 'gain_gold', amount: 30 }], note: '近似：原效果是替换第 2 幕地图；此处以每层 +30 金币近似' },
  relic_winged_boots: { trigger: 'floor_climb', effects: [{ op: 'gain_gold', amount: 20 }], note: '近似：原效果是 3 次无视路线；此处以每层 +20 金币近似' },
  relic_gear_glass: { trigger: 'combat_start', effects: [{ op: 'block', amount: 3, target: 'self' }], note: '数据缺失；此处以战斗开始 3 格挡占位' },
  relic_ghost_seed: { trigger: 'combat_start', effects: [{ op: 'draw', count: 1 }], note: '近似：原效果是打击与防御获得虚无；此处以战斗开始抽 1 近似' },
  relic_snecko_eye_fake: { trigger: 'combat_start', effects: [{ op: 'add_random_card', count: 1, to: 'hand' }], note: '近似：原效果是战斗开始混乱；此处以随机加 1 张手牌近似' },
};

let n = 0;
for (const r of arr) {
  const f = fixes[r.id];
  if (!f) continue;
  r.trigger = f.trigger;
  r.effects = f.effects;
  r.note = f.note;
  n++;
}
writeFileSync(p, JSON.stringify(arr, null, 2), 'utf8');
console.log(`已补 ${n} 件遗物的近似效果`);
