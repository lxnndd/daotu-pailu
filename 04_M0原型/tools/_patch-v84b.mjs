// v84b：只在敌人数组区间内固化 HP/伤害倍率（避免误伤遗物/随从等其他对象）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/03_数据与原型/source`;
const HP_MUL = { normal: 0.55, elite: 0.35, boss: 0.25 };
const DMG_MUL = { normal: 0.35, elite: 0.2, boss: 0.15 };

const targets = [
  { file: `${SRC}/entities.mjs`, start: 'export const enemies = [', endToken: '];' },
  { file: `${SRC}/enemies.act2.mjs`, start: 'export const enemiesAct2 = [', endToken: '];' },
  { file: `${SRC}/enemies.act3.mjs`, start: 'export const enemiesAct3 = [', endToken: '];' },
];

for (const t of targets) {
  let s = readFileSync(t.file, 'utf8');
  const start = s.indexOf(t.start);
  if (start < 0) throw new Error(`enemies 段未找到: ${t.file}`);
  const end = s.indexOf(t.endToken, start);
  if (end < 0) throw new Error(`enemies 段结束未找到: ${t.file}`);
  const header = s.slice(0, start + t.start.length);
  const seg = s.slice(start + t.start.length, end);
  let count = 0;
  let dmg = 0;
  const newSeg = seg.replace(/\n  \{\n    id: '([^']+)',([\s\S]*?)\n  \},/g, (m, id, body) => {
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
    return `\n  {\n    id: '${id}',${nb}\n  },`;
  });
  writeFileSync(t.file, header + newSeg + s.slice(end), 'utf8');
  console.log(`${t.file.split('/').pop()}: 敌人 ${count} 个，伤害字段 ${dmg} 处`);
}
