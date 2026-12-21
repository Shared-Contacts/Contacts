// 10 Dec 2026, version 2026.12.10.3 (ML513-ML519).
// Backgammon: the board filling the screen under a narrow bar along the top
// (Easy or Hard, each side's colour and pip count, whoever's turn it is lit
// up), Roll (and Double) on the right-hand half of the board only on your
// turn and gone once tapped, Undo and Done either side of the dice, Pass,
// Take and Drop in the same place, no point numbers, the board drawn again
// to fit when the screen changes, and the ⋮ menu with its tick box that
// turns off the pop-up messages (a message that something went wrong still
// shows).
// Time zones: the names on the map placed so they keep off each other, the
// other dots, the sun's dot, the + and - and the edges; the sun's dot above
// them all.
// The order of the places and zooming are in batch1210b.test.js.
const { chromium } = require('playwright');
const path = require('path');
const { answerLkAsks } = require('./lkask');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|Server unwell|^\[object Object\]$|JSHandle@object/i;

// A board as the game keeps it: seat 0 (you) plus, the app minus, each
// given here by your own point numbers.
const sum = o => Object.values(o).reduce((a, n) => a + n, 0);
function board(mine, app, more = {}) {
  const pts = new Array(24).fill(0);
  for (const [p, n] of Object.entries(mine)) pts[p - 1] += n;
  for (const [p, n] of Object.entries(app)) pts[p - 1] -= n;
  const bar = more.bar || [0, 0];
  return { pts, bar, off: [15 - sum(mine) - bar[0], 15 - sum(app) - bar[1]], dice: null, open: null, cube: 1, owner: null,
    offer: null, cubeon: true, crawford: false, last: null, win: null, ...more };
}
const game = (bd, more = {}) => ({ v: 1, level: 'hard', status: 'playing', turn: 0, n: 7, started: new Date().toISOString(), board: bd, ...more });
const START = { 24: 2, 13: 5, 8: 3, 6: 5 }, THEIRS = { 1: 2, 12: 5, 17: 3, 19: 5 };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 844, height: 390 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let answer = true; const asked = [];
  p.on('dialog', d => { asked.push('DIALOG ' + d.message()); return answer ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  await answerLkAsks(p, m => { asked.push(m); return answer; });
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  await p.addScriptTag({ path: path.join(__dirname, 'lkfake.js') });
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 250) => p.waitForTimeout(ms);
  const tap = sel => p.click(sel, { timeout: 4000 });
  const there = async sel => !!(await p.$(sel));
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const pt = async n => { await tap(`[data-bgp="${n}"]`); await settle(120); };
  const btn = id => there('#' + id);
  const saved = () => ev(() => JSON.parse(localStorage.getItem('bgApp:' + ME.id) || 'null'));
  const put = (s) => ev(s => { localStorage.setItem('bgApp:' + ME.id, JSON.stringify(s)); BG_T = null; BG_SEL = null; }, s);
  const roll = (...d) => ev(d => { window.__dq.push(...d); }, d);
  const appDone = async () => { for (let i = 0; i < 120; i++) {
    if (await ev(() => { const s = bgAppLoad(); return !BG_SHOW && !BG_THINK && !!s && (s.turn === 0 || s.status !== 'playing'); })) return true;
    await settle(50); } return false; };
  const open = async () => { await ev(() => bgOpen(BG_APP)); await settle(300); };
  // Where things are on the screen, and the board's own measurements.
  const at = () => ev(() => {
    const r = e => { if (!e) return null; const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, w: q.width, h: q.height }; };
    const dice = [...document.querySelectorAll('#bgStage .bgdie')].map(r);
    const all = dice.length ? { l: Math.min(...dice.map(d => d.l)), r: Math.max(...dice.map(d => d.r)), t: Math.min(...dice.map(d => d.t)), b: Math.max(...dice.map(d => d.b)) } : null;
    const svg = r(document.querySelector('#bgStage svg'));
    const k = svg ? svg.w / BG_W : 1;
    return { svg, box: r($('bgBoardBox')), bar: r(document.querySelector('.bgbar')), dice: all, k, W: BG_W, PW: BG_PW,
      right: svg ? { l: svg.l + BG_X1 * k, r: svg.l + (BG_X1 + 6 * BG_PW) * k, mid: svg.t + BG_YM * k } : null,
      counters: [...document.querySelectorAll('#bgStage circle.bgc')].map(r),
      roll: r($('bgRoll')), dbl: r($('bgDouble')), undo: r($('bgUndo')), done: r($('bgDone')), pass: r($('bgPass')),
      take: r($('bgTake')), drop: r($('bgDrop')) };
  });
  const hit = (a, c) => a.l < c.r - 0.5 && a.r > c.l + 0.5 && a.t < c.b - 0.5 && a.b > c.t + 0.5;
  const onRight = (A, x) => !!x && x.l >= A.right.l - 1 && x.r <= A.right.r + 1 && Math.abs((x.t + x.b) / 2 - A.right.mid) < 3;
  const clear = (A, x) => !!x && !A.counters.some(c => hit(c, x));
  await ev(() => {
    WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); window.__lkFake();
    BG_PACE = 0.05;
    window.__dq = [];
    const real = crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: a => {
      if (a instanceof Uint8Array && a.length === 1 && window.__dq.length) { a[0] = window.__dq.shift() - 1; return a; }
      return real(a); } });
    localStorage.removeItem('bgApp:' + ME.id); localStorage.removeItem('bgAppTally:' + ME.id); localStorage.removeItem('bgquiet');
  });

  // ---------------------------------------------------------------
  console.log('\nBackgammon: the bar along the top, and the board filling the rest (ML516, ML519)');
  await put(game(board(START, THEIRS), { level: 'easy' }));
  await open();
  let A = await at();
  ok('the bar: ‹ Games, Easy, You 167 (light, lit up: your turn), The app 167 (dark), and the ⋮ menu',
    await text('#bgBack') === '‹ Games' && await text('.bglevel') === 'Easy' && await text('[data-bgpl="me"]') === 'You 167'
    && await text('[data-bgpl="them"]') === 'The app 167' && await there('.bgpl.on[data-bgpl="me"] .bgchip.l')
    && await there('.bgpl:not(.on)[data-bgpl="them"] .bgchip.d') && await there('.bgpl.on[aria-current="true"]') && await btn('bgMenu'), await text('.bgbar'));
  ok('  a narrow bar: no taller than its buttons', A.bar.h <= 40, JSON.stringify(A.bar));
  ok('  nothing else above or beside the board: no side panel, no point numbers', !(await there('.bgside')) && !(await there('#bgStage .bgnum'))
    && !(await there('.bghead')) && !(await there('#bgStop')) && !(await there('#bgHelp')), await text('#bgStage'));
  ok('  the board fills the space under the bar', A.box.t >= A.bar.b && (Math.abs(A.svg.w - A.box.w) < 2 || Math.abs(A.svg.h - A.box.h) < 2)
    && A.svg.h > 0.8 * (390 - A.bar.h), JSON.stringify([A.svg, A.box]));
  ok('  wider than before to fit the screen: the points wider, the board drawn to the shape of the space', A.W > 1000 && A.PW > 70
    && Math.abs(A.W - Math.min(1480, 540 * A.box.w / A.box.h)) <= 1, JSON.stringify([A.W, A.PW, A.box]));
  ok('  every counter inside its own point, clear of the bar in the middle', await ev(() => {
    const v = bgView(), me = bgSide(v.bd, 0); let good = true;
    for (let q = 1; q <= 24; q++) if (me.a[q]) { const x = bgSpot(v.bd, 0, true, q).x; if (x < bgPx(q) || x > bgPx(q) + BG_PW) good = false; }
    return good && [...document.querySelectorAll('#bgStage circle.bgc')].every(c => Math.abs(Number(c.getAttribute('cx')) - BG_BARX) > 25 + 20); }));
  ok('  what the panel used to say, still there for a screen reader', /Your turn\. Roll/.test(await text('#bgStatus'))
    && /Pip count: you 167, the app 167/.test(await text('.bgmeta')) && await ev(() => $('bgStatus').getAttribute('role') === 'status'
    && $('bgStatus').getBoundingClientRect().width <= 1), await text('#bgStatus'));

  console.log('\nRoll, on the board (ML518)');
  ok('your turn: Roll and Double on the right-hand half of the board, in the gap between the points', onRight(A, A.roll) && onRight(A, A.dbl)
    && A.dbl.r <= A.roll.l, JSON.stringify([A.right, A.roll, A.dbl]));
  ok('  clear of every counter', clear(A, A.roll) && clear(A, A.dbl));
  ok('  Roll centred on that half, and the bigger of the two', Math.abs((A.dbl.l + A.roll.r) / 2 - (A.right.l + A.right.r) / 2) < 2 && A.roll.w > A.dbl.w && A.roll.h > A.dbl.h,
    JSON.stringify([A.right, A.roll]));
  const rollMid = (A.roll.l + A.roll.r) / 2, pairMid = (A.dbl.l + A.roll.r) / 2;
  await roll(5, 2); await tap('#bgRoll'); await settle(150);
  A = await at();
  ok('tap Roll: it goes, and so does Double; the dice on that half instead', !A.roll && !A.dbl && !!A.dice && onRight(A, A.dice)
    && await ev(() => document.querySelectorAll('#bgStage .bgdie').length) === 2, JSON.stringify(A.dice));
  ok('  no Undo or Done before you move', !A.undo && !A.done && !A.pass);
  await pt(13); await pt(8);
  A = await at();
  ok('one counter moved: Undo to the left of the dice, Done not yet', !!A.undo && A.undo.r <= A.dice.l && onRight(A, A.undo) && !A.done && clear(A, A.undo),
    JSON.stringify([A.undo, A.dice]));
  await pt(13); await pt(11);
  A = await at();
  ok('the whole roll played: Done to the right of the dice, Undo still left', !!A.done && A.done.l >= A.dice.r && onRight(A, A.done)
    && !!A.undo && A.undo.r <= A.dice.l && clear(A, A.done), JSON.stringify([A.undo, A.dice, A.done]));
  ok('  the pip count in the bar goes down as you move: You 160', await text('[data-bgpl="me"]') === 'You 160', await text('.bgbar'));
  await ev(() => { BG_PACE = 1; });
  await roll(3, 1); await tap('#bgDone');
  let seen = null;
  for (let i = 0; i < 60 && !seen; i++) { seen = await ev(() => BG_SHOW ? { on: document.querySelector('.bgpl.on') && document.querySelector('.bgpl.on').dataset.bgpl,
    acts: document.querySelectorAll('#bgStage .bgact').length } : null); if (!seen) await settle(50); }
  ok('the app moving: its side lit up in the bar, and no buttons on the board', !!seen && seen.on === 'them' && seen.acts === 0, JSON.stringify(seen));
  await ev(() => { BG_PACE = 0.05; });
  ok('  then your turn again: you lit up, Roll back on the board', await appDone() && await there('.bgpl.on[data-bgpl="me"]') && await btn('bgRoll'));

  console.log('\nThe ⋮ menu, and turning off the pop-up messages (ML515)');
  await tap('#bgMenu'); await settle(100);
  ok('the ⋮ menu: How to play, Show their move again, Show pop-up messages (ticked), Stop game', await ev(() =>
    [...document.querySelectorAll('.bgmenu button, .bgmenu label')].map(x => x.textContent.trim()).join('|'))
    === 'How to play|Show their move again|Show pop-up messages|Stop game' && await ev(() => $('bgPops').checked)
    && await ev(() => $('bgMenu').getAttribute('aria-expanded') === 'true'),
    await ev(() => [...document.querySelectorAll('.bgmenu button, .bgmenu label')].map(x => x.textContent.trim()).join('|')));
  ok('  it opens just under the ⋮, inside the screen', await ev(() => { const m = document.querySelector('.bgmenu').getBoundingClientRect(), d = $('bgMenu').getBoundingClientRect();
    return m.top >= d.bottom - 1 && m.right <= innerWidth && m.bottom <= innerHeight && Math.abs(m.right - d.right) < 4; }));
  await tap('#bgPops'); await settle(100);
  ok('untick Show pop-up messages: kept on this phone', await ev(() => localStorage.getItem('bgquiet')) === '1' && await ev(() => !$('bgPops').checked));
  await tap('#bgMenuBack'); await settle(100);
  ok('  tapping beside the menu shuts it', !(await there('.bgmenu')) && await ev(() => $('bgMenu').getAttribute('aria-expanded') === 'false'));
  await clearToasts(); await pt(13);
  ok('  tapping a counter before rolling: no "Roll first" pops up now', await toasts() === '', await toasts());
  await ev(() => { bgShut(); BG_CUR = null; }); await open();
  await tap('#bgMenu'); await settle(100);
  ok('  still unticked when the game is opened again', await ev(() => !$('bgPops').checked));
  ok('  a message that something went wrong still shows: those are not turned off', await ev(() =>
    !String(bgTap).includes('toast(') && String(bgTap).includes('bgTell(') && String(bgStop).includes("toast('Could not stop the game')")
    && String(bgTell).includes('bgQuiet()')));
  await tap('#bgPops'); await settle(100); await tap('#bgMenuBack'); await settle(100);
  await clearToasts(); await pt(13);
  ok('tick it again: the messages are back', await ev(() => localStorage.getItem('bgquiet')) === null && /Roll first/.test(await toasts()), await toasts());
  await tap('#bgMenu'); await settle(100); await tap('#bgHelp'); await settle(300);
  ok('How to play, from the menu, opens the help at Backgammon, and shuts the menu', await ev(() => !$('help').classList.contains('hidden'))
    && !(await there('.bgmenu')));
  await ev(() => { $('help').classList.add('hidden'); lockBackground(); });

  console.log('\nTake and Drop, Pass, and the messages in the bar');
  await put(game(board({ 6: 5, 5: 5, 4: 5 }, { 19: 5, 21: 5, 23: 5 }), { turn: 1 })); await open();
  await appDone();
  A = await at();
  ok('the app doubles: Drop and Take on the board, where Roll was', !!A.take && !!A.drop && A.drop.r <= A.take.l && onRight(A, A.take) && onRight(A, A.drop)
    && Math.abs((A.drop.l + A.take.r) / 2 - pairMid) < 2 && !A.roll, JSON.stringify([A.drop, A.take, pairMid]));
  ok('  the bar says so, with you lit up to answer', await text('#bgMsg') === 'The app doubles to 2. Take, or drop and lose 1.'
    && await there('.bgpl.on[data-bgpl="me"]'), await text('#bgMsg'));
  await put(game(board({ 6: 5, 8: 4, 13: 5 }, { 19: 2, 20: 2, 21: 2, 22: 2, 23: 2, 24: 2, 12: 3 }, { bar: [1, 0], dice: [4, 2] }))); await open();
  A = await at();
  ok('no move with 4-2: the bar says so, and Pass is to the right of the dice', await text('#bgMsg') === 'No move with 4-2.'
    && !!A.pass && A.pass.l >= A.dice.r && onRight(A, A.pass) && !A.undo && !A.done, (await text('#bgMsg')) + ' ' + JSON.stringify([A.dice, A.pass]));
  await put(game(board(START, THEIRS, { dice: [5, 2], open: [5, 2] }))); await open();
  ok('the opening roll, in the bar: you 5, the app 2', await text('#bgMsg') === 'Opening roll: you 5, the app 2.', await text('#bgMsg'));

  console.log('\nThe cube only when doubling is on (ML517)');
  await put(game(board(START, THEIRS, { cubeon: false }))); await open();
  A = await at();
  ok('a game without the doubling cube: no cube on the board, and Roll on its own, centred', !(await there('#bgStage .bgcube')) && !A.dbl
    && Math.abs((A.roll.l + A.roll.r) / 2 - (A.right.l + A.right.r) / 2) < 2, JSON.stringify(A.roll));
  await put(game(board(START, THEIRS))); await open();
  ok('  with it: the cube in the tray', await there('#bgStage .bgcube'));

  console.log('\nTurned round, or a different size (ML516)');
  const W0 = (await at()).W;
  await p.setViewportSize({ width: 700, height: 390 }); await settle(450);
  A = await at();
  ok('a narrower screen: the board drawn again, narrower, still filling the space', A.W < W0 && (Math.abs(A.svg.w - A.box.w) < 2 || Math.abs(A.svg.h - A.box.h) < 2)
    && onRight(A, A.roll), JSON.stringify([W0, A.W, A.svg, A.box]));
  await p.setViewportSize({ width: 1300, height: 390 }); await settle(450);
  A = await at();
  ok('  a very wide one: the board stops at its widest and sits in the middle', A.W === 1480 && Math.abs((A.svg.l + A.svg.r) / 2 - (A.box.l + A.box.r) / 2) < 2,
    JSON.stringify([A.W, A.svg, A.box]));
  await p.setViewportSize({ width: 412, height: 915 }); await settle(450);
  A = await at();
  ok('  a phone held upright (the Find X8 Pro size): turned round, the board nearly the whole length of the screen', A.svg.h > 0.9 * 915 && A.svg.h > A.svg.w
    && A.bar.w < 45, JSON.stringify([A.svg, A.bar]));
  ok('  Roll on the right-hand half of the board, which is the lower half of the screen turned round', !!A.roll && A.roll.t > A.svg.t + A.svg.h / 2,
    JSON.stringify([A.svg, A.roll]));
  await p.setViewportSize({ width: 844, height: 390 }); await settle(450);
  await ev(() => bgBackToList()); await settle(300);

  console.log('\nThe help and the version');
  ok('the help: the bar and its pip counts, Roll on the board, the ⋮ menu and the pop-up messages; no point numbers', await ev(() => {
    const h = String(openHelp); return h.includes('The bar along the top shows each side&rsquo;s colour with its pip') && h.includes('on the right-hand half of')
      && h.includes('<strong>Show pop-up messages</strong>') && !h.includes('The points are numbered') && h.includes('Tap <strong>+</strong>'); }));
  ok('version 2026.12.10.3 is in version.json (the page has moved on since)', JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'version.json'), 'utf8')).history.some(h => h.version === '2026.12.10.3'));

  // ---------------------------------------------------------------
  console.log('\nTime zones: the names on the map (ML513)');
  await p.setViewportSize({ width: 390, height: 844 }); await settle(200);
  // A stand-in map that places things as a flat map would, and puts each
  // name in the page beside its dot on the side asked for.
  await ev(() => {
    const evs = o => Object.assign(o, { _h: {}, on(e, f) { (this._h[e] = this._h[e] || []).push(f); return this; }, off() { return this; },
      fire(e, d) { (this._h[e] || []).forEach(f => f(d || {})); return this; } });
    const sw = () => ({ on: false, enable() { this.on = true; }, disable() { this.on = false; } });
    let M = null;
    const xy = ll => { const a = Array.isArray(ll) ? ll : [ll.lat, ll.lng], el = M.el;
      return { x: (a[1] + 180) / 360 * el.clientWidth, y: (85 - a[0]) / 170 * el.clientHeight }; };
    const layer = (kind, extra) => evs(Object.assign({ kind, addTo(t) { (t.items || t.layers).push(this); return this; }, remove() {} }, extra));
    window.L = {
      map(id, o) { const el = $(id); el.style.position = 'relative'; el.style.overflow = 'hidden';
        const zc = document.createElement('div'); zc.className = 'leaflet-control'; zc.style.cssText = 'position:absolute;left:10px;top:10px;width:34px;height:60px';
        el.appendChild(zc); const panes = {};
        M = evs({ id, el, o, layers: [], panes, setView(c, z) { this.center = c; this.zoom = z; return this; }, getZoom() { return this.zoom; },
          invalidateSize() { return this; }, remove() {}, setMinZoom() { return this; }, setMaxZoom() { return this; },
          getContainer() { return el; }, getPane(n) { return panes[n]; }, createPane(n) { return (panes[n] = document.createElement('div')); },
          latLngToContainerPoint: xy, dragging: sw(), touchZoom: sw(), doubleClickZoom: sw() });
        window.__cm = M; return M; },
      tileLayer: () => layer('tiles', {}),
      imageOverlay: (url) => layer('night', { url, setUrl(u) { this.url = u; return this; } }),
      layerGroup: () => layer('group', { items: [], clearLayers() { this.items.forEach(x => x.unbindTooltip()); this.items = []; return this; } }),
      circleMarker: (at, o) => layer('dot', { at, o, tip: null, tipO: null, el: null,
        bindTooltip(t, o) { this.unbindTooltip(); this.tip = t; this.tipO = o;
          if (o.permanent) { const d = document.createElement('div'); d.className = 'faketip'; d.innerHTML = t;
            d.style.cssText = 'position:absolute;white-space:nowrap;font:600 13px sans-serif;padding:3px 7px;border:1px solid #999'; M.el.appendChild(d);
            const q = xy(this.at), w = d.offsetWidth, h = d.offsetHeight;
            const s = { right: [q.x + 8, q.y - h / 2], left: [q.x - 8 - w, q.y - h / 2], top: [q.x - w / 2, q.y - 8 - h], bottom: [q.x - w / 2, q.y + 8] }[o.direction];
            d.style.left = s[0] + 'px'; d.style.top = s[1] + 'px'; this.el = d; }
          return this; },
        unbindTooltip() { if (this.el) this.el.remove(); this.el = null; this.tip = null; this.tipO = null; return this; },
        getTooltip() { const me = this; return { getElement() { return me.el; } }; } }) };
  });
  const placed = () => ev(() => {
    const M = window.__cm, el = M.el, R = el.getBoundingClientRect(), g = M.layers.find(x => x.kind === 'group' && !x.items.some(i => i.kind === 'line'));
    const box = (x, h) => { const q = M.latLngToContainerPoint(x.at); return { l: R.left + q.x - h, r: R.left + q.x + h, t: R.top + q.y - h, b: R.top + q.y + h }; };
    const rr = e => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom }; };
    const hit = (a, c) => a.l < c.r - 0.5 && a.r > c.l + 0.5 && a.t < c.b - 0.5 && a.b > c.t + 0.5;
    const sun = g.items[0], dots = g.items.slice(1), ctl = rr(el.querySelector('.leaflet-control'));
    const named = dots.filter(d => d.el), labels = named.map(d => rr(d.el));
    const bad = [];
    labels.forEach((a, i) => {
      if (!(a.l >= R.left && a.r <= R.right && a.t >= R.top && a.b <= R.bottom)) bad.push(named[i].tip + ': off the map');
      if (hit(a, ctl)) bad.push(named[i].tip + ': over the + and -');
      if (hit(a, box(sun, 7))) bad.push(named[i].tip + ': over the sun');
      labels.forEach((c, j) => { if (j > i && hit(a, c)) bad.push(named[i].tip + ' / ' + named[j].tip); });
      dots.forEach(d => { if (d !== named[i] && hit(a, box(d, 5))) bad.push(named[i].tip + ': over a dot'); });
    });
    return { bad, n: dots.length, sunPane: sun.o.pane, z: M.panes.clkSun && M.panes.clkSun.style.zIndex,
      tips: dots.map(d => (d.tipO && d.tipO.permanent ? '' : 'tap:') + d.tip) };
  });
  await ev(() => { MY_PROFILE.clocks = [
    { name: 'Liverpool', lat: 53.4084, lng: -2.9916, tz: 'Europe/London' },
    { name: 'London', lat: 51.5074, lng: -0.1278, tz: 'Europe/London' },
    { name: 'San Francisco', lat: 37.7749, lng: -122.4194, tz: 'America/Los_Angeles' },
    { name: 'Los Angeles', lat: 34.0537, lng: -118.2428, tz: 'America/Los_Angeles' },
    { name: 'New York', lat: 40.7128, lng: -74.006, tz: 'America/New_York' },
    { name: 'Singapore', lat: 1.2903, lng: 103.852, tz: 'Asia/Singapore' },
    { name: 'Cairns', lat: -16.9186, lng: 145.7781, tz: 'Australia/Brisbane' },
    { name: 'Auckland', lat: -36.8485, lng: 174.7633, tz: 'Pacific/Auckland' }]; openClocks(); });
  await settle(600);
  let P = await placed();
  ok('eight places, two pairs close together: no name covers another, a dot, the sun, the + and -, or runs off the map', P.n === 8 && P.bad.length === 0,
    JSON.stringify(P));
  ok('  every place still has its name and time: beside it, or when its dot is tapped', P.tips.length === 8 && P.tips.every(t => /\d\d:\d\d$/.test(t)), JSON.stringify(P.tips));
  ok('  the sun\'s dot drawn above the names, so none can hide it', P.sunPane === 'clkSun' && Number(P.z) > 650, JSON.stringify([P.sunPane, P.z]));
  await ev(() => { backHome('clocks'); MY_PROFILE.clocks = ['Leeds|53.8008|-1.5491', 'York|53.959|-1.0815', 'Bradford|53.7960|-1.7594', 'Wakefield|53.6833|-1.4977',
    'Harrogate|53.9921|-1.5418', 'Huddersfield|53.6458|-1.785', 'Halifax|53.7248|-1.8658']
    .map(s => { const [name, lat, lng] = s.split('|'); return { name, lat: Number(lat), lng: Number(lng), tz: 'Europe/London' }; }); openClocks(); });
  await settle(600);
  P = await placed();
  ok('seven places almost on top of each other: still nothing covered', P.n === 7 && P.bad.length === 0, JSON.stringify(P));
  ok('  where there is no room, just the time, or the name when its dot is tapped', P.tips.some(t => /^\d\d:\d\d$/.test(t) || t.startsWith('tap:'))
    && P.tips.filter(t => t.startsWith('tap:')).every(t => / \d\d:\d\d$/.test(t)), JSON.stringify(P.tips));
  await ev(() => backHome('clocks')); await settle(200);

  console.log('\nNothing went wrong');
  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
