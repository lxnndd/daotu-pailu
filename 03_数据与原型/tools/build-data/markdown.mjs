// 生成可读总表：03_数据与原型/卡牌总表.md
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export function writeCatalogMarkdown(ctx) {
  const {
    ROOT, allCards, allSummons, potions, relics, enemies, enemiesAct2, enemiesAct3,
    events, curseEvents, randomEvents, groups, swordCards, talismanCards, alchemyCards,
    bodyCards, demonCards, neutralCards, statusCards, keywordById, statusById, buildDesc,
  } = ctx;
const costStr = (c) => (c === 'X' ? 'X' : String(c));
const typeZh = { attack: '攻击', skill: '技能', power: '能力', minion: '随从', status: '状态', curse: '诅咒' };
const rarityZh = { basic: '起始', common: '普通', uncommon: '罕见', rare: '稀有', special: '特殊' };
const lines = [];
lines.push('# 卡牌总表（自动生成，勿手改）', '');
lines.push('> 生成自 `source/cards.*.mjs`；改数值请改源表后重跑 `node tools/build-data.mjs`。', '');
lines.push(`**总计 ${allCards.length} 张**（剑修 ${swordCards.length} / 符修 ${talismanCards.length} / 丹修 ${alchemyCards.length} / 体修 ${bodyCards.length} / 魔修 ${demonCards.length} / 中立 ${neutralCards.length} / 状态与诅咒 ${statusCards.length}）`, '');
for (const [group, list] of Object.entries(groups)) {
  lines.push(`## ${group}（${list.length} 张）`, '');
  lines.push('| 费用 | 卡名 | 英文名 | 类型 | 稀有度 | 效果 | 升级后 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const c of list) {
    const up = c.upgrade
      ? buildDesc({ ...c, ...c.upgrade, keywords: c.upgrade.keywords ?? c.keywords }, 'zh').replace(/。$/, '')
      : '—';
    lines.push(`| ${costStr(c.cost)} | ${c.zh} | ${c.en} | ${typeZh[c.type]} | ${rarityZh[c.rarity]} | ${buildDesc(c, 'zh').replace(/。$/, '')} | ${up} |`);
  }
  lines.push('');
}
lines.push('## 召唤物', '');
lines.push('| 名称 | 生命 | 关键词 | 行动 |');
lines.push('| --- | --- | --- | --- |');
for (const u of allSummons) {
  const kws = (u.keywords || []).map((k) => keywordById.get(k)?.zh || k).join('、') || '—';
  lines.push(`| ${u.zh} | ${u.hp} | ${kws} | ${u.zh_desc} |`);
}
lines.push('');
lines.push('## 药水', '');
lines.push('| 稀有度 | 名称 | 英文名 | 效果 | 战斗外可用 |');
lines.push('| --- | --- | --- | --- | --- |');
for (const p of potions) lines.push(`| ${rarityZh[p.rarity] || p.rarity} | ${p.zh} | ${p.en} | ${buildDesc(p, 'zh').replace(/。$/, '')} | ${p.out_of_combat ? '✔' : '—'} |`);
lines.push('');
lines.push('## 遗物', '');
lines.push('| 稀有度 | 名称 | 触发时机 | 效果 |');
lines.push('| --- | --- | --- | --- |');
for (const r of relics) lines.push(`| ${rarityZh[r.rarity] || r.rarity} | ${r.zh} | ${r.trigger} | ${r.zh_desc} |`);
lines.push('');
// ── 敌人总表（三层统一渲染：循环 / 权重随机 / 阶段触发 + 反制规则全部展开）──
const kindZh = { normal: '普通', elite: '精英', boss: 'Boss' };
const reactCondZh = (c) => {
  if (!c) return '条件满足';
  switch (c.type) {
    case 'player_hp_below_pct': return `你生命 <${c.value}%`;
    case 'player_block_at_least': return `你格挡 ≥${c.value}`;
    case 'player_has_status': return `你持有${statusById.get(c.status)?.zh || c.status}≥${c.min_stacks}层`;
    case 'player_summon_count': return `你的召唤物 ≥${c.min}`;
    case 'player_hand_at_least': return `你手牌 ≥${c.value}`;
    case 'self_hp_below_pct': return `自身生命 <${c.value}%`;
    default: return c.type;
  }
};
const behaviorZh = (e) => {
  const nm = (id) => e.moves.find((m) => m.id === id)?.zh || id;
  const b = e.behavior;
  const prefix = b.opener?.length ? `开场：${b.opener.map(nm).join('→')}；之后 ` : '';
  const rx = (b.reactive || []).map((r) => `${reactCondZh(r.if)}时改用「${nm(r.move)}」（冷却 ${r.cooldown} 回合）`).join('；');
  const rxSuffix = rx ? `；反制：${rx}` : '';
  if (b.type === 'loop') return prefix + b.seq.map(nm).join(' → ') + rxSuffix;
  if (b.type === 'weighted') {
    const fmt = (list) => list.map((t) => `${nm(t.move)} ${t.w}%`).join('／');
    const tr = Object.entries(b.transitions).map(([from, list]) => `${nm(from)}→${fmt(list)}`).join('；');
    return `${prefix}权重随机｜初始：${fmt(b.initial)}；${tr}${rxSuffix}`;
  }
  const ph = b.phases.map((p) => `${p.hp_above_pct}%+：${p.seq.map(nm).join('→')}`).join('；');
  return prefix + ph + rxSuffix;
};
const pushEnemySection = (title, list) => {
  lines.push(`## ${title}（${list.length} 种）`, '');
  lines.push('| 类型 | 名称 | 英文名 | 生命 | 行动 / 反制 | 破解思路 |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const e of list) lines.push(`| ${kindZh[e.kind] || e.kind} | ${e.zh} | ${e.en} | ${e.hp[0]}~${e.hp[1]} | ${behaviorZh(e)} | ${e.zh_tip || '—'} |`);
  lines.push('');
};
pushEnemySection('第一层敌人', enemies);
pushEnemySection('第二层敌人', enemiesAct2);
pushEnemySection('第三层敌人', enemiesAct3);

// ── 事件总表 ──
const condZh = (c) => {
  if (!c) return '—';
  const v = c.value !== undefined ? ` ${c.value}` : '';
  const map = { has_curse: '身上有诅咒', no_curse: '身上无诅咒', gold_at_least: `金币 ≥${c.value}`, hp_below_pct: `生命低于 ${c.value}%`, deck_size_at_least: `牌组 ≥${c.value} 张`, act_at_least: `层数 ≥${c.value}` };
  return map[c.type] || `${c.type}${v}`;
};
lines.push(`## 事件（${events.length} 个 · STS2 事件集）`, '');
lines.push(`- 按层分布：第一层 ${events.filter((e) => e.act === 1).length} · 第二层 ${events.filter((e) => e.act === 2).length} · 第三层 ${events.filter((e) => e.act === 3).length}`);
lines.push(`- 涉及诅咒的事件 **${curseEvents.length}** 个（要求 ≥8）· 含随机结果的事件 **${randomEvents.length}** 个（要求 ≥3）· 每个事件都至少有 1 个非数值收益选项（构建脚本强制校验）`);
lines.push('');
lines.push('| 层 | 事件 | 英文名 | 触发条件 | 选项 | 结果 |');
lines.push('| --- | --- | --- | --- | --- | --- |');
for (const ev of events) {
  ev.options.forEach((opt, i) => {
    lines.push(`| ${i === 0 ? `第 ${ev.act} 层` : ''} | ${i === 0 ? `${ev.zh}（${ev.id}）` : ''} | ${i === 0 ? ev.en : ''} | ${i === 0 ? condZh(ev.trigger_condition) : ''} | ${opt.zh} | ${opt.zh_result} |`);
  });
}
lines.push('');
writeFileSync(join(ROOT, '卡牌总表.md'), lines.join('\n'), 'utf8');
}
