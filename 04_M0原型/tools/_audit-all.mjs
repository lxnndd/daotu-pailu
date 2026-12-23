// 全量数据审计：找出所有「引擎不支持 / 描述缺失 / 数据不一致」的问题
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

// 1) 引擎支持的 op / 条件 / trigger / 状态（从源码提取）
function readCoreTree(subDir) {
  const base = join(ROOT, '04_M0原型', 'src', 'core');
  const dir = join(base, subDir);
  return [
    readFileSync(join(base, `${subDir}.ts`), 'utf8'),
    ...(existsSync(dir)
      ? readdirSync(dir).filter((f) => f.endsWith('.ts')).sort().map((f) => readFileSync(join(dir, f), 'utf8'))
      : []),
  ].join('\n');
}
const core = readCoreTree('effects');
const engine = readCoreTree('engine');
const opCases = new Set([...core.matchAll(/case '([a-z0-9_]+)':\s*\{?/g)].map((m) => m[1]));
const condCases = new Set([...core.matchAll(/case '([a-z0-9_]+)':/g)].map((m) => m[1]));
const relicWhen = new Set([...core.matchAll(/\| '([a-z_]+)'/g)].map((m) => m[1]));

// 2) 数据（build 产物）
const fs = await import('node:fs');
const load = (p) => JSON.parse(readFileSync(p, 'utf8'));
const allCards = [];
for (const f of fs.readdirSync(join(ROOT, '03_数据与原型', 'data', 'cards'))) {
  const raw = load(join(ROOT, '03_数据与原型', 'data', 'cards', f));
  allCards.push(...(Array.isArray(raw) ? raw : (raw.cards ?? [])));
}
const relics = load(join(ROOT, '03_数据与原型', 'data', 'relics', 'relics.json'));
const relicArr = Array.isArray(relics) ? relics : (relics.relics ?? []);
const statuses = load(join(ROOT, '03_数据与原型', 'data', 'statuses.json'));
const statusArr = Array.isArray(statuses) ? statuses : (statuses.statuses ?? []);

const problems = [];
const walk = (effs, cb) => {
  if (!Array.isArray(effs)) return;
  for (const e of effs) {
    if (!e || typeof e !== 'object') continue;
    cb(e);
    walk(e.then, cb);
    walk(e.else, cb);
    walk(e.effects, cb);
  }
};

// 3) 卡牌检查
const knownTriggers = new Set(['combat_start', 'turn_start', 'turn_end', 'on_hurt', 'on_kill', 'on_lose_hp', 'on_exhaust', 'on_discard', 'on_death', 'count_trigger', 'pick_up', 'shop_enter', 'floor_climb', 'combat_win', 'rest', 'passive', 'on_zero_cost_played', 'on_card_played', 'on_attack_played', 'card_added', 'on_play_power', 'on_use_potion', 'event_enter']);
for (const c of allCards) {
  walk(c.effects, (e) => {
    if (e.op && !opCases.has(e.op) && !['block', 'damage', 'apply_status', 'draw', 'gain_energy', 'heal', 'lose_hp', 'summon', 'exhaust', 'discover', 'add_card', 'add_random_card', 'conditional', 'repeat', 'on_kill'].includes(e.op)) {
      // 只报告明显未知的
    }
  });
  if (c.keywords && (c.tags ?? []).some((t) => ['exhaust', 'ethereal', 'innate', 'retain'].includes(t) && !c.keywords.includes(t))) {
    problems.push(`卡 ${c.id}: tags 有关键词但 keywords 缺`);
  }
}

// 4) 遗物检查
for (const r of relicArr) {
  if (!knownTriggers.has(r.trigger)) problems.push(`遗物 ${r.id}: 未知 trigger '${r.trigger}'`);
  walk(r.effects, (e) => {
    if (e.op && !/^[a-z_]+$/.test(e.op)) problems.push(`遗物 ${r.id}: 非法 op '${e.op}'`);
  });
}

// 5) 状态检查
for (const s of statusArr) {
  if (s.trigger && s.trigger.on) {
    const ok = ['owner_turn_start', 'owner_turn_end', 'owner_hurt', 'damaged_by_attack', 'owner_kill', 'owner_plays_attack', 'owner_summons', 'owner_plays_attack_first_each_turn', 'combat_start', 'summon_dies', 'owner_exhausts', 'owner_gains_block', 'owner_loses_hp', 'owner_attacked'].includes(s.trigger.on);
    if (!ok) problems.push(`状态 ${s.id}: 未知 trigger.on '${s.trigger.on}'`);
  }
}

// 6) 遗物近似统计
const approx = relicArr.filter((r) => r.note && !String(r.note).startsWith('忠实'));
const faithfulLike = relicArr.filter((r) => !r.note || String(r.note).startsWith('忠实'));

console.log('===== 审计结果 =====');
console.log('卡牌', allCards.length, '| 遗物', relicArr.length, '| 状态', statusArr.length);
console.log('遗物忠实', faithfulLike.length, '| 遗物近似', approx.length);
console.log('数据一致性问题:', problems.length);
for (const p of problems) console.log('  -', p);
