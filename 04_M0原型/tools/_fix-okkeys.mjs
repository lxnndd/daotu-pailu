// 补 build-data 的 AscMods 白名单（v82 新字段）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/tools/build-data.mjs';
let s = readFileSync(P, 'utf8');
const oldLine = "'start_hp_pct', 'enemy_hp', 'elite_hp', 'boss_hp', 'start_curse',";
if (!s.includes(oldLine)) throw new Error('anchor missing');
if (s.includes('rest_heal_pct')) { console.log('已存在'); process.exit(0); }
s = s.replace(oldLine, oldLine + "\n      // v82：STS2 官方升天 10 档新增\n      'rest_heal_pct', 'gold_pct', 'potion_slots', 'shop_removal_pct', 'rare_card_pct', 'double_boss',");
writeFileSync(P, s, 'utf8');
console.log('白名单已补');
