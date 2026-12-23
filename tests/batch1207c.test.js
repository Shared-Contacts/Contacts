// 7 Dec 2026 (version 2026.12.07.3), ML488: a Travel tile. Trips made of
// journeys (from, to, how, when it leaves and arrives in the local time at
// each place, stops, the flight or train number, the booking reference, the
// cost and notes), coming up and past; a map of each trip, straight lines
// with flights curved; shared like a list; each journey coming up in the
// Calendar (the database does that: step78.test.js), and a travel day's
// journeys in the Daily Log. The three Travel tables are stood in for here
// by a little store that keeps what is written to it, and OpenStreetMap's
// place search by a few places it knows.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;
const PLACES = {
  'london heathrow': { lat: '51.4700', lon: '-0.4543', address: { country_code: 'gb' }, display_name: 'Heathrow Airport, London, Greater London, England, United Kingdom' },
  'auckland': { lat: '-36.8485', lon: '174.7633', address: { country_code: 'nz' }, display_name: 'Auckland, Auckland, New Zealand' },
  'singapore': { lat: '1.2903', lon: '103.8520', address: { country_code: 'sg' }, display_name: 'Singapore, Central, Singapore' },
  'gisborne': { lat: '-38.6623', lon: '178.0176', address: { country_code: 'nz' }, display_name: 'Gisborne, Gisborne District, New Zealand' },
  'los angeles': { lat: '34.0537', lon: '-118.2428', address: { country_code: 'us' }, display_name: 'Los Angeles, Los Angeles County, California' },
  'perth': { lat: '-31.9558', lon: '115.8606', address: { country_code: 'au' }, display_name: 'Perth, Western Australia, Australia' },
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let answer = null, sayYes = true; const asked = [];
  p.on('dialog', d => { asked.push(d.message());
    if (d.type() === 'prompt') return answer === null ? d.dismiss() : d.accept(answer);
    return sayYes ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com|tile\.openstreetmap\.org/, r => r.abort());
  const looked = [];
  await p.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const q = new URL(r.request().url()).searchParams.get('q').toLowerCase(); looked.push(q);
    r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify(PLACES[q] ? [PLACES[q]] : []) }); });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const top = () => ev(() => SHEET_STACK[SHEET_STACK.length - 1]);
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });

  // The Travel tables, kept as they are written to. A journey coming up gets
  // a Calendar entry, as the database gives it one.
  await ev(() => {
    const real = sb.from.bind(sb), T = window.__trv = { trips: [], trip_legs: [], trip_shares: [] };
    let nid = 700, tick = 0;
    window.__trvFail = null;
    sb.from = table => {
      if (!(table in T)) return real(table);
      const where = []; let op = 'select', patch = null, rows = null, single = false;
      const match = r => where.every(([c, v]) => String(r[c]) === String(v));
      const run = () => {
        const f = window.__trvFail && window.__trvFail(table, op); if (f) return { data: null, error: f };
        if (op === 'select') { const out = JSON.parse(JSON.stringify(T[table].filter(match))); return { data: single ? out[0] || null : out, error: null }; }
        if (op === 'insert') {
          window.__writes.push({ op, table, rows });
          const made = rows.map(r => { const x = Object.assign(table === 'trip_shares' ? {} : { id: nid++ },
            { created_at: new Date(Date.UTC(2026, 11, 7, 12, 0, tick++)).toISOString() }, r);
            if (table === 'trip_legs') x.item_id = x.in_calendar !== false && x.starts_at && new Date(x.starts_at) > new Date() ? 9000 + x.id : null;
            return x; });
          T[table].push(...made);
          return { data: single ? JSON.parse(JSON.stringify(made[0])) : JSON.parse(JSON.stringify(made)), error: null };
        }
        if (op === 'update') { window.__writes.push({ op, table, patch, where: where.slice() });
          T[table].filter(match).forEach(r => Object.assign(r, patch)); return { data: null, error: null }; }
        if (op === 'delete') { window.__writes.push({ op, table, where: where.slice() });
          const gone = T[table].filter(match); T[table] = T[table].filter(r => !match(r));
          if (table === 'trips') { const ids = gone.map(r => r.id);
            T.trip_legs = T.trip_legs.filter(r => !ids.includes(r.trip_id)); T.trip_shares = T.trip_shares.filter(r => !ids.includes(r.trip_id)); }
          return { data: null, error: null }; }
      };
      const api = {
        select() { return api; }, order() { return api; },
        eq(c, v) { where.push([c, v]); return api; },
        insert(r) { op = 'insert'; rows = Array.isArray(r) ? r : [r]; return api; },
        update(x) { op = 'update'; patch = x; return api; },
        delete() { op = 'delete'; return api; },
        single() { single = true; return Promise.resolve(run()); },
        then(f, r) { return Promise.resolve(run()).then(f, r); } };
      return api;
    };
  });
  // The map's lines and dots, kept as they are drawn (the tests have no real map).
  await ev(() => { window.__drawn = { lines: [], dots: [], fit: null };
    const mark = o => Object.assign(o, { addTo() { return this; }, bindTooltip() { return this; } });
    L.polyline = (pts, o) => mark({ pts, o, kind: 'line' });
    L.circleMarker = (at, o) => mark({ at, o, kind: 'dot' });
    L.latLngBounds = pts => ({ pts });
    const make = L.map;
    L.map = (...a) => { const m = make(...a); window.__drawn = { lines: [], dots: [], fit: null };
      const add = x => { if (x && x.kind === 'line') window.__drawn.lines.push(x); if (x && x.kind === 'dot') window.__drawn.dots.push(x); };
      const pl = L.polyline, cm = L.circleMarker;
      L.polyline = (p2, o) => { const x = pl(p2, o); x.addTo = () => { add(x); return x; }; return x; };
      L.circleMarker = (p2, o) => { const x = cm(p2, o); x.addTo = () => { add(x); return x; }; return x; };
      m.fitBounds = b => { window.__drawn.fit = b.pts.length; };
      return m; }; });
  const drawn = () => ev(() => ({ lines: window.__drawn.lines.map(l => l.pts.length), dashed: window.__drawn.lines.map(l => !!l.o.dashArray),
    dots: window.__drawn.dots.length, fit: window.__drawn.fit }));
  const store = () => ev(() => JSON.parse(JSON.stringify(window.__trv)));
  const form = () => ev(() => { const f = $('trvForm'); if (!f) return null;
    const o = {}; [...f.elements].forEach(e => { if (e.name) o[e.name] = e.type === 'checkbox' ? e.checked : e.value; });
    return Object.assign(o, { how: TRV_FORM.how, depTz: TRV_FORM.depTz, arrTz: TRV_FORM.arrTz }); });
  const type = async (name, v) => { await p.fill(`#trvForm [name="${name}"]`, v); await p.dispatchEvent(`#trvForm [name="${name}"]`, 'change'); };
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
  const when = (name, v) => ev(([n, v]) => { const e = $('trvForm').elements[n]; e.value = v; e.dispatchEvent(new Event('change')); }, [name, v]);

  console.log('\nThe Travel tile');
  ok('Travel is one of the screens a tile can open, with its own colour', await ev(() =>
    TILE_DEST.travel && TILE_DEST.travel.label === 'Travel' && TILE_DEST.travel.go === openTravel && !!TILE_DEFAULT_COLOUR.travel
    && TILE_DEFAULTS.includes('travel')));
  ok('  it joins the end of a home screen arranged before it came, but not if you had taken it off', await ev(() => {
    const was = MY_PROFILE.home_tiles;
    MY_PROFILE.home_tiles = { tiles: [{ dest: 'contacts', label: 'Contacts', colour: '#2F4858' }, { dest: 'shop', label: 'Shopping', colour: '#4A5340' }], hidden: [] };
    loadTiles(); const a = TILES.map(t => t.dest);
    MY_PROFILE.home_tiles = { tiles: [{ dest: 'contacts', label: 'Contacts', colour: '#2F4858' }], hidden: ['travel'] };
    loadTiles(); const b2 = TILES.map(t => t.dest);
    MY_PROFILE.home_tiles = was; loadTiles();
    return a[0] === 'contacts' && a[1] === 'shop' && a.includes('travel') && !b2.includes('travel'); }));
  await ev(() => showHome()); await settle(300);
  const tileAt = await ev(() => { const t = [...document.querySelectorAll('#homeBody .tile')].find(x => x.querySelector('.tname').textContent === 'Travel');
    return t ? t.dataset.tile : null; });
  ok('the home screen shows a Travel tile', tileAt !== null);

  console.log('\nBefore step 78 has been run');
  await ev(() => { window.__trvFail = (t, op) => op === 'select' ? { code: 'PGRST205', message: "Could not find the table 'public.trips' in the schema cache" } : null; });
  await p.click(`#homeBody .tile[data-tile="${tileAt}"]`); await settle(500);
  ok('tapping the tile opens Travel', await top() === 'travel');
  ok('  it says step 78 is needed first, not that there are no trips', /Run the step 78 file in Supabase/.test(await text('#trvBody')), await text('#trvBody'));
  await ev(() => { window.__trvFail = (t, op) => op === 'select' ? { message: 'Failed to fetch' } : null; });
  await ev(() => openTravel()); await settle(300);
  ok('  a load that fails says so, and that nothing has been lost', /Could not load your trips just now. Nothing has been lost/.test(await text('#trvBody')));
  await ev(() => { window.__trvFail = null; }); await ev(() => openTravel()); await settle(300);
  ok('no trips yet: says how to start one', /No trips yet. Tap the round \+ to plan one/.test(await text('#trvBody')), await text('#trvBody'));

  console.log('\nA new trip, and its first journey');
  answer = 'New Zealand at Christmas';
  await p.click('#trvAdd'); await settle(600);
  let s = await store();
  ok('the + asks what to call it, and makes it', s.trips.length === 1 && s.trips[0].name === 'New Zealand at Christmas' && s.trips[0].owner_id === 'me');
  ok('  and goes straight on to its first journey', await top() === 'trvLeg' && await text('#trvLegTitle') === 'New journey');
  let fm = await form();
  ok('  a flight to start with, reminded three hours before, in the Calendar', fm.how === 'plane' && fm.remind_mins === '180' && fm.in_calendar === true);
  await p.click('[data-trvhow="train"]');
  ok('  by train instead: an hour before', (await form()).remind_mins === '60');
  await p.click('[data-trvhow="plane"]');
  await type('from_place', 'London Heathrow'); await settle(1500);
  ok('each place is found on the map as it is typed in', /Found: Heathrow Airport, London/.test(await text('#trvFromSaid')), await text('#trvFromSaid'));
  ok('  and its times are London time', (await form()).depTz === 'Europe/London' && /London time/.test(await text('[data-trvtz="dep"]')));
  await type('to_place', 'Auckland'); await settle(1500);
  ok('  Auckland: Auckland time', (await form()).arrTz === 'Pacific/Auckland' && /Auckland time/.test(await text('[data-trvtz="arr"]')), JSON.stringify(await form()));
  await type('stops', 'Singapore, Nowhere-ville'); await settle(2800);
  ok('  stops are found too, and one not found is said', /Not found on the map: Nowhere-ville/.test(await text('#trvStopsSaid')), await text('#trvStopsSaid'));
  await type('stops', 'Singapore'); await settle(400);
  ok('  each place is looked up once, a second apart, as OpenStreetMap asks', looked.filter(q => q === 'singapore').length === 1, looked.join());
  await when('dep_local', '2027-12-17T21:30'); await when('arr_local', '2027-12-19T06:10');
  await type('service', 'NZ1, Air New Zealand'); await type('booking_ref', 'ABC123'); await type('cost', '£1,234.50');
  await type('notes', 'Window seat');
  await clearToasts(); await shot('1-form');
  await ev(() => $('trvLegBody').scrollTop = 9999); await shot('2-form-lower'); await ev(() => $('trvLegBody').scrollTop = 0);
  await p.click('#trvLegSave'); await settle(900);
  await shot('3-trip');
  s = await store();
  const L1 = s.trip_legs[0] || {};
  ok('saved: where from and to, with where they are on the map', L1.from_place === 'London Heathrow' && Math.abs(L1.from_lat - 51.47) < 0.01
    && L1.to_place === 'Auckland' && Math.abs(L1.to_lng - 174.7633) < 0.01 && L1.how === 'plane', JSON.stringify(L1));
  ok('  the stop, with where it is', Array.isArray(L1.stops) && L1.stops.length === 1 && L1.stops[0].name === 'Singapore' && Math.abs(L1.stops[0].lat - 1.29) < 0.01);
  ok('  the times as on the ticket, with their time zones', L1.dep_local === '2027-12-17T21:30' && L1.dep_tz === 'Europe/London'
    && L1.arr_local === '2027-12-19T06:10' && L1.arr_tz === 'Pacific/Auckland');
  ok('  and the moments they are: 21:30 in London, and 06:10 in Auckland is 17:10 the day before in London', L1.starts_at === '2027-12-17T21:30:00.000Z'
    && L1.ends_at === '2027-12-18T17:10:00.000Z', L1.starts_at + ' ' + L1.ends_at);
  ok('  the flight, the booking reference, the cost in pounds and the notes', L1.service === 'NZ1, Air New Zealand' && L1.booking_ref === 'ABC123'
    && L1.cost === 1234.5 && L1.currency === 'GBP' && L1.notes === 'Window seat');
  ok('  in the Calendar, three hours before, by whoever added it', L1.in_calendar === true && L1.remind_mins === 180 && L1.created_by === 'me' && L1.trip_id === s.trips[0].id);
  ok('  "Saved, and in the Calendar"', /Saved, and in the Calendar/.test(await toasts()), await toasts());
  ok('back on the trip, its journey', await top() === 'trvTrip' && await text('#trvTripTitle') === 'New Zealand at Christmas');
  const row1 = await text('#trvLegs [data-trvleg]');
  ok('  "London Heathrow → Auckland", leaving and arriving as on the ticket', /London Heathrow → Auckland/.test(row1)
    && /Leaves Fri 17 Dec, 21:30, arrives Sun 19 Dec, 06:10/.test(row1), row1);
  ok('  via Singapore, the flight, the reference and the cost', /via Singapore · NZ1, Air New Zealand · Ref ABC123 · £1,234\.50/.test(row1) && /Window seat/.test(row1), row1);
  ok('  with its dates and cost below', /When 17 Dec – 19 Dec 2027/.test(await text('#trvTripBody')) && /Cost £1,234\.50/.test(await text('#trvTripBody')),
    await text('#trvTripBody'));
  let dw = await drawn();
  ok('the map: one line for each part, flights curved and dashed, a dot at each place, all in view', dw.lines.length === 2
    && dw.lines.every(n => n === 33) && dw.dashed.every(Boolean) && dw.dots === 3 && dw.fit > 60, JSON.stringify(dw));
  ok('  saying the lines are straight, not the real routes', /they don.t follow the real roads, railways or canals/.test(await text('.trvmapcard')));

  console.log('\nMore journeys');
  await p.click('#trvAddLeg'); await settle(500);
  fm = await form();
  ok('a new journey starts where the last finished: from Auckland, in Auckland time', fm.from_place === 'Auckland' && fm.depTz === 'Pacific/Auckland' && fm.how === 'plane', JSON.stringify(fm));
  await type('to_place', 'Gisborne'); await settle(1500);
  await when('dep_local', '2027-12-19T09:00'); await when('arr_local', '2027-12-19T10:05');
  await type('cost', '99'); await ev(() => { const f = $('trvForm'); f.elements.currency.value = 'NZD'; });
  await p.click('#trvLegSave'); await settle(900);
  s = await store();
  ok('  saved, the cost in New Zealand dollars', s.trip_legs.length === 2 && s.trip_legs[1].cost === 99 && s.trip_legs[1].currency === 'NZD'
    && s.trip_legs[1].starts_at === '2027-12-18T20:00:00.000Z');
  ok('  the trip’s cost adds up each currency', /Cost £1,234\.50 \+ NZ\$99\.00/.test(await text('#trvTripBody')), await text('#trvTripBody'));
  await p.click(`[data-trvleg="${s.trip_legs[0].id}"]`); await settle(400);
  ok('tapping a journey opens it to change', await top() === 'trvLeg' && await text('#trvLegTitle') === 'Change journey'
    && (await form()).booking_ref === 'ABC123' && (await form()).cost === '1234.50');
  await p.click('#trvWayBack'); await settle(400);
  fm = await form();
  ok('Add the way back: Auckland to London Heathrow, through Singapore, the time zones swapped', fm.from_place === 'Auckland' && fm.to_place === 'London Heathrow'
    && fm.stops === 'Singapore' && fm.depTz === 'Pacific/Auckland' && fm.arrTz === 'Europe/London' && fm.dep_local === '' && await text('#trvLegTitle') === 'New journey', JSON.stringify(fm));
  await when('dep_local', '2028-01-10T22:00'); await when('arr_local', '2028-01-11T06:00');
  await p.click('#trvLegSave'); await settle(900);
  s = await store();
  ok('  saved, the moments in each place’s time', s.trip_legs.length === 3 && s.trip_legs[2].starts_at === '2028-01-10T09:00:00.000Z'
    && s.trip_legs[2].ends_at === '2028-01-11T06:00:00.000Z', JSON.stringify(s.trip_legs[2]));
  ok('  in order on the trip, the way back last', await ev(() => [...document.querySelectorAll('#trvLegs [data-trvleg] .t')].map(e => e.textContent).join('|'))
    === 'London Heathrow → Auckland|Auckland → Gisborne|Auckland → London Heathrow');
  await p.click(`[data-trvleg="${s.trip_legs[1].id}"]`); await settle(300);
  await p.click('[data-trvtz="dep"]'); await settle(200);
  ok('a time zone can be changed, from every one the phone knows', await ev(() => { const x = document.querySelector('.trvtzpick'); return !!x && x.options.length > 50; }));
  await p.selectOption('.trvtzpick', 'Asia/Singapore'); await ev(() => document.querySelector('.trvtzpick').blur()); await settle(200);
  ok('  and says so', /Singapore time/.test(await text('[data-trvtz="dep"]')));
  await type('notes', 'Changed zone'); await p.click('#trvLegSave'); await settle(700);
  s = await store();
  ok('  saved in that time zone', s.trip_legs[1].dep_tz === 'Asia/Singapore' && s.trip_legs[1].starts_at === '2027-12-19T01:00:00.000Z', JSON.stringify(s.trip_legs[1]));
  await p.click(`[data-trvleg="${s.trip_legs[1].id}"]`); await settle(300);
  await ev(() => { $('trvForm').elements.in_calendar.checked = false; }); await clearToasts();
  await p.click('#trvLegSave'); await settle(600);
  ok('out of the Calendar, when unticked', (await store()).trip_legs[1].in_calendar === false && /^Saved$/.test(await toasts()),
    (await store()).trip_legs[1].in_calendar + ' ' + await toasts());
  await p.click(`[data-trvleg="${s.trip_legs[1].id}"]`); await settle(300);
  sayYes = true; asked.length = 0;
  await p.click('#trvDelLeg'); await settle(600);
  ok('delete a journey: asked first, and gone', /Delete this journey to Gisborne\?/.test(asked.join()) && (await store()).trip_legs.length === 2
    && /Journey deleted/.test(await toasts()), asked.join());

  console.log('\nThe list of trips');
  await ev(() => { const T = window.__trv;
    T.trips.push({ id: 801, owner_id: 'me', name: 'Scotland by train', created_at: '2026-06-01T10:00:00Z' });
    T.trip_legs.push({ id: 802, trip_id: 801, created_by: 'me', how: 'train', from_place: 'London Euston', to_place: 'Glasgow', stops: [],
      dep_local: '2026-06-02T08:30', dep_tz: 'Europe/London', arr_local: '2026-06-02T13:00', arr_tz: 'Europe/London',
      starts_at: '2026-06-02T07:30:00.000Z', ends_at: '2026-06-02T12:00:00.000Z', in_calendar: true, item_id: null });
    T.trips.push({ id: 803, owner_id: 'sandra', name: 'Paris', created_at: '2026-11-01T10:00:00Z' });
    T.trip_legs.push({ id: 804, trip_id: 803, created_by: 'sandra', how: 'train', from_place: 'London St Pancras', to_place: 'Paris', stops: [],
      dep_local: '2027-04-02T09:01', dep_tz: 'Europe/London', arr_local: '2027-04-02T12:20', arr_tz: 'Europe/Paris',
      starts_at: '2027-04-02T08:01:00.000Z', ends_at: '2027-04-02T10:20:00.000Z', in_calendar: true, item_id: null });
    T.trip_shares.push({ trip_id: 803, user_id: 'me' }); });
  await ev(() => trvLoad());   // as a refresh would bring them
  await p.click('#trvTripBack'); await settle(500);
  ok('back to the list of trips', await top() === 'travel'); await shot('4-list');
  const soon = await ev(() => [...document.querySelectorAll('#trvSoon .t')].map(e => e.textContent.trim()));
  ok('coming up, the soonest first: Paris, then New Zealand', soon.length === 2 && /^Paris/.test(soon[0]) && /^New Zealand at Christmas/.test(soon[1]), soon.join('|'));
  ok('  each with its dates, its journeys and whose it is', /Paris.*2 Apr 2027 · 1 journey · Sandra’s/.test(await text('#trvSoon'))
    && /New Zealand at Christmas.*17 Dec 2027 – 11 Jan 2028 · 2 journeys/.test(await text('#trvSoon')), await text('#trvSoon'));
  ok('past trips below', /Scotland by train.*2 Jun 2026 · 1 journey/.test(await text('#trvPast')), await text('#trvPast'));
  await p.click('#trvAllMap summary'); await settle(500);
  dw = await drawn();
  ok('all your journeys on one map', dw.lines.length === 4 && dw.dots === 6, JSON.stringify(dw));

  console.log('\nSharing');
  await p.click('#trvSoon [data-trvopen="803"]'); await settle(500);
  ok('a trip Sandra shared: no Rename, and says whose it is', await ev(() => $('trvTripName').hidden)
    && /Sandra shared this trip with you. You can add journeys, places to stay and things to do, and change them\./.test(await text('#trvTripBody')));
  await p.click('#trvTripBack'); await settle(300);
  const nz = (await store()).trips.find(t => t.name === 'New Zealand at Christmas').id;
  await p.click(`[data-trvopen="${nz}"]`); await settle(500);
  ok('your own: Rename, and who can see it', await ev(() => !$('trvTripName').hidden) && /Who can see this trip/i.test(await text('#trvTripBody')),
    await top() + ' ' + await ev(() => $('trvTripName').hidden) + ' ' + await text('#trvTripBody'));
  await ev(() => { document.querySelector('#trvTripBody details.logsec').open = true; });
  const box = await ev(() => { const x = document.querySelector('[data-trvshare]'); return x ? x.dataset.trvshare : null; });
  if (box) {
    await p.click(`[data-trvshare="${box}"]`); await settle(500);
    ok('tick someone: shared', (await store()).trip_shares.some(x => x.trip_id === nz && x.user_id === box) && /Shared/.test(await toasts()));
    await ev(() => { document.querySelector('#trvTripBody details.logsec').open = true; });
    await p.click(`[data-trvshare="${box}"]`); await settle(500);
    ok('  untick: no longer', !(await store()).trip_shares.some(x => x.trip_id === nz && x.user_id === box));
  } else ok('tick someone: shared (nobody to tick)', false);
  answer = 'NZ, Christmas 2027';
  await p.click('#trvTripName'); await settle(400);
  ok('Rename', (await store()).trips.find(t => t.id === nz).name === 'NZ, Christmas 2027' && await text('#trvTripTitle') === 'NZ, Christmas 2027');

  console.log('\nIn the Daily Log');
  await p.click('#trvTripBack'); await settle(300);
  await ev(async () => { AREA_SHUT.travel(); await openLog(); LOG_DATE = '2027-12-17'; renderLog(); }); await settle(500);
  const lg = await text('#logBody .trvlog'); await shot('5-log');
  ok('a travel day shows its journey', /Travelling/i.test(lg) && /London Heathrow → Auckland/.test(lg) && /Leaves 21:30 · NZ, Christmas 2027/.test(lg), lg);
  await ev(() => { LOG_DATE = '2027-12-19'; renderLog(); }); await settle(300);
  ok('  the day it arrives too', /Arrives 06:10/.test(await text('#logBody .trvlog')), await text('#logBody .trvlog'));
  await ev(() => { LOG_DATE = '2027-12-25'; renderLog(); }); await settle(300);
  ok('  and not a day without one', !(await ev(() => !!document.querySelector('#logBody .trvlog'))));
  await ev(() => { LOG_DATE = '2027-12-17'; renderLog(); }); await settle(300);
  await p.click('#logBody [data-trvgo]'); await settle(500);
  ok('tapping it opens the trip', await top() === 'trvTrip' && await text('#trvTripTitle') === 'NZ, Christmas 2027');
  await p.click('#trvTripBack'); await settle(400);
  ok('  and Back goes back to the Daily Log', await top() === 'log' && await ev(() => $('travel').classList.contains('hidden')));
  await ev(() => { LOG_DATE = isoDay(new Date()); renderLog(); $('log').classList.add('hidden'); lockBackground(); });

  console.log('\nTimes in other places');
  const t = await ev(() => [trvUtc('2027-07-01T09:00', 'Europe/London'), trvUtc('2027-07-01T09:00', 'Pacific/Auckland'),
    trvUtc('2027-03-28T03:00', 'Europe/London'), trvUtc('2027-10-31T00:30', 'Europe/London'), trvUtc('2027-07-04T12:00', 'America/Los_Angeles'),
    trvZoneAt('au', -31.95, 115.86), trvZoneAt('us', 34.05, -118.24), trvZoneAt('xx', 1, 1), trvWhen('2027-12-17T21:30'), trvWhen('2028-01-02', true)]);
  ok('summer in London is an hour on', t[0] === '2027-07-01T08:00:00.000Z', t[0]);
  ok('winter in Auckland is twelve hours on', t[1] === '2027-06-30T21:00:00.000Z', t[1]);
  ok('the morning the clocks go forward, and the night they go back', t[2] === '2027-03-28T02:00:00.000Z' && t[3] === '2027-10-30T23:30:00.000Z', t[2] + ' ' + t[3]);
  ok('Los Angeles in July is seven hours behind', t[4] === '2027-07-04T19:00:00.000Z', t[4]);
  ok('a country with several: the nearest (Perth, Los Angeles)', t[5] === 'Australia/Perth' && t[6] === 'America/Los_Angeles');
  ok('  a country not known: left as it is', t[7] === null);
  ok('as on the ticket: "Fri 17 Dec, 21:30", and a date alone', t[8] === 'Fri 17 Dec, 21:30' && t[9] === 'Sun 2 Jan 2028', t[8] + ' ' + t[9]);
  ok('across the date line, the short way: Auckland to Los Angeles goes east over the Pacific', await ev(() => {
    const pts = trvPts({ from_lat: -36.85, from_lng: 174.76, to_lat: 34.05, to_lng: -118.24, stops: [] });
    return pts[1].lng > 180 && pts[1].lng < 250; }));
  ok('a flight bows away from the equator', await ev(() => {
    const n = trvArc({ lat: 51.47, lng: -0.45 }, { lat: 40.64, lng: -73.78 }), mid = n[16];
    const sth = trvArc({ lat: -33.9, lng: 151.2 }, { lat: -36.85, lng: 174.76 })[16];
    return mid[0] > (51.47 + 40.64) / 2 && sth[0] < (-33.9 - 36.85) / 2; }));

  console.log('\nThe menu, the help, and deleting a trip');
  ok('the menu has Plan a new trip', await ev(() => { openTravel(); return true; }) && await ev(() => areaItems('travel').some(x => /Plan a new trip/.test(x.label))));
  ok('the help says how it works', await ev(() => { openHelp('travel'); const h = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground();
    return /Each journey coming up goes in the Calendar by itself, with a reminder/.test(h) && /local time at each place, as on your ticket/.test(h)
      && /They don’t follow the real roads, railways or canals/.test(h); }));
  ok('what the screen is for', await ev(() => SCR_INTRO_AT.some(x => x[0] === 'travel' && /coming up and past/.test(x[2]))));
  await settle(300);
  await p.click(`[data-trvopen="${nz}"]`); await settle(500);
  await ev(() => { document.querySelector('#trvTripBody details.logsec').open = true; });
  asked.length = 0; sayYes = false;
  await p.click('#trvDelTrip'); await settle(300);
  ok('Delete this trip asks first, saying the journeys and Calendar entries go too', /Delete the trip "NZ, Christmas 2027" and the 2 journeys on it, with their Calendar entries\?/.test(asked.join())
    && (await store()).trips.some(t => t.id === nz), asked.join());
  sayYes = true;
  await ev(() => { document.querySelector('#trvTripBody details.logsec').open = true; });
  await p.click('#trvDelTrip'); await settle(600);
  ok('  OK: gone, with its journeys', !(await store()).trips.some(t => t.id === nz) && !(await store()).trip_legs.some(l => l.trip_id === nz)
    && await top() === 'travel' && /Trip deleted/.test(await toasts()));

  console.log('\nOn a phone');
  answer = 'Fit test';
  await p.click('#trvAdd'); await settle(600);
  for (const w of [320, 360, 390, 412]) {
    await p.setViewportSize({ width: w, height: 760 }); await settle(200);
    const f = await ev(() => ({ scroll: $('trvLegBody').scrollWidth - $('trvLegBody').clientWidth,
      how: (() => { const bs = [...document.querySelectorAll('[data-trvhow]')].map(x => x.getBoundingClientRect()), box = $('trvLegBody').getBoundingClientRect();
        return bs.every(x => x.left >= box.left - 0.5 && x.right <= box.right + 0.5 && x.height >= 36); })() }));
    ok(`${w} wide: the journey form fits, the How buttons big enough to tap`, f.scroll <= 0 && f.how, JSON.stringify(f));
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click('#trvLegCancel'); await settle(300);
  s = await store();
  ok('Cancel saves nothing', s.trip_legs.every(l => l.trip_id !== s.trips.find(t => t.name === 'Fit test').id) && await top() === 'trvTrip');

  console.log('\nThe version');
  const vj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8'));
  const V = vj.history.find(h => h.version === '2026.12.07.3');
  ok('2026.12.07.3 is in version.json, and the page is the newest', !!V && await ev(() => APP_VERSION) === vj.version && vj.history[0].version === vj.version);
  ok('  its lines are each 11 to 159 characters', !!V && V.changes.length >= 1 && V.changes.every(c => c.length > 10 && c.length < 160),
    JSON.stringify(V && V.changes.map(c => c.length)));
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  ok('the public key once, and no secrets', (page.match(/sb_publishable_[A-Za-z0-9_-]+/g) || []).length <= 1 && !/sb_secret|service_role/.test(page));

  console.log('\nErrors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
  if (errors.length) fail++;
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
