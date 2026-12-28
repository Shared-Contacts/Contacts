// 23 Dec 2026 (version 2026.12.23.1): ML528, things to do on a trip, day by
// day (step 82). Before step 82 the trip says so and everything else works.
// Then: the days in order with the journeys and the checking in and out;
// ideas with no day; the form (which day, the time there, from Contacts with
// its phone, address, website and spot on the map, or typed, or a pin;
// booked or not; cost; the Calendar), what is saved, the totals and map;
// ticking on the trip and in the Daily Log; giving an idea a day; the list
// of trips, a contact's card, deleting, Help and the backup.
// The Travel tables are a little store that keeps what is written to it;
// OpenStreetMap knows a few places; the map is a stand-in. The page runs on
// London time, on 23 Dec 2026. The people and places are pretend ones.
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
  await p.clock.setFixedTime(new Date('2026-12-23T10:00:00Z'));   // the same day whenever it is run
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
  const F = () => ev(() => { const f = $('trvPlanForm'); if (!f) return null;
    const o = {}; [...f.elements].forEach(e => { if (e.name) o[e.name] = e.type === 'checkbox' ? e.checked : e.value; });
    return Object.assign(o, JSON.parse(JSON.stringify(TRV_PFORM))); });
  const type = async (name, v) => { await p.fill(`#trvPlanForm [name="${name}"]`, v); await p.dispatchEvent(`#trvPlanForm [name="${name}"]`, 'change'); };
  const pressed = sel => ev(s => [...document.querySelectorAll(s)].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent.trim()).join(','), sel);
  const reload = () => ev(async () => { await trvLoad(); if (!$('travel').classList.contains('hidden')) renderTravel();
    if (!$('trvTrip').classList.contains('hidden')) renderTrvTrip(); });
  const shown = sel => p.isVisible(sel);
  // The day headings and the rows under them, in order, as they read.
  const days = () => ev(() => [...document.querySelectorAll('#trvDays .trvday,#trvDays .trvdrow')].map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const planOf = what => ev(w => JSON.parse(JSON.stringify(window.__trv.trip_plans.find(x => x.what === w) || null)), what);

  // A trip with a flight, a drive on one day, and a motel: 17 Jan to 1 Feb 2027.
  await ev(() => {
    window.__trv.trips.push({ id: 1, owner_id: 'me', name: 'New Zealand at Christmas', created_at: '2026-12-10T10:00:00Z' });
    window.__trv.trip_legs.push({ id: 10, trip_id: 1, created_by: 'me', how: 'plane', from_place: 'London Heathrow', from_lat: 51.47, from_lng: -0.4543,
      to_place: 'Auckland', to_lat: -36.8485, to_lng: 174.7633, stops: [], dep_local: '2027-01-17T21:30', dep_tz: 'Europe/London', service: 'NZ1',
      arr_local: '2027-01-19T06:10', arr_tz: 'Pacific/Auckland', starts_at: '2027-01-17T21:30:00Z', ends_at: '2027-01-18T17:10:00Z',
      cost: 1234.5, currency: 'GBP', in_calendar: true, remind_mins: 180, item_id: 501 },
      { id: 11, trip_id: 1, created_by: 'me', how: 'car', from_place: 'Auckland', to_place: 'Gisborne', stops: [],
      dep_local: '2027-01-19T08:00', dep_tz: 'Pacific/Auckland', arr_local: '2027-01-19T15:00', arr_tz: 'Pacific/Auckland',
      starts_at: '2027-01-18T19:00:00Z', ends_at: '2027-01-19T02:00:00Z', in_calendar: true, item_id: 502 });
    window.__trv.trip_stays.push({ id: 20, trip_id: 1, created_by: 'me', kind: 'motel', place: 'Seaview Motel', room: '6', lat: -38.6712, lng: 178.0231,
      in_local: '2027-01-19T16:00', out_local: '2027-02-01T10:00', starts_at: '2027-01-19T03:00:00Z', ends_at: '2027-01-31T21:00:00Z',
      tz: 'Pacific/Auckland', cost: 1690, currency: 'NZD', item_id: 503 });
    // Gardens in Contacts, with a phone, address, website and spot on the map.
    const g = { id: 30, created_by: 'me', is_organisation: true, company: 'Botanical Gardens', phones: [{ label: 'Work', value: '06 868 1111' }],
      websites: [{ label: 'Website', value: 'gardens.example.com' }],
      address: '1 Garden Road', town: 'Gisborne', country: 'New Zealand', latitude: -38.655, longitude: 177.99, contact_groups: [] };
    window.__rows.contacts.push(g); CONTACTS.push(JSON.parse(JSON.stringify(g)));
  });

  console.log('\nBefore step 82');
  await ev(() => { window.__trvFail = t => t === 'trip_plans' ? { code: '42P01', message: 'relation "public.trip_plans" does not exist' } : null; });
  await ev(() => openTravel()); await settle(300);
  await ev(() => trvOpen(1)); await settle(300);
  ok('Day by day says it needs step 82, and nothing else changes', /Day by day\s*Things to do need the step 82 file run in Supabase first/.test(await words('#trvTripBody'))
    && !(await p.$('#trvAddPlan')) && !!(await p.$('#trvAddLeg')) && !!(await p.$('#trvAddStay')) && /Seaview Motel/.test(await text('#trvStays')), await words('#trvTripBody'));
  await ev(() => { window.__trvFail = t => t === 'trip_plans' ? { code: '500', message: 'boom' } : null; }); await reload();
  ok('  a load that failed says so, rather than looking empty', /Could not load your things to do just now\. Nothing has been lost/.test(await words('#trvTripBody')));
  errors.length = 0;
  await ev(() => { window.__trvFail = null; }); await reload();

  console.log('\nDay by day, before anything is added');
  let d = await days();
  ok('after Where we’re staying, before the totals', await ev(() => {
    const h = [...document.querySelectorAll('#trvTripBody .dsec')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).filter(x => x !== 'Who is going');   // under the map since 29 Dec 2026
    return h[0].startsWith('Journeys') && h[1].startsWith('Where we’re staying') && h[2] === 'Day by day'
      && $('trvDays').nextElementSibling.querySelector('dt').textContent === 'When'; }));
  ok('the flight leaves on Day 1 and arrives on Day 3; days are counted from the first', d[0] === 'Sun 17 Jan Day 1' && /^21:30 ✈️ Leave London Heathrow For Auckland · NZ1/.test(d[1])
    && d[2] === 'Tue 19 Jan Day 3' && /^06:10 ✈️ Arrive in Auckland From London Heathrow/.test(d[3]), JSON.stringify(d));
  ok('  a drive there and done in a day is one line', /^08:00 🚗 Auckland → Gisborne Arrives 15:00/.test(d[4]), d[4]);
  ok('  then checking in, and out on the last day', /^16:00 🛏️ Check in, Seaview Motel Room 6/.test(d[5]) && d[6] === 'Mon 1 Feb Day 16' && /^10:00 🛏️ Check out, Seaview Motel/.test(d[7]) && d.length === 8, JSON.stringify(d));
  await p.click('#trvDays [data-trvdstay="20"]'); await settle(300);
  ok('tap the check-in and the stay opens', await text('#trvStayTitle') === 'Change stay');
  await p.click('#trvStayCancel');
  await p.click('#trvDays [data-trvdleg="11"]'); await settle(300);
  ok('  tap a journey and it opens', await text('#trvLegTitle') === 'Change journey');
  await p.click('#trvLegCancel'); await settle(100);

  console.log('\nAn idea, with nothing but what it is');
  await p.click('#trvAddPlan'); await settle(300);
  ok('the form opens: "Something to do", with no day yet', await text('#trvPlanTitle') === 'Something to do' && await pressed('[data-trvday]') === 'No day yet');
  ok('  a button for every day of the trip, and Another day', await ev(() => { const b = [...document.querySelectorAll('#trvPlanDays button')].map(x => x.textContent);
    return b.length === 18 && b[1] === 'Sun 17 Jan' && b[16] === 'Mon 1 Feb' && b[17] === 'Another day'; }), await text('#trvPlanDays'));
  ok('  the times, the phone and the address wait until they are wanted', !(await shown('#trvPlanTimes')) && !(await shown('#trvPlanMore')) && await shown('#trvPlanMoreBtn'));
  ok('  no Call, Directions or website links yet', !(await shown('#trvPlanCall')) && !(await shown('#trvPlanDir')) && !(await shown('#trvPlanWeb')));
  await p.click('#trvPlanSave'); await settle(150);
  ok('it needs saying what it is', /Say what there is to do/.test(await toasts()) && await shown('#trvPlan'));
  await clearToasts(); await clearW();
  await type('what', 'See the rock slide'); await p.click('#trvPlanSave'); await settle(500);
  let w = await writes(), row = (w.find(x => x.op === 'insert' && x.table === 'trip_plans') || { rows: [] }).rows[0];
  ok('saved to the trip, as yours, with no day or time', !!row && row.trip_id === 1 && row.created_by === 'me' && row.what === 'See the rock slide'
    && row.day === null && row.from_time === null && row.starts_at === null && row.ends_at === null && row.tz === null, JSON.stringify(row));
  ok('  never which Calendar entry it has', row && !('item_id' in row) && !('done' in row));
  ok('  "Saved", not "in the Calendar"', /Saved/.test(await toasts()) && !/Calendar/.test(await toasts()));
  d = await days();
  ok('under "Ideas, no day yet 1", at the end', d[8] === 'Ideas, no day yet 1' && /^See the rock slide/.test(d[9]) && /Day by day 1 thing to do/.test(await words('#trvTripBody')), JSON.stringify(d));

  console.log('\nOne with a day, a time and somewhere from Contacts');
  await clearToasts();
  await p.click('#trvAddPlan'); await settle(300);
  await type('what', 'Visit the gardens');
  await p.click('[data-trvday="2027-01-20"]'); await settle(100);
  ok('tap Wed 20 Jan: it is chosen, and the times appear', await pressed('[data-trvday]') === 'Wed 20 Jan' && await shown('#trvPlanTimes'));
  ok('  in the time where you are staying that day', await text('#trvPlanTz') === 'Auckland time');
  ok('  with no time yet, it says it won’t be in the Calendar', /Only something with a day and a time goes in the Calendar/.test(await text('#trvPlanCal')));
  await type('to_time', '12:30');
  ok('an end with no start says so, in red', await text('#trvPlanTook') === 'Put the time it starts as well.' && await ev(() => $('trvPlanTook').classList.contains('trvwarn')));
  await p.click('#trvPlanSave'); await settle(150);
  ok('  and is not saved', /Put the time it starts as well/.test(await toasts()) && await shown('#trvPlan'));
  await type('from_time', '10:00');
  ok('  with a start: no warning, and the Calendar line changes', await text('#trvPlanTook') === '' && /It goes in the Calendar with this reminder/.test(await text('#trvPlanCal')));
  await p.click('#trvPlanPick'); await settle(250);
  ok('Choose from Contacts asks "Where is it?"', /Where is it\?/i.test(await ev(() => document.body.innerText)));
  await p.fill('#pkQ', 'Botanical'); await p.dispatchEvent('#pkQ', 'input'); await settle(150);
  await p.click('#pkHits [data-pk="30"]'); await settle(700);
  let f = await F();
  ok('  it fills in the name, phone, address and website, and shows them', f.place === 'Botanical Gardens' && f.phone === '06 868 1111' && f.address === '1 Garden Road, Gisborne, New Zealand'
    && f.url === 'https://gardens.example.com/' && f.contact_id === 30 && await shown('#trvPlanMore') && !(await shown('#trvPlanMoreBtn')), JSON.stringify(f));
  ok('  on the map where it is in Contacts', f.lat === -38.655 && f.lng === 177.99 && await text('#trvPlanSaid') === 'On the map where it is in Contacts.');
  ok('  "From Contacts: Botanical Gardens", Choose another, Not from Contacts', await text('#trvPlanFrom') === 'From Contacts: Botanical Gardens Choose another Not from Contacts', await text('#trvPlanFrom'));
  ok('  Call, Directions and Open the website', await ev(() => $('trvPlanCall').getAttribute('href') === 'tel:068681111' && $('trvPlanDir').href.endsWith('destination=-38.655%2C177.99')
    && $('trvPlanWeb').href === 'https://gardens.example.com/' && $('trvPlanWeb').rel === 'noopener noreferrer') && await shown('#trvPlanWeb'));
  await p.click('[data-trvbook="tobook"]');
  await type('cost', '$40'); await ev(() => { $('trvPlanForm').elements.currency.value = 'NZD'; });
  await type('notes', 'Take a hat');
  ok('To book is chosen, and an hour’s reminder to start with', await pressed('[data-trvbook]') === 'To book' && (await F()).remind_mins === '60');
  ok('nothing spills off the side', await ev(() => $('trvPlanBody').scrollWidth <= $('trvPlanBody').clientWidth + 1));
  await shot('ml528-form');
  await clearW(); await clearToasts();
  await p.click('#trvPlanSave'); await settle(600);
  w = await writes(); row = (w.find(x => x.op === 'insert' && x.table === 'trip_plans') || { rows: [] }).rows[0];
  ok('saved with its day, times and the moments (10:00 in Gisborne is 21:00 the night before in London)', !!row && row.day === '2027-01-20' && row.from_time === '10:00'
    && row.to_time === '12:30' && row.tz === 'Pacific/Auckland' && row.starts_at === '2027-01-19T21:00:00.000Z' && row.ends_at === '2027-01-19T23:30:00.000Z', JSON.stringify(row));
  ok('  where, website, To book, cost, notes and the reminder', row && row.contact_id === 30 && row.place === 'Botanical Gardens' && row.url === 'https://gardens.example.com/'
    && row.booking === 'tobook' && row.cost === 40 && row.currency === 'NZD' && row.notes === 'Take a hat' && row.in_calendar === true && row.remind_mins === 60);
  ok('  "Saved, and in the Calendar"', /Saved, and in the Calendar/.test(await toasts()));

  console.log('\nThe rest of a day');
  const add = async (what, day, from, to, more) => { await p.click('#trvAddPlan'); await settle(250); await type('what', what);
    if (day) await p.click(`[data-trvday="${day}"]`); if (from) await type('from_time', from); if (to) await type('to_time', to);
    if (more) await more(); await clearW(); await p.click('#trvPlanSave'); await settle(700);
    return ((await writes()).find(x => x.op === 'insert' && x.table === 'trip_plans') || { rows: [] }).rows[0]; };
  row = await add('Walk on the beach', '2027-01-20');
  ok('a day with no time lasts the day, and stays out of the Calendar', row && row.day === '2027-01-20' && row.from_time === null
    && row.starts_at === '2027-01-19T11:00:00.000Z' && row.ends_at === '2027-01-20T10:59:00.000Z' && !/Calendar/.test((await toasts()).split('|').pop()), JSON.stringify(row));
  row = await add('Dinner by the harbour', '2027-01-20', '19:00', '', async () => { await type('place', '1 Harbour Street, Auckland'); await settle(1500);
    await p.click('[data-trvbook="booked"]'); await type('booking_ref', '7714'); });
  ok('somewhere typed in is found on the map', row && row.lat === -36.844 && row.contact_id === null && row.address === null, JSON.stringify(row));
  row = await add('See the roses', '2027-01-20', '15:00', '', async () => { await type('place', 'Rose Garden'); await settle(1500);
    ok('a name found only on the other side of the world is not used', /^Not found near where you are that day\./.test(await text('#trvPlanSaid')) && (await F()).lat === null, await text('#trvPlanSaid')); });
  ok('  so its time stays New Zealand time (15:00 there is 02:00 in London)', row && row.lat === null && row.tz === 'Pacific/Auckland' && row.starts_at === '2027-01-20T02:00:00.000Z', JSON.stringify(row));
  ok('  and saving doesn’t look it up again', looked.filter(x => x === 'rose garden').length === 1, String(looked));
  await ev(() => { window.__trv.trip_plans = window.__trv.trip_plans.filter(x => x.what !== 'See the roses'); }); await reload();
  row = await add('Fireworks', '2027-01-20', '23:30', '00:15');
  ok('past midnight: it finishes the next day', row && row.starts_at === '2027-01-20T10:30:00.000Z' && row.ends_at === '2027-01-20T11:15:00.000Z', JSON.stringify(row));
  d = (await days()).slice(6, 11);
  ok('Wed 20 Jan, Day 4, in order of time with Any time last', d[0] === 'Wed 20 Jan Day 4' && /^10:00 Visit the gardens Until 12:30 · Botanical Gardens · To book · NZ\$40\.00 Take a hat/.test(d[1])
    && /^19:00 Dinner by the harbour 1 Harbour Street, Auckland · Booked · Ref 7714/.test(d[2]) && /^23:30 Fireworks Until 00:15/.test(d[3]) && /^Any time Walk on the beach/.test(d[4]), JSON.stringify(d));
  await shot('ml528-trip');
  await ev(() => { $('trvDays').scrollIntoView(); }); await settle(100); await shot('ml528-days');
  ok('the totals: the cost of each kind', await ev(() => [...document.querySelectorAll('#trvTripBody .card .field')].some(x => x.innerText.replace(/\s+/g, ' ').trim()
    === 'Cost £1,234.50 + NZ$1,730.00 Journeys £1,234.50 · places to stay NZ$1,690.00 · things to do NZ$40.00')));
  const dots = await ev(() => window.__map('trvMap').layers.filter(x => x.kind === 'dot' && x.o.fillColor === TRV_PLAN_COLOUR).map(x => x.tip + ' ' + x.at.join()));
  ok('the map: an orange dot for each one that is somewhere', dots.length === 2 && dots.includes('📍 Visit the gardens -38.655,177.99'), JSON.stringify(dots));

  console.log('\nWebsites');
  await p.click('#trvAddPlan'); await settle(250); await type('what', 'Look it up');
  for (const [v, want] of [['javascript:alert(1)', false], ['not a site', false], ['localhost', false], ['example.com/tickets', 'https://example.com/tickets'], ['http://example.com', 'http://example.com/']]) {
    const got = await ev(x => trvWebOf(x), v); ok(`"${v}" ${want ? 'becomes ' + want : 'is refused'}`, got === want, String(got)); }
  await type('url', 'not a site'); await clearToasts(); await p.click('#trvPlanSave'); await settle(150);
  ok('one that isn’t right says so, and nothing is saved', /website address doesn’t look right/.test(await toasts()) && await shown('#trvPlan'));
  await p.click('#trvPlanCancel'); await settle(100);
  ok('Cancel: nothing written', !(await planOf('Look it up')));

  console.log('\nTicking');
  const G = (await planOf('Visit the gardens')).id;
  ok('the circle is big enough to tap', await ev(id => { const b = document.querySelector(`#trvDays [data-trvtick="${id}"]`), r = b.getBoundingClientRect();
    const at = (x, y) => document.elementFromPoint(x, y) === b; b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect();
    return q.width >= 26 && at(q.left - 8, q.top + 14) && at(q.left + 14, q.bottom + 8); }, G), await ev(id => { const q = document.querySelector(`#trvDays [data-trvtick="${id}"]`).getBoundingClientRect(); const n = (x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className : 'none'; }; return JSON.stringify([q.width, q.left, q.top, n(q.left - 8, q.top + 14), n(q.left + 14, q.bottom + 8)]); }, G));
  await clearW();
  await p.click(`#trvDays [data-trvtick="${G}"]`); await settle(250);
  w = await writes();
  ok('tap the circle: only "done" is written, and the form stays shut', w.length === 1 && w[0].op === 'update' && JSON.stringify(w[0].patch) === '{"done":true}'
    && !(await shown('#trvPlan')), JSON.stringify(w));
  ok('  ticked and struck through', await ev(id => { const b = document.querySelector(`#trvDays [data-trvtick="${id}"]`);
    return b.classList.contains('on') && b.getAttribute('aria-pressed') === 'true' && b.parentNode.querySelector('.t').classList.contains('done'); }, G));
  await ev(() => { window.__trvFail = (t, op) => t === 'trip_plans' && op === 'update' ? { message: 'no signal' } : null; });
  await clearToasts(); await p.click(`#trvDays [data-trvtick="${G}"]`); await settle(200);
  ok('  if it can’t be saved it says so and stays as it was', /Could not change that/.test(await toasts()) && await ev(id => document.querySelector(`#trvDays [data-trvtick="${id}"]`).classList.contains('on'), G));
  errors.length = 0; await ev(() => { window.__trvFail = null; });

  console.log('\nGiving an idea a day');
  await p.click('#trvDays [data-trvplan]:has-text("See the rock slide")'); await settle(300);
  ok('"Change this", with what it is', await text('#trvPlanTitle') === 'Change this' && (await F()).what === 'See the rock slide');
  await p.click('#trvPlanOther'); await settle(200);
  ok('Another day opens the calendar on the trip’s month, with no time to fill in', /January 2027/.test(await text('#pkMY')) && !(await p.$('#pkTime')));
  await p.click('.pgrid [data-day="21"]'); await settle(150); if (await p.$('#pkSet')) { await p.click('#pkSet'); await settle(150); }
  ok('  the day picked there is the one chosen', await pressed('[data-trvday]') === 'Thu 21 Jan', await pressed('[data-trvday]'));
  await clearW(); await p.click('#trvPlanSave'); await settle(500);
  w = await writes();
  ok('saved over the idea, not a second one', w.filter(x => x.table === 'trip_plans').length === 1 && w[0].op === 'update' && w[0].patch.day === '2027-01-21' && !('trip_id' in w[0].patch), JSON.stringify(w));
  d = await days();
  ok('  now on Thu 21 Jan, Day 5, and no Ideas left', d.includes('Thu 21 Jan Day 5') && !d.some(x => /^Ideas/.test(x)), JSON.stringify(d));

  console.log('\nThe pin, and the time zone');
  await p.click('#trvDays [data-trvplan]:has-text("See the rock slide")'); await settle(300);
  await p.click('#trvPlanPin'); await settle(300);
  ok('Map opens near where you are staying', await ev(() => { const m = window.__map('trvPinMap'); return m && m.center[0] === -38.6712; }));
  await ev(() => { const m = window.__map('trvPinMap'); m.zoom = 15; m.fire('click', { latlng: { lat: -38.6, lng: 177.8 } }); }); await settle(1400);
  await p.click('#trvPinUse'); await settle(200);
  f = await F();
  ok('  the pin gives it its spot and a name', f.lat === -38.6 && f.lng === 177.8 && !!f.place && await text('#trvPlanSaid') === 'On the map where you put the pin.', JSON.stringify(f));
  await p.click('#trvPlanTz'); await p.selectOption('.trvtzpick', 'Pacific/Chatham'); await ev(() => document.activeElement.blur()); await settle(100);
  ok('the time zone can be changed', await text('#trvPlanTz') === 'Chatham time' && (await F()).tz === 'Pacific/Chatham');
  await p.click('[data-trvday="2027-01-22"]');
  ok('  and stays as chosen when the day changes', (await F()).tz === 'Pacific/Chatham');
  await p.click('#trvPlanCancel'); await settle(100);
  await p.click('#trvAddStay'); await settle(250);
  ok('a stay’s form still works after it, on its own fields', await text('#trvStayFrom') === '+ Choose from Contacts' && await ev(() => TRV_PFORM === null && trvPF().id === 'trvStay'));
  await p.click('#trvStayCancel');

  console.log('\nThe Daily Log');
  await ev(() => { ['travel', 'trvTrip'].forEach(id => $(id).classList.add('hidden')); });
  await ev(async () => { await openLog(); LOG_DATE = '2027-01-20'; renderLog(); }); await settle(400);
  let l = await text('#logBody .trvlog');
  ok('that day’s things to do, under where you are staying', /^Staying /i.test(l) && /Visit the gardens 10:00 to 12:30 · Botanical Gardens · New Zealand at Christmas/.test(l)
    && /Dinner by the harbour 19:00 · 1 Harbour Street, Auckland/.test(l) && /Walk on the beach New Zealand at Christmas/.test(l), l);
  ok('  the gardens ticked already', await ev(id => document.querySelector(`#logBody [data-trvtick="${id}"]`).classList.contains('on'), G));
  await shot('ml528-log');
  const B = (await planOf('Walk on the beach')).id;
  await clearW(); await p.click(`#logBody [data-trvtick="${B}"]`); await settle(250);
  ok('tick one there: done, without leaving the log', (await planOf('Walk on the beach')).done === true && await shown('#log') && !(await shown('#trvTrip'))
    && await ev(id => document.querySelector(`#logBody [data-trvtick="${id}"]`).classList.contains('on'), B));
  await p.click('#logBody .trvplan [data-trvgo]'); await settle(300);
  ok('  tap its name and the trip opens, ticked there too', await shown('#trvTrip') && await ev(id => document.querySelector(`#trvDays [data-trvtick="${id}"]`).classList.contains('on'), B));
  await ev(() => trvBack()); await settle(100);
  ok('nothing on a day with nothing, or on someone else’s log', await ev(() => { const a = trvLogHtml('2027-02-05'); LOG_OWNER = 'sandra'; const b = trvLogHtml('2027-01-20'); LOG_OWNER = null; return a === '' && b === ''; }));
  await ev(() => { $('log').classList.add('hidden'); });

  console.log('\nThe list of trips, and one with only things to do');
  await ev(() => { window.__trv.trips.push({ id: 2, owner_id: 'sandra', name: 'Bristol for the day', created_at: '2026-12-11T10:00:00Z' });
    window.__trv.trip_plans.push({ id: 950, trip_id: 2, created_by: 'sandra', what: 'See the ship', day: '2027-03-06', from_time: null, tz: 'Europe/London',
      starts_at: '2027-03-06T00:00:00Z', ends_at: '2027-03-06T23:59:00Z', done: false, item_id: null }); });
  await ev(() => openTravel()); await settle(300);
  ok('each trip’s line counts its things to do', /New Zealand at Christmas .*17 Jan – 1 Feb 2027 · 2 journeys · 1 place to stay · 5 things to do/.test(await text('#trvSoon')), await text('#trvSoon'));
  ok('  a trip of only things to do has its date from them', /Bristol for the day 6 Mar 2027 · 1 thing to do · Sam’s/.test(await text('#trvSoon')), await text('#trvSoon'));
  await ev(() => trvOpen(2)); await settle(300);
  ok('on a trip shared with you, you can add and tick', /You can add journeys, places to stay and things to do, and change them\./.test(await text('#trvTripBody')) && !!(await p.$('#trvAddPlan'))
    && !!(await p.$('#trvDays [data-trvtick="950"]')) && (await days())[0] === 'Sat 6 Mar Day 1');
  ok('  days are counted from the first, and "today" shows on the day', await ev(() => { const real = trvToday; trvToday = () => '2027-03-06'; renderTrvTrip();
    const t = document.querySelector('#trvDays .trvday').textContent; trvToday = real; return /Day 1 · today/.test(t); }));

  console.log('\nThe gardens’ card in Contacts');
  await ev(async () => {
    window.__rpc = (name, a) => {
      if (name === 'linked_contacts') return { data: [30], error: null };
      if (name === 'contact_uses') return { data: a.cid === 30 ? { plans: 1 } : {}, error: null };
      return { data: null, error: { message: 'no ' + name } }; };
    ['travel', 'trvTrip'].forEach(id => $(id).classList.add('hidden'));
    await loadAll(); });
  await ev(() => openDetail(30)); await settle(700);
  ok('it says it is used, and what for', /Used in: 1 thing to do on a trip in Travel/.test(await text('#detUsed')) && /On your trips Visit the gardens · Wed 20 Jan 2027 · done/.test(await text('#detStayed')),
    await text('#detUsed') + ' / ' + await text('#detStayed'));
  await p.click('#detStayed [data-detplan]'); await settle(400);
  ok('  tap it and its trip opens', await ev(() => TRV_CUR === 1 && !$('trvTrip').classList.contains('hidden')));
  await ev(() => { trvBack(); $('detail').classList.add('hidden'); window.__rpc = null; });

  console.log('\nDeleting');
  await ev(id => { window.__trv.trip_plans.find(x => x.id === id).item_id = 777; }, G);
  await ev(() => openTravel()); await ev(() => trvOpen(1)); await settle(300);
  await p.click(`#trvDays [data-trvplan="${G}"]`); await settle(300);
  asked.length = 0; sayYes = false;
  await p.click('#trvDelPlan'); await settle(150);
  ok('it asks first, saying its Calendar entry goes too', /Delete "Visit the gardens"\?/.test(asked[0] || '') && /Its Calendar entry goes too\./.test(asked[0]) && /cannot be undone/.test(asked[0]), asked[0]);
  ok('  No: nothing deleted', !!(await planOf('Visit the gardens')));
  sayYes = true; await p.click('#trvDelPlan'); await settle(500);
  ok('  Yes: gone', !(await planOf('Visit the gardens')) && !(await days()).some(x => /gardens/.test(x)));
  asked.length = 0; sayYes = false;
  await p.click('#trvTripBody details.logsec summary'); await p.click('#trvDelTrip'); await settle(200);
  ok('Delete this trip names all three', /and the 2 journeys, 1 place to stay and 4 things to do on it, with their Calendar entries\?/.test(asked[0] || ''), asked[0]);
  sayYes = true;

  console.log('\nHelp, and the backup');
  ok('Help says how', await ev(() => { openHelp('travel'); const h = $('helpBody').textContent.replace(/\s+/g, ' '); $('help').classList.add('hidden');
    return /Day by day, under that, puts the whole trip in order/.test(h) && /Ideas, no day yet/.test(h) && /things to do are orange/.test(h); }));
  ok('the backup takes them', await ev(() => /'trip_plans',[\s\S]*from trip_plans t/.test(BACKUP_SQL_1)));

  console.log('\nAt 320 wide');
  await p.setViewportSize({ width: 320, height: 700 });
  await p.click('#trvDays [data-trvplan]:has-text("Dinner")'); await settle(300);
  ok('the form fits, From and Until side by side', await ev(() => { const b = $('trvPlanBody'), a = $('trvPlanForm').elements.from_time.getBoundingClientRect(), c = $('trvPlanForm').elements.to_time.getBoundingClientRect();
    return b.scrollWidth <= b.clientWidth + 1 && Math.abs(a.top - c.top) < 2 && a.width >= 100 && c.right <= 320; }));
  await shot('ml528-320'); await p.click('#trvPlanCancel'); await settle(100);
  ok('  and so does Day by day', await ev(() => $('trvTripBody').scrollWidth <= $('trvTripBody').clientWidth + 1));

  console.log('\nNo errors');
  ok('no errors on the page', errors.length === 0, errors.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
