// v68：B 级最后 3 张 —— 炼制药水(战斗内获得药水并回写) / 无休手斧 / 流星锤（下回合回手）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const SIM = join(ROOT, '04_M0原型', 'src', 'sim');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) types：potionsGranted ─────────
let types = readFileSync(join(SRC, 'types.ts'), 'utf8');
const t1 = `  /** 下回合开始时回到手牌（无休手斧/流星锤） */`;
const t2 = `  /** 战斗内获得的药水（炼制药水）：战斗结束回写 run.potions */
  potionsGranted?: string[];
  /** 下一回合开始时回到手牌（无休手斧/流星锤） */`;
if (!types.includes('potionsGranted')) {
  if (!types.includes(t1)) throw new Error('types anchor not found');
  types = types.replace(t1, t2);
  writeFileSync(join(SRC, 'types.ts'), types, 'utf8');
  console.log('types：potionsGranted');
}

// ───────── 2) effects：grant_potion_battle op ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');
const e1 = `    case 'return_next_turn': {`;
const e2 = `    case 'grant_potion_battle': {
      // 炼制药水（Alchemize）：战斗内获得 1 瓶随机药水（战斗结束回写 run.potions）
      const pool = [...data.potions.values()];
      if (!pool.length) break;
      const pick = pool[ctx.rng.int(0, pool.length - 1)]!;
      state.potionsGranted = state.potionsGranted ?? [];
      state.potionsGranted.push(pick.id);
      state.log.push(\`炼制药水：获得「\${pick.zh}」\`);
      break;
    }
    case 'return_next_turn': {`;
if (!eff.includes(e1)) throw new Error('return_next_turn anchor not found');
if (!eff.includes("case 'grant_potion_battle'")) eff = eff.replace(e1, e2);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：grant_potion_battle');

// ───────── 3) bot.ts：BattleResult.potionsGranted ─────────
let bot = readFileSync(join(SIM, 'bot.ts'), 'utf8');
const b1 = `  /** 战斗结束时剩余金币（黄金印：花掉的金币要回写 run） */
  goldLeft?: number;`;
const b2 = `  /** 战斗结束时剩余金币（黄金印：花掉的金币要回写 run） */
  goldLeft?: number;
  /** 战斗内获得的药水（炼制药水），由 run 层在战后加入背包 */
  potionsGranted?: string[];`;
if (!bot.includes(b1)) throw new Error('bot result anchor not found');
if (!bot.includes('potionsGranted?: string[]')) bot = bot.replace(b1, b2);
const b3 = `    goldLeft: state.gold,
    tracker,`;
const b4 = `    goldLeft: state.gold,
    potionsGranted: state.potionsGranted ?? [],
    tracker,`;
if (!bot.includes(b3)) throw new Error('bot return anchor not found');
if (!bot.includes("potionsGranted: state.potionsGranted")) bot = bot.replace(b3, b4);
writeFileSync(join(SIM, 'bot.ts'), bot, 'utf8');
console.log('bot：potionsGranted 回传');

// ───────── 4) fullRun.ts：战后加入药水 ─────────
let fr = readFileSync(join(SIM, 'fullRun.ts'), 'utf8');
const f1 = `finishBattle(data, run, rng, result.victory, result.hpLeft, result.goldLeft);`;
const f2 = `      // 炼制药水：战斗内获得的药水回写背包（槽满则挂起替换）
      for (const pid of result.potionsGranted ?? []) {
        if (run.potions.length < run.potionSlots) run.potions.push(pid);
        else if (!run.pendingPotion) run.pendingPotion = { id: pid };
      }
      finishBattle(data, run, rng, result.victory, result.hpLeft, result.goldLeft);`;
if (!fr.includes(f1)) throw new Error('fullRun finishBattle anchor not found');
if (!fr.includes('result.potionsGranted')) fr = fr.replace(f1, f2);
writeFileSync(join(SIM, 'fullRun.ts'), fr, 'utf8');
console.log('fullRun：药水回写');

// ───────── 5) template：战后药水回写 ─────────
let html = readFileSync(WEB, 'utf8');
const h1 = /  finishBattle\(data, G\.run, G\.rng, st\.phase === 'victory', st\.player\.hp, st\.gold\);\r?\n/;
if (!html.match(h1)) throw new Error('template finishBattle anchor not found');
if (!html.includes('st.potionsGranted')) {
  html = html.replace(h1, (m) => '  // 炼制药水：战斗内获得的药水回写背包（槽满则挂起替换）\n'
    + '  for (const pid of st.potionsGranted || []) {\n'
    + '    if (G.run.potions.length < G.run.potionSlots) G.run.potions.push(pid);\n'
    + '    else if (!G.run.pendingPotion) G.run.pendingPotion = { id: pid };\n'
    + '  }\n' + m);
  console.log('template：药水回写');
}
writeFileSync(WEB, html, 'utf8');

// ───────── 6) 卡牌数据 ─────────
const rp = join(REF, 'STS2_无色牌_映射.json');
const arr = JSON.parse(readFileSync(rp, 'utf8'));
const byId = new Map(arr.map((c) => [c.id, c]));
const patch = (id, o) => {
  const c = byId.get(id);
  if (!c) { console.log('⚠ 找不到', id); return; }
  Object.assign(c, o);
};
patch('neutral_alchemize', {
  type: 'skill', cost: 1, target: 'self',
  effects: [{ op: 'grant_potion_battle' }, { op: 'exhaust', target: 'self' }],
  upgrade: { effects: [{ op: 'grant_potion_battle' }, { op: 'exhaust', target: 'self' }], cost: 0 },
  keywords: ['exhaust'],
  note: '忠实：获得 1 瓶随机药水，消耗（升级费用 1→0）',
});
patch('neutral_thrumming_hatchet', {
  type: 'attack', cost: 1, target: 'target',
  effects: [
    { op: 'damage', amount: 11, target: 'target' },
    { op: 'return_next_turn' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 14, target: 'target' },
      { op: 'return_next_turn' },
    ],
  },
  note: '忠实：造成 11 点伤害；在你的下个回合开始时，将此卡返回你的手牌（升级 14）',
});
patch('neutral_bolas', {
  type: 'attack', cost: 0, target: 'target',
  effects: [
    { op: 'damage', amount: 3, target: 'target' },
    { op: 'return_next_turn' },
  ],
  upgrade: {
    effects: [
      { op: 'damage', amount: 4, target: 'target' },
      { op: 'return_next_turn' },
    ],
  },
  note: '忠实：造成 3 点伤害；在你的下个回合开始时，将此卡返回你的手牌（升级 4）',
});
writeFileSync(rp, JSON.stringify(arr, null, 2) + '\n', 'utf8');
console.log('中立牌数据：炼制药水 / 无休手斧 / 流星锤');
