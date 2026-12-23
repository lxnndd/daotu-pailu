#!/usr/bin/env node
// 内容审计：把「数据里声明的东西」和「引擎里真正实现/派发的东西」逐条对一遍。
//
// 为什么需要它：玩家反馈「有些事件和遗物/卡牌的效果玩着不对劲」。
// 卡牌冒烟测试只能保证「打出去不报错」，抓不到：
//   · 遗物声明了一个引擎从不派发的 trigger（= 这件遗物永远不生效）
//   · 事件选项的结果文案为空（= 选了也不知道发生了什么）
//   · 效果 op 拼写与引擎 case 对不上（= 静默失效）
// 本脚本静态扫源码的 case/派发点，再对比数据，输出可疑清单。
//
// 用法：node tools/audit-content.ts [--verbose]

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameData } from '../src/data/loader.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src', 'core');
const VERBOSE = process.argv.includes('--verbose');

const data = loadGameData();
function readModuleTree(baseDir: string, name: string): string {
  const dir = join(baseDir, name);
  return [
    readFileSync(join(baseDir, `${name}.ts`), 'utf8'),
    ...(existsSync(dir)
      ? readdirSync(dir).filter((f) => f.endsWith('.ts')).sort().map((f) => readFileSync(join(dir, f), 'utf8'))
      : []),
  ].join('\n');
}

const effectsSrc = readModuleTree(SRC, 'effects');
const runSrc = readModuleTree(SRC, 'run');
const engineSrc = readModuleTree(SRC, 'engine');
const enemySrc = readFileSync(join(SRC, 'enemyAI.ts'), 'utf8');
const allSrc = [effectsSrc, runSrc, engineSrc, enemySrc].join('\n');

/** 从源码里提取所有 `case 'xxx':` 的 op 名 */
function casesIn(src: string): Set<string> {
  const out = new Set<string>();
  for (const m of src.matchAll(/case\s+'([a-z0-9_]+)'\s*:/g)) out.add(m[1]!);
  return out;
}
const BATTLE_OPS = casesIn(effectsSrc);
const RUN_OPS = casesIn(runSrc);

/** 引擎真正派发过的遗物时机（从 fireRelicTrigger / applyRelicOutOfCombat 的调用点提取） */
const FIRED_TRIGGERS = new Set<string>();
for (const m of allSrc.matchAll(/fireRelicTrigger\([\s\S]*?,\s*'([a-z_]+)'\s*\)/g)) FIRED_TRIGGERS.add(m[1]!);
for (const m of allSrc.matchAll(/applyRelicOutOfCombat\([^,]+,\s*run,\s*'([a-z_]+)'/g)) FIRED_TRIGGERS.add(m[1]!);
// 特判路径：on_death 由 tryRevive 处理；count_trigger 由 fireCountTriggers 处理；
// on_pickup 不代表「等某个时机」，它的效果在 grantRandomRelic() 里拾取时立刻结算。
for (const t of ['on_death', 'count_trigger', 'on_pickup']) FIRED_TRIGGERS.add(t);
// 源码里直接比较 trigger 的时机也算「有处理」（如残破护符的 combat_end 是单独一段逻辑）
for (const m of allSrc.matchAll(/trigger\s*[!=]==?\s*'([a-z_]+)'/g)) FIRED_TRIGGERS.add(m[1]!);

/** 除 switch case 外，源码里也会用 `if (e.op === 'x')` 处理（如拾取型遗物） */
const INLINE_OPS = new Set<string>();
for (const m of allSrc.matchAll(/e\.op\s*===\s*'([a-z0-9_]+)'/g)) INLINE_OPS.add(m[1]!);

const problems: string[] = [];
const notes: string[] = [];

/** 递归收集效果里的 op（含 conditional / repeat / scale 的子效果） */
function collectOps(effects: any[] | undefined, into: Set<string>): void {
  for (const e of effects ?? []) {
    if (!e || typeof e !== 'object') continue;
    if (typeof e.op === 'string') into.add(e.op);
    if (Array.isArray(e.effects)) collectOps(e.effects, into);
    if (Array.isArray(e.then)) collectOps(e.then, into);
    if (Array.isArray(e.else)) collectOps(e.else, into);
  }
}

// ── 1. 遗物 ──
console.log('=== 遗物审计 ===');
for (const r of data.relics.values()) {
  const trig = (r as any).trigger;
  if (trig && !FIRED_TRIGGERS.has(trig)) {
    problems.push(`遗物「${(r as any).zh}」(${r.id}) 的 trigger='${trig}' 在引擎里**从未派发** → 这件遗物永远不会生效`);
  }
  const ops = new Set<string>();
  collectOps((r as any).effects, ops);
  for (const op of ops) {
    if (!BATTLE_OPS.has(op) && !RUN_OPS.has(op) && !INLINE_OPS.has(op)) {
      problems.push(`遗物「${(r as any).zh}」(${r.id}) 的效果 op='${op}' 在引擎里找不到对应 case`);
    }
  }
  const cond = (r as any).condition;
  if (cond?.type && !/enemy_is_elite|turn_number_at_most/.test(cond.type)) {
    problems.push(`遗物「${(r as any).zh}」(${r.id}) 的 condition.type='${cond.type}' 引擎未实现（relicConditionOk 会直接放行，等于无条件生效）`);
  }
  if (VERBOSE) notes.push(`  遗物 ${r.id}: trigger=${trig ?? '(无)'} ops=[${[...ops].join(',')}]`);
}

// ── 2. 事件 ──
console.log('=== 事件审计 ===');
const events = (data.events ?? []) as any[];
for (const ev of events) {
  if (!ev.options?.length) { problems.push(`事件「${ev.zh}」(${ev.id}) 没有任何选项`); continue; }
  for (const o of ev.options) {
    const ops = new Set<string>();
    collectOps(o.effects, ops);
    collectOps(o.failEffects, ops);
    for (const op of ops) {
      if (!RUN_OPS.has(op) && !BATTLE_OPS.has(op) && !INLINE_OPS.has(op)) {
        problems.push(`事件「${ev.zh}」选项「${o.zh}」的效果 op='${op}' 引擎里没有 case`);
      }
    }
    if (!o.zh_result || !String(o.zh_result).trim()) {
      problems.push(`事件「${ev.zh}」选项「${o.zh}」缺少结果文案（玩家选完看不到发生了什么）`);
    }
    if (o.chance !== undefined && (!o.failEffects || !o.failEffects.length) && o.effects?.length) {
      notes.push(`  事件「${ev.zh}」选项「${o.zh}」有 ${Math.round(o.chance * 100)}% 成功率但没有 failEffects（失败时什么都不发生）`);
    }
  }
}

// ── 3. 卡牌（静态部分；运行时冒烟由 allCards.smoke 负责）──
console.log('=== 卡牌审计 ===');
const KNOWN_CARD_SPECIAL_OPS = new Set<string>(); // 卡牌 op 全部走 effects.ts 的 case 或由 tracker 记录
for (const c of data.cards.values()) {
  if ((c as any).type === 'curse' || (c as any).type === 'status') continue;
  // 随从牌的效果由 atk/hp 字段驱动（打出即召唤），effects 为空是正常的
  if ((c as any).type === 'minion') continue;
  const nm = (data.i18n[(c as any).name_key] ?? (c as any).zh ?? c.id) as string;
  const ops = new Set<string>();
  collectOps((c as any).effects, ops);
  if (!ops.size && !(c as any).unplayable) {
    problems.push(`卡牌「${nm}」(${c.id}) 没有任何效果（打出后什么都不发生）`);
  }
  for (const op of ops) {
    if (!BATTLE_OPS.has(op) && !RUN_OPS.has(op) && !INLINE_OPS.has(op)) {
      notes.push(`  卡牌「${nm}」(${c.id}) 的 op='${op}' 不在 switch case 里（可能由 if/else 分支处理，需人工确认）`);
    }
  }
}

// ── 4. 汇总 ──
console.log(`\n引擎已派发的遗物时机：${[...FIRED_TRIGGERS].sort().join(' · ')}`);
console.log(`引擎战斗效果 op 数：${BATTLE_OPS.size} · 局外效果 op 数：${RUN_OPS.size}`);
console.log(`\n=== 可疑项 ${problems.length} 条 ===`);
for (const p of problems) console.log('  ⚠ ' + p);
if (VERBOSE && notes.length) {
  console.log(`\n=== 提示 ${notes.length} 条 ===`);
  for (const n of notes) console.log(n);
}
if (!problems.length) console.log('  ✅ 未发现「声明了但引擎没有」的项');
