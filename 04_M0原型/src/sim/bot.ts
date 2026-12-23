// 自动对局机器人统一导出入口（拆分于 ./bot/ 子模块，对外保持零改动兼容）

export type { BattleOptions, BattleResult } from './bot/eval.ts';
export {
  playableCards,
  incomingDamage,
  chooseTarget,
  maybeDrinkPotion,
} from './bot/eval.ts';

export { scoreCard } from './bot/scoring.ts';

export {
  playBotTurn,
  expandDeck,
  applyRunEnchants,
  runBattle,
} from './bot/runner.ts';
