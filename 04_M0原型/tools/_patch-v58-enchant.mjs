// v58：附魔体系扩两种官方附魔 —— 迅捷(swift：第一次打出抽 X) / 华彩(glam：每场可重放一次)
// 数据：羽翼护符→迅捷 1；亮片→之后奖励全附魔华彩；华美发束→失去金币+第一次奖励附魔华彩
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) types.ts ─────────
let types = readFileSync(join(SRC, 'types.ts'), 'utf8');
const t1 = `  /** STS2 附魔（Enchant）：sharp=攻击牌额外伤害 / nimble=格挡牌额外格挡 */
  enchant?: { type: 'sharp' | 'nimble'; value: number };`;
const t2 = `  /** STS2 附魔（Enchant）：sharp=攻击牌额外伤害 / nimble=格挡牌额外格挡
   *  v58 新增：swift=第一次打出这张牌时抽 value 张牌 / glam=每场战斗可重放一次 */
  enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam'; value: number };
  /** 迅捷：本场战斗是否已经触发过（每场新实例自动重置） */
  swiftUsed?: boolean;
  /** 华彩：本场战斗是否已经重放过 */
  glamUsed?: boolean;`;
if (!types.includes(t1)) throw new Error('types enchant anchor not found');
types = types.replace(t1, t2);
// RunState.enchants 类型放宽
types = types.replace(
  "enchants?: { id: string; type: 'sharp' | 'nimble'; value: number }[];",
  "enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam'; value: number }[];",
);
writeFileSync(join(SRC, 'types.ts'), types, 'utf8');
console.log('types.ts：附魔类型扩展 swift/glam');

// ───────── 2) effects.ts：playCard 触发 swift / glam ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');
const e1 = `  runEffects(ctx, effectsOf(data, playInst));
  // 投斧（Throwing Axe）：每场战斗打出的第一张牌额外结算一次（不重复扣费/计数）`;
const e2 = `  runEffects(ctx, effectsOf(data, playInst));
  // 华彩（glam）：这张牌每场战斗可以重放一次（多结算一次，不重复扣费/消耗）
  if (card.enchant?.type === 'glam' && !card.glamUsed) {
    card.glamUsed = true;
    state.log.push(\`华彩：\${def.id} 重放一次\`);
    runEffects(ctx, effectsOf(data, playInst));
  }
  // 迅捷（swift）：第一次打出这张牌时抽 N 张牌
  if (card.enchant?.type === 'swift' && !card.swiftUsed) {
    card.swiftUsed = true;
    const n = Math.max(1, card.enchant.value ?? 1);
    drawCards(data, state, n, rng);
    state.log.push(\`迅捷：第一次打出 \${def.id}，抽 \${n} 张牌\`);
  }
  // 投斧（Throwing Axe）：每场战斗打出的第一张牌额外结算一次（不重复扣费/计数）`;
if (!eff.includes(e1)) throw new Error('playCard anchor not found');
eff = eff.replace(e1, e2);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects.ts：playCard 已支持 swift / glam');

// ───────── 3) run.ts：enchant_random 类型放宽 + 新 op + takeReward 附魔 ─────────
let run = readFileSync(join(SRC, 'run.ts'), 'utf8');
const r1 = `      const type = (e.type === 'sharp' ? 'sharp' : 'nimble') as 'sharp' | 'nimble';`;
const r2 = `      const type = (['sharp', 'nimble', 'swift', 'glam'].includes(String(e.type))
        ? String(e.type)
        : 'nimble') as 'sharp' | 'nimble' | 'swift' | 'glam';`;
if (!run.includes(r1)) throw new Error('enchant_random type anchor not found');
run = run.replace(r1, r2);

const r3 = `    case 'clear_gold': {`;
const r4 = `    case 'future_rewards_enchant': {
      // 亮片：之后的所有卡牌奖励都附魔指定附魔（官方「华彩」）
      run.flags = run.flags ?? {};
      run.flags.rewardEnchant = String(e.type ?? 'glam');
      run.log.push(\`之后的卡牌奖励将附魔「\${run.flags.rewardEnchant}」\`);
      return true;
    }
    case 'glam_first_reward': {
      // 华美发束：第一次卡牌奖励全部附魔华彩
      run.flags = run.flags ?? {};
      run.flags.glamFirstReward = true;
      return true;
    }
    case 'clear_gold': {`;
if (!run.includes(r3)) throw new Error('clear_gold anchor not found');
run = run.replace(r3, r4);

// takeReward：奖励卡附魔（亮片/华美发束）
const r5 = `    if (run.flags?.rewardUpgrade && !eggUpgraded) {
      run.upgraded.push(cardId);
      run.log.push(\`奖励卡已升级：\${cardLabel(data, cardId)}\`);
    }`;
const r6 = `    if (run.flags?.rewardUpgrade && !eggUpgraded) {
      run.upgraded.push(cardId);
      run.log.push(\`奖励卡已升级：\${cardLabel(data, cardId)}\`);
    }
    // 亮片 / 华美发束：奖励卡附魔「华彩」（每场战斗可重放一次）
    const rewardEnchant = run.flags?.rewardEnchant as string | undefined;
    const firstGlam = run.flags?.glamFirstReward === true;
    if (rewardEnchant || firstGlam) {
      run.enchants = run.enchants ?? [];
      run.enchants.push({ id: cardId, type: 'glam', value: 1 });
      if (firstGlam) run.flags!.glamFirstReward = false;
      run.log.push(\`奖励卡附魔「华彩」：\${cardLabel(data, cardId)}\`);
    }`;
if (!run.includes(r5)) throw new Error('takeReward anchor not found');
run = run.replace(r5, r6);
writeFileSync(join(SRC, 'run.ts'), run, 'utf8');
console.log('run.ts：新 op future_rewards_enchant / glam_first_reward + 奖励卡附魔');

// ───────── 4) 遗物数据 ─────────
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(relics.map((r) => [r.id, r]));
const patch = (id, o) => {
  const r = byId.get(id);
  if (!r) { console.log('⚠ 找不到', id); return; }
  Object.assign(r, o);
};
patch('relic_wing_charm', {
  trigger: 'combat_win',
  effects: [{ op: 'enchant_random', count: 1, type: 'swift', value: 1 }],
  note: '忠实：每次卡牌奖励随机 1 张牌附魔「迅捷 1」（第一次打出该牌时抽 1 张）',
  zh_desc: '每次卡牌奖励中随机 1 张牌获得附魔「迅捷 1」。',
  hidden: false,
});
patch('relic_glitter', {
  trigger: 'pick_up',
  effects: [{ op: 'future_rewards_enchant', type: 'glam' }],
  note: '忠实：之后所有卡牌奖励附魔「华彩」（每场战斗可重放一次）',
  zh_desc: '之后的所有卡牌奖励附魔「华彩」。',
  hidden: false,
});
patch('relic_silken_tress', {
  trigger: 'pick_up',
  effects: [{ op: 'clear_gold' }, { op: 'glam_first_reward' }],
  note: '忠实：失去全部金币；第一次卡牌奖励全部附魔「华彩」',
  zh_desc: '拾取时失去所有金币，第一次卡牌奖励的牌附魔「华彩」。',
  hidden: false,
});
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log('遗物数据：羽翼护符→迅捷 / 亮片→华彩奖励 / 华美发束→首次奖励华彩');
