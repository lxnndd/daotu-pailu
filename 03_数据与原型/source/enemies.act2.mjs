// 第二层敌人（12 种主体 = 普通 8 + 精英 3 + Boss 1；另有 3 种「只会被召唤」的小怪）
// 用途：build-data.mjs 读取本文件，生成 data/enemies/act2.json
//
// ── 字段与第一层完全一致（见 source/entities.mjs）──
//   id / zh / en / kind(normal|elite|boss) / hp([min,max]) / behavior / moves / zh_tip
//   moves[]：id / zh / en / intent(attack|defend|buff|debuff|unknown) / damage? / times? / block? / effects?
//   effects 可用 op：apply_status / add_card / summon_enemy / block / damage（与卡牌同构）
//
// ── 本层新增的两个「招式级」可选字段（与效果原语同名同义，专供精英/Boss 的反制招式）──
//   ignore_block: true       —— 该次攻击无视玩家格挡（等价 damage 的 ignore_block 参数）
//   target: 'player_summons' —— 该次攻击打向玩家的召唤物而不是本体（等价 damage 的 target 参数）
//
// ── behavior 三种形态 ──
//   loop:        { type:'loop', seq:[moveId, ...] }                       固定循环，规律可背
//   weighted:    { type:'weighted', initial:[{move,w}], transitions:{...} }
//                权重随机：initial 是第一次行动的发牌权重；transitions 是「当前招式 → 下一招式」
//                的转移表（每个招式后的转移概率都写全）。同一张表内权重和为 100，构建脚本会校验。
//   conditional: { type:'conditional', phases:[{hp_above_pct, seq}], reactive?:[{if, move, cooldown}] }
//                阶段触发：按当前生命百分比从上往下取第一个满足 hp_above_pct 的阶段，阶段内按 seq 循环；
//                reactive 是「反制规则」：条件满足时本回合插队改用该招式，触发后冷却 cooldown 回合。
//                reactive 条件类型：player_hp_below_pct / player_block_at_least /
//                player_has_status / player_summon_count / player_hand_at_least
//
// ── 数值设计依据（第二层档位）──
//   普通 HP 60~110、单次伤害 9~18（第一层为 18~38 HP / 4~9 伤害，本层约 ×2.0~2.4 / ×2.0）
//   精英 HP 140~190、单次伤害 14~26（第一层 95~110 / 10~12，约 ×1.5 / ×1.8）
//   Boss HP 260~320、单次伤害 20~34（第一层 200 / 14~20，约 ×1.45 / ×1.7）
//   缩放比与《杀戮尖塔》Act1 → Act2 的官方档位一致（普通怪血量约 ×1.8~2.2、精英约 ×1.5、
//   Boss 约 ×1.4），并遵守「先给可读规律、再加反制手段」的教学曲线。
//   召唤小怪沿用「低血低伤」档（18~38 HP / 4~9 伤害、或纯塞牌），不计入 60~110 血量带。

export const enemiesAct2 = [
  {
    "id": "act2_blood_crow",
    "zh": "血羽鸦",
    "en": "Blood-Feather Crow",
    "kind": "normal",
    "hp": [
      68,
      75
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "thievery"
      ],
      "seq": [
        "flutter",
        "hat_trick",
        "nab",
        "escape"
      ]
    },
    "moves": [
      {
        "id": "thievery",
        "zh": "偷窃",
        "en": "Thievery",
        "intent": "attack",
        "damage": 14
      },
      {
        "id": "nab",
        "zh": "顺走",
        "en": "Nab",
        "intent": "attack",
        "damage": 12
      },
      {
        "id": "hat_trick",
        "zh": "帽中戏法",
        "en": "Hat Trick",
        "intent": "attack",
        "damage": 17
      },
      {
        "id": "flutter",
        "zh": "振翅",
        "en": "Flutter",
        "intent": "attack",
        "damage": 5
      },
      {
        "id": "escape",
        "zh": "逃遁",
        "en": "Escape",
        "intent": "attack",
        "damage": 5
      }
    ],
    "zh_tip": "① 共 5 招、最高单回合 21 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_jade_wolf",
    "zh": "玉角狼妖",
    "en": "Jade-Horn Wolf",
    "kind": "normal",
    "hp": [
      77,
      85
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "toxic",
        "bite",
        "suck"
      ]
    },
    "moves": [
      {
        "id": "toxic",
        "zh": "毒性",
        "en": "Toxic Cornucopia",
        "intent": "attack",
        "damage": 7
      },
      {
        "id": "bite",
        "zh": "撕咬",
        "en": "Bite",
        "intent": "attack",
        "damage": 13
      },
      {
        "id": "suck",
        "zh": "吸取",
        "en": "Suck",
        "intent": "attack",
        "damage": 6,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 13 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act2_bronze_puppet",
    "zh": "青铜傀儡",
    "en": "Bronze Puppet",
    "kind": "normal",
    "hp": [
      94,
      105
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "snore"
      ],
      "max_uses": {
        "release_shard": 2
      },
      "seq": [
        "roll_out",
        "release_shard"
      ]
    },
    "moves": [
      {
        "id": "snore",
        "zh": "鼾声",
        "en": "Snore",
        "intent": "attack",
        "damage": 8
      },
      {
        "id": "roll_out",
        "zh": "滚出",
        "en": "Roll Out",
        "intent": "attack",
        "damage": 16,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      },
      {
        "id": "release_shard",
        "zh": "放傀丝",
        "en": "Release Shards",
        "intent": "unknown",
        "effects": [
          {
            "op": "summon_enemy",
            "enemy": "act2_puppet_shard",
            "count": 2
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 16 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act2_plague_rat",
    "zh": "疫鼠妖",
    "en": "Plague Rat",
    "kind": "normal",
    "hp": [
      66,
      71
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "oil_spray"
      ],
      "max_consecutive": 1,
      "initial": [
        {
          "move": "oil_spray",
          "w": 100
        }
      ],
      "transitions": {
        "oil_spray": [
          {
            "move": "oil_spray",
            "w": 30
          },
          {
            "move": "slam",
            "w": 45
          },
          {
            "move": "rage",
            "w": 25
          }
        ],
        "slam": [
          {
            "move": "oil_spray",
            "w": 30
          },
          {
            "move": "slam",
            "w": 45
          },
          {
            "move": "rage",
            "w": 25
          }
        ],
        "rage": [
          {
            "move": "oil_spray",
            "w": 30
          },
          {
            "move": "slam",
            "w": 45
          },
          {
            "move": "rage",
            "w": 25
          }
        ]
      }
    },
    "moves": [
      {
        "id": "oil_spray",
        "zh": "喷油",
        "en": "Oil Spray",
        "intent": "attack",
        "damage": 8,
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 1,
            "target": "player"
          }
        ]
      },
      {
        "id": "slam",
        "zh": "猛击",
        "en": "Slam",
        "intent": "attack",
        "damage": 11
      },
      {
        "id": "rage",
        "zh": "暴怒",
        "en": "Rage",
        "intent": "attack",
        "damage": 6,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 3,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 11 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act2_mirror_wraith",
    "zh": "镜魅",
    "en": "Mirror Wraith",
    "kind": "normal",
    "hp": [
      74,
      82
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "debilitating_smog",
        "eye_lasers",
        "mirror_slash"
      ]
    },
    "moves": [
      {
        "id": "debilitating_smog",
        "zh": "衰弱烟雾",
        "en": "Debilitating Smog",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      },
      {
        "id": "eye_lasers",
        "zh": "眼射线",
        "en": "Eye Lasers",
        "intent": "attack",
        "damage": 4,
        "times": 2
      },
      {
        "id": "mirror_slash",
        "zh": "镜刃",
        "en": "Mirror Edge",
        "intent": "attack",
        "damage": 9,
        "ignore_block": true
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 9 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act2_qi_deviation",
    "zh": "走火散修",
    "en": "Qi-Deviation Cultivator",
    "kind": "normal",
    "hp": [
      81,
      90
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "incantation"
      ],
      "seq": [
        "dark_strike",
        "dan_burst"
      ]
    },
    "moves": [
      {
        "id": "incantation",
        "zh": "咒唱",
        "en": "Incantation",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "ritual",
            "stacks": 2,
            "target": "self"
          }
        ]
      },
      {
        "id": "dark_strike",
        "zh": "暗袭",
        "en": "Dark Strike",
        "intent": "attack",
        "damage": 9
      },
      {
        "id": "dan_burst",
        "zh": "丹爆",
        "en": "Pill Burst",
        "intent": "attack",
        "damage": 12,
        "ignore_block": true
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 12 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_thunder_marten",
    "zh": "雷纹貂",
    "en": "Thunder-Marked Marten",
    "kind": "normal",
    "hp": [
      71,
      77
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "sea_kick",
        "spinning_kick",
        "bubble_burp"
      ]
    },
    "moves": [
      {
        "id": "sea_kick",
        "zh": "海踢",
        "en": "Sea Kick",
        "intent": "attack",
        "damage": 11
      },
      {
        "id": "spinning_kick",
        "zh": "旋踢",
        "en": "Spinning Kick",
        "intent": "attack",
        "damage": 2,
        "times": 4
      },
      {
        "id": "bubble_burp",
        "zh": "泡泡嗝",
        "en": "Bubble Burp",
        "intent": "defend",
        "block": 4,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 1,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 11 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act2_bone_priest",
    "zh": "白骨祭司",
    "en": "Bone Priest",
    "kind": "normal",
    "hp": [
      85,
      98
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "forbidden_incantation",
        "savage",
        "raise_bones"
      ]
    },
    "moves": [
      {
        "id": "forbidden_incantation",
        "zh": "禁忌咒唱",
        "en": "Forbidden Incantation",
        "intent": "attack",
        "damage": 7
      },
      {
        "id": "savage",
        "zh": "野蛮践踏",
        "en": "Savage",
        "intent": "attack",
        "damage": 12
      },
      {
        "id": "raise_bones",
        "zh": "起骨",
        "en": "Raise Bones",
        "intent": "unknown",
        "effects": [
          {
            "op": "summon_enemy",
            "enemy": "act2_bone_servant",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 12 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_bone_servant",
    "zh": "白骨仆",
    "en": "Bone Servant",
    "kind": "normal",
    "hp": [
      29,
      33
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "guard",
        "bone_claw"
      ]
    },
    "moves": [
      {
        "id": "guard",
        "zh": "守御",
        "en": "Guard",
        "intent": "attack",
        "damage": 6,
        "block": 7
      },
      {
        "id": "bone_claw",
        "zh": "骨爪",
        "en": "Bone Claw",
        "intent": "attack",
        "damage": 8
      }
    ],
    "zh_tip": "① 共 2 招、最高单回合 8 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_puppet_shard",
    "zh": "傀丝残件",
    "en": "Puppet Shard",
    "kind": "normal",
    "hp": [
      25,
      29
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "bite",
        "wire_bind"
      ]
    },
    "moves": [
      {
        "id": "bite",
        "zh": "撕咬",
        "en": "Bite",
        "intent": "attack",
        "damage": 7,
        "block": 4
      },
      {
        "id": "wire_bind",
        "zh": "傀丝缠",
        "en": "Wire Bind",
        "intent": "attack",
        "damage": 3,
        "effects": [
          {
            "op": "add_card",
            "card_id": "status_wound",
            "to": "discard_pile",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 2 招、最高单回合 7 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_blood_wisp",
    "zh": "血灵",
    "en": "Blood Wisp",
    "kind": "normal",
    "hp": [
      20,
      25
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "distract",
        "blood_drain",
        "blood_mend"
      ]
    },
    "moves": [
      {
        "id": "distract",
        "zh": "扰乱",
        "en": "Distract",
        "intent": "attack",
        "damage": 3
      },
      {
        "id": "blood_drain",
        "zh": "汲血",
        "en": "Blood Drain",
        "intent": "attack",
        "damage": 4,
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 1,
            "target": "player"
          }
        ]
      },
      {
        "id": "blood_mend",
        "zh": "血疗",
        "en": "Blood Mend",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "regen",
            "stacks": 4,
            "target": "self"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 4 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act2_blood_asura",
    "zh": "血煞魔君",
    "en": "Blood Asura Lord",
    "kind": "elite",
    "hp": [
      136,
      148
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "bees"
      ],
      "max_consecutive": 1,
      "initial": [
        {
          "move": "bees",
          "w": 100
        }
      ],
      "transitions": {
        "bees": [
          {
            "move": "pheromone_spit",
            "w": 45
          },
          {
            "move": "spear",
            "w": 55
          }
        ],
        "pheromone_spit": [
          {
            "move": "bees",
            "w": 70
          },
          {
            "move": "spear",
            "w": 30
          }
        ],
        "spear": [
          {
            "move": "bees",
            "w": 55
          },
          {
            "move": "pheromone_spit",
            "w": 45
          }
        ]
      }
    },
    "moves": [
      {
        "id": "pheromone_spit",
        "zh": "信息素喷吐",
        "en": "Pheromone Spit",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 1,
            "target": "self"
          },
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      },
      {
        "id": "bees",
        "zh": "群蜂",
        "en": "Beeeees!",
        "intent": "attack",
        "damage": 3,
        "times": 6
      },
      {
        "id": "spear",
        "zh": "长矛",
        "en": "Spear!",
        "intent": "attack",
        "damage": 16
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 21 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act2_array_master",
    "zh": "阵道宗师",
    "en": "Grand Formation Master",
    "kind": "elite",
    "hp": [
      135,
      145
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "power_shield",
        "dampen"
      ],
      "seq": [
        "ram",
        "prep",
        "magic_bomb"
      ]
    },
    "moves": [
      {
        "id": "power_shield",
        "zh": "魔力护盾",
        "en": "Power Shield",
        "intent": "attack",
        "damage": 9,
        "block": 4
      },
      {
        "id": "dampen",
        "zh": "压制",
        "en": "Dampen",
        "intent": "attack",
        "damage": 11
      },
      {
        "id": "prep",
        "zh": "蓄势",
        "en": "Prep",
        "intent": "attack",
        "damage": 11,
        "block": 4
      },
      {
        "id": "magic_bomb",
        "zh": "魔弹",
        "en": "Magic Bomb",
        "intent": "attack",
        "damage": 28
      },
      {
        "id": "ram",
        "zh": "冲撞",
        "en": "Ram",
        "intent": "attack",
        "damage": 10
      }
    ],
    "zh_tip": "① 共 5 招、最高单回合 35 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_iron_corpse",
    "zh": "铁尸真人",
    "en": "Iron Corpse Immortal",
    "kind": "elite",
    "hp": [
      148,
      164
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "jab",
        "radiate",
        "whirlwind",
        "pulsate"
      ]
    },
    "moves": [
      {
        "id": "jab",
        "zh": "刺击",
        "en": "Jab",
        "intent": "attack",
        "damage": 15
      },
      {
        "id": "radiate",
        "zh": "辐射",
        "en": "Radiate",
        "intent": "attack",
        "damage": 11,
        "block": 5
      },
      {
        "id": "whirlwind",
        "zh": "旋风",
        "en": "Whirlwind",
        "intent": "attack",
        "damage": 5,
        "times": 3
      },
      {
        "id": "pulsate",
        "zh": "脉动",
        "en": "Pulsate",
        "intent": "attack",
        "damage": 9,
        "block": 9
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 15 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act2_beast_king",
    "zh": "万妖王·裂天",
    "en": "Beast King, Heaver-Render",
    "kind": "boss",
    "hp": [
      251,
      268
    ],
    "behavior": {
      "type": "conditional",
      "phases": [
        {
          "hp_above_pct": 66,
          "seq": [
            "thrash",
            "enlarging_strike",
            "bug_sting",
            "adapt",
            "guarded_strike",
            "king_roar"
          ]
        },
        {
          "hp_above_pct": 33,
          "seq": [
            "bug_sting",
            "thrash",
            "enlarging_strike",
            "guarded_strike",
            "adapt"
          ]
        },
        {
          "hp_above_pct": 0,
          "seq": [
            "bug_sting",
            "thrash"
          ]
        }
      ]
    },
    "moves": [
      {
        "id": "thrash",
        "zh": "猛抽",
        "en": "Thrash",
        "intent": "attack",
        "damage": 13
      },
      {
        "id": "enlarging_strike",
        "zh": "膨胀打击",
        "en": "Enlarging Strike",
        "intent": "attack",
        "damage": 13
      },
      {
        "id": "bug_sting",
        "zh": "虫刺",
        "en": "Bug Sting",
        "intent": "attack",
        "damage": 7,
        "times": 2,
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 2,
            "target": "player"
          },
          {
            "op": "apply_status",
            "status": "frail",
            "stacks": 2,
            "target": "player"
          }
        ],
        "ignore_block": true
      },
      {
        "id": "adapt",
        "zh": "适应",
        "en": "Adapt",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          }
        ]
      },
      {
        "id": "guarded_strike",
        "zh": "守势打击",
        "en": "Guarded Strike",
        "intent": "attack",
        "damage": 13,
        "block": 8
      },
      {
        "id": "king_roar",
        "zh": "万妖吼",
        "en": "Ten-Thousand Beast Roar",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 1,
            "target": "self"
          },
          {
            "op": "summon_enemy",
            "enemy": "act2_blood_wisp",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 6 招、最高单回合 14 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  }
]

// ═══════════════════════ 第二层战斗编队 ═══════════════════════
// threat：威胁值，用于自动编队。普通编队 threat ≈ 0.75 × 敌方总血量中值；
// 精英与 Boss 的 threat 直接取血量中值（与第一层编队口径一致）。
export const encountersAct2 = {
  easy_pool: [
    { id: 'e2_rat_single', enemies: ['act2_plague_rat'], threat: 32 },
    { id: 'e2_crow_single', enemies: ['act2_blood_crow'], threat: 33 },
    { id: 'e2_marten_single', enemies: ['act2_thunder_marten'], threat: 34 },
  ],
  // 2026-10-02 平衡修复：困难池改为「以单只为主」——对齐第一层的实际手感。
  // 此前全是双只/三只编队（缩放后总血 84~127），而第一层困难池只有 30~37。
  // 实测剑修二层单场掉血在 10~53 之间剧烈摆动，正是这些多只编队造成的方差。
  hard_pool: [
    { id: 'e2_wraith_single', enemies: ['act2_mirror_wraith'], threat: 36 },
    { id: 'e2_qi_single', enemies: ['act2_qi_deviation'], threat: 39 },
    { id: 'e2_priest_single', enemies: ['act2_bone_priest'], threat: 42 },
    { id: 'e2_puppet_single', enemies: ['act2_bronze_puppet'], threat: 46 },
    // 唯一保留的"1 中 + 1 弱"，作为困难池上限（中 45 + 弱 17，远低于原来的 101~127）
    { id: 'e2_wolf_servant', enemies: ['act2_jade_wolf', 'act2_bone_servant'], threat: 51 },
  ],
  elites: [
    { id: 'e2_elite_asura', enemies: ['act2_blood_asura'], threat: 97 },
    { id: 'e2_elite_array_master', enemies: ['act2_array_master', 'act2_puppet_shard'], threat: 105 },
    { id: 'e2_elite_iron_corpse', enemies: ['act2_iron_corpse'], threat: 108 },
  ],
  boss: { id: 'e2_boss_beast_king', enemies: ['act2_beast_king'], threat: 180 },
};
