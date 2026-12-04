// v57（按用户选择题）：
//  · 删除：异鸟宝宝、皮草大衣、黄金罗盘、螺线飞镖；以及无来源的特殊牌「小刀」「异鸟扑击」
//  · 捕梦网：保持「休息三选一」，改判忠实
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const REF = join(ROOT, '03_数据与原型', '参考');
const SRC = join(ROOT, '03_数据与原型', 'source');

// 1) 遗物映射
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const DEL = new Set(['relic_byrdpip', 'relic_fur_coat', 'relic_golden_compass', 'relic_helical_dart']);
const before = relics.length;
const kept = relics.filter((r) => !DEL.has(r.id));
const dream = kept.find((r) => r.id === 'relic_dream_catcher');
if (dream) {
  dream.note = '忠实：休息时获得 1 次三选一卡牌奖励（官方为任意自选；按玩家决定保持三选一并改判忠实）';
  dream.zh_desc = '休息时，获得 1 次三选一卡牌奖励。';
  dream.hidden = false;
}
writeFileSync(rp, JSON.stringify(kept, null, 2) + '\n', 'utf8');
console.log(`遗物映射：${before} → ${kept.length}（删除异鸟宝宝/皮草大衣/黄金罗盘/螺线飞镖；捕梦网改判忠实）`);

// 2) 特殊牌：删除小刀与异鸟扑击（忍术卷轴/异鸟宝宝删除后已无任何来源）
const sp = join(SRC, 'cards.special.mjs');
let s = readFileSync(sp, 'utf8');
const delBlock = (id) => {
  const re = new RegExp(`\\n  \\{\\n    id: '${id}',[\\s\\S]*?\\n  \\},`);
  if (!re.test(s)) { console.log(`⚠ 特殊牌未找到: ${id}`); return; }
  s = s.replace(re, '');
};
delBlock('special_shiv');
delBlock('special_byrd_swoop');
writeFileSync(sp, s, 'utf8');
console.log('特殊牌：已删除 special_shiv / special_byrd_swoop');
