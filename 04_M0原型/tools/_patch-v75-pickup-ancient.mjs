// v75：两个修复
// 1) addRelic 以前无条件执行所有 effects —— 导致「战斗胜利/回合开始/进入商店」类遗物（钓鱼竿等）在拾取时
//    就触发一次（用户：钓鱼竿开局升级一张，打完又升级一张）。改为只执行 pick_up 类效果。
// 2) 「涅奥的牺牲」缺 ancient_group → 混进普通随机池（用户：？房间宝箱开出先古遗物）。
//    归入涅奥诅咒池（官方 8 件，v57 删涅奥骨骰后只剩 7，正好补足）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) run.ts：addRelic 只执行拾取类效果 ─────────
let run = readFileSync(join(SRC, 'run.ts'), 'utf8');
const a1 = `  // 拾取立即生效型效果：统一走 applyRelicRunEffect（max_hp/heal/gain_gold/加牌/遗物/药水/
  // 升级/移除/变化/稀有卡三选一 都在这一个入口里），避免每加一种 op 就要在这里补一条。
  for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);`;
const b1 = `  // v75：只有「拾取时」类的效果才在获得遗物时结算。
  // 以前无条件执行全部 effects —— 于是战斗胜利/回合开始/进商店类遗物（钓鱼竿 upgrade_random_cards、
  // 余烬茶 apply_status 等）在拾取瞬间就错误触发一次，玩家会看到「开局升一张、打完又升一张」。
  const isPickup = !relic.trigger || relic.trigger === 'pick_up';
  if (isPickup) {
    for (const e of relic.effects) applyRelicRunEffect(data, run, rng, e, relic);
  }
  for (const ex of relic.extra_triggers ?? []) {
    if (ex.trigger !== 'pick_up') continue;
    for (const e of ex.effects) applyRelicRunEffect(data, run, rng, e, relic);
  }`;
if (!run.includes(a1)) throw new Error('addRelic effects anchor not found');
if (run.includes('v75：只有「拾取时」类的效果')) {
  console.log('run.ts：已修过（跳过）');
} else {
  run = run.replace(a1, b1);
  writeFileSync(join(SRC, 'run.ts'), run, 'utf8');
  console.log('run.ts：addRelic 只执行 pick_up 效果');
}

// ───────── 2) 涅奥的牺牲归入涅奥诅咒池 ─────────
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const sac = relics.find((r) => r.id === 'relic_neows_sacrifice');
if (!sac) throw new Error('relic_neows_sacrifice not found');
if (!sac.ancient_group) {
  sac.ancient_group = 'neow_curse';
  sac.ancient_act = 1;
  sac.note = '忠实：拾取时获得 1 瓶龙涎香（回复 50% 最大生命；战斗中使用额外进行一个回合）与 1 张「愧疚」诅咒；属涅奥诅咒池（v75 修正：以前缺 ancient_group 会混进普通随机池）';
  writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
  console.log('数据：涅奥的牺牲 → neow_curse 池');
} else {
  console.log('数据：涅奥的牺牲已有分组', sac.ancient_group);
}
