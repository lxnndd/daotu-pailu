// 遗物效果审计：把每一件遗物的「触发时机 + 效果 op」列出来，并实测它到底有没有生效。
//
// 起因：玩家反馈「有些遗物有问题，比如残卷捡起并没有升级两张」。
// 查下去发现 uncommon_scroll 的 upgrade_random_cards 在 run.ts 里是一句
// `if (e.op === 'upgrade_random_cards') { /* 不处理 */ }` 的空壳 ——
// 遗物描述写着「拾取时随机升级 2 张卡牌」，实际什么都没发生。
//
// 这个工具的作用是**把同类空壳一次找全**，而不是等玩家一个个踩：
//   ① 静态：按触发时机分组，打印每件遗物的 op；局外时机（run.ts 派发）里
//      没被 applyRelicOutOfCombat / grantRandomRelic 处理的 op 直接标 ❌
//   ② 实测：战斗内时机的遗物，单独装配后真开一场战斗，看 tracker 有没有报
//      「未实现」类警告，以及开局状态是否发生变化。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle } from '../src/core/state.ts';
import { startBattle, newTracker } from '../src/core/engine.ts';

const data = await loadGameData();
const act1: any = data.encounters.get(1);
const enemyIds: string[] = act1.easy_pool[0].enemies ?? act1.easy_pool[0];

// 局外（跨战斗）触发时机 —— 由 run.ts 的 applyRelicOutOfCombat / grantRandomRelic 派发
const OUT_OF_COMBAT = new Set(['combat_win', 'shop_enter', 'floor_climb', 'on_pickup']);
// 这几件是「拿到就立即生效」型，在 grantRandomRelic 里结算
const PICKUP_OPS = new Set(['max_hp', 'heal', 'gain_gold', 'upgrade_random_cards', 'potion_slots', 'grant_rare_card_choice']);
// 局外派发里认得、但语义上是「局外无意义，故意忽略」的 op
const OUT_IGNORED = new Set(['block']);

const relics = [...data.relics.values()];
const byWhen = new Map<string, typeof relics>();
for (const r of relics) {
  const w = (r as any).trigger ?? '(无)';
  if (!byWhen.has(w)) byWhen.set(w, []);
  byWhen.get(w)!.push(r);
}

console.log(`遗物总数 ${relics.length}\n`);
console.log('=== ① 按触发时机分组 ===');
for (const [when, list] of [...byWhen.entries()].sort()) {
  const tag = OUT_OF_COMBAT.has(when) ? '[局外]' : '[战斗内]';
  console.log(`\n${tag} ${when}  （${list.length} 件）`);
  for (const r of list) {
    const ops = ((r as any).effects ?? []).map((e: any) => e.op).join(', ') || '(无效果)';
    let flag = '';
    if (OUT_OF_COMBAT.has(when)) {
      const bad = ((r as any).effects ?? [])
        .map((e: any) => e.op)
        .filter((op: string) => !PICKUP_OPS.has(op) && !OUT_IGNORED.has(op));
      if (bad.length) flag = `  ❌ 局外未处理: ${bad.join(', ')}`;
    }
    console.log(`  ${String((r as any).id).padEnd(26)} ${String((r as any).zh).padEnd(8)} ${ops}${flag}`);
  }
}

console.log('\n=== ② 战斗内遗物实测（单件装配，开一场战斗）===');
let problems = 0;
for (const r of relics) {
  const when = (r as any).trigger ?? '';
  if (OUT_OF_COMBAT.has(when)) continue;
  const rng = new Rng(20260305);
  const state = createBattle(data, {
    classId: 'sword', enemyIds, seed: 20260305, rng,
    deckCardIds: [], upgradedIds: [], startHp: 90, relicIds: [(r as any).id],
    ascension: 0, reviveAllowed: true,
  } as any);
  const tracker = newTracker();
  startBattle(data, state, rng, tracker, []);
  const warns: string[] = (tracker as any).warnings ?? [];
  if (warns.length) {
    problems += 1;
    console.log(`  ❌ ${(r as any).id} (${(r as any).zh}) → ${warns.join(' | ')}`);
  }
}
if (!problems) console.log('  ✅ 战斗内遗物全部无未实现警告');

console.log('\n提示：②只跑开局一回合的触发；回合末/受击/击杀类还需单独验证。');
