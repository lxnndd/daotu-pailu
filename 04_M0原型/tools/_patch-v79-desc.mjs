// v79：补全 v63-v68 新增卡牌 op 的中文描述（之前卡面显示「【未实现描述：xxx】」）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/tools/build-data.mjs';
let s = readFileSync(P, 'utf8');
const anchor = "    case 'play_random_from_draw':";
const add = `    // ── v79：中立牌 A/B 级改写新增的 op 描述（之前卡面显示「未实现描述」）──
    case 'play_random_drawpile':
      return zh ? \`随机打出抽牌堆中的 \${e.count ?? 2} 张牌。\` : \`Play \${e.count ?? 2} random card(s) from your draw pile.\`;
    case 'play_random_discard_attacks':
      return zh ? \`随机打出弃牌堆中的 \${e.count ?? 3} 张攻击牌。\` : \`Play \${e.count ?? 3} random Attack(s) from your discard pile.\`;
    case 'search_drawpile_choose': {
      const what = e.card_type === 'skill' ? '技能牌' : e.card_type === 'attack' ? '攻击牌' : '牌';
      return zh ? \`从抽牌堆随机 \${e.count ?? 3} 张\${what}中选 1 张加入手牌。\` : \`Choose 1 of \${e.count ?? 3} random \${e.card_type ?? 'card'}(s) from your draw pile to put into your hand.\`;
    }
    case 'search_rare_from_draw':
      return zh ? '从抽牌堆的稀有牌中选 1 张加入手牌。' : 'Choose 1 Rare card from your draw pile to put into your hand.';
    case 'return_hand_to_top':
      return zh ? '将 1 张手牌放到抽牌堆顶部。' : 'Put 1 card from your hand on top of your draw pile.';
    case 'return_next_turn':
      return zh ? '在你的下个回合开始时，将此牌返回手牌。' : 'At the start of your next turn, return this card to your hand.';
    case 'grant_potion_battle':
      return zh ? '获得 1 瓶随机药水。' : 'Gain a random Potion.';
    case 'kill_gold':
      return zh ? \`斩杀时，获得 \${e.amount ?? 20} 金币。\` : \`If this kills an enemy, gain \${e.amount ?? 20} Gold.\`;
    case 'enchant_random_drawpile':
      return zh ? \`抽牌堆中一张随机牌获得 \${e.value ?? 2} 层重放。\` : \`A random card in your draw pile gains \${e.value ?? 2} Replay.\`;
`;
if (!s.includes("case 'play_random_drawpile':")) {
  if (!s.includes(anchor)) throw new Error('desc anchor not found');
  s = s.replace(anchor, add + anchor);
  writeFileSync(P, s, 'utf8');
  console.log('build-data：已补 9 个 op 的中文描述');
} else console.log('build-data：已存在这些描述');
