// v81d：卡牌 zh_desc 透传 + build-data 优先使用 + 大奖描述
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const IMP = `${ROOT}/04_M0原型/tools/_import-neutral-sts2.mjs`;
const BD = `${ROOT}/03_数据与原型/tools/build-data.mjs`;

// 1) import 透传 zh_desc / upgrade.zh_desc
let imp = readFileSync(IMP, 'utf8');
if (!imp.includes('c.zh_desc')) {
  imp = imp.replace(
    "  if (c.note) extra.push(`    note: ${JSON.stringify(c.note)},`);",
    "  if (c.note) extra.push(`    note: ${JSON.stringify(c.note)},`);\n  if (c.zh_desc) extra.push(`    zh_desc: ${JSON.stringify(c.zh_desc)},`);",
  );
  imp = imp.replace(
    "      ...(up.keywords ? { keywords: up.keywords } : {}),",
    "      ...(up.keywords ? { keywords: up.keywords } : {}),\n      ...(up.zh_desc ? { zh_desc: up.zh_desc } : {}),",
  );
  writeFileSync(IMP, imp, 'utf8');
  console.log('import 脚本：透传 zh_desc');
}

// 2) build-data：卡牌描述优先 zh_desc
let bd = readFileSync(BD, 'utf8');
if (!bd.includes('c.zh_desc && c.zh_desc !== c.zh')) {
  bd = bd.replace("  zh[`card.${c.id}.desc`] = buildDesc(c, 'zh');", "  zh[`card.${c.id}.desc`] = (c.zh_desc && c.zh_desc !== c.zh) ? c.zh_desc : buildDesc(c, 'zh');");
  writeFileSync(BD, bd, 'utf8');
  console.log('build-data：卡牌描述优先 zh_desc');
}
// 3) add_random_card 描述（0 费/无色）
if (!bd.includes("class_filter === 'neutral'")) {
  const oldCase = "    case 'add_random_card':";
  const idx = bd.indexOf(oldCase);
  if (idx >= 0) {
    const seg = bd.slice(idx, idx + 500);
    if (seg.includes('获得 ${e.count} 张随机')) {
      bd = bd.replace(seg.match(/[^\n]*获得 \$\{e\.count\} 张随机[^\n]*\n/)[0],
        "      const what = e.class_filter === 'neutral' ? '无色牌' : e.cost_max === 0 ? '0 费牌' : (e.rarity === 'rare' ? '稀有牌' : '牌');\n      return zh ? `获得 ${e.count} 张随机${what}` : `Add ${e.count} random ${what} to your hand.`;\n");
      writeFileSync(BD, bd, 'utf8');
      console.log('build-data：add_random_card 描述含 0 费/无色');
    } else console.log('add_random_card 描述段未匹配');
  }
}
