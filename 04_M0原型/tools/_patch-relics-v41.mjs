// v41 遗物忠实化补丁（第六批：跨战斗一次性注入 —— 无礼之茶 / 骨茶 / 壶铃 / 诅咒水壶）
// 依赖 v41 引擎改动：run.flags 的 teaDiscourtesy/boneTea/giryaStrength/eliteBuffStrength
// + engine.startBattle 读取 state.__run + bot/fullRun/template 注入。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const fixes = {
  relic_tea_of_discourtesy: {
    trigger: 'passive', effects: [],
    zh_desc: '下一场战斗开始时，将 2 张「晕眩」洗入抽牌堆。',
    note: '忠实：仅下一场战斗洗入 2 张晕眩（run.flags 一次性注入）',
  },
  relic_bone_tea: {
    trigger: 'passive', effects: [],
    zh_desc: '仅下一场战斗开始时，升级你的初始手牌。',
    note: '忠实：仅下一场战斗升级起手（run.flags 一次性注入）',
  },
  relic_girya: {
    trigger: 'rest', effects: [],
    zh_desc: '在休息处最多可以累计获得 3 点力量。',
    note: '忠实：休息累计力量（最多 3 次），战斗开始注入',
  },
  relic_cursed_kettle: {
    trigger: 'combat_win', condition: { type: 'enemy_is_elite' }, effects: [],
    zh_desc: '每击败 1 名精英后，本幕其余精英战斗开始时获得 3 点力量。',
    note: '忠实：精英战后本幕精英 +3 力量（run.flags 注入）',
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
console.log(`v41 遗物补丁：覆盖 ${n} 件` + (missing.length ? `；映射里找不到：${missing.join(', ')}` : ''));
