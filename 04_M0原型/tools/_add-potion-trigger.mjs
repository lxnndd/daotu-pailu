// 给 RelicWhen 加 on_use_potion（药水触发）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', 'src', 'core', 'effects.ts');
let s = readFileSync(p, 'utf8');
if (s.includes("'on_use_potion'")) {
  console.log('已存在');
} else {
  s = s.replace("  | 'on_play_power'", "  | 'on_use_potion'\n  | 'on_play_power'");
  writeFileSync(p, s, 'utf8');
  console.log('RelicWhen 已加 on_use_potion');
}
