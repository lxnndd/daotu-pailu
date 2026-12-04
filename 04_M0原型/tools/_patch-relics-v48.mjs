// v48 遗物忠实化补丁（第十四批：浮木重掷 / 佩尔之眼空过回合 / 烦人机关盒本回合免费）
// 依赖 v44 引擎：rerollReward + finishBattle 设置 driftwoodRerolls；佩尔之眼 endPlayerTurn 特判；
// add_random_card 的 freeTurn 参数（仅本回合免费）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_driftwood: {
    trigger: 'passive', effects: [],
    zh_desc: '每次卡牌奖励可以重掷 1 次。',
    note: '忠实：每场战斗的卡牌奖励可重掷 1 次（奖励面板「重掷」按钮）',
  },
  relic_paels_eye: {
    trigger: 'passive', effects: [],
    zh_desc: '每场战斗第一次空过回合时，消耗所有手牌并获得一个额外回合。',
    note: '忠实：空过回合（未出牌就结束）消耗手牌并立刻再来一个回合（敌人不行动）',
  },
  relic_vexing_puzzlebox: {
    trigger: 'combat_start',
    effects: [{ op: 'add_random_card', count: 1, to: 'hand', freeTurn: true }],
    zh_desc: '战斗开始时，将 1 张随机牌加入手牌，本回合可免费打出。',
    note: '忠实：随机 1 张牌加入手牌且本回合免费（freeTurn；下回合恢复费用）',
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
console.log(`v48 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
