// 效果原语解释器统一导出入口（实现拆分于 ./effects/ 子模块，对外保持零改动兼容）

export type { EffectContext, RelicWhen } from './effects/helpers.ts';
export {
  collectRelicPassives,
  passiveOf,
  countUnits,
  resolveTargets,
  evalCondition,
  runEffects,
} from './effects/helpers.ts';

export {
  triggerStatuses,
  runRuneAction,
  processDeathrattles,
  executeMinionStrike,
  spreadPoisonOnDeaths,
  fireRelicTrigger,
  fireCountTriggers,
  onPlayerLosesHp,
  onPlayerExhausts,
  tryRevive,
} from './effects/hooks.ts';

export type { PlayCardResult } from './effects/play.ts';
export {
  executeOne,
  usePotionInBattle,
  pendingPickCount,
  choosePendingCard,
  pickFromHand,
  finishAnyDiscard,
  flushHpLossTriggers,
  playCardWithoutCost,
  playCard,
} from './effects/play.ts';
