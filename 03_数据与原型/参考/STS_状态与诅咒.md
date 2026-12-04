# 《杀戮尖塔》状态牌（Status）与诅咒牌（Curse）全表

> **用途**：本项目「东方修仙 PVE 卡牌」状态/诅咒体系的数据重做依据。
> **数据版本**：Slay the Spire 1.0（本体 + 全部角色，不含 Mod）。
> **核对时间**：2026-10-22
> **核对方式**：联网核对。数据取自 SlaySpireDB（`slayspiredb.com`，逐卡中文详情页 + 英文总表页），并用 Fandom Wiki 的 Status / Curse 页面摘要交叉比对。
> 中文名采用游戏内简体中文文本（与 SlaySpireDB 中文页一致）。

---

## 0. 数量说明（先看这里）

| 分类 | 数量 | 说明 |
|---|---|---|
| 状态牌 Status（可实际获得/生成） | **5** | 灼伤、晕眩、黏液、虚空、伤口 |
| 姿态占位卡（游戏内也标为 STATUS 类型，但**不可获得**） | 2 | 平静 Calm、愤怒 Wrath（观者的姿态，仅用于 UI 展示） |
| 诅咒牌 Curse | **14** | 见第 2 节 |

- SlaySpireDB 的「Curses and statuses」页把 Watcher 的 **平静 / 愤怒** 也列在 Status 类型下，所以该页 Status 一共 7 条；但这两张不是玩家能拿到的牌，本表单列附录，**不计入状态牌数量**。
- 需求里提到的「约 11 种状态 + 20 种诅咒」与本体的 5 + 14 有差异。常见原因：把 Mod（如 Downfall）或《杀戮尖塔 2》的新增状态/诅咒算进来了，或把「姿态卡 / 衍生特殊牌（Shiv、Miracle、Smite、Apparition 等）」误计入状态牌。**本表以本体为准**，如果项目要用 Mod 或 STS2 的扩充池，需要另做一份增量表。

---

## 1. 状态牌（Status，5 张）

状态牌的共同规则：**战斗结束后自动从牌组移除**；除黏液外都不能被打出；绝大多数不可升级（唯一例外是灼伤，六火亡魂的 Inferno 会把牌组里的灼伤升级为 4 点伤害版本）。

| # | 中文名 | 英文名 | 费用 | 可打出 | 消耗 Exhaust | 虚无 Ethereal | 效果（精确数值） | 常见来源 |
|---|---|---|---|---|---|---|---|---|
| 1 | 灼伤 | Burn | —（不可打出） | 否 | 否 | 否 | 无法被打出。回合结束时，若这张牌在手中，受到 **2** 点伤害。（升级版：**4** 点） | 敌人：六火亡魂 Hexaghost（Sear 塞 1–2 张、Inferno 塞 3 张并把灼伤升为 4 伤）、天罚 Nemesis、圆球行者 Orb Walker、高塔之矛 Spire Spear、腐化之心 Corrupt Heart；卡牌：超频 Overclock、燔祭 Immolate |
| 2 | 晕眩 | Dazed | —（不可打出） | 否 | 否 | **是** | 无法被打出。虚无（回合结束时若仍在手中则被消耗）。无其他效果。 | 敌人：哨卫 Sentry（Beam 塞 2 张）、八体 Deca、反冲机 Repulsor、腐化之心；卡牌：无谋冲锋 Reckless Charge |
| 3 | 黏液 | Slimed | **1** | **是** | **是** | 否 | 消耗。打出后无任何效果（纯占费用、占手牌）。 | 敌人：酸液史莱姆（大/中）、尖刺史莱姆（大/中）、史莱姆老大 Slime Boss、时间吞噬者 Time Eater、腐化之心 |
| 4 | 虚空 | Void | —（不可打出） | 否 | 否 | **是** | 无法被打出。**抽到这张牌时失去 1 点能量**。虚无。 | 敌人：觉醒者 Awakened One、腐化之心；卡牌：内核加速 TURBO |
| 5 | 伤口 | Wound | —（不可打出） | 否 | 否 | 否 | 无法被打出。无其他效果（纯稀释牌组）。 | 敌人：奴隶头子 Taskmaster、匕首 Dagger、腐化之心；卡牌：硬撑 Power Through、狂野打击 Wild Strike；遗物：苦痛印记 Mark of Pain（每场战斗开始塞 2 张） |

### 1.1 特殊：腐化之心 Corrupt Heart 的「五连塞」

腐化之心会一次性把 **晕眩 + 黏液 + 伤口 + 灼伤 + 虚空各 1 张** 洗入抽牌堆（对应它的固定技能），这是单体敌人里最全的状态生成源，做 Boss 设计时可以直接对标这一条。

### 1.2 附录：姿态占位卡（STATUS 类型但不可获得）

| 中文名 | 英文名 | 费用 | 可打出 | 消耗 | 虚无 | 效果 | 来源 |
|---|---|---|---|---|---|---|---|
| 平静 | Calm | — | 否 | 否 | 否 | 离开平静时，获得 **2** 点能量。 | 观者姿态（非卡牌） |
| 愤怒 | Wrath | — | 否 | 否 | 否 | 造成和受到的双倍攻击伤害。 | 观者姿态（非卡牌） |

---

## 2. 诅咒牌（Curse，14 张）

诅咒牌的共同规则：**永久留在牌组里**（战斗结束不消失），绝大多数**不能被打出**，不能用常规方式升级；只能靠商店移除、事件移除或变化来清掉（部分诅咒连移除都不允许）。

| # | 中文名 | 英文名 | 费用 | 可打出 | 消耗 Exhaust | 虚无 Ethereal | 效果（精确数值） | 常见来源 |
|---|---|---|---|---|---|---|---|---|
| 1 | 进阶之灾 | Ascender's Bane | —（不可打出） | 否 | 否 | **是** | 无法被打出。虚无。**不能从牌组中移除**。 | 进阶等级 10 及以上，开局自带 1 张 |
| 2 | 笨拙 | Clumsy | —（不可打出） | 否 | 否 | **是** | 无法被打出。虚无。 | 随机诅咒：诅咒钥匙 Cursed Key、恶咒附身 Accursed、对对碰！Match and Keep!、诅咒局 Cursed Run、涅奥 Neow |
| 3 | 钟之诅咒 | Curse of the Bell | —（不可打出） | 否 | 否 | 否 | 无法被打出。**不能从牌组中移除**。 | 遗物「召唤铃铛 Calling Bell」（拾取时获得 1 张独特诅咒 + 3 件遗物） |
| 4 | 腐朽 | Decay | —（不可打出） | 否 | 否 | 否 | 无法被打出。回合结束时，若这张牌在手中，受到 **2** 点伤害。 | 事件：被遗忘的祭坛 Forgotten Altar、变化大转盘 Wheel of Change；随机诅咒 |
| 5 | 疑虑 | Doubt | —（不可打出） | 否 | 否 | 否 | 无法被打出。回合结束时，若这张牌在手中，获得 **1** 层虚弱 Weak。 | 事件：蛇～ The Ssssserpent、心灵绽放 Mind Bloom；随机诅咒 |
| 6 | 受伤 | Injury | —（不可打出） | 否 | 否 | 否 | 无法被打出。无其他效果。 | 事件：金神像 Golden Idol；随机诅咒 |
| 7 | 死灵诅咒 | Necronomicurse | —（不可打出） | 否 | 否（**被消耗后返回手牌**） | 否 | 无法被打出。**无法以任何方式移除**；被消耗时立刻回到手牌（"无法逃脱"）。 | 事件：死灵之书 Necronomicon |
| 8 | 凡庸 | Normality | —（不可打出） | 否 | 否 | 否 | 无法被打出。在手牌中时，**本回合最多打出 3 张牌**。 | 事件：心灵绽放 Mind Bloom；随机诅咒 |
| 9 | 疼痛 | Pain | —（不可打出） | 否 | 否 | 否 | 无法被打出。在手牌中时，**每打出 1 张其他牌，失去 1 点生命**。 | 事件：邪恶熔炉 Ominous Forge；随机诅咒 |
| 10 | 寄生 | Parasite | —（不可打出） | 否 | 否 | 否 | 无法被打出。若被转化或从牌组移除，**失去 3 点最大生命**。 | 事件：蘑菇 Mushrooms；随机诅咒 |
| 11 | 傲慢 | Pride | **1** | **是** | **是** | 否 | **固有 Innate**（战斗开始必在手牌）。回合结束时，将 1 张此牌的复制品放到抽牌堆顶。消耗。 | 荒疫 Blight「可怖奖杯 Grotesque Trophy」（仅自定义模式 Endless 跑，拾取时获得 3 张） |
| 12 | 悔恨 | Regret | —（不可打出） | 否 | 否 | 否 | 无法被打出。回合结束时，**失去等同于手牌数的生命**（无视格挡，逐张结算）。 | 事件：大鱼 Big Fish、金色神龛 Golden Shrine；随机诅咒 |
| 13 | 羞耻 | Shame | —（不可打出） | 否 | 否 | 否 | 无法被打出。回合结束时，若这张牌在手中，获得 **1** 层脆弱 Frail。 | 事件：流浪汉的恳求 Pleading Vagrant；随机诅咒 |
| 14 | 苦恼 | Writhe | —（不可打出） | 否 | 否 | 否 | 无法被打出。**固有 Innate**（战斗开始必在手牌）。 | 事件：陵墓 The Mausoleum、蜿蜒走廊 Winding Halls；随机诅咒 |

### 2.1 不可移除的诅咒（做「净化/驱散」系统时必须单独处理）

| 中文名 | 英文名 | 不可移除的原因 |
|---|---|---|
| 进阶之灾 | Ascender's Bane | 卡面写死「不能从牌组中移除」；但**战斗中仍可被消耗** |
| 钟之诅咒 | Curse of the Bell | 卡面写死「不能从牌组中移除」 |
| 死灵诅咒 | Necronomicurse | 卡面写死「无法逃脱」；被消耗后立即回到手牌 |

> 护身符 Omamori 可以「抵消」获得诅咒（挡下 2 次），但对**已经在牌组里**的诅咒无效；蓝蜡烛 Blue Candle 允许打出诅咒牌（打出时失去 1 点生命并消耗）。

### 2.2 唯一可打出的两张

- **傲慢 Pride**（1 费，可打出、消耗）：配合「固有 + 回合结束复制」，本质是一个每回合回手的费用税。
- **黏液 Slimed**（1 费，可打出、消耗）：状态牌里的例外。

其余 17 张（4 张状态 + 13 张诅咒）全部是「不可打出」，只能等它自然消耗（虚无）或用手牌管理绕开。

---

## 3. 生成源汇总（做敌人/事件时直接查这张表）

| 生成源 | 类型 | 生成物 |
|---|---|---|
| 六火亡魂 Hexaghost | 敌人（Act 1 Boss） | 灼伤 ×1–2（Sear）、灼伤 ×3（Inferno，且把灼伤升为 4 伤） |
| 哨卫 Sentry | 敌人（Act 1 精英） | 晕眩 ×2（Beam） |
| 史莱姆老大 Slime Boss | 敌人（Act 1 Boss） | 黏液 ×3（Goop Spray） |
| 酸液 / 尖刺史莱姆（大·中） | 敌人 | 黏液 ×1 |
| 八体 Deca | 敌人（Act 3 双子） | 晕眩 |
| 反冲机 Repulsor | 敌人（Act 3） | 晕眩 |
| 奴隶头子 Taskmaster | 敌人（Act 3） | 伤口 |
| 匕首 Dagger | 敌人（Act 3） | 伤口 |
| 天罚 Nemesis | 敌人（Act 3 精英） | 灼伤 |
| 圆球行者 Orb Walker | 敌人（Act 3） | 灼伤 |
| 高塔之矛 Spire Spear | 敌人（Act 4 精英） | 灼伤 |
| 觉醒者 Awakened One | 敌人（Act 3 Boss） | 虚空 |
| 时间吞噬者 Time Eater | 敌人（Act 3 Boss） | 黏液 |
| 腐化之心 Corrupt Heart | 敌人（Act 4 最终 Boss） | 晕眩 / 黏液 / 伤口 / 灼伤 / 虚空 各 1 |
| 超频 Overclock | 卡牌（故障机器人） | 灼伤 ×1 进弃牌堆 |
| 燔祭 Immolate | 卡牌（铁甲战士） | 灼伤 ×1 进弃牌堆 |
| 无谋冲锋 Reckless Charge | 卡牌（铁甲战士） | 晕眩 ×1 进抽牌堆 |
| 内核加速 TURBO | 卡牌（故障机器人） | 虚空 ×1 进弃牌堆 |
| 硬撑 Power Through | 卡牌（铁甲战士） | 伤口 ×2 进手牌 |
| 狂野打击 Wild Strike | 卡牌（铁甲战士） | 伤口 ×1 进抽牌堆 |
| 苦痛印记 Mark of Pain | 遗物 | 每场战斗开始，伤口 ×2 进抽牌堆 |
| 召唤铃铛 Calling Bell | 遗物 | 钟之诅咒 ×1 |
| 可怖奖杯 Grotesque Trophy | 荒疫 Blight（自定义 Endless 模式） | 拾取时获得傲慢 ×3 |
| 诅咒钥匙 Cursed Key | 遗物 | 每开一个宝箱，随机诅咒 ×1 |
| 死灵之书 Necronomicon | 事件 | 死灵诅咒 ×1 |
| 金神像 Golden Idol | 事件 | 受伤 |
| 被遗忘的祭坛 Forgotten Altar | 事件 | 腐朽 |
| 蛇～ The Ssssserpent | 事件 | 疑虑 |
| 心灵绽放 Mind Bloom | 事件 | 凡庸 / 疑虑 |
| 邪恶熔炉 Ominous Forge | 事件 | 疼痛 |
| 蘑菇 Mushrooms | 事件 | 寄生 |
| 大鱼 Big Fish | 事件 | 悔恨 |
| 金色神龛 Golden Shrine | 事件 | 悔恨 |
| 流浪汉的恳求 Pleading Vagrant | 事件 | 羞耻 |
| 陵墓 The Mausoleum | 事件 | 苦恼 |
| 蜿蜒走廊 Winding Halls | 事件 | 苦恼 |
| 变化大转盘 Wheel of Change | 事件 | 腐朽 |
| 涅奥 Neow | 开局祝福 | 随机诅咒 ×1 |

---

## 4. 给项目的数据结构建议

照搬这套体系时，建议把「负面牌」抽成统一基类，用**钩子**而不是 `if card == "Burn"` 来驱动：

```yaml
# 建议字段
id: burn                    # 稳定 ID，英文大写蛇形
name_cn: 灼伤
name_en: Burn
category: status            # status | curse
cost: -2                    # -2 = 不可打出（对齐原版 Unplayable 的 -2）
playable: false
exhaust_on_play: false      # 打出即消耗（黏液/傲慢）
ethereal: false             # 虚无：回合结束仍在手则消耗
innate: false               # 固有：战斗开始必在手牌
removable: true             # 能否被商店/事件移除
retain_on_exhaust: false    # 被消耗后是否回到手牌（死灵诅咒）
max_hp_loss_on_remove: 0    # 被转化/移除时的最大生命惩罚（寄生 = 3）
hooks:
  on_draw: []               # 抽到时触发（虚空：lose_energy 1）
  on_turn_end_in_hand:      # 回合结束仍在手中
    - { type: take_damage, value: 2 }   # 灼伤/腐朽
    - { type: apply_debuff, debuff: weak,  value: 1 }  # 疑虑
    - { type: apply_debuff, debuff: frail, value: 1 }  # 羞耻
    - { type: lose_hp_equal_hand_size }                # 悔恨
    - { type: add_copy_to_draw_top }                   # 傲慢
  on_play_other_card:       # 手牌中时，打出其他牌触发
    - { type: lose_hp, value: 1 }                      # 疼痛
  on_hand_passive:
    - { type: limit_cards_played_per_turn, value: 3 }  # 凡庸
sources: [hexaghost, nemesis, orb_walker, corrupt_heart, spire_spear]
```

几个容易踩的实现细节（原版行为）：

1. **「失去生命」≠「受到伤害」**：悔恨、疼痛、寄生走的是 `lose_hp`，**无视格挡**，也不触发荆棘/反伤类效果，但会触发「百年积木」这类「失去生命时」的遗物。
2. **虚无的结算时机**：在**回合结束阶段**才消耗，因此「回合结束时仍在手中」的判定与虚无消耗同回合发生（晕眩自己不会造成伤害，但会占住手牌上限）。
3. **凡庸是「手牌中被动」**：只要它在手牌，本回合打出第 4 张牌会被禁止；把它弃掉/消耗掉，当回合立刻解除限制。
4. **傲慢的复制是「抽牌堆顶」**，不是随机洗入；固有保证它第一回合就在手里。
5. **状态牌战斗结束清除、诅咒牌永久保留** —— 这是两者唯一的硬性分界，别做成同一个池子。

---

## 5. 数据来源

- SlaySpireDB（逐卡中文页，2026-10-22 抓取）：
  - 总表：https://slayspiredb.com/sts1/curses-and-statuses
  - 单卡示例：https://slayspiredb.com/zh-hans/sts1/cards/burn
- Fandom Wiki：
  - https://slay-the-spire.fandom.com/wiki/Status
  - https://slay-the-spire.fandom.com/wiki/Curse
  - https://slay-the-spire.fandom.com/wiki/Slimed 、/Dazed 、/Void 、/Sentry 、/Corrupt_Heart
- 灰机 Wiki（中文名对照）：https://sts.huijiwiki.com/wiki/进阶之灾

> 备注：Fandom 站点在本机网络环境下不可直连，其内容通过搜索引擎快照与 SlaySpireDB 的英文原版数据交叉核对；表内所有数值（伤害 2/4、失去能量 1、最大生命 −3、每回合 3 张上限等）均来自上述两处一致文本。
