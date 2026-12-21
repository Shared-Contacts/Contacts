// 10 Dec 2026 (version 2026.12.10.1), two of Barry's requests:
//   ML501  Cargo: on Check a word, Close at the top right, beside the title,
//          so a long list of words can never push it out of reach.
//   ML502  Travel: boxes on each journey for the seats, how many people are
//          travelling and who they are; on the journey and (step 79, tested
//          in step79.test.js) in its Calendar entry. Before step 79 is run,
//          a journey with them left empty still saves.
//          Since ML526 (2026.12.21.1) a row per person with their seat,
//          still saved in the same three columns.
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

  // ---------- ML501, on its own page with the games' stand-in ----------
  const c = await b.newPage({ viewport: { width: 390, height: 700 } });
  c.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  c.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  c.on('dialog', d => d.accept());
  await c.emulateMedia({ reducedMotion: 'reduce' });
  await c.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com/, r => r.abort());
  await c.goto('file://' + path.join(__dirname, 'boot.html'));
  await c.waitForTimeout(900);
  if (await c.$('#noticeX')) { await c.click('#noticeX'); await c.waitForTimeout(300); }
  const cv = (f, a) => c.evaluate(f, a);
  const cbox = sel => cv(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; }, sel);
  await cv(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });
  await c.addScriptTag({ path: path.join(__dirname, 'lkfake.js') });
  await cv(() => window.__lkFake());
  const FULL = await cv(() => window.__cgFullBag);
  let rest = FULL; for (const l of 'BOATERSCANALSE') rest = rest.replace(l, '');
  const G = await cv(b => { window.__cgBag = b; return window.__rpc('new_cargo', { players: ['me', 'sandra'], first_seat: 0 }).data; },
    'BOATERSCANALSE' + rest.split('').sort().join(''));
  await cv(async id => { await lkReload(); cgOpen(id); }, G); await c.waitForTimeout(600);
  // A long list: 80 words starting ZA.
  await cv(() => { const w = new Set(['za']); for (let i = 0; i < 80; i++) w.add('za' + 'abcdefghijklmnopqrstuvwxyz'[i % 26] + 'abcdefghij'[Math.floor(i / 26)] + 'ing'); CG_WORDS = w; });

  console.log('\nML501: Check a word, Close at the top right');
  await c.click('#cgCheck'); await c.waitForTimeout(200);
  await c.fill('#cgCkIn', 'za'); await c.waitForTimeout(150);
  if (process.env.SHOTS) await c.screenshot({ path: path.join(process.env.SHOTS, 'a-check.png') });
  const shut = await cbox('#cgCkShut'), title = await cbox('.cgckhead p'), inp = await cbox('#cgCkIn'), inner = await cbox('.cgcheck .lkaskin');
  ok('Close is beside the title, at the top right of the box', !!shut && !!title && shut.left > title.right && Math.abs(inner.right - shut.right) <= 24
    && shut.bottom <= inp.top && Math.abs((shut.top + shut.bottom) / 2 - (title.top + title.bottom) / 2) <= 6, JSON.stringify({ shut, title, inp, inner }));
  ok('  above the typing box, nothing under the list of words', await cv(() => !document.querySelector('.cgcheck .lkaskbtns')));
  ok('  in view with a long list of words', shut.top >= 0 && shut.bottom <= 700 && /and \d+ more/.test(await cv(() => $('cgCkOut').innerText)), JSON.stringify(shut));
  ok('  big enough to tap', shut.bottom - shut.top >= 44 && shut.right - shut.left >= 60, JSON.stringify(shut));
  await cv(() => { const o = document.querySelector('.cgcheck .lkaskin'); o.scrollTop = o.scrollHeight; }); await c.waitForTimeout(100);
  ok('  the list still scrolls inside the box', await cv(() => { const o = document.querySelector('.cgcheck .lkaskin'); return o.scrollHeight >= o.clientHeight; }));
  await cv(() => { const o = document.querySelector('.cgcheck .lkaskin'); o.scrollTop = 0; });
  await c.click('#cgCkShut'); await c.waitForTimeout(100);
  ok('Close puts it away', !(await cv(() => !!document.querySelector('.cgcheck'))));
  await c.click('#cgCheck'); await c.waitForTimeout(200);
  await c.mouse.click(8, 690); await c.waitForTimeout(100);
  ok('tapping outside the box still puts it away', !(await cv(() => !!document.querySelector('.cgcheck'))));
  for (const w of [320, 412]) {
    await c.setViewportSize({ width: w, height: 700 }); await c.click('#cgCheck'); await c.waitForTimeout(200);
    const s2 = await cbox('#cgCkShut'), t2 = await cbox('.cgckhead p');
    ok(`  at ${w} wide: the title and Close on one line, inside the screen`, Math.abs(s2.top - t2.top) < 30 && s2.right <= w, JSON.stringify({ s2, t2 }));
    await c.click('#cgCkShut'); await c.waitForTimeout(100);
  }
  await c.close();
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


  console.log('\nML502: Travel, the seats and who is travelling (a row per person since ML526, 2026.12.21.1)');
  // Before step 79, the database knows nothing of the three new boxes.
  await ev(() => { const from = sb.from, has = x => x && ['seats', 'people', 'who'].some(k => k in x);
    const E = { code: 'PGRST204', message: "Could not find the 'seats' column of 'trip_legs' in the schema cache" };
    const no = () => ({ eq() { return this; }, select() { return this; }, single() { return Promise.resolve({ data: null, error: E }); },
      then: (f, r) => Promise.resolve({ data: null, error: E }).then(f, r) });
    sb.from = t => { const a = from(t); if (t !== 'trip_legs') return a;
      const ins = a.insert, upd = a.update;
      a.insert = r => window.__no79 && [].concat(r).some(has) ? no() : ins(r);
      a.update = x => window.__no79 && has(x) ? no() : upd(x);
      return a; }; });
  const pax = () => ev(() => [...document.querySelectorAll('#trvPax .trvpax')].map(r =>
    r.querySelector('[data-paxname]').value + '|' + r.querySelector('[data-paxseat]').value).join(', '));
  const addPerson = async (name, seat) => { await p.click('#trvPaxAdd'); await settle(100);
    const i = await ev(() => document.querySelectorAll('#trvPax .trvpax').length - 1);
    if (name) await p.fill(`[data-paxname="${i}"]`, name);
    if (seat) await p.fill(`[data-paxseat="${i}"]`, seat); };
  const dropAll = async () => { while (await ev(() => !!document.querySelector('[data-paxdrop]'))) { await p.click('[data-paxdrop="0"]'); await settle(60); } };
  await ev(() => openTravel()); await settle(300);
  answer = 'New Zealand at Christmas';
  await p.click('#trvAdd'); await settle(600);
  ok('a journey has Who is travelling and Seat, under the flight', await ev(() => {
    const f = $('trvForm'), s = f.elements.service, h = document.querySelector('.trvpaxhd');
    return !!h && /Who is travelling/.test(h.textContent) && /Seat/.test(h.textContent) && s.compareDocumentPosition(h) & 4
      && !f.elements.seats && !f.elements.people && !f.elements.who; }));
  ok('  nobody on it to start with', await pax() === '' && await text('#trvPaxN') === 'Nobody added yet.', await text('#trvPaxN'));
  await type('from_place', 'London Heathrow'); await settle(1500);
  await type('to_place', 'Auckland'); await settle(1500);
  await when('dep_local', '2027-12-17T21:30'); await when('arr_local', '2027-12-19T06:10');
  await type('service', 'NZ1, Air New Zealand');
  await addPerson('Alex', '32A'); await addPerson('Sam', '32B');
  ok('two rows, each with a name and a seat; the count says 2 people', await pax() === 'Alex|32A, Sam|32B' && await text('#trvPaxN') === '2 people',
    JSON.stringify([await pax(), await text('#trvPaxN')]));
  await addPerson('', ''); await settle(100);
  ok('  a third row counts 3', await text('#trvPaxN') === '3 people');
  await p.click('[data-paxdrop="2"]'); await settle(100);
  ok('  and × takes it off again', await pax() === 'Alex|32A, Sam|32B' && await text('#trvPaxN') === '2 people', await pax());
  if (process.env.SHOTS) { await ev(() => $('trvForm').elements.service.scrollIntoView()); await p.screenshot({ path: path.join(process.env.SHOTS, 'b-form.png') }); }
  await p.click('#trvLegSave'); await settle(900);
  if (process.env.SHOTS) { await clearToasts(); await ev(() => $('trvLegs').scrollIntoView()); await p.screenshot({ path: path.join(process.env.SHOTS, 'c-trip.png') }); }
  let s = await store(), L1 = s.trip_legs[0] || {};
  ok('saved as before: the seats in the same order as the names, 2 people', L1.seats === '32A, 32B' && L1.people === 2 && L1.who === 'Alex, Sam', JSON.stringify(L1));
  const row1 = await text('#trvLegs [data-trvleg]');
  ok('  on the journey: "2 people: Alex 32A, Sam 32B"', /NZ1, Air New Zealand · 2 people: Alex 32A, Sam 32B/.test(row1) && !/Seats/.test(row1), row1);
  await p.click('#trvAddLeg'); await settle(500);
  ok('the next journey: the same people, their seats left to fill in', await pax() === 'Alex|, Sam|', await pax());
  await type('to_place', 'Gisborne'); await settle(1500);
  await p.click('[data-paxdrop="1"]'); await settle(100);
  await p.click('#trvLegSave'); await settle(900);
  s = await store();
  ok('  one name, no seat: "1 person: Alex"', s.trip_legs[1] && s.trip_legs[1].people === 1 && s.trip_legs[1].who === 'Alex'
    && /1 person: Alex/.test(await text(`[data-trvleg="${s.trip_legs[1].id}"]`)), await text(`[data-trvleg="${s.trip_legs[1] && s.trip_legs[1].id}"]`));
  await p.click(`[data-trvleg="${L1.id}"]`); await settle(400);
  ok('a journey opened again has each person with their seat', await pax() === 'Alex|32A, Sam|32B', await pax());
  await p.click('#trvWayBack'); await settle(400);
  ok('Add the way back: the same people, the seats left to fill in', await pax() === 'Alex|, Sam|', await pax());
  await ev(() => trvShutLeg());
  await p.click(`[data-trvleg="${L1.id}"]`); await settle(400);
  await p.fill('[data-paxseat="0"]', '');
  await p.click('#trvLegSave'); await settle(900);
  s = await store(); L1 = s.trip_legs.find(l => l.id === L1.id);
  ok('the first person with no seat: a dash keeps the second seat with the second name', L1.seats === '-, 32B' && L1.who === 'Alex, Sam', JSON.stringify(L1));
  ok('  on the journey: "2 people: Alex, Sam 32B"', /2 people: Alex, Sam 32B/.test(await text(`[data-trvleg="${L1.id}"]`)), await text(`[data-trvleg="${L1.id}"]`));
  await p.click(`[data-trvleg="${L1.id}"]`); await settle(400);
  ok('  and opened again, still in the right places', await pax() === 'Alex|, Sam|32B', await pax());
  await p.fill('[data-paxname="0"]', '');
  await p.fill('[data-paxseat="0"]', '40C');
  await p.click('#trvLegSave'); await settle(900);
  s = await store(); L1 = s.trip_legs.find(l => l.id === L1.id);
  ok('someone with a seat and no name goes after the named, so the seats still line up', L1.who === 'Sam' && L1.seats === '32B, 40C' && L1.people === 2, JSON.stringify(L1));
  await p.click(`[data-trvleg="${L1.id}"]`); await settle(400);
  await dropAll();
  await p.click('#trvLegSave'); await settle(900);
  s = await store(); L1 = s.trip_legs.find(l => l.id === L1.id);
  ok('everyone taken off: saved as empty', L1.seats === null && L1.people === null && L1.who === null, JSON.stringify(L1));
  ok('  and gone from the journey', !/Seat|person|people/.test(await text(`[data-trvleg="${L1.id}"]`)), await text(`[data-trvleg="${L1.id}"]`));

  console.log('\nBefore step 79 is run');
  await ev(() => { window.__no79 = true; });
  await p.click('#trvAddLeg'); await settle(500);
  await dropAll(); await type('to_place', 'Auckland'); await settle(1500);
  await clearToasts();
  await p.click('#trvLegSave'); await settle(900);
  s = await store();
  ok('a journey with nobody on it still saves', s.trip_legs.length === 3 && !('seats' in s.trip_legs[2]) && /Saved/.test(await toasts()), await toasts());
  await p.click('#trvAddLeg'); await settle(500);
  await type('to_place', 'Auckland'); await settle(1500); await addPerson('', '1A'); await clearToasts();
  await p.click('#trvLegSave'); await settle(900);
  ok('  one with a seat says step 79 is needed, and keeps what was typed', /Seats and who is travelling need the step 79 file run in Supabase first/.test(await toasts())
    && (await store()).trip_legs.length === 3 && await top() === 'trvLeg' && await pax() === '|1A', await toasts());
  await ev(() => { window.__no79 = false; trvShutLeg(); });

  console.log('\nOn a phone, the help and the version');
  await p.click('#trvAddLeg'); await settle(500);
  await addPerson('Alexandra Fitzgerald-Montgomery', '32A');
  for (const w of [320, 360, 412]) {
    await p.setViewportSize({ width: w, height: 760 }); await settle(200);
    const f = await ev(() => { const r = document.querySelector('#trvPax .trvpax:last-child'), n = r.querySelector('[data-paxname]').getBoundingClientRect(),
      st = r.querySelector('[data-paxseat]').getBoundingClientRect(), x = r.querySelector('[data-paxdrop]').getBoundingClientRect(),
      hd = document.querySelector('.trvpaxhd span:last-child').getBoundingClientRect();
      return { scroll: $('trvLegBody').scrollWidth - $('trvLegBody').clientWidth, line: Math.abs(n.top - st.top) < 4 && Math.abs(st.top - x.top) < 8,
        order: n.right <= st.left && st.right <= x.left, name: Math.round(n.width), seat: Math.round(st.width), x: Math.round(x.width),
        head: Math.abs(hd.left - st.left) < 4 }; });
    ok(`  at ${w} wide: name, seat and × on one line, the Seat heading over the seat, nothing off the side`,
      f.scroll <= 0 && f.line && f.order && f.name >= 110 && f.seat >= 70 && f.x >= 36 && f.head, JSON.stringify(f));
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await ev(() => trvShutLeg());
  ok('the help says so', await ev(() => { openHelp('travel'); const h = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground();
    return /each person travelling on a line of their own, with their seat beside them/.test(h) && /Add someone else/.test(h)
      && /with the same people \(their seats left to fill in\)/.test(h) && /show on the journey and in its Calendar entry/.test(h); }));
  const vj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8'));
  const V = vj.history.find(h => h.version === '2026.12.10.1');
  ok('2026.12.10.1 is in version.json, and the page is the newest', !!V && await ev(() => APP_VERSION) === vj.version && vj.history[0].version === vj.version);
  ok('  three lines for What’s new, each short enough', V && V.changes.length === 3 && V.changes.every(x => x.length > 10 && x.length < 160));

  console.log('\nErrors: ' + (errors.length ? '\n  ' + errors.join('\n  ') : 'none'));
  if (errors.length) fail++;
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
