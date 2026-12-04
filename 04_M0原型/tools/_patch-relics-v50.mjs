// v50 遗物忠实化补丁（第十六批：佩尔之翼献祭奖励 / 微型帐篷休息多选）
// 依赖 v46 引擎/UI：sacrificeReward（奖励面板献祭按钮）+ 休息面板「任意数量选项」
// （enterNode rest 重置 restHealDone/restUpgradeDone，template showRest 条件渲染）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_paels_wing: {
    trigger: 'passive', effects: [],
    zh_desc: '可以把卡牌奖励献祭给佩尔，每献祭 2 次获得 1 件遗物。',
    note: '忠实：奖励面板「献祭」按钮，献祭 2 次换 1 件随机遗物',
  },
  relic_miniature_tent: {
    trigger: 'rest', effects: [],
    zh_desc: '在休息处可以选择任意数量的选项。',
    note: '忠实：休息面板可连续做「回血 / 升级」，做完任意数量再离开',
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
console.log(`v50 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
