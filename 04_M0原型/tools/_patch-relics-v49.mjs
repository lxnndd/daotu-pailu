// v49 遗物忠实化补丁（第十五批：赌博筹码弃任意抽等量 / 佩尔的士兵格挡翻倍休眠）
// 依赖 v45 引擎：pendingPick.anyDiscard + finishAnyDiscard（战斗内任意弃牌面板）；
// legionReady / legionSleep（卡牌格挡翻倍 + 休眠 2 回合）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_gambling_chip: {
    trigger: 'combat_start', effects: [{ op: 'discard_any_draw' }],
    zh_desc: '战斗开始时，弃掉任意数量的牌，然后抽等量的牌。',
    note: '忠实：战斗开始弃任意张、弃几张抽几张（界面「完成」结算）',
  },
  relic_paels_legion: {
    trigger: 'passive', effects: [],
    zh_desc: '你从一张牌中获得的格挡翻倍，然后休眠 2 回合。',
    note: '忠实：就绪时下一张牌格挡翻倍，随后休眠 2 回合',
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
console.log(`v49 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
