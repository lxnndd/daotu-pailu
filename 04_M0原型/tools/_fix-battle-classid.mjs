// 修：BattleState 增加 classId（飞溅「其他职业」过滤需要），并在 createBattle 赋值
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SRC = join(ROOT, 'src', 'core');

let types = readFileSync(join(SRC, 'types.ts'), 'utf8');
const t1 = `  seed: number;`;
const t2 = `  seed: number;
  /** 本场职业（飞溅「其他职业」过滤等需要） */
  classId?: string;`;
if (!types.includes("classId?: string")) {
  if (!types.includes(t1)) throw new Error('types seed anchor not found');
  types = types.replace(t1, t2);
  writeFileSync(join(SRC, 'types.ts'), types, 'utf8');
  console.log('types：BattleState.classId');
}

let st = readFileSync(join(SRC, 'state.ts'), 'utf8');
const s1 = `  seed: opts.seed,`;
const s2 = `  seed: opts.seed,
  classId: opts.classId,`;
if (st.includes(s1) && !st.includes('classId: opts.classId')) {
  st = st.replace(s1, s2);
  writeFileSync(join(SRC, 'state.ts'), st, 'utf8');
  console.log('state：createBattle 写入 classId');
}

let eff = readFileSync(join(SRC, 'effects.ts'), 'utf8');
const e1 = `        && (e.class_filter !== 'other' || (c.class !== 'neutral' && c.class !== 'minion')));`;
const e2 = `        && (e.class_filter !== 'other' || (c.class !== 'neutral' && c.class !== 'minion' && c.class !== state.classId)));`;
if (!eff.includes(e1)) throw new Error('discover other anchor not found');
eff = eff.replace(e1, e2);
writeFileSync(join(SRC, 'effects.ts'), eff, 'utf8');
console.log('effects：飞溅 other = 排除本职业');
