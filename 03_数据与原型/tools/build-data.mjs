#!/usr/bin/env node
// 数据构建脚本：把 source/*.mjs（紧凑源表）编译为 data/*.json（规范数据）+ i18n/*.json + 卡牌总表.md
// 用法：node tools/build-data.mjs
//
// 设计原则（见 00_数据规范.md §5）：
//   卡牌描述文本「从 effects 反推生成」，彻底消灭"数值改了但描述没改"的事故。
//   源表里可用 zh_desc / en_desc 显式覆盖（复杂效果用）。

import { mkdirSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { swordCards } from '../source/cards.sword.mjs';
import { neutralCards, statusCards } from '../source/cards.neutral.mjs';
import { specialCards } from '../source/cards.special.mjs';
import { talismanCards } from '../source/cards.talisman.mjs';
import { alchemyCards } from '../source/cards.alchemy.mjs';
import { bodyCards } from '../source/cards.body.mjs';
import { demonCards } from '../source/cards.demon.mjs';
import { mechCards } from '../source/cards.mech.mjs';
import { summons, relics, enemies, encounters } from '../source/entities.mjs';
import { enemiesAct2, encountersAct2 } from '../source/enemies.act2.mjs';
import { enemiesAct3, encountersAct3 } from '../source/enemies.act3.mjs';
import { sts2Events as sts2AllEvents } from '../source/events.sts2.mjs';
// ★ v51：事件整体替换为《杀戮尖塔 2》事件集（source/events.sts2.mjs）。
// ★ v187：自制的 source/events.mjs 已删除，事件池只保留官方事件。
// ★ v54：「先古事件」从普通事件池移除 —— 先古遗物改由 Boss 后的「先古遗物三选一」按层池发放，
//   避免同一件先古遗物在随机事件里被重复获得。
const events = sts2AllEvents.filter((e) => !/_ancient$/.test(e.id));
const newEvents = events;
import { statuses, keywords, balance } from '../source/rules.mjs';
import { potions } from '../source/potions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const I18N = join(ROOT, 'i18n');

// ─────────────── 种族随从卡（v198）：source/races/*.mjs 自动发现 ───────────────
// 每个种族一个文件，default export { race, cards, summons }；新增种族只要放文件，不用改这里。
// 卡对象与召唤物模板由 build-data 校验「id 一致 / 数值一致 / race 一致」。
const RACES_DIR = join(ROOT, 'source', 'races');
const raceFiles = existsSync(RACES_DIR) ? readdirSync(RACES_DIR).filter((f) => f.endsWith('.mjs')).sort() : [];
const raceDefs = [];
for (const f of raceFiles) {
  const mod = await import(pathToFileURL(join(RACES_DIR, f)).href);
  const def = mod.default;
  if (!def || !def.race || !Array.isArray(def.cards)) {
    throw new Error(`种族文件 ${f} 必须 default export { race, cards, summons }`);
  }
  for (const c of def.cards) c.race ??= def.race;
  for (const su of def.summons ?? []) su.race ??= def.race;
  raceDefs.push(def);
}
const raceCards = raceDefs.flatMap((d) => d.cards);
const raceSummons = raceDefs.flatMap((d) => d.summons ?? []);
const allSummons = [...summons, ...raceSummons];

// ─────────────── 查表 ───────────────
const statusById = new Map(statuses.map((s) => [s.id, s]));
const summonById = new Map(allSummons.map((s) => [s.id, s]));
const cardById = new Map();
const keywordById = new Map(keywords.map((k) => [k.id, k]));

import { createDescribers } from "./build-data/describe.mjs";
import { validateGameData } from "./build-data/validate.mjs";
import { writeCatalogMarkdown } from "./build-data/markdown.mjs";

const ctx = {
  ROOT, statusById, summonById, cardById, keywordById, enemyById: new Map(),
  raceDefs, balance, swordCards, talismanCards, alchemyCards, bodyCards, demonCards,
  neutralCards, statusCards, mechCards, raceCards, specialCards,
  enemies, enemiesAct2, enemiesAct3, encounters, encountersAct2, encountersAct3,
  events, potions, relics,
};
const { moveEffectsText, moveDesc, buildDesc, relicDesc } = createDescribers(ctx);
ctx.buildDesc = buildDesc;

const { allCards, allEnemies, encounterActs, curseEvents, randomEvents, nonNumericEvents, classOf } = validateGameData(ctx);

// ─────────────── 输出 ───────────────
if (existsSync(DATA)) rmSync(DATA, { recursive: true, force: true });
if (existsSync(I18N)) rmSync(I18N, { recursive: true, force: true });
for (const d of ['cards', 'summons', 'relics', 'enemies', 'events', 'schema', 'potions']) mkdirSync(join(DATA, d), { recursive: true });
mkdirSync(I18N, { recursive: true });

const writeJson = (p, obj) => writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');

const normalize = (c) => {
  const out = {
    id: c.id, name_key: `card.${c.id}.name`, desc_key: `card.${c.id}.desc`,
    class: classOf(c),
    type: c.type, rarity: c.rarity, cost: c.cost, target: c.target,
    effects: c.effects,
  };
  if (c.keywords) out.keywords = c.keywords;
  if (c.tags) out.tags = c.tags;
  if (c.race) out.race = c.race;
  if (c.overload) out.overload = c.overload;
  if (c.type === 'minion') { out.atk = c.atk; out.hp = c.hp; }
  if (c.unplayable) out.unplayable = true;
  if (c.flags) out.flags = c.flags;
  if (c.play_condition) out.play_condition = c.play_condition;
  if (c.upgrade) out.upgrade = c.upgrade;
  out.art = `cards/${c.id}.webp`;
  return out;
};

const byRarity = (cls, r) => allCards.filter((c) => classOf(c) === cls && c.rarity === r);
const groups = {
  'starter': allCards.filter((c) => c.rarity === 'basic'),
  'sword_common': byRarity('sword', 'common'),
  'sword_uncommon': byRarity('sword', 'uncommon'),
  'sword_rare': byRarity('sword', 'rare'),
  'talisman_common': byRarity('talisman', 'common'),
  'talisman_uncommon': byRarity('talisman', 'uncommon'),
  'talisman_rare': byRarity('talisman', 'rare'),
  'alchemy_common': byRarity('alchemy', 'common'),
  'alchemy_uncommon': byRarity('alchemy', 'uncommon'),
  'alchemy_rare': byRarity('alchemy', 'rare'),
  'body_common': byRarity('body', 'common'),
  'body_uncommon': byRarity('body', 'uncommon'),
  'body_rare': byRarity('body', 'rare'),
  'demon_common': byRarity('demon', 'common'),
  'demon_uncommon': byRarity('demon', 'uncommon'),
  'demon_rare': byRarity('demon', 'rare'),
  // 中立桶只放真正的 neutral 职业卡；随从牌自成 'minion' 桶（它们是独立牌库，不能混进中立）。
  'neutral': byRarity('neutral', 'common').concat(byRarity('neutral', 'uncommon'), byRarity('neutral', 'rare')),
  'minion': [...mechCards, ...raceCards].filter((c) => c.rarity !== 'basic'),
  'status': statusCards,
  // 特殊牌（先古牌 / 遗物专属衍生牌）：不进任何奖励池，只由遗物直接加入牌组或手牌
  'special': specialCards.filter((c) => c.rarity === 'special'),
};
for (const [name, list] of Object.entries(groups)) {
  writeJson(join(DATA, 'cards', `${name}.json`), list.map(normalize));
}

writeJson(join(DATA, 'summons', 'summons.json'), allSummons);
// 遗物：note 不是「忠实」开头的条目（= 近似/待核对）暂时从所有获取途径屏蔽（hidden:true），明天逐件核对后再放开。
// 取消屏蔽只改这一行：把 hidden 恒为 false 即可。
const relicOut = relics.map((r) => ({ ...r, hidden: !!(r.note && !/^忠实/.test(String(r.note))) || /_fake$/.test(r.id) }));
writeJson(join(DATA, 'relics', 'relics.json'), relicOut);
writeJson(join(DATA, 'enemies', 'act1.json'), { enemies, encounters: encounters.act1 });
writeJson(join(DATA, 'enemies', 'act2.json'), { enemies: enemiesAct2, encounters: encountersAct2 });
writeJson(join(DATA, 'enemies', 'act3.json'), { enemies: enemiesAct3, encounters: encountersAct3 });
writeJson(join(DATA, 'events', 'events.json'), {
  events,
  summary: {
    total: events.length,
    added: newEvents.length,
    by_act: { 1: events.filter((e) => e.act === 1).length, 2: events.filter((e) => e.act === 2).length, 3: events.filter((e) => e.act === 3).length },
    events_with_curse: curseEvents.length,
    events_with_random_outcome: randomEvents.length,
  },
});
writeJson(join(DATA, 'potions', 'potions.json'), potions);
writeJson(join(DATA, 'statuses.json'), statuses);
writeJson(join(DATA, 'keywords.json'), keywords);
writeJson(join(DATA, 'balance.json'), balance);

// i18n
const zh = {}, en = {};
for (const c of allCards) {
  zh[`card.${c.id}.name`] = c.zh;
  en[`card.${c.id}.name`] = c.en;
  zh[`card.${c.id}.desc`] = (typeof c.zh_desc === 'string' && c.zh_desc !== c.zh) ? c.zh_desc : buildDesc(c, 'zh');
  en[`card.${c.id}.desc`] = buildDesc(c, 'en');
  // 升级版描述（升级改变效果、费用或关键词时）
  if (c.upgrade) {
    const merged = { ...c, ...c.upgrade, keywords: c.upgrade.keywords ?? c.keywords };
    if (JSON.stringify(merged.effects) !== JSON.stringify(c.effects)
      || merged.cost !== c.cost
      || JSON.stringify(merged.keywords ?? []) !== JSON.stringify(c.keywords ?? [])) {
      zh[`card.${c.id}.desc_upgraded`] = buildDesc(merged, 'zh');
      en[`card.${c.id}.desc_upgraded`] = buildDesc(merged, 'en');
    }
  }
}
for (const k of keywords) {
  zh[`kw.${k.id}.name`] = k.zh; en[`kw.${k.id}.name`] = k.en;
  zh[`kw.${k.id}.desc`] = k.zh_desc; en[`kw.${k.id}.desc`] = k.en_desc;
}
for (const s of statuses) {
  zh[`status.${s.id}.name`] = s.zh; en[`status.${s.id}.name`] = s.en;
  zh[`status.${s.id}.desc`] = s.zh_desc; en[`status.${s.id}.desc`] = s.en_desc;
}
for (const u of allSummons) {
  zh[`summon.${u.id}.name`] = u.zh; en[`summon.${u.id}.name`] = u.en;
  zh[`summon.${u.id}.desc`] = u.zh_desc; en[`summon.${u.id}.desc`] = u.en_desc;
}
for (const p of potions) {
  zh[`potion.${p.id}.name`] = p.zh; en[`potion.${p.id}.name`] = p.en;
  zh[`potion.${p.id}.desc`] = buildDesc(p, 'zh'); en[`potion.${p.id}.desc`] = buildDesc(p, 'en');
}

for (const r of relics) {
  zh[`relic.${r.id}.name`] = r.zh; en[`relic.${r.id}.name`] = r.en;
  // 描述兜底：zh_desc 缺失或只有名字（=== zh）时按 trigger + effects 自动生成
  const descZh = r.zh_desc && r.zh_desc !== r.zh ? r.zh_desc : relicDesc(r, 'zh');
  const descEn = r.en_desc && r.en_desc !== r.en ? r.en_desc : relicDesc(r, 'en');
  zh[`relic.${r.id}.desc`] = descZh; en[`relic.${r.id}.desc`] = descEn;
}

// 遗物大全 / 获得遗物弹窗直接读 data.relics 的 zh_desc，所以把兜底描述一并写回 relics.json
writeJson(join(DATA, 'relics', 'relics.json'), relics.map((r) => ({
  ...r,
  zh_desc: zh[`relic.${r.id}.desc`] ?? r.zh_desc,
  en_desc: en[`relic.${r.id}.desc`] ?? r.en_desc,
  hidden: !!(r.note && !/^忠实/.test(String(r.note))) || /_fake$/.test(r.id),
})));

for (const e of allEnemies) {
  zh[`enemy.${e.id}.name`] = e.zh; en[`enemy.${e.id}.name`] = e.en;
  for (const m of e.moves) {
    zh[`enemy.${e.id}.move.${m.id}`] = m.zh; en[`enemy.${e.id}.move.${m.id}`] = m.en;
    // 招式说明：与玩家卡牌描述同源，避免两套说法
    zh[`enemy.${e.id}.move.${m.id}.desc`] = moveDesc(m, 'zh');
    en[`enemy.${e.id}.move.${m.id}.desc`] = moveDesc(m, 'en');
    zh[`enemy.${e.id}.move.${m.id}.fx`] = moveEffectsText(m, 'zh');
    en[`enemy.${e.id}.move.${m.id}.fx`] = moveEffectsText(m, 'en');
  }
}
for (const ev of events) {
  zh[`event.${ev.id}.title`] = ev.zh; en[`event.${ev.id}.title`] = ev.en;
  zh[`event.${ev.id}.text`] = ev.zh_text; en[`event.${ev.id}.text`] = ev.en_text;
  for (const opt of ev.options) {
    zh[`event.${ev.id}.opt.${opt.id}`] = opt.zh; en[`event.${ev.id}.opt.${opt.id}`] = opt.en;
    zh[`event.${ev.id}.opt.${opt.id}.result`] = opt.zh_result; en[`event.${ev.id}.opt.${opt.id}.result`] = opt.en_result;
  }
}
writeJson(join(I18N, 'zh-CN.json'), zh);
writeJson(join(I18N, 'en.json'), en);

writeCatalogMarkdown({
  ROOT, allCards, allSummons, potions, relics, enemies, enemiesAct2, enemiesAct3,
  events, curseEvents, randomEvents, groups, swordCards, talismanCards, alchemyCards,
  bodyCards, demonCards, neutralCards, statusCards, keywordById, statusById, buildDesc,
});

// ─────────────── 报告 ───────────────
const countEnc = (enc) => Object.values(enc).reduce((a, l) => a + (Array.isArray(l) ? l.length : 1), 0);
const encounterCount = encounterActs.reduce((a, [, enc]) => a + countEnc(enc), 0);
console.log('✅ 数据构建成功');
console.log(`   卡牌 ${allCards.length} 张（剑修 ${swordCards.length} / 符修 ${talismanCards.length} / 丹修 ${alchemyCards.length} / 体修 ${bodyCards.length} / 魔修 ${demonCards.length} / 中立 ${neutralCards.length} / 状态与诅咒 ${statusCards.length}）`);
console.log(`   召唤物 ${allSummons.length} · 遗物 ${relics.length} · 药水 ${potions.length} · 状态 ${statuses.length} · 关键词 ${keywords.length}`);
console.log(`   敌人 ${allEnemies.length} 种：第一层 ${enemies.length} · 第二层 ${enemiesAct2.length} · 第三层 ${enemiesAct3.length}`);
console.log(`   编队 ${encounterCount} 组：act1 ${countEnc(encounters.act1)} · act2 ${countEnc(encountersAct2)} · act3 ${countEnc(encountersAct3)}`);
console.log(`   事件 ${events.length} 个（第一层 ${events.filter((e) => e.act === 1).length} / 第二层 ${events.filter((e) => e.act === 2).length} / 第三层 ${events.filter((e) => e.act === 3).length}）`);
console.log(`     ├─ 涉及诅咒 ${curseEvents.length} 个（要求 ≥8）· 含随机结果 ${randomEvents.length} 个（要求 ≥3）· 非数值收益覆盖 ${nonNumericEvents.length}/${events.length}`);
console.log(`     ├─ 敌人行为：循环 ${allEnemies.filter((e) => e.behavior.type === 'loop').length} · 权重随机 ${allEnemies.filter((e) => e.behavior.type === 'weighted').length} · 阶段触发 ${allEnemies.filter((e) => e.behavior.type === 'conditional').length}（含 Boss 阶段机制 ${allEnemies.filter((e) => e.kind === 'boss' && e.behavior.type === 'conditional').length}）`);
console.log(`   i18n：zh-CN ${Object.keys(zh).length} 条 / en ${Object.keys(en).length} 条`);
console.log(`   输出：data/enemies/act1.json · act2.json · act3.json · data/events/events.json · i18n/ · 卡牌总表.md`);
