// 接入 on_play_power 遗物触发 + 批量改遗物忠实度（第三批）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

// 1) effects.ts：RelicWhen 加 on_play_power + playCard 派发
const ep = join(ROOT, '04_M0原型', 'src', 'core', 'effects.ts');
let s = readFileSync(ep, 'utf8');
if (!s.includes("'on_play_power'")) {
  s = s.replace("  | 'on_exhaust'", "  | 'on_play_power'\n  | 'on_exhaust'");
  s = s.replace(
    "  if (def.type === 'power') {\n    triggerStatuses(ctx, state.player, 'owner_plays_power');\n  }",
    "  if (def.type === 'power') {\n    triggerStatuses(ctx, state.player, 'owner_plays_power');\n    fireRelicTrigger(ctx, 'on_play_power');\n  }",
  );
  writeFileSync(ep, s, 'utf8');
  console.log('effects.ts: on_play_power 已接入');
} else {
  console.log('effects.ts: 已存在');
}

// 2) 遗物数据
const rp = join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const fixes = {
  relic_stone_cracker: { trigger: 'combat_start', effects: [{ op: 'upgrade_draw_pile', count: 2 }], note: '忠实：战斗开始时升级抽牌堆 2 张牌' },
  relic_game_piece: { trigger: 'on_play_power', effects: [{ op: 'draw', count: 1 }], note: '忠实：每打出能力牌抽 1 张' },
  relic_permafrost: { trigger: 'on_play_power', effects: [{ op: 'block', amount: 7, target: 'self' }], note: '近似：每打出能力牌获得 7 格挡（原为「本场首次能力牌」）' },
  relic_sturdy_clamp: { trigger: 'combat_start', effects: [{ op: 'apply_status', status: 'barricade', stacks: 1, target: 'self' }], note: '近似：格挡跨回合保留（原为最多保留 10 点）' },
  relic_whetstone: { trigger: 'pick_up', effects: [{ op: 'upgrade_random_cards', count: 2, card_type: 'attack' }], note: '忠实：随机升级 2 张攻击牌' },
  relic_war_paint: { trigger: 'pick_up', effects: [{ op: 'upgrade_random_cards', count: 2, card_type: 'skill' }], note: '忠实：随机升级 2 张技能牌' },
  relic_akabeko: { trigger: 'combat_start', effects: [{ op: 'temp_strength', amount: 8, target: 'self' }], note: '近似：8 点临时力量（原为「活力」：下一张攻击 +8 伤）' },
};
let n = 0;
for (const r of relics) {
  const f = fixes[r.id];
  if (!f) continue;
  Object.assign(r, f);
  n++;
}
writeFileSync(rp, JSON.stringify(relics, null, 2), 'utf8');
console.log(`遗物改 ${n} 件`);
