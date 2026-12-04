// v86b：run.ts —— 附魔类型 + 指定遗物/牌 + 选牌附魔 + 变化为指定牌
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/src/core/run.ts';
let s = readFileSync(P, 'utf8');
let n = 0;
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log('未命中:', label || a.slice(0, 60)); return; }
  s = s.split(a).join(b); n++;
};

// 1) run.enchants 类型
rep("  enchants?: { id: string; type: 'sharp' | 'nimble'; value: number }[];",
  "  enchants?: { id: string; type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number }[];", 'enchants 类型');

// 2) pendingChoice 类型加 enchant 字段
rep("  pendingChoice?: { kind?: string; count: number; filter?: string } | null;",
  "  pendingChoice?: {\n    kind?: 'remove' | 'upgrade' | 'duplicate' | 'enchant' | string;\n    count: number;\n    filter?: string;\n    /** v86：选牌附魔（enchant_choose）所需的附魔参数 */\n    enchantType?: string;\n    enchantValue?: number;\n  } | null;", 'pendingChoice 类型');

// 3) enchant_random 白名单扩展
rep("      const type = (['sharp', 'nimble', 'swift', 'glam'].includes(String(e.type))\n        ? String(e.type)\n        : 'nimble') as 'sharp' | 'nimble' | 'swift' | 'glam';",
  "      const ENCHANT_TYPES = ['sharp', 'nimble', 'swift', 'glam', 'replay', 'slither', 'perfect_fit', 'vigorous', 'steady'];\n      const type = (ENCHANT_TYPES.includes(String(e.type)) ? String(e.type) : 'nimble') as 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady';", 'enchant_random 白名单');

// 4) applyRelicRunEffect：新增 grant_specific_relic / enchant_choose / transform_to_card
const relicOpAnchor = "    case 'upgrade_starter_relics': {";
rep(relicOpAnchor, `    case 'grant_specific_relic': {
      // v86：获得指定遗物（事件「菲涅耳透镜」「大蘑菇」等）
      const id = String(e.relic_id ?? '');
      const relic = data.relics.get(id);
      if (!relic) return false;
      addRelic(data, run, rng, relic, { force: true });
      run.log.push(\`获得遗物「\${relic.zh}」\`);
      return true;
    }
    case 'enchant_choose': {
      // v86：选择一张牌附魔（木雕·蛇 / 人形洞穴 / 时间之石 / 自助书 / 水漫缮写室）
      run.pendingChoice = {
        kind: 'enchant',
        count: Math.max(1, num('count', 1)),
        filter: (e.filter as string | undefined) ?? undefined,
        enchantType: String(e.enchant_type ?? 'sharp'),
        enchantValue: num('value', 2),
      };
      return true;
    }
    case 'transform_to_card': {
      // v86：把指定范围的随机牌变化为指定牌（木雕·鸟 → 啄击）
      const cardId = String(e.card_id ?? '');
      const def = data.cards.get(cardId);
      if (!def) return false;
      const onlyBasic = e.scope === 'basic';
      const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
        if (!onlyBasic) return true;
        return data.cards.get(id)?.rarity === 'basic';
      });
      if (!targets.length) return false;
      const pick = targets[rng.int(0, targets.length - 1)]!;
      const oldId = run.deck[pick.i]!;
      run.deck[pick.i] = cardId;
      const up = run.upgraded.indexOf(oldId);
      if (up >= 0) run.upgraded[up] = cardId;
      run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
      return true;
    }
    case 'upgrade_starter_relics': {`, 'relic 新 op');

// 5) applyRunEffects：同样三个 op
const effectOpAnchor = "      case 'add_specific_card': {";
rep(effectOpAnchor, `      case 'grant_specific_relic': {
        const id = String(e.relic_id ?? '');
        const relic = data.relics.get(id);
        if (!relic) { notes.push('指定遗物不存在'); break; }
        addRelic(data, run, rng, relic, { force: true });
        notes.push(\`获得遗物「\${relic.zh}」\`);
        break;
      }
      case 'enchant_choose': {
        run.pendingChoice = {
          kind: 'enchant',
          count: Math.max(1, (e.count as number) ?? 1),
          filter: (e.filter as string | undefined) ?? undefined,
          enchantType: String(e.enchant_type ?? 'sharp'),
          enchantValue: (e.value as number) ?? 2,
        };
        notes.push('请选择一张牌附魔');
        break;
      }
      case 'transform_to_card': {
        const cardId = String(e.card_id ?? '');
        const def = data.cards.get(cardId);
        if (!def) { notes.push('指定牌不存在'); break; }
        const onlyBasic = e.scope === 'basic';
        const targets = run.deck.map((id, i) => ({ id, i })).filter(({ id }) => {
          if (!onlyBasic) return true;
          return data.cards.get(id)?.rarity === 'basic';
        });
        if (!targets.length) { notes.push('没有可变化的牌'); break; }
        const pick = targets[rng.int(0, targets.length - 1)]!;
        const oldId = run.deck[pick.i]!;
        run.deck[pick.i] = cardId;
        const up = run.upgraded.indexOf(oldId);
        if (up >= 0) run.upgraded[up] = cardId;
        run.lastTransformed = [...(run.lastTransformed ?? []), { from: oldId, to: cardId }];
        notes.push(\`变化：\${cardLabel(data, oldId)} → \${cardLabel(data, cardId)}\`);
        break;
      }
      case 'add_specific_card': {`, 'effect 新 op');

// 6) resolveEnchantChoice 导出（放在 resolveRemove 附近）
rep("export function resolveRemove(",
  `/** v86：选牌附魔的后续处理（界面/机器人选好牌后调用） */
export function resolveEnchantChoice(data: GameData, run: RunState, cardId: string): boolean {
  const pc = run.pendingChoice;
  if (!pc || pc.kind !== 'enchant' || pc.count <= 0) return false;
  const def = data.cards.get(cardId);
  if (!def || !run.deck.includes(cardId)) return false;
  run.enchants = run.enchants ?? [];
  run.enchants.push({ id: cardId, type: (pc.enchantType ?? 'sharp') as never, value: pc.enchantValue ?? 2 });
  run.log.push(\`附魔：\${cardLabel(data, cardId)} 获得「\${pc.enchantType} \${pc.enchantValue}」\`);
  pc.count -= 1;
  if (pc.count <= 0) run.pendingChoice = null;
  return true;
}

export function resolveRemove(`, 'resolveEnchantChoice');

writeFileSync(P, s, 'utf8');
console.log('run.ts 替换', n, '处');
