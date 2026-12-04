// 内容清点：找出最薄的板块，为「内容扩充」定优先级。
// 用法：node tools/content-report.ts
import { loadGameData } from '../src/data/loader.ts';

const d = loadGameData();
const tally = (arr: string[]) => {
  const m = new Map<string, number>();
  for (const k of arr) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ');
};

console.log('=== 总览 ===');
console.log(`卡牌 ${d.cards.size} · 遗物 ${d.relics.size} · 敌人 ${d.enemies.size} · 药水 ${d.potions.size} · 状态 ${d.statuses.size} · 关键词 ${d.keywords.size} · 召唤物 ${d.summons.size}`);
console.log(`事件 ${(d.events as unknown[]).length} · 编队 ${d.encounters.size}`);
console.log(`遗物/卡牌 比 = ${(d.relics.size / d.cards.size).toFixed(3)}（《杀戮尖塔》约 0.53）`);

const cards = [...d.cards.values()];
console.log('\n=== 卡牌 ===');
console.log('职业   ' + tally(cards.map((c) => String(c.class))));
console.log('稀有度 ' + tally(cards.map((c) => String(c.rarity))));
console.log('类型   ' + tally(cards.map((c) => String(c.type))));

const relics = [...d.relics.values()];
console.log('\n=== 遗物 ===');
console.log('稀有度 ' + tally(relics.map((r) => String(r.rarity))));
console.log('触发   ' + tally(relics.map((r) => String(r.trigger))));

const enemies = [...d.enemies.values()];
console.log('\n=== 敌人 ===');
console.log('类型   ' + tally(enemies.map((e) => String(e.kind))));
console.log('编队   ' + [...d.encounters.entries()].map(([a, v]) => {
  const e = v as { easy?: string[]; normal?: string[]; hard?: string[]; elite?: string[]; boss?: string[] };
  return `act${a}=${(e.easy?.length ?? 0) + (e.normal?.length ?? 0) + (e.hard?.length ?? 0)}普通/${e.elite?.length ?? 0}精英/${e.boss?.length ?? 0}王`;
}).join('  '));

console.log('\n=== 药水 ===');
console.log('稀有度 ' + tally([...d.potions.values()].map((p) => String(p.rarity))));

console.log('\n=== 事件 ===');
const evs = d.events as { act?: number }[];
console.log('按层   ' + tally(evs.map((e) => `act${e.act ?? '?'}`)));
