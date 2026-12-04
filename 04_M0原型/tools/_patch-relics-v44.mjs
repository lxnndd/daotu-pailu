// v44 遗物忠实化补丁（第十批：佩尔之牙返还 / 领主阳伞商店全拿 / 玩具盒蜡制融化）
// 依赖 v40 引擎：resolveRemove 记录移除牌、finishBattle 返还/融化、grant_wax_relics、
// awardLordsParasolShop（enterNode 两个商店入口）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_paels_tooth: {
    trigger: 'pick_up', effects: [{ op: 'remove_cards', count: 5 }],
    zh_desc: '拾取时移除 5 张牌；每场战斗结束后，随机返还其中 1 张（已升级）。',
    note: '忠实：移除 5 张并记录；每场战斗后返还 1 张已升级',
  },
  relic_lords_parasol: {
    trigger: 'shop_enter', effects: [],
    zh_desc: '遇到商人时，立即获得他出售的全部物品。',
    note: '忠实：进入商店直接获得全部商品（不扣金币，删卡服务除外）',
  },
  relic_toy_box: {
    trigger: 'pick_up', effects: [{ op: 'grant_wax_relics', count: 4 }],
    zh_desc: '拾取时获得 4 件蜡制遗物；每 3 场战斗，最左侧的蜡制遗物融化。',
    note: '近似：4 件遗物 + 每 3 场融化最左一件已实现；蜡制遗物的特殊属性未实现',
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
console.log(`v44 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
