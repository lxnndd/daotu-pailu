// v53：按用户口径修正 —— 眩晕状态接入吹哨 / 切肉刀 删除 2 张 +5 最大生命 / 龙涎香 50% 回复 + 额外回合
// 依赖 v50 引擎：stun 状态（敌人跳过行动）、restCook（2 张）、potion_ambergris（heal_pct_max + extra_turn）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_meat_cleaver: {
    trigger: 'rest', effects: [],
    zh_desc: '在休息处可以进行「烹饪」（每个休息处限 1 次）：删除 2 张牌，永久 +5 最大生命。',
    note: '忠实：每休息处 1 次，删除 2 张牌并永久 +5 最大生命（用户口径）',
  },
  relic_tanxs_whistle: {
    trigger: 'pick_up', effects: [{ op: 'add_card', card_id: 'special_whistle' }],
    zh_desc: '拾取时，将 1 张「吹哨」加入牌组。',
    note: '忠实：加入「吹哨」（2 费 33 伤 + 1 层眩晕、消耗）；眩晕已做成状态（敌人跳过下回合行动）',
  },
  relic_neows_sacrifice: {
    trigger: 'pick_up',
    effects: [
      { op: 'grant_specific_potion', potion_id: 'potion_ambergris' },
      { op: 'add_card', card_id: 'curse_guilty' },
    ],
    zh_desc: '拾取时，获得 1 瓶「龙涎香」，并将 1 张「愧疚」加入牌组。',
    note: '忠实：专属药水「龙涎香」（回复 50% 最大生命；战斗中使用额外进行一个回合）+ 愧疚诅咒',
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
console.log(`v53 修正：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
