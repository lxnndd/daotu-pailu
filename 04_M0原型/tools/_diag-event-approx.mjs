// 整理「事件近似」清单：本作近似项 vs 官方事件数据
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const REF = `${ROOT}/03_数据与原型/参考`;

const zh = JSON.parse(readFileSync(`${ROOT}/03_数据与原型/i18n/zh-CN.json`, 'utf8'));
const eventsData = JSON.parse(readFileSync(`${ROOT}/03_数据与原型/data/events/events.json`, 'utf8'));
const official = JSON.parse(readFileSync(`${REF}/_spire_events.json`, 'utf8'));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const offByName = new Map(official.map((e) => [norm(e.name), e]));

// 本作事件（data/events/events.json: { events: [...] }）
const evList = eventsData.events ?? [];
const rows = [];
for (const ev of evList) {
  const approxOpts = (ev.options ?? []).filter((o) => String(o.zh_result ?? '').includes('近似') || String(o.en_result ?? '').includes('approx'));
  if (!approxOpts.length) continue;
  const off = offByName.get(norm(ev.en));
  rows.push({ ev, off, approxOpts });
}
console.log(`含近似的事件: ${rows.length} 个`);
const lines = ['# 事件近似清单（本作 vs 官方）', ''];
for (const { ev, off, approxOpts } of rows) {
  lines.push(`## ${ev.zh}（${ev.en}）`);
  if (off) lines.push(`> 官方事件：${off.description?.replace(/\[[a-z]+:[^\]]*\]/g, '').replace(/\n+/g, ' ').slice(0, 200)}`);
  lines.push('');
  for (const o of approxOpts) {
    const offOpt = off?.options?.find((x) => norm(x.title ?? x.name ?? '') === norm(o.en) || norm(x.en ?? '') === norm(o.en));
    lines.push(`- 选项「${o.zh}」`);
    lines.push(`  - 本作：${o.zh_result}`);
    if (offOpt) {
      const desc = String(offOpt.description ?? offOpt.result ?? '').replace(/\[[a-z]+:[^\]]*\]/g, '');
      if (desc) lines.push(`  - 官方：${desc.slice(0, 240)}`);
    } else if (off) {
      lines.push(`  - 官方选项：${(off.options ?? []).map((x) => (x.title ?? x.en ?? '')).join(' / ')}`);
    }
  }
  lines.push('');
}
writeFileSync(`${REF}/_event_approx_report.md`, lines.join('\n'), 'utf8');
console.log('报告已写:', `${REF}/_event_approx_report.md`);
console.log(lines.slice(0, 60).join('\n'));
