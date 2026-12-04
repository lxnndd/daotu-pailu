// 修 v82：稀有牌降级逻辑插错了位置（finishBattle 额外奖励），移到 rollCardRewardChoices 内
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/src/core/run.ts';
let s = readFileSync(P, 'utf8');

// 1) 删除误插入块
const bad = `      let pick = rng.pick(avail.length ? avail : pool);
    // v82：升天 7——稀有牌出现更少（抽到稀有牌时按概率降级为普通牌）
    const rarePct = run.mods.rare_card_pct ?? 0;
    if (rarePct < 0 && pick.rarity === 'rare' && rng.int(1, 100) <= Math.round(-rarePct * 100)) {
      const commons = pool.filter((c) => c.rarity === 'common' && !out.includes(c.id));
      if (commons.length) pick = rng.pick(commons);
    }`;
if (!s.includes(bad)) throw new Error('bad block not found');
s = s.replace(bad, '      const pick = rng.pick(avail.length ? avail : pool);');
console.log('误插入块已删除');

// 2) 在 rollCardRewardChoices 内正确插入
const good = `  for (let i = 0; i < count && pool.length; i++) {
    const avail = pool.filter((c) => !out.includes(c.id));
    const pick = rng.pick(avail.length ? avail : pool);`;
if (!s.includes(good)) throw new Error('rollCardRewardChoices anchor not found');
if (!s.includes('v82：升天 7——稀有牌出现更少（抽到稀有牌时按概率降级为普通牌）')) {
  s = s.replace(good, `  for (let i = 0; i < count && pool.length; i++) {
    const avail = pool.filter((c) => !out.includes(c.id));
    let pick = rng.pick(avail.length ? avail : pool);
    // v82：升天 7——稀有牌出现更少（抽到稀有牌时按概率降级为普通牌）
    const rarePct = run.mods.rare_card_pct ?? 0;
    if (rarePct < 0 && pick.rarity === 'rare' && rng.int(1, 100) <= Math.round(-rarePct * 100)) {
      const commons = pool.filter((c) => c.rarity === 'common' && !out.includes(c.id));
      if (commons.length) pick = rng.pick(commons);
    }`);
  console.log('降级逻辑已插入 rollCardRewardChoices');
}
writeFileSync(P, s, 'utf8');
console.log('run.ts 修复完成');
