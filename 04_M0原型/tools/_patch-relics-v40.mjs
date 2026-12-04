// v40 遗物忠实化补丁（第五批：休息后下一场能量 / 石之剑变身）
// 依赖 v40 引擎改动：run.flags.restedLastNode + state.__afterRest（bot/template 注入）、
// relicConditionOk 的 after_rest 条件、run 层 remove_self_relic op。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_venerable_tea_set: {
    trigger: 'combat_start', condition: { type: 'after_rest' },
    effects: [{ op: 'gain_energy', amount: 2 }],
    zh_desc: '休息后的下一场战斗开始时，额外获得 2 点能量。',
    note: '忠实：仅休息后的下一场战斗 +2 能量（after_rest 条件）',
  },
  relic_venerable_tea_set_fake: {
    trigger: 'combat_start', condition: { type: 'after_rest' },
    effects: [{ op: 'gain_energy', amount: 1 }],
    zh_desc: '休息后的下一场战斗开始时，额外获得 1 点能量。',
    note: '忠实：仅休息后的下一场战斗 +1 能量（after_rest 条件）',
  },
  relic_sword_of_stone: {
    trigger: 'combat_win', condition: { type: 'elite_count_mod', value: 5 },
    effects: [{ op: 'remove_self_relic' }, { op: 'grant_relic', count: 1 }],
    zh_desc: '击败 5 名精英后，此遗物变化为一件强力遗物。',
    note: '近似：达成条件后移除自身并给 1 件随机遗物（原版是固定的强力遗物）',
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
console.log(`v40 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
