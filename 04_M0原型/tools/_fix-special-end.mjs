// 修 cards.special.mjs 末尾多余的 ];
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/source/cards.special.mjs';
let s = readFileSync(P, 'utf8');
const bad = '  },\n];\n];\n';
if (s.endsWith(bad)) {
  s = s.slice(0, -bad.length) + '  },\n];\n';
  writeFileSync(P, s, 'utf8');
  console.log('已删除多余 ];');
} else if (s.endsWith('];\n];\n')) {
  s = s.slice(0, -4) + '];\n';
  writeFileSync(P, s, 'utf8');
  console.log('已删除多余 ]; (fallback)');
} else console.log('末尾不是预期格式:', JSON.stringify(s.slice(-20)));
