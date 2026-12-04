// 遗物审查探针：逐条验证「效果到底有没有发生」。
// 起因：用户 m06920「你的疾风符遗物效果真的有意义吗，审查一下所有遗物，
//       之前还出现商店里要花144块买一个得到获得100块的遗物」
// 用法：node tools/_probe-relic-audit.ts
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createRun, buildShop } from '../src/core/run.ts';
import { createBattle } from '../src/core/state.ts';
import { startBattle, startPlayerTurn, newTracker } from '../src/core/engine.ts';
import { playCard } from '../src/core/effects.ts';

const data = await loadGameData();
const act1: any = data.encounters.get(1);
const enemyIds: string[] = act1.easy_pool[0].enemies ?? act1.easy_pool[0];

/** 造一场只有指定遗物的战斗（起始卡组用剑修，牌不重要） */
function mk(relicIds: string[], seed = 7717) {
  const rng = new Rng(seed);
  const st = createBattle(data, {
    classId: 'sword', enemyIds, seed, rng,
    ascension: 0, reviveAllowed: true,
  } as any);
  // ★ createBattle 只认 {classId, enemyIds, seed, rng, ascension, reviveAllowed}，
  //   多传的 relicIds/deckCardIds 会被静默忽略 —— 必须在建好 state 之后再打补丁。
  st.relics = [...relicIds];
  return { rng, st, tracker: newTracker() };
}

/** 把抽牌堆补满，避免测「抽几张」时被牌堆掏空干扰 */
function refill(st: any) {
  st.drawPile = Array.from({ length: 40 }, (_, i) => ({
    uid: 5000 + st.turn * 100 + i, defId: 'sword_guard', upgraded: false, costOverride: null,
  }));
  st.discardPile = [];
}

// ── ① 静心珠：只该在前 3 回合多抽 1 张 ──
{
  const { rng, st, tracker } = mk(['common_calm_bead']);
  startBattle(data, st, rng, tracker);
  const rows: string[] = [];
  for (let t = 1; t <= 6; t++) {
    rows.push(`T${st.turn + 1}=${st.hand.length}`);
    st.hand = [];
    refill(st);
    startPlayerTurn(data, st, rng, tracker);   // 它自己会 state.turn++
  }
  console.log('① 静心珠 每回合手牌数（基线抽 5）:', rows.join(' '));
  console.log('   期望 T1~T3 = 6，T4 起 = 5');
}

// ── ② 天机盘：+1 能量、少抽 1 张 ──
{
  const { rng, st, tracker } = mk(['boss_heaven_plate']);
  startBattle(data, st, rng, tracker);
  const rows: string[] = [];
  for (let t = 1; t <= 4; t++) {
    rows.push(`T${st.turn + 1}=手${st.hand.length}/能${st.energyMax}`);
    st.hand = [];
    refill(st);
    startPlayerTurn(data, st, rng, tracker);   // 它自己会 state.turn++
  }
  console.log('② 天机盘 每回合（手牌/能量上限）:', rows.join(' '));
  console.log('   期望 手牌 4（少抽 1）、能量上限 = 曲线值 + 1');
}

// ── ③ 疾风符：每回合第 1 张 0 费牌抽 1 张 ──
{
  const { rng, st, tracker } = mk(['uncommon_wind_talisman']);
  startBattle(data, st, rng, tracker);
  st.energy = 9; st.energyMax = 9;
  const zc = (uid: number) => ({ uid, defId: 'neutral_dagger', upgraded: false, costOverride: null });
  st.hand = [zc(1), zc(2), zc(3)] as any;
  const before = st.hand.length;
  const tgt = st.enemies[0];
  const r1 = playCard(data, st, rng, st.hand[0] as any, tgt, tracker);
  const after1 = st.hand.length;                 // 打 1 张 -1，遗物 +1 → 仍 3
  playCard(data, st, rng, st.hand[0] as any, tgt, tracker);
  const after2 = st.hand.length;                 // 本回合第 2 张：只 -1
  console.log(`③ 疾风符 起始手牌=${before} · 打第 1 张 0 费后=${after1}（期望 3 = 每回合一次抽牌）`
    + ` · 打第 2 张后=${after2}（期望 2 = 不再抽）· 首张出牌结果=${JSON.stringify(r1)}`);
  console.log('   同时确认 0 费牌本身不花能量：法力 9 →', st.energy);
}

// ── ④ 商店：价值就是金币的遗物不该上架 ──
{
  let hits = 0, sample = 0;
  for (let i = 0; i < 300; i++) {
    const rng = new Rng(90000 + i);
    const run = createRun(data, { classId: 'sword', seed: 90000 + i, ascension: 0, rng });
    for (const it of buildShop(data, run, rng)) {
      if (it.kind === 'relic') {
        sample++;
        const r = data.relics.get(it.id)!;
        const gold = r.effects.filter((e: any) => e.op === 'gain_gold')
          .reduce((a: number, e: any) => a + (e.amount ?? 0), 0);
        if (gold > 0 && it.price >= gold) hits++;
      }
    }
  }
  console.log(`④ 商店 300 次共 ${sample} 个遗物货位，「买价 ≥ 金币回报」的 = ${hits}（期望 0）`);
}

// ── ⑤ 全遗物静态清单：触发时机 + 效果 op ──
{
  console.log('⑤ 全部遗物：');
  for (const r of data.relics.values()) {
    const ops = r.effects.map((e: any) => e.op).join('+');
    console.log(`   ${String(r.rarity).padEnd(9)} ${String(r.id).padEnd(24)} ${String(r.trigger).padEnd(20)} ${ops}`);
  }
}
