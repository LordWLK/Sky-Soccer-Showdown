// Les nations jouables. Les trois premières sont le trio de la pub d'origine ;
// à chaque partie, les deux adversaires sont tirés au sort parmi les autres.
// `build` : gabarit (h = taille, w = carrure) — chaque nation a sa silhouette.
// `celebration` : le geste signature joué sur ses buts ; `le` : l'article, pour
// les phrases (« l'Italie termine en 3 »).
export const NATIONS = [
  {
    id: 'de', name: 'Allemagne', le: 'l\'', number: 5,
    shirt: 0xf2f2f2, shorts: 0x24272e, socks: 0xf2f2f2, accent: 0x24272e,
    skin: 0xe6b189, hair: 0xc4932f, hairStyle: 'crew',
    numColor: '#23262c', trail: 0xffd75e, trailCss: '#ffd75e',
    pattern: 'chevron', boot: 0x1f2329,
    build: { h: 1.03, w: 1.07 }, celebration: 'arms',
  },
  {
    id: 'it', name: 'Italie', le: 'l\'', number: 12,
    shirt: 0x2b52d8, shorts: 0xffffff, socks: 0x2b52d8, accent: 0xffffff,
    skin: 0xc98850, hair: 0x2c2020, hairStyle: 'quiff',
    numColor: '#ffffff', trail: 0x7fd8ff, trailCss: '#7fd8ff',
    pattern: 'waves', boot: 0xffc93d,
    build: { h: 1.04, w: 0.98 }, celebration: 'point',
  },
  {
    id: 'es', name: 'Espagne', le: 'l\'', number: 2,
    shirt: 0xd42a2a, shorts: 0xf3c31c, socks: 0xd42a2a, accent: 0xf3c31c,
    skin: 0x8a5a3b, hair: 0x1e1712, hairStyle: 'curly',
    numColor: '#f3c31c', trail: 0xff7fb2, trailCss: '#ff7fb2',
    pattern: 'sides', boot: 0xffffff,
    build: { h: 0.97, w: 1.0 }, celebration: 'dance',
  },
  {
    id: 'fr', name: 'France', le: 'la ', number: 10,
    shirt: 0x1f4dbf, shorts: 0xffffff, socks: 0xd42a2a, accent: 0xd42a2a,
    skin: 0x6b4326, hair: 0x14100c, hairStyle: 'dreads',
    numColor: '#ffffff', trail: 0x9fb8ff, trailCss: '#9fb8ff',
    pattern: 'hoops', boot: 0xffffff,
    build: { h: 1.0, w: 0.96 }, celebration: 'slide',
  },
  {
    id: 'br', name: 'Brésil', le: 'le ', number: 9,
    shirt: 0xf5d020, shorts: 0x2b52d8, socks: 0xffffff, accent: 0x1c9b4e,
    skin: 0xa5713f, hair: 0x201812, hairStyle: 'curly',
    numColor: '#1c9b4e', trail: 0x8dff96, trailCss: '#8dff96',
    pattern: 'sides', boot: 0x1c9b4e,
    build: { h: 0.96, w: 0.94 }, celebration: 'spin',
  },
  {
    id: 'en', name: 'Angleterre', le: 'l\'', number: 7,
    shirt: 0xf6f6f6, shorts: 0x1e2a52, socks: 0xf6f6f6, accent: 0xd42a2a,
    skin: 0xf0c8a0, hair: 0x8a3f1e, hairStyle: 'quiff',
    numColor: '#1e2a52', trail: 0xff9d9d, trailCss: '#ff9d9d',
    pattern: 'cross', boot: 0xd42a2a,
    build: { h: 1.06, w: 1.04 }, celebration: 'punch',
  },
  {
    id: 'ar', name: 'Argentine', le: 'l\'', number: 11,
    shirt: 0x8fd0f0, shorts: 0x1e2a52, socks: 0xffffff, accent: 0xffffff,
    skin: 0xd9a06b, hair: 0x2a1c14, hairStyle: 'bun',
    numColor: '#1e2a52', trail: 0xd5f2ff, trailCss: '#d5f2ff',
    pattern: 'stripes', boot: 0xffc93d,
    build: { h: 0.95, w: 0.98 }, celebration: 'jump',
  },
  {
    id: 'pt', name: 'Portugal', le: 'le ', number: 8,
    shirt: 0xa61c2b, shorts: 0x0c5c38, socks: 0xa61c2b, accent: 0xf5d020,
    skin: 0xb98457, hair: 0x171310, hairStyle: 'quiff',
    numColor: '#f5d020', trail: 0xffb46a, trailCss: '#ffb46a',
    pattern: 'sash', boot: 0xf5d020,
    build: { h: 1.08, w: 1.02 }, celebration: 'leap',
  },
];
