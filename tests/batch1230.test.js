// 30 Dec 2026 (version 2026.12.30.1). Backgammon: the result on one screen, the
// match so far beside this game and all games, first to 5, 7 or 11 points, and a
// reset (ML550, ML551). Wishlist priorities (ML552). Five Crowns in Games
// (ML553). Travel grouped by who went, and other people's trips to look at
// (ML554). Step 85 itself is step85.test.js. The people and places are pretend
// ones; the page runs on 29 Dec 2026.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;
const PLACES = {
  'auckland': { lat: '-36.8485', lon: '174.7633', address: { country_code: 'nz' }, display_name: 'Auckland, Auckland, New Zealand' },
  'rose garden': { lat: '48.80', lon: '2.10', address: { country_code: 'fr' }, display_name: 'Rose Garden, Versailles, France' },
  '1 harbour street, auckland': { lat: '-36.8440', lon: '174.7660', address: { country_code: 'nz' }, display_name: 'Harbour Street, Auckland Central, Auckland' },
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-29T10:00:00Z'));   // the same day whenever it is run
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let sayYes = true; const asked = [];
  p.on('dialog', d => { asked.push(d.message()); return sayYes ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com|tile\.openstreetmap\.org|cyclosm|canalrivertrust|arcgis/, r => r.abort());
  const looked = [], rev = [];
  const json = (r, body) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await p.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const q = new URL(r.request().url()).searchParams.get('q').toLowerCase(); looked.push(q);
    json(r, PLACES[q] ? [PLACES[q]] : []); });
  await p.route(/nominatim\.openstreetmap\.org\/reverse/, r => {
    const u = new URL(r.request().url()), la = +u.searchParams.get('lat'), ln = +u.searchParams.get('lon');
    rev.push({ la, ln, z: u.searchParams.get('zoom') });
    if (la < -30 && la > -48 && ln > 165) return json(r, { name: 'Somewhere in New Zealand', address: { town: 'Gisborne', country_code: 'nz' },
      display_name: 'Marine Parade, Gisborne, New Zealand' });
    json(r, { name: '', address: { town: 'Somewhere', country_code: 'fr' }, display_name: 'Somewhere, Loire, France' }); });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const words = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const writes = () => ev(() => JSON.parse(JSON.stringify(window.__writes)));
  const clearW = () => ev(() => { window.__writes.length = 0; });
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });
  // The other person on the trip is called Sam here.
  // (in the pretend database too, as Contacts loading again reads it afresh)
  await ev(() => { [USERS, window.__rows.profiles].forEach(l => { const u = l.find(x => x.id === 'sandra'); if (u) u.display_name = 'Sam'; }); });

  // The Travel tables, kept as they are written to, with upsert for reviews.
  await ev(() => {
    const real = sb.from.bind(sb), T = window.__trv = { trips: [], trip_legs: [], trip_shares: [], trip_files: [], trip_stays: [], trip_stay_reviews: [], trip_plans: [] };
    let nid = 700, tick = 0;
    window.__trvFail = null;
    sb.from = table => {
      if (!(table in T)) return real(table);
      const where = []; let op = 'select', patch = null, rows = null, single = false, conflict = null;
      const match = r => where.every(([c, v]) => Array.isArray(v) ? v.map(String).includes(String(r[c])) : String(r[c]) === String(v));
      const run = () => {
        const f = window.__trvFail && window.__trvFail(table, op); if (f) return { data: null, error: f };
        if (op === 'select') { const out = JSON.parse(JSON.stringify(T[table].filter(match))); return { data: single ? out[0] || null : out, error: null }; }
        if (op === 'insert' || op === 'upsert') {
          window.__writes.push({ op, table, rows: JSON.parse(JSON.stringify(rows)), conflict });
          const made = rows.map(r => {
            if (op === 'upsert' && conflict) { const keys = conflict.split(','), had = T[table].find(x => keys.every(k => String(x[k]) === String(r[k])));
              if (had) return Object.assign(had, r); }
            const x = Object.assign(table === 'trip_shares' ? {} : { id: nid++ }, { created_at: new Date(Date.UTC(2026, 11, 21, 12, 0, tick++)).toISOString() }, r);
            if (table === 'trip_legs' || table === 'trip_stays') x.item_id = null;
            if (table === 'trip_plans') Object.assign(x, { item_id: null, done: false });
            T[table].push(x); return x; });
          return { data: single ? JSON.parse(JSON.stringify(made[0])) : JSON.parse(JSON.stringify(made)), error: null };
        }
        if (op === 'update') { window.__writes.push({ op, table, patch, where: where.slice() });
          T[table].filter(match).forEach(r => Object.assign(r, patch)); return { data: null, error: null }; }
        if (op === 'delete') { window.__writes.push({ op, table, where: where.slice() });
          const gone = T[table].filter(match); T[table] = T[table].filter(r => !match(r));
          if (table === 'trips') { const ids = gone.map(r => r.id);
            ['trip_legs', 'trip_shares', 'trip_files', 'trip_stays', 'trip_plans'].forEach(k => { T[k] = T[k].filter(r => !ids.includes(r.trip_id)); }); }
          if (table === 'trip_stays' || table === 'trips') { const ids = T.trip_stays.map(r => r.id);
            T.trip_stay_reviews = T.trip_stay_reviews.filter(r => ids.includes(r.stay_id)); }
          return { data: null, error: null }; }
      };
      const api = {
        select() { return api; }, order() { return api; },
        eq(c, v) { where.push([c, v]); return api; }, in(c, v) { where.push([c, v]); return api; },
        insert(r) { op = 'insert'; rows = Array.isArray(r) ? r : [r]; return api; },
        upsert(r, o) { op = 'upsert'; rows = Array.isArray(r) ? r : [r]; conflict = o && o.onConflict; return api; },
        update(x) { op = 'update'; patch = x; return api; },
        delete() { op = 'delete'; return api; },
        single() { single = true; return Promise.resolve(run()); },
        then(f, r) { return Promise.resolve(run()).then(f, r); } };
      return api;
    };
  });
  // A stand-in map that keeps what is put on it, and can be tapped.
  await ev(() => {
    const maps = window.__maps = [];
    const evs = o => Object.assign(o, { _h: {}, on(e, f) { (this._h[e] = this._h[e] || []).push(f); return this; },
      once(e, f) { return this.on(e, f); }, off() { return this; }, fire(e, d) { (this._h[e] || []).forEach(f => f(d || {})); return this; } });
    const layer = (kind, extra) => evs(Object.assign({ kind, addTo(t) { (t.items || t.layers).push(this); return this; },
      bindTooltip(t, o) { this.tip = t; this.tipO = o; return this; }, remove() {} }, extra));
    const sw = () => ({ on: false, enable() { this.on = true; }, disable() { this.on = false; }, enabled() { return this.on; } });
    window.L = {
      map(id, o) { const m = evs({ id, o: o || {}, layers: [], center: null, zoom: null, removed: false,
        setView(c, z) { this.center = c; this.zoom = z; return this; }, getZoom() { return this.zoom; },
        fitBounds(bb) { this.fit = bb; return this; }, invalidateSize() { return this; }, remove() { this.removed = true; },
        setMinZoom(z) { this.minZ = z; return this; }, setMaxZoom(z) { this.maxZ = z; return this; },
        dragging: sw(), touchZoom: sw(), doubleClickZoom: sw(), tap: null });
        maps.push(m); return m; },
      tileLayer: (url, o) => layer('tiles', { url, o }),
      marker: (at, o) => layer('marker', { at, o, getLatLng() { return { lat: this.at[0], lng: this.at[1] }; }, setLatLng(a) { this.at = a; return this; } }),
      circleMarker: (at, o) => layer('dot', { at, o }),
      polyline: (pts, o) => layer('line', { pts, o }),
      imageOverlay: (url, bb, o) => layer('night', { url, bb, o, n: 0, setUrl(u) { this.url = u; this.n++; return this; } }),
      layerGroup: () => layer('group', { items: [], clearLayers() { this.items = []; return this; } }),
      latLngBounds: pts => ({ pts }), geoJSON: () => layer('geo', {}), control: { layers: () => layer('ctl', {}) },
      DomEvent: { stopPropagation() {} } };
    window.__map = id => maps.filter(m => m.id === id && !m.removed).pop() || null;
  });
  const there = sel => ev(s => !!document.querySelector(s), sel);
  p.setDefaultTimeout(5000);
  const inside = () => ev(() => { const o = document.querySelector('.bgover'); if (!o) return 'no box'; const R = o.getBoundingClientRect();
    const st = $('bgStage').getBoundingClientRect(), out = [];
    if (o.scrollHeight > o.clientHeight + 1 || o.scrollWidth > o.clientWidth + 1) out.push('scrolls ' + [o.scrollHeight, o.clientHeight, o.scrollWidth, o.clientWidth]);
    o.querySelectorAll('button,table,h3').forEach(x => { const r = x.getBoundingClientRect(); if (r.left < R.left - 1 || r.right > R.right + 1 || r.top < R.top - 1 || r.bottom > R.bottom + 1) out.push('outside: ' + x.textContent.slice(0, 20)); });
    if (R.left < st.left - 1 || R.right > st.right + 1 || R.top < st.top - 1 || R.bottom > st.bottom + 1) out.push('box off the stage');
    return out.join('; ') + '|' + (o.querySelector('.bgoin').style.zoom || '1'); });

  console.log('\nBackgammon against the app');
  await ev(() => { window.__realReload = lkReload; lkReload = async () => true; GAMES = []; GAME_PLAYERS = [];
    ['bgApp:', 'bgAppTally:', 'bgAppHist:'].forEach(k => localStorage.removeItem(k + ME.id)); BG_PACE = 0.02; showSheet('games'); renderGames(); });
  const finish = (seat, dice, more) => ev(({ seat, dice, more }) => {
    clearTimeout(BG_TIMER); const s = bgAppLoad(); const mine = new Array(26).fill(0), other = new Array(26).fill(0);
    mine[1] = 1; mine[0] = 14; other[more.at] = more.none ? 15 : 2; other[0] = more.none ? 0 : 13;
    Object.assign(s.board, bgJoin(mine, other, seat), { dice, offer: null, last: null, cube: more.cube || 1 }); s.turn = seat; bgAppSave(s); BG_T = null; BG_THINK = false;
    const t = bgAppLoad(); bgLocalMove(t, seat, [[1, dice[0]]]); bgAppSave(t); bgPaint(); }, { seat, dice, more });
  const rec = () => ev(() => Object.fromEntries([...document.querySelectorAll('.bgover .bgrec tbody tr')].map(r => [r.cells[0].textContent, [...r.cells].slice(1).map(c => c.textContent).join('|')])));
  // An earlier match, best of 3, two games to none, so all games and this match differ.
  await ev(() => { for (let i = 0; i < 2; i++) { const s = bgAppNew('easy', false, 'match' in {} ? null : { id: 5, of: 3, won: null }); bgLocalEnd(s, 0, 1, 1); bgAppSave(s); } });
  await ev(() => { localStorage.removeItem('bgApp:' + ME.id); renderGames(); });
  await p.click('#bgVsApp'); await settle();
  ok('first to 5, 7 or 11 points beside the best of', await ev(() => [...document.querySelectorAll('#bglTo button')].map(x => x.textContent).join()) === 'First to 5,First to 7,First to 11');
  await shot('picker');
  await p.click('[data-bgof="3"]'); await p.click('[data-bglevel="easy"]'); await settle();
  await finish(0, [3, 3], { at: 10 }); await settle();
  let r = await rec();
  ok('a match has a column of its own, in between', /This game This match All games/i.test(await text('.bgover .bgrec thead')), await text('.bgover .bgrec thead'));
  ok('  this game, this match, all games', r['Points scored'] === '1|0|1|0|3|0', JSON.stringify(r));
  ok('  matches won always there, under All games', r['Matches won'] === '||||1|0', JSON.stringify(r));
  await p.click('#bgAppGo2'); await settle(); await finish(1, [6, 5], { at: 5 }); await settle(); r = await rec();
  ok('  and they add up over the match', r['Games won'] === '||1|1|3|1' && r['Points scored'] === '0|1|1|1|3|1', JSON.stringify(r));
  await shot('bgover-390');
  for (const [w, h] of [[360, 640], [390, 844], [412, 915], [320, 568], [844, 390], [667, 375], [915, 412], [568, 320]]) {
    await p.setViewportSize({ width: w, height: h }); await settle(250); const f = await inside();
    ok(`  all of it on the screen at ${w} by ${h}`, f.startsWith('|'), f); if (process.env.SHOTS) console.log('      zoom ' + f.split('|')[1]); await shot('bgover-' + w + 'x' + h); }
  await p.setViewportSize({ width: 390, height: 844 }); await settle();

  await p.click('#bgAppGo2'); await settle(); await finish(0, [2, 1], { at: 7 }); await settle();
  await ev(() => bgBackToList()); await settle();
  await p.clock.setFixedTime(new Date('2026-12-29T10:05:00Z'));   // a match is known by when it was started
  await p.click('#bgVsApp'); await settle(); await p.click('[data-bgof="p5"]'); await p.click('[data-bglevel="easy"]'); await settle();
  ok('playing to points: the bar says so', /first to 5 points, game 1/i.test(await text('.bglevel')), await text('.bglevel'));
  await finish(0, [2, 1], { at: 10, none: true }); await settle();
  ok('a gammon counts 2', /The first to 5 points: you 2, the app 0/.test(await text('.bgover')), await text('.bgover'));
  await p.click('#bgAppGo2'); await settle(); await finish(1, [2, 1], { at: 25, none: true }); await settle();
  ok('  and a backgammon 3', /you 2, the app 3/.test(await text('.bgover')), await text('.bgover'));
  await p.click('#bgAppGo2'); await settle(); await finish(0, [2, 1], { at: 10, none: true }); await settle();
  ok('4 points is not enough', /you 4, the app 3/.test(await text('.bgover')) && await there('#bgAppGo2'));
  ok('  the next one is the Crawford game when the cube is on, once', await ev(() => { const s = bgAppLoad(), c = bgAppCrawford(s.match), n = bgAppNew('easy', true, s.match);
    const on = n.board.crawford, off = bgAppNew('easy', false, s.match).board.crawford; return c === true && on === true && !off; }));
  await p.click('#bgAppGo2'); await settle(); await finish(0, [2, 1], { at: 3 }); await settle();
  ok('5 points wins the match, and says so', /You win the match! First to 5 points, 5 points to 3/.test(await text('.bgover')) && await there('#bgAgain'), await text('.bgover'));
  ok('  after which nothing is left of it to carry on', await ev(() => !bgAppMatch(bgAppLoad())));
  ok('  still on one screen', (await inside()).startsWith('|'), await inside());
  await ev(() => { bgShut(); showSheet('games'); renderGames(); gmOpenRes('backgammon'); }); await settle();
  ok('Results: matches won by length', /Best of 3 2 0/.test(await text('#bgMatchTab')) && /First to 5 points 1 0/.test(await text('#bgMatchTab')), await text('#bgMatchTab'));
  ok('  and each match with its totals', await ev(() => document.querySelectorAll('#bgMatchBox li').length) === 3
    && /First to 5 points: you won, 5–3.*games 3–1, points 5–3/.test(await words('#bgMatchBox')), await words('#bgMatchBox'));
  await ev(() => { $('bgMatchBox').open = true; }); await shot('bg-results');
  // Reset at the end of a game: the question is on the board, a match going on keeps its score.
  await ev(() => { bgAppSave(bgAppNew('easy', false, { id: 77, of: 7, won: null })); showSheet('games'); bgOpen(BG_APP); }); await settle();
  await finish(0, [2, 1], { at: 7 }); await settle();
  await p.click('#bgOverReset'); await settle();
  ok('Reset table at the end of a game asks on the board', /Reset the results table against the app/.test(await text('#bgStage')), (await text('#bgStage')).slice(0, 200));
  await shot('bg-reset');
  await ev(() => { [...document.querySelectorAll('#bgStage button')].find(x => /^Reset$/.test(x.textContent.trim())).click(); }); await settle();
  r = await rec();
  ok('  yes: all games back to nothing, the match going on kept', await ev(() => bgHist().length === 1 && bgTally().you.games === 0) && /you 1, the app 0/.test(await text('.bgover')), JSON.stringify(r));

  console.log('\nBackgammon with someone');
  await ev(() => { bgShut(); showSheet('games');
    const bd = (seat, pts, m) => ({ pts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -2, 0, 0], bar: [0, 0], off: [15, 13], cube: 1, stats: { dbl: [2, 1], hit: [1, 0] }, last: null, win: { seat, pts, kind: pts } });
    const g = (id, day, b, match = null) => ({ id, match, kind: 'backgammon', status: 'ended', turn: 0, turn_no: 40, created_at: `2026-12-${day}T10:00:00Z`, ended_at: `2026-12-${day}T11:00:00Z`, board: b });
    GAMES = [g(901, 20, bd(1, 1)), g(902, 21, bd(0, 2), { of: 11, first: 902 }), g(903, 22, bd(0, 3), { of: 11, first: 902 })];
    GAME_PLAYERS = GAMES.flatMap(x => [{ game_id: x.id, user_id: 'me', seat: 0, sheet: {}, done_turn: 0 }, { game_id: x.id, user_id: 'sandra', seat: 1, sheet: {}, done_turn: 0 }]); });
  ok('a match to 11 counts', await ev(() => { const t = gmTagOf(lkGame(903)); return !!t && t.of === 11; }), await ev(() => JSON.stringify(gmTagOf(lkGame(903)))));
  await ev(() => bgOpen(903)); await settle(400); r = await rec();
  ok('  its table has this match too', r['Points scored'] === '3|0|5|0|5|1' && 'Matches won' in r, JSON.stringify(r));
  ok('  on one screen', (await inside()).startsWith('|'), await inside()); await shot('bg-two');
  await ev(() => { bgShut(); showSheet('gmRes'); GM_RES = 'backgammon'; gmResPaint(); window.__del = []; window.__wasRpc = sb.rpc;
    sb.rpc = async (n, x) => { if (n === 'delete_game') { window.__del.push(x.g); return { data: null, error: null }; } return window.__wasRpc.call(sb, n, x); }; });
  sayYes = false; await p.click('[data-bgpairreset]'); await settle(); asked.length && ok('its own reset asks, and says for everyone', /for everyone who played/.test(asked[asked.length - 1]), asked[asked.length - 1]);
  ok('  no: nothing goes', await ev(() => window.__del.length) === 0);
  await ev(() => { sb.rpc = window.__wasRpc; });
  await ev(() => { GM_69 = true; window.__pick = gmPickMatch(['me', 'sandra'], 'backgammon'); }); await settle();
  ok('starting one offers a match to 11 points', await there('[data-gmof="11"]') && /Match to 11 points/.test(await text('[data-gmof="11"]')));
  await ev(() => document.querySelectorAll('.daypick').forEach(x => x.remove()));
  await ev(() => { window.__pick = gmPickMatch(['me', 'sandra'], 'cargo'); }); await settle();
  ok('  the other games still stop at 7', !(await there('[data-gmof="11"]')) && await there('[data-gmof="7"]'));
  await ev(() => document.querySelectorAll('.daypick').forEach(x => x.remove()));

  console.log('\nFive Crowns');
  await ev(() => { GAMES = []; GAME_PLAYERS = []; window.__crowns = null; let id = 2000;
    sb.rpc = async (n, x) => {
      if (window.__noStep && /crowns/.test(n)) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n + ' in the schema cache' } };
      if (window.__noSignal && n === 'crowns_round') return { data: null, error: { message: 'Failed to fetch' } };
      if (n === 'new_crowns') { window.__crowns = x; id++; GAMES.unshift({ id, kind: 'fivecrowns', status: 'playing', turn: 0, turn_no: 1, created_by: 'me', created_at: '2026-12-29T09:00:00Z',
          board: { players: x.players, rounds: [], place: x.place || '', notes: '' } });
        x.players.filter(q => q.id).forEach((q, i) => GAME_PLAYERS.push({ game_id: id, user_id: q.id, seat: i, sheet: {}, done_turn: 0 })); return { data: id, error: null }; }
      const g = GAMES.find(q => q.id === x.g);
      if (n === 'crowns_round') { g.board.rounds[x.r] = { p: x.pts, o: x.went_out }; const end = g.board.rounds.length === 11; if (end) { g.status = 'ended'; g.ended_at = '2026-12-29T10:00:00Z'; } return { data: end ? 'ended' : 'saved', error: null }; }
      if (n === 'crowns_note') { g.board.place = x.place; g.board.notes = x.notes; return { data: null, error: null }; }
      if (n === 'delete_game') return { data: null, error: null };
      return window.__wasRpc.call(sb, n, x); };
    showSheet('games'); renderGames(); });
  await ev(() => { gmSheetsOpen(); $('fcNew').scrollIntoView({ block: 'center' }); }); await shot('games');
  await p.click('#fcNew'); await settle();
  ok('you are on it first', /You deals first/.test(await text('#fcList')), await text('#fcList'));
  await p.selectOption('#fcUsers', 'sandra'); await p.fill('#fcName', 'Robin'); await p.click('#fcNameAdd'); await settle();
  await p.fill('#fcName', 'robin'); await clearToasts(); await p.click('#fcNameAdd'); await settle();
  ok('the same name twice is not taken', /already playing/.test(await toasts()));
  await p.fill('#fcName', ''); await p.fill('#fcPlace', 'The boat'); await shot('fc-pick');
  await p.click('#fcwGo'); await settle();
  ok('started: the players in order, with ids for those with a sign-in', await ev(() => window.__crowns.players.map(x => x.id || '-').join()) === 'me,sandra,-', await ev(() => JSON.stringify(window.__crowns)));
  ok('  round 1 on the screen', /Threes Round 1 of 11 · 3 cards each/.test(await text('#fcForm')) && await p.isDisabled('#fcSave'), await text('#fcForm'));
  const put = async (vals) => { for (let i = 0; i < vals.length; i++) await p.fill('#fcI' + i, String(vals[i])); };
  await put([5, 7, 9]);
  ok('nobody on 0: not ready', await p.isDisabled('#fcSave') && /scores 0/.test(await text('#fcHint')));
  await put([0, 7, 0]);
  ok('two on 0: say who', await p.isDisabled('#fcSave') && /More than one 0/.test(await text('#fcHint')));
  await p.click('[data-fcout="2"]'); await settle(100);
  ok('  tapped: ready', !(await p.isDisabled('#fcSave')) && await p.getAttribute('[data-fcout="2"]', 'aria-pressed') === 'true');
  await ev(() => { window.__noSignal = true; }); await clearToasts(); await p.click('#fcSave'); await settle();
  ok('no signal: it says so and keeps the numbers', /Your numbers are kept/.test(await toasts()) && await p.inputValue('#fcI1') === '7');
  await ev(() => { fcBackToList(); }); await settle();
  ok('it is under Going on, in plain words', /Five Crowns with Sam and Robin/.test(await text('#gamesBody')) && !/<span|&lt;/.test(await text('#gamesBody')), (await text('#gamesBody')).slice(0, 200));
  ok('  and never counted as waiting for you', await ev(() => lkWaitingCount()) === 0 && await ev(() => gmWaitingOn(GAMES[0]).length) === 0);
  await p.click('#gmSheetsBody [data-crowns]'); await settle();
  ok('  opened again: the numbers are still there', await p.inputValue('#fcI1') === '7' && !(await p.isDisabled('#fcSave')));
  await ev(() => { window.__noSignal = false; }); await p.click('#fcSave'); await settle();
  ok('saved: in the table, and on to Fours, Sam dealing', /Fours/.test(await text('#fcForm h3')) && /Sam deals/.test(await text('#fcForm')) && /Threes 0 7 0/.test(await text('.fctab tbody')), await text('#fcBody'));
  await put([4, 0, 12]); await p.click('#fcSave'); await settle(); await clearToasts(); await shot('fc-play');
  await p.click('[data-fcround="0"]'); await settle();
  ok('tap a round to change it', /Change Threes/.test(await text('#fcForm h3')) && await p.inputValue('#fcI1') === '7');
  await put([0, 8, 3]); await p.click('#fcSave'); await settle();
  ok('  changed, and back to Fives', /Threes 0 8 3/.test(await text('.fctab tbody')) && /Fives/.test(await text('#fcForm h3')) && /Total 4 8 15/.test(await text('.fctab tfoot')), await text('.fctab'));
  for (let i = 2; i < 11; i++) { await put([0, 10, 5]); await p.click('#fcSave'); await settle(120); }
  ok('Kings done: the winner, and everyone’s total', /You won with 4 points/i.test(await text('.pdover')) && /You 4 Robin 60 Sam 98/.test(await text('.pdover')), await text('.pdover'));
  await clearToasts(); await shot('fc-end');
  await ev(() => fcShut()); await ev(() => { showSheet('games'); renderGames(); gmOpenRes('fivecrowns'); }); await settle();
  ok('Results: a line for each person', /You 1 1 4 4 10/.test(await text('#fcRec')) && /Robin 1 0 60 60 0/.test(await text('#fcRec')) && /Sam 1 0 98 98 1/.test(await text('#fcRec')), await text('#fcRec'));
  ok('  and the game', /You won with 4 points/.test(await text('#gmResBody')) && /The boat/.test(await text('#gmResBody')));
  await shot('fc-results');
  await ev(() => { window.__noStep = true; showSheet('games'); renderGames(); gmSheetsOpen(); }); await p.click('#fcNew'); await settle();
  await p.selectOption('#fcUsers', 'sandra'); await clearToasts(); await p.click('#fcwGo'); await settle();
  ok('before step 85 it says so', /needs the step 85 file/.test(await toasts()), await toasts());
  await ev(() => { document.querySelectorAll('.daypick').forEach(x => x.remove()); window.__noStep = false; sb.rpc = window.__wasRpc; lkReload = window.__realReload; GAMES = []; GAME_PLAYERS = []; });

  console.log('\nWishlist');
  await ev(() => { const w = (id, title, x) => Object.assign({ id, title, app: 'contacts', notes: 'About ' + title, status: 'idea', created_by: 'me', created_at: `2026-12-0${id}T10:00:00Z`, priority: null }, x);
    WISHES = [w(1, 'Apples'), w(2, 'Boats', { priority: 3 }), w(3, 'Canals', { priority: 1, created_by: 'sandra' }), w(4, 'Ducks', { priority: 2 })];
    window.__rows.wishes = WISHES; loadLists = async () => true; WISH_SORT = 'az'; showSheet('wish'); renderWish(); });
  await settle();
  const names = () => ev(() => [...document.querySelectorAll('#wishBody [data-wpri]')].filter(b => /:1$/.test(b.dataset.wpri)).map(b => WISHES.find(w => w.id === parseInt(b.dataset.wpri)).title).join());
  ok('High, Medium and Low on each, with the one it is picked out', await ev(() => document.querySelector('[data-wpri="3:1"]').getAttribute('aria-pressed')) === 'true' && await ev(() => document.querySelectorAll('.wpri').length) === 3);
  ok('  Tile/Area order as before', await names() === 'Apples,Boats,Canals,Ducks', await names());
  await p.click('[data-wsort="pri"]'); await settle();
  ok('sorted by priority, under headings', await names() === 'Canals,Ducks,Boats,Apples' && await ev(() => [...document.querySelectorAll('.wprih')].map(x => x.textContent).join()) === 'High,Medium,Low,No priority yet', await names());
  await clearToasts(); await ev(() => $('wishLists').scrollIntoView()); await shot('wish');
  await clearW(); await p.click('[data-wpri="3:1"]'); await settle();
  ok('tapped again: taken off, someone else’s too', (await writes()).some(w => w.table === 'wishes' && w.patch && w.patch.priority === null), JSON.stringify(await writes()));

  console.log('\nTravel');
  await ev(() => {
    const T = window.__trv; CONTACTS.push({ id: 9001, first_name: 'Sam', last_name: 'Pretend' });
    const st = (id, trip_id, place, d) => ({ id, trip_id, created_by: 'me', kind: 'hotel', place, address: 'Somewhere', in_local: d + 'T16:00', out_local: d + 'T20:00', tz: 'UTC', starts_at: d + 'T16:00:00Z', ends_at: d + 'T20:00:00Z', lat: 7, lng: 98, item_id: null });
    const me = trvParty({ owner_id: 'me' })[0]; window.__me = me;
    T.trips.push({ id: 1, owner_id: 'me', name: 'Together', who: [{ id: null, name: me }, { id: 9001, name: 'Sam' }], everyone: false, created_at: '2026-10-01T10:00:00Z' },
      { id: 2, owner_id: 'me', name: 'On my own', who: [], everyone: true, created_at: '2026-10-01T10:00:00Z' });
    T.trip_stays.push(st(21, 1, 'Beach House', '2026-11-01'), st(22, 2, 'Station Inn', '2026-11-05'));
    window.__open = { trips: [{ id: 3, owner_id: 'sandra', name: 'Quiet week', who: [{ id: null, name: 'Sam Pretend' }], everyone: true, created_at: '2026-10-01T10:00:00Z' }],
      legs: [{ id: 31, trip_id: 3, how: 'train', from_place: 'Leeds', to_place: 'York', stops: [], dep_local: '2026-11-10T10:00', arr_local: '2026-11-10T11:00', starts_at: '2026-11-10T10:00:00Z', ends_at: '2026-11-10T11:00:00Z', dep_tz: 'UTC', arr_tz: 'UTC' }],
      stays: [Object.assign(st(33, 3, 'Minster View', '2026-11-10'))], plans: [{ id: 35, trip_id: 3, what: 'Museum', day: '2026-11-10', done: true }], reviews: [{ stay_id: 33, user_id: 'sandra', stars: 4, again: true }] };
    sb.rpc = async (n, x) => n === 'open_trips' ? (window.__no85 ? { data: null, error: { code: 'PGRST202', message: 'schema cache' } } : { data: JSON.parse(JSON.stringify(window.__open)), error: null }) : window.__wasRpc.call(sb, n, x);
  });
  const load = () => ev(async () => { showSheet('travel'); await trvLoad(); renderTravel(); });
  await load(); await settle();
  const heads = sel => ev(s => [...document.querySelectorAll(s + ' .trvgrp')].map(b => b.childNodes[1].textContent).join('|'), sel);
  const mine = (await ev(() => window.__me)).split(' ')[0];
  ok('trips under whose they are: mine, ours, then theirs', await heads('#trvPast') === `${mine}’s|${mine} and Sam’s|Sam’s`, await heads('#trvPast'));
  ok('  and the places stayed', await heads('#trvStayedList') === `${mine}’s|${mine} and Sam’s|Sam’s`, await heads('#trvStayedList'));
  await ev(() => { const d = document.querySelector('#trvStayedList').closest('details'); if (d) d.open = true; }); await shot('travel');
  await ev(() => [...document.querySelectorAll('#trvPast .trvgrp')].pop().click()); await settle();
  ok('tap to hide theirs, remembered', !/Quiet week/.test(await words('#trvPast')) && /hidden/.test(await words('#trvPast')) && /Minster View/.test(await words('#trvStayedList')));
  await load(); ok('  after loading again too', !/Quiet week/.test(await words('#trvPast')));
  await ev(() => [...document.querySelectorAll('#trvPast .trvgrp')].pop().click()); await settle();
  ok('  and back', /Quiet week/.test(await words('#trvPast')));
  await ev(() => { [[1, '2027-06-01'], [3, '2027-02-01']].forEach(([id, d]) => { const s = TRV_STAYS.concat(TRV_OPEN.stays).find(x => x.trip_id === id); s.__was = [s.starts_at, s.ends_at, s.in_local, s.out_local];
    Object.assign(s, { starts_at: d + 'T16:00:00Z', ends_at: d + 'T20:00:00Z', in_local: d + 'T16:00', out_local: d + 'T20:00' }); }); renderTravel(); }); await settle();
  ok('Coming up starts with whoever is off soonest', await heads('#trvSoon') === `Sam’s|${mine} and Sam’s`, await heads('#trvSoon'));
  await load(); await settle();
  await ev(() => trvOpen(3)); await settle(400);
  ok('someone else’s trip: where, when and the stay', /Leeds/.test(await words('#trvTrip')) && /Minster View/.test(await words('#trvTrip')) && /lets everyone look at it/.test(await words('#trvTrip')), await words('#trvTrip'));
  const live = await ev(() => [...document.querySelectorAll('#trvTripBody button,#trvTripBody input,#trvTripBody select,#trvTripBody [role=button]')].filter(x => !x.closest('.leaflet-container,#trvMap')).map(x => x.id || x.textContent.trim()).join('|'));
  ok('  with nothing to change it by', live === '', live);
  await shot('trip-look');
  ok('  and it is not in your Daily Log or your own lists', await ev(() => !TRV_TRIPS.some(t => t.id === 3) && !TRV_LEGS.some(l => l.trip_id === 3) && !TRV_STAYS.some(l => l.trip_id === 3)));
  await ev(() => trvOpen(1)); await settle(400);
  ok('your own: a tick for everyone, off', await there('#trvAll') && !(await p.isChecked('#trvAll')) && /Who went/.test(await words('#trvTrip')));
  await ev(() => { document.querySelector('#trvSeen').open = true; document.querySelector('#trvSeen').scrollIntoView(); }); await shot('trip-mine');
  await p.click('#trvAll'); await settle();
  ok('  ticked: saved', await ev(() => window.__trv.trips.find(t => t.id === 1).everyone) === true || JSON.stringify(await writes()).includes('"everyone":true'), JSON.stringify((await writes()).slice(-1)));
  await ev(() => trvOpen(2)); await settle(400);
  ok('nobody chosen: + Me is offered', await there('#trvWhoMe'));
  await p.click('#trvWhoMe'); await settle();
  ok('  and puts you on it', await ev(() => arr(window.__trv.trips.find(t => t.id === 2).who).length) === 1 && !(await there('#trvWhoMe')));
  await ev(() => { window.__no85 = true; }); await load(); await settle();
  ok('before step 85: your own trips as usual, nothing about others', /Together/.test(await words('#trvPast')) && !/Quiet week/.test(await words('#travel')) && !(await there('#trvEye')));

  await ev(() => openHelp('fivecrowns')); await settle();
  ok('Help has them', await ev(() => { const t = $('helpBody').textContent.replace(/\s+/g, ' '); return !!$('h-fivecrowns') && /First to 5, 7 or 11/.test(t) && /Whose trips/.test(t) && /under High, Medium and Low/.test(t); }));
  ok('no errors on the page', !errors.length, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
