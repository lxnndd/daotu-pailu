// v84c：CRLF-safe 固化敌人 HP/伤害（只改 enemies 段）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/03_数据与原型/source`;
const HP_MUL = { normal: 0.55, elite: 0.35, boss: 0.25 };
const DMG_MUL = { normal: 0.35, elite: 0.2, boss: 0.15 };
const targets = [
  { file: `${SRC}/entities.mjs`, start: 'export const enemies = [' },
  { file: `${SRC}/enemies.act2.mjs`, start: 'export const enemiesAct2 = [' },
  { file: `${SRC}/enemies.act3.mjs`, start: 'export const enemiesAct3 = [' },
];
for (const t of targets) {
  let s = readFileSync(t.file, 'utf8');
  const i = s.indexOf(t.start);
  if (i < 0) throw new Error('start not found ' + t.file);
  const end = s.indexOf('];', i);
  if (end < 0) throw new Error('end not found ' + t.file);
  const seg = s.slice(i, end);
  let count = 0;
  let dmg = 0;
  const segNew = seg.replace(/\r?\n  \{\r?\n    id: '([^']+)',([\s\S]*?)\r?\n  \},/g, (m, id, body) => {
    const kindMatch = body.match(/kind: '(normal|elite|boss)'/);
    const kind = kindMatch ? kindMatch[1] : 'normal';
    let nb = body;
    nb = nb.replace(/hp: \[(\d+),\s*(\d+)\]/g, (mm, a, b) => {
      const mul = 1 + HP_MUL[kind];
      return `hp: [${Math.round(Number(a) * mul)}, ${Math.round(Number(b) * mul)}]`;
    });
    nb = nb.replace(/damage: (\d+)/g, (mm, a) => {
      dmg++;
      return `damage: ${Math.max(1, Math.round(Number(a) * (1 + DMG_MUL[kind])))}`;
    });
    count++;
    const nl = m.includes('\r\n') ? '\r\n' : '\n';
    return `${nl}  {${nl}    id: '${id}',${nb}${nl}  },`;
  });
  writeFileSync(t.file, s.slice(0, i) + segNew + s.slice(end), 'utf8');
  console.log(`${t.file.split('/').pop()}: 敌人 ${count} 个，伤害字段 ${dmg} 处`);
}
