// 生成「随从牌设定」文档（供用户编辑/审核）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const D = ROOT + '/03_数据与原型';
const raw = JSON.parse(readFileSync(D + '/data/cards/minion.json', 'utf8'));
const cards = Array.isArray(raw) ? raw : raw.cards;
const sumsRaw = JSON.parse(readFileSync(D + '/data/summons/summons.json', 'utf8'));
const summons = Array.isArray(sumsRaw) ? sumsRaw : (sumsRaw.summons ?? []);
const zh = JSON.parse(readFileSync(D + '/i18n/zh-CN.json', 'utf8'));
const en = JSON.parse(readFileSync(D + '/i18n/en.json', 'utf8'));

const RARITY_ZH = { basic: '基础', common: '普通', uncommon: '罕见', rare: '稀有', special: '特殊' };
const RARITY_ORDER = ['common', 'uncommon', 'rare'];
const sumById = new Map(summons.map((s) => [s.id, s]));
const zhOf = (k) => zh[k] ?? '';

// 按稀有度分组，组内按费用、名称排序
const groups = {};
for (const c of cards) {
  (groups[c.rarity] = groups[c.rarity] ?? []).push(c);
}
for (const g of Object.values(groups)) g.sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || String(cards.find((x) => x.id === a.id)?.id).localeCompare(b.id));

const lines = [];
lines.push('# 随从牌设定（供修改/审核）');
lines.push('');
lines.push(`- 生成时间：${new Date().toISOString().slice(0, 19).replace('T', ' ')}`);
lines.push(`- 随从牌总数：**${cards.length} 张**（普通 ${groups.common?.length ?? 0} / 罕见 ${groups.uncommon?.length ?? 0} / 稀有 ${groups.rare?.length ?? 0}）`);
lines.push('- **修改位置**：');
lines.push('  1. 卡牌本体：`03_数据与原型/source/cards.minion.mjs`（费用、攻血、升级、效果、标签）');
lines.push('  2. 召唤物行为：`03_数据与原型/source/_minions.data.mjs`（由 `参考/炉石_随从.md` 经 `tools/_gen-minions.mjs` 生成；要改行为请改源 md 后重跑）');
lines.push('  3. 改完执行：`cd 03_数据与原型 && node tools/build-data.mjs`，再 `cd ../04_M0原型 && node tools/build-web.mjs && node tools/deploy.mjs`');
lines.push('');
lines.push('## 字段说明');
lines.push('- **费用**：打出消耗能量；**攻/血**：召唤后的攻击力与生命（`升级` 列是升级后的攻/血）');
lines.push('- **效果**：卡面描述（来源 i18n）；**标签**：`tags`（如 taunt 嘲讽、guard 护卫、divine_shield 圣盾）');
lines.push('- **召唤行为**：`action`（guard 挡刀 / buff 增益 / attack 攻击等，来自 summons 数据）');
lines.push('');

for (const rar of RARITY_ORDER) {
  const list = groups[rar];
  if (!list?.length) continue;
  lines.push(`## ${RARITY_ZH[rar]}（${list.length} 张）`);
  lines.push('');
  lines.push('| 费用 | 卡名 | 英文名 | 攻/血 | 升级后 | 效果 | 标签 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const c of list) {
    const name = zhOf(`card.${c.id}.name`) || c.id;
    const enName = en[`card.${c.id}.name`] ?? '';
    const desc = zhOf(`card.${c.id}.desc`).replace(/\n/g, ' ');
    const up = c.upgrade ? `${c.upgrade.atk ?? c.atk}/${c.upgrade.hp ?? c.hp}` : '—';
    const tags = (c.tags ?? []).filter((t) => t !== 'minion').join(', ');
    lines.push(`| ${c.cost} | ${name} | ${enName} | ${c.atk}/${c.hp} | ${up} | ${desc} | ${tags} |`);
  }
  lines.push('');
}

lines.push('## 逐张详情（含召唤行为）');
lines.push('');
for (const rar of RARITY_ORDER) {
  const list = groups[rar];
  if (!list?.length) continue;
  lines.push(`### ${RARITY_ZH[rar]}`);
  lines.push('');
  for (const c of list) {
    const name = zhOf(`card.${c.id}.name`) || c.id;
    const enName = en[`card.${c.id}.name`] ?? '';
    const s = sumById.get(c.id);
    lines.push(`#### ${name}（${enName}）`);
    lines.push(`- id：\`${c.id}\``);
    lines.push(`- 费用：${c.cost} ｜ 稀有度：${RARITY_ZH[rar]} ｜ 攻/血：${c.atk}/${c.hp}` + (c.upgrade ? ` ｜ 升级后：${c.upgrade.atk ?? c.atk}/${c.upgrade.hp ?? c.hp}` : ''));
    lines.push(`- 效果：${zhOf(`card.${c.id}.desc`) || '（无）'}`);
    lines.push(`- 标签：${(c.tags ?? []).join(', ') || '—'}`);
    if (s) {
      lines.push(`- 召唤行为：\`${JSON.stringify(s.action ?? {})}\`${s.keywords?.length ? ` ｜ 关键词：${s.keywords.join(', ')}` : ''}`);
    }
    lines.push('');
  }
}
lines.push('---');
lines.push('> 本文档由 `tools/_gen-minion-doc.mjs` 自动生成，可直接编辑用于审核；修改数据请改源文件后重跑生成脚本。');
writeFileSync(D + '/随从牌设定_20261024.md', lines.join('\n'), 'utf8');
console.log('已生成:', D + '/随从牌设定_20261024.md');
console.log('随从牌:', cards.length, '| 普通', groups.common?.length, '罕见', groups.uncommon?.length, '稀有', groups.rare?.length);
