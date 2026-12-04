// 补测试 import：drawCards
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'tests', 'relicFaithful.test.ts');
let s = readFileSync(p, 'utf8');
const a = "import { createBattle, makeCard, getStatus } from '../src/core/state.ts';";
const b = "import { createBattle, makeCard, getStatus, drawCards } from '../src/core/state.ts';";
if (!s.includes(a)) { console.log('anchor not found'); process.exit(1); }
s = s.replace(a, b);
writeFileSync(p, s, 'utf8');
console.log('import patched');
