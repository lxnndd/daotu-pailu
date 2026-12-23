// 第三层敌人（12 种主体 = 普通 8 + 精英 3 + Boss 1；另有 3 种「只会被召唤」的小怪）
// 用途：build-data.mjs 读取本文件，生成 data/enemies/act3.json
//
// 字段结构、behavior 三形态、招式级扩展字段（ignore_block / target:'player_summons'）
// 与第二层完全一致，详见 source/enemies.act2.mjs 档头说明。
//
// ── 第三层的设计主题：「构筑完成度考验」──
//   1. 多敌人组合：普通池里就有 3 只一组的编队，单点爆发不够用，必须有清场手段；
//   2. 高格挡 / 甲壳：单次大伤害会被整块吃掉（上古仙傀、剑冢守墓人），逼玩家准备 DoT 或高频削层；
//   3. 状态牌污染：诅咒·衰败（-1 抽牌）与不可弃不可消耗的诅咒·执念，惩罚臃肿牌组；
//   4. 召唤小怪：雷灵 / 剑奴 / 星屑，考验 AOE 与清场顺序；
//   5. 流派反制：反制 DoT（自身人工制品吃减益 + 再生抵消持续伤害）、反制召唤物（斩傀 / 法则锁链）、
//      反制格挡流（无视格挡的破壁斩、荡魔光）、反制力量流（镜仙映照复制力量）。
//
// ── 数值设计依据（第三层档位）──
//   普通 HP 110~170、单次伤害 14~26（第二层为 58~95 / 9~18，约 ×1.7 / ×1.5）
//   精英 HP 200~280、单次伤害 18~30（第二层 140~185 / 14~26，约 ×1.5 / ×1.2）
//   Boss HP 340~420、单次伤害 26~42（第二层 280~300 / 20~34，约 ×1.3 / ×1.25）
//   缩放比与《杀戮尖塔》Act2 → Act3 官方档位一致（普通怪约 ×1.6~1.8、精英约 ×1.5、Boss 约 ×1.5），
//   并保留「先给可读规律、再加反制」的节奏：多段小额招式负责惩罚单一防御手段，
//   高格挡招式负责惩罚单一爆发手段，两者交替出现，逼玩家拿出真正的双线构筑。

export const enemiesAct3 = [
  {
    "id": "act3_thunder_tribulation",
    "zh": "九天劫雷",
    "en": "Nine-Heaven Tribulation",
    "kind": "normal",
    "hp": [
      107,
      121
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "shocking_slap",
        "charge_up"
      ],
      "seq": [
        "thunder_strike",
        "galvanic_burst",
        "shocking_slap"
      ]
    },
    "moves": [
      {
        "id": "thunder_strike",
        "zh": "雷击",
        "en": "Channel Lightning",
        "intent": "attack",
        "damage": 6,
        "times": 3
      },
      {
        "id": "shocking_slap",
        "zh": "电击掌",
        "en": "Shocking Slap",
        "intent": "attack",
        "damage": 13,
        "effects": [
          {
            "op": "apply_status",
            "status": "frail",
            "stacks": 2,
            "target": "player"
          }
        ]
      },
      {
        "id": "galvanic_burst",
        "zh": "电涌",
        "en": "Galvanic Burst",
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
        "id": "charge_up",
        "zh": "蓄雷",
        "en": "Charge Up",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          },
          {
            "op": "summon_enemy",
            "enemy": "act3_thunder_spirit",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 18 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act3_myriad_sword",
    "zh": "万剑阵灵",
    "en": "Myriad-Sword Spirit",
    "kind": "normal",
    "hp": [
      116,
      130
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "hex",
        "soul_slash"
      ],
      "max_consecutive": 1,
      "initial": [
        {
          "move": "hex",
          "w": 100
        }
      ],
      "transitions": {
        "hex": [
          {
            "move": "hex",
            "w": 30
          },
          {
            "move": "soul_slash",
            "w": 35
          },
          {
            "move": "soul_flame",
            "w": 35
          }
        ],
        "soul_slash": [
          {
            "move": "hex",
            "w": 30
          },
          {
            "move": "soul_slash",
            "w": 35
          },
          {
            "move": "soul_flame",
            "w": 35
          }
        ],
        "soul_flame": [
          {
            "move": "hex",
            "w": 30
          },
          {
            "move": "soul_slash",
            "w": 35
          },
          {
            "move": "soul_flame",
            "w": 35
          }
        ]
      }
    },
    "moves": [
      {
        "id": "hex",
        "zh": "咒术",
        "en": "Hex",
        "intent": "attack",
        "damage": 15
      },
      {
        "id": "soul_slash",
        "zh": "魂斩",
        "en": "Soul Slash",
        "intent": "attack",
        "damage": 15
      },
      {
        "id": "soul_flame",
        "zh": "魂焰",
        "en": "Soul Flame",
        "intent": "attack",
        "damage": 4,
        "times": 3
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 15 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act3_ancient_puppet",
    "zh": "上古仙傀",
    "en": "Ancient Immortal Puppet",
    "kind": "normal",
    "hp": [
      124,
      138
    ],
    "behavior": {
      "type": "conditional",
      "max_uses": {
        "beetle_charge": 1
      },
      "phases": [
        {
          "hp_above_pct": 0,
          "seq": [
            "tongue_lash",
            "strike_down_evil",
            "for_the_queen"
          ]
        }
      ],
      "reactive": [
        {
          "if": {
            "type": "self_hp_below_pct",
            "value": 50
          },
          "move": "beetle_charge",
          "cooldown": 99
        }
      ]
    },
    "moves": [
      {
        "id": "for_the_queen",
        "zh": "为了女王",
        "en": "For the Queen",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 4,
            "target": "self"
          }
        ]
      },
      {
        "id": "strike_down_evil",
        "zh": "镇压邪恶",
        "en": "Strike Down Evil",
        "intent": "attack",
        "damage": 18
      },
      {
        "id": "tongue_lash",
        "zh": "舌鞭",
        "en": "Tongue Lash",
        "intent": "attack",
        "damage": 13,
        "effects": [
          {
            "op": "apply_status",
            "status": "frail",
            "stacks": 2,
            "target": "player"
          }
        ]
      },
      {
        "id": "beetle_charge",
        "zh": "甲虫冲锋",
        "en": "Beetle Charge",
        "intent": "attack",
        "damage": 28
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 35 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act3_void_wraith",
    "zh": "虚空怨灵",
    "en": "Void Wraith",
    "kind": "normal",
    "hp": [
      103,
      113
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "miasma",
        "dread",
        "void_touch"
      ]
    },
    "moves": [
      {
        "id": "miasma",
        "zh": "瘴气",
        "en": "Miasma",
        "intent": "defend",
        "block": 4,
        "effects": [
          {
            "op": "apply_status",
            "status": "dexterity",
            "stacks": 2,
            "target": "self"
          }
        ]
      },
      {
        "id": "dread",
        "zh": "恐惧",
        "en": "Dread",
        "intent": "attack",
        "damage": 11
      },
      {
        "id": "void_touch",
        "zh": "虚空之触",
        "en": "Void Touch",
        "intent": "attack",
        "damage": 16
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 16 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act3_plague_ancestor",
    "zh": "瘟祖遗蜕",
    "en": "Plague Ancestor Husk",
    "kind": "normal",
    "hp": [
      125,
      139
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "fabricate",
        "fabricating_strike",
        "disintegrate"
      ]
    },
    "moves": [
      {
        "id": "fabricate",
        "zh": "制造",
        "en": "Fabricate",
        "intent": "attack",
        "damage": 10
      },
      {
        "id": "fabricating_strike",
        "zh": "构装打击",
        "en": "Fabricating Strike",
        "intent": "attack",
        "damage": 18
      },
      {
        "id": "disintegrate",
        "zh": "崩解",
        "en": "Disintegrate",
        "intent": "attack",
        "damage": 11
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 18 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act3_mirror_immortal",
    "zh": "镜仙·照影",
    "en": "Mirror Immortal",
    "kind": "normal",
    "hp": [
      113,
      125
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "magistrate_scrutiny",
        "peck_assault",
        "judicial_flight",
        "verdict"
      ]
    },
    "moves": [
      {
        "id": "magistrate_scrutiny",
        "zh": "审视",
        "en": "Magistrate Scrutiny",
        "intent": "attack",
        "damage": 14
      },
      {
        "id": "peck_assault",
        "zh": "啄击连打",
        "en": "Peck Assault",
        "intent": "attack",
        "damage": 4,
        "times": 5
      },
      {
        "id": "judicial_flight",
        "zh": "审判飞行",
        "en": "Judicial Flight",
        "intent": "attack",
        "damage": 14
      },
      {
        "id": "verdict",
        "zh": "裁决",
        "en": "Verdict",
        "intent": "attack",
        "damage": 26,
        "effects": [
          {
            "op": "apply_status",
            "status": "vulnerable",
            "stacks": 4,
            "target": "player"
          }
        ]
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 33 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act3_demon_general",
    "zh": "魔道战将",
    "en": "Demonic General",
    "kind": "normal",
    "hp": [
      128,
      140
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "vomit_ichor",
        "leeching_hug",
        "smother",
        "furious_pummeling",
        "war_drum"
      ]
    },
    "moves": [
      {
        "id": "vomit_ichor",
        "zh": "呕吐腐液",
        "en": "Vomit Ichor",
        "intent": "attack",
        "damage": 15
      },
      {
        "id": "leeching_hug",
        "zh": "汲取拥抱",
        "en": "Leeching Hug",
        "intent": "debuff",
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 3,
            "target": "player"
          },
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 3,
            "target": "self"
          }
        ]
      },
      {
        "id": "smother",
        "zh": "窒息",
        "en": "Smother",
        "intent": "attack",
        "damage": 24
      },
      {
        "id": "furious_pummeling",
        "zh": "狂怒连击",
        "en": "Furious Pummeling",
        "intent": "attack",
        "damage": 4,
        "times": 4
      },
      {
        "id": "war_drum",
        "zh": "战鼓",
        "en": "War Drum",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 2,
            "target": "self"
          },
          {
            "op": "summon_enemy",
            "enemy": "act3_sword_slave",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 5 招、最高单回合 30 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act3_star_array",
    "zh": "星宿阵灵",
    "en": "Constellation Spirit",
    "kind": "normal",
    "hp": [
      116,
      130
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "charge_up"
      ],
      "seq": [
        "repeater_blast",
        "repeater_blast_move_2",
        "expel",
        "array_shift"
      ]
    },
    "moves": [
      {
        "id": "charge_up",
        "zh": "充能",
        "en": "Charge Up",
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
        "id": "repeater_blast",
        "zh": "连射",
        "en": "Repeater Blast",
        "intent": "attack",
        "damage": 12,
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
        "id": "repeater_blast_move_2",
        "zh": "连射",
        "en": "Repeater Blast Move 2",
        "intent": "attack",
        "damage": 12,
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
        "id": "expel",
        "zh": "排出",
        "en": "Expel",
        "intent": "attack",
        "damage": 6,
        "times": 2
      },
      {
        "id": "array_shift",
        "zh": "换阵",
        "en": "Shift Array",
        "intent": "defend",
        "block": 16,
        "effects": [
          {
            "op": "apply_status",
            "status": "dexterity",
            "stacks": 2,
            "target": "self"
          },
          {
            "op": "summon_enemy",
            "enemy": "act3_star_wisp",
            "count": 1
          }
        ]
      }
    ],
    "zh_tip": "① 共 5 招、最高单回合 12 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act3_thunder_spirit",
    "zh": "雷灵",
    "en": "Thunder Spirit",
    "kind": "normal",
    "hp": [
      26,
      30
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "zap",
        "spark"
      ]
    },
    "moves": [
      {
        "id": "zap",
        "zh": "电击",
        "en": "Zap",
        "intent": "attack",
        "damage": 14
      },
      {
        "id": "spark",
        "zh": "雷花",
        "en": "Spark",
        "intent": "attack",
        "damage": 9
      }
    ],
    "zh_tip": "① 共 2 招、最高单回合 14 点伤害，它没有格挡招式，可以放心进攻。② 伤害曲线平稳，按格挡阈值留牌即可，不必抢节奏。"
  },
  {
    "id": "act3_sword_slave",
    "zh": "剑奴",
    "en": "Sword Slave",
    "kind": "normal",
    "hp": [
      30,
      33
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "stab",
        "slave_slash"
      ]
    },
    "moves": [
      {
        "id": "stab",
        "zh": "刺击",
        "en": "Stab",
        "intent": "attack",
        "damage": 11,
        "effects": [
          {
            "op": "apply_status",
            "status": "frail",
            "stacks": 1,
            "target": "player"
          }
        ]
      },
      {
        "id": "slave_slash",
        "zh": "奴剑",
        "en": "Slave Slash",
        "intent": "attack",
        "damage": 12
      }
    ],
    "zh_tip": "① 共 2 招、最高单回合 12 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act3_star_wisp",
    "zh": "星屑",
    "en": "Star Mote",
    "kind": "normal",
    "hp": [
      22,
      25
    ],
    "behavior": {
      "type": "loop",
      "seq": [
        "noise",
        "stardust"
      ]
    },
    "moves": [
      {
        "id": "noise",
        "zh": "噪音",
        "en": "Noise",
        "intent": "attack",
        "damage": 8
      },
      {
        "id": "stardust",
        "zh": "星尘",
        "en": "Stardust",
        "intent": "attack",
        "damage": 6,
        "times": 2,
        "effects": [
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 1,
            "target": "player"
          }
        ]
      }
    ],
    "zh_tip": "① 共 2 招、最高单回合 12 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act3_celestial_enforcer",
    "zh": "天庭执法者",
    "en": "Celestial Enforcer",
    "kind": "elite",
    "hp": [
      178,
      194
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "ram"
      ],
      "max_consecutive": 1,
      "initial": [
        {
          "move": "ram",
          "w": 100
        }
      ],
      "transitions": {
        "ram": [
          {
            "move": "war_chant",
            "w": 40
          },
          {
            "move": "flail",
            "w": 60
          }
        ],
        "war_chant": [
          {
            "move": "flail",
            "w": 60
          },
          {
            "move": "ram",
            "w": 40
          }
        ],
        "flail": [
          {
            "move": "ram",
            "w": 55
          },
          {
            "move": "war_chant",
            "w": 45
          }
        ]
      }
    },
    "moves": [
      {
        "id": "war_chant",
        "zh": "战歌",
        "en": "War Chant",
        "intent": "buff",
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 3,
            "target": "self"
          }
        ]
      },
      {
        "id": "flail",
        "zh": "连枷",
        "en": "Flail",
        "intent": "attack",
        "damage": 9,
        "times": 2
      },
      {
        "id": "ram",
        "zh": "冲撞",
        "en": "Ram",
        "intent": "attack",
        "damage": 15
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 18 点伤害，它没有格挡招式，可以放心进攻。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act3_blood_ancestor",
    "zh": "血祖",
    "en": "Blood Ancestor",
    "kind": "elite",
    "hp": [
      168,
      183
    ],
    "behavior": {
      "type": "weighted",
      "opener": [
        "soul_burn"
      ],
      "max_consecutive": 1,
      "initial": [
        {
          "move": "soul_burn",
          "w": 100
        }
      ],
      "transitions": {
        "soul_burn": [
          {
            "move": "soul_burn",
            "w": 34
          },
          {
            "move": "maelstrom",
            "w": 33
          },
          {
            "move": "drain_life",
            "w": 33
          }
        ],
        "maelstrom": [
          {
            "move": "soul_burn",
            "w": 34
          },
          {
            "move": "maelstrom",
            "w": 33
          },
          {
            "move": "drain_life",
            "w": 33
          }
        ],
        "drain_life": [
          {
            "move": "soul_burn",
            "w": 34
          },
          {
            "move": "maelstrom",
            "w": 33
          },
          {
            "move": "drain_life",
            "w": 33
          }
        ]
      }
    },
    "moves": [
      {
        "id": "soul_burn",
        "zh": "灵魂燃烧",
        "en": "Soul Burn",
        "intent": "attack",
        "damage": 24
      },
      {
        "id": "maelstrom",
        "zh": "漩涡",
        "en": "Maelstrom",
        "intent": "attack",
        "damage": 5,
        "times": 4
      },
      {
        "id": "drain_life",
        "zh": "吸命",
        "en": "Drain Life",
        "intent": "attack",
        "damage": 18,
        "effects": [
          {
            "op": "apply_status",
            "status": "vulnerable",
            "stacks": 2,
            "target": "player"
          },
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 2,
            "target": "player"
          }
        ]
      }
    ],
    "zh_tip": "① 共 3 招、最高单回合 29 点伤害，它没有格挡招式，可以放心进攻。② 它会给你叠减益，先保住格挡与关键牌，再找输出窗口。"
  },
  {
    "id": "act3_sword_tomb_warden",
    "zh": "剑冢守墓人",
    "en": "Sword Tomb Warden",
    "kind": "elite",
    "hp": [
      185,
      200
    ],
    "behavior": {
      "type": "loop",
      "opener": [
        "charge"
      ],
      "seq": [
        "flamethrower",
        "windup",
        "heavy_cleave"
      ]
    },
    "moves": [
      {
        "id": "charge",
        "zh": "冲锋",
        "en": "Charge",
        "intent": "attack",
        "damage": 21
      },
      {
        "id": "flamethrower",
        "zh": "火焰喷射",
        "en": "Flamethrower",
        "intent": "attack",
        "damage": 16
      },
      {
        "id": "windup",
        "zh": "蓄力",
        "en": "Windup",
        "intent": "defend",
        "block": 7,
        "effects": [
          {
            "op": "apply_status",
            "status": "strength",
            "stacks": 4,
            "target": "self"
          }
        ]
      },
      {
        "id": "heavy_cleave",
        "zh": "重劈",
        "en": "Heavy Cleave",
        "intent": "attack",
        "damage": 29
      }
    ],
    "zh_tip": "① 共 4 招、最高单回合 35 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  },
  {
    "id": "act3_dao_incarnate",
    "zh": "天道化身",
    "en": "Incarnation of the Heavenly Dao",
    "kind": "boss",
    "hp": [
      255,
      276
    ],
    "behavior": {
      "type": "conditional",
      "phases": [
        {
          "hp_above_pct": 66,
          "seq": [
            "puppet_strings",
            "you_are_mine",
            "burn_bright_for_me",
            "off_with_your_head",
            "execution"
          ]
        },
        {
          "hp_above_pct": 33,
          "seq": [
            "off_with_your_head",
            "execution",
            "burn_bright_for_me",
            "enrage"
          ]
        },
        {
          "hp_above_pct": 0,
          "seq": [
            "enrage",
            "off_with_your_head",
            "execution",
            "burn_bright_for_me"
          ]
        }
      ]
    },
    "moves": [
      {
        "id": "puppet_strings",
        "zh": "傀儡丝",
        "en": "Puppet Strings",
        "intent": "attack",
        "damage": 21,
        "ignore_block": true
      },
      {
        "id": "you_are_mine",
        "zh": "你属于我",
        "en": "You Are Mine",
        "intent": "debuff",
        "effects": [
          {
            "op": "apply_status",
            "status": "frail",
            "stacks": 4,
            "target": "player"
          },
          {
            "op": "apply_status",
            "status": "weak",
            "stacks": 4,
            "target": "player"
          },
          {
            "op": "apply_status",
            "status": "vulnerable",
            "stacks": 4,
            "target": "player"
          }
        ]
      },
      {
        "id": "burn_bright_for_me",
        "zh": "为我燃烧",
        "en": "Burn Bright for Me",
        "intent": "attack",
        "damage": 21,
        "block": 9
      },
      {
        "id": "off_with_your_head",
        "zh": "斩首",
        "en": "Off with Your Head",
        "intent": "attack",
        "damage": 4,
        "times": 5
      },
      {
        "id": "execution",
        "zh": "处刑",
        "en": "Execution",
        "intent": "attack",
        "damage": 18
      },
      {
        "id": "enrage",
        "zh": "激怒",
        "en": "Enrage",
        "intent": "buff",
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
    "zh_tip": "① 共 6 招、最高单回合 23 点伤害，它有格挡招式，别把伤害浪费在它的格挡上。② 它会给自己叠力量，拖得越久越痛——尽早击杀，别打消耗战。"
  }
]

// ═══════════════════════ 第三层战斗编队 ═══════════════════════
// threat 口径同第二层：普通编队 ≈ 0.75 × 敌方总血量中值；精英与 Boss 取血量中值。
export const encountersAct3 = {
  easy_pool: [
    { id: 'e3_void_single', enemies: ['act3_void_wraith'], threat: 45 },
    { id: 'e3_thunder_single', enemies: ['act3_thunder_tribulation'], threat: 48 },
    { id: 'e3_mirror_single', enemies: ['act3_mirror_immortal'], threat: 50 },
  ],
  // 2026-10-02 平衡修复：与第二层同因同治 —— 困难池由「双只/三只」改为「以单只为主」。
  // 缩放后单只血量 60~82，原来的双只编队总血 130~165、三只 192，远超玩家成长曲线。
  hard_pool: [
    { id: 'e3_sword_single', enemies: ['act3_myriad_sword'], threat: 52 },
    { id: 'e3_star_single', enemies: ['act3_star_array'], threat: 52 },
    { id: 'e3_plague_single', enemies: ['act3_plague_ancestor'], threat: 56 },
    { id: 'e3_puppet_single', enemies: ['act3_ancient_puppet'], threat: 59 },
    { id: 'e3_general_slave', enemies: ['act3_demon_general', 'act3_sword_slave'], threat: 75 },
  ],
  elites: [
    { id: 'e3_elite_enforcer', enemies: ['act3_celestial_enforcer'], threat: 120 },
    { id: 'e3_elite_blood_ancestor', enemies: ['act3_blood_ancestor', 'act3_star_wisp'], threat: 126 },
    { id: 'e3_elite_warden', enemies: ['act3_sword_tomb_warden'], threat: 133 },
  ],
  boss: { id: 'e3_boss_dao', enemies: ['act3_dao_incarnate'], threat: 192 },
};
