// v53 中立牌修正（第一批）：按 参考/_neutral_audit.md 的 A/C 级清单
// 只改映射 JSON（参考/STS2_无色牌_映射.json），再跑 _import-neutral-sts2.mjs 生成源表。
// 依赖 v53 引擎：energy_per_10_draws 状态 / temp_strength_down 状态 / amount_from:'draw_pile' /
// conditional op / hand_empty / no_attack_in_hand / search_rare_from_draw / upgrade.cost+keywords 导入支持。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '参考', 'STS2_无色牌_映射.json');
const raw = JSON.parse(readFileSync(p, 'utf8'));
const arr = Array.isArray(raw) ? raw : raw.cards;
const byId = new Map(arr.map((c) => [c.id, c]));
const apply = (id, patch) => {
  const c = byId.get(id);
  if (!c) throw new Error(`映射里找不到 ${id}`);
  Object.assign(c, patch);
};

// A 级：机制方向修正
apply('neutral_automation', {
  type: 'power',
  effects: [{ op: 'apply_status', status: 'energy_per_10_draws', stacks: 1, target: 'self' }],
  upgrade: {
    effects: [{ op: 'apply_status', status: 'energy_per_10_draws', stacks: 1, target: 'self' }],
    cost: 0,
  },
  note: '忠实：每抽 10 张牌获得 1 点能量（升级：费用 1→0）',
});
apply('neutral_mind_blast', {
  effects: [{ op: 'damage', amount_from: 'draw_pile', target: 'target' }],
  keywords: ['innate'],
  upgrade: { effects: [{ op: 'damage', amount_from: 'draw_pile', target: 'target' }], cost: 0 },
  note: '忠实：伤害 = 抽牌堆剩余张数（升级：费用 1→0）',
});
apply('neutral_dark_shackles', {
  effects: [
    { op: 'apply_status', status: 'temp_strength_down', stacks: 9, target: 'target' },
    { op: 'exhaust', target: 'self' },
  ],
  keywords: ['exhaust'],
  upgrade: {
    effects: [
      { op: 'apply_status', status: 'temp_strength_down', stacks: 15, target: 'target' },
      { op: 'exhaust', target: 'self' },
    ],
  },
  note: '忠实：本回合内目标失去 9 点力量（升级 15），仅本回合',
});
apply('neutral_purity', {
  effects: [{ op: 'exhaust', target: 'hand', count: 3 }],
  keywords: ['exhaust', 'retain'],
  upgrade: { effects: [{ op: 'exhaust', target: 'hand', count: 5 }] },
  note: '忠实：选择最多 3 张手牌消耗（升级 5 张）',
});
apply('neutral_restlessness', {
  effects: [{
    op: 'conditional',
    if: { type: 'hand_empty' },
    then: [{ op: 'draw', count: 2 }, { op: 'gain_energy', amount: 2 }],
  }],
  upgrade: {
    effects: [{
      op: 'conditional',
      if: { type: 'hand_empty' },
      then: [{ op: 'draw', count: 3 }, { op: 'gain_energy', amount: 3 }],
    }],
  },
  note: '忠实：手牌为空时抽 2 张并获得 2 点能量（升级 3/3）',
});
apply('neutral_impatience', {
  effects: [{ op: 'conditional', if: { type: 'no_attack_in_hand' }, then: [{ op: 'draw', count: 2 }] }],
  upgrade: {
    effects: [{ op: 'conditional', if: { type: 'no_attack_in_hand' }, then: [{ op: 'draw', count: 3 }] }],
  },
  note: '忠实：手中没有攻击牌时抽 2 张（升级 3 张）',
});

// C 级：升级补 cost / keywords
for (const id of ['neutral_stratagem', 'neutral_nostalgia', 'neutral_alchemize', 'neutral_calamity', 'neutral_mayhem']) {
  const c = byId.get(id);
  if (!c) continue;
  const cost = id === 'neutral_calamity' ? 2 : id === 'neutral_mayhem' ? 1 : 0;
  c.upgrade = { ...(c.upgrade ?? {}), cost };
}
apply('neutral_calamity', { zh: '劫难', note: '近似：官方「劫难」为打出攻击牌时加 1 张随机攻击牌（持续能力），本作仍为一次性加牌（待还原）' });
apply('neutral_discovery', { upgrade: { effects: [{ op: 'discover' }], keywords: [] } });
apply('neutral_secret_technique', { upgrade: { effects: [{ op: 'search_draw_pile', card_type: 'skill' }, { op: 'exhaust', target: 'self' }], keywords: [] } });
apply('neutral_secret_weapon', { upgrade: { effects: [{ op: 'search_draw_pile', card_type: 'attack' }, { op: 'exhaust', target: 'self' }], keywords: [] } });
apply('neutral_anointed', {
  effects: [{ op: 'search_rare_from_draw' }, { op: 'exhaust', target: 'self' }],
  keywords: ['exhaust'],
  upgrade: { effects: [{ op: 'search_rare_from_draw' }, { op: 'exhaust', target: 'self' }], keywords: ['retain'] },
  note: '忠实：将抽牌堆所有稀有牌放入手牌（升级：获得保留）',
});
apply('neutral_entropy', { upgrade: { ...(byId.get('neutral_entropy')?.upgrade ?? {}), keywords: ['innate'] } });
apply('neutral_gold_axe', { keywords: [], upgrade: { effects: byId.get('neutral_gold_axe')?.effects, keywords: ['retain'] } });
apply('neutral_scrawl', { keywords: ['exhaust'], upgrade: { effects: byId.get('neutral_scrawl')?.effects, keywords: ['retain'] } });
apply('neutral_rolling_boulder', { upgrade: { effects: [{ op: 'damage', amount: 10, target: 'all_enemies' }] } });

writeFileSync(p, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log(`中立牌第一批修正：${Object.keys(fixesCount()).length} 项`);
function fixesCount() {
  return {
    automation: 1, mind_blast: 1, dark_shackles: 1, purity: 1, restlessness: 1, impatience: 1,
    stratagem: 1, nostalgia: 1, alchemize: 1, calamity: 1, mayhem: 1, discovery: 1,
    secret_technique: 1, secret_weapon: 1, anointed: 1, entropy: 1, gold_axe: 1, scrawl: 1, rolling_boulder: 1,
  };
}
