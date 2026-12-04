// 一次性：还原冷光合唱团（去掉成功/失败）+ 商人？？？改为 grant_fake_relic
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', 'source', 'events.sts2.mjs');
let s = readFileSync(p, 'utf8');
const a = "      { id: 'dig', zh: '探入菌肉', en: 'Dig In', chance: 0.5, effects: [REMOVE(2), CURSE('curse_spore_mind')], failEffects: [CURSE('curse_spore_mind')], zh_result: '成功：移除 2 张牌并加入「孢子心灵」；失败：只加入「孢子心灵」。', en_result: 'Success: remove 2 cards and add Spore Mind. Fail: only add Spore Mind.' },";
const b = "      { id: 'dig', zh: '探入菌肉', en: 'Dig In', effects: [REMOVE(2), CURSE('curse_spore_mind')], zh_result: '移除 2 张牌，将一张「孢子心灵」加入牌组。', en_result: 'Remove 2 cards. Add a Spore Mind.' },";
if (!s.includes(a)) throw new Error('cold light anchor not found');
s = s.replace(a, b);
const c = "      { id: 'buy', zh: '买下一件', en: 'Buy One', cost: { gold: 50 }, effects: [RELIC(1)], zh_result: '支付 50 金币，获得 1 件假遗物（近似为随机遗物）。', en_result: 'Pay 50 Gold. Gain a fake relic (approximated).' },";
const d = "      { id: 'buy', zh: '买下一件', en: 'Buy One', cost: { gold: 50 }, effects: [{ op: 'grant_fake_relic' }], zh_result: '支付 50 金币，从商人处买下 1 件「？？？」假遗物。', en_result: 'Pay 50 Gold. Buy one fake (???) relic.' },";
if (!s.includes(c)) throw new Error('merchant anchor not found');
s = s.replace(c, d);
writeFileSync(p, s, 'utf8');
console.log('events patched');
