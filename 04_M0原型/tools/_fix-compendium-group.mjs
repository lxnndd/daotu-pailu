// 修遗物大全分组（正则兼容 CRLF）：按 rarity_key 分组
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
const re = /const group = all\.filter\(\(r\) => r\.rarity === rarity\);/;
if (!re.test(html)) throw new Error('compendium filter anchor not found');
html = html.replace(re, 'const group = all.filter((r) => (r.rarity_key ?? r.rarity) === rarity);');
writeFileSync(WEB, html, 'utf8');
console.log('遗物大全分组改为按 rarity_key');
