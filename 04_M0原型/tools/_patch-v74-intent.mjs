// v74：修「意图显示 5、实际打 6~7」——意图直接复用 computeAttackDamage（含难度缩放/状态修正），
// 并给敌人攻击加详细战斗日志（最终伤害/格挡吸收/实际掉血），便于核对。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SRC = join(ROOT, '04_M0原型', 'src', 'core');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');

// ───────── 1) template 意图显示：复用结算函数 ─────────
let html = readFileSync(WEB, 'utf8');
const oldIntent = `      if (move.damage) {
        // 意图显示「最终伤害」：敌人力量 / 敌人虚弱 / 玩家易伤都要算进去，
        // 否则会出现「意图 5、实际打 7」的误解（用户实测石像鬼 5 伤带 5 盾掉 2 血）。
        let shown = move.damage;
        shown += getStatus(e, 'strength');
        if (getStatus(e, 'weak') > 0) shown *= st.relics.includes('relic_paper_krane') ? 0.6 : 0.75;
        if (getStatus(st.player, 'vulnerable') > 0) shown *= st.relics.includes('relic_paper_phrog') ? 1.75 : 1.5;
        shown = Math.max(0, Math.floor(shown));
        parts.push(\`⚔ \${shown}\${move.times ? '×' + move.times : ''}\${move.ignore_block ? '（无视格挡）' : ''}\`);
      }`;
const newIntent = `      if (move.damage) {
        // v74：意图显示直接复用结算函数 computeAttackDamage —— 以前只算了力量/虚弱/易伤，
        // 漏掉了「基础难度缩放（base_difficulty，敌人伤害 +35%）」与魔化等增伤，
        // 于是出现「意图显示 5、5 盾被打掉 2 血」的误解（用户实测洞蝠）。
        const mods = st.mods || {};
        const dmgPct = ((def.kind === 'boss' ? mods.boss_dmg : def.kind === 'elite' ? mods.elite_dmg : mods.enemy_dmg) ?? 0) * 100;
        let shown = move.damage;
        if (typeof computeAttackDamage === 'function') {
          try {
            shown = computeAttackDamage({ data, attacker: e, defender: st.player, base: move.damage, pctBonus: dmgPct, relics: st.relics });
          } catch (err) {
            shown = move.damage + getStatus(e, 'strength');
          }
        }
        parts.push(\`⚔ \${shown}\${move.times ? '×' + move.times : ''}\${move.ignore_block ? '（无视格挡）' : ''}\`);
      }`;
if (!html.includes(oldIntent)) throw new Error('intent anchor not found');
html = html.replace(oldIntent, newIntent);
writeFileSync(WEB, html, 'utf8');
console.log('template：意图显示改为复用 computeAttackDamage');

// ───────── 2) enemyAI：敌人攻击详细日志 ─────────
let ai = readFileSync(join(SRC, 'enemyAI.ts'), 'utf8');
const a1 = `      const lost = applyDamage(data, state, state.player, dmg, { isAttack: true, ignoreBlock });`;
const a2 = `      const blockBeforeHit = state.player.block;
      const lost = applyDamage(data, state, state.player, dmg, { isAttack: true, ignoreBlock });
      // v74：把「实际伤害 / 格挡吸收 / 掉血」写进战斗日志，方便玩家和录制日志核对
      if (move.damage) {
        state.log.push(\`\${def.zh}「\${move.zh}」造成 \${dmg} 点伤害（你的格挡 \${blockBeforeHit} → \${state.player.block}，生命 -\${lost}）\`);
      }`;
if (!ai.includes(a1)) throw new Error('enemyAI applyDamage anchor not found');
if (!ai.includes('造成 \${dmg} 点伤害')) ai = ai.replace(a1, a2);
writeFileSync(join(SRC, 'enemyAI.ts'), ai, 'utf8');
console.log('enemyAI：攻击日志记录最终伤害/格挡/掉血');
