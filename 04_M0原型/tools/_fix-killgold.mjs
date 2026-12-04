// 修：kill_gold 在 executeOne 里显式 no-op（由 playCard 击杀段消费，避免 smoke 报未实现）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'src', 'core', 'effects.ts');
let s = readFileSync(p, 'utf8');
const anchor = `    case 'search_rare_from_draw': {`;
const add = `    case 'kill_gold': {
      // 贪婪之手：数据标记 —— 只有「本次打出造成击杀」时才由 playCard 的击杀段结算金币，
      // 这里显式 no-op（让 smoke 测试知道该原语已实现，而不是漏实现）。
      break;
    }
    case 'search_rare_from_draw': {`;
if (s.includes("case 'kill_gold'")) {
  console.log('已存在 kill_gold case');
} else {
  if (!s.includes(anchor)) throw new Error('anchor not found');
  s = s.replace(anchor, add);
  writeFileSync(p, s, 'utf8');
  console.log('effects：kill_gold no-op case 已加');
}
