// v86c：pendingChoice 类型补 enchant + template（ENCHANT_ZH/steady/showRemovalPick enchant）
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const P = ROOT + '/04_M0原型/src/core/run.ts';
const WEB = ROOT + '/04_M0原型/web/template.html';

// 1) pendingChoice 类型
let s = readFileSync(P, 'utf8');
const a1 = "  pendingChoice: { kind: 'remove' | 'duplicate' | 'upgrade'; count: number; filter?: string } | null;";
const b1 = "  pendingChoice: {\n    kind: 'remove' | 'duplicate' | 'upgrade' | 'enchant';\n    count: number;\n    filter?: string;\n    /** v86：选牌附魔参数 */\n    enchantType?: string;\n    enchantValue?: number;\n  } | null;";
if (!s.includes(a1)) throw new Error('pendingChoice anchor');
s = s.replace(a1, b1);
writeFileSync(P, s, 'utf8');
console.log('run.ts：pendingChoice 类型');

// 2) template
let html = readFileSync(WEB, 'utf8');
let n = 0;
const rep = (a, b) => { if (!html.includes(a)) { console.log('未命中:', a.slice(0, 50)); return; } html = html.split(a).join(b); n++; };
rep("const ENCHANT_ZH = { sharp: '锋利', nimble: '伶俐', swift: '迅捷', glam: '华彩', replay: '重放' };",
  "const ENCHANT_ZH = { sharp: '锋利', nimble: '伶俐', swift: '迅捷', glam: '华彩', replay: '重放', slither: '蛇行', perfect_fit: '完美契合', vigorous: '活力', steady: '稳定' };");
// beginBattle 附魔挂载 steady
rep("      if (arr && arr.length) c.enchant = arr.pop();",
  "      if (arr && arr.length) {\n        c.enchant = arr.pop();\n        if (c.enchant.type === 'steady') c.retain = true;\n      }");
// showRemovalPick：enchant 分支
rep("  const isDup = pc.kind === 'duplicate';\n  const isUp = pc.kind === 'upgrade';\n  const pickWord = isDup ? '复制' : isUp ? '升级' : '移除';",
  "  const isDup = pc.kind === 'duplicate';\n  const isUp = pc.kind === 'upgrade';\n  const isEnchant = pc.kind === 'enchant';\n  const pickWord = isEnchant ? '附魔' : isDup ? '复制' : isUp ? '升级' : '移除';");
rep("    const ok = isDup ? true : isUp ? canUpgradeCard(data, G.run, d.id) : canRemoveCard(data, d.id, pc.filter);",
  "    const ok = isEnchant ? (!pc.filter || (data.cards.get(d.id)?.type === pc.filter)) : isDup ? true : isUp ? canUpgradeCard(data, G.run, d.id) : canRemoveCard(data, d.id, pc.filter);");
// 点击处理：加 enchant 分支
rep("      const r = resolveRemove(data, G.run, d.id, G.rng);",
  "      if (pc.kind === 'enchant') { resolveEnchantChoice(data, G.run, d.id); showRemovalPick(onDone); return; }\n      const r = resolveRemove(data, G.run, d.id, G.rng);");
// 面板标题/提示
rep("  showOverlay(`<h2>${pickWord}一张牌</h2>",
  "  showOverlay(`<h2>${pickWord}一张牌</h2>" + "${isEnchant ? '<p style=\"color:#c8b0ff\">选择要附魔的牌</p>' : ''}");
writeFileSync(WEB, html, 'utf8');
console.log('template 替换', n, '处');
