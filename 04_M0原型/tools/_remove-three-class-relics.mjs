// 删除 STS2 三个不存在角色的专属遗物（储君 / 故障机器人 / 亡灵契约师）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const NAMES = [
  '缚魂命匣', '破损核心', '天命所归', '天赋君权', '注能核心', '无界命匣',
  '骨笛', '数据磁盘', '击剑指南',
  '修书小刀', '葬礼面具', '星系尘埃', '镀金缆线', '君王矿石', '共生病毒',
  '大帽子', '书签', '情感芯片', '象牙麻将牌', '月亮糕点', '节拍器', '迷你储君', '橙色团块', '能量电池',
  '符文电容器', '不死符文', '维特鲁威仆从', '装备玻璃',
];

// 1) 从映射 JSON 删除
const jp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const arr = JSON.parse(readFileSync(jp, 'utf8'));
const removed = arr.filter((r) => NAMES.includes(r.zh));
const kept = arr.filter((r) => !NAMES.includes(r.zh));
writeFileSync(jp, JSON.stringify(kept, null, 2), 'utf8');

// 2) 从 entities.mjs 删除
const ep = join(ROOT, '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(ep, 'utf8');
for (const r of removed) {
  const re = new RegExp(`  \\{\\n    id: '${r.id}'[\\s\\S]*?\\n  \\},\\n`, 'g');
  s = s.replace(re, '');
}
writeFileSync(ep, s, 'utf8');
console.log(`删除三职业遗物 ${removed.length} 件：${removed.map((r) => r.zh).join('、')}`);
