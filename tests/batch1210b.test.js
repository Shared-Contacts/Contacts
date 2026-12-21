// 10 Dec 2026 (version 2026.12.10.2): six things for Travel and a new tile.
//   ML506  each journey's travel time, from the local times and time zones,
//          as it is filled in and on the journey, and the trip's total
//   ML510  the rough distance, place to place through the stops
//   ML507  who is travelling, picked from Contacts
//   ML508  From, To and the stops picked on a map
//   ML509  tickets, documents and photos kept with a trip (step 80)
//   ML505  a Time zones tile: your places' times, day or night there, and a
//          flat map of the world with the night shaded (step 80)
// The Travel tables are a little store that keeps what is written to it;
// OpenStreetMap's place search and its reverse look-up know a few places;
// the map is a stand-in that keeps what is put on it and can be tapped.
// The page runs on London time, so the times and gaps are known.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;
const PLACES = {
  'london heathrow': { lat: '51.4700', lon: '-0.4543', address: { country_code: 'gb' }, display_name: 'Heathrow Airport, London, Greater London, England, United Kingdom' },
  'auckland': { lat: '-36.8485', lon: '174.7633', address: { country_code: 'nz' }, display_name: 'Auckland, Auckland, New Zealand' },
  'singapore': { lat: '1.2903', lon: '103.8520', address: { country_code: 'sg' }, display_name: 'Singapore, Central, Singapore' },
  'los angeles': { lat: '34.0537', lon: '-118.2428', address: { country_code: 'us' }, display_name: 'Los Angeles, Los Angeles County, California' },
  'kathmandu': { lat: '27.7172', lon: '85.3240', address: { country_code: 'np' }, display_name: 'Kathmandu, Bagmati, Nepal' },
  'nowhere island': { lat: '10', lon: '45', address: { country_code: 'xx' }, display_name: 'Nowhere Island' },
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let answer = null, sayYes = true; const asked = [];
  p.on('dialog', d => { asked.push(d.message());
    if (d.type() === 'prompt') return answer === null ? d.dismiss() : d.accept(answer);
    return sayYes ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com|tile\.openstreetmap\.org|cyclosm|canalrivertrust|arcgis/, r => r.abort());
  const looked = [], rev = []; let revFail = false;
  const json = (r, body) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await p.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const q = new URL(r.request().url()).searchParams.get('q').toLowerCase(); looked.push(q);
    json(r, PLACES[q] ? [PLACES[q]] : []); });
  await p.route(/nominatim\.openstreetmap\.org\/reverse/, r => {
    const u = new URL(r.request().url()), la = +u.searchParams.get('lat'), ln = +u.searchParams.get('lon');
    rev.push({ la, ln, z: u.searchParams.get('zoom'), f: u.searchParams.get('format') });
    if (revFail) return json(r, { error: 'Unable to geocode' });
    if (Math.abs(la - 51.47) < 0.1 && Math.abs(ln + 0.45) < 0.2) return json(r, { name: 'Heathrow Terminal 5',
      address: { city: 'London', country_code: 'gb' }, display_name: 'Heathrow Terminal 5, Wallis Road, London, England, United Kingdom' });
    if (Math.abs(la - 1.36) < 0.2 && Math.abs(ln - 103.99) < 0.3) return json(r, { name: 'Changi Airport',
      address: { city: 'Singapore', country_code: 'sg' }, display_name: 'Changi Airport, Airport Boulevard, Singapore' });
    json(r, { name: '', address: { town: 'Somewhere', country_code: 'fr' }, display_name: 'Somewhere, Loire, France' }); });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const writes = () => ev(() => JSON.parse(JSON.stringify(window.__writes)));
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });

  // The Travel tables (now with trip_files), kept as they are written to.
  await ev(() => {
    const real = sb.from.bind(sb), T = window.__trv = { trips: [], trip_legs: [], trip_shares: [], trip_files: [] };
    let nid = 700, tick = 0;
    window.__trvFail = null; window.__noClocks = false;
    sb.from = table => {
      if (table === 'profiles' && window.__noClocks) return { update: x => ({ eq: () => { window.__writes.push({ op: 'update', table, patch: x, refused: true });
        return Promise.resolve({ data: null, error: { code: 'PGRST204', message: "Could not find the 'clocks' column of 'profiles' in the schema cache" } }); } }) };
      if (!(table in T)) return real(table);
      const where = []; let op = 'select', patch = null, rows = null, single = false;
      const match = r => where.every(([c, v]) => String(r[c]) === String(v));
      const run = () => {
        const f = window.__trvFail && window.__trvFail(table, op); if (f) return { data: null, error: f };
        if (op === 'select') { const out = JSON.parse(JSON.stringify(T[table].filter(match))); return { data: single ? out[0] || null : out, error: null }; }
        if (op === 'insert') {
          window.__writes.push({ op, table, rows });
          const made = rows.map(r => { const x = Object.assign(table === 'trip_shares' ? {} : { id: nid++ },
            { created_at: new Date(Date.UTC(2026, 11, 10, 12, 0, tick++)).toISOString() }, r);
            if (table === 'trip_legs') x.item_id = null;
            return x; });
          T[table].push(...made);
          return { data: single ? JSON.parse(JSON.stringify(made[0])) : JSON.parse(JSON.stringify(made)), error: null };
        }
        if (op === 'update') { window.__writes.push({ op, table, patch, where: where.slice() });
          T[table].filter(match).forEach(r => Object.assign(r, patch)); return { data: null, error: null }; }
        if (op === 'delete') { window.__writes.push({ op, table, where: where.slice() });
          const gone = T[table].filter(match); T[table] = T[table].filter(r => !match(r));
          if (table === 'trips') { const ids = gone.map(r => r.id);
            ['trip_legs', 'trip_shares', 'trip_files'].forEach(k => { T[k] = T[k].filter(r => !ids.includes(r.trip_id)); }); }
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
  const form = () => ev(() => { const f = $('trvForm'); if (!f) return null;
    const o = {}; [...f.elements].forEach(e => { if (e.name) o[e.name] = e.type === 'checkbox' ? e.checked : e.value; });
    return Object.assign(o, { depTz: TRV_FORM.depTz, arrTz: TRV_FORM.arrTz, from: TRV_FORM.from, to: TRV_FORM.to, stopList: TRV_FORM.stops }); });
  const type = async (name, v) => { await p.fill(`#trvForm [name="${name}"]`, v); await p.dispatchEvent(`#trvForm [name="${name}"]`, 'change'); };
  const when = (name, v) => ev(([n, v]) => { const e = $('trvForm').elements[n]; e.value = v; e.dispatchEvent(new Event('change')); }, [name, v]);
  const tap = (la, ln, z) => ev(([la, ln, z]) => { const m = window.__map('trvPinMap'); m.zoom = z; m.fire('click', { latlng: { lat: la, lng: ln } }); }, [la, ln, z]);
  const filed = () => p.waitForFunction(() => window.__writes.some(x => x.op === 'insert' && x.table === 'trip_files'), null, { timeout: 10000 }).then(() => settle(300), () => {});
  const pinOpen = () => ev(() => !!document.querySelector('.trvpinbox'));

  // The distance through London Heathrow, Singapore and Auckland, worked out here on its own.
  const hav = (a, c) => { const r = Math.PI / 180, dl = (c[0] - a[0]) * r, dg = (c[1] - a[1]) * r;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(c[0] * r) * Math.sin(dg / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); };
  const KM = hav([51.47, -0.4543], [1.2903, 103.852]) + hav([1.2903, 103.852], [-36.8485, 174.7633]);
  const r10 = x => (x < 100 ? Math.round(x) : Math.round(x / 10) * 10).toLocaleString('en-GB');

  await ev(() => { window.__trv.trips.push({ id: 1, owner_id: 'me', name: 'New Zealand at Christmas', created_at: '2026-12-10T10:00:00Z' }); });
  await ev(() => openTravel()); await settle(300);
  await ev(() => trvOpen(1)); await settle(300);

  console.log('\nML506 The travel time, as it is filled in');
  await p.click('#trvAddLeg'); await settle(300);
  await type('from_place', 'London Heathrow'); await type('to_place', 'Auckland'); await settle(2600);
  await when('dep_local', '2027-01-17T21:30'); await when('arr_local', '2027-01-19T06:10'); await settle(200);
  let f = await form();
  ok('the time zones are found from the places', f && f.depTz === 'Europe/London' && f.arrTz === 'Pacific/Auckland', JSON.stringify(f && [f.depTz, f.arrTz]));
  ok('  and the travel time shows under the times: 21:30 in London to 06:10 two days later in Auckland is 19h 40m',
    await text('#trvTook') === 'Travel time: 19h 40m, going by the time zone at each end.', await text('#trvTook'));
  await when('arr_local', '2027-01-17T06:10'); await settle(150);
  ok('arriving before it leaves says so, in red, rather than a travel time', /arrives before it leaves\. Check the dates and time zones/.test(await text('#trvTook'))
    && await ev(() => $('trvTook').classList.contains('trvwarn')), await text('#trvTook'));
  await when('arr_local', '2027-01-19T06:10'); await settle(150);
  ok('  and goes back to the travel time once the date is right', /^Travel time: 19h 40m/.test(await text('#trvTook'))
    && !(await ev(() => $('trvTook').classList.contains('trvwarn'))));
  await p.click('[data-trvtz="arr"]'); await settle(150);
  await ev(() => { const s = document.querySelector('.trvtzpick'); s.value = 'Asia/Singapore'; s.dispatchEvent(new Event('change')); }); await settle(150);
  ok('choosing another time zone works it out again (06:10 in Singapore: 24h 40m)', /^Travel time: 24h 40m/.test(await text('#trvTook')), await text('#trvTook'));
  await ev(() => { const s = document.querySelector('.trvtzpick'); s.value = 'Pacific/Auckland'; s.dispatchEvent(new Event('change')); s.blur(); }); await settle(150);
  ok('  and back', /^Travel time: 19h 40m/.test(await text('#trvTook')), await text('#trvTook'));
  ok('nothing shows with only one of the times', await ev(() => { const f = $('trvForm'), was = f.elements.dep_local.value;
    f.elements.dep_local.value = ''; f.elements.dep_local.dispatchEvent(new Event('change')); const t = $('trvTook').textContent;
    f.elements.dep_local.value = was; f.elements.dep_local.dispatchEvent(new Event('change'));
    return t === '' && getComputedStyle($('trvTook')).display !== 'none'; }));

  console.log('\nML507 Who is travelling, from Contacts');
  await ev(() => { CONTACTS.push({ id: 3, created_by: 'me', first_name: 'Alex', last_name: 'Smith, Jr', contact_groups: [] }); });
  ok('a link under Who is travelling picks someone from Contacts', await text('#trvWhoPick') === '+ Add someone from Contacts');
  await p.click('#trvWhoPick'); await settle(300);
  ok('  it opens the contact picker, on top of the journey', await ev(() => { const q = $('pkQ'); if (!q) return false;
    const r = q.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === q; }));
  await p.fill('#pkQ', 'Sand'); await p.dispatchEvent('#pkQ', 'input'); await settle(150);
  await p.click('#pkHits [data-pk="2"]'); await settle(200);
  // Since ML526 (2026.12.21.1) each person is a row of their own, with a seat.
  const pax = () => ev(() => [...document.querySelectorAll('#trvPax .trvpax')].map(r =>
    r.querySelector('[data-paxname]').value + '|' + r.querySelector('[data-paxseat]').value).join(', '));
  ok('  picking Sandra puts her full name on a row of her own, and the count says 1 person',
    await pax() === 'Sandra Walsh|' && await text('#trvPaxN') === '1 person', JSON.stringify([await pax(), await text('#trvPaxN')]));
  ok('  and says so', /Added Sandra Walsh/.test(await toasts()));
  await p.click('#trvWhoPick'); await settle(250); await p.click('#pkHits [data-pk="1"]'); await settle(200);
  ok('a second person goes on the next row, and the count says 2 people', await pax() === 'Sandra Walsh|, Dickie Deal|' && await text('#trvPaxN') === '2 people',
    JSON.stringify([await pax(), await text('#trvPaxN')]));
  await clearToasts();
  await p.click('#trvWhoPick'); await settle(250); await p.click('#pkHits [data-pk="2"]'); await settle(200);
  ok('someone already on it is not put on twice', await pax() === 'Sandra Walsh|, Dickie Deal|' && /already on it/.test(await toasts()));
  await p.click('#trvPaxAdd'); await settle(150);
  ok('Add someone else gives an empty row, ready to type in', await pax() === 'Sandra Walsh|, Dickie Deal|, |'
    && await ev(() => document.activeElement && document.activeElement.dataset.paxname === '2'));
  await p.click('#trvWhoPick'); await settle(250); await p.click('#pkHits [data-pk="3"]'); await settle(200);
  ok('someone from Contacts goes into the empty row; a comma in a name is taken out, so one person stays one',
    await pax() === 'Sandra Walsh|, Dickie Deal|, Alex Smith Jr|' && await text('#trvPaxN') === '3 people', await pax());
  await p.click('#trvWhoPick'); await settle(250); await p.click('#pkCancel'); await settle(200);
  ok('Cancel changes nothing', await pax() === 'Sandra Walsh|, Dickie Deal|, Alex Smith Jr|' && !(await ev(() => !!$('pkQ'))));
  await type('stops', 'Singapore'); await settle(1500);
  await shot('a-form');
  await p.click('#trvLegSave'); await settle(1500);
  const leg1 = await ev(() => JSON.parse(JSON.stringify(window.__trv.trip_legs[0] || null)));
  ok('the journey saves with them', leg1 && leg1.who === 'Sandra Walsh, Dickie Deal, Alex Smith Jr' && leg1.people === 3 && leg1.seats == null,
    JSON.stringify(leg1 && [leg1.who, leg1.people, leg1.seats]));

  console.log('\nML506 and ML510 On the journey and the trip');
  const row1 = await text('#trvLegs [data-trvleg]');
  const want = `Takes 19h 40m · about ${r10(KM / 1.609344)} miles (${r10(KM)} km)`;
  ok('the journey says how long it takes and roughly how far it is, through its stop', row1.includes(want), row1 + '  <- wanted ' + want);
  ok('  about 19,300 km from London to Auckland by Singapore, as it should be', KM > 19000 && KM < 19600, KM);
  ok('the trip adds them up, beside the cost', /Travel time 19h 40m/.test(await text('#trvTripBody')) && (await text('#trvTripBody')).includes('Distance About ' + r10(KM / 1.609344) + ' miles (' + r10(KM) + ' km), in straight lines'),
    await text('#trvTripBody'));
  await ev(() => { window.__trv.trip_legs.push({ id: 801, trip_id: 1, how: 'car', from_place: 'Auckland', to_place: 'Gisborne', stops: [],
    from_lat: -36.8485, from_lng: 174.7633, to_lat: null, to_lng: null, dep_local: '2027-01-20', arr_local: null }); });
  await ev(() => trvLoad().then(renderTrvTrip)); await settle(300);
  ok('a journey with no times, and one end not on the map, says neither, and the trip says what it counted',
    /Travel time 19h 40m \(1 of the 2 journeys\)/.test(await text('#trvTripBody')) && /in straight lines \(1 of the 2 journeys\)/.test(await text('#trvTripBody'))
    && !/Takes|miles/.test(await text('[data-trvleg="801"]')), await text('#trvTripBody'));
  ok('how long, in words: 45m, 2h, 19h 40m, and days at sea as "3 days 4h"', await ev(() =>
    [trvLong(45), trvLong(120), trvLong(1180), trvLong(3 * 1440 + 4 * 60 + 20), trvLong(null)].join('|')) === '45m|2h|19h 40m|3 days 4h|');
  ok('how far, in words: under 100 to the mile, then to the nearest 10; nothing for the same place', await ev(() =>
    [trvDist(16.0934), trvDist(1000), trvDist(0.2), trvDist(1.2)].join('|')) === 'about 10 miles (16 km)|about 620 miles (1,000 km)||about 1 mile (1 km)',
    await ev(() => [trvDist(16.0934), trvDist(1000), trvDist(0.2), trvDist(1.2)].join('|')));
  ok('  the short way round the world: Auckland to Los Angeles is about 10,500 km, not the long way', await ev(() =>
    Math.round(trvKm({ from_lat: -36.8485, from_lng: 174.7633, to_lat: 34.0537, to_lng: -118.2428, stops: [] }) / 100) * 100) === 10500);
  await shot('b-trip');
  await ev(() => { window.__trv.trip_legs = window.__trv.trip_legs.filter(l => l.id !== 801); return trvLoad().then(renderTrvTrip); }); await settle(300);

  console.log('\nML508 Picking places on a map');
  await p.click('#trvAddLeg'); await settle(400);
  f = await form();
  ok('the new journey starts in Auckland, where the last finished', f.from_place === 'Auckland' && f.from.lat != null);
  ok('From, To and Stops each have a Map button beside them', await ev(() => ['from', 'to', 'stop'].every(k => {
    const b = document.querySelector(`[data-trvpin="${k}"]`); return b && /Map/.test(b.textContent) && b.closest('.trvplace'); })));
  await ev(() => localStorage.setItem('maplayer', 'Towpaths (CyclOSM)'));
  await p.click('[data-trvpin="from"]'); await settle(400);
  ok('tapping one opens a map on top of the journey', await pinOpen() && await ev(() => { const r = $('trvPinMap').getBoundingClientRect();
    return r.height > 200 && document.elementFromPoint(r.left + 20, r.top + 20).closest('#trvPinMap') !== null; }));
  let m = await ev(() => { const m = window.__map('trvPinMap'); return m && { center: m.center, zoom: m.zoom, drag: m.o.dragging,
    marker: (m.layers.find(x => x.kind === 'marker') || {}).at, draggable: (m.layers.find(x => x.kind === 'marker') || { o: {} }).o.draggable }; });
  ok('  it opens on the place already chosen, with the pin there and its name ready', m && m.zoom === 12 && m.center[0] === -36.8485
    && m.marker && m.marker[0] === -36.8485 && m.draggable === true && await ev(() => $('trvPinName').value) === 'Auckland'
    && !(await ev(() => $('trvPinUse').disabled)), JSON.stringify(m));
  ok('  the map can be moved about, unlike the trip\'s map', m && m.drag === true);
  ok('  with a box to look for a place and Our location, as on other maps', await ev(() => !!$('trvPinQ') && !!document.querySelector('#trvPinMap .herebtn')));
  ok('  it is the standard map, whatever map is chosen elsewhere (the towpath map is dark zoomed out), and that choice is kept',
    await ev(() => { const t = window.__map('trvPinMap').layers.filter(x => x.kind === 'tiles');
      return t.length === 1 && t[0].url.includes('.tile.openstreetmap.org/') && localStorage.getItem('maplayer') === 'Towpaths (CyclOSM)'; }));
  await tap(51.4700, -0.4543, 14); await settle(1400);
  ok('tapping the map moves the pin and looks up its name: zoomed in, the building or street', await ev(() => $('trvPinName').value) === 'Heathrow Terminal 5, London'
    && rev.length === 1 && rev[0].z === '17', JSON.stringify(rev) + ' ' + await ev(() => $('trvPinName').value));
  ok('  and says what it found', /^Found: Heathrow Terminal 5, Wallis Road, London\. Change the name below if you like\.$/.test(await text('#trvPinSaid')), await text('#trvPinSaid'));
  await shot('c-pin');
  await p.fill('#trvPinName', 'Heathrow T5');
  await p.click('#trvPinUse'); await settle(300);
  f = await form();
  ok('Use this place: the name goes in the box, the spot on the map, and the time zone there', !(await pinOpen())
    && f.from_place === 'Heathrow T5' && f.from.lat === 51.47 && f.from.lng === -0.4543 && f.from.pinned === true && f.depTz === 'Europe/London',
    JSON.stringify([f.from_place, f.from, f.depTz]));
  ok('  and it says so under the box', await text('#trvFromSaid') === 'On the map where you put the pin.');
  ok('  the map is put away', await ev(() => !window.__map('trvPinMap') && !MAPS.some(x => x.id === 'trvPinMap')));
  const lookedBefore = looked.length;
  await type('from_place', 'Heathrow Terminal 5'); await settle(1300);
  f = await form();
  ok('renaming it afterwards keeps the pin\'s spot, with no search', looked.length === lookedBefore && f.from.lat === 51.47 && f.from.name === 'Heathrow Terminal 5');

  await p.click('[data-trvpin="to"]'); await settle(400);
  m = await ev(() => { const m = window.__map('trvPinMap'); return m && { center: m.center, zoom: m.zoom, marker: !!m.layers.find(x => x.kind === 'marker') }; });
  ok('nothing chosen yet: it opens near the journey\'s other places, with no pin', m && m.zoom === 5 && m.center[0] === 51.47 && !m.marker
    && await ev(() => $('trvPinUse').disabled), JSON.stringify(m));
  await p.fill('#trvPinQ', 'Auckland'); await p.click('#trvPinGo'); await settle(600);
  m = await ev(() => { const m = window.__map('trvPinMap'); return { center: m.center, zoom: m.zoom, marker: (m.layers.find(x => x.kind === 'marker') || {}).at }; });
  ok('looking for a place goes there, puts the pin on it and calls it what was typed', m.zoom === 12 && m.center[0] === -36.8485 && m.marker && m.marker[1] === 174.7633
    && await ev(() => $('trvPinName').value) === 'Auckland', JSON.stringify(m));
  await p.click('#trvPinUse'); await settle(300);
  f = await form();
  ok('  and Use this place puts Auckland in To, in Auckland time', f.to_place === 'Auckland' && f.arrTz === 'Pacific/Auckland' && f.to.lng === 174.7633, JSON.stringify([f.to_place, f.arrTz]));

  await type('stops', 'Dubai'); await settle(1500);
  await p.click('[data-trvpin="stop"]'); await settle(400);
  ok('the stops\' Map button says what it is for', await ev(() => document.querySelector('.trvpinbox .dsec').textContent) === 'A stop on the way');
  await tap(1.36, 103.99 + 360, 15); await settle(1400);
  ok('a tap on the world\'s next copy along counts as the same place', rev[rev.length - 1].ln.toFixed(2) === '103.99', JSON.stringify(rev[rev.length - 1]));
  await p.click('#trvPinUse'); await settle(300);
  f = await form();
  ok('a stop is added after the others, without its comma (stops are split at commas)', f.stops === 'Dubai, Changi Airport'
    && (await ev(() => TRV_FORM.stops.map(s => s.name + ':' + s.lat + ',' + s.lng).join('|'))) === 'Dubai:null,null|Changi Airport:1.36,103.99',
    await ev(() => JSON.stringify(TRV_FORM.stops)));
  ok('  and it says so', await text('#trvStopsSaid') === 'On the map: Changi Airport.');

  revFail = true;
  await p.click('[data-trvpin="stop"]'); await settle(400);
  await tap(40, -3.7, 6); await settle(1400);
  ok('a spot with no name says to type one', await text('#trvPinSaid') === 'No name found for this spot. Type one below.' && await ev(() => $('trvPinName').value) === '');
  await clearToasts();
  await p.click('#trvPinUse'); await settle(200);
  ok('  and Use this place with no name asks for one', /Give the place a name/.test(await toasts()) && await pinOpen());
  await p.click('#trvPinCancel'); await settle(200);
  ok('Cancel leaves the stops as they were', !(await pinOpen()) && (await form()).stops === 'Dubai, Changi Airport');
  revFail = false;
  await p.click('[data-trvpin="from"]'); await settle(400);
  await tap(47.2, -1.55, 4); await settle(1400);
  ok('zoomed right out, a tap names the town rather than the street', rev[rev.length - 1].z === '10' && rev[rev.length - 1].la === 47.2 && await ev(() => $('trvPinName').value) === 'Somewhere',
    JSON.stringify(rev.slice(-2)) + ' ' + await text('#trvPinSaid') + ' ' + await ev(() => $('trvPinName').value));
  await p.mouse.click(4, 4); await settle(200);
  ok('tapping the dark round the edge puts the map away without using it', !(await pinOpen()) && (await form()).from_place === 'Heathrow Terminal 5');
  await p.click('#trvLegSave'); await settle(2600);
  const leg2 = await ev(() => JSON.parse(JSON.stringify(window.__trv.trip_legs.find(l => l.id !== 801 && l.from_place !== 'London Heathrow') || null)));
  ok('the journey saves with the spots picked on the map', leg2 && leg2.from_place === 'Heathrow Terminal 5' && leg2.from_lat === 51.47 && leg2.from_lng === -0.4543
    && leg2.to_lat === -36.8485 && leg2.stops.length === 2 && leg2.stops[1].lat === 1.36 && leg2.dep_tz === null, JSON.stringify(leg2));
  ok('  with no search made for a name put on the map', !looked.includes('heathrow terminal 5') && !looked.includes('heathrow t5') && !looked.includes('changi airport'), looked.join());
  await ev(() => trvLegForm(TRV_LEGS.find(l => l.from_place === 'Heathrow Terminal 5'))); await settle(300);
  await p.click('[data-trvpin="to"]'); await settle(300);
  await ev(() => trvShutLeg()); await settle(200);
  ok('closing the journey puts away a map left open on it', !(await pinOpen()) && await ev(() => !window.__map('trvPinMap')));

  console.log('\nML509 Tickets, documents and photos');
  await clearToasts();
  let body = await text('#trvFilesBox');
  ok('the trip has a place for them, under the journeys, with what it is for', /^Tickets, documents and photos 0 Keep the tickets, boarding passes, bookings and photos with the trip/i.test(body)
    && await ev(() => { const k = [...$('trvTripBody').children].map(x => x.id || x.className); return k.indexOf('trvFilesBox') > k.indexOf('trvLegs'); }), body);
  ok('  with Camera, and Photo or PDF', await ev(() => [...document.querySelectorAll('#trvFiles .rcppicbtns label')].map(x => x.textContent.trim()).join('|')) === 'Camera|Photo or PDF'
    && await ev(() => document.querySelectorAll('#trvFiles [data-trvfadd]')[1].accept) === 'image/*,application/pdf,.pdf');
  await ev(() => { window.__writes.length = 0; });
  await p.setInputFiles('#trvFiles [data-trvfadd][multiple]', { name: 'BA boarding pass.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await filed();
  let w = await writes();
  const up1 = w.find(x => x.op === 'upload'), in1 = w.find(x => x.op === 'insert' && x.table === 'trip_files');
  ok('a PDF goes in the store under trv/<you>/, as a PDF', up1 && /^trv\/me\/[0-9a-f-]{36}\.pdf$/.test(up1.path) && up1.type === 'application/pdf', JSON.stringify(up1));
  ok('  and on the trip, named after its file', in1 && in1.rows[0].trip_id === 1 && in1.rows[0].path === up1.path && in1.rows[0].name === 'BA boarding pass'
    && in1.rows[0].kind === 'pdf' && in1.rows[0].created_by === 'me', JSON.stringify(in1));
  body = await text('#trvFilesBox');
  ok('  it shows, with the count', /^Tickets, documents and photos 1 📄 BA boarding pass/i.test(body) && /Added to the trip/.test(await toasts()), body);
  await ev(() => { window.__writes.length = 0; });
  await p.setInputFiles('#trvFiles [data-trvfadd][multiple]', { name: 'IMG_2041.png', mimeType: 'image/png', buffer: PNG });
  await filed();
  w = await writes();
  const up2 = w.find(x => x.op === 'upload'), in2 = w.find(x => x.op === 'insert' && x.table === 'trip_files');
  ok('a photo is made smaller first and goes in as a JPEG', up2 && /^trv\/me\/[0-9a-f-]{36}\.jpg$/.test(up2.path) && up2.type === 'image/jpeg'
    && in2 && in2.rows[0].kind === 'photo', JSON.stringify([up2, in2 && in2.rows[0]]));
  ok('  and shows as a picture', await ev(p2 => { const i = document.querySelector('#trvFiles .rcpthumb img'); return !!i && i.getAttribute('src') === 'https://signed.test/' + p2; }, up2 && up2.path));
  ok('its link lasts an hour and is never kept on the phone', await ev(p2 => linkShort(p2) && Math.abs(SIGNED_TILL[p2] - Date.now() - 3600e3) < 60e3
    && !Object.keys(JSON.parse(localStorage.getItem(linksKey()) || '{}')).some(k => k.startsWith('trv/')), up2 && up2.path));
  await clearToasts(); await ev(() => { window.__writes.length = 0; });
  await p.setInputFiles('#trvFiles [data-trvfadd][multiple]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await settle(300);
  ok('anything else is turned away', /notes\.txt is not a photo or a PDF/.test(await toasts()) && !(await writes()).some(x => x.op === 'upload'));
  await clearToasts();
  await p.setInputFiles('#trvFiles [data-trvfadd][multiple]', { name: 'Huge scan.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(21 * 1024 * 1024) });
  await settle(400);
  ok('  and a PDF over 20 MB', /Huge scan\.pdf is over 20 MB/.test(await toasts()) && !(await writes()).some(x => x.op === 'upload'));
  await ev(() => { window.__opened = null; window.open = () => (window.__opened = { location: { href: '' }, close() {} }); });
  await p.click('#trvFiles [data-trvfopen]'); await settle(300);
  ok('tapping the PDF opens it', await ev(() => window.__opened && window.__opened.location.href) === 'https://signed.test/' + up1.path);
  await p.click('#trvFiles .rcpthumb img'); await settle(200);
  ok('tapping the photo shows it big', await ev(() => { const l = document.querySelector('.lightbox img'); return l && l.getAttribute('src'); }) === 'https://signed.test/' + up2.path);
  await ev(() => document.querySelectorAll('.lightbox').forEach(x => x.remove()));

  await ev(() => { window.__trv.trip_files.push({ id: 950, trip_id: 1, path: 'trv/sandra/aa.pdf', name: 'Ferry booking', kind: 'pdf', created_by: 'sandra', created_at: '2026-12-10T13:00:00Z' }); });
  await ev(() => trvLoad().then(renderTrvTrip)); await settle(300);
  ok('one added by someone else says who, and the trip\'s owner can still take it off', /📄 Ferry booking Added by Sandra/.test(await text('#trvFilesBox'))
    && await ev(() => !!document.querySelector('#trvFiles [data-trvfx="950"]')), await text('#trvFilesBox'));
  sayYes = false; await ev(() => { window.__writes.length = 0; });
  await p.click('#trvFiles [data-trvfx="950"]'); await settle(200);
  ok('taking one off asks first; No leaves it', (await writes()).length === 0 && /Take "Ferry booking" off the trip\?/.test(asked[asked.length - 1]));
  sayYes = true;
  await p.click('#trvFiles [data-trvfx="950"]'); await settle(300);
  w = await writes();
  ok('  Yes: the file goes from the store first, then its row', w.length === 2 && w[0].op === 'rmfile' && w[0].paths[0] === 'trv/sandra/aa.pdf'
    && w[1].op === 'delete' && w[1].table === 'trip_files' && w[1].where[0][1] === 950, JSON.stringify(w));
  ok('  and it is gone from the screen', !/Ferry booking/.test(await text('#trvFilesBox')) && /Taken off the trip/.test(await toasts()));

  await ev(() => { window.__trv.trips.push({ id: 2, owner_id: 'sandra', name: 'Sandra\'s trip', created_at: '2026-12-10T10:00:00Z' });
    window.__trv.trip_shares.push({ trip_id: 2, user_id: 'me' });
    window.__trv.trip_files.push({ id: 960, trip_id: 2, path: 'trv/sandra/bb.pdf', name: 'Her ticket', kind: 'pdf', created_by: 'sandra' },
      { id: 961, trip_id: 2, path: 'trv/me/cc.pdf', name: 'My ticket', kind: 'pdf', created_by: 'me' }); });
  await ev(() => trvLoad().then(() => trvOpen(2))); await settle(300);
  ok('on someone else\'s trip: you can take off your own, not theirs', await ev(() => !document.querySelector('[data-trvfx="960"]') && !!document.querySelector('[data-trvfx="961"]')));

  await ev(() => { window.__trvFail = (t, op) => t === 'trip_files' && op === 'select' ? { code: 'PGRST205', message: "Could not find the table 'public.trip_files' in the schema cache" } : null; });
  await ev(() => trvLoad().then(() => trvOpen(1))); await settle(300);
  ok('before step 80: the trip still shows, and the files\' place says step 80 is needed', /Journeys 2/i.test(await text('#trvTripBody'))
    && /Tickets, documents and photos need the step 80 file run in Supabase first\./.test(await text('#trvFilesBox'))
    && await ev(() => !document.querySelector('#trvFilesBox [data-trvfadd]')), await text('#trvTripBody'));
  await ev(() => { window.__trvFail = (t, op) => t === 'trip_files' && op === 'select' ? { message: 'Failed to fetch' } : null; });
  await ev(() => trvLoad().then(renderTrvTrip)); await settle(300);
  ok('  a load that fails says so, rather than showing none', /Could not load the tickets, documents and photos just now\. Nothing has been lost/.test(await text('#trvFilesBox')));
  await ev(() => { window.__trvFail = (t, op) => t === 'trip_files' && op === 'insert' ? { code: '42P01', message: 'relation "trip_files" does not exist' } : null;
    TRV_FILES_WHY = ''; renderTrvTrip(); window.__writes.length = 0; });
  await clearToasts();
  await p.setInputFiles('#trvFiles [data-trvfadd][multiple]', { name: 'Late.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
  await settle(500);
  w = await writes();
  ok('  and a file uploaded that cannot be listed is taken out of the store again', w.some(x => x.op === 'upload') && w.some(x => x.op === 'rmfile')
    && /need the step 80 file run in Supabase first/.test(await toasts()), JSON.stringify(w));
  await ev(() => { window.__trvFail = null; }); await ev(() => trvLoad().then(renderTrvTrip)); await settle(300);
  await shot('d-files');
  await ev(() => { window.__writes.length = 0; });
  await ev(() => $('trvDelTrip').click()); await settle(400);
  w = await writes();
  ok('deleting the trip says its files go too, and takes them out of the store before the trip goes',
    /Its 2 tickets, documents and photos go too\./.test(asked[asked.length - 1]) && w[0] && w[0].op === 'rmfile' && w[0].paths.length === 2
    && w[1] && w[1].op === 'delete' && w[1].table === 'trips', asked[asked.length - 1] + ' ' + JSON.stringify(w));

  console.log('\nML505 The Time zones tile');
  ok('Time zones is a screen a tile can open, after Travel', await ev(() => TILE_DEST.clocks && TILE_DEST.clocks.label === 'Time zones'
    && TILE_DEST.clocks.go === openClocks && !!TILE_DEFAULT_COLOUR.clocks && TILE_DEFAULTS.indexOf('clocks') === TILE_DEFAULTS.indexOf('travel') + 1));
  await ev(() => { trvKillMaps(); ['travel', 'trvTrip', 'trvLeg'].forEach(id => $(id).classList.add('hidden')); showHome(); }); await settle(300);
  const tileAt = await ev(() => { const t = [...document.querySelectorAll('#homeBody .tile')].find(x => x.querySelector('.tname').textContent === 'Time zones'); return t ? t.dataset.tile : null; });
  ok('the home screen shows a Time zones tile', tileAt !== null);
  await ev(() => { MY_PROFILE.clocks = null; window.__writes.length = 0; });
  await p.click(`#homeBody .tile[data-tile="${tileAt}"]`); await settle(500);
  ok('tapping it opens Time zones, with its note at the top', await ev(() => SHEET_STACK[SHEET_STACK.length - 1]) === 'clocks'
    && /The time now in the places you choose around the world/.test(await text('#clocks .scrintro')));
  const nowLondon = await ev(() => [0, 60e3].map(d => new Date(Date.now() + d).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })));
  body = await text('#clkListBox');
  ok('Here comes first: the time on this device', /^Here London time, the time on this device (\d\d:\d\d)/.test(body) && nowLondon.includes(/(\d\d:\d\d)/.exec(body)[1]), body);
  ok('  with no places yet, it says how to add them', /Tap the round \+ to add the places you want to keep an eye on/.test(body));
  m = await ev(() => { const m = window.__map('clkMap'); if (!m) return null; const t = m.layers.find(x => x.kind === 'tiles'), n = m.layers.find(x => x.kind === 'night');
    return { o: m.o, zoom: m.zoom, center: m.center, w: $('clkMap').clientWidth, h: $('clkMap').clientHeight, tiles: t && t.o, url: t && t.url, night: n && { bb: n.bb, url: n.url.slice(0, 22) } }; });
  ok('the map is the whole world, flat, side to side, and still to begin with, with + and − to zoom (ML513)', m && m.o.dragging === false
    && m.o.touchZoom === false && m.o.zoomControl === true && m.o.zoomSnap === 0 && Math.abs(m.o.minZoom - Math.log2(m.w / 256)) < 1e-9 && m.o.maxZoom >= m.o.minZoom + 8
    && Math.abs(m.zoom - Math.log2(m.w / 256)) < 1e-9 && m.center[1] === 0 && Math.abs(m.h - Math.round(m.w * 0.557)) <= 1, JSON.stringify(m));
  const zm = await ev(() => { const m = window.__map('clkMap'), w0 = Math.log2($('clkMap').clientWidth / 256);
    m.zoom = w0 + 2; m.center = [51.5, 0]; m.fire('zoomend');
    const a = { drag: m.dragging.on, pinch: m.touchZoom.on, dbl: m.doubleClickZoom.on };
    m.zoom = w0 + 0.01; m.fire('zoomend');
    return { a, b: { drag: m.dragging.on, pinch: m.touchZoom.on, center: m.center, zoom: m.zoom - w0 } }; });
  ok('  zoomed in, it can be moved about and pinched', zm.a.drag && zm.a.pinch && zm.a.dbl, JSON.stringify(zm));
  ok('  zoomed back out to the whole world, it is still again, back where it started', !zm.b.drag && !zm.b.pinch && zm.b.center[0] === 27.6
    && zm.b.center[1] === 0 && Math.abs(zm.b.zoom) < 1e-9, JSON.stringify(zm));
  ok('  the caption says to tap + to zoom in', /Tap \+ on the map to zoom in/.test(await text('#clocks .coords')), await text('#clocks .coords'));
  ok('  drawn from OpenStreetMap a size bigger than shown, so it is sharp', m && /tile\.openstreetmap\.org/.test(m.url) && m.tiles.tileSize === 128 && m.tiles.zoomOffset === 1 && m.tiles.noWrap === true);
  ok('  with the night laid over it, top to bottom of the map', m && m.night && m.night.url === 'data:image/png;base64,' && m.night.bb[0][0] === -85.0511 && m.night.bb[1][1] === 180);
  // The night picture itself: clear where the sun is overhead, darkest on the far side of the world.
  const dark = await ev(async () => { const n = window.__map('clkMap').layers.find(x => x.kind === 'night'), sun = clkSun(Date.now());
    const img = new Image(); img.src = n.url; await img.decode();
    const c = document.createElement('canvas'); c.width = 360; c.height = 360; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const at = (la, ln) => { const X = Math.min(359, Math.floor((ln + 180) / 360 * 360)), r = la * Math.PI / 180;
      const Y = Math.min(359, Math.floor((1 - Math.log(Math.tan(Math.PI / 4 + r / 2)) / Math.PI) / 2 * 360)); return x.getImageData(X, Y, 1, 1).data[3]; };
    const anti = sun.lng > 0 ? sun.lng - 180 : sun.lng + 180;
    return { day: at(sun.lat, sun.lng), night: at(-sun.lat, anti) }; });
  ok('  clear where the sun is overhead, and dark on the other side of the world', dark.day === 0 && dark.night === 140, JSON.stringify(dark));
  ok('the sun\'s place is right: over the Tropic of Cancer at noon on 21 June, Capricorn on 21 December, the equator in March', await ev(() => {
    const a = clkSun(Date.UTC(2026, 5, 21, 12)), c = clkSun(Date.UTC(2026, 11, 21, 12)), e = clkSun(Date.UTC(2027, 2, 20, 12));
    return Math.abs(a.lat - 23.44) < 0.1 && Math.abs(a.lng) < 1.5 && Math.abs(c.lat + 23.44) < 0.1 && Math.abs(c.lng) < 1.5 && Math.abs(e.lat) < 0.5; }));
  ok('  day, dawn, dusk and night: London at noon in December is day and Auckland night; London at 04:30 on 21 June is dawn, at 21:30 dusk', await ev(() => {
    const s1 = clkSun(Date.UTC(2026, 11, 21, 12)), s2 = clkSun(Date.UTC(2026, 5, 21, 3, 30)), s3 = clkSun(Date.UTC(2026, 5, 21, 20, 30));
    return [clkLight(s1, 51.5, -0.12), clkLight(s1, -36.85, 174.76), clkLight(s2, 51.5, -0.12), clkLight(s3, 51.5, -0.12)].join(); }) === 'day,night,dawn,dusk');

  console.log('\nAdding places');
  answer = 'Auckland'; await p.click('#clkAdd'); await settle(1500);
  let clk = await ev(() => CLK.map(c => c.name + '|' + c.tz).join());
  ok('the round + asks which place, finds it and works out its time zone', clk === 'Auckland|Pacific/Auckland', clk);
  w = await writes();
  ok('  and keeps it on your profile', w.some(x => x.op === 'update' && x.table === 'profiles' && x.patch.clocks && x.patch.clocks[0].name === 'Auckland'
    && x.patch.clocks[0].tz === 'Pacific/Auckland' && x.where.some(c => c[1] === 'id' && c[2] === 'me')), JSON.stringify(w));
  const row = async n => ev(n => { const r = [...document.querySelectorAll('#clkList .clkrow:not(.clkhere)')][n]; return r ? r.innerText.replace(/\s+/g, ' ').trim() : ''; }, n);
  // A place's row, by its name; and the names in the order they are listed (ML514).
  const rowOf = name => ev(name => { const r = [...document.querySelectorAll('#clkList .clkrow:not(.clkhere)')].map(r => r.innerText.replace(/\s+/g, ' ').trim())
    .find(t => t.startsWith(name + ' ')); return r || ''; }, name);
  const listed = () => ev(() => [...document.querySelectorAll('#clkList .clkrow:not(.clkhere)')].map(r => { const t = r.innerText.replace(/\s+/g, ' ').trim();
    const c = CLK.find(c => t.startsWith(c.name + ' ')); return c ? c.name : '?'; }).join());
  const want2 = await ev(() => { const now = Date.now(); const day = clkDay('Pacific/Auckland', now), t = clkTime('Pacific/Auckland', now);
    const l = CLK_LIGHT[clkLight(clkSun(now), -36.8485, 174.7633)];
    const rel = clkDate('Pacific/Auckland', now) > clkDate('Europe/London', now) ? ' (tomorrow)' : ''; return { day, t, l: l[1], rel }; });
  let r1 = await row(0);
  ok('it shows its time, its day, 13 hours ahead of you in December, day or night there, and its time zone',
    r1.startsWith('Auckland 13 hours ahead of you · ') && r1.includes(want2.l) && r1.includes('Auckland time') && r1.includes(want2.t)
    && r1.includes(want2.day + want2.rel), r1 + ' <- ' + JSON.stringify(want2));
  answer = 'Los Angeles'; await p.click('#clkAdd'); await settle(1500);
  answer = 'Kathmandu'; await p.click('#clkAdd'); await settle(1500);
  ok('Los Angeles is 8 hours behind you; Kathmandu, a country it does not list, is found by name: 5h 45m ahead',
    (await rowOf('Los Angeles')).startsWith('Los Angeles 8 hours behind you') && (await rowOf('Kathmandu')).startsWith('Kathmandu 5h 45m ahead of you')
    && /Kathmandu time/.test(await rowOf('Kathmandu')), (await rowOf('Los Angeles')) + ' / ' + (await rowOf('Kathmandu')));
  ok('your places listed in order of their time, the earliest first, under Here; kept in the order they were added (ML514)',
    await listed() === 'Los Angeles,Kathmandu,Auckland' && await ev(() => CLK.map(c => c.name).join()) === 'Auckland,Los Angeles,Kathmandu'
    && await ev(() => document.querySelector('#clkList .clkrow').classList.contains('clkhere')), await listed());
  await clearToasts();
  answer = 'Nowhere Island'; await p.click('#clkAdd'); await settle(1500);
  ok('somewhere with no known zone gets one guessed from how far east it is, and says to check it',
    /UTC\+3 \(guessed\)/.test(await rowOf('Nowhere Island')) && /Its time zone is a guess: tap it under Nowhere Island/.test(await toasts()), (await rowOf('Nowhere Island')) + ' ' + await toasts());
  ok('  and it takes its place in the order of time', await listed() === 'Los Angeles,Nowhere Island,Kathmandu,Auckland', await listed());
  ok('a dot for each place on the map, with its name and time, and one for the sun', await ev(() => {
    const g = window.__map('clkMap').layers.find(x => x.kind === 'group' && !x.items.some(i => i.kind === 'line')); const now = Date.now();   // not the lines (ML524)
    const a = g.items.find(x => x.tip && x.tip.startsWith('Auckland '));
    return g.items.length === 5 && g.items[0].o.fillColor === '#FFD24A' && !!a && a.tip === 'Auckland ' + clkTime('Pacific/Auckland', now)
      && a.tipO.permanent === true; }));
  answer = 'Atlantis'; await clearToasts(); await p.click('#clkAdd'); await settle(1500);
  ok('a place that cannot be found is not added', /Could not find Atlantis on the map/.test(await toasts()) && await ev(() => CLK.length) === 4);
  await shot('e-clocks');

  console.log('\nChanging and taking off');
  await ev(() => { window.__writes.length = 0; });
  await p.click('#clkList [data-clktz="3"]'); await settle(150);
  ok('tapping a time zone lists every one to choose from', await ev(() => { const s = document.querySelector('#clkList select'); return !!s && s.options.length > 300; }));
  await ev(() => { const s = document.querySelector('#clkList select'); s.value = 'Asia/Riyadh'; s.dispatchEvent(new Event('change')); }); await settle(300);
  ok('  choosing one changes the place and keeps it', /Riyadh time/.test(await rowOf('Nowhere Island')) && (await writes()).some(x => x.table === 'profiles' && x.patch.clocks[3].tz === 'Asia/Riyadh'), await rowOf('Nowhere Island'));
  sayYes = false; await p.click('#clkList [data-clkx="1"]'); await settle(200);
  ok('taking one off asks first; No keeps it', /Take Los Angeles off your time zones\?/.test(asked[asked.length - 1]) && await ev(() => CLK.length) === 4);
  sayYes = true; await p.click('#clkList [data-clkx="1"]'); await settle(300);
  ok('  Yes takes it off, and keeps that', await ev(() => CLK.map(c => c.name).join()) === 'Auckland,Kathmandu,Nowhere Island'
    && (await writes()).filter(x => x.table === 'profiles').pop().patch.clocks.length === 3);
  await ev(() => { MY_PROFILE.clocks = [{ name: 'London', lat: 51.5, lng: -0.12, tz: 'Europe/London' }, { name: 'Nope', tz: 'Not/AZone' }, { name: 'Singapore', lat: 1.29, lng: 103.85, tz: 'Asia/Singapore' }]; });
  await ev(() => { backHome('clocks'); }); await settle(200);
  await ev(() => openClocks()); await settle(300);
  ok('your places come back in their order next time, leaving out anything it cannot use', await ev(() => CLK.map(c => c.name).join()) === 'London,Singapore'
    && (await row(0)).startsWith('London Same time as you') && (await row(1)).startsWith('Singapore 8 hours ahead of you'));
  ok('the menu has Add a place, and the help has its own part', await ev(() => areaItems('clocks').map(x => x.label).join() === 'Add a place' && String(openHelp).includes('<h4 id="h-clocks">Time zones</h4>')
    && HELP_AT.clocks === 'h-clocks'), await ev(() => JSON.stringify([areaItems('clocks').map(x => x.label), !!$('h-clocks'), HELP_AT.clocks])));

  console.log('\nAs the minutes pass, and before step 80');
  const n0 = await ev(() => window.__map('clkMap').layers.find(x => x.kind === 'night').n);
  await ev(() => clkTick()); await settle(100);
  ok('each tick moves the night on and draws the times again', await ev(() => window.__map('clkMap').layers.find(x => x.kind === 'night').n) === n0 + 1
    && await ev(() => !!CLK_TIMER));
  await ev(() => backHome('clocks')); await settle(200);
  ok('leaving the screen stops the clock and puts the map away', await ev(() => CLK_TIMER === null && CLK_MAP === null && !window.__map('clkMap')));
  await ev(() => { $('clocks').classList.add('hidden'); clkTick(); });
  ok('  and a tick with the screen gone does nothing more', await ev(() => CLK_TIMER === null));
  await ev(() => { window.__noClocks = true; MY_PROFILE.clocks = null; openClocks(); }); await settle(300);
  answer = 'Singapore'; await clearToasts(); await p.click('#clkAdd'); await settle(1500);
  ok('before step 80, a place added still shows, and it says step 80 is needed to keep it',
    /Time zones need the step 80 file run in Supabase first\. Until then your places go when the app closes\./.test(await toasts())
    && (await row(0)).startsWith('Singapore'), await toasts());
  await ev(() => { window.__noClocks = false; });

  console.log('\nOn a small phone');
  await p.setViewportSize({ width: 320, height: 640 }); await settle(300);
  await ev(() => renderClocks()); await settle(300);
  ok('Time zones fits a 320-wide phone: nothing wider than the screen, each time on one line', await ev(() =>
    $('clkBody').scrollWidth <= $('clkBody').clientWidth && [...document.querySelectorAll('.clkt')].every(x => x.getBoundingClientRect().height < 40)));
  await shot('f-clocks-320');
  await ev(() => { backHome('clocks'); }); await settle(200);
  await ev(() => { window.__trv.trips.push({ id: 3, owner_id: 'me', name: 'Small', created_at: '2026-12-10T10:00:00Z' }); });
  await ev(() => openTravel().then(() => { trvOpen(3); trvLegForm(null); })); await settle(400);
  ok('the journey form fits too: the boxes beside the Map buttons stay wide enough to type in', await ev(() =>
    $('trvLegBody').scrollWidth <= $('trvLegBody').clientWidth && ['from_place', 'to_place', 'stops'].every(n => $('trvForm').elements[n].getBoundingClientRect().width >= 150)),
    await ev(() => ['from_place', 'to_place', 'stops'].map(n => Math.round($('trvForm').elements[n].getBoundingClientRect().width)).join()));
  await p.click('[data-trvpin="from"]'); await settle(400);
  ok('  and so does the map for picking a place, with both buttons on the screen', await ev(() => { const u = $('trvPinUse').getBoundingClientRect(), c = $('trvPinCancel').getBoundingClientRect();
    return u.bottom <= innerHeight && c.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }));
  await shot('g-pin-320');
  await ev(() => trvShutLeg());

  console.log('\n' + (errors.length ? 'Errors:\n' + errors.join('\n') : 'Errors: none'));
  ok('no errors in the page', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
