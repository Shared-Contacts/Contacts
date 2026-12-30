// 29 Dec 2026 (version 2026.12.29.1). Travel: Completed on journeys and stays
// (ML542), today picked out in Day by day (ML543), names on the map and places
// that open in the maps app (ML544), who a trip is for (ML545). Games: each
// player's name in a colour of their own under Going on (ML546). Backgammon:
// best of 3, 5, 7 or 11 against the app, the record at the end of a game and
// under Results, and the resets (ML547). Step 84 itself is step84.test.js.
// The people and places are pretend ones; the page runs on 29 Dec 2026.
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
      const match = r => where.every(([c, v]) => String(r[c]) === String(v));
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
        eq(c, v) { where.push([c, v]); return api; },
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
  const trip = () => ev(() => { TRV_CUR = 1; showSheet('trvTrip'); renderTrvTrip(); });
  await ev(() => {
    const T = window.__trv, leg = (id, from, to, d, a, x) => T.trip_legs.push(Object.assign({ id, trip_id: 1, created_by: 'me', how: 'plane', from_place: from, to_place: to,
      from_lat: 1.36, from_lng: 103.99, to_lat: 8.11, to_lng: 98.31, stops: [], dep_local: d, arr_local: a, dep_tz: 'Asia/Singapore', arr_tz: 'Asia/Bangkok',
      starts_at: d + ':00Z', ends_at: a + ':00Z', item_id: 50 + id }, x));
    T.trips.push({ id: 1, owner_id: 'me', name: 'Winter sun', who: [], created_at: '2026-12-01T10:00:00Z' });
    leg(10, 'Changi', 'Phuket', '2026-12-18T10:15', '2026-12-18T12:20'); leg(11, 'Phuket', 'Changi', '2027-01-03T10:00', '2027-01-03T12:00');
    T.trip_stays.push({ id: 20, trip_id: 1, created_by: 'me', kind: 'hotel', place: 'Beach House', in_local: '2026-12-23T16:00', out_local: '2027-01-02T10:00',
      tz: 'Asia/Bangkok', starts_at: '2026-12-23T09:00:00Z', ends_at: '2027-01-02T03:00:00Z', lat: 7.9, lng: 98.3, item_id: 70 });
  });
  await ev(async () => { showSheet('travel'); await trvLoad(); renderTravel(); }); await trip(); await settle();

  console.log('\nCompleted, and today');
  ok('a journey that has gone has a Completed box; one to come has not', await there('[data-trvcomp="trip_legs:10"]') && !(await there('[data-trvcomp="trip_legs:11"]')));
  ok('  and a stay that has begun', await there('[data-trvcomp="trip_stays:20"]'));
  await clearW(); await p.click('[data-trvcomp="trip_legs:10"]'); await settle();
  ok('ticked: saved, shown ticked, and the journey itself not opened', await ev(() => window.__trv.trip_legs.find(l => l.id === 10).done) === true
    && await p.getAttribute('[data-trvcomp="trip_legs:10"]', 'aria-pressed') === 'true' && !(await p.isVisible('#trvLeg')));
  ok('  Day by day says so too', /Changi → Phuket.*Completed/.test(await text('#trvDays')), await text('#trvDays'));
  await p.focus('[data-trvcomp="trip_legs:10"]'); await p.keyboard.press('Enter'); await settle();
  ok('  Enter on it unticks it, and nothing opens', await ev(() => window.__trv.trip_legs.find(l => l.id === 10).done) === false && !(await p.isVisible('#trvLeg')));
  await ev(() => { window.__trvFail = (t, op) => op === 'update' ? { code: 'PGRST204', message: "Could not find the 'done' column in the schema cache" } : null; });
  await clearToasts(); await p.click('[data-trvcomp="trip_stays:20"]'); await settle();
  ok('before step 84 is run it says so, and stays unticked', /step 84/.test(await toasts()) && await p.getAttribute('[data-trvcomp="trip_stays:20"]', 'aria-pressed') === 'false', await toasts());
  await ev(() => { window.__trvFail = null; });
  ok('today is picked out, once, with where you are staying', await ev(() => document.querySelectorAll('.trvtoday').length) === 1
    && /Tue 29 Dec.*today.*Nothing planned today. Staying at Beach House/i.test(await text('.trvtoday')), await text('.trvtoday'));
  await ev(async () => { window.__trv.trip_plans.push({ id: 30, trip_id: 1, created_by: 'me', what: 'Boat trip', day: '2026-12-29', from_time: '09:00', starts_at: '2026-12-29T02:00:00Z' });
    await trvLoad(); renderTrvTrip(); });
  ok('  with something on it, that is what is picked out', /Boat trip/.test(await text('.trvtoday')) && !/Nothing planned/.test(await text('#trvDays')) && !/3 Jan/.test(await text('.trvtoday')));
  await shot('trip');

  console.log('\nWho is going');
  const cid = await ev(() => { const c = CONTACTS.find(x => pickable(x) && !x.is_organisation && x.first_name && x.last_name && x.id !== (MY_PROFILE || {}).my_contact_id); return { id: c.id, name: fullName(c), first: c.first_name.split(' ')[0] }; });
  ok('nobody yet: the Daily Log row as before, with no name', !(await ev(() => /trvforn/.test(trvLogHtml('2026-12-29')))));
  await p.click('#trvWhoAdd'); await settle(); await p.fill('#pkQ', cid.name); await settle(); await p.click(`[data-pk="${cid.id}"]`); await settle(500);
  ok('someone added from Contacts, kept as their card and name', await ev(() => JSON.stringify(window.__trv.trips[0].who)) === JSON.stringify([{ id: cid.id, name: cid.name }]));
  const log = await ev(() => { const d = document.createElement('div'); d.innerHTML = trvLogHtml('2026-12-29');
    return { names: [...d.querySelectorAll('.trvforn')].map(x => x.textContent), wash: [...d.querySelectorAll('.trvleg')].every(x => /background/.test(x.getAttribute('style') || '')),
      faces: d.querySelectorAll('button[data-trvface]').length, n: d.querySelectorAll('.trvleg').length }; });
  ok('the Daily Log: their first name, a light colour and their face on every row', log.n === 2 && log.names.length === 2 && log.names.every(n => n === cid.first) && log.wash && log.faces === 2, JSON.stringify(log));
  await ev(() => { LOG_OWNER = null; const d = document.createElement('div'); d.id = 'zzlog'; d.innerHTML = trvLogHtml('2026-12-29'); $('trvTripBody').prepend(d); $('trvTripBody').scrollTop = 0; });
  await p.click('#zzlog [data-trvface]'); await settle(500);
  ok('  tapping the face opens their contact', await p.isVisible('#detail') && await ev(() => CURRENT.id) === cid.id);
  await ev(() => { $('detail').classList.add('hidden'); $('zzlog') && $('zzlog').remove(); });
  await ev(async () => { window.__trv.trip_legs[0].who = 'Zed Young, Ann Old'; await trvLoad(); });
  ok('a journey with its own names uses those', await ev(() => { const d = document.createElement('div'); d.innerHTML = trvLogHtml('2026-12-18'); return d.querySelector('.trvforn').textContent; }) === 'Zed and Ann');
  await ev(id => { window.__wasMe = MY_PROFILE; MY_PROFILE = Object.assign({}, MY_PROFILE, { my_contact_id: id }); }, cid.id);
  ok('a trip only for you says nothing', !(await ev(() => /trvforn/.test(trvLogHtml('2026-12-29')))));
  await ev(() => { MY_PROFILE = window.__wasMe; }); await trip();
  await p.click('[data-trvwhox="0"]'); await settle(400);
  ok('taken off again', await ev(() => window.__trv.trips[0].who.length) === 0);
  await ev(() => { ['trvTrip', 'travel'].forEach(x => $(x).classList.add('hidden')); });

  console.log('\nGoing on: a colour each');
  await ev(() => { GAMES_READY = true; GAMES_FAILED = false; window.__reload = lkReload; lkReload = async () => true;
    const bd = { pts: BG_START_PTS, bar: [0, 0], off: [0, 0], dice: null, cube: 1, cubeon: false };
    GAMES = [{ id: 901, kind: 'backgammon', status: 'playing', turn: 1, turn_no: 4, created_at: '2026-12-28T10:00:00Z', board: bd },
      { id: 902, kind: 'backgammon', status: 'playing', turn: 0, turn_no: 4, created_at: '2026-12-28T10:00:00Z', board: bd }];
    GAME_PLAYERS = [901, 902].flatMap(id => [{ game_id: id, user_id: 'me', seat: 0, sheet: {}, done_turn: 0 }, { game_id: id, user_id: 'sandra', seat: 1, sheet: {}, done_turn: 0 }]);
    showSheet('games'); renderGames(); });
  const inks = id => ev(i => [...document.querySelectorAll(`[data-lkgame="${i}"] .gmnm`)].map(x => [x.textContent, x.style.color]), id);
  const a = await inks(901), b2 = await inks(902);
  ok('their turn: their name and the turn in the same colour', a.length === 2 && a[0][0] === 'Sam' && a[1][0] === 'Sam’s turn' && a[0][1] === a[1][1], JSON.stringify(a));
  ok('  your turn in yours, a different one', b2[1][0] === 'Your turn' && b2[1][1] !== b2[0][1] && b2[0][1] === a[0][1], JSON.stringify(b2));
  ok('  no kind of game shows raw code for a name: Loxx, Pounds, Cargo, Backgammon', await ev(() => {
    const fns = [...'lkGameLine pdGameLine cgGameLine bgGameLine'.split(' ')].map(n => String(eval(n)));
    return fns.every(s => !/esc\(oth/.test(s)) && !/<span|class=/.test($('gamesBody').textContent); }));
  ok('  every person has a different colour', await ev(() => { const l = [ME.id, ...USERS.map(u => u.id)].map(gmInk); return new Set(l).size === l.length; }));
  await ev(() => { const g = $('gamesBody'); g.scrollTop = g.scrollHeight; }); await shot('going-on');

  console.log('\nBackgammon against the app');
  await ev(() => { GAMES = []; GAME_PLAYERS = []; ['bgApp:', 'bgAppTally:', 'bgAppHist:'].forEach(k => localStorage.removeItem(k + ME.id)); BG_PACE = 0.02; renderGames(); });
  await p.click('#bgVsApp'); await settle();
  ok('one game, or best of 3, 5, 7 or 11', await ev(() => [...document.querySelectorAll('#bglOf button')].map(x => x.textContent).join()) === 'One game,Best of 3,Best of 5,Best of 7,Best of 11');
  await p.click('[data-bgof="3"]'); await p.click('[data-bglevel="easy"]'); await settle();
  ok('the bar says which game of the match it is', /best of 3, game 1/i.test(await text('.bglevel')), await text('.bglevel'));
  // One counter each side from the end, with a double rolled; the other side has some left.
  const finish = (seat, dice, more) => ev(({ seat, dice, more }) => {
    clearTimeout(BG_TIMER); const s = bgAppLoad(); const mine = new Array(26).fill(0), other = new Array(26).fill(0);
    mine[1] = 1; mine[0] = 14; other[more.at] = 2; other[0] = 13;
    Object.assign(s.board, bgJoin(mine, other, seat), { dice, offer: null, last: null }); s.turn = seat; bgAppSave(s); BG_T = null; BG_THINK = false;
    const t = bgAppLoad(); bgLocalMove(t, seat, [[1, dice[0]]]); bgAppSave(t); bgPaint(); }, { seat, dice, more });
  await finish(0, [3, 3], { at: 10 }); await settle();
  const rec = () => ev(() => Object.fromEntries([...document.querySelectorAll('.bgover .bgrec tbody tr')].map(r => [r.cells[0].textContent, [...r.cells].slice(1).map(c => c.textContent).join('|')])));
  let r = await rec();
  ok('won: points, doubles, hits and the loser’s points left, this game beside all games', r['Points scored'] === '1|0|1|0|1|0' && r['Doubles rolled'] === '1|0|1|0|1|0'
    && r['Pieces hit'] === '0|0|0|0|0|0' && r['Points left when beaten'] === '0|20|0|20|0|20' && r['Games won'] === '||1|0|1|0', JSON.stringify(r));
  ok('  the match so far, and Next game', /Best of 3, the first to 2 wins: you 1, the app 0/.test(await text('.bgover')) && await there('#bgAppGo2') && !(await there('#bgAgain')));
  await shot('bg-over');
  await ev(() => bgBackToList()); await settle();
  ok('between games it is still under Going on', /Best of 3: you 1, the app 0 · next game/.test(await text('#bgAppGo')), await text('#bgAppGo'));
  await p.click('#bgAppGo'); await settle(); await p.click('#bgAppGo2'); await settle();
  ok('Next game: game 2, at the same level', /Easy · best of 3, game 2/.test(await text('.bglevel')), await text('.bglevel'));
  await finish(1, [6, 5], { at: 5 }); await settle();
  r = await rec();
  ok('the app wins one: 1 each, your points left counted', r['Games won'] === '||1|1|1|1' && r['Points left when beaten'] === '10|0|10|20|10|20' && /you 1, the app 1/.test(await text('.bgover')), JSON.stringify(r));
  await p.click('#bgAppGo2'); await settle(); await finish(0, [2, 1], { at: 7 }); await settle();
  ok('two won: the match is yours, and Play again starts afresh', /You win the match! Best of 3, 2 games to 1/.test(await text('.bgover')) && await there('#bgAgain') && !(await there('#bgAppGo2')), await text('.bgover'));
  ok('  the record says a match won', (await rec())['Matches won'] === '||||1|0');
  // A hit, counted as it is played.
  const hit = await ev(() => { const s = bgAppNew('easy', false), m = new Array(26).fill(0), o = new Array(26).fill(0); m[10] = 15; o[25 - 7] = 1; o[25 - 1] = 14;
    Object.assign(s.board, bgJoin(m, o, 0), { dice: [3, 1] }); s.turn = 0; bgLocalMove(s, 0, [[10, 3], [10, 1]]); return s.stats; });
  ok('a counter hit is counted, for whoever hit it', JSON.stringify(hit) === '{"dbl":[0,0],"hit":[1,0]}', JSON.stringify(hit));
  await ev(() => { bgShut(); showSheet('games'); renderGames(); gmOpenRes('backgammon'); }); await settle();
  ok('Results: the record, and each finished game', /Games won 2 1/.test(await text('#gmResBody .bgrec')) && await ev(() => document.querySelectorAll('#bgHistBox li').length) === 3, await text('#gmResBody'));
  await ev(() => { $('bgHistBox').open = true; }); await shot('results');
  sayYes = false; await p.click('#bgAppReset'); await settle();
  ok('Reset asks first; no leaves it alone', /Reset the results table against the app/.test(asked.pop()) && await ev(() => bgHist().length) === 3);
  sayYes = true; await p.click('#bgAppReset'); await settle();
  ok('  yes clears the lot', await ev(() => bgHist().length === 0 && bgTally().you.games === 0) && /No finished games of Backgammon/.test(await text('#gmResBody')));
  await ev(() => localStorage.setItem('bgAppTally:' + ME.id, JSON.stringify({ you: { games: 5, pts: 8 }, app: { games: 3, pts: 4 } })));
  await ev(() => { const s = bgAppNew('hard', false); bgLocalEnd(s, 0, 1, 1); bgAppSave(s); gmResPaint(); });
  ok('a score from before is carried on, and says since when the rest is counted', /Games won 6 3/.test(await text('#gmResBody .bgrec')) && /counted from 29 Dec 2026/.test(await text('#gmResBody')), await text('#gmResBody'));

  console.log('\nBackgammon with someone, and resetting');
  await ev(() => { const bd = (seat, stats) => ({ pts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -2, 0, 0], bar: [0, 0], off: [15, 13], cube: 1, stats, last: null, win: { seat, pts: 1, kind: 1 } });
    GAMES = [{ id: 911, kind: 'backgammon', status: 'ended', turn: 0, turn_no: 40, created_at: '2026-12-28T10:00:00Z', ended_at: '2026-12-28T11:00:00Z', board: bd(0, { dbl: [3, 2], hit: [4, 1] }) },
      { id: 912, kind: 'backgammon', status: 'ended', turn: 0, turn_no: 40, created_at: '2026-12-27T10:00:00Z', ended_at: '2026-12-27T11:00:00Z', board: bd(0) },
      { id: 913, kind: 'backgammon', status: 'playing', turn: 0, turn_no: 3, created_at: '2026-12-29T09:00:00Z', board: { pts: BG_START_PTS } }];
    GAME_PLAYERS = GAMES.flatMap(g => [{ game_id: g.id, user_id: 'me', seat: 0, sheet: {}, done_turn: 0 }, { game_id: g.id, user_id: 'sandra', seat: 1, sheet: {}, done_turn: 0 }]); gmResPaint(); });
  const pair = await ev(() => [...document.querySelectorAll('#gmResBody .bgrec')].pop().innerText.replace(/\s+/g, ' '));
  ok('all games with them added up, and an older game not guessed at', /Games won 2 0.*Doubles rolled 3 2.*Pieces hit 4 1.*beaten 0 12/.test(pair) && /not counted in 1 earlier game/.test(await text('#gmResBody')), pair);
  await ev(() => { bgOpen(911); }); await settle(400);
  ok('the end of a game with someone has the table too', /Doubles rolled 3 2 3 2/.test(await text('.bgover')), await text('.bgover'));
  await shot('bg-over-two');
  await ev(() => { bgShut(); showSheet('gmRes'); GM_RES = 'backgammon'; gmResPaint(); window.__del = []; window.__wasRpc = sb.rpc; sb.rpc = async (n, x) => { if (n === 'delete_game') { window.__del.push(x.g); return { data: null, error: null }; } return window.__wasRpc.call(sb, n, x); }; });
  sayYes = false; await p.click('#gmReset'); await settle();
  ok('Reset all Backgammon games asks, and says it is for everyone', /Delete 2 games for everyone who played them/.test(asked.pop()) && await ev(() => window.__del.length) === 0 && await there('#gmReset'));
  sayYes = true; await p.click('#gmReset'); await settle();
  ok('  yes: the finished ones go, the one going on stays', await ev(() => window.__del.sort().join()) === '911,912' && await ev(() => GAMES.map(g => g.id).join()) === '913');
  await ev(() => { sb.rpc = window.__wasRpc; lkReload = window.__reload; });

  ok('Help has them', /Best of 3, 5, 7 or 11/.test(await ev(() => document.body.textContent)) && /Today is picked out in yellow/.test(await ev(() => document.body.textContent)));
  ok('no errors on the page', !errors.length, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
