// v82：① 难度缩放改为「先乘基础伤害」（力量按真值加减，显示=结算）；② 升天 N1-N10 按 STS2 官方 10 档重做
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;
const WEB = `${ROOT}/04_M0原型/web/template.html`;
const RULES = `${ROOT}/03_数据与原型/source/rules.mjs`;

// ───────── 1) damage.ts：difficultyPct 先乘 base ─────────
let dmg = readFileSync(`${SRC}/damage.ts`, 'utf8');
if (!dmg.includes('difficultyPct')) {
  dmg = dmg.replace('  pctBonus?: number;', '  pctBonus?: number;\n  /** v82：内部难度缩放（先作用于基础伤害，力量按真值加减；显示与结算一致） */\n  difficultyPct?: number;');
  dmg = dmg.replace('  let v = input.base;\n\n  // FLAT_ADD：攻击方力量', '  let v = input.base;\n  // v82：难度缩放先乘基础伤害（之后力量/虚弱/易伤按官方顺序结算，力量 -N 就是减 N）\n  if (input.difficultyPct) v *= 1 + input.difficultyPct / 100;\n\n  // FLAT_ADD：攻击方力量');
  writeFileSync(`${SRC}/damage.ts`, dmg, 'utf8');
  console.log('damage.ts：difficultyPct');
}

// ───────── 2) enemyAI / 意图显示传 difficultyPct ─────────
let ai = readFileSync(`${SRC}/enemyAI.ts`, 'utf8');
if (ai.includes('pctBonus: pct')) {
  ai = ai.replace('pctBonus: pct', 'difficultyPct: pct');
  writeFileSync(`${SRC}/enemyAI.ts`, ai, 'utf8');
  console.log('enemyAI：difficultyPct');
}
let html = readFileSync(WEB, 'utf8');
if (html.includes('pctBonus: dmgPct')) {
  html = html.replace('pctBonus: dmgPct', 'difficultyPct: dmgPct');
  console.log('template：意图显示 difficultyPct');
}

// ───────── 3) types：AscMods 新字段 ─────────
let types = readFileSync(`${SRC}/types.ts`, 'utf8');
if (!types.includes('rest_heal_pct')) {
  types = types.replace('  start_hp_pct: number;', '  start_hp_pct: number;\n  /** v82：升天新修正（STS2 官方 10 档） */\n  rest_heal_pct?: number;\n  gold_pct?: number;\n  potion_slots?: number;\n  shop_removal_pct?: number;\n  rare_card_pct?: number;\n  double_boss?: number;');
  types = types.replace('  start_hp_pct: 0, enemy_hp: 0, elite_hp: 0, boss_hp: 0, start_curse: 0,',
    '  start_hp_pct: 0, enemy_hp: 0, elite_hp: 0, boss_hp: 0, start_curse: 0,\n  rest_heal_pct: 0, gold_pct: 0, potion_slots: 0, shop_removal_pct: 0, rare_card_pct: 0, double_boss: 0,');
  writeFileSync(`${SRC}/types.ts`, types, 'utf8');
  console.log('types：AscMods 新字段');
}

// ───────── 4) run.ts：新 mods 消费 ─────────
let run = readFileSync(`${SRC}/run.ts`, 'utf8');
// 4.1 药水栏位
if (run.includes('potionSlots: (cfg.potion_slots as number) ?? 2,')) {
  run = run.replace('potionSlots: (cfg.potion_slots as number) ?? 2,',
    'potionSlots: Math.max(0, ((cfg.potion_slots as number) ?? 2) + (mods.potion_slots ?? 0)),');
  console.log('run.ts：升天药水栏位');
}
// 4.2 删卡价格
if (run.includes("cardRemovalCost: (data.balance.shop?.prices?.card_removal_start as number) ?? 75,")) {
  run = run.replace("cardRemovalCost: (data.balance.shop?.prices?.card_removal_start as number) ?? 75,",
    "cardRemovalCost: Math.round(((data.balance.shop?.prices?.card_removal_start as number) ?? 75) * (1 + (mods.shop_removal_pct ?? 0))),");
  console.log('run.ts：升天删卡价格');
}
// 4.3 休息治疗
if (run.includes("const heal = Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100)) + bonus;")) {
  run = run.replace("const heal = Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100)) + bonus;",
    "const heal = Math.max(0, Math.floor(run.maxHp * (data.balance.rest_site.heal_pct_max_hp / 100) * (1 + (run.mods.rest_heal_pct ?? 0)))) + bonus;");
  console.log('run.ts：升天治疗');
}
// 4.4 金币 -25%
if (run.includes('  const gained = Math.floor(amount * (P.gold_mul ?? 1));')) {
  run = run.replace('  const gained = Math.floor(amount * (P.gold_mul ?? 1));',
    '  const gained = Math.floor(amount * (P.gold_mul ?? 1) * (1 + (run.mods.gold_pct ?? 0)));');
  console.log('run.ts：升天金币');
}
// 4.5 稀有牌更少（奖励抽到稀有牌时按概率换成普通）
if (!run.includes('rare_card_pct')) {
  const anchor = '  if (!pool.length) pool = cardPoolOf(data, run, \'class\');\n  const out: string[] = [];';
  if (run.includes(anchor)) {
    run = run.replace(anchor, '  if (!pool.length) pool = cardPoolOf(data, run, \'class\');\n  const out: string[] = [];');
  }
  // 在 pick 后处理：找到 'const pick = rng.pick(avail.length ? avail : pool);' 附近
  const pickAnchor = '    const pick = rng.pick(avail.length ? avail : pool);';
  if (run.includes(pickAnchor)) {
    run = run.replace(pickAnchor, `    let pick = rng.pick(avail.length ? avail : pool);
    // v82：升天 7——稀有牌出现更少（抽到稀有牌时按概率降级为普通牌）
    const rarePct = run.mods.rare_card_pct ?? 0;
    if (rarePct < 0 && pick.rarity === 'rare' && rng.int(1, 100) <= Math.round(-rarePct * 100)) {
      const commons = pool.filter((c) => c.rarity === 'common' && !out.includes(c.id));
      if (commons.length) pick = rng.pick(commons);
    }`);
    console.log('run.ts：升天稀有牌降级');
  } else console.log('⚠ 稀有牌 pick 锚点未命中');
}
// 4.6 双 Boss（第三层）
if (!run.includes('double_boss')) {
  const bossAnchor = "  if (type === 'boss') return enc.boss.enemies;";
  if (run.includes(bossAnchor)) {
    run = run.replace(bossAnchor, `  if (type === 'boss') {
    // v82：升天 10——第三层结尾打两名 Boss（把 Boss 编队复制一份）
    if (run.act === 3 && (run.mods.double_boss ?? 0) > 0) return [...enc.boss.enemies, ...enc.boss.enemies];
    return enc.boss.enemies;
  }`);
    console.log('run.ts：升天双 Boss');
  }
}
writeFileSync(`${SRC}/run.ts`, run, 'utf8');

// ───────── 5) rules.mjs：升天表重写为 STS2 官方 10 档 ─────────
let rules = readFileSync(RULES, 'utf8');
const startIdx = rules.indexOf('  ascension: {');
const endIdx = rules.indexOf('  rewards_meta: {');
if (startIdx < 0 || endIdx < 0) throw new Error('ascension block not found');
const newBlock = `  ascension: {
    // v82：按《杀戮尖塔 2》官方 10 档重做（数据源 spire-codex /api/ascensions）。
    // 累积式：第 N 档 = 第 1..N 条全部生效。
    max_level: 10,
    levels: [
      { level: 1, zh: '精英更常出现', en: 'Elites spawn more often',
        mods: { elite_freq: 0.5 } },
      { level: 2, zh: '治疗效果降低 20%', en: 'Healing reduced by 20%',
        mods: { rest_heal_pct: -0.2 } },
      { level: 3, zh: '敌人与宝箱掉落的金币减少 25%', en: 'Enemies and Treasure Chests drop 25% less Gold',
        mods: { gold_pct: -0.25 } },
      { level: 4, zh: '开局药水栏位 -1', en: 'Start each run with 1 less potion slot',
        mods: { potion_slots: -1 } },
      { level: 5, zh: '开局获得一张诅咒', en: 'Start each run Cursed',
        mods: { start_curse: 1 } },
      { level: 6, zh: '商店删牌费用 +50%', en: 'Removing cards at the Merchant is more expensive',
        mods: { shop_removal_pct: 0.5 } },
      { level: 7, zh: '稀有牌与升级牌出现更少', en: 'Rare and Upgraded cards appear less often',
        mods: { rare_card_pct: -0.4 } },
      { level: 8, zh: '所有敌人生命 +10%', en: 'All enemies are harder to kill',
        mods: { enemy_hp: 0.10, elite_hp: 0.10, boss_hp: 0.10 } },
      { level: 9, zh: '所有敌人伤害 +10%', en: 'All enemies have deadlier attacks',
        mods: { enemy_dmg: 0.10, elite_dmg: 0.10, boss_dmg: 0.10 } },
      { level: 10, zh: '第三层结尾打两名 Boss', en: 'Fight two bosses at the end of Act 3',
        mods: { double_boss: 1 } },
    ],
  },

`;
rules = rules.slice(0, startIdx) + newBlock + rules.slice(endIdx);
writeFileSync(RULES, rules, 'utf8');
console.log('rules.mjs：升天表已按 STS2 官方 10 档重写');
writeFileSync(WEB, html, 'utf8');
