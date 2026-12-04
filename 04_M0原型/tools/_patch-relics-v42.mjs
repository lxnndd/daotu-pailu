// v42 遗物忠实化补丁（第八批：挂起式卡牌奖励队列 —— 星系仪/玻璃眼/失物盒/铅制镇纸等 9 件）
// 依赖 v38 引擎/UI：run.pendingCardRewards 队列 + 界面 showCardRewardPick + 机器人结算。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_orrery: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['any', 'any', 'any', 'any', 'any'], title: '星系仪' }],
    zh_desc: '拾取时，获得 5 次卡牌奖励（每次三选一，选 1 张加入牌组）。',
    note: '忠实：5 次三选一卡牌奖励（挂起队列，界面逐组选择）',
  },
  relic_glass_eye: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['common', 'common', 'uncommon', 'uncommon', 'rare'], title: '玻璃眼珠' }],
    zh_desc: '拾取时，获得 5 次卡牌奖励：2 组普通、2 组罕见、1 组稀有。',
    note: '忠实：2 普 + 2 罕 + 1 稀共 5 次三选一',
  },
  relic_lost_coffer: {
    trigger: 'pick_up',
    effects: [
      { op: 'card_reward_pick', kinds: ['any'], title: '失物盒' },
      { op: 'grant_potion', count: 1 },
    ],
    zh_desc: '拾取时，获得 1 次卡牌奖励和 1 瓶随机药水。',
    note: '忠实：1 次三选一卡牌奖励 + 1 瓶随机药水',
  },
  relic_lead_paperweight: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['colorless'], title: '铅制镇纸' }],
    zh_desc: '拾取时，从 3 张无色牌中选择 1 张加入牌组。',
    note: '近似：无色牌池三选一忠实；原版是 2 选 1',
  },
  relic_scroll_boxes: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['common', 'uncommon'], title: '卷轴箱' }],
    zh_desc: '拾取时，从 2 个卡牌包中选择（这里改为 2 次三选一奖励）。',
    note: '近似：2 个卡牌包 → 2 次三选一奖励（普通 + 罕见各一组）',
  },
  relic_sea_glass: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['any', 'any', 'any'], title: '海玻璃' }],
    zh_desc: '拾取时，查看来自其他角色的牌并任选加入牌组（这里改为 3 次三选一）。',
    note: '近似：15 张任选 → 3 次三选一；无跨职业牌池',
  },
  relic_demon_glass: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['any', 'any', 'any'], title: '恶魔玻璃' }],
    zh_desc: '拾取时，查看 15 张铁甲战士的牌并任选加入牌组（这里改为 3 次三选一）。',
    note: '近似：15 张任选 → 3 次三选一；铁甲战士以体修牌池近似',
  },
  relic_massive_scroll: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['any'], title: '巨大卷轴' }],
    zh_desc: '拾取时，获得 1 张牌加入牌组（单人版：三选一）。',
    note: '近似：本项目为单人，无「多人游戏牌」池，改为 1 次三选一',
  },
  relic_kaleidoscope: {
    trigger: 'pick_up',
    effects: [{ op: 'card_reward_pick', kinds: ['any', 'any'], title: '万花筒' }],
    zh_desc: '拾取时，获得 2 次来自其他角色的卡牌奖励（这里改为 2 次三选一）。',
    note: '近似：无跨职业奖励池，改为 2 次三选一',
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
console.log(`v42 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
