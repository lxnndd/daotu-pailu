// v43 遗物忠实化补丁（第九批：白银熔炉 / 美味饼干 / 捕梦网）
// 依赖 v39 引擎：白银熔炉 flags（前 3 次奖励升级 + 首宝箱空）、upgrade_card_choose 自选、card_reward_pick 队列。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_silver_crucible: {
    trigger: 'passive', effects: [],
    zh_desc: '前 3 次卡牌奖励中的牌全部已升级，且第一个宝箱为空。',
    note: '忠实：前 3 次奖励升级 + 首个宝箱为空（run.flags 计数）',
  },
  relic_yummy_cookie: {
    trigger: 'pick_up', effects: [{ op: 'upgrade_card_choose', count: 4 }],
    zh_desc: '拾取时，升级牌组中任意 4 张牌。',
    note: '忠实：自选升级 4 张（pendingChoice upgrade 4）',
  },
  relic_dream_catcher: {
    trigger: 'rest',
    effects: [{ op: 'card_reward_pick', kinds: ['any'], title: '捕梦网' }],
    zh_desc: '在休息处休息时，可以选择 1 张牌加入牌组。',
    note: '近似：休息时挂起 1 次三选一（原版从全部牌中自选 1 张）',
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
console.log(`v43 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
