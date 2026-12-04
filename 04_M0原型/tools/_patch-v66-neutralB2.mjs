// v66：B 级第二批 —— 发现(discover 三选一免费) / 飞溅 / 探寻打击 / 花样百出 / 大奖 / 秘密技法 / 秘密武器
// 引擎：discover 扩展（choose/class_filter/card_type/cost_max/free）；add_random_card 加过滤；新增 search_drawpile_choose
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const REF = join(ROOT, '03_数据与原型', '参考');

let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');

// ── 1) discover 扩成「候选池可过滤 + 三选一 + 本回合免费」 ──
const discRe = /    case 'discover': \{[\s\S]*?\n    \}\n/;
const m = eff.match(discRe);
if (!m) throw new Error('discover case not found');
const newDiscover = `    case 'discover': {
      // 发现：v36 起「从随机池拿牌」；v66 扩展为官方语义：
      //   choose=true → 随机 N 张作为候选挂起（pendingCardChoose，玩家选 1）
      //   card_type / class_filter（neutral|other）/ cost_max 过滤池
      //   free=true → 选中的牌本回合免费打出
      let pool = [...data.cards.values()].filter((c) => c.class !== 'special'
        && (!e.card_type || c.type === e.card_type)
        && (typeof e.cost_max !== 'number' || (typeof c.cost === 'number' && c.cost <= (e.cost_max as number)))
        && (e.class_filter !== 'neutral' || c.class === 'neutral')
        && (e.class_filter !== 'other' || (c.class !== 'neutral' && c.class !== 'minion')));
      if (!pool.length) break;
      const n = Math.max(1, num('count', 1));
      const picks: string[] = [];
      for (let i = 0; i < n && pool.length; i++) {
        const p = ctx.rng.pick(pool);
        picks.push(p.id);
        pool = pool.filter((c) => c.id !== p.id);
      }
      if (e.choose) {
        state.pendingCardChoose = { choices: picks, free: e.free === true };
        state.log.push(\`发现：从 \${picks.length} 张候选中选择 1 张\`);
      } else {
        for (const id of picks) {
          const made = makeCard(id);
          if (e.free) made.costOverride = 0;
          state.hand.push(made);
        }
      }
      break;
    }
`;
eff = eff.replace(discRe, newDiscover);

// ── 2) add_random_card 加 class_filter / cost_max / upgraded ──
const a1 = `      const wantType = e.type as string | undefined;
      const pool = [...data.cards.values()].filter(
        (c) => c.rarity === String(e.rarity ?? 'rare') && c.class !== 'special'
          && (!wantType || c.type === wantType),
      );`;
const a2 = `      const wantType = e.type as string | undefined;
      const pool = [...data.cards.values()].filter(
        (c) => c.rarity === String(e.rarity ?? 'rare') && c.class !== 'special'
          && (!wantType || c.type === wantType)
          && (typeof e.cost_max !== 'number' || (typeof c.cost === 'number' && c.cost <= (e.cost_max as number)))
          && (e.class_filter !== 'neutral' || c.class === 'neutral'),
      );`;
if (!eff.includes(a1)) throw new Error('add_random_card pool anchor not found');
eff = eff.replace(a1, a2);

const a3 = `        const made = makeCard(picked.id);
        if (e.free) made.costOverride = 0;   // 十字弓/烦人机关盒：本场可免费打出`;
const a4 = `        const made = makeCard(picked.id);
        if (e.upgraded) made.upgraded = true;   // 大奖升级版：候选牌为已升级
        if (e.free) made.costOverride = 0;   // 十字弓/烦人机关盒：本场可免费打出`;
eff = eff.replace(a3, a4);

// ── 3) 新 op search_drawpile_choose（探寻打击 / 秘密技法 / 秘密武器）──
const opAnchor = `    case 'search_draw_pile': {`;
const opAdd = `    case 'search_drawpile_choose': {
      // 从抽牌堆随机 N 张（可按类型过滤）作为候选，由玩家选 1 张加入手牌
      const wantType = String(e.card_type ?? 'any');
      const cands = state.drawPile.filter((c) => {
        const d = data.cards.get(c.defId);
        if (!d) return false;
        return wantType === 'any' || d.type === wantType;
      });
      if (!cands.length) { state.log.push('抽牌堆里没有符合条件的牌'); break; }
      const n = Math.min(Math.max(1, num('count', 3)), cands.length);
      const picks: string[] = [];
      const bag = [...cands];
      for (let i = 0; i < n; i++) {
        const idx = ctx.rng.int(0, bag.length - 1);
        picks.push(bag.splice(idx, 1)[0]!.defId);
      }
      state.pendingCardChoose = { choices: picks, free: e.free === true };
      state.log.push(\`从抽牌堆的 \${picks.length} 张牌中选择 1 张\`);
      break;
    }
    case 'search_draw_pile': {`;
if (!eff.includes(opAnchor)) throw new Error('search_draw_pile anchor not found');
eff = eff.replace(opAnchor, opAdd);

writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：discover 扩展 + add_random_card 过滤 + search_drawpile_choose');

// ── 4) 卡牌数据 ──
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_discovery', {
  type: 'skill', cost: 1, target: 'self',
  effects: [{ op: 'discover', choose: true, count: 3, free: true }],
  upgrade: { effects: [{ op: 'discover', choose: true, count: 3, free: true }], keywords: [] },
  keywords: ['exhaust'],
  note: '忠实：从 3 张随机牌中选 1 张加入手牌，这张牌本回合可免费打出（升级移除消耗）',
});
patch('neutral_splash', {
  type: 'skill', cost: 1, target: 'self',
  effects: [{ op: 'discover', choose: true, count: 3, card_type: 'attack', class_filter: 'other', free: true }],
  upgrade: { effects: [{ op: 'discover', choose: true, count: 3, card_type: 'attack', class_filter: 'other', free: true, upgraded: true }], keywords: [] },
  keywords: ['exhaust'],
  note: '忠实：从 3 张其他角色的攻击牌中选 1 张加入手牌，本回合免费打出（升级为已升级的攻击牌）',
});
patch('neutral_seeker_strike', {
  type: 'attack', cost: 1, target: 'target',
  effects: [
    { op: 'damage', amount: 9, target: 'target' },
    { op: 'search_drawpile_choose', count: 3, card_type: 'any' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 12, target: 'target' },
      { op: 'search_drawpile_choose', count: 3, card_type: 'any' },
    ],
  },
  note: '忠实：造成 9 点伤害；从抽牌堆随机 3 张中选 1 张加入手牌（升级 12）',
});
patch('neutral_jack_of_all_trades', {
  type: 'skill', cost: 0, target: 'self',
  effects: [{ op: 'add_random_card', rarity: 'uncommon', class_filter: 'neutral', count: 1, to: 'hand' }, { op: 'exhaust', target: 'self' }],
  upgrade: {
    effects: [{ op: 'add_random_card', rarity: 'uncommon', class_filter: 'neutral', count: 2, to: 'hand' }, { op: 'exhaust', target: 'self' }],
  },
  keywords: ['exhaust'],
  note: '忠实：将 1 张随机无色牌加入手牌，消耗（升级 2 张）',
});
patch('neutral_jackpot', {
  type: 'attack', cost: 3, target: 'target',
  effects: [
    { op: 'damage', amount: 25, target: 'target' },
    { op: 'add_random_card', rarity: 'common', cost_max: 0, count: 3, to: 'hand' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 30, target: 'target' },
      { op: 'add_random_card', rarity: 'common', cost_max: 0, count: 3, to: 'hand', upgraded: true },
    ],
  },
  note: '忠实：造成 25 点伤害；将 3 张随机 0 费牌加入手牌（升级：已升级的 0 费牌）',
});
patch('neutral_secret_technique', {
  type: 'skill', cost: 0, target: 'self',
  effects: [{ op: 'search_drawpile_choose', count: 3, card_type: 'skill' }, { op: 'exhaust', target: 'self' }],
  upgrade: {
    effects: [{ op: 'search_drawpile_choose', count: 3, card_type: 'skill' }, { op: 'exhaust', target: 'self' }],
    keywords: [],
  },
  keywords: ['exhaust'],
  note: '忠实：从抽牌堆中随机 3 张技能牌里选 1 张加入手牌，消耗（升级移除消耗）',
});
patch('neutral_secret_weapon', {
  type: 'skill', cost: 0, target: 'self',
  effects: [{ op: 'search_drawpile_choose', count: 3, card_type: 'attack' }, { op: 'exhaust', target: 'self' }],
  upgrade: {
    effects: [{ op: 'search_drawpile_choose', count: 3, card_type: 'attack' }, { op: 'exhaust', target: 'self' }],
    keywords: [],
  },
  keywords: ['exhaust'],
  note: '忠实：从抽牌堆中随机 3 张攻击牌里选 1 张加入手牌，消耗（升级移除消耗）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：发现/飞溅/探寻打击/花样百出/大奖/秘密技法/秘密武器');
