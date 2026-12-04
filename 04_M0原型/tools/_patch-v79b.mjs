// v79b：补 potion_slots 描述（遗物药水腰带）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/tools/build-data.mjs';
let s = readFileSync(P, 'utf8');
const anchor = "    case 'heal':";
const add = `    case 'potion_slots':
      return zh ? \`获得 \${e.amount ?? 1} 个药水栏位\` : \`Gain \${e.amount ?? 1} potion slot(s)\`;
`;
if (!s.includes("case 'potion_slots':")) {
  if (!s.includes(anchor)) throw new Error('heal anchor not found');
  s = s.replace(anchor, add + anchor);
  writeFileSync(P, s, 'utf8');
  console.log('build-data：补 potion_slots 描述');
} else console.log('已存在');
