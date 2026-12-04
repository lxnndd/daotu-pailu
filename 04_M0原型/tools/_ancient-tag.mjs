// v54：先古遗物体系数据打标（依据 参考/_ancient_relics.md，spire-codex Beta v0.111.0，2026-10-23）
// 给先古遗物加 ancient_group / ancient_act；补齐缺失的 2 件（皮草大衣、黄金罗盘）。
// 这些遗物**不再进入普通随机池**，只能由「先古遗物三选一」按层从各自先古池抽取。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const REF = join(ROOT, '03_数据与原型', '参考');
const md = readFileSync(join(REF, '_ancient_relics.md'), 'utf8');
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));

const pools = {
  neow_positive: { act: 1, names: [] },
  neow_curse: { act: 1, names: [] },
  orobas: { act: 2, names: [] },
  pael: { act: 2, names: [] },
  tezcatara: { act: 2, names: [] },
  nonupeipe: { act: 3, names: [] },
  tanx: { act: 3, names: [] },
  vakuu: { act: 3, names: [] },
  darv: { act: 0, names: [] },
};
const poolKeyByName = [
  ['涅奥 · 正面池', 'neow_positive'],
  ['涅奥 · 诅咒池', 'neow_curse'],
  ['欧洛巴斯', 'orobas'],
  ['佩尔', 'pael'],
  ['特兹卡塔拉', 'tezcatara'],
  ['诺奴佩普', 'nonupeipe'],
  ['坦克斯', 'tanx'],
  ['瓦库', 'vakuu'],
  ['达弗池', 'darv'],
];
for (const line of md.split(/\r?\n/)) {
  const m = line.match(/^- \*\*(.+?)（[^）]*?(\d+) 件）\*\*：(.+)$/);
  if (!m) continue;
  const key = poolKeyByName.find(([name]) => m[1].includes(name))?.[1];
  if (!key) continue;
  pools[key].names = m[3].split('、').map((s) => s.trim()).filter(Boolean);
}

const byZh = new Map(relics.map((r) => [r.zh, r]));
const missing = [];
let tagged = 0;
for (const [group, info] of Object.entries(pools)) {
  for (const zh of info.names) {
    const r = byZh.get(zh);
    if (!r) { missing.push(`${group}:${zh}`); continue; }
    r.ancient_group = group;
    r.ancient_act = info.act;
    tagged++;
  }
}

const extra = [
  {
    id: 'relic_fur_coat', zh: '皮草大衣', en: 'Fur Coat', rarity: 'relic', trigger: 'pick_up',
    effects: [],
    ancient_group: 'nonupeipe', ancient_act: 3,
    zh_desc: '拾取时，随机标记 7 处战斗：这些战斗中的敌人只有 1 点生命。',
    en_desc: 'On pickup, mark 7 random combats. Enemies in those combats have 1 HP.',
    note: '近似：官方效果为「随机标记 7 处战斗，这些战斗敌人只有 1 点生命」；标记战斗机制尚未实现（待还原）',
  },
  {
    id: 'relic_golden_compass', zh: '黄金罗盘', en: 'Golden Compass', rarity: 'relic', trigger: 'pick_up',
    effects: [],
    ancient_group: 'tezcatara', ancient_act: 2,
    zh_desc: '拾取时，将第 2 阶段的地图替换为一条特殊的直道。',
    en_desc: 'On pickup, replace the Act 2 map with a special straight path.',
    note: '近似：官方效果为「将第 2 阶段地图替换为直道」；地图改造机制尚未实现（待还原）',
  },
];
for (const e of extra) {
  if (!relics.some((r) => r.id === e.id)) relics.push(e);
}

writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log(`先古打标：${tagged} 件；缺失补录 ${extra.length} 件`);
if (missing.length) console.log('未匹配中文名：', missing.join(' | '));
