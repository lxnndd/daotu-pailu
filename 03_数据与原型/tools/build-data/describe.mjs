// 描述生成工具（从 effects 反推生成卡牌/招式/遗物/条件的中英文描述）

export function createDescribers(ctx) {
  const { statusById, summonById, cardById, keywordById, balance } = ctx;

const TARGET_ZH = { target: '', all_enemies: '对所有敌人', self: '', random_enemy: '对随机敌人', attacker: '对攻击者' };
const TARGET_EN = { target: '', all_enemies: ' to ALL enemies', self: '', random_enemy: ' to a random enemy', attacker: ' to the attacker' };

function statusName(id, lang) {
  const s = statusById.get(id);
  if (!s) throw new Error(`未定义的状态: ${id}`);
  return lang === 'zh' ? s.zh : s.en;
}

function describeOne(e, lang) {
  const zh = lang === 'zh';
  const gap = zh ? '' : ' ';
  switch (e.op) {
    case 'damage': {
      if (e.amount_from_hp_lost !== undefined) {
        const capTxt = e.cap !== undefined ? (zh ? `，上限 ${e.cap}` : ` (max ${e.cap})`) : '';
        return zh
          ? `造成（已损失生命 × ${e.amount_from_hp_lost}${capTxt}）点伤害`
          : `Deal damage equal to ${e.amount_from_hp_lost * 100}% of your missing HP${capTxt}`;
      }
      if (typeof e.amount_from === 'string') {
        const mul = e.multiplier && e.multiplier !== 1 ? ` × ${e.multiplier}` : '';
        if (e.amount_from === 'draw_pile') {
          return zh ? `造成等同于抽牌堆剩余张数${mul}的伤害` : `Deal damage equal to your draw pile size${mul}`;
        }
        if (e.amount_from.startsWith('self.')) {
          const nm = statusName(e.amount_from.slice(5), lang);
          return zh ? `造成等同于你的${nm}层数${mul}的伤害` : `Deal damage equal to your ${nm}${mul}`;
        }
      }
      if (e.per_energy) return zh ? `每点能量造成 ${e.amount} 点伤害` : `Deal ${e.amount} damage per Energy spent`;
      if (typeof e.times_from === 'string') {
        const capTxt = e.times_cap !== undefined ? (zh ? `（上限 ${e.times_cap} 次）` : ` (max ${e.times_cap})`) : '';
        if (e.times_from === 'attacks_played_this_turn') {
          const bonus = e.times_bonus ?? 0;
          const bonusTxt = bonus > 0 ? ` + ${bonus}` : '';
          return zh
            ? `造成 ${e.amount} 点伤害，次数为本回合已打出攻击牌数${bonusTxt}${capTxt}`
            : `Deal ${e.amount} damage (${bonus > 0 ? `${bonus} + ` : ''}Attacks played this turn${capTxt})`;
        }
        return zh ? `造成 ${e.amount} 点伤害（动态次数${capTxt}）` : `Deal ${e.amount} damage (variable hits${capTxt})`;
      }
      const multi = e.times > 1 ? (zh ? `，共 ${e.times} 次` : ` ${e.times} times`) : '';
      const ls = e.lifesteal ? (zh ? '，并回复等量生命' : ' and heal that much') : '';
      if (zh) {
        const prefix = e.target === 'all_enemies' ? '对所有敌人' : e.target === 'random_enemy' ? '对一名随机敌人' : '';
        const base = `${prefix}造成 ${e.amount} 点伤害`;
        return base + multi + ls;
      }
      return `Deal ${e.amount} damage${TARGET_EN[e.target] || ''}${multi}${ls}`;
    }
    case 'damage_random_range':
      return zh ? `造成 ${e.min}~${e.max} 点随机伤害` : `Deal ${e.min}-${e.max} random damage`;
    case 'lose_hp':
      return zh ? `失去 ${e.amount} 点生命` : `Lose ${e.amount} HP`;
    case 'potion_slots':
      return zh ? `获得 ${e.amount ?? 1} 个药水栏位` : `Gain ${e.amount ?? 1} potion slot(s)`;
    case 'heal':
      return zh ? `回复 ${e.amount} 点生命` : `Heal ${e.amount} HP`;
    case 'block':
      return zh ? `获得 ${e.amount} 点格挡` : `Gain ${e.amount} Block`;
    case 'block_next_turn':
      if (e.from_current_block) {
        return zh ? '下回合开始时获得等同于当前格挡的格挡' : 'Next turn, gain Block equal to your current Block';
      }
      return zh ? `下回合开始时获得 ${e.amount} 点格挡` : `Gain ${e.amount} Block at the start of your next turn`;
    case 'block_from_stat':
      return zh
        ? `获得（当前格挡 × ${e.multiplier} + ${e.flat}）点格挡`
        : `Gain Block equal to （current Block × ${e.multiplier} + ${e.flat}）`;
    case 'block_per_unused_energy':
      return zh ? `每点未使用的能量转化为 ${e.amount} 点格挡` : `Gain ${e.amount} Block per unused Energy`;
    case 'apply_status': {
      const s = statusById.get(e.status);
      const name = statusName(e.status, lang);
      if (e.status === 'poison_death_spread' && (e.stacks ?? 1) > 1) {
        return zh
          ? `中毒的敌人死亡时，将其中毒层数的 ${e.stacks} 倍施加给所有其他敌人`
          : `When a poisoned enemy dies, apply ${e.stacks}x its Poison to all other enemies`;
      }
      // 能力牌衍生的持续效果：用模板展开，避免玩家看到"获得 1 层力道精通"
      const tpl = zh ? s.power_template_zh : s.power_template_en;
      if (tpl && (e.target === 'self' || e.target === 'target')) {
        return tpl.replace(/\{stacks\}/g, e.stacks).replace(/[。.]\s*$/, '');
      }
      // 力量 / 敏捷 用「点」，其余用「层」
      const unit = ['strength', 'dexterity'].includes(e.status) ? (zh ? '点' : '') : (zh ? '层' : '');
      const rawStacks = Number(e.stacks ?? 0);
      const isNeg = rawStacks < 0 || e.negative === true;
      const absStacks = Math.abs(rawStacks);
      if (isNeg) {
        if (e.target === 'self') return zh ? `失去 ${absStacks} ${unit}${name}` : `Lose ${absStacks} ${name}`;
        if (e.target === 'all_enemies') return zh ? `使所有敌人降低 ${absStacks} ${unit}${name}` : `Reduce ALL enemies' ${name} by ${absStacks}`;
        return zh ? `使目标降低 ${absStacks} ${unit}${name}` : `Reduce target's ${name} by ${absStacks}`;
      }
      if (e.target === 'self' && !s.is_debuff) return zh ? `获得 ${e.stacks} ${unit}${name}` : `Gain ${e.stacks} ${name}`;
      if (e.target === 'all_enemies') return zh ? `对所有敌人施加 ${e.stacks} ${unit}${name}` : `Apply ${e.stacks} ${name} to ALL enemies`;
      return zh ? `施加 ${e.stacks} ${unit}${name}` : `Apply ${e.stacks} ${name}`;
    }
    case 'cleanse':
      return zh ? '移除自身所有减益' : 'Remove all your debuffs';
    case 'remove_status':
      return zh ? `清除自身的${statusName(e.status, 'zh')}` : `Remove its own ${statusName(e.status, 'en')}`;
    case 'draw':
      return e.count_from_discarded
        ? (zh ? '抽等量的牌' : 'Draw that many cards')
        : (zh ? `抽 ${e.count} 张牌` : `Draw ${e.count} card(s)`);
    case 'discard':
      return (e.mode === 'all' || e.count === 'all')
        ? (zh ? '弃掉所有手牌' : 'Discard your entire hand')
        : (zh ? `弃 ${e.count} 张牌` : `Discard ${e.count} card(s)`);
    case 'gain_energy':
      return zh ? `获得 ${e.amount} 点能量` : `Gain ${e.amount} Energy`;
    case 'gain_gold':
      return zh ? `获得 ${e.amount} 金币` : `Gain ${e.amount} Gold`;
    case 'exhaust':
      if (e.target === 'hand') {
        return e.mode === 'all'
          ? (zh ? '消耗手中所有牌' : 'Exhaust your entire hand')
          : (zh ? `消耗手中 ${e.count || 1} 张牌` : `Exhaust ${e.count || 1} card(s) in your hand`);
      }
      return zh ? '消耗' : 'Exhaust';
    case 'reclaim':
      return zh ? `从消耗堆取回 ${e.count} 张牌` : `Return ${e.count} card(s) from the exhaust pile`;
    case 'summon': {
      const u = summonById.get(e.unit);
      const nm = u ? (zh ? u.zh : u.en) : e.unit;
      // 把被召唤单位**自己的效果**展开写在卡面上。
      // 否则「护体符」这种卡只写「召唤 1 个护符」，玩家根本看不出护符是干什么的
      // （用户 m06114：「护符的牌看不见具体的效果，应该详细展开」）。
      const detail = (u ? ((zh ? u.zh_desc : u.en_desc) ?? '') : '').replace(/[。.]\s*$/, '');
      const head = zh ? `召唤 ${e.count} 个${nm}` : `Summon ${e.count} ${nm}`;
      return detail ? `${head}（${detail}）` : head;
    }
    case 'discover': {
      const n = e.count ?? 3;
      const k = typeof e.choose === 'number' ? e.choose : (typeof e.pick === 'number' ? e.pick : 1);
      const tZh = e.card_type === 'attack' ? '攻击牌' : e.card_type === 'skill' ? '技能牌' : e.card_type === 'power' ? '能力牌' : (e.class_filter === 'neutral' ? '无色牌' : '牌');
      const tEn = e.card_type === 'attack' ? 'Attack cards' : e.card_type === 'skill' ? 'Skill cards' : e.card_type === 'power' ? 'Power cards' : (e.class_filter === 'neutral' ? 'Colorless cards' : 'cards');
      const otherZh = e.class_filter === 'other' ? '其他角色的' : '';
      const otherEn = e.class_filter === 'other' ? ' from other characters' : '';
      const freeZh = e.free ? '，本回合免费打出' : '';
      const freeEn = e.free ? ', free to play this turn' : '';
      const upZh = e.upgraded ? '（升级版）' : '';
      const upEn = e.upgraded ? ' (upgraded)' : '';
      return zh
        ? `从 ${n} 张${otherZh}${tZh}中选 ${k} 张加入手牌${upZh}${freeZh}。`
        : `Choose ${k} of ${n} ${tEn}${otherEn} and add to your hand${upEn}${freeEn}.`;
    }
    case 'upgrade_card':
      return e.scope === 'all' ? (zh ? '本场战斗中升级手中所有牌' : 'Upgrade all cards in your hand for the rest of combat') : (zh ? '升级一张牌' : 'Upgrade a card');
    case 'conditional': {
      const condZh = condText(e.if, 'zh');
      const condEn = condText(e.if, 'en');
      const thenZh = e.then.map((x) => describeOne(x, 'zh')).join('，');
      const thenEn = e.then.map((x) => describeOne(x, 'en')).join('; ');
      if (e.else && e.else.length) {
        const elseZh = e.else.map((x) => describeOne(x, 'zh')).join('，');
        const elseEn = e.else.map((x) => describeOne(x, 'en')).join('; ');
        return zh ? `若${condZh}，则${thenZh}；否则${elseZh}` : `If ${condEn}, ${thenEn}; otherwise ${elseEn}`;
      }
      // 无 else 分支 = 追加效果（"额外…"），而不是替代
      return zh ? `若${condZh}，额外${thenZh}` : `If ${condEn}, additionally ${thenEn}`;
    }
    case 'repeat': {
      const inner = e.effects.map((x) => describeOne(x, zh ? 'zh' : 'en')).join(zh ? '，' : '; ');
      if (e.times_from) {
        const t = e.times_from;
        if (t.type === 'per_energy') {
          return zh ? `每点能量重复 1 次：${inner}` : `Repeat once per Energy spent: ${inner}`;
        }
        return zh
          ? `本回合每打出 1 张攻击牌就重复 1 次（上限 ${t.max} 次）：${inner}`
          : `Repeat once per Attack played this turn (max ${t.max}): ${inner}`;
      }
      return zh ? `重复 ${e.times} 次：${inner}` : `Repeat ${e.times} time(s): ${inner}`;
    }
    case 'scale': {
      const inner = e.effects.map((x) => describeOne(x, zh ? 'zh' : 'en')).join(zh ? '，' : '; ');
      return zh ? `每${condText(e.per, 'zh')}，${inner}` : `For each ${condText(e.per, 'en')}, ${inner}`;
    }
    case 'on_kill': {
      const inner = e.effects.map((x) => describeOne(x, zh ? 'zh' : 'en')).join(zh ? '，' : '; ');
      return zh ? `若击杀目标，${inner}` : `If this kills the target, ${inner}`;
    }
    case 'cost_zero_if_only_card':
      return zh ? '若它是你手中唯一的一张牌，费用变为 0' : 'Costs 0 if it is the only card in your hand';
    case 'turn_end_self_damage':
      return zh ? `回合结束时受到 ${e.amount} 点伤害` : `At the end of your turn, take ${e.amount} damage`;
    case 'discard_self_at_turn_end':
      return zh ? '回合结束时弃掉' : 'Discard at the end of your turn';
    case 'lose_energy_if_in_hand_at_turn_end':
      return zh ? `回合结束时若在手中，失去 ${e.amount} 点能量` : `At end of turn, if in hand, lose ${e.amount} Energy`;
    case 'self_damage_if_in_hand_at_turn_end':
      return zh ? `回合结束时若在手中，受到 ${e.amount} 点伤害` : `At end of turn, if in hand, take ${e.amount} damage`;
    case 'reduce_draw_this_combat':
      return zh ? `战斗开始时抽牌 -${e.amount}（本场战斗）` : `Draw ${e.amount} fewer card at the start of combat`;
    case 'sacrifice_summon':
      return e.damage_from_hp
        ? (zh ? '消灭 1 个召唤物，对所有敌人造成等同于其生命值的伤害' : 'Destroy a summon; deal damage equal to its HP to ALL enemies')
        : (zh ? '消灭 1 个召唤物' : 'Destroy a summon');
    case 'summons_act_now':
      return zh ? '你的召唤物立即行动一次' : 'Your summons act immediately';
    case 'summon_random': {
      // 随机召唤也要写清楚是「符」还是「随从」—— 两套体系必须一眼可分（用户 m05865）
      const kindZh = e.kind === 'rune' ? '符' : e.kind === 'minion' ? '随从' : '单位';
      const kindEn = e.kind === 'rune' ? 'runes' : e.kind === 'minion' ? 'minions' : 'units';
      return zh ? `召唤 ${e.count} 个随机${kindZh}` : `Summon ${e.count} random ${kindEn}`;
    }
    case 'copy_card_in_hand':
      return zh ? `复制手中 ${e.count} 张牌` : `Copy ${e.count} card(s) in your hand`;
    case 'damage_per_summon':
      return e.target === 'all_enemies'
        ? (zh ? `每有 1 个召唤物，对所有敌人造成 ${e.amount} 点伤害` : `Deal ${e.amount} damage to ALL enemies per summon you control`)
        : (zh ? `每有 1 个召唤物，造成 ${e.amount} 点伤害` : `Deal ${e.amount} damage per summon you control`);
    case 'damage_per_status': {
      const nm = statusName(e.status, lang);
      const zhScale = e.multiplier === 1 ? '' : ` ${e.multiplier} 倍`;
      const enScale = e.multiplier === 1 ? '' : ` times ${e.multiplier}`;
      return e.target === 'all_enemies'
        ? (zh
          ? `对所有敌人造成等同于其${nm}层数${zhScale}的伤害`
          : `Deal damage equal to each enemy's ${nm}${enScale} to ALL enemies`)
        : (zh
          ? `造成等同于目标${nm}层数${zhScale}的伤害`
          : `Deal damage equal to the target's ${nm}${enScale}`);
    }
    case 'double_status':
      return zh ? `使目标的${statusName(e.status, 'zh')}层数翻倍` : `Double the target's ${statusName(e.status, 'en')}`;
    case 'exhaust_hand_deal_damage': {
      const per = e.damage_per_card ?? e.amount;
      return zh
        ? `消耗手中所有牌，每张对所有敌人造成 ${per} 点伤害`
        : `Exhaust your hand; deal ${per} damage to ALL enemies per card`;
    }
    case 'heal_summons':
      return zh ? `你的召唤物回复 ${e.amount} 点生命` : `Your summons heal ${e.amount} HP`;
    case 'cost_reduction_if_no_summons':
      return zh ? `若你没有召唤物，费用 -${e.amount}` : `Costs ${e.amount} less if you have no summons`;
    case 'heal_pct_hp_lost':
      return zh ? `回复已损失生命的 ${e.pct}%` : `Heal ${e.pct}% of your missing HP`;
    case 'damage_from_block': {
      const sc = e.multiplier === 1 ? '' : (zh ? ` ${e.multiplier} 倍` : ` ×${e.multiplier}`);
      const tail = e.consume ? (zh ? '，然后消耗你所有格挡' : ', then lose all your Block') : '';
      return e.target === 'all_enemies'
        ? (zh ? `对所有敌人造成等同于你格挡值${sc}的伤害${tail}` : `Deal damage equal to your Block${sc} to ALL enemies${tail}`)
        : (zh ? `造成等同于你格挡值${sc}的伤害${tail}` : `Deal damage equal to your Block${sc}${tail}`);
    }
    case 'damage_from_status': {
      const nm = statusName(e.status, lang);
      const sc = e.multiplier === 1 ? '' : (zh ? ` ${e.multiplier} 倍` : ` ×${e.multiplier}`);
      return e.target === 'all_enemies'
        ? (zh ? `对所有敌人造成等同于你${nm}层数${sc}的伤害` : `Deal damage equal to your ${nm}${sc} to ALL enemies`)
        : (zh ? `造成等同于你${nm}层数${sc}的伤害` : `Deal damage equal to your ${nm}${sc}`);
    }
    case 'damage_per_block':
      return e.target === 'all_enemies'
        ? (zh ? `每 ${e.per} 点格挡，对所有敌人额外造成 ${e.amount} 点伤害` : `Deal ${e.amount} more damage to ALL enemies per ${e.per} Block`)
        : (zh ? `每 ${e.per} 点格挡额外造成 ${e.amount} 点伤害` : `Deal ${e.amount} more damage per ${e.per} Block`);
    case 'double_block':
      return zh ? '你的格挡翻倍' : 'Double your Block';
    case 'block_from_hp_lost':
      return zh ? `获得等同于已损失生命 ${e.ratio * 100}% 的格挡` : `Gain Block equal to ${e.ratio * 100}% of your missing HP`;
    case 'exhaust_hand_of_type_block':
      return zh
        ? `消耗手中所有非攻击牌，每张获得 ${e.block_per_card} 点格挡`
        : `Exhaust all non-Attack cards in your hand; gain ${e.block_per_card} Block per card`;
    case 'add_random_card': {
      const typeZh = e.type === 'attack' ? '攻击牌' : e.type === 'skill' ? '技能牌' : e.type === 'power' ? '能力牌' : '牌';
      const typeEn = e.type === 'attack' ? 'Attack' : e.type === 'skill' ? 'Skill' : e.type === 'power' ? 'Power' : 'card';
      const rarZh = e.rarity === 'rare' ? '稀有' : '';
      const rarEn = e.rarity === 'rare' ? 'Rare ' : '';
      const whatZh = e.class_filter === 'neutral' && e.cost_max === 0 ? ' 0 费无色牌'
        : e.class_filter === 'neutral' ? '无色牌'
        : e.cost_max === 0 ? ' 0 费牌'
        : `${rarZh}${typeZh}`;
      const whatEn = e.class_filter === 'neutral' && e.cost_max === 0 ? '0-cost Colorless cards'
        : e.class_filter === 'neutral' ? 'Colorless cards'
        : e.cost_max === 0 ? '0-cost cards'
        : `${rarEn}${typeEn}s`;
      const upZh = e.upgraded ? '（已升级）' : '';
      const upEn = e.upgraded ? 'Upgraded ' : '';
      const destZh = e.to === 'draw_pile' ? '洗入抽牌堆' : e.to === 'discard_pile' ? '放入弃牌堆' : '加入手牌';
      const destEn = e.to === 'draw_pile' ? 'into your draw pile' : e.to === 'discard_pile' ? 'into your discard pile' : 'to your hand';
      const freeZh = e.free ? '，本场免费打出' : e.freeTurn ? '，本回合免费打出' : '';
      const freeEn = e.free ? ', free to play this combat' : e.freeTurn ? ', free to play this turn' : '';
      return zh
        ? `将 ${e.count} 张随机${whatZh}${upZh}${destZh}${freeZh}`
        : `Add ${e.count} random ${upEn}${whatEn} ${destEn}${freeEn}.`;
    }
    case 'damage_from_curse_count':
      return zh ? `造成（你牌组中的诅咒数 × ${e.amount}）点伤害` : `Deal damage equal to ${e.amount}× the number of Curses in your deck`;
    case 'lose_half_current_hp':
      return zh ? '失去一半当前生命' : 'Lose half your current HP';
    case 'max_hp':
      return zh ? `最大生命 ${e.amount >= 0 ? '+' : ''}${e.amount}` : `Raise Max HP by ${e.amount}`;
    case 'add_card': {
      const c = cardById.get(e.card_id);
      const nm = c ? (zh ? c.zh : c.en) : e.card_id;
      const n = e.count ?? 1;
      const where =
        e.to === 'discard_pile' ? (zh ? '弃牌堆' : 'discard pile')
        : e.to === 'draw_pile' ? (zh ? '抽牌堆' : 'draw pile')
        : (zh ? '手牌' : 'hand');
      return zh ? `将 ${n} 张「${nm}」洗入你的${where}` : `Shuffle ${n} ${nm} into your ${where}`;
    }
    case 'summon_enemy': {
      const en = ctx.enemyById.get(e.enemy);
      const nm = en ? (zh ? en.zh : en.en) : e.enemy;
      return zh ? `召唤 ${e.count ?? 1} 个${nm}` : `Summon ${e.count ?? 1} ${nm}`;
    }
    case 'buff_minion': {
      const who = e.mode === 'all' ? (zh ? '所有随从' : 'all minions') : (zh ? '一个随从' : 'a minion');
      const bits = [];
      if (e.atk) bits.push(zh ? `+${e.atk} 攻击` : `+${e.atk} Attack`);
      if (e.hp) bits.push(zh ? `+${e.hp} 生命` : `+${e.hp} Health`);
      return zh ? `使${who}获得 ${bits.join(' 与 ')}。` : `Give ${who} ${bits.join(' and ')}.`;
    }
    case 'heal_minion': {
      const who = e.mode === 'all' ? (zh ? '所有随从' : 'all minions') : (zh ? '一个随从' : 'a minion');
      return zh ? `为${who}回复 ${e.amount} 点生命。` : `Restore ${e.amount} Health to ${who}.`;
    }
    case 'ready_minion': {
      const who = e.mode === 'all' ? (zh ? '所有随从' : 'all minions') : (zh ? '一个随从' : 'a minion');
      return zh ? `使${who}立刻可以攻击。` : `Give ${who} the ability to attack now.`;
    }
    // ── 2026-10-22 五职业卡池/遗物重做时新增的 op 描述（图鉴不再显示「未实现描述」）──
    case 'temp_strength':
      return zh ? `本回合获得 ${e.amount} 点力量。` : `Gain ${e.amount} Strength this turn.`;
    case 'retaliate_next':
      return zh ? `下回合开始时对随机敌人造成 ${e.amount} 点伤害。` : `At the start of your next turn, deal ${e.amount} damage to a random enemy.`;
    case 'status_if_in_hand_at_turn_end': {
      const nm = statusName(e.status, lang);
      return zh ? `回合结束时若这张牌在手中，获得 ${e.stacks ?? 1} 层${nm}。` : `At end of turn, if this is in your hand, gain ${e.stacks ?? 1} ${nm}.`;
    }
    case 'damage_per_hand_at_turn_end':
      return zh ? `回合结束时，每张手牌失去 ${e.amount ?? 1} 点生命。` : `At end of turn, lose ${e.amount ?? 1} HP per card in hand.`;
    case 'refresh_rune':
      return zh ? '将随机一张符的持续时间补满。' : 'Refill a random rune to full duration.';
    case 'refresh_all_runes':
      return zh ? '将所有符的持续时间补满。' : 'Refill all runes to full duration.';
    case 'trigger_rune':
      return zh ? '使随机一张符立刻触发一次效果。' : 'Trigger a random rune immediately.';
    case 'trigger_all_runes':
      return zh ? '使所有符立刻触发一次效果。' : 'Trigger all runes immediately.';
    case 'hasten_charge':
      return zh ? `使所有充能型符的触发回合提前 ${e.amount ?? 1} 回合。` : `Hasten all charging runes by ${e.amount ?? 1} turn(s).`;
    case 'destroy_random_rune':
      return zh ? '随机消灭 1 张符。' : 'Destroy a random rune.';
    case 'reduce_summon_slot':
      return zh ? `随从上限 -${e.amount ?? 1}。` : `Reduce your minion limit by ${e.amount ?? 1}.`;
    case 'trigger_poison_once':
      return zh ? '立刻触发敌方全体中毒层数一次。' : 'Immediately trigger all enemies\' Poison once.';
    case 'detonate_poison':
      return zh ? '立即结算目标身上的全部中毒伤害，并清除中毒层数。' : 'Detonate all Poison on the target, then remove it.';
    case 'transfer_poison':
      return zh ? `将目标最多 ${e.amount ?? 4} 层中毒转移到随机另一个敌人身上。` : `Transfer up to ${e.amount ?? 4} Poison from the target to another random enemy.`;
    case 'exhaust_status_and_curses':
      return zh ? '消耗手中所有状态牌与诅咒牌，每消耗 1 张抽 1 张牌。' : 'Exhaust all Status and Curse cards in your hand; draw 1 card per card Exhausted.';
    case 'remove_one_debuff':
      return zh ? '移除自身 1 个减益效果。' : 'Remove 1 debuff from yourself.';
    case 'remove_all_debuffs':
      return zh ? '移除自身所有减益效果。' : 'Remove all debuffs from yourself.';
    case 'block_per_curse':
      return zh ? `每有 1 个诅咒，获得 ${e.amount} 点格挡。` : `Gain ${e.amount} Block per Curse in your deck.`;
    case 'damage_per_curse':
      return zh ? `每有 1 个诅咒，${e.target === 'all_enemies' ? '对所有敌人' : ''}造成 ${e.amount} 点伤害。` : `Deal ${e.amount} damage ${e.target === 'all_enemies' ? 'to ALL enemies ' : ''}per Curse in your deck.`;
    case 'max_hp_per_curse':
      return zh ? `每有 1 个诅咒，最大生命 +${e.amount}。` : `Raise Max HP by ${e.amount} per Curse in your deck.`;
    case 'heal_from_block':
      return zh ? '回复等同于当前格挡的生命。' : 'Heal HP equal to your current Block.';
    case 'self_damage_to_strength':
      return zh ? `本回合每次失去生命时获得 ${e.amount ?? 1} 点力量。` : `This turn, gain ${e.amount ?? 1} Strength whenever you lose HP.`;
    case 'strength_from_block':
      return zh ? '每 5 点格挡获得 1 点力量（本回合）。' : 'Gain 1 Strength per 5 Block (this turn).';
    case 'retaliate_on_hurt':
      return zh ? `本回合内第一次受到伤害时，对攻击者造成 ${e.amount} 点伤害。` : `The first time you take damage this turn, deal ${e.amount} damage back to the attacker.`;
    case 'revive':
      return zh ? `死亡时以 ${e.hp_pct ?? 50}% 生命复活（每局 1 次）。` : `When you would die, revive with ${e.hp_pct ?? 50}% HP (once per run).`;
    case 'buff_summons': {
      const bits = [];
      if (e.atk) bits.push(zh ? `+${e.atk} 攻击` : `+${e.atk} Attack`);
      if (e.hp) bits.push(zh ? `+${e.hp} 生命` : `+${e.hp} Health`);
      return zh ? `使所有随从获得 ${bits.join(' 与 ')}。` : `Give all minions ${bits.join(' and ')}.`;
    }
    // 2026-10-22 STS2 导入 / 机制补齐时新增的 op 描述
    case 'damage_then_block':
      return zh ? `造成 ${e.amount} 点伤害，并获得等同于实际伤害的格挡。` : `Deal ${e.amount} damage and gain Block equal to the damage dealt.`;
    case 'damage_per_cards_played':
      return (e.amount ?? 1) === 1
        ? (zh ? '造成等同于本场战斗已打出牌数的伤害。' : 'Deal damage equal to the number of cards played this combat.')
        : (zh ? `造成（本场战斗已打出牌数 × ${e.amount}）点伤害。` : `Deal damage equal to ${e.amount}× the cards played this combat.`);
    case 'attack_damage_aoe':
      return zh ? `造成 ${e.amount} 点伤害，并对其他所有敌人造成等量伤害。` : `Deal ${e.amount} damage; other enemies take the same damage.`;
    case 'delay_damage':
      return zh ? `${e.turns ?? 3} 回合后对所有敌人造成 ${e.amount ?? 40} 点伤害。` : `After ${e.turns ?? 3} turns, deal ${e.amount ?? 40} damage to ALL enemies.`;
    // 2026-10-22 v48 造牌批：先古牌 / 遗物专属牌的 op 描述
    case 'upgrade_starter_relics':
      return zh ? '将你的初始遗物替换为先古强化版本。' : 'Replace your starter relic with its Ancient version.';
    case 'upgrade_all_cards':
      return zh ? '本场战斗中升级你的所有牌。' : 'Upgrade ALL your cards for the rest of combat.';
    case 'reclaim_discard':
      return zh ? `从弃牌堆取回 ${e.count ?? 1} 张牌加入手牌。` : `Put ${e.count ?? 1} card(s) from your discard pile into your hand.`;
    case 'next_turn_draw':
      return zh ? `下回合额外抽 ${e.count ?? 1} 张牌。` : `Next turn, draw ${e.count ?? 1} additional card(s).`;
    case 'next_turn_energy':
      return zh ? `下回合开始时获得 ${e.amount ?? 1} 点能量。` : `Next turn, gain ${e.amount ?? 1} Energy.`;
    case 'heal_pct_max':
      return zh ? `回复最大生命值的 ${e.pct ?? 50}%。` : `Heal ${e.pct ?? 50}% of your Max HP.`;
    case 'extra_turn':
      return zh ? '额外进行一个回合。' : 'Take an extra turn.';
    case 'search_draw_pile': {
      const t = e.card_type === 'attack' ? (zh ? '攻击牌' : 'Attack') : e.card_type === 'skill' ? (zh ? '技能牌' : 'Skill') : (zh ? '牌' : 'card');
      return zh ? `从抽牌堆检索 1 张${t}加入手牌。` : `Search your draw pile for a ${t} and add it to your hand.`;
    }
    case 'enchant_random': {
      const kind = e.enchant === 'nimble' ? (zh ? '伶俐' : 'Nimble') : (zh ? '锋利' : 'Sharp');
      return zh ? `随机使 ${e.count ?? 1} 张牌获得「${kind} ${e.value ?? 3}」。` : `Enchant ${e.count ?? 1} random cards with ${kind} ${e.value ?? 3}.`;
    }
    // ── v79：中立牌 A/B 级改写新增的 op 描述（之前卡面显示「未实现描述」）──
    case 'play_random_drawpile':
      return zh ? `随机打出抽牌堆中的 ${e.count ?? 2} 张牌。` : `Play ${e.count ?? 2} random card(s) from your draw pile.`;
    case 'play_random_discard_attacks':
      return zh ? `随机打出弃牌堆中的 ${e.count ?? 3} 张攻击牌。` : `Play ${e.count ?? 3} random Attack(s) from your discard pile.`;
    case 'search_drawpile_choose': {
      const what = e.card_type === 'skill' ? '技能牌' : e.card_type === 'attack' ? '攻击牌' : '牌';
      return zh ? `从抽牌堆随机 ${e.count ?? 3} 张${what}中选 1 张加入手牌。` : `Choose 1 of ${e.count ?? 3} random ${e.card_type ?? 'card'}(s) from your draw pile to put into your hand.`;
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
      return zh ? `斩杀时，获得 ${e.amount ?? 20} 金币。` : `If this kills an enemy, gain ${e.amount ?? 20} Gold.`;
    case 'enchant_random_drawpile':
      return zh
        ? `使抽牌堆中 1 张随机牌获得「重放 ${e.value ?? 2}」（打出时额外结算 ${e.value ?? 2} 次）。`
        : `Give a random card in your draw pile Replay ${e.value ?? 2} (plays ${e.value ?? 2} extra time(s)).`;
    case 'play_random_from_draw':
      return zh ? `从抽牌堆随机打出 ${e.count ?? 1} 张牌。` : `Play ${e.count ?? 1} random card(s) from your draw pile.`;
    case 'block_per_hand':
      return zh ? `每有 1 张手牌获得 ${e.amount ?? 1} 点格挡。` : `Gain ${e.amount ?? 1} Block per card in your hand.`;
    case 'remove_cards':
      return zh ? `移除 ${e.count ?? 1} 张牌。` : `Remove ${e.count ?? 1} card(s).`;
    case 'damage_per_debuff':
      return zh ? `造成 ${e.amount ?? 0} 点伤害，目标身上每有 1 种减益则额外造成 ${e.bonus ?? 0} 点。` : `Deal ${e.amount ?? 0} damage plus ${e.bonus ?? 0} per debuff on the target.`;
    case 'draw_to_full':
      return zh ? '抽牌直到手牌上限。' : 'Draw until your hand is full.';
    case 'buff_all_summons': {
      const raceMeta = (balance.races ?? []).find((x) => x.id === e.race);
      const who = zh ? `你的所有${raceMeta ? raceMeta.zh : ''}随从` : `your ${raceMeta ? raceMeta.en + ' ' : ''}minions`;
      return zh ? `使${who}获得 +${e.atk ?? 0}/+${e.hp ?? 0}` : `Give ${who} +${e.atk ?? 0}/+${e.hp ?? 0}`;
    }
    case 'hand_cost_set': {
      const n = e.cost ?? 1;
      if (e.this_combat) {
        return zh ? `本场战斗中，将当前手牌中所有牌费用降为 ${n}。` : `Reduce the cost of ALL cards in your hand to ${n} this combat.`;
      }
      return zh ? `本回合手牌中所有牌费用降为 ${n}。` : `This turn, all cards in your hand cost ${n}.`;
    }
    case 'gain_random_potion':
      return zh ? `补充 ${e.count ?? 1} 瓶随机药水。` : `Gain ${e.count ?? 1} random potion(s).`;
    case 'strip_enemy_buffs':
      return zh ? '移除敌方全部增益效果。' : 'Remove all buffs from enemies.';
    case 'strip_enemy_block':
      return zh ? '移除敌方全部格挡。' : 'Remove all Block from enemies.';
    case 'reduce_hand_cost':
      return zh ? `手牌费用 -${e.amount ?? 1}。` : `Reduce cost of cards in hand by ${e.amount ?? 1}.`;
    case 'reclaim_from_pile':
      return zh ? `从弃牌堆或消耗堆取回 ${e.count ?? 1} 张牌加入手牌。` : `Return ${e.count ?? 1} card(s) to hand.`;
    case 'trigger_dot_once':
      return zh ? `触发敌方全体持续伤害效果 ${e.times ?? 1} 次。` : `Trigger enemy DoTs ${e.times ?? 1} time(s).`;
    case 'exhaust_curses_buff':
      return zh ? '消耗手中所有诅咒与状态牌并获得增益。' : 'Exhaust Curses/Statuses in hand for buffs.';
    case 'add_random_cards':
      return zh ? `将 ${e.count ?? 1} 张随机牌加入手牌。` : `Add ${e.count ?? 1} random card(s) to hand.`;
    case 'heal_all_friendly':
      return zh ? '为玩家与所有友方随从回复生命。' : 'Heal you and all friendly minions.';
    case 'next_turn_bonus':
      return zh ? '下回合获得额外能量或抽牌。' : 'Gain extra Energy/draw next turn.';
    case 'trigger_race_deathrattles':
      return zh ? '触发场上其他同族随从的死歌效果。' : 'Trigger Deathrattles of other minions of this race.';
    default:
      return zh ? `【未实现描述：${e.op}】` : `[undescribed: ${e.op}]`;
  }
}

/** 敌方招式的附加效果说明（伤害与格挡已由界面用数字单独展示，不重复）。 */
function moveEffectsText(m, lang) {
  const zh = lang === 'zh';
  const parts = [];
  for (const e of m.effects ?? []) {
    const t = describeOne(e, lang);
    if (t && !t.startsWith('【未实现')) parts.push(t);
  }
  return parts.join(zh ? '，' : ', ');
}

/** 敌方招式的完整说明：伤害 + 格挡 + 附加效果。 */
function moveDesc(m, lang) {
  const zh = lang === 'zh';
  const parts = [];
  if (m.damage) {
    const times = m.times > 1 ? (zh ? `，共 ${m.times} 次` : ` ${m.times} times`) : '';
    const pierce = m.ignore_block ? (zh ? '（无视格挡）' : ' (ignores Block)') : '';
    parts.push(zh ? `造成 ${m.damage} 点伤害${times}${pierce}` : `Deal ${m.damage} damage${times}${pierce}`);
  }
  if (m.block) parts.push(zh ? `获得 ${m.block} 点格挡` : `Gain ${m.block} Block`);
  const fx = moveEffectsText(m, lang);
  if (fx) parts.push(fx);
  return parts.join(zh ? '，' : ', ');
}

function condText(c, lang) {
  const zh = lang === 'zh';
  if (!c) return zh ? '条件满足' : 'the condition is met';
  switch (c.type) {
    case 'cards_played_this_turn': {
      const tZh = c.card_type === 'attack' ? '攻击牌' : c.card_type === 'skill' ? '技能牌' : c.card_type === 'power' ? '能力牌' : '牌';
      const tEn = c.card_type === 'attack' ? 'Attack' : c.card_type === 'skill' ? 'Skill' : c.card_type === 'power' ? 'Power' : 'card';
      if (c.max === 0) return zh ? `本回合未打出过${tZh}` : `you have not played a ${tEn} this turn`;
      const mn = typeof c.min === 'number' ? c.min : 1;
      if (c.max === mn) return zh ? `本回合已打出恰好 ${mn} 张${tZh}` : `you have played exactly ${mn} ${tEn}(s) this turn`;
      if (mn > 1) return zh ? `本回合已打出至少 ${mn} 张${tZh}` : `you have played at least ${mn} ${tEn}(s) this turn`;
      return zh ? `本回合已打出过${tZh}` : `you have played a ${tEn} this turn`;
    }
    case 'has_rune':
      return zh ? '场上存在你的符' : 'you control a Rune';
    case 'has_curse_in_hand':
      return zh ? '手牌中有诅咒牌' : 'you have a Curse in hand';
    case 'has_minion':
      return zh ? '场上存在你的随从' : 'you control a Minion';
    case 'distinct_rune_kinds':
      return zh ? `场上存在至少 ${c.min ?? 1} 种不同符箓` : `you control at least ${c.min ?? 1} distinct Runes`;
    case 'played_skill_this_turn':
      return zh ? `本回合已打出至少 ${c.min ?? 1} 张技能牌` : `you have played at least ${c.min ?? 1} Skill(s) this turn`;
    case 'played_attack_this_turn':
      return zh ? `本回合已打出至少 ${c.min ?? 1} 张攻击牌` : `you have played at least ${c.min ?? 1} Attack(s) this turn`;
    case 'no_hp_lost_last_turn':
      return zh ? '上回合未失去生命' : 'you lost no HP last turn';
    case 'self_hp_at_least_pct':
      return zh ? `你的生命不低于 ${c.value ?? 50}%` : `you are at or above ${c.value ?? 50}% HP`;
    case 'target_hp_below_pct':
      return zh ? `目标生命低于 ${c.value}%` : `the target is below ${c.value}% HP`;
    case 'self_hp_below_pct':
      return zh ? `你的生命低于 ${c.value}%` : `you are below ${c.value}% HP`;
    case 'cards_in_hand':
      return zh ? `手牌中有 ${c.min} 张牌` : `you have ${c.min} cards in hand`;
    case 'cards_in_deck_with_tag':
      return zh ? `牌组中含「${c.tag}」的牌` : `a card with tag "${c.tag}" in your deck`;
    case 'has_status':
      return zh ? `目标持有至少 ${c.min_stacks} 层${statusName(c.status_id, 'zh')}` : `the target has ${c.min_stacks} ${statusName(c.status_id, 'en')}`;
    case 'summon_count':
      return zh ? `召唤物数量不少于 ${c.min}` : `you control at least ${c.min} summons`;
    case 'energy_left':
      return zh ? `剩余能量不少于 ${c.min}` : `you have at least ${c.min} Energy`;
    case 'is_first_turn':
      return zh ? '这是第一回合' : 'it is the first turn';
    case 'target_is_elite_or_boss':
      return zh ? '目标为精英或 Boss' : 'the target is an Elite or Boss';
    case 'turn_number_at_most':
      return zh ? `回合数不超过 ${c.value}` : `it is turn ${c.value} or earlier`;
    case 'enemy_is_elite':
      return zh ? '这是精英战' : 'this is an Elite combat';
    // 2026-10-22 五职业重做 / STS2 导入时新增的条件
    case 'has_any_debuff':
      return zh ? '目标身上有任意减益' : 'the target has any debuff';
    case 'block_at_least':
      return zh ? `你有至少 ${c.value ?? c.amount ?? 10} 点格挡` : `you have at least ${c.value ?? c.amount ?? 10} Block`;
    case 'lost_hp_last_turn':
      return zh ? '上回合你失去过生命' : 'you lost HP last turn';
    case 'turn_number_at_least':
      return zh ? `回合数不少于 ${c.value}` : `it is turn ${c.value} or later`;
    case 'turn_number':
      return zh ? `这是第 ${c.value} 回合` : `it is turn ${c.value}`;
    // v55：中立牌按官方修正时新增的条件
    case 'hand_empty':
      return zh ? '你的手牌为空' : 'your hand is empty';
    case 'no_attack_in_hand':
      return zh ? '你的手中没有攻击牌' : 'you have no Attack cards in hand';
    default:
      return zh ? `【未实现条件：${c.type}】` : `[undescribed condition: ${c.type}]`;
  }
}

// 随从牌的关键词中文/英文说明（写在卡面上，玩家不必去猜 tag 是什么意思）
const MINION_KW = {
  taunt: { zh: '嘲讽：敌人必须先攻击它', en: 'Taunt: enemies must attack it first' },
  rush: { zh: '突袭：上场当回合即可攻击', en: 'Rush: can attack the turn it is played' },
  charge: { zh: '冲锋：上场当回合即可攻击', en: 'Charge: can attack the turn it is played' },
  lifesteal: { zh: '吸血：它造成的伤害回复你的生命', en: 'Lifesteal: damage it deals heals you' },
  unique: { zh: '唯一：同名随从只能存在一个', en: 'Unique: only one of its name may exist' },
  reborn: { zh: '复活：阵亡后满血返回战场一次', en: 'Reborn: revives once at full Health' },
  multi: { zh: '多重：攻击重复执行一次', en: 'Multi: the attack repeats' },
  overload: { zh: '过载：本回合获得额外能量，下回合锁定', en: 'Overload: extra Energy now, locked next turn' },
  divine_shield: { zh: '金身：抵消一次伤害', en: 'Divine Shield: negates one damage' },
  poisonous: { zh: '剧毒：造成伤害即消灭目标', en: 'Poisonous: destroys what it damages' },
  windfury: { zh: '狂风：每回合可攻击两次', en: 'Windfury: attacks twice per turn' },
};

function buildDesc(card, lang) {
  const key = lang === 'zh' ? 'zh_desc' : 'en_desc';
  // 显式写了 zh_desc/en_desc 就照用（允许空字符串：无特效随从卡面留空）
  if (typeof card[key] === 'string') return card[key];
  if (card.unplayable && (!card.effects || card.effects.length === 0)) {
    return lang === 'zh' ? '不可打出。' : 'Unplayable.';
  }
  // 随从牌：把数值与关键词（嘲讽/突袭/冲锋/吸血）写在卡面上，
  // 否则 effects 为空的随从牌会生成一句空描述，玩家看不出它是什么。
  if (card.type === 'minion') {
    const kw = (card.tags || [])
      .map((t) => MINION_KW[t])
      .filter(Boolean)
      .map((x) => (lang === 'zh' ? x.zh : x.en));
    // 数值不再重复写进描述 —— 卡面底部的 ⚔/♥ 角标已经显示了，这里只留关键词与战吼
    const head = '';
    const note = kw.length ? kw.join(lang === 'zh' ? '，' : ', ') + (lang === 'zh' ? '。' : '.') : '';
    const battlecry = (card.effects || []).map((e) => describeOne(e, lang)).join(lang === 'zh' ? '，' : '; ');
    // 机械族等「行动」效果（非战吼）也要写在卡面上，否则玩家看不到它会做什么
    let act = '';
    if (card.action && card.action.type !== 'attack') {
      if (card.action.type === 'energy') {
        act = lang === 'zh' ? `行动：获得 ${card.action.amount ?? 1} 点能量。` : `Act: gain ${card.action.amount ?? 1} Energy.`;
      } else if (card.action.type === 'random_buff') {
        act = lang === 'zh' ? `行动：随机获得 ${card.action.stacks ?? 1} 层力量或敏捷。` : `Act: gain ${card.action.stacks ?? 1} Strength or Dexterity at random.`;
      } else if (card.action.type === 'block') {
        act = lang === 'zh' ? `行动：获得 ${card.action.amount ?? 0} 点格挡。` : `Act: gain ${card.action.amount ?? 0} Block.`;
      }
    }
    const dr = (card.deathrattle || []).map((e) => describeOne(e, lang)).filter((x) => x && !x.startsWith('【未实现'));
    const drTxt = dr.length ? (lang === 'zh' ? '亡语：' : 'Deathrattle: ') + dr.join(lang === 'zh' ? '，' : '; ') + (lang === 'zh' ? '。' : '.') : '';
    const body = head + note + battlecry + act + drTxt;
    return body || (lang === 'zh' ? '上场站桩，等你指挥它攻击。' : 'A body on board, waiting for your orders.');
  }
  const parts = (card.effects || []).map((e) => describeOne(e, lang));
  let text = parts
    .join(lang === 'zh' ? '，' : '; ')
    .replace(/。\s*，/g, '，')
    .replace(/\.\s*;\s*/g, '; ');
  if (text && !/[。.]$/.test(text)) text += lang === 'zh' ? '。' : '.';
  // 关键词补充（innate / ethereal / retain 等只影响打出手感的，需要显示）
  // 去重：如果效果描述里已经写了「消耗」，就不再追加「（消耗）」
  const kwNote = (card.keywords || [])
    .map((k) => keywordById.get(k))
    .filter(Boolean)
    .map((k) => (lang === 'zh' ? k.zh : k.en))
    .filter((name) => !text.includes(name));
  if (kwNote.length) {
    text += lang === 'zh' ? `（${kwNote.join('、')}）` : ` (${kwNote.join(', ')})`;
  }
  if (card.unplayable) text = (lang === 'zh' ? '不可打出。' : 'Unplayable.') + (text && text !== '。' ? text : '');
  return text;
}


const RELIC_TRIGGER_ZH = {
  combat_start: '战斗开始时', turn_start: '每回合开始时', turn_end: '回合结束时',
  on_hurt: '受到伤害时', on_kill: '击杀敌人时', on_lose_hp: '失去生命时',
  on_exhaust: '消耗牌时', on_discard: '弃牌时', on_death: '死亡时',
  on_play_power: '打出能力牌时', on_use_potion: '使用药水时',
  on_card_played: '打出牌时', on_attack_played: '打出攻击牌时',
  on_zero_cost_played: '打出 0 费牌时', count_trigger: '计数触发时',
  pick_up: '拾取时', shop_enter: '进入商店时', floor_climb: '攀爬一层时',
  combat_win: '战斗胜利时', rest: '休息时', passive: '', card_added: '获得卡牌时',
  event_enter: '进入?房间时',
};
const RELIC_TRIGGER_EN = {
  combat_start: 'At the start of combat', turn_start: 'At the start of each turn',
  turn_end: 'At the end of each turn', on_hurt: 'When you take damage',
  on_kill: 'On kill', on_lose_hp: 'When you lose HP', on_exhaust: 'When you exhaust a card',
  on_discard: 'When you discard', on_death: 'On death', on_play_power: 'When you play a Power',
  on_use_potion: 'When you use a potion', on_card_played: 'When you play a card',
  on_attack_played: 'When you play an Attack', on_zero_cost_played: 'When you play a 0-cost card',
  count_trigger: 'When the counter triggers', pick_up: 'On pickup', shop_enter: 'When entering a shop',
  floor_climb: 'On climbing a floor', combat_win: 'On combat victory', rest: 'At a rest site',
  passive: '', card_added: 'When a card is added', event_enter: 'When entering a ? room',
};

/** 由 trigger + effects 反推遗物描述（只用于 zh_desc 缺失/只有名字的条目） */
function relicDesc(r, lang) {
  const zh = lang === 'zh';
  const trigMap = zh ? RELIC_TRIGGER_ZH : RELIC_TRIGGER_EN;
  let when = trigMap[r.trigger] ?? '';
  // v188：计数类遗物不再输出「计数触发时」这种内部术语，直接写「每打出 N 张 X」
  if (r.trigger === 'count_trigger' && r.count && Number(r.count.every) > 0) {
    const whatZh = { cards_played: '牌', attacks_played: '攻击牌', skills_played: '技能牌', cards_exhausted: '消耗牌' };
    const whatEn = { cards_played: 'cards', attacks_played: 'Attacks', skills_played: 'Skills', cards_exhausted: 'Cards exhausted' };
    const every = Number(r.count.every);
    const perTurn = r.count.per === 'turn';
    if (r.count.what === 'cards_exhausted') {
      when = zh
        ? `每${perTurn ? '回合内' : ''}消耗 ${every} 张牌`
        : `Every ${every} cards you exhaust${perTurn ? ' in a single turn' : ''},`;
    } else {
      when = zh
        ? `每${perTurn ? '回合内' : ''}打出 ${every} 张${whatZh[r.count.what] ?? '牌'}`
        : `Every ${every} ${(whatEn[r.count.what] ?? 'cards').toLowerCase()} you play${perTurn ? ' in a single turn' : ''},`;
    }
  }
  const fx = (list) => (list ?? []).map((e) => describeOne(e, lang)).filter(Boolean).join(zh ? '，' : '; ');
  const limitZh = (limit) => {
    const tags = [];
    if (limit?.once_per_combat) tags.push(zh ? '每场战斗一次' : 'once per combat');
    if (limit?.per_turn) tags.push(zh ? '每回合一次' : 'once per turn');
    return tags;
  };
  let body = fx(r.effects);
  const cond = r.condition?.type ? condText(r.condition, lang) : '';
  if (cond) body = (zh ? `若${cond}，` : `If ${cond}, `) + body;
  const lim = limitZh(r.limit);
  if (lim.length) body = (zh ? `（${lim.join('、')}）` : ` (${lim.join(', ')}) `) + body;
  let out = [when, body].filter(Boolean).join(zh ? '，' : ' ');
  for (const t of r.extra_triggers ?? []) {
    const w = trigMap[t.trigger] ?? '';
    const c = t.condition?.type ? condText(t.condition, lang) : '';
    const seg = [w, c ? (zh ? `若${c}` : `if ${c}`) : '', fx(t.effects)].filter(Boolean).join(zh ? '，' : ' ');
    const tl = limitZh(t.limit);
    if (seg) out += (zh ? '；' : ' ') + seg + (tl.length ? (zh ? `（${tl.join('、')}）` : ` (${tl.join(', ')}) `) : '');
  }
  if (!out) return zh ? '无效果' : 'No effect';
  if (!/[。.]$/.test(out)) out += zh ? '。' : '.';
  return out;
}

  return { statusName, describeOne, moveEffectsText, moveDesc, condText, buildDesc, relicDesc };
}
