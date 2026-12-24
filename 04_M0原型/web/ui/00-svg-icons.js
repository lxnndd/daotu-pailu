// ══════════ v1.5.0 统一金线 SVG 图标库、一卡一图与全身立绘辅助 ══════════
const NODE_SVG = {
  battle: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19L19 5M14.5 5H19v4.5M8.5 15.5l-3-3M19 19L5 5M9.5 5H5v4.5M15.5 15.5l3-3"/></svg>',
  elite: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10c0-3.5 2.7-6 6-6s6 2.5 6 6v3c0 2.6-1.6 4.7-4 5.5V20h-4v-1.5C7.6 17.7 6 15.6 6 13v-3z"/><path d="M4.5 6.5L7.5 8M19.5 6.5L16.5 8M9.5 11.5h.01M14.5 11.5h.01M10 15.5h4"/></svg>',
  rest: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5c1.8 2.6 4.5 4.8 4.5 8.5a4.5 4.5 0 1 1-9 0c0-2.1 1.1-3.8 2.2-5.1.1 1.4.8 2.4 1.6 2.8.2-2.2.7-4.2.7-6.2z"/><path d="M6 20l12-3M6 17l12 3"/></svg>',
  treasure: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="9" width="17" height="10" rx="2"/><path d="M3.5 13h17M10 13v2.5h4V13M5.5 9V7.5A3.5 3.5 0 0 1 9 4h6a3.5 3.5 0 0 1 3.5 3.5V9"/></svg>',
  shop: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><rect x="9.5" y="9.5" width="5" height="5" rx=".5"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/></svg>',
  event: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 18.4 5.6 21 12 18.4 18.4 12 21 5.6 18.4 3 12 5.6 5.6"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.9 1.9c-.9.7-1.6 1.2-1.6 2.5"/><circle cx="12" cy="16.8" r=".7" fill="currentColor" stroke="none"/></svg>',
  boss: '<svg class="nodeSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 18L5 7l4.5 4.5L12 5l2.5 6.5L19 7l1.5 11H3.5z"/><path d="M5 20.5h14"/></svg>',
};

const RACE_SVG = {
  mech: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/><circle cx="12" cy="12" r="6.8" stroke-dasharray="3 2"/></svg>',
  nature: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4c-8.5 0-14 4.5-14 14 9.5 0 14-5.5 14-14z"/><path d="M6 18L15 9M10 14l4 1M11 11l1 3"/></svg>',
  human: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3.2v5.6c0 4.6-2.9 7.8-7 9.2-4.1-1.4-7-4.6-7-9.2V6.2L12 3z"/><path d="M12 7v9M9 10.5h6"/></svg>',
  undead: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 11a5.5 5.5 0 1 1 11 0c0 2.1-1 3.8-2.5 4.8V19h-6v-3.2C7.5 14.8 6.5 13.1 6.5 11z"/><circle cx="9.8" cy="11.2" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.2" cy="11.2" r="1.2" fill="currentColor" stroke="none"/><path d="M10.5 19v-2M13.5 19v-2"/></svg>',
  dragon: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17c1.5-5 4.5-8 8.5-8 3.2 0 4.8-1.8 5.5-4.5 1.8 1.4 2.5 3.6 1.5 6-.8 2-2.6 3.5-5 3.8 1.2 1.2 1.4 3.2.2 4.7-1.5 1.8-4.2 1.8-6.2.5"/><path d="M11 9.5l-1.5-3.5M14.5 9l.5-3"/><circle cx="15.8" cy="10.2" r=".8" fill="currentColor" stroke="none"/></svg>',
  elemental: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2.5 19.5 12 12 21.5 4.5 12"/><polygon points="12 7 15.5 12 12 17 8.5 12"/></svg>',
  demon: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 10.5L4.5 4l5 3.2M16.5 10.5L19.5 4l-5 3.2"/><path d="M6.5 12a5.5 5.5 0 0 0 11 0v-1.2a5.5 5.5 0 0 0-11 0V12z"/><path d="M9.5 11.5l1.2 1M14.5 11.5l-1.2 1M9.5 15.5c1.5.9 3.5.9 5 0"/></svg>',
  demongod: '<svg class="raceSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"/><polygon points="12 3 14.5 9.5 21 12 14.5 14.5 12 21 9.5 14.5 3 12 9.5 9.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/></svg>',
};

const STAT_SVG = {
  hp: '<svg class="statSvg hp" viewBox="0 0 20 20" fill="currentColor"><path d="M10 17s-6.5-4.1-6.5-8.6A3.6 3.6 0 0 1 10 6.1a3.6 3.6 0 0 1 6.5 2.3C16.5 12.9 10 17 10 17z"/></svg>',
  gold: '<svg class="statSvg gold" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7.2"/><rect x="7.6" y="7.6" width="4.8" height="4.8" rx=".6"/></svg>',
  asc: '<svg class="statSvg asc" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="7.2"/><path d="M10 2.8a3.6 3.6 0 0 1 0 7.2 3.6 3.6 0 0 0 0 7.2"/><circle cx="10" cy="6.4" r="1" fill="currentColor" stroke="none"/></svg>',
};

function cardArtStyle(id) {
  if (!id || !data.cardArts || !data.cardArts.has(id)) return '';
  return ` style="--cardArtImg:url('assets/cards/${id}.webp?v=${encodeURIComponent(VERSION)}')"`;
}

function cardNoDescClass(id, up) {
  const def = data.cards.get(id);
  if (!def || def.type !== 'minion') return '';
  const desc = String(cardDesc(id, !!up) || '').trim();
  return desc ? '' : ' no-desc';
}

function heroSpriteHtml(classId) {
  if (!classId) return '';
  const name = 'hero-' + classId;
  if (!data.sprites || !data.sprites.has(name)) return '';
  const ver = encodeURIComponent(VERSION);
  return `<div class="heroSprite"><img src="assets/sprites/${name}.webp?v=${ver}" alt="" decoding="async" draggable="false" onerror="this.parentElement.style.display='none'"><i class="groundShadow" aria-hidden="true"></i></div>`;
}

function enemySpriteHtml(defId) {
  if (!defId) return '';
  const name = 'enemy-' + defId;
  if (!data.sprites || !data.sprites.has(name)) return '';
  const ver = encodeURIComponent(VERSION);
  return `<div class="enemySprite"><img src="assets/sprites/${name}.webp?v=${ver}" alt="" decoding="async" draggable="false" onerror="this.parentElement.style.display='none'"><i class="groundShadow" aria-hidden="true"></i></div>`;
}
