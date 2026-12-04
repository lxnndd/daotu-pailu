// v46 遗物忠实化补丁（第十二批：持久附魔 —— 羽翼护符 / 亮片 / 华美发束）
// 依赖 v42 引擎：run.enchants + run op enchant_random / clear_gold +
// 三处战斗构建挂载（bot.ts applyRunEnchants / fullRun 传 enchants / template 手动挂载）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_wing_charm: {
    trigger: 'combat_win',
    effects: [{ op: 'enchant_random', count: 1, type: 'nimble', value: 1 }],
    zh_desc: '每场战斗结束后，随机 1 张牌获得附魔「伶俐 1」。',
    note: '近似：每次奖励附魔 1 张牌（原版为「迅捷 1」，本作无迅捷附魔，映射为伶俐 1）',
  },
  relic_glitter: {
    trigger: 'combat_win',
    effects: [{ op: 'enchant_random', count: 1, type: 'sharp', value: 2 }],
    zh_desc: '每场战斗结束后，随机 1 张牌获得附魔「锋利 2」。',
    note: '近似：原版为「所有卡牌奖励附魔华彩」；本作无华彩附魔，映射为锋利 2 / 每场 1 张',
  },
  relic_silken_tress: {
    trigger: 'pick_up',
    effects: [
      { op: 'clear_gold' },
      { op: 'enchant_random', count: 3, type: 'sharp', value: 2 },
    ],
    zh_desc: '拾取时失去所有金币，随机 3 张牌获得附魔「锋利 2」。',
    note: '近似：失去全部金币忠实；「第一次卡牌奖励全部附魔华彩」映射为随机 3 张锋利 2',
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
console.log(`v46 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
