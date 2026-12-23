// 回合状态机统一导出入口（拆分于 ./engine/ 子模块，对外保持零改动兼容）

export type { Tracker } from './engine/turn.ts';
export {
  triggerShieldBreak,
  newTracker,
  startBattle,
  startPlayerTurn,
  endPlayerTurn,
} from './engine/turn.ts';

export {
  summonPhase,
  minionAttack,
  enemyTurn,
  endOfRound,
  isOver,
  enemyIntents,
} from './engine/phases.ts';

export { stateHash, makeSummon } from './state.ts';
