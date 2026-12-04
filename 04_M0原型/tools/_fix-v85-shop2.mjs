// 修 buildShop：职业牌不足时补全；中立牌按池权重抽 3 张（中立没有 common 牌）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/src/core/run.ts';
let s = readFileSync(P, 'utf8');
const oldBlock = `  // v85：6 张职业牌（3 普通 / 2 罕见 / 1 稀有）
  for (const rar of ['common', 'common', 'common', 'uncommon', 'uncommon', 'rare']) {
    pushCard(classCards(rar), rar === 'rare' ? 'card_rare' : rar === 'uncommon' ? 'card_uncommon' : 'card_common');
  }
  // v85：3 张中立牌（左下角；无色牌价格 ×colorless_multiplier）
  for (const rar of ['common', 'uncommon', 'rare']) {
    pushCard(neutralCards(rar), rar === 'rare' ? 'card_rare' : rar === 'uncommon' ? 'card_uncommon' : 'card_common', colorlessMul);
  }`;
const newBlock = `  // v85：6 张职业牌（3 普通 / 2 罕见 / 1 稀有；某档不足时从本职业全池补足）
  const classAll = cardPoolOf(data, run, 'class').filter((c) => c.class === run.classId);
  for (const rar of ['common', 'common', 'common', 'uncommon', 'uncommon', 'rare']) {
    const key = rar === 'rare' ? 'card_rare' : rar === 'uncommon' ? 'card_uncommon' : 'card_common';
    if (!pushCard(classAll.filter((c) => c.rarity === rar), key)) {
      if (!pushCard(classAll, 'card_common')) break;
    }
  }
  // v85：3 张中立牌（左下角；中立没有普通牌，按罕见/稀有权重抽；价格 ×colorless_multiplier）
  const neutralAll = cardPoolOf(data, run, 'class', true).filter((c) => c.class === 'neutral');
  for (let i = 0; i < 3; i++) {
    const bucket = neutralAll.filter((c) => c.rarity === (i === 0 ? 'uncommon' : 'uncommon'));
    if (!pushCard(bucket, 'card_uncommon', colorlessMul) && !pushCard(neutralAll, 'card_common', colorlessMul)) break;
  }`;
if (!s.includes(oldBlock)) throw new Error('buildShop block anchor not found');
s = s.replace(oldBlock, newBlock);
writeFileSync(P, s, 'utf8');
console.log('buildShop 职业/中立抽取已修');
