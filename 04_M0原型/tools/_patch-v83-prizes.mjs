// v83：战斗奖励池排除中立/无色牌（按官方：无色橙卡只在商店等途径）；精致折扇描述；孤注一掷测试
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;
const REF = `${ROOT}/03_数据与原型/参考`;
const TESTS = `${ROOT}/04_M0原型/tests`;

// ───────── 1) cardPoolOf：默认不含中立；商店/无色池显式开启 ─────────
let run = readFileSync(`${SRC}/run.ts`, 'utf8');
const oldPool = `export function cardPoolOf(data: GameData, run: RunState, which: 'class' | 'minion'): CardDef[] {
  // 万花筒（Kaleidoscope）：奖励池里会出现其他职业的牌（用户口径）
  const kaleido = run.relics.includes('relic_kaleidoscope');
  return [...data.cards.values()].filter((c) => {
    if (c.rarity === 'basic' || c.type === 'status' || c.type === 'curse' || c.class === 'special') return false;
    if (which === 'minion') return c.class === 'minion';
    if (kaleido) return c.class !== 'minion';
    return c.class === run.classId || c.class === 'neutral';
  });
}`;
const newPool = `export function cardPoolOf(
  data: GameData, run: RunState, which: 'class' | 'minion', includeNeutral = false,
): CardDef[] {
  // 万花筒（Kaleidoscope）：奖励池里会出现其他职业的牌（用户口径）
  const kaleido = run.relics.includes('relic_kaleidoscope');
  return [...data.cards.values()].filter((c) => {
    if (c.rarity === 'basic' || c.type === 'status' || c.type === 'curse' || c.class === 'special') return false;
    if (which === 'minion') return c.class === 'minion';
    // v83：万花筒只给「其他职业」牌，不混入无色牌
    if (kaleido) return c.class !== 'minion' && c.class !== 'neutral';
    // v83：战斗奖励默认只出本职业牌 —— 中立/无色牌（含橙卡）不在战斗奖励池，
    // 只能通过商店、事件、无色来源获得（官方行为）。商店/无色池显式传 includeNeutral=true。
    if (c.class === run.classId) return true;
    return includeNeutral && c.class === 'neutral';
  });
}`;
if (!run.includes(oldPool)) throw new Error('cardPoolOf anchor not found');
if (run.includes('v83：战斗奖励默认只出本职业牌')) {
  console.log('cardPoolOf 已改');
} else {
  run = run.replace(oldPool, newPool);
  console.log('run.ts：cardPoolOf 排除中立（默认）');
}
// 无色池（rollCardRewardChoices 的 kind='colorless'）：显式含中立
run = run.replace("    pool = cardPoolOf(data, run, 'class').filter((c) => c.class === 'neutral');",
  "    pool = cardPoolOf(data, run, 'class', true).filter((c) => c.class === 'neutral');");
// 商店卡池：显式含中立（商店卖无色卡）
const shopCardAnchor = "  const cardPool = (rarity: string) => cardPoolOf(data, run, rollCardPool(data, run, rng)).filter((c) => c.rarity === rarity);";
if (run.includes(shopCardAnchor)) {
  run = run.replace(shopCardAnchor,
    "  // v83：商店的无色卡架需要中立牌（战斗奖励不含）\n  const cardPool = (rarity: string) => cardPoolOf(data, run, rollCardPool(data, run, rng), true).filter((c) => c.rarity === rarity);");
  console.log('run.ts：商店卡池含中立');
}
writeFileSync(`${SRC}/run.ts`, run, 'utf8');

// ───────── 2) 精致折扇描述 ─────────
const rp = `${REF}/STS2_遗物_映射.json`;
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const fan = relics.find((r) => r.id === 'relic_ornamental_fan');
if (fan) {
  fan.zh_desc = '每打出 3 张攻击牌，获得 4 点格挡。';
  fan.note = '忠实：每打出 3 张攻击牌，获得 4 点格挡';
  writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
  console.log('数据：精致折扇描述已修正');
}

// ───────── 3) 孤注一掷测试（0 伤害/全格挡不触发） ─────────
const tp = `${TESTS}/relicFaithful.test.ts`;
let t = readFileSync(tp, 'utf8');
if (!t.includes('孤注一掷：0 点伤害不会触发死亡')) {
  t += `
// ─────────── v83：孤注一掷判定 ───────────
test('孤注一掷：0 点伤害不会触发死亡', () => {
  const { state } = openBattle([]);
  state.player.hp = 40;
  state.player.block = 0;
  state.player.statuses.set('gambit', 1);
  applyDamage(data, state, state.player, 0, { isAttack: true });
  assert.equal(state.player.hp, 40, '0 伤害不应触发即死');
});

test('孤注一掷：完全被格挡的攻击伤害不会触发死亡', () => {
  const { state } = openBattle([]);
  state.player.hp = 40;
  state.player.block = 20;
  state.player.statuses.set('gambit', 1);
  applyDamage(data, state, state.player, 5, { isAttack: true });
  assert.equal(state.player.hp, 40, '全部格挡后没有掉血，不应死亡');
  assert.equal(state.player.block, 15);
});
`;
  writeFileSync(tp, t, 'utf8');
  console.log('测试：已加孤注一掷 0 伤害/全格挡用例');
}
