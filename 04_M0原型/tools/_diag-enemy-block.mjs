// 诊断：敌人段与块格式
import { readFileSync } from 'node:fs';
const SRC = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/source';
const s = readFileSync(`${SRC}/entities.mjs`, 'utf8');
console.log('has start:', s.includes('export const enemies = ['));
const i = s.indexOf('export const enemies = [');
const end = s.indexOf('];', i);
const seg = s.slice(i, end);
console.log('seg len', seg.length);
console.log('seg head repr:', JSON.stringify(seg.slice(0, 120)));
const re = /\n  \{\n    id: '([^']+)',([\s\S]*?)\n  \},/g;
console.log('matches:', (seg.match(re) || []).length);
const re2 = /\r?\n  \{\r?\n    id: '([^']+)',([\s\S]*?)\r?\n  \},/g;
console.log('matches CRLF-safe:', (seg.match(re2) || []).length);
console.log('has CR:', seg.includes('\r'));
