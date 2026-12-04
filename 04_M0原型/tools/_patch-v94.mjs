// v94：随从牌不能升级（数据/规则/测试台三处）+ 生成随从说明文档
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const gen = `${ROOT}/04_M0原型/tools/_gen-minions.mjs`;
let g = readFileSync(gen, 'utf8');
const upLine = "  cardLines.push(`    upgrade: { atk: ${d[3] + 1}, hp: ${d[4] + 1} },`);\n";
if (!g.includes(upLine)) throw new Error('gen upgrade line not found');
g = g.replace(upLine, '');
writeFileSync(gen, g, 'utf8');
console.log('gen: 随从不再输出 upgrade');

const run = `${ROOT}/04_M0原型/src/core/run.ts`;
let r = readFileSync(run, 'utf8');
const oldCan = `  if (def.type === 'curse' || def.type === 'status') return false;
  if (def.unplayable) return false;
  return upgradedCount(run, id) < deckCount(run, id);`;
const newCan = `  if (def.type === 'curse' || def.type === 'status') return false;
  if (def.type === 'minion') return false; // v94：随从牌不能升级
  if (def.unplayable) return false;
  return upgradedCount(run, id) < deckCount(run, id);`;
if (!r.includes(oldCan)) throw new Error('canUpgradeCard anchor not found');
r = r.replace(oldCan, newCan);
writeFileSync(run, r, 'utf8');
console.log('run.ts: canUpgradeCard 拒绝随从');

const web = `${ROOT}/04_M0原型/web/template.html`;
let h = readFileSync(web, 'utf8');
const oldUp = `  run.upgraded = s.allUpgraded ? [...s.deck] : [];`;
const newUp = `  // v94：随从牌不能升级，测试台「全部升级」跳过随从
  run.upgraded = s.allUpgraded ? s.deck.filter((id) => data.cards.get(id)?.type !== 'minion') : [];`;
if (!h.includes(oldUp)) throw new Error('test upgraded anchor not found');
h = h.replace(oldUp, newUp);
writeFileSync(web, h, 'utf8');
console.log('template: 测试台全部升级跳过随从');
