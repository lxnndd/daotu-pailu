// v76 数据管线：遗物实体增加 rarity_key / pool（官方品质与池），供掉落逻辑与 UI 使用
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const SRC = `${ROOT}/04_M0原型/src/core`;
const IMP = `${ROOT}/04_M0原型/tools/_import-relics-sts2.mjs`;

// 1) types.ts
let types = readFileSync(`${SRC}/types.ts`, 'utf8');
if (!types.includes('rarity_key?: string')) {
  types = types.replace(
    'export interface RelicDef {\n  id: string;\n  zh: string;\n  en: string;\n  rarity: string;',
    'export interface RelicDef {\n  id: string;\n  zh: string;\n  en: string;\n  rarity: string;\n  /** v76：官方品质（common/uncommon/rare/shop/event/starter/ancient/special） */\n  rarity_key?: string;\n  /** v76：获取池（shared=普通随机池 6:3:1 / shop / event / starter / ancient / special） */\n  pool?: string;',
  );
  writeFileSync(`${SRC}/types.ts`, types, 'utf8');
  console.log('types：RelicDef 加 rarity_key/pool');
}

// 2) import 脚本
let imp = readFileSync(IMP, 'utf8');
if (!imp.includes('rarity_key')) {
  imp = imp.replace(
    "    id: '${r.id}', zh: ${JSON.stringify(r.zh)}, en: ${JSON.stringify(r.en)}, rarity: 'relic',",
    "    id: '${r.id}', zh: ${JSON.stringify(r.zh)}, en: ${JSON.stringify(r.en)}, rarity: 'relic',\n    rarity_key: ${JSON.stringify(r.rarity_key ?? 'special')}, pool: ${JSON.stringify(r.pool ?? 'shared')},",
  );
  imp = imp.replace(
    "    id: '${st.id}', zh: ${JSON.stringify(st.zh)}, en: ${JSON.stringify(st.en)}, rarity: 'starter',",
    "    id: '${st.id}', zh: ${JSON.stringify(st.zh)}, en: ${JSON.stringify(st.en)}, rarity: 'starter',\n    rarity_key: 'starter', pool: 'starter',",
  );
  writeFileSync(IMP, imp, 'utf8');
  console.log('import 脚本：透传 rarity_key/pool');
}
