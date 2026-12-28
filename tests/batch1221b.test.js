// 21 Dec 2026 (version 2026.12.21.2): ML527, somewhere to stay on a trip
// (step 81). Before step 81 the trip says so and everything else works.
// Then: the form (what kind of place, from Contacts with its phone, address
// and spot on the map, or typed and found on the map, or a pin; check-in
// and check-out in the local time with the picker starting at 14:00 and
// 10:00; the nights; room, reference, cost, paid; your stars, words and
// would you go back), what is saved, the trip's row, nights and cost, the
// map, everyone's reviews, the Daily Log on each day of a stay, Places
// we've stayed with its search, a hotel's contact card, deleting.
// The Travel tables are a little store that keeps what is written to it;
// OpenStreetMap knows a few places; the map is a stand-in. The page runs on
// London time. The people and places are pretend ones.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;
const PLACES = {
  'auckland': { lat: '-36.8485', lon: '174.7633', address: { country_code: 'nz' }, display_name: 'Auckland, Auckland, New Zealand' },
  '1 harbour street, auckland': { lat: '-36.8440', lon: '174.7660', address: { country_code: 'nz' }, display_name: 'Harbour Street, Auckland Central, Auckland' },
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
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
    const real = sb.from.bind(sb), T = window.__trv = { trips: [], trip_legs: [], trip_shares: [], trip_files: [], trip_stays: [], trip_stay_reviews: [] };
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
            T[table].push(x); return x; });
          return { data: single ? JSON.parse(JSON.stringify(made[0])) : JSON.parse(JSON.stringify(made)), error: null };
        }
        if (op === 'update') { window.__writes.push({ op, table, patch, where: where.slice() });
          T[table].filter(match).forEach(r => Object.assign(r, patch)); return { data: null, error: null }; }
        if (op === 'delete') { window.__writes.push({ op, table, where: where.slice() });
          const gone = T[table].filter(match); T[table] = T[table].filter(r => !match(r));
          if (table === 'trips') { const ids = gone.map(r => r.id);
            ['trip_legs', 'trip_shares', 'trip_files', 'trip_stays'].forEach(k => { T[k] = T[k].filter(r => !ids.includes(r.trip_id)); }); }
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
  const F = () => ev(() => { const f = $('trvStayForm'); if (!f) return null;
    const o = {}; [...f.elements].forEach(e => { if (e.name) o[e.name] = e.type === 'checkbox' ? e.checked : e.value; });
    return Object.assign(o, JSON.parse(JSON.stringify(TRV_SFORM))); });
  const type = async (name, v) => { await p.fill(`#trvStayForm [name="${name}"]`, v); await p.dispatchEvent(`#trvStayForm [name="${name}"]`, 'change'); };
  const when = (name, v) => ev(([n, v]) => { const e = $('trvStayForm').elements[n]; e.value = v; e.dispatchEvent(new Event('change')); }, [name, v]);
  const pressed = sel => ev(s => [...document.querySelectorAll(s)].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent.trim()).join(','), sel);
  const reload = () => ev(async () => { await trvLoad(); if (!$('travel').classList.contains('hidden')) renderTravel();
    if (!$('trvTrip').classList.contains('hidden')) renderTrvTrip(); });

  // A trip with one journey: London to Auckland, 17 to 19 Jan 2027, £1,234.50.
  await ev(() => {
    window.__trv.trips.push({ id: 1, owner_id: 'me', name: 'New Zealand at Christmas', created_at: '2026-12-10T10:00:00Z' });
    window.__trv.trip_legs.push({ id: 10, trip_id: 1, created_by: 'me', how: 'plane', from_place: 'London Heathrow', from_lat: 51.47, from_lng: -0.4543,
      to_place: 'Auckland', to_lat: -36.8485, to_lng: 174.7633, stops: [], dep_local: '2027-01-17T21:30', dep_tz: 'Europe/London',
      arr_local: '2027-01-19T06:10', arr_tz: 'Pacific/Auckland', starts_at: '2027-01-17T21:30:00Z', ends_at: '2027-01-18T17:10:00Z',
      cost: 1234.5, currency: 'GBP', in_calendar: true, remind_mins: 180, item_id: 501 });
    // A motel in Contacts, with its phone, address and spot on the map.
    const motel = { id: 30, created_by: 'me', is_organisation: true, company: 'Seaview Motel', phones: [{ label: 'Work', value: '06 868 0000' }],
      address: '12 Marine Parade', town: 'Gisborne', country: 'New Zealand', latitude: -38.6712, longitude: 178.0231, contact_groups: [] };
    window.__rows.contacts.push(motel); CONTACTS.push(JSON.parse(JSON.stringify(motel)));
  });

  console.log('\nBefore step 81');
  await ev(() => { window.__trvFail = t => /^trip_stay/.test(t) ? { code: '42P01', message: 'relation "public.trip_stays" does not exist' } : null; });
  await ev(() => openTravel()); await settle(300);
  await ev(() => trvOpen(1)); await settle(300);
  ok('the trip says somewhere to stay needs step 81, under the journeys', /Where we’re staying\s*Somewhere to stay needs the step 81 file run in Supabase first/.test(await words('#trvTripBody'))
    && /London Heathrow → Auckland/.test(await text('#trvLegs')), await words('#trvTripBody'));
  ok('  with no Add button, and nothing else changed', !(await p.$('#trvAddStay')) && !!(await p.$('#trvAddLeg'))
    && /Cost £1,234\.50/.test(await text('#trvTripBody')) && !/Nights/.test(await text('#trvTripBody')));
  ok('  and the list of trips has no Places we’ve stayed', await ev(() => { $('trvTrip').classList.add('hidden'); renderTravel(); return !$('trvStayed'); }));
  await ev(() => { window.__trvFail = null; }); await reload();

  console.log('\nAfter step 81: the trip');
  await ev(() => trvOpen(1)); await settle(300);
  ok('"Where we’re staying 0", after the journeys, then Day by day', await ev(() => {
    const h = [...document.querySelectorAll('#trvTripBody .dsec')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).filter(x => x !== 'Who is going');   // under the map since 29 Dec 2026
    return h[0].startsWith('Journeys') && h[1] === 'Where we’re staying 0' && /^Day by day/.test($('trvStays').nextElementSibling.textContent); }));
  ok('  "Nowhere to stay on this trip yet." and + Add somewhere to stay', /Nowhere to stay on this trip yet\./.test(await text('#trvStays'))
    && await text('#trvAddStay') === '+ Add somewhere to stay');

  console.log('\nA new stay, from Contacts');
  await p.click('#trvAddStay'); await settle(300);
  ok('the form opens: "Somewhere to stay", Hotel to start with', await ev(() => !$('trvStay').classList.contains('hidden')) && await text('#trvStayTitle') === 'Somewhere to stay'
    && await pressed('[data-trvkind]') === '🏨 Hotel', await pressed('[data-trvkind]'));
  ok('  every kind of place to tap: Hotel, Motel, B&B, Apartment, Campsite, Friends, Boat, Other', await ev(() =>
    [...document.querySelectorAll('[data-trvkind]')].map(b => b.textContent.replace(/^\S+\s/, '')).join(',')) === 'Hotel,Motel,B&B,Apartment,Campsite,Friends,Boat,Other');
  let f = await F();
  ok('  the time there starts as where the journey arrives (Auckland time), and a reminder 3 hours before check-in',
    f.tz === 'Pacific/Auckland' && await text('#trvStayTz') === 'Auckland time' && f.remind_mins === '180'
    && await ev(() => $('trvStayForm').elements.remind_mins.selectedOptions[0].textContent) === '3 hours before check-in');
  ok('  no Call or Directions until there is a number or a place', await ev(() => $('trvStayCall').parentNode.hidden));
  await p.click('[data-trvkind="motel"]');
  ok('tap Motel', await pressed('[data-trvkind]') === '🛏️ Motel');
  ok('"+ Choose from Contacts" under the name', await text('#trvStayFrom') === '+ Choose from Contacts');
  await p.click('#trvStayPick'); await settle(250);
  await p.fill('#pkQ', 'Seaview'); await p.dispatchEvent('#pkQ', 'input'); await settle(150);
  await p.click('#pkHits [data-pk="30"]'); await settle(700);
  f = await F();
  ok('picking the motel fills in its name, phone and address', f.place === 'Seaview Motel' && f.phone === '06 868 0000'
    && f.address === '12 Marine Parade, Gisborne, New Zealand' && f.contact_id === 30, JSON.stringify([f.place, f.phone, f.address, f.contact_id]));
  ok('  and puts it on the map where it is in Contacts, with its time zone', f.lat === -38.6712 && f.lng === 178.0231
    && await text('#trvStaySaid') === 'On the map where it is in Contacts.' && f.tz === 'Pacific/Auckland' && rev.some(x => x.z === '3'), JSON.stringify([f.lat, f.tz, rev]));
  ok('  "From Contacts: Seaview Motel", Choose another, Not from Contacts', await text('#trvStayFrom') === 'From Contacts: Seaview Motel Choose another Not from Contacts',
    await text('#trvStayFrom'));
  ok('  Call rings its number, Directions opens the maps there', await ev(() => !$('trvStayCall').hidden && $('trvStayCall').getAttribute('href') === 'tel:068680000'
    && $('trvStayDir').href === 'https://www.google.com/maps/dir/?api=1&destination=-38.6712%2C178.0231'),
    await ev(() => $('trvStayCall').getAttribute('href') + ' ' + $('trvStayDir').href));

  console.log('\nCheck-in and check-out');
  await p.click('#trvStayForm [name="in_local"] + .whenbtn'); await settle(200);
  ok('the check-in picker opens on the month the journey arrives (January 2027), at 14:00',
    /January 2027/.test(await text('#pkMY')) && await ev(() => $('pkTime').value) === '14:00', await text('#pkMY'));
  await p.click('.pgrid [data-day="19"]'); await p.click('#pkSet'); await settle(150);
  await p.click('#trvStayForm [name="out_local"] + .whenbtn'); await settle(200);
  ok('  check-out opens on check-in’s month, at 10:00', /January 2027/.test(await text('#pkMY')) && await ev(() => $('pkTime').value) === '10:00');
  await p.click('[data-mv="1"]'); await p.click('.pgrid [data-day="1"]'); await p.click('#pkSet'); await settle(150);
  f = await F();
  ok('  19 Jan 14:00 to 1 Feb 10:00', f.in_local === '2027-01-19T14:00' && f.out_local === '2027-02-01T10:00', JSON.stringify([f.in_local, f.out_local]));
  ok('  "13 nights."', await text('#trvStayNights') === '13 nights.', await text('#trvStayNights'));
  await when('out_local', '2027-01-18T10:00'); await settle(100);
  ok('check-out before check-in says so, in red', await text('#trvStayNights') === 'Check out is before check in. Check the dates.'
    && await ev(() => $('trvStayNights').classList.contains('trvwarn')));
  await when('out_local', '2027-02-01T10:00'); await settle(100);

  console.log('\nThe booking, and afterwards');
  await type('room', '6'); await type('booking_ref', 'SV-2231'); await type('cost', '1,690');
  await ev(() => { const s = $('trvStayForm').elements.currency; s.value = 'NZD'; });
  await p.click('[data-trvpaid="no"]');
  ok('tap Pay there', await pressed('[data-trvpaid]') === 'Pay there');
  await p.click('[data-trvpaid="no"]');
  ok('  tap it again and neither is chosen', await pressed('[data-trvpaid]') === '');
  await p.click('[data-trvpaid="no"]');
  await p.click('[data-trvstar="4"]');
  ok('tap the fourth star: four stars', await ev(() => TRV_SFORM.stars) === 4 && await words('#trvStars') === '★★★★☆');
  await p.click('[data-trvstar="4"]');
  ok('  the same star again takes them off', await ev(() => TRV_SFORM.stars) === 0 && await words('#trvStars') === '☆☆☆☆☆');
  await p.click('[data-trvstar="4"]');
  await type('words', 'Quiet and clean, two minutes from the beach');
  await p.click('[data-trvagain="yes"]');
  ok('Would you go back? Yes', await pressed('[data-trvagain]') === 'Yes');
  ok('the stars are big enough to tap, and nothing spills off the side', await ev(() => {
    const s = document.querySelector('[data-trvstar="1"]').getBoundingClientRect(), body = $('trvStayBody');
    return s.width >= 44 && s.height >= 44 && body.scrollWidth <= body.clientWidth + 1; }));
  await shot('ml527-form');
  await clearW(); await clearToasts();
  await p.click('#trvStaySave'); await settle(600);
  let w = await writes();
  const ins = w.find(x => x.op === 'insert' && x.table === 'trip_stays'), row = ins && ins.rows[0];
  const S1 = await ev(() => (window.__trv.trip_stays.find(x => x.place === 'Seaview Motel') || {}).id);
  ok('Save: the stay is written to the trip, as yours', !!row && row.trip_id === 1 && row.created_by === 'me' && row.kind === 'motel'
    && row.place === 'Seaview Motel' && row.contact_id === 30 && row.phone === '06 868 0000' && row.address === '12 Marine Parade, Gisborne, New Zealand', JSON.stringify(row));
  ok('  with the local times, its time zone, and the moments (14:00 in Gisborne is 01:00 in London)', row && row.tz === 'Pacific/Auckland'
    && row.in_local === '2027-01-19T14:00' && row.out_local === '2027-02-01T10:00'
    && row.starts_at === '2027-01-19T01:00:00.000Z' && row.ends_at === '2027-01-31T21:00:00.000Z', JSON.stringify(row && [row.starts_at, row.ends_at]));
  ok('  the room, reference, cost, currency and Pay there', row && row.room === '6' && row.booking_ref === 'SV-2231' && row.cost === 1690
    && row.currency === 'NZD' && row.paid === false && row.notes === null);
  ok('  on the map, in the Calendar, 3 hours before', row && row.lat === -38.6712 && row.lng === 178.0231 && row.in_calendar === true && row.remind_mins === 180);
  ok('  and never which Calendar entry it has', row && !('item_id' in row));
  const up = w.find(x => x.op === 'upsert' && x.table === 'trip_stay_reviews'), rv = up && up.rows[0];
  ok('your review is saved with it, one per person', !!rv && rv.stay_id === S1 && rv.user_id === 'me' && rv.stars === 4
    && rv.words === 'Quiet and clean, two minutes from the beach' && rv.again === 'yes' && up.conflict === 'stay_id,user_id', JSON.stringify(up));
  ok('  "Saved, and in the Calendar", back on the trip', /Saved, and in the Calendar/.test(await toasts()) && await ev(() => $('trvStay').classList.contains('hidden')));
  const stayRow = () => text(`[data-trvstay="${S1}"]`);
  ok('its row: the motel, address, dates and nights', /^🛏️ Seaview Motel 12 Marine Parade, Gisborne, New Zealand Tue 19 Jan to Mon 1 Feb · 13 nights/.test(await stayRow()), await stayRow());
  ok('  room, reference, cost and pay there; your stars and would go back', /Room 6 · Ref SV-2231 · NZ\$1,690\.00 · pay there You ★★★★☆, would go back/.test(await stayRow()), await stayRow());
  ok('the totals: When runs to check-out, 13 nights, and the cost of both', await ev(() => {
    const t = [...document.querySelectorAll('#trvTripBody .card .field')].map(x => x.innerText.replace(/\s+/g, ' ').trim());
    return t.includes('When 17 Jan – 1 Feb 2027') && t.includes('Nights 13')
      && t.includes('Cost £1,234.50 + NZ$1,690.00 Journeys £1,234.50 · places to stay NZ$1,690.00'); }),
    await ev(() => [...document.querySelectorAll('#trvTripBody .card .field')].map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' / ')));
  const dot = await ev(() => { const m = window.__map('trvMap'); const d = m && m.layers.find(x => x.kind === 'dot' && x.o.fillColor === TRV_STAY_COLOUR);
    return d ? { at: d.at, tip: d.tip, r: d.o.radius } : null; });
  ok('the trip’s map: a larger purple dot where you stay, named', !!dot && dot.at[0] === -38.6712 && dot.at[1] === 178.0231 && dot.tip === '🛏️ Seaview Motel' && dot.r === 8, JSON.stringify(dot));
  await shot('ml527-trip');

  console.log('\nA second stay, typed in and found on the map');
  await p.click('#trvAddStay'); await settle(300);
  await type('place', 'Harbourside Hotel'); await type('address', '1 Harbour Street, Auckland'); await settle(1500);
  f = await F();
  ok('the address is looked up on the map', f.lat === -36.844 && /^Found: Harbour Street/.test(await text('#trvStaySaid')) && f.tz === 'Pacific/Auckland',
    JSON.stringify([f.lat, await text('#trvStaySaid')]));
  ok('  not from Contacts, and Directions go to the spot', f.contact_id === null && await text('#trvStayFrom') === '+ Choose from Contacts'
    && await ev(() => $('trvStayCall').hidden && $('trvStayDir').href.endsWith('destination=-36.844%2C174.766')));
  await when('in_local', '2027-01-17T15:00'); await when('out_local', '2027-01-19T11:00');
  await type('cost', '420'); await ev(() => { $('trvStayForm').elements.currency.value = 'NZD'; });
  await p.click('[data-trvpaid="yes"]');
  await clearW();
  await p.click('#trvStaySave'); await settle(600);
  w = await writes();
  ok('saved with no review, as none was given', w.some(x => x.op === 'insert' && x.table === 'trip_stays' && x.rows[0].paid === true && x.rows[0].kind === 'hotel')
    && !w.some(x => x.table === 'trip_stay_reviews'), JSON.stringify(w.map(x => x.op + ' ' + x.table)));
  ok('the stays in order of check-in, the hotel first', await ev(() => [...document.querySelectorAll('[data-trvstay]')].map(x => x.querySelector('.t').textContent).join()) === 'Harbourside Hotel,Seaview Motel');
  ok('  "Where we’re staying 2", and Nights "15, in 2 places"', /Where we’re staying 2/.test(await words('#trvTripBody'))
    && await ev(() => [...document.querySelectorAll('#trvTripBody .field')].some(x => x.innerText.replace(/\s+/g, ' ').trim() === 'Nights 15, in 2 places')));
  ok('  "paid" on its row', /NZ\$420\.00 · paid/.test(await text('#trvStays')));

  console.log('\nEveryone’s own review');
  await ev(([id]) => { window.__trv.trip_stay_reviews.push({ id: 880, stay_id: id, user_id: 'sandra', stars: 3, words: 'A bit noisy at night', again: 'maybe', updated_at: '2027-02-02T09:00:00Z' }); }, [S1]);
  await reload(); await settle(200);
  ok('Sam’s review shows after yours on the row', /You ★★★★☆, would go back; Sam ★★★☆☆, might go back/.test(await stayRow()), await stayRow());
  await p.click(`[data-trvstay="${S1}"]`); await settle(300);
  f = await F();
  ok('opening it: "Change stay", with your stars, words and Yes as they were', await text('#trvStayTitle') === 'Change stay' && f.stars === 4 && f.again === 'yes'
    && f.words === 'Quiet and clean, two minutes from the beach' && await pressed('[data-trvpaid]') === 'Pay there');
  ok('  and Sam’s under Everyone else, which you can read but not change', /Everyone else Sam ★★★☆☆, might go back A bit noisy at night/.test(await text('#trvStayForm'))
    && await ev(() => !document.querySelector('.trvothers input,.trvothers textarea,.trvothers button')));
  ok('  "From Contacts: Seaview Motel" still', /^From Contacts: Seaview Motel/.test(await text('#trvStayFrom')));
  await clearW();
  await type('room', '7');
  await p.click('#trvStaySave'); await settle(500);
  w = await writes();
  ok('changing the room: that stay is updated, your review left alone', w.some(x => x.op === 'update' && x.table === 'trip_stays' && x.patch.room === '7'
    && String(x.where[0][1]) === String(S1)) && !w.some(x => x.table === 'trip_stay_reviews'), JSON.stringify(w));
  await p.click(`[data-trvstay="${S1}"]`); await settle(300);
  await p.click('[data-trvstar="4"]'); await type('words', ''); await p.click('[data-trvagain="yes"]');
  await clearW();
  await p.click('#trvStaySave'); await settle(500);
  w = await writes();
  const myRev = await ev(([id]) => (window.__trv.trip_stay_reviews.find(r => r.stay_id === id && r.user_id === 'me') || {}).id, [S1]);
  ok('taking your stars, words and Yes off takes your review off, not Sam’s', w.some(x => x.op === 'delete' && x.table === 'trip_stay_reviews')
    && !myRev && /Sam ★★★☆☆/.test(await stayRow()) && !/You/.test(await stayRow()), JSON.stringify(w));

  console.log('\nPutting it on the map with a pin');
  await p.click(`[data-trvstay="${S1}"]`); await settle(300);
  await p.click('#trvStayPin'); await settle(300);
  ok('Map opens the map picker: "Where it is", at the stay', /Where it is/.test(await words('.trvpinbox')) && await ev(() => { const m = window.__map('trvPinMap'); return m && m.center[0] === -38.6712; }));
  await ev(() => { const m = window.__map('trvPinMap'); m.zoom = 15; m.fire('click', { latlng: { lat: -38.68, lng: 178.03 } }); }); await settle(1400);
  await p.click('#trvPinUse'); await settle(200);
  f = await F();
  ok('  Use this place: that spot, the name left as it was', f.lat === -38.68 && f.lng === 178.03 && f.pinned && f.place === 'Seaview Motel'
    && await text('#trvStaySaid') === 'On the map where you put the pin.', JSON.stringify([f.lat, f.place]));
  await p.click('#trvStayCancel'); await settle(200);
  ok('Cancel: nothing written', await ev(() => $('trvStay').classList.contains('hidden')));

  console.log('\nThe Daily Log');
  const log = day => ev(d => { LOG_OWNER = null; const h = trvLogHtml(d); const x = document.createElement('div'); x.innerHTML = h;
    document.body.appendChild(x); const t = x.innerText.replace(/\s+/g, ' ').trim(); x.remove(); return t; }, day);
  let l = await log('2027-01-19');
  ok('the day you arrive: the flight, checking out of one and into the other', /^Travelling /i.test(l) && /London Heathrow → Auckland/.test(l)
    && /Staying at Harbourside Hotel Check out 11:00 · New Zealand at Christmas/.test(l) && /Staying at Seaview Motel, room 7 Check in 14:00 · New Zealand at Christmas/.test(l), l);
  l = await log('2027-01-25');
  ok('  a day in between: "Staying", night 7 of 13', l.toLowerCase() === 'staying 🛏️ staying at seaview motel, room 7 night 7 of 13 · new zealand at christmas ›', l);
  l = await log('2027-02-01');
  ok('  the last day: Check out 10:00', /Staying at Seaview Motel, room 7 Check out 10:00/.test(l), l);
  ok('  and nothing the day after, or on someone else’s log', await log('2027-02-02') === ''
    && await ev(() => { LOG_OWNER = 'sandra'; const h = trvLogHtml('2027-01-25'); LOG_OWNER = null; return h === ''; }));

  console.log('\nThe list of trips, and Places we’ve stayed');
  await ev(() => { trvBack(); }); await settle(200);
  ok('the trip’s line: its dates, the journey and the places to stay', /New Zealand at Christmas ✈️ 🛏️ 17 Jan – 1 Feb 2027 · 1 journey · 2 places to stay/.test(await text('#trvSoon')), await text('#trvSoon'));
  ok('stays still to come are not in Places we’ve stayed', !(await p.$('#trvStayed')));
  await ev(() => {
    window.__trv.trips.push({ id: 2, owner_id: 'me', name: 'Scotland by train', created_at: '2026-05-01T10:00:00Z' });
    window.__trv.trip_stays.push({ id: 900, trip_id: 2, created_by: 'me', kind: 'bnb', place: 'Glen View', address: 'Fort William', contact_id: null,
      in_local: '2026-06-02T15:00', out_local: '2026-06-05T10:00', starts_at: '2026-06-02T14:00:00Z', ends_at: '2026-06-05T09:00:00Z', tz: 'Europe/London', room: '2', item_id: null },
      { id: 901, trip_id: 2, created_by: 'me', kind: 'campsite', place: 'Loch Side Camping', address: 'Oban', contact_id: null,
      in_local: '2026-06-05T16:00', out_local: '2026-06-07T10:00', starts_at: '2026-06-05T15:00:00Z', ends_at: '2026-06-07T09:00:00Z', tz: 'Europe/London', item_id: null });
    window.__trv.trip_stay_reviews.push({ id: 881, stay_id: 900, user_id: 'me', stars: 5, again: 'yes', updated_at: '2026-06-06T09:00:00Z' });
  });
  await reload(); await settle(200);
  ok('"Places we’ve stayed 2", closed until tapped, the newest first', await words('#trvStayed summary') === 'Places we’ve stayed 2' && await ev(() => !$('trvStayed').open)
    && await ev(() => [...document.querySelectorAll('#trvStayedList .t')].map(x => x.textContent).join()) === 'Loch Side Camping,Glen View');
  await p.click('#trvStayed summary'); await settle(100);
  ok('  each with its dates and year, nights and trip, and the reviews', /Glen View Fort William Tue 2 Jun 2026 to Fri 5 Jun 2026 · 3 nights · Scotland by train Room 2 You ★★★★★, would go back/
    .test(await text('#trvStayedList')), await text('#trvStayedList'));
  await p.fill('#trvStayQ', 'oban'); await p.dispatchEvent('#trvStayQ', 'input'); await settle(100);
  ok('search: "oban" finds the campsite by its town', await ev(() => [...document.querySelectorAll('#trvStayedList .t')].map(x => x.textContent).join()) === 'Loch Side Camping');
  await p.fill('#trvStayQ', 'scotland glen'); await p.dispatchEvent('#trvStayQ', 'input'); await settle(100);
  ok('  every word must match, the trip’s name too', await ev(() => [...document.querySelectorAll('#trvStayedList .t')].map(x => x.textContent).join()) === 'Glen View');
  await p.fill('#trvStayQ', 'paris'); await p.dispatchEvent('#trvStayQ', 'input'); await settle(100);
  ok('  and says when none match', await text('#trvStayedList') === 'None of them match that.');
  await p.fill('#trvStayQ', 'glen'); await p.dispatchEvent('#trvStayQ', 'input'); await settle(100);
  await p.click('#trvStayedList [data-trvstayed="900"]'); await settle(400);
  ok('tapping one opens its trip and the stay', await ev(() => TRV_CUR) === 2 && await text('#trvStayTitle') === 'Change stay' && (await F()).place === 'Glen View');
  await p.click('#trvStayCancel'); await ev(() => trvBack()); await settle(200);
  ok('  and back on the list, it is still open with the search kept', await ev(() => $('trvStayed').open && $('trvStayQ').value === 'glen'));
  ok('All your journeys on a map has every stay as well', await ev(() => { const d = $('trvAllMap'); d.open = true; d.dispatchEvent(new Event('toggle'));
    const m = window.__map('trvMapAll'); return m.layers.filter(x => x.kind === 'dot' && x.o.fillColor === TRV_STAY_COLOUR).length; }) === 2);

  console.log('\nThe motel’s card in Contacts');
  await ev(async () => {
    window.__rpc = (name, a) => {
      if (name === 'linked_contacts') return { data: [30], error: null };
      if (name === 'contact_uses') return { data: a.cid === 30 ? { stays: 1 } : {}, error: null };
      return { data: null, error: { message: 'no ' + name } }; };
    ['travel', 'trvTrip'].forEach(id => $(id).classList.add('hidden'));
    await loadAll(); });
  await ev(() => openDetail(30)); await settle(700);
  ok('it says it is used in a stay', /Used in: 1 stay on a trip in Travel/.test(await text('#detUsed')), await text('#detUsed'));
  ok('  and when you stayed there', /Stayed here Tue 19 Jan 2027 to Mon 1 Feb 2027 · 13 nights · room 7 · coming up/.test(await text('#detStayed')), await text('#detStayed'));
  await p.click('#detStayed [data-detstay]'); await settle(400);
  ok('  tap it and its trip opens, on top of the card', await ev(() => TRV_CUR === 1 && !$('trvTrip').classList.contains('hidden') && !$('detail').classList.contains('hidden')));
  await ev(() => trvBack()); await settle(200);
  ok('  Back goes back to the card', await ev(() => !$('detail').classList.contains('hidden') && $('trvTrip').classList.contains('hidden')));
  await ev(() => { $('detail').classList.add('hidden'); window.__rpc = null; });

  console.log('\nDeleting');
  await ev(() => { window.__trv.trip_stays.find(s => s.id === 900).item_id = 777; });
  await reload(); await ev(() => trvOpen(2)); await settle(300);
  await p.click('[data-trvstay="900"]'); await settle(300);
  asked.length = 0; sayYes = false;
  await p.click('#trvDelStay'); await settle(200);
  ok('Delete this stay asks first, saying its Calendar entry and review go too', /Delete this stay at Glen View\?/.test(asked[0] || '')
    && /Its Calendar entry goes too\./.test(asked[0]) && /The review of it goes too\./.test(asked[0]) && /cannot be undone/.test(asked[0]), asked[0]);
  ok('  No: nothing deleted', await ev(() => window.__trv.trip_stays.some(s => s.id === 900)));
  sayYes = true; await clearW();
  await p.click('#trvDelStay'); await settle(500);
  w = await writes();
  ok('  Yes: deleted', w.some(x => x.op === 'delete' && x.table === 'trip_stays' && String(x.where[0][1]) === '900') && /Stay deleted/.test(await toasts())
    && /Where we’re staying 1/.test(await words('#trvTripBody')));
  asked.length = 0; sayYes = false;
  await ev(() => trvOpen(1)); await settle(300);
  await p.click('#trvTripBody details.logsec summary'); await p.click('#trvDelTrip'); await settle(200);
  ok('Delete this trip names its journey and places to stay', /Delete the trip "New Zealand at Christmas" and the 1 journey and 2 places to stay on it, with their Calendar entries\?/.test(asked[0] || ''), asked[0]);
  sayYes = true;
  ok('Who can see this trip says they can add places to stay too', /They can add journeys, places to stay and things to do and change them, and what is in your Calendar from the trip is in theirs too\./
    .test(await text('#trvTripBody')));

  console.log('\nHelp, and the backup');
  ok('Help says how', await ev(() => { openHelp('travel'); const h = $('helpBody').textContent.replace(/\s+/g, ' '); $('help').classList.add('hidden');
    return /Where we’re staying, under the journeys, holds each hotel, motel, B&B or anywhere else you stay\./.test(h)
      && /Places we’ve stayed, on the list of trips, has every stay on every trip/.test(h) && /Where you stay is a larger purple dot, /.test(h); }));
  ok('the backup takes the stays and the reviews', await ev(() => /'trip_stays',[\s\S]*from trip_stays t/.test(BACKUP_SQL_1)
    && /'trip_stay_reviews',[\s\S]*from trip_stay_reviews t/.test(BACKUP_SQL_1)));

  console.log('\nAt 320 wide');
  await p.setViewportSize({ width: 320, height: 700 });
  await ev(() => trvOpen(1)); await settle(200);
  await p.click(`[data-trvstay="${S1}"]`); await settle(300);
  ok('the form fits, the kinds wrapping onto more lines', await ev(() => { const b = $('trvStayBody');
    const k = [...document.querySelectorAll('[data-trvkind]')].map(x => x.getBoundingClientRect());
    return b.scrollWidth <= b.clientWidth + 1 && k.every(r => r.right <= 320) && new Set(k.map(r => Math.round(r.top))).size > 1; }));
  ok('  Room and Booking reference side by side, both usable', await ev(() => { const a = $('trvStayForm').elements.room.getBoundingClientRect(),
    c = $('trvStayForm').elements.booking_ref.getBoundingClientRect(); return Math.abs(a.top - c.top) < 2 && a.width >= 90 && c.width >= 90; }));
  await shot('ml527-320');
  await p.click('#trvStayCancel');

  console.log('\nNo errors');
  ok('no errors on the page', errors.length === 0, errors.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
