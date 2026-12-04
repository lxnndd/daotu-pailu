// v54：先古遗物过滤 —— 商店池/补货排除先古；addRelic 默认拒绝先古（只有先古三选一 force 放行）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'src', 'core', 'run.ts');
let s = readFileSync(p, 'utf8');

// 1) addRelic：hidden 或 ancient 默认拒绝
const a1 = `function addRelic(data: GameData, run: RunState, rng: Rng, relic: RelicDef, opts?: { force?: boolean }): void {
  // 近似遗物/？？？假遗物：默认从所有途径屏蔽；只有明确 force 的途径（事件「商人？？？」）才能给
  if (relic.hidden && !opts?.force) {
    run.log.push(\`遗物「\${relic.zh}」暂未开放（待核对）\`);
    return;
  }`;
const b1 = `function addRelic(data: GameData, run: RunState, rng: Rng, relic: RelicDef, opts?: { force?: boolean }): void {
  // 近似遗物/？？？假遗物：默认从所有途径屏蔽；先古遗物只允许「先古遗物三选一」force 发放
  if (relic.hidden && !opts?.force) {
    run.log.push(\`遗物「\${relic.zh}」暂未开放（待核对）\`);
    return;
  }
  if (relic.ancient_group && !opts?.force) {
    run.log.push(\`先古遗物「\${relic.zh}」只能通过先古三选一获得\`);
    return;
  }`;
if (!s.includes(a1)) throw new Error('addRelic anchor not found');
s = s.replace(a1, b1);

// 2) 商店池
const a2 = `    (r) => r.rarity !== 'starter' && !run.relics.includes(r.id) && !r.hidden,
  );`;
const b2 = `    (r) => r.rarity !== 'starter' && !run.relics.includes(r.id) && !r.hidden && !r.ancient_group,
  );`;
if (!s.includes(a2)) throw new Error('shop pool anchor not found');
s = s.replace(a2, b2);

// 3) 商店补货池
const a3 = `      (r) => r.rarity !== 'starter' && !r.hidden && !run.relics.includes(r.id) && !run.shop.some((s) => s.kind === 'relic' && s.id === r.id && !s.sold),`;
const b3 = `      (r) => r.rarity !== 'starter' && !r.hidden && !r.ancient_group && !run.relics.includes(r.id) && !run.shop.some((s) => s.kind === 'relic' && s.id === r.id && !s.sold),`;
if (!s.includes(a3)) throw new Error('restock pool anchor not found');
s = s.replace(a3, b3);

writeFileSync(p, s, 'utf8');
console.log('先古过滤已接入 run.ts');
