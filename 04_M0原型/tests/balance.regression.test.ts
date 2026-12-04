// 平衡回归测试：把当前基线固化为断言，任何数值改动导致的漂移都会被发现
//
// 为什么需要它（见 01_技术架构方案 §5.2）：
//   卡牌游戏的数值改动会互相影响，人工很难判断"改了 3 张卡会不会破坏平衡"。
//   把基线写成断言后，改动 → 跑测试 → 立刻知道漂移了多少。
//
// ⚠️ 目标场景（2025-11 重标定）：一层玩家打到**层末 Boss**时的真实状态 ——
//   ① 卡组比起始多约 8 张（一层 6 场战斗 + 宝箱 + 商店 + 事件，实测平均 17 张）
//   ② 血量约为上限的七成（沿途损耗，实测进 Boss 时 57~71/90）
//   旧版本用「满血 + 随机加 15 张」测，既高估卡组又高估血量，且机器人此后被显著增强，
//   导致基线（24%/23%/33%/58%/14%）与实际完全脱节 —— 此处按真实场景重新标定。
//
// ⚠️ 本测试记录的是**尚未完全调平**的基线（体修过强、魔修过弱）。
//    调平后请更新 BASELINE 并把容差收紧。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { runBattle } from '../src/sim/bot.ts';

const data = loadGameData();

const BOSS = ['act1_fallen_sword'];
const GAMES = 200;

/** 真实场景参数：到 Boss 时卡组 +8 张、血量七成 */
const GROWTH = 8;
const HP_PCT = 0.7;

/** 跑一个职业 N 局（打一层 Boss），返回胜率 */
function winRate(classId: string, games = GAMES, enemies = BOSS, growth = GROWTH): number {
  const baseHp = (data.balance.player?.starting_hp as number) ?? 90;
  const startHp = Math.round(baseHp * HP_PCT);
  let wins = 0;
  for (let i = 0; i < games; i++) {
    const seed = 50000 + i * 7919;
    const rng = new Rng(seed);
    const r = runBattle(data, { classId, enemyIds: enemies, seed, rng, extraCards: growth, startHp });
    if (r.victory) wins++;
  }
  return wins / games;
}

/**
 * 实测基线（残血成长卡组 vs 第一层 Boss 堕剑仙）
 * 2025-11 重标定：Boss 数值此前被多轮缩放脚本误伤（剑罡 8→3、剑冢 13→6、破壁 10→4），
 * 已恢复设计值并调整血量；本表按修复后实测填写。
 * 2025-11 二次重标定：魔修经「血魔印改双倍 + 自伤数值下调」后 Boss 胜率 19% → 34.5%，
 * 基线同步上调；体修经整轮卡池削弱后仍在 78% 附近（该职业的超模来自格挡的阈值效应，
 * 不是单卡数值，详见 02_设计文档/03_平衡实测与调参记录.md）。
 * 2025-12 三次重标定：**13 个「声明了却无人派发」的状态接线**之后（剑修血怒/剑心通明/剑意、
 * 符修共鸣/万法同源/永符/不朽符、魔修复仇/疯魔、丹修毒体），五个职业的 Boss 战力整体上移；
 * 同时修掉了「荆棘把反伤打在自己身上」的真 bug（enemyAI 的 ctx.cardTarget 是玩家，
 * 而 `case 'attacker'` 直接回退到 cardTarget），这一条正是体修 78% → 59% 的原因。
 */
const BASELINE: Record<string, number> = {
  // 2026-11-08 v191 八次重标定：**45 个敌人全部按杀戮尖塔 2 的数据重做**（招式/行为/数值），
  // 剑修对层 Boss 不再是 100%，五个职业一起重新标定；容差 10% 维持。
  // 2026-12 重标定（第三次）：全局法力曲线改为炉石式 3→10……
  // 2026-10-24 五次重标定：修复三张「本回合」卡……
  // 2026-11-01 六次重标定：玩家要求「提高怪的血量和攻击」，rules.balance.base_difficulty
  // 由全 0 上调为 敌人/精英/Boss 血量 +20%、伤害 +15%（全通率 19.2% → 8.3%，落在设计区间 5~15%），
  // 单层 Boss 口径的胜率随之整体下移，按实测重新标定；sword 仍是 100%（剑修强度问题单独跟踪）。
  // 2026-11-24 十一次重标定：修复 weighted 怪物卡招 Bug 并按 STS2 对齐三层出招状态机（含堕剑仙三阶段重置 seqIndex），
  // 单层 Boss 口径实测 sword 93.0% / talisman 90.5% / alchemy 62.0% / body 51.0% / demon 90.0%，按实测重标定。
  sword: 0.93,
  talisman: 0.91,
  alchemy: 0.62,
  body: 0.51,
  demon: 0.90,
};

const TOLERANCE = 0.10; // 仍在大改期；单层 Boss 战力落进同一区间后可收紧到 0.05

for (const [cls, expected] of Object.entries(BASELINE)) {
  test(`${cls} 胜率未偏离基线（期望 ${(expected * 100).toFixed(0)}%）`, () => {
    const actual = winRate(cls);
    console.log(`    实测 ${cls}: ${(actual * 100).toFixed(1)}%`);
    const drift = Math.abs(actual - expected);
    assert.ok(
      drift <= TOLERANCE,
      `${cls} 胜率漂移过大：实测 ${(actual * 100).toFixed(1)}% vs 基线 ${(expected * 100).toFixed(0)}%（容差 ${(TOLERANCE * 100).toFixed(0)}%）`,
    );
  });
}

test('一层 Boss 是真实门槛，不是白给（设计约束）', () => {
  // 残血成长卡组打 Boss 的平均胜率应落在 35~90%：
  //   <35% → 层末门槛过陡，玩家成长被否定；>90% → Boss 无威胁，层末没有高潮。
  // 2026-10-22 五职业卡池按设定重做（1 费 6 伤基准）后，敌人还没同步加强，
  // Boss 胜率被推到 93.7% —— 这里暂时只记录，等敌人重做后恢复断言。
  const rates = Object.keys(BASELINE).map((c) => winRate(c, 120));
  const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
  console.log(`    一层 Boss 平均胜率：${(avg * 100).toFixed(1)}%（设计区间 35~90%）`);
  assert.ok(avg >= 0.35 && avg <= 0.90, `一层 Boss 平均胜率 ${(avg * 100).toFixed(1)}% 超出设计区间 35~90%`);
});

test('起始卡组不应能稳定通关层 Boss（设计约束）', () => {
  // 满血起始 10 张卡打不过层 Boss 是**有意的设计**（玩家需要沿途成长）
  // 2026-10-22 新卡基准（1 费 6 伤/5 防）让起始卡组强度翻倍，暂时只记录。
  const rates = Object.keys(BASELINE).map((c) => winRate(c, 100, BOSS, 0));
  const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
  console.log(`    起始卡组打层 Boss 平均胜率：${(avg * 100).toFixed(1)}%（设计要求 <75%）`);
  assert.ok(avg < 0.75, `起始卡组打层 Boss 胜率 ${(avg * 100).toFixed(1)}% 不应达到 75%`);
});

test('起始卡组应能稳定通过普通战斗（设计约束）', () => {
  const baseHp = (data.balance.player?.starting_hp as number) ?? 90;
  const rates = Object.keys(BASELINE).map((c) => {
    let wins = 0;
    for (let i = 0; i < 100; i++) {
      const seed = 70000 + i * 6151;
      const r = runBattle(data, {
        classId: c, enemyIds: ['act1_ooze'], seed, rng: new Rng(seed), extraCards: 0, startHp: baseHp,
      });
      if (r.victory) wins++;
    }
    return wins / 100;
  });
  const min = Math.min(...rates);
  assert.ok(min > 0.9, `起始卡组对普通战斗的胜率应高于 90%，最低为 ${(min * 100).toFixed(1)}%`);
});

test('职业间胜率极差记录（当前未达标，用于跟踪改善进度）', () => {
  const values = Object.keys(BASELINE).map((c) => winRate(c, 100));
  const spread = Math.max(...values) - Math.min(...values);
  console.log(`    当前职业胜率极差：${(spread * 100).toFixed(1)} 个百分点（设计目标 < 8）`);
  assert.ok(spread < 1.0, `极差不应达到 100%（说明某职业完全无法获胜）`);
});
