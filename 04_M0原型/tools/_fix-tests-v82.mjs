// v82：更新升天测试与平衡基线（新升天表 + 伤害计算顺序变化）
import { readFileSync, writeFileSync } from 'node:fs';
const T = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/tests';

// 1) ascension.test.ts
let s = readFileSync(`${T}/ascension.test.ts`, 'utf8');
// 累积抽查：新表 N2 = 治疗降低 20%
s = s.replace(
  /  \/\/ 抽查两条相邻档：N1 只有精英频率，N2 在它之上再加普通敌人伤害\r?\n  const a1 = resolveAscension\(data, 1\);\r?\n  const a2 = resolveAscension\(data, 2\);\r?\n  assert\.equal\(a1\.elite_freq, 0\.5\);\r?\n  assert\.equal\(a2\.elite_freq, 0\.5, 'N2 必须仍然带着 N1 的修正'\);\r?\n  assert\.ok\(a2\.enemy_dmg > a1\.enemy_dmg\);/,
  `  // v82：新升天表（STS2 官方 10 档）——N1 精英频率，N2 治疗降低 20%
  const a1 = resolveAscension(data, 1);
  const a2 = resolveAscension(data, 2);
  assert.equal(a1.elite_freq, 0.5);
  assert.equal(a2.elite_freq, 0.5, 'N2 必须仍然带着 N1 的修正');
  assert.equal(a2.rest_heal_pct, -0.2);`,
);
// 第 5 条：开局诅咒
s = s.replace(
  /test\('第 5 条：开局最大生命 −10%', \(\) => \{[\s\S]*?\n\}\);/,
  `test('第 5 条：开局获得一张诅咒', () => {
  const base = mk(0);
  const a5 = mk(5);
  assert.equal(base.maxHp, 90, '基准最大生命 90');
  assert.ok(!base.deck.includes('curse_obsession'), '基准开局不带诅咒');
  assert.ok(a5.deck.includes('curse_obsession'), '第 5 档开局多一张诅咒');
});`,
);
// 难度修正进战斗：用 N9（敌伤害 +10%）
s = s.replace(
  /  \/\/ 2026-10-22 卡池重做后新增「基础难度缩放」（rules\.balance\.base_difficulty），\r?\n  \/\/ 它与堕落阶梯修正是相加关系 —— 这里断言两者都在。\r?\n  const baseDmg = \(data\.balance as \{ base_difficulty\?: \{ enemy_dmg\?: number \} \}\)\.base_difficulty\?\.enemy_dmg \?\? 0;\r?\n  assert\.equal\(st\.mods\.enemy_dmg, 0\.12 \+ baseDmg\);/,
  `  // v82：新升天表里敌伤害加成在 N9（+10%）；基础难度缩放与阶梯修正是相加关系
  const baseDmg = (data.balance as { base_difficulty?: { enemy_dmg?: number } }).base_difficulty?.enemy_dmg ?? 0;
  assert.equal(st.mods.enemy_dmg, 0.10 + baseDmg);`,
);
// 该测试的 ascension 参数从 2 改为 9
s = s.replace(
  /    classId: 'sword', enemyIds: \[anyNormal\], seed: 1, rng: new Rng\(1\), ascension: resolveAscension\(data, 2\),/,
  `    classId: 'sword', enemyIds: [anyNormal], seed: 1, rng: new Rng(1), ascension: resolveAscension(data, 9),`,
);
writeFileSync(`${T}/ascension.test.ts`, s, 'utf8');
console.log('ascension.test.ts 已更新');

// 2) balance.regression.test.ts 基线（伤害计算顺序调整后重标定）
let b = readFileSync(`${T}/balance.regression.test.ts`, 'utf8');
b = b.replace('talisman: 0.64,', 'talisman: 0.76,');
b = b.replace('body: 0.66,', 'body: 0.775,');
writeFileSync(`${T}/balance.regression.test.ts`, b, 'utf8');
console.log('balance 基线已重标定（talisman 0.76 / body 0.775）');
