// 修 buildShop：职业牌直接取本职业池（不掷 minion 池，避免少一张）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/src/core/run.ts';
let s = readFileSync(P, 'utf8');
const old = `  const classCards = (rarity: string) => cardPoolOf(data, run, rollCardPool(data, run, rng))
    .filter((c) => c.class === run.classId && c.rarity === rarity);`;
const neu = `  // v85：职业牌直接取本职业池（不走 rollCardPool，否则 20% 概率掷到随从池导致少一张）
  const classCards = (rarity: string) => cardPoolOf(data, run, 'class')
    .filter((c) => c.class === run.classId && c.rarity === rarity);`;
if (!s.includes(old)) throw new Error('classCards anchor not found');
s = s.replace(old, neu);
writeFileSync(P, s, 'utf8');
console.log('buildShop 职业牌池已修');
