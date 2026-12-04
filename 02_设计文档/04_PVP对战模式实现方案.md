# 《道途牌录》PvP 对战模式实现方案

> 版本：规划稿 v1（2026-10-31）
> 适用代码基线：v97（git `6dc0d14`）｜ **实施状态（2026-11-06 / v178）：M0~M3 已全部落地并上线**（双 BattleState 投影方案、长轮询房间、超时 AI 托管、断线重连/会话恢复、反作弊限流、4 位数字房号、炉石式界面与拖拽出牌）
> 结论先行：**推荐「两阶段」路线——先上零内核改动的「同种子竞速」（约 1~2 天，把网络/房间/对战入口跑通），再做「实时同场决斗」（约 2 周，内核以「双人视图委托」方式改造，PvE 代码与全部测试保持不变）。**

---

## 0. TL;DR（一页结论）

| 问题 | 结论 |
|---|---|
| 现有引擎能否直接支持两人对打？ | **不能直接**。`BattleState` 的玩家侧字段是平铺的（手牌/能量/牌堆/遗物/随从/回合统计），`playCard` 把 `self` 硬编码为 `state.player`；引擎假设「1 名玩家 vs N 个敌人」 |
| 改造量有多大？ | 不做抽象：约 500+ 处改动、2~3 周且易回归。用「**行动方视图委托**」：`state` 上行动方字段改为 getter/setter，委托到 `state.sides[activeSide]`，引擎与 `effects.ts` 的 233 处 `state.player` 引用**一行不改**；真正新增的只有「双方状态模型 + 投影/回写 + PvP 回合机 + 网络层 + 前端 PvP 面板」，约 1500~2000 行新代码，1.5~2 周 |
| 网络层怎么做（零依赖约束）？ | **HTTP 长轮询**足够（回合制出手节奏慢）。`server.mjs` 现有静态服务加 `/api/pvp/*` 路由即可，不需要 WebSocket（Node 24 也无内置 WS 服务端） |
| 前端怎么改？ | 现有 `web/template.html` 已是单文件应用。PvP 作为**第二种模式**接入同一模板：新增对方面板 + 隐藏爬塔 UI + 出牌改走网络动作，约 400~600 行 JS |
| 首版 PvP 规则怎么定？ | PvP 用**独立数值表**（不改 PvE）：90 血、3 能量起每回合 +1、抽 5、手牌上限 10、随从上限 5、30 张构筑卡组、2 瓶药水、1 个起始遗物；先手少抽 1 张做补偿 |
| 平衡怎么保证？ | 首版不追求平衡，用「bot 对 bot 决斗」跑胜率分布（复用 `bot.ts` 决策函数），目标五职业胜率差 < 10pt、平均回合数 8~14；禁限卡清单由自动对打发现无限循环后补充 |
| 最大的技术风险 | ①`playCard` 内对行动方单例的隐式依赖（用视图委托消除，但需要一次全量审计）；②遗物/药水/随从在双方视角下的归属；③`template.html` 单机流程较深，PvP 面板接入需谨慎改 `stepInner()` 状态机 |

---

## 1. 目标、范围与不做什么

### 1.1 目标

- 两名玩家通过浏览器（同一台机器双击开、或各自远程访问）进行 **1v1 回合制卡牌对战**：各自 1 名角色、独立手牌/能量/牌堆/遗物/随从，轮流行动，血量归零判负。
- 具备完整对战体验闭环：开房间 / 加入房间 → 选职业与卡组 → 决斗 → 结算（胜/负/平） → 再来一局。
- 部署方式沿用现有单机（systemd `cardgame`，端口 8728），**不引入任何第三方依赖**。

### 1.2 范围（首版 PvP v1）

做：房间码对战、30 张卡组构筑、实时同场轮流出手、回合超时托管、断线重连、胜负结算、bot 对打平衡验证。

不做（后续版本）：天梯/积分匹配、观战、回放分享、赛季、PvP 专属卡/机制、跨职业混搭、3 人以上。

### 1.3 沿用既有架构判断

`02_设计文档/01_技术架构方案.md:353` 已写明：「联机能力靠『输入驱动 + 确定性 + headless 可跑』预留，不做实时同步；未来加联机只是『加一层』，不是『重写』」。

本方案正是「加一层」：**服务端权威执行、客户端只发动作/收投影**。确定性 RNG（`src/core/rng.ts`，种子驱动）与 headless（`bot.ts` 已能无 UI 跑完整战斗）是现成的基础。

---

## 2. 现状评估（代码级）

### 2.1 可复用资产（约占 PvP 工作量的 80%）

| 模块 | 现状 | PvP 复用方式 |
|---|---|---|
| 卡牌/遗物/状态/敌人数据 | `03_数据与原型/data/*.json`（359 卡、268 遗物、113 状态、45 敌人） | 服务端加载同一份数据（`loadGameData()`） |
| 效果解释器 | `04_M0原型/src/core/effects.ts`（2411 行，`runEffects`/`playCard`/`triggerStatuses`） | 原样复用（见 §3 视图委托） |
| 战斗状态与牌堆 | `src/core/state.ts`（`createBattle`/`makeCard`/`drawCards`/`makeEnemy`） | 扩展为双方视图 |
| 回合机 | `src/core/engine.ts`（684 行，`startBattle→startPlayerTurn→endPlayerTurn→enemyTurn→endOfRound`） | 扩展出 PvP 分支 |
| 伤害结算 | `src/core/damage.ts`（格挡/状态/buff 结算） | 原样复用 |
| 机器人 | `src/sim/bot.ts`（`playableCards`/`scoreCard`/`playBotTurn`/`chooseTarget`） | 抽成 side 通用后做 AI 托管与 bot 对打 |
| 前端渲染 | `04_M0原型/web/template.html`（3213 行，`G.state` 渲染） | 复用牌面/敌人/提示组件，新增对方面板 |
| 构建 | `04_M0原型/tools/build-web.mjs`（stripTypeScriptTypes 内联核心） | 新增产出 `dist/core.mjs` 给服务端用 |
| 部署 | `04_M0原型/tools/deploy.mjs`（ssh2 上传 + systemd） | 增加 `pvp.mjs` 文件上传 |

### 2.2 关键约束与耦合点

1. **`BattleState` 是「单玩家侧平铺」结构**（`src/core/types.ts:354-477`）：
   - 行动方单例字段：`player`、`energy/energyMax/energyStart/Growth/Cap`、`hand/drawPile/discardPile/exhaustPile`、`summons`、`relics/relicCounters/relicPassives/relicUsedThisTurn`、`cardsPlayedThisTurn/attacksPlayedThisTurn/...`、`handLimit/cardPlayLimit/lastPlayedCost/lastPlayedCardId`、`pendingPick/pendingCardChoose`、`lostHpLastTurn/lostHpThisTurn` 等。
   - 敌人侧：`enemies: EnemyInstance[]`。
   - `state.player` 在 `src/` 下共 **233 处**引用（`effects.ts` 118 / `engine.ts` 59 / `bot.ts` 31 / `damage.ts` 11 / `enemyAI.ts` 9 / `state.ts` 5）。
2. **`playCard` 硬编码 `self: state.player`**（`effects.ts:2249`），并直接读写 `state.energy/hand/cardsPlayedThisTurn/pendingPick/...`——但这些全是「行动方字段」，这一点有利：委托后语义自动正确。
3. **`resolveTargets`（`effects.ts:238-263`）** 已支持 `'self' | 'player' | 'target' | 'all_enemies' | 'random_enemy' | 'attacker' | 'none'`。PvP 中只要把「对方玩家 + 对方随从」放进 `state.enemies`，几乎所有目标语义就自动成立。
4. **`engine.ts` 的 `decayStatuses`**（:69）、玩家侧回合结束调用（:436）、敌人侧（:642）——PvP 需要按行动方结算。
5. **前端单机深度**：`template.html` 的 `G.run`（爬塔 RunState）与 `G.state`（BattleState）交织，`beginBattle()`（:993）把 `run.deck` 灌进 `drawPile`；`stepInner()`（:960）按 `run.phase` 切面板。PvP 不爬塔，需要「无 run 的战斗模式」分支。
6. **网络层现状**：`04_M0原型/web/server.mjs` 仅 55 行静态服务（`node:http` + `/health`），无路由框架、无 WebSocket、无状态存储。**Node 24 无内置 WebSocket 服务端**。

### 2.3 为什么不能简单「复制两份引擎各跑一边」

两份 `BattleState` 各自推演再互相同步，会出现「同一张随机数、同一次伤害结算在两边不一致」的经典双端漂移；且对手随从/遗物触发、格挡穿透、多段伤害的时序几乎无法对齐。**PvP 必须服务端单实例权威**，客户端只拿投影。

---

## 3. 核心设计：双人视图委托（本方案的技术心脏）

### 3.1 模型

```
BattleState（PvP 版）
├── sides: [SideState, SideState]        # 0=房主，1=挑战者，各自一整套「玩家侧」
│     ├── clazz/deck/hand/drawPile/discardPile/exhaustPile
│     ├── player: Combatant（hp/maxHp/block/statuses）
│     ├── summons: SummonInstance[]
│     ├── relics/relicCounters/relicPassives/relicUsedThisTurn
│     ├── energy/energyStart/energyGrowth/energyCap/energyMax
│     ├── cardsPlayedThisTurn/attacksPlayedThisTurn/...（全部回合统计）
│     └── pendingPick/pendingCardChoose/handLimit/cardPlayLimit/...
├── activeSide: 0 | 1                     # 当前行动方
├── turn / phase / rng / log / 战斗统计
└── enemies: EnemyInstance[]              # 行动方视角下的「对手侧」投影（含 foe_player 与 foe 随从）
```

**核心一招：`BattleState` 上的行动方字段全部改成 getter/setter，委托到 `sides[activeSide]`。**

```ts
// state.ts（示意）
const view = {
  get player() { return this.sides[this.activeSide].player; },
  set player(v) { this.sides[this.activeSide].player = v; },
  get energy() { return this.sides[this.activeSide].energy; },
  set energy(v) { this.sides[this.activeSide].energy = v; },
  // …hand/drawPile/summons/relics/统计/上限/待办 共约 40 个字段
};
Object.defineProperty(state, 'player', { get: () => state.sides[state.activeSide].player, set: (v) => { ... } , configurable: true });
```

- **TS 类型不受影响**：`types.ts` 里仍声明 `player: Combatant` 等属性（结构类型），运行期用 `Object.defineProperty` 变成访问器——类型层是属性、运行层是访问器，`tsc`/`stripTypeScriptTypes` 都不会报错。
- **`effects.ts` / `engine.ts` / `damage.ts` / `bot.ts` 的 233 处 `state.player` 一行不改**：因为它们天然只想操作「当前行动方」。
- 需要「对方侧」的操作在 PvP 里只有三类：①伤害/治疗作用到 `state.enemies` 里的 foe 投影；②回合切换时投影/回写；③结算与判断胜负。全部集中在新增的 `pvp.ts` 里。
- PvE 兼容：`PvE` 时 `activeSide` 恒为 0，`sides[0]` 即原 `state.player`，`enemies` 仍是真实敌人，行为与 v97 完全一致。

### 3.2 投影与回写（PvP 的同步边界）

每次行动方切换（或每次动作结算后）执行一次 `syncProjection(state)`：

1. **行动方 → enemies**：把 `sides[1-active].player` 包成一个特殊 `EnemyInstance{ kind: 'player', id: 'foe_player' }`，`sides[1-active].summons` 逐条包成 `kind:'minion'` 的 EnemyInstance，一起放进 `state.enemies`。属性（hp/block/statuses）**以 sides 为真源**。
2. **回写**：动作执行后，把 `state.enemies` 中 foe 投影的 hp/block/statuses 写回 `sides[1-active]`。
3. 随从：真源放在 `sides[i].summons`；`enemies` 里的投影每次重建（不做双向堆叠），避免重复结算。

这样 `all_enemies`（打对方玩家+随从）、`single_enemy`（指定对方单位）、`random_enemy` 全部自然可用，且不需要改 `resolveTargets`。

> 唯一需要新写的目标解析：敌方（对手）打我们时的「目标」就是 `foe_player` 投影，位于 `state.enemies[0]`——`chooseTarget` 与 UI 的目标选择都按 `state.enemies` 列表走，无需特判。

### 3.3 回合机改造（`engine.ts` + 新增 `src/pvp/battle.ts`）

PvP 回合循环（复用现有函数）：

```
startBattle → startPlayerTurn(activeSide=0)
  ↓ 房主出牌（playCard / 攻击随从 / 用技能 / 用药水，逐动作校验）
  ↓ endPlayerTurn(activeSide=0)  ← 触发回合结束效果（temp_strength 回收、turn_end_clear 状态清除）
  ↓ syncProjection()             ← 换视角
startPlayerTurn(activeSide=1) → 挑战者出牌 → endPlayerTurn → …
（有人血量 ≤ 0 → phase = 'pvp_finish'，写胜负）
```

- **不要复用 `enemyTurn`/`enemyAI`**：PvP 里没有 AI 敌人。`enemyTurn` 前的 `summon_phase`（随从攻击）需要保留但改为「行动方随从自动攻击对方」——现有 `runRuneAction`/随从逻辑是行动方视角，可直接复用（随从是行动方的一部分）。
- 新 phase：`pvp_wait_opponent`（等待对方动作）、`pvp_finish`。
- 胜负：动作后检查双方 hp；`reviveAllowed=false`（PvP 不带复活遗物）。
- 先手补偿：先手第 1 回合 `drawPerTurn - 1`（少抽 1 张）。

### 3.4 效果/状态兼容性审计清单

视图委托消除了大部分耦合，但以下需要逐条复查（预计 1~2 天）：

1. **指向「玩家」的效果**（`'player'` target）：如敌人给玩家上 debuff。PvP 中对手的「玩家」= `foe_player` 投影，需确认 `resolveTargets('player')` 走 `state.player`（行动方本人）而**不能**打到投影（否则自己打自己）。凡是「对手卡牌要求对方玩家」的 op，应改走 `'target'`/`'attacker'`。
2. **偷牌/看手牌类**（`pickFromHand`、`pendingCardChoose`）：只作用于行动方，PvP 无需扩展（v1 不做偷对手手牌）。
3. **治疗/回血上限**：`maxHp` 双方独立，`heal` 只作用于行动方 ✓。
4. **遗物触发**：`triggerStatuses`/`fireRelicTrigger` 读 `state.player` 与 `state.enemies`——行动方视角自动正确；但「对方回合的遗物触发」（如「荆棘」在受击反击）发生在行动方是对方时，需要确认触发者的归属：现有实现按 `state.player`（行动方）结算，因此**反击类效果在攻击方回合触发于攻击方**——这正是期望语义 ✓。
5. **死亡/复活**：`reviveUsed/reviveAllowed` 每侧一份。
6. **`state.log`**：统一由服务端生成（双方 client 收到裁剪后的 log 子集）。

### 3.5 投影裁剪（防作弊）

服务端每次动作后给**每个客户端**下发一份「该方视角的投影」，规则：

- 自己的手牌/牌堆顺序/遗物/药水：完整可见。
- 对方手牌：只见数量（`handCount`）；对方牌堆/弃牌堆：只见数量。
- 双方 hp/block/statuses/随从/攻击意图：完整可见。
- `log`：公开事件（伤害、状态、出牌名）可见；涉及手牌数值的随机事件只给摘要。

投影结构保持与 `BattleState` 同构（字段名不变，只是部分字段置空/摘要），前端渲染逻辑几乎不用改。

---

## 4. 网络层：HTTP 长轮询（零依赖）

### 4.1 为什么不是 WebSocket

- 回合制：每次动作间隔数百毫秒~数秒，长轮询延迟足够。
- Node 24 内置无 WS 服务端；手写 RFC6455（约 150 行）可行但会引入心跳/帧/掩码等额外维护面。
- 长轮询天然与现有 `node:http` 静态服务共存，`server.mjs` 加路由即可。

### 4.2 协议草案（JSON over HTTP）

```
POST /api/pvp/room            { classId, deck }            → { roomId, seat: 0, token }
POST /api/pvp/join            { roomId, classId, deck }    → { seat: 1, token }
GET  /api/pvp/poll?room=&token=&since=N                    → { seq, view, events[], phase, result? }
POST /api/pvp/action          { room, token, seq, action }  → { seq, view, events[] }
POST /api/pvp/ready           { room, token }               → { seq }（双方就绪后开始）
POST /api/pvp/leave           { room, token }
```

- `action` 类型：`{type:'play_card', handIndex, targetId?}`、`{type:'potion', index, targetId?}`、`{type:'end_turn'}`、`{type:'choose', pick:number[]}`（处理 `pendingPick`/`pendingCardChoose`）、`{type:'concede'}`。
- 幂等：`seq` 单调递增，重复提交同 seq 返回缓存结果。
- 服务端每 400ms~2s 轮询响应一次（有事件立即返回，无事件挂起至多 25s 再返回空）。
- 超时：每回合 90 秒，超时方由 bot 代打至回合结束（`playBotTurn` 复用），并给对局内提示。

### 4.3 房间与会话

- 内存 `Map<roomId, Room>`（进程重启丢房间，可接受；后续可落盘）。
- `roomId` 6 位字母数字；`token` 随机 32 字节，防止未授权操作。
- 房间生命周期：创建 → 加入 → 双方 ready → 战斗 → 结束（保留 10 分钟供观战/重连）。
- 断线重连：`poll` 带 `since` 即可从任意 seq 恢复投影；`seq` 存于内存。

### 4.4 服务端结构

```
04_M0原型/web/server.mjs       ← 加路由（~120 行）
04_M0原型/web/pvp.mjs          ← 房间管理 + 引擎驱动 + 投影裁剪（~450 行，新增）
04_M0原型/dist/core.mjs        ← 构建产物：strip TS 后的 core 完整可 import 模块（新增）
```

`core.mjs` 由 `build-web.mjs` 复用同一套 `stripTypeScriptTypes` 逻辑产出（把 core 的 8 个文件按序转译、保留 export）。

---

## 5. 前端改造

### 5.1 入口形态

- 现有 `三层试玩.html` 增加「PvP 对战」按钮（主菜单第二入口）。
- 进入 PvP 后走独立状态机：`G.mode = 'pvp'`，`G.pvp = { roomId, seat, token, seq, view }`；隐藏爬塔地图/奖励/商店 UI，显示「对战面板」。

### 5.2 对战面板布局

```
┌──────────────────────────────────────────────┐
│  对手（挑战者）: 职业 · HP 72/90 · 格挡 8 · 手牌 6 张 │  ← 对方面板（看得到 hp/block/状态/随从/手牌数）
├──────────────────────────────────────────────┤
│  战场：对方随从 / 我方随从（可点击选择目标）        │
├──────────────────────────────────────────────┤
│  我方：能量 3/3 · 抽牌堆 18 · 弃牌堆 5 · 遗物 2    │
│  手牌区（可点击出牌）                              │
│  [结束回合]  [投降]  [药水]                        │
└──────────────────────────────────────────────┘
```

### 5.3 改动点

| 位置 | 改动 |
|---|---|
| `G` 全局 | 增加 `mode/pvp` 状态，`render()` 分叉 |
| `beginBattle()` | PvP 分支：不建 `G.run`，从服务端 view 初始化 `G.state` |
| `stepInner()` | PvP 分支：按 `view.phase` 渲染（不再走爬塔 phase） |
| 出牌/结束回合/目标选择 | 从「直接调用本地引擎」改为「发 action + 更新 view」；UI 乐观更新可省略（长轮询回包 < 1.5s 可接受） |
| 新增 | 对方面板渲染、房间创建/加入界面、结算界面、超时倒计时 |
| 复用 | 牌面/卡牌细节/敌人/状态图标/伤害飘字/`showToast` 等既有函数 |

模板仍是纯 JS（不能写 TS），新增约 400~600 行。

---

## 6. 规则设计：PvP v1 数值

**独立数值表**（新增 `03_数据与原型/source/pvp.mjs` → `data/pvp.json`），不修改 PvE 的 `balance.json`：

| 项 | 值 | 说明 |
|---|---|---|
| 双方生命 | 90 | 与 PvE 起始 HP 一致，便于复用数值直觉 |
| 能量 | 每回合 3 点，第 2 回合起 +1（上限 10） | 沿用 `energy_start/energy_growth` |
| 抽牌 | 每回合 5 张（先手第 1 回合 4 张） | 先手补偿 |
| 手牌上限 | 10 | 沿用 |
| 随从上限 | 5 / 符文 5 | 沿用 |
| 药水 | 2 瓶 | 从 20 瓶药水中随机或自选 |
| 遗物 | 1 个起始遗物（职业专属）+ 0 个爬塔遗物 | v1 简化；后续可加「PvP 遗物池」 |
| 卡组 | 30 张构筑：职业池 32 张 + 中立 54 张中自选；同名普通/稀有上限 2、橙上限 1 | 抄爬塔构筑规则 |
| 升级/附魔 | v1 全部默认升级（减少构筑复杂度） | 后续可做「构筑+升级点数」 |
| 禁卡 | 无限循环/无限伤害组合（自动对打发现后列入 `pvp.banned`） | 首版先跑自动对打再定 |
| 胜负 | 对方 HP ≤ 0 获胜；超时方判负；双方同时 ≤ 0 判平 | |
| 回合上限 | 50 回合，否则按剩余 HP% 判 | 防拖平 |

**卡组构筑 UI**：复用爬塔的卡牌选择组件（`template.html` 已有卡牌网格/详情），新增「PvP 构筑」面板（选职业 → 选牌 → 确认 30 张）。工作量约 150 行。

---

## 7. 平衡与验证

### 7.1 bot 对 bot 决斗（核心验证手段）

新增 `04_M0原型/tools/run-pvp-sim.ts`：

- 双方各用 `bot.ts` 的 `playableCards/scoreCard/playBotTurn`（抽成 `side` 通用后）自动对打。
- 跑 5 职业 × 5 职业组合 × 200 局，产出：胜率矩阵、平均回合数、先手胜率、卡组使用率、无限循环告警（单回合超过 N 次伤害结算即报警）。
- 目标：五职业两两胜率在 35%~65% 之间；先手胜率 45%~55%；平均回合数 8~14。

### 7.2 测试

- 新增 `04_M0原型/tests/pvp.test.ts`：
  1. 视图委托正确性（`state.player`/`state.energy` 在 activeSide 切换后指向正确 side）
  2. 投影/回写幂等（多次 `syncProjection` 不改变 hp）
  3. 双方轮流出手的伤害/格挡/状态正确
  4. 随从归属与目标选择
  5. 胜负判定（含同时死亡）
  6. 投影裁剪（对方手牌不可见）
  7. 动作幂等（重复 seq）
- 回归：现有 555 项测试必须全绿（视图委托对 PvE 是 No-op）。

### 7.3 上线验收

- 线上双开浏览器完整打一局（含一次超时托管、一次断线重连）。
- 部署后 `/health` 200、`/api/pvp/room` 创建成功、公网可访问。
- v98 版本号与交接文档同步。

---

## 8. 里程碑与工作量

| 阶段 | 内容 | 工作量 | 验收 |
|---|---|---|---|
| **M0 技术验证** | `sides/activeSide` 模型 + getter 委托 + `syncProjection` + PvP 回合机；本地双开（两个浏览器窗口 → 同进程双 side）跑通「互相打牌到死人」 | 2~3 天 | 本地双开能打完一局，无手动同步代码 |
| **M1 房间与网络** | `pvp.mjs` 房间/协议/长轮询、服务端权威、投影裁剪；前端 PvP 面板 + 构筑界面 | 3~4 天 | 两台机器（或两浏览器）经 HTTP 打完一局 |
| **M2 健壮与上线** | 断线重连、超时托管、投降、结算 UI、bot 对打平衡、禁卡表、测试补齐 | 3~4 天 | 线上验收清单全过；555 + pvp 测试全绿 |
| **M3 可选** | 匹配/天梯/观战/回放/赛季 | 1 周+ | — |

总工期：**M0~M2 约 9~11 个工作日**（单人）；若只做「竞速」轻量版，1~2 天。

### 8.1 轻量版对照（如想先上线）

| 形态 | 做法 | 内核改动 | 工作量 |
|---|---|---|---|
| 同种子竞速 | 双方各自爬同一局（同 seed），比层数/耗时 | 0 | 1~2 天 |
| 幽灵决斗 v1 | 对方爬塔快照作为「特殊敌人」，招式由卡组折算成固定攻击/防御/上buff（不真实出牌） | 低（新增 1 个敌人模板 + 招式生成器） | 2~3 天 |
| 实时同场 | 本方案 §3 | 高（视图委托） | 9~11 天 |

> 幽灵「真实出牌」版与实时同场共用同一套视图委托，工作量等同实时同场——所以幽灵只做「招式折算」近似才有意义。

---

## 9. 风险与待决问题

### 9.1 技术风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| `state.player` 视图委托在运行时被 `JSON.stringify`/深拷贝破坏（getter 丢失） | 存档/投影/测试失败 | 投影用显式 `toView()` 构造普通对象；PvP 不做 `JSON.parse(JSON.stringify(state))` |
| 部分效果直接读 `state.enemies[0]` 之类假设 | 目标错位 | 全量 grep `enemies[0]` 并审计（约 10 处） |
| `template.html` 单机状态机侵入 PvP 分支 | 改坏 PvE | PvP 全走独立 `G.mode` 分支；PvE 代码路径零改动，回归测试覆盖 |
| 长轮询在移动网络下卡顿 | 体验 | 挂起 25s + 立即返回事件；后续可加 SSE |
| 双方同时操作（非行动方点击） | 非法动作 | 服务端校验 `activeSide`，非行动方动作返回错误 |
| 房间内存泄漏 | 长期运行 | 房间结束 10 分钟回收；定时清理空房 |

### 9.2 已确认的决策（2026-10-31）

| 项 | 决定 | 备注 |
|---|---|---|
| 形态路线 | **实时同场「对战模式」**（不做竞速/幽灵轻量版） | 用户明确选择；主线按 §3 视图委托实现 |
| 卡组来源 | **30 张构筑**（职业池 32 + 中立 54 自选；同名普通/稀有上限 2、橙 1；v1 默认全升级） | 用户选定 |
| 药水/遗物 | v1 带 2 瓶药水 + 1 个职业起始遗物 | 按推荐默认，M1 前可调整 |
| AI 托管/超时代打 | 要（每回合 90s 超时，bot 代打至回合结束） | 按推荐默认 |
| 匹配/天梯 | v1 只做房间码（6 位） | 按推荐默认，匹配留 M3 |

> 以上「按推荐默认」的三项如无异议，M0 期间保持现状，M1 开始前可随时调整。

---

## 10. 附：文件级改动清单

### 新增

```
04_M0原型/src/pvp/side.ts          # SideState 类型与工厂
04_M0原型/src/pvp/battle.ts        # PvP 战斗：createPvpBattle/applyAction/syncProjection/settle
04_M0原型/src/pvp/protocol.ts      # 动作/投影类型定义
04_M0原型/web/pvp.mjs              # 房间与 HTTP 处理
04_M0原型/tools/run-pvp-sim.ts     # bot 对打
04_M0原型/tests/pvp.test.ts        # PvP 单元测试
03_数据与原型/source/pvp.mjs       # PvP 数值与禁卡表（→ data/pvp.json）
```

### 修改

```
04_M0原型/src/core/state.ts        # createBattle 支持 sides/activeSide（PvE 走默认单 side）
04_M0原型/src/core/types.ts        # BattleState 增加可选 sides/activeSide（类型层保持属性声明）
04_M0原型/src/core/engine.ts       # startPlayerTurn/endPlayerTurn 支持 activeSide 参数 + PvP 分支
04_M0原型/src/core/rng.ts          # 无需改（确定性种子）
04_M0原型/src/sim/bot.ts           # playBotTurn/chooseTarget 支持传入 side（默认 state.player）
04_M0原型/web/template.html        # PvP 模式入口、对战面板、房间界面
04_M0原型/web/server.mjs           # /api/pvp/* 路由
04_M0原型/tools/build-web.mjs      # 额外产出 dist/core.mjs
04_M0原型/tools/build-data.mjs     # 若 pvp.mjs 数据进 data/
04_M0原型/tools/deploy.mjs         # 上传 pvp.mjs
03_数据与原型/参考/*               # 无需改
```

### 不变（保证 PvE 零回归）

```
src/core/effects.ts、damage.ts、enemyAI.ts、run.ts、sim/fullRun.ts
03_数据与原型/data/*（除新增 pvp.json）
02_设计文档/*
```

---

## 11. 下一步建议

1. 决策已定（§9.2）：实时同场对战模式 + 30 张构筑，暂不写代码，等用户下开工指令。
2. 开工后先做 **M0 技术验证**（2~3 天）：`sides` + getter 委托 + `syncProjection` + PvP 回合机，本地双开打一局；这一步能验证本方案最大的技术假设（视图委托是否真的让 `effects.ts` 零改动）。
3. M0 通过后再投入 UI 与网络，避免方向错误；M0 的代码放在 `src/pvp/` 新目录，PvE 路径零改动、555 项测试照常绿。
