// v60：南瓜蜡烛「休息处添火」——熄灭后不再移除遗物，休息处可重新点燃（重置 5 场）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const SIM = join(ROOT, '04_M0原型', 'src', 'sim');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');
const REF = join(ROOT, '03_数据与原型', '参考');

// ───────── 1) run.ts：熄灭改为标记、新增添火 ─────────
let run = readFileSync(join(SRC, 'run.ts'), 'utf8');
const a1 = `  // 余烬茶 / 南瓜蜡烛：每场战斗后递减，归零则遗物失效（从遗物列表移除）
  for (const [flag, relicId] of [
    ['emberTeaBattles', 'relic_ember_tea'],
    ['pumpkinCandleBattles', 'relic_pumpkin_candle'],
  ] as const) {
    const left = Number(run.flags?.[flag] ?? 0);
    if (left <= 0) continue;
    const next = left - 1;
    run.flags![flag] = next;
    if (next <= 0) {
      const i = run.relics.indexOf(relicId);
      if (i >= 0) {
        run.relics.splice(i, 1);
        run.log.push(\`遗物「\${data.relics.get(relicId)?.zh ?? relicId}」时效结束\`);
      }
    }
  }`;
const b1 = `  // 余烬茶 / 南瓜蜡烛：每场战斗后递减
  for (const [flag, relicId] of [
    ['emberTeaBattles', 'relic_ember_tea'],
    ['pumpkinCandleBattles', 'relic_pumpkin_candle'],
  ] as const) {
    const left = Number(run.flags?.[flag] ?? 0);
    if (left <= 0) continue;
    const next = left - 1;
    run.flags![flag] = next;
    if (next <= 0) {
      if (relicId === 'relic_pumpkin_candle') {
        // v60：南瓜蜡烛熄灭后**保留遗物**（只是暂时不供能），可在休息处添火重新点燃
        run.flags!.pumpkinExpired = true;
        run.log.push('南瓜蜡烛熄灭了，可以在休息处添火重新点燃');
      } else {
        const i = run.relics.indexOf(relicId);
        if (i >= 0) {
          run.relics.splice(i, 1);
          run.log.push(\`遗物「\${data.relics.get(relicId)?.zh ?? relicId}」时效结束\`);
        }
      }
    }
  }`;
if (!run.includes(a1)) throw new Error('candle decay anchor not found');
run = run.replace(a1, b1);

// 新增 restRefuelCandle（放在 restCook 前）
const a2 = `/**
 * 切肉刀（Meat Cleaver）：休息处「烹饪」`;
const b2 = `/**
 * 南瓜蜡烛（Pumpkin Candle）：休息处「添火」——重新点燃，重置 5 场计数。
 * 返回 false = 没有熄灭的南瓜蜡烛。
 */
export function restRefuelCandle(run: RunState): boolean {
  if (!run.relics.includes('relic_pumpkin_candle')) return false;
  if (!run.flags?.pumpkinExpired) return false;
  run.flags.pumpkinExpired = false;
  run.flags.pumpkinCandleBattles = 5;
  run.log.push('南瓜蜡烛：添火完成，重新照亮 5 场战斗');
  return true;
}

/**
 * 切肉刀（Meat Cleaver）：休息处「烹饪」`;
if (!run.includes(a2)) throw new Error('restCook anchor not found');
run = run.replace(a2, b2);
writeFileSync(join(SRC, 'run.ts'), run, 'utf8');
console.log('run.ts：南瓜蜡烛熄灭保留 + restRefuelCandle');

// ───────── 2) effects.ts：熄灭时跳过该遗物触发 ─────────
let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');
const a3 = `  for (const relicId of state.relics) {
    const relic = data.relics.get(relicId);
    if (!relic) continue;
`;
const b3 = `  for (const relicId of state.relics) {
    const relic = data.relics.get(relicId);
    if (!relic) continue;
    // 南瓜蜡烛（v60）：熄灭后不供能，直到在休息处添火
    if (relic.id === 'relic_pumpkin_candle'
      && (state as { __run?: { pumpkinExpired?: boolean } }).__run?.pumpkinExpired) continue;
`;
if (!eff.includes(a3)) throw new Error('fireRelicTrigger anchor not found');
eff = eff.replace(a3, b3);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects.ts：南瓜蜡烛熄灭时跳过触发');

// ───────── 3) bot.ts：注入 pumpkinExpired ─────────
let bot = readFileSync(join(SIM, 'bot.ts'), 'utf8');
const a4 = `  /** 战斗构建时持有的药水数量（腰带扣：没有药水时 +2 敏捷） */
  potionCount?: number;`;
const b4 = `  /** 战斗构建时持有的药水数量（腰带扣：没有药水时 +2 敏捷） */
  potionCount?: number;
  /** 南瓜蜡烛：本场是否已熄灭（熄灭后不供能，休息处添火可重燃） */
  pumpkinExpired?: boolean;`;
if (!bot.includes(a4)) throw new Error('bot options anchor not found');
bot = bot.replace(a4, b4);

const a5 = `  if (typeof opts.potionCount === 'number') state.potionCount = opts.potionCount;`;
const b5 = `  if (typeof opts.potionCount === 'number') state.potionCount = opts.potionCount;
  if (opts.pumpkinExpired) {
    state.__run = { ...(state.__run ?? {}), pumpkinExpired: true };
  }`;
if (!bot.includes(a5)) throw new Error('bot inject anchor not found');
bot = bot.replace(a5, b5);
writeFileSync(join(SIM, 'bot.ts'), bot, 'utf8');
console.log('bot.ts：注入 pumpkinExpired');

// ───────── 4) fullRun.ts：传 run.flags.pumpkinExpired ─────────
let fr = readFileSync(join(SIM, 'fullRun.ts'), 'utf8');
const a6 = `        potionCount: run.potions.length,`;
const b6 = `        potionCount: run.potions.length,
        pumpkinExpired: !!run.flags?.pumpkinExpired,`;
if (!fr.includes(a6)) throw new Error('fullRun anchor not found');
fr = fr.replace(a6, b6);
writeFileSync(join(SIM, 'fullRun.ts'), fr, 'utf8');
console.log('fullRun.ts：传 pumpkinExpired');

// ───────── 5) template：beginBattle 注入 + 休息处添火按钮 ─────────
let html = readFileSync(WEB, 'utf8');
const a7 = `  G.state.potionCount = (run.potions || []).length;`;
const b7 = `  G.state.potionCount = (run.potions || []).length;
  if (rf.pumpkinExpired) G.state.__run = { ...(G.state.__run || {}), pumpkinExpired: true };`;
if (!html.includes(a7)) throw new Error('template beginBattle anchor not found');
html = html.replace(a7, b7);

// 休息面板：加「添火」按钮（南瓜蜡烛熄灭时）
const a8 = `  const leave = document.getElementById('ovLeave');
  if (leave) leave.onclick = () => afterNode();`;
const b8 = `  const leave = document.getElementById('ovLeave');
  if (leave) leave.onclick = () => afterNode();
  // 南瓜蜡烛：添火按钮（熄灭时显示，休息处限一次）
  const canRefuel = run.relics.includes('relic_pumpkin_candle') && !!(run.flags && run.flags.pumpkinExpired);
  if (canRefuel) {
    const btn = document.getElementById('ovRefuel');
    if (!btn) {
      const row = document.querySelector('#ovBox .optRow');
      if (row) {
        const el = document.createElement('button');
        el.className = 'optBtn';
        el.id = 'ovRefuel';
        el.innerHTML = '<b>添火</b><span>重新点燃南瓜蜡烛（5 场）</span>';
        row.appendChild(el);
      }
    }
    const refuel = document.getElementById('ovRefuel');
    if (refuel) refuel.onclick = () => {
      if (restRefuelCandle(G.run)) { flash('南瓜蜡烛重新点燃'); showRest(); }
    };
  }`;
if (!html.includes(a8)) throw new Error('template rest anchor not found');
html = html.replace(a8, b8);
writeFileSync(WEB, html, 'utf8');
console.log('template：战斗注入 pumpkinExpired + 休息处添火按钮');

// ───────── 6) 遗物数据：改判忠实 ─────────
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const candle = relics.find((r) => r.id === 'relic_pumpkin_candle');
if (candle) {
  candle.note = '忠实：每回合 +1 能量，5 场战斗后熄灭，可在休息处添火重新点燃';
  candle.zh_desc = '每回合开始时获得 1 点能量；5 场战斗后熄灭，可以在休息处添火。';
  candle.hidden = false;
}
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
console.log('遗物数据：南瓜蜡烛改判忠实');
