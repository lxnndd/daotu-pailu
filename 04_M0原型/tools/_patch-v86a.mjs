// v86a：附魔类型扩展 + 蛇行/完美契合/活力/稳定（纯 indexOf 替换，无正则）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = ROOT + '/04_M0原型/src/core';
const SIM = ROOT + '/04_M0原型/src/sim';

function patch(file, pairs) {
  let s = readFileSync(file, 'utf8');
  let n = 0;
  for (const [a, b] of pairs) {
    if (s.includes(a)) { s = s.split(a).join(b); n++; }
    else console.log('  未命中:', JSON.stringify(a.slice(0, 50)));
  }
  writeFileSync(file, s, 'utf8');
  console.log(file.split('/').pop(), '替换', n, '处');
}

patch(SRC + '/types.ts', [
  ["enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay'; value: number };",
   "enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number };"],
  ["enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay'; value: number }[];",
   "enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[];"],
]);

patch(SRC + '/state.ts', [
  ["      state.log.push(`洗牌：弃牌堆 ${state.drawPile.length} 张回到抽牌堆`);",
   "      state.log.push(`洗牌：弃牌堆 ${state.drawPile.length} 张回到抽牌堆`);\n      // v86：附魔「完美契合」——洗牌时置于抽牌堆顶\n      {\n        const perfect = state.drawPile.filter((c) => c.enchant && c.enchant.type === 'perfect_fit');\n        if (perfect.length) {\n          const pset = new Set(perfect);\n          state.drawPile = state.drawPile.filter((c) => !pset.has(c));\n          state.drawPile.push(...perfect);\n          state.log.push('完美契合：洗牌时置于抽牌堆顶');\n        }\n      }"],
  ["    const card = state.drawPile.pop()!;",
   "    const card = state.drawPile.pop()!;\n    // v86：附魔「蛇行」——抽到时费用随机 0~3\n    if (card.enchant && card.enchant.type === 'slither') {\n      card.costOverride = rng.int(0, 3);\n      state.log.push(`蛇行：${card.defId} 的费用变为 ${card.costOverride}`);\n    }"],
]);

patch(SRC + '/effects.ts', [
  ["    enchantAtk: card.enchant?.type === 'sharp' ? card.enchant.value : undefined,",
   "    // v86：锋芒（sharp）与活力（vigorous，第一次打出额外伤害）\n    enchantAtk: (() => {\n      let atk = card.enchant?.type === 'sharp' ? card.enchant.value : 0;\n      if (card.enchant?.type === 'vigorous' && !state.relicCounters.has('__vig_' + card.uid)) {\n        state.relicCounters.set('__vig_' + card.uid, 1);\n        atk += card.enchant.value;\n      }\n      return atk || undefined;\n    })(),"],
]);

patch(SIM + '/bot.ts', [
  ["enchants: { id: string; type: 'sharp' | 'nimble'; value: number }[] | undefined",
   "enchants: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[] | undefined"],
  ["const left = new Map<string, { type: 'sharp' | 'nimble'; value: number }[]>();",
   "const left = new Map<string, { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[]>();"],
  ["    const arr = left.get(c.defId);\n    if (arr?.length) c.enchant = arr.pop()!;",
   "    const arr = left.get(c.defId);\n    if (arr?.length) {\n      c.enchant = arr.pop()!;\n      // v86：附魔「稳定」——获得「保留」\n      if (c.enchant.type === 'steady') c.retain = true;\n    }"],
]);
