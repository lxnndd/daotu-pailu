// 生成炉石随从数据（2026-10-22「随从牌照搬炉石传说」）
// 输入：参考/炉石_随从.md（78 张，HearthstoneJSON 官方数据核对）
// 输出：
//   1) 03_数据与原型/source/_minions.data.mjs   —— 召唤数据（kind: 'minion'）
//   2) 03_数据与原型/source/cards.minion.mjs    —— 随从卡（78 张）+ 6 张原有强化牌
//
// 数据格式：[中文名, 英文名, 费用, 攻, 血, 关键词[], 战吼op[], 亡语op[], 定位]
// 关键词用项目既有枚举：taunt / rush / charge / divine_shield / windfury / lifesteal
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..', '03_数据与原型', 'source');

const slug = (en) => en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

// op 简写
const heal = (n) => ({ op: 'heal', amount: n, target: 'self' });
const dmg = (n) => ({ op: 'damage', amount: n, target: 'random_enemy' });
const aoe = (n) => ({ op: 'damage', amount: n, target: 'all_enemies' });
const draw = (n) => ({ op: 'draw', count: n });
const lose = (n) => ({ op: 'lose_hp', amount: n, target: 'self', ignore_block: true });
const summon = (unit, count = 1) => ({ op: 'summon', unit, count });
const buffAll = (atk, hp) => ({ op: 'buff_summons', atk, hp, mode: 'all' });
const buffOne = (atk, hp) => ({ op: 'buff_minion', atk, hp, mode: 'random' });
const healSummons = (n) => ({ op: 'heal_summons', amount: n });

// [zh, en, cost, atk, hp, kw, battlecry, deathrattle, note]
const DATA = [
  // ── 1 费（10）──
  ['虚空行者', 'Voidwalker', 1, 1, 3, ['taunt'], [], [], '嘲讽挡刀'],
  ['闪金镇步兵', 'Goldshire Footman', 1, 1, 2, ['taunt'], [], [], '嘲讽挡刀'],
  ['银色侍从', 'Argent Squire', 1, 1, 1, ['divine_shield'], [], [], '圣盾站场'],
  ['石牙野猪', 'Stonetusk Boar', 1, 1, 1, ['charge'], [], [], '冲锋补刀'],
  ['幼龙鹰', 'Young Dragonhawk', 1, 1, 1, ['windfury'], [], [], '风怒爆发'],
  ['麻风侏儒', 'Leper Gnome', 1, 2, 1, [], [], [aoe(2)], '亡语收割'],
  ['巫医', 'Voodoo Doctor', 1, 2, 1, [], [heal(2)], [], '战吼回血'],
  ['精灵弓箭手', 'Elven Archer', 1, 1, 1, [], [dmg(1)], [], '战吼补刀'],
  ['烈焰小鬼', 'Flame Imp', 1, 3, 2, [], [lose(3)], [], '低费高攻'],
  ['翡翠天爪枭', 'Emerald Skytalon', 1, 2, 1, ['rush'], [], [], '突袭解场'],
  // ── 2 费（14）──
  ['血沼迅猛龙', 'Bloodfen Raptor', 2, 3, 2, [], [], [], '二费白板'],
  ['霜狼步兵', 'Frostwolf Grunt', 2, 2, 2, ['taunt'], [], [], '嘲讽挡刀'],
  ['蓝鳃战士', 'Bluegill Warrior', 2, 2, 1, ['charge'], [], [], '冲锋补刀'],
  ['战利品贮藏者', 'Loot Hoarder', 2, 2, 1, [], [], [draw(1)], '亡语过牌'],
  ['工程师学徒', 'Novice Engineer', 2, 1, 1, [], [draw(1)], [], '战吼过牌'],
  ['日怒保卫者', 'Sunfury Protector', 2, 2, 3, [], [], [], '光环/相邻嘲讽（简化为白板）'],
  ['恐狼前锋', 'Dire Wolf Alpha', 2, 2, 2, [], [], [], '光环 +1 攻（简化为白板）'],
  ['阿曼尼狂战士', 'Amani Berserker', 2, 2, 3, [], [], [], '激怒（简化为白板）'],
  ['铁喙猫头鹰', 'Ironbeak Owl', 2, 2, 1, [], [], [], '沉默（项目暂无沉默）'],
  ['酸性沼泽软泥怪', 'Acidic Swamp Ooze', 2, 3, 2, [], [], [], '拆武器（项目暂无武器）'],
  ['飞刀杂耍者', 'Knife Juggler', 2, 3, 2, [], [], [], '铺场触发（简化为白板）'],
  ['考瓦斯·血棘', 'Korvas Bloodthorn', 2, 2, 2, ['charge', 'lifesteal'], [], [], '冲锋吸血'],
  ['凶恶的鳞皮兽', 'Vicious Scalehide', 2, 1, 3, ['lifesteal', 'rush'], [], [], '吸血突袭'],
  ['邪犬', 'Vilefiend', 2, 2, 2, ['lifesteal'], [], [], '吸血站场'],
  // ── 3 费（12）──
  ['铁鬃灰熊', 'Ironfur Grizzly', 3, 3, 3, ['taunt'], [], [], '嘲讽站场'],
  ['银背族长', 'Silverback Patriarch', 3, 1, 4, ['taunt'], [], [], '嘲讽挡刀'],
  ['麦田傀儡', 'Harvest Golem', 3, 2, 3, [], [], [summon('summon_damaged_golem')], '亡语续航'],
  ['破碎残阳祭司', 'Shattered Sun Cleric', 3, 3, 2, [], [buffOne(1, 1)], [], '战吼增益'],
  ['大地之环先知', 'Earthen Ring Farseer', 3, 3, 3, [], [heal(3)], [], '战吼回血'],
  ['狼骑兵', 'Wolfrider', 3, 3, 1, ['charge'], [], [], '冲锋补刀'],
  ['血色十字军战士', 'Scarlet Crusader', 3, 3, 1, ['divine_shield'], [], [], '圣盾站场'],
  ['萨尔玛先知', 'Thrallmar Farseer', 3, 2, 3, ['windfury'], [], [], '风怒输出'],
  ['剃刀猎手', 'Razorfen Hunter', 3, 2, 3, [], [summon('summon_boar')], [], '战吼铺场'],
  ['负伤剑圣', 'Injured Blademaster', 3, 4, 7, [], [lose(4)], [], '高血量站场'],
  ['帝王眼镜蛇', 'Emperor Cobra', 3, 2, 3, [], [], [], '剧毒（简化为白板）'],
  ['团队领袖', 'Raid Leader', 3, 2, 2, [], [], [], '光环 +1 攻（简化为白板）'],
  // ── 4 费（13）──
  ['冰风雪人', 'Chillwind Yeti', 4, 4, 5, [], [], [], '四费标杆'],
  ['森金持盾卫士', 'Senjin Shieldmasta', 4, 3, 5, ['taunt'], [], [], '嘲讽挡刀'],
  ['魔古山守望者', 'Mogushan Warden', 4, 1, 7, ['taunt'], [], [], '嘲讽肉盾'],
  ['库卡隆精英卫士', 'Korkron Elite', 4, 4, 3, ['charge'], [], [], '冲锋爆发'],
  ['暴风城骑士', 'Stormwind Knight', 4, 2, 5, ['charge'], [], [], '冲锋肉盾'],
  ['银月城卫兵', 'Silvermoon Guardian', 4, 3, 3, ['divine_shield'], [], [], '圣盾站场'],
  ['黑铁矮人', 'Dark Iron Dwarf', 4, 4, 4, [], [buffOne(2, 0)], [], '战吼增益'],
  ['侏儒发明家', 'Gnomish Inventor', 4, 2, 4, [], [draw(1)], [], '战吼过牌'],
  ['破法者', 'Spellbreaker', 4, 4, 3, [], [], [], '沉默（项目暂无沉默）'],
  ['绿洲钳嘴龟', 'Oasis Snapjaw', 4, 2, 7, [], [], [], '高血站场'],
  ['阿古斯防御者', 'Defender of Argus', 4, 2, 3, [], [], [], '相邻增益（简化为白板）'],
  ['火车王里诺艾', 'Leeroy Jenkins', 4, 6, 2, ['charge'], [], [], '冲锋斩杀'],
  ['战歌侦察骑兵', 'Warsong Outrider', 4, 5, 4, ['rush'], [], [], '突袭解场'],
  // ── 5 费（11）──
  ['藏宝海湾保镖', 'Booty Bay Bodyguard', 5, 5, 4, ['taunt'], [], [], '嘲讽站场'],
  ['沼泽爬行者', 'Fen Creeper', 5, 3, 6, ['taunt'], [], [], '嘲讽肉盾'],
  ['憎恶', 'Abomination', 5, 4, 4, ['taunt'], [], [aoe(2)], '亡语清场'],
  ['碧蓝幼龙', 'Azure Drake', 5, 4, 4, [], [draw(1)], [], '过牌'],
  ['白银之手骑士', 'Silver Hand Knight', 5, 4, 4, [], [summon('summon_squire')], [], '战吼铺场'],
  ['雷矛特种兵', 'Stormpike Commando', 5, 4, 2, [], [dmg(2)], [], '战吼直伤'],
  ['霜狼督军', 'Frostwolf Warlord', 5, 4, 4, [], [buffAll(1, 1)], [], '铺场收益'],
  ['狂奔科多兽', 'Stampeding Kodo', 5, 3, 5, [], [], [], '战吼点杀（简化为白板）'],
  ['暗鳞治愈者', 'Darkscale Healer', 5, 4, 5, [], [heal(2), healSummons(2)], [], '群体回血'],
  ['战歌步兵', 'Warsong Grunt', 5, 3, 6, ['rush'], [], [], '突袭连击'],
  ['血虫', 'Bloodworm', 5, 4, 4, ['lifesteal'], [], [], '吸血续航'],
  // ── 6 费（10）──
  ['石拳食人魔', 'Boulderfist Ogre', 6, 6, 7, [], [], [], '六费标杆'],
  ['竞技场主宰', 'Lord of the Arena', 6, 6, 5, ['taunt'], [], [], '嘲讽站场'],
  ['烈日行者', 'Sunwalker', 6, 4, 5, ['divine_shield', 'taunt'], [], [], '圣盾嘲讽'],
  ['银色指挥官', 'Argent Commander', 6, 4, 2, ['charge', 'divine_shield'], [], [], '冲锋圣盾'],
  ['凯恩·血蹄', 'Cairne Bloodhoof', 6, 4, 5, [], [], [summon('summon_baine')], '亡语续航'],
  ['希尔瓦娜斯·风行者', 'Sylvanas Windrunner', 6, 5, 5, [], [], [aoe(5)], '亡语清场（简化）'],
  ['长鬃草原狮', 'Savannah Highmane', 6, 6, 5, [], [], [summon('summon_hyena', 2)], '亡语铺场'],
  ['霍格', 'Hogger', 6, 4, 4, [], [], [], '回合末召唤（简化为白板）'],
  ['风怒鹰身人', 'Windfury Harpy', 6, 4, 5, ['windfury'], [], [], '风怒输出'],
  ['侏儒飞行员诺莉亚', 'Gnomelia SAFE Pilot', 6, 4, 2, ['rush'], [], [aoe(2)], '突袭+亡语清场'],
  // ── 7 费（4）──
  ['作战傀儡', 'War Golem', 7, 7, 7, [], [], [], '七费标杆'],
  ['暴风城勇士', 'Stormwind Champion', 7, 6, 6, [], [], [], '光环 +1/+1（简化为白板）'],
  ['迦顿男爵', 'Baron Geddon', 7, 7, 5, [], [], [], '回合末清场（简化为白板）'],
  ['列王守卫', 'Guardian of Kings', 7, 5, 6, [], [heal(6)], [], '战吼大回血'],
  // ── 8 费（4）──
  ['炎魔之王拉格纳罗斯', 'Ragnaros the Firelord', 8, 8, 8, [], [], [], '随机 8 点直伤（简化为白板）'],
  ['提里奥·弗丁', 'Tirion Fordring', 8, 6, 6, ['taunt', 'divine_shield'], [], [aoe(5)], '圣盾嘲讽亡语'],
  ['风领主奥拉基尔', 'Alakir the Windlord', 8, 3, 5, ['charge', 'divine_shield', 'taunt', 'windfury'], [], [], '四关键词聚合'],
  ['埃隆巴克保护者', 'Ironbark Protector', 8, 8, 8, ['taunt'], [], [], '嘲讽肉盾'],
];

// 亡语/战吼里召唤的小随从（不在 78 张主表里，作为召唤物定义）
const TOKENS = [
  ['summon_damaged_golem', '损坏的傀儡', 'Damaged Golem', 2, 1, [], []],
  ['summon_boar', '野猪', 'Boar', 1, 1, [], []],
  ['summon_squire', '侍从', 'Squire', 2, 2, [], []],
  ['summon_baine', '贝恩·血蹄', 'Baine Bloodhoof', 4, 5, [], []],
  ['summon_hyena', '土狼', 'Hyena', 2, 2, [], []],
];

const desc = (d) => {
  const bits = [];
  if (d[5].includes('taunt')) bits.push('嘲讽');
  if (d[5].includes('rush')) bits.push('突袭');
  if (d[5].includes('charge')) bits.push('冲锋');
  if (d[5].includes('divine_shield')) bits.push('圣盾');
  if (d[5].includes('windfury')) bits.push('风怒');
  if (d[5].includes('lifesteal')) bits.push('吸血');
  const kw = bits.length ? bits.join('、') + '。' : '';
  return `${d[3]} 攻 / ${d[4]} 血。${kw}${d[8]}`;
};

const q = (s) => JSON.stringify(s);
const j = (v) => JSON.stringify(v);

// 1) 召唤数据
const summonLines = [];
summonLines.push('// 炉石随从召唤数据（2026-10-22 由 tools/_gen-minions.mjs 生成，来源 参考/炉石_随从.md）');
summonLines.push('// 卡牌 id 与 summons id 必须一致（build-data.mjs 会校验）。');
summonLines.push('');
summonLines.push('export const minionSummons = [');
for (const d of DATA) {
  const id = 'summon_' + slug(d[1]);
  const taunt = d[5].includes('taunt');
  summonLines.push('  {');
  summonLines.push(`    id: '${id}', zh: ${q(d[0])}, en: ${q(d[1])},`);
  summonLines.push(`    kind: 'minion', hp: ${d[4]}, atk: ${d[3]}, keywords: ${j(d[5])},`);
  summonLines.push(`    action: { type: 'guard', absorb_pct: ${taunt ? 50 : 0} },`);
  if (d[7].length) summonLines.push(`    deathrattle: ${j(d[7])},`);
  summonLines.push(`    zh_desc: ${q(desc(d))}, en_desc: ${q(`${d[3]} Attack / ${d[4]} Health.` + (d[5].length ? ' ' + d[5].join(', ') + '.' : ''))},`);
  summonLines.push('  },');
}
for (const t of TOKENS) {
  summonLines.push('  {');
  summonLines.push(`    id: '${t[0]}', zh: ${q(t[1])}, en: ${q(t[2])},`);
  summonLines.push(`    kind: 'minion', hp: ${t[4]}, atk: ${t[3]}, keywords: [],`);
  summonLines.push(`    action: { type: 'guard', absorb_pct: 0 },`);
  summonLines.push(`    zh_desc: ${q(`${t[3]} 攻 / ${t[4]} 血。`)}, en_desc: ${q(`${t[3]} Attack / ${t[4]} Health.`)},`);
  summonLines.push('  },');
}
summonLines.push('];');
writeFileSync(join(SRC, '_minions.data.mjs'), summonLines.join('\n'), 'utf8');

// 2) 随从卡
const cardLines = [];
cardLines.push('// 随从牌（minion）源表 —— 2026-10-22「随从牌照搬炉石传说」由 tools/_gen-minions.mjs 生成');
cardLines.push('// 78 张随从卡（id 与 _minions.data.mjs 一一对应）+ 6 张原有强化牌（保留）');
cardLines.push('// 数值说明：战吼写在 effects（打出后结算），亡语写在 summons 的 deathrattle 字段。');
cardLines.push('');
cardLines.push('const ST = (status, stacks, target = \'target\') => ({ op: \'apply_status\', status, stacks, target });');
cardLines.push('const DR = (count) => ({ op: \'draw\', count });');
cardLines.push('');
cardLines.push('export const minionCards = [');
for (const d of DATA) {
  const id = 'summon_' + slug(d[1]);
  const bc = d[6].length ? `[${d[6].map((e) => j(e)).join(', ')}]` : '[]';
  const tags = ['minion', ...d[5]];
  cardLines.push('  {');
  cardLines.push(`    id: '${id}', zh: ${q(d[0])}, en: ${q(d[1])},`);
  cardLines.push(`    type: 'minion', rarity: ${q(d[2] >= 6 ? 'rare' : d[2] >= 4 ? 'uncommon' : 'common')}, cost: ${d[2]}, target: 'self',`);
  cardLines.push(`    atk: ${d[3]}, hp: ${d[4]}, effects: ${bc},`);
  cardLines.push(`    tags: ${j(tags)},`);
  cardLines.push('  },');
}