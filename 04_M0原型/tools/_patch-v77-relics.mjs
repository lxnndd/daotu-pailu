// v77：删除本作自制的 4 件遗物（诅咒水壶/墨水瓶/医疗包/神秘茧）；加回官方先古「涅奥骨骰」
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const REF = `${ROOT}/03_数据与原型/参考`;
const SRC = `${ROOT}/04_M0原型/src/core`;
const TESTS = `${ROOT}/04_M0原型/tests`;

// ───────── 1) 映射 JSON：删 4 件 + 加涅奥骨骰 ─────────
const rp = `${REF}/STS2_遗物_映射.json`;
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const REMOVE = new Set(['relic_cursed_kettle', 'relic_ink_bottle', 'relic_medical_kit', 'relic_mysterious_cocoon']);
const before = relics.length;
const kept = relics.filter((r) => !REMOVE.has(r.id));
// 涅奥骨骰：官方「拾取时获得 2 件随机涅奥遗物 + 1 张随机诅咒」
if (!kept.some((r) => r.id === 'relic_neows_bones')) {
  kept.push({
    id: 'relic_neows_bones',
    zh: '涅奥骨骰',
    en: "Neow's Bones",
    rarity: 'relic',
    rarity_key: 'ancient',
    pool: 'ancient',
    trigger: 'pick_up',
    effects: [
      { op: 'grant_relic', count: 2, ancient_groups: ['neow_positive', 'neow_curse'] },
      { op: 'add_random_curse', count: 1 },
    ],
    note: '忠实：拾取时获得 2 件随机涅奥遗物，并将 1 张随机诅咒加入牌组',
    zh_desc: '拾取时，获得 2 件随机涅奥遗物，并将 1 张随机诅咒加入牌组。',
    en_desc: "Upon pickup, gain 2 random Neow Relics. Add 1 random Curse to your Deck.",
    ancient_group: 'neow_curse',
    ancient_act: 1,
  });
}
writeFileSync(rp, JSON.stringify(kept, null, 2) + '\n', 'utf8');
console.log(`映射：${before} → ${kept.length}（删 4 件，加回涅奥骨骰）`);

// ───────── 2) run.ts：清理诅咒水壶特判 + grant_relic 支持 ancient_groups ─────────
let run = readFileSync(`${SRC}/run.ts`, 'utf8');
const kettle = `  // 诅咒水壶：精英战后，本幕其余精英战开始时获得 3 点力量
  if (type === 'elite' && run.relics.includes('relic_cursed_kettle')) {
    run.flags.eliteBuffStrength = 3;
    run.log.push('诅咒水壶：本幕其余精英获得 3 点力量');
  }

`;
if (run.includes(kettle)) {
  run = run.replace(kettle, '');
  console.log('run.ts：已删除诅咒水壶特判');
}

// 2.1 新增按先古组抽取的 helper（放在 grindRandomRelic 后）
const helperAnchor = `/** 每层先古池（v54）：官方每幕随机出现一个先古，先从该先古的池子里抽 |`;
const helper = `/** v77：从指定先古组池随机取一件（涅奥骨骰「获得 N 件随机涅奥遗物」用，force 发放） */
function grantRelicFromAncientGroups(
  data: GameData, run: RunState, rng: Rng, groups: string[],
): RelicDef | null {
  const owned = new Set(run.relics);
  const pool = [...data.relics.values()].filter(
    (r) => r.ancient_group && groups.includes(r.ancient_group) && !owned.has(r.id) && !r.hidden,
  );
  if (!pool.length) return null;
  const relic = rng.pick(pool);
  addRelic(data, run, rng, relic, { force: true });
  return relic;
}

/** 每层先古池（v54）：官方每幕随机出现一个先古，先从该先古的池子里抽 |`;
if (!run.includes('grantRelicFromAncientGroups')) {
  if (!run.includes(helperAnchor)) throw new Error('ancient helper anchor not found');
  run = run.replace(helperAnchor, helper);
  console.log('run.ts：新增 grantRelicFromAncientGroups');
}

// 2.2 applyRelicRunEffect 的 grant_relic 支持 ancient_groups
const oldEffectGrant = `    case 'grant_relic': {
      const n = Math.max(1, num('count', 1));
      let got = 0;
      for (let i = 0; i < n; i++) {
        const r = grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (r) { got++; run.log.push(\`遗物「\${relic.zh}」额外获得遗物「\${r.zh}」\`); }
      }
      return got > 0;
    }`;
const newEffectGrant = `    case 'grant_relic': {
      const n = Math.max(1, num('count', 1));
      let got = 0;
      for (let i = 0; i < n; i++) {
        // v77：涅奥骨骰等「获得 N 件随机涅奥遗物」支持按先古组抽取
        const r = e.ancient_groups
          ? grantRelicFromAncientGroups(data, run, rng, e.ancient_groups as string[])
          : grantRandomRelic(data, run, rng, e.rarity as string | undefined);
        if (r) { got++; run.log.push(\`遗物「\${relic.zh}」额外获得遗物「\${r.zh}」\`); }
      }
      return got > 0;
    }`;
if (run.includes(oldEffectGrant)) {
  run = run.replace(oldEffectGrant, newEffectGrant);
  console.log('run.ts：grant_relic（遗物效果）支持 ancient_groups');
} else console.log('⚠ grant_relic（遗物效果）锚点未命中');

// 2.3 applyRunEffects 的 grant_relic 也支持
const oldRunGrant = `      case 'grant_relic': {
        // v76：事件给遗物默认走 Event 池（e.pool === 'event'）；指定 common/uncommon/rare 时按品质随机
        const want = e.rarity as string | undefined;
        let relic: RelicDef | null = null;
        if (e.pool === 'event' && (!want || want === 'random')) {
          relic = pickRelicFromPool(data, run, rng, 'event');
        } else {
          relic = grantRandomRelic(data, run, rng, want);
        }
        if (relic) notes.push(\`获得遗物「\${relic.zh}」\`);
        break;
      }`;
const newRunGrant = `      case 'grant_relic': {
        // v76：事件给遗物默认走 Event 池（e.pool === 'event'）；指定 common/uncommon/rare 时按品质随机
        const want = e.rarity as string | undefined;
        let relic: RelicDef | null = null;
        if (e.ancient_groups) {
          relic = grantRelicFromAncientGroups(data, run, rng, e.ancient_groups as string[]);
        } else if (e.pool === 'event' && (!want || want === 'random')) {
          relic = pickRelicFromPool(data, run, rng, 'event');
        } else {
          relic = grantRandomRelic(data, run, rng, want);
        }
        if (relic) notes.push(\`获得遗物「\${relic.zh}」\`);
        break;
      }`;
if (run.includes(oldRunGrant)) {
  run = run.replace(oldRunGrant, newRunGrant);
  console.log('run.ts：grant_relic（applyRunEffects）支持 ancient_groups');
} else console.log('⚠ grant_relic（applyRunEffects）锚点未命中');
writeFileSync(`${SRC}/run.ts`, run, 'utf8');

// ───────── 3) 测试：删医疗包测试，加涅奥骨骰测试 ─────────
const tp = `${TESTS}/relicFaithful.test.ts`;
let t = readFileSync(tp, 'utf8');
const medicalTest = `test('医疗包：状态牌可以打出并进入消耗堆', () => {
  const { state, rng } = openBattle(['relic_medical_kit']);
  const dazed = makeCard('status_dazed');
  state.hand = [dazed];
  state.energy = 99;
  const r = playCard(data, state, rng, dazed, null, newTracker());
  assert.equal(r.ok, true, '医疗包应允许打出状态牌');
  assert.ok(state.exhaustPile.some((c) => c.defId === 'status_dazed'), '打出的状态牌应进入消耗堆');
});

`;
if (t.includes(medicalTest)) {
  t = t.replace(medicalTest, '');
  console.log('测试：已删除医疗包测试（遗物按用户要求删除）');
}
if (!t.includes('涅奥骨骰')) {
  t += `
// ─────────── v77：涅奥骨骰（先古）───────────
test('涅奥骨骰：拾取时获得 2 件随机涅奥遗物 + 1 张随机诅咒', () => {
  const rng = new Rng(7777);
  const run = createRun(data, { classId: 'sword', seed: 7777, ascension: 0, rng });
  const deckBefore = run.deck.length;
  const relicsBefore = run.relics.length;
  run.relicChoices = ['relic_neows_bones'];
  const ok = takeRelicChoice(data, run, rng, 'relic_neows_bones');
  assert.ok(ok, '应成功获得涅奥骨骰');
  const gained = run.relics.slice(relicsBefore);
  assert.equal(gained.length, 3, \`应获得骨骰本体 + 2 件涅奥遗物，实际 \${gained.length}\`);
  for (const id of gained.slice(1)) {
    const r = data.relics.get(id);
    assert.ok(r && r.ancient_group, \`额外遗物 \${id} 应来自涅奥池\`);
  }
  assert.ok(run.deck.length === deckBefore + 1, '应加入 1 张随机诅咒');
});
`;
}
writeFileSync(tp, t, 'utf8');
console.log('测试：已加涅奥骨骰测试');
