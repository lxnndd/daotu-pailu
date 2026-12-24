// 由卡牌数据与逐卡画面意象生成「一卡一图」提示词 → 生图任务_卡图.json（可选 --minions 另出 生图任务_随从.json）
// 用法：node make_card_prompts.mjs [--minions]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARD_SCENES } from './card_scenes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', '03_数据与原型', 'data', 'cards');
const zh = JSON.parse(readFileSync(path.join(here, '..', '03_数据与原型', 'i18n', 'zh-CN.json'), 'utf8'));
const withMinions = process.argv.includes('--minions');

// 只规定色调与氛围，不再强塞重复物件（避免满屏同款丹炉/竹林）
const CLASS_STYLE = {
  sword: '冷冽银白与冰蓝色调',
  talisman: '朱砂红与明黄暗金色调',
  alchemy: '翠绿与琥珀金色调',
  body: '赤铜与熔金色调',
  demon: '暗红与深紫色调',
  neutral: '水墨青灰与淡金色调',
  special: '灰暗低饱和紫黑色调',
};
const TYPE_COMP = {
  attack: '斜向动态构图，冲击感强烈',
  skill: '稳定凝聚构图，光韵居中',
  power: '对称庄严构图，能量汇聚',
  status: '低沉压抑构图，残破黯淡',
  curse: '阴影侵蚀边缘，诡谲不安',
};
const RACE_STYLE = {
  mech: '机关术造物：青铜齿轮、榫卯木构与符文驱动的机关傀儡或机关兽',
  demon: '心魔与魔修：赤黑魔焰缠身，狰狞而华丽的东方魔物',
  demongod: '上古魔神：青铜神像般的威压，多臂或异相，背后有巨大的光轮与魔纹',
  dragon: '东方神龙与蛟：修长龙身、鳞片闪耀、云雾缭绕',
  elemental: '五行精灵：由金木水火土凝聚而成的灵体，半透明发光',
  human: '东方古风人物：侠客、修士或名将，飘逸衣袂与兵器',
  nature: '山野灵兽与草木精怪：灵动可爱或威猛的东方灵物',
  undead: '东方阴物：僵尸、阴魂、鬼差，青绿幽火，阴森但精致',
};
const SUFFIX = '东方玄幻厚涂插画风格，电影感光影，细节精致，背景简洁有景深，主体居中清晰，无文字，无边框，无水印';

const seedOf = (id) => {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return 4000 + ((h >>> 0) % 900000);
};

const cards = [];
const minions = [];
const missingScenes = [];

for (const f of readdirSync(dataDir).sort()) {
  for (const c of JSON.parse(readFileSync(path.join(dataDir, f), 'utf8'))) {
    const name = zh[c.name_key] || c.id;
    const file = path.basename(c.art || `cards/${c.id}.webp`, '.webp');
    if (c.type === 'minion') {
      const style = RACE_STYLE[c.race] || RACE_STYLE.human;
      minions.push({
        name: file,
        w: 1024,
        h: 1024,
        seed: seedOf(c.id),
        prompt: `修仙卡牌游戏的随从头像插画，角色为「${name}」，${style}。圆形头像构图，半身像居中，深色渐变背景，${SUFFIX}`,
      });
      continue;
    }
    const scene = CARD_SCENES[c.id];
    if (!scene) {
      missingScenes.push(c.id);
      continue;
    }
    const tone = CLASS_STYLE[c.class] || CLASS_STYLE.special;
    const comp = TYPE_COMP[c.type] || TYPE_COMP.skill;
    cards.push({
      name: file,
      w: 1024,
      h: 640,
      seed: seedOf(c.id),
      prompt: `修仙卡牌插画，主题「${name}」：${scene}。${tone}，${comp}，横幅构图，${SUFFIX}`,
    });
  }
}

if (missingScenes.length) {
  throw new Error(`以下 ${missingScenes.length} 张非随从卡缺少画面描述（请补充 card_scenes.mjs）：\n` + missingScenes.join(', '));
}

writeFileSync(path.join(here, '生图任务_卡图.json'), JSON.stringify(cards, null, 1));
console.log(`✅ 生成 生图任务_卡图.json：共 ${cards.length} 张`);
if (withMinions) {
  writeFileSync(path.join(here, '生图任务_随从.json'), JSON.stringify(minions, null, 1));
  console.log(`✅ 生成 生图任务_随从.json：共 ${minions.length} 张`);
}
