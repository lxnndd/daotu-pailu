// 逐回合看机器人到底怎么打 —— 用来回答「机器人为什么会在这一场里掉这么多血」。
// 用法：node tools/_probe-fight.ts [敌人id] [职业] [局数]
// 默认：符修打 act2_iron_corpse（诊断里 300 局中击杀 70 局的头号杀手）。
import { loadGameData } from '../src/data/loader.ts';
import { Rng } from '../src/core/rng.ts';
import { createBattle, makeCard, getStatus, computeCost } from '../src/core/state.ts';
import { startBattle, endPlayerTurn, enemyTurn, endOfRound, isOver, newTracker } from '../src/core/engine.ts';
import { playBotTurn, playableCards, incomingDamage, scoreCard } from '../src/sim/bot.ts';
import { cardPoolOf, createRun } from '../src/core/run.ts';
import type { BattleState } from '../src/core/types.ts';

const data = await loadGameData();
const enemyId = process.argv[2] ?? 'act2_iron_corpse';
const classId = process.argv[3] ?? 'talisman';
const SEED = Number(process.argv[4] ?? 1);
const SHOW = process.argv[5] === 'show';

const rng = new Rng(SEED);
// 造一套「二层中期」的牌组：起始卡组 + 12 张职业牌 + 6 张随从牌，等同于打到二层的典型状态
const run = createRun(data, { classId, seed: SEED, rng, ascension: 0 });
for (let i = 0; i < 12; i++) run.deck.push(rng.pick(cardPoolOf(data, run, 'class')).id);
for (let i = 0; i < 6; i++) run.deck.push(rng.pick(cardPoolOf(data, run, 'minion')).id);

const state: BattleState = createBattle(data, { classId, enemyIds: [enemyId], seed: SEED, rng });
state.player.hp = Math.min(62, state.player.maxHp);   // 二层中期的典型血量
state.relics = [...run.relics];
const tracker = newTracker();
// 牌组必须在 startBattle 之前重建 —— 否则会清掉 startBattle 抽好的起手 5 张
state.drawPile = run.deck.map((id: string) => makeCard(id));
rng.shuffle(state.drawPile);
startBattle(data, state, rng, tracker);

const units = (st: BattleState) => st.summons.filter((s) => s.hp > 0)
  .map((s) => `${data.summons.get(s.defId)?.zh ?? s.defId}(${s.atk ?? 0}/${s.hp}${s.kind === 'rune' ? '符' : ''}${s.decay != null ? '·散' + s.decay : ''})`).join(' ') || '无';
const foes = (st: BattleState) => st.enemies.filter((e) => e.hp > 0)
  .map((e) => `${data.enemies.get(e.defId)?.zh ?? e.defId}(${e.hp}/${e.maxHp} 盾${e.block})`).join(' ');

let guard = 0;
console.log(`\n=== ${classId} vs ${enemyId} · seed ${SEED} · 起手 ${state.player.hp}/${state.player.maxHp} · 卡组 ${run.deck.length} 张 ===`);
while (!isOver(state) && guard++ < 300) {
  const hp0 = state.player.hp, blk0 = state.player.block;
  // 出牌前的「决策现场」：机器人看到什么、给每张牌打了多少分
  const playable = playableCards(data, state);
  const inc = incomingDamage(data, state);
  console.log(`  决策现场 手牌${state.hand.length} 可打${playable.length} 预判来伤${inc} 法力${state.energy}` +
    (playable.length ? ' | ' + playable.map((c) =>
      `${data.cards.get(c.defId)?.zh}${c.upgraded ? '+' : ''}(费${computeCost(data, c)}=${scoreCard(data, state, c, 'greedy', inc).toFixed(1)})`).join(' ') : ''));
  const n = playBotTurn(data, state, rng, {} as any, tracker);
  console.log(`T${String(state.turn).padStart(2)} 出牌 ${n} 张 | 我 ${hp0}→${state.player.hp} 盾 ${blk0}→${state.player.block} 法力 ${state.energy} | 敌 ${foes(state)} | 场 ${units(state)}`);
  if (SHOW) for (const c of state.hand) console.log(`      手牌余: ${data.cards.get(c.defId)?.zh ?? c.defId}`);
  if (!isOver(state)) enemyTurn(data, state, rng, tracker);
  console.log(`      敌回合后 我 ${state.player.hp}/${state.player.maxHp} 盾 ${state.player.block} | 敌 ${foes(state)} | 场 ${units(state)}`);
  if (!isOver(state)) endOfRound(data, state, rng, tracker);
}
console.log(`结果：${isOver(state) ? (state.enemies.every((e) => e.hp <= 0) ? '胜' : '败') : '超时'} · 回合 ${state.turn} · 剩余生命 ${Math.max(0, state.player.hp)}/${state.player.maxHp}`);
const warnings = tracker.warnings ?? [];
if (warnings.length) console.log(`警告 ${warnings.length} 条：${[...new Set(warnings)].slice(0, 6).join(' / ')}`);
