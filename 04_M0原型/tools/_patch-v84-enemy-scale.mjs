// v84：把 base_difficulty 的敌人 HP/伤害倍率固化进敌人数据表，然后把 base_difficulty 清零。
// 目的：敌人伤害/生命 = 数据表数值（无隐藏缩放），调难度直接改数据表。
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/03_数据与原型/source`;
const HP_MUL = { normal: 0.55, elite: 0.35, boss: 0.25 };
const DMG_MUL = { normal: 0.35, elite: 0.2, boss: 0.15 };

const files = [`${SRC}/entities.mjs`, `${SRC}/enemies.act2.mjs`, `${SRC}/enemies.act3.mjs`];
let totalEnemies = 0;
let totalDamage = 0;

for (const file of files) {
  let s = readFileSync(file, 'utf8');
  // 逐个敌人块：以 "\n  {\n    id: '...'" 开始，以 "\n  }," 结束
  s = s.replace(/\n  \{\n    id: '([^']+)',([\s\S]*?)\n  \},/g, (m, id, body) => {
    const kindMatch = body.match(/kind: '(normal|elite|boss)'/);
    const kind = kindMatch ? kindMatch[1] : 'normal';
    let newBody = body;
    // hp: [min, max] 或 hp: n
    newBody = newBody.replace(/hp: \[(\d+),\s*(\d+)\]/g, (mm, a, b) => {
      const hpMul = 1 + HP_MUL[kind];
      return `hp: [${Math.round(Number(a) * hpMul)}, ${Math.round(Number(b) * hpMul)}]`;
    });
    newBody = newBody.replace(/hp: (\d+)(?!\s*\.\.)/g, (mm, a) => `hp: ${Math.round(Number(a) * (1 + HP_MUL[kind]))}`);
    // 招式伤害 damage: N（只改 move 顶层字段）
    newBody = newBody.replace(/damage: (\d+)/g, (mm, a) => {
      totalDamage++;
      return `damage: ${Math.max(1, Math.round(Number(a) * (1 + DMG_MUL[kind])))}`;
    });
    totalEnemies++;
    return `\n  {\n    id: '${id}',${newBody}\n  },`;
  });
  writeFileSync(file, s, 'utf8');
  console.log(`处理 ${file.split('/').pop()}`);
}
console.log(`共处理敌人 ${totalEnemies} 个，伤害字段 ${totalDamage} 处`);

// base_difficulty 清零
const rulesPath = `${SRC}/rules.mjs`;
let rules = readFileSync(rulesPath, 'utf8');
const start = rules.indexOf('  base_difficulty: {');
const end = rules.indexOf('  },', start);
if (start < 0 || end < 0) throw new Error('base_difficulty block not found');
const zeroBlock = `  // v84：敌人 HP/伤害倍率已固化进敌人数据表（entities.mjs / enemies.act2 / act3），
  // 这里全部清零 —— 敌人伤害/生命完全等于数据表数值，调难度直接改数据表。
  base_difficulty: { enemy_hp: 0, elite_hp: 0, boss_hp: 0, enemy_dmg: 0, elite_dmg: 0, boss_dmg: 0 },`;
rules = rules.slice(0, start) + zeroBlock + rules.slice(end + 4);
writeFileSync(rulesPath, rules, 'utf8');
console.log('rules.mjs：base_difficulty 已清零');
