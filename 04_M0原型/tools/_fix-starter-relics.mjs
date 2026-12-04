// v55 修正：upgrade_starter_relics 抽成共用 helper，事件/药水入口（applyRunEffects）也能用
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const p = join(ROOT, 'src', 'core', 'run.ts');
let s = readFileSync(p, 'utf8');

// 1) 在 applyRelicRunEffect 的 upgrade_starter_relics case 前插入 helper（如果还没定义）
const helper = `/** 欧洛巴斯之触：把职业初始遗物替换为先古强化版（5 件职业各有一版） */
function upgradeStarterRelics(run: RunState): number {
  const map: Record<string, string> = {
    basic_sword_manual: 'relic_sword_manual_plus',
    basic_demon_seal: 'relic_demon_seal_plus',
    basic_body_mirror: 'relic_body_mirror_plus',
    basic_alchemy_cauldron: 'relic_alchemy_cauldron_plus',
    basic_talisman_pouch: 'relic_talisman_pouch_plus',
  };
  let replaced = 0;
  run.relics = run.relics.map((id) => {
    const plus = map[id];
    if (!plus) return id;
    replaced++;
    return plus;
  });
  return replaced;
}
`;
if (!s.includes('function upgradeStarterRelics')) {
  const anchor = `export function grantRandomRelic(`;
  if (!s.includes(anchor)) throw new Error('grantRandomRelic anchor not found');
  s = s.replace(anchor, helper + '\n' + anchor);
}

// 2) applyRelicRunEffect 里的内联实现改为调用 helper
const inline = `    case 'upgrade_starter_relics': {
      // 欧洛巴斯之触：把职业初始遗物替换为先古强化版（5 件职业各有一版）
      const map: Record<string, string> = {
        basic_sword_manual: 'relic_sword_manual_plus',
        basic_demon_seal: 'relic_demon_seal_plus',
        basic_body_mirror: 'relic_body_mirror_plus',
        basic_alchemy_cauldron: 'relic_alchemy_cauldron_plus',
        basic_talisman_pouch: 'relic_talisman_pouch_plus',
      };
      let replaced = 0;
      run.relics = run.relics.map((id) => {
        const plus = map[id];
        if (!plus) return id;
        replaced++;
        return plus;
      });
      if (replaced) run.log.push(\`欧洛巴斯之触：\${replaced} 件初始遗物被替换为先古版本\`);
      else notes.push('没有可替换的初始遗物');
      return replaced > 0;
    }`;
const replacedInline = `    case 'upgrade_starter_relics': {
      const replaced = upgradeStarterRelics(run);
      if (replaced) run.log.push(\`欧洛巴斯之触：\${replaced} 件初始遗物被替换为先古版本\`);
      else notes.push('没有可替换的初始遗物');
      return replaced > 0;
    }`;
if (s.includes(inline)) s = s.replace(inline, replacedInline);
else console.log('⚠ 内联 case 未命中（可能已替换过）');

// 3) applyRunEffects 入口也加 case（事件/药水用）
const anchor2 = `      // 事件「商人？？？」：只卖 ？？？假遗物（这些遗物被 hidden 屏蔽，只有本事件能拿到）`;
const addCase = `      case 'upgrade_starter_relics': {
        const replaced = upgradeStarterRelics(run);
        if (replaced) notes.push(\`\${replaced} 件初始遗物被替换为先古版本\`);
        else notes.push('没有可替换的初始遗物');
        break;
      }
`;
if (s.includes(anchor2) && !s.includes('case \'upgrade_starter_relics\': {\n        const replaced = upgradeStarterRelics(run);\n        if (replaced) notes.push')) {
  s = s.replace(anchor2, addCase + anchor2);
} else {
  console.log('⚠ applyRunEffects 锚点未命中或已添加');
}

writeFileSync(p, s, 'utf8');
console.log('upgrade_starter_relics 已抽成 helper 并接入两个入口');
