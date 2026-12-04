// 状态实现审计：对 rules.mjs 里的每个状态，判断它在引擎里到底有没有消费者。
//
// 判据（按可靠性排序，避免「按状态名 grep 零命中 ⇒ 未实现」这类误判）：
//   ① 有 trigger  → 看它的 trigger.on 是否是引擎真的会派发的时机
//   ② 有 modifier → 看 applies_to 是否被 damage.ts 的 outgoingAmpPct / incomingDamageMul 消费
//   ③ 两者都没有 → 在 src/ 里搜状态名，命中说明引擎手写了分支，零命中才是真死
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const { statuses } = await import('../../03_数据与原型/source/rules.mjs');

// 引擎会派发的时机：所有 triggerStatuses(...) 的第二参数
function collectSrc(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) collectSrc(p, out);
    else if (f.endsWith('.ts')) out.push(p);
  }
  return out;
}
const files = collectSrc(join(ROOT, 'src'));
const src = files.map((f) => readFileSync(f, 'utf8')).join('\n');

const fired = new Set([...src.matchAll(/triggerStatuses\([^,]+,[^,]+,\s*'([^']+)'/g)].map((m) => m[1]));
const consumedModifier = new Set(['outgoing_attack_damage', 'incoming_all_damage']);
const consumed = [src.includes('poison_damage'), src.includes('burn_damage')];

const missingTrigger = [];
const missingModifier = [];
const dead = [];

for (const s of statuses) {
  const inSrc = src.includes(s.id);
  if (s.trigger) {
    // trigger 不派发时，还要看引擎有没有为它手写分支（如 thorns / summon_death_aoe 就是手写的）
    if (!fired.has(s.trigger.on)) {
      (inSrc ? missingTrigger : dead).push(
        `${s.id}（${s.zh}）→ trigger.on='${s.trigger.on}' 引擎从不派发${inSrc ? '（但源码有手写分支）' : '，且源码零引用'}`,
      );
    }
    continue;
  }
  if (s.modifier) {
    const a = s.modifier.applies_to;
    if (!consumedModifier.has(a) && !inSrc) missingModifier.push(`${s.id}（${s.zh}）→ modifier.applies_to='${a}' 无消费者`);
    continue;
  }
  // 没有任何声明式线索：只能靠源码里是否手写分支
  if (!inSrc) dead.push(`${s.id}（${s.zh}）`);
}

console.log(`状态总数 ${statuses.length} · 引擎实际派发的时机：${[...fired].join(' / ')}\n`);
console.log(`【trigger 指向无人派发的时机】${missingTrigger.length}`);
for (const m of missingTrigger) console.log('  ' + m);
console.log(`\n【modifier.applies_to 无消费者】${missingModifier.length}`);
for (const m of missingModifier) console.log('  ' + m);
console.log(`\n【既无 trigger 也无 modifier，且源码零引用】${dead.length}`);
for (const m of dead) console.log('  ' + m);
