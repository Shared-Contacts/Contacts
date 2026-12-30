// 21 Dec 2026, version 2026.12.21.1, three of Barry's requests:
//   ML522  Diary: the month arrows worked the month out in world time. In New
//          Zealand summer time noon on the 1st is still the day before there,
//          so ▶ stayed on the same month from September to March and ◀
//          skipped one from November to April. The Daily Log's day picker
//          had the same slip; so did the month the Diary opens on, a bank
//          file's date written in words, and the date on a contacts file.
//   ML524  Time zones: a faint grid every 15 degrees, and the Equator, the
//          Tropics, the Arctic and Antarctic Circles, the Greenwich line and
//          the date line in their own colours, with a key under the map.
//   ML526  Travel: a row per person travelling, with their seat beside them
//          (most of it is in batch1210.test.js and batch1210b.test.js); here,
//          journeys saved before it read the right way round.
// Run in New Zealand time, as the phone was when it went wrong.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|nominatim/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  // 08:30 on Tue 1 Dec 2026 in Auckland is still 30 Nov in world time.
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Pacific/Auckland' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-11-30T19:30:00Z'));
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com|tile\.openstreetmap\.org|nominatim/, r => r.abort());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 200) => p.waitForTimeout(ms);
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });

  console.log('\nML522: the Diary\'s month arrows, on New Zealand time');
  ok('the page is on New Zealand summer time', await ev(() => new Date().getTimezoneOffset()) === -780);
  ok('the Diary opens on this month here (December), not world time\'s (November)', await ev(() => DIARY_MONTH) === '2026-12', await ev(() => DIARY_MONTH));
  await ev(() => { openDiary(); DIARY_VIEW = 'month'; DIARY_MONTH = '2026-08'; DIARY_DAY = null; renderDiary(); }); await settle(300);
  const label = () => ev(() => $('mPick').textContent.replace(/[▾\s]+$/, '').replace(/\s+/g, ' ').trim());
  const want = ['September 2026', 'October 2026', 'November 2026', 'December 2026', 'January 2027', 'February 2027',
    'March 2027', 'April 2027', 'May 2027'];
  const went = [];
  for (const w of want) { await p.click('[data-mshift="1"]'); await settle(120); went.push(await label()); }
  ok('▶ goes a month at a time from August 2026 to May 2027', went.join() === want.join(), went.join(' / '));
  const back = [];
  for (const w of want.slice(0, -1).reverse().concat('August 2026')) { await p.click('[data-mshift="-1"]'); await settle(120); back.push(await label()); }
  ok('◀ comes back a month at a time, none skipped', back.join() === want.slice(0, -1).reverse().concat('August 2026').join(), back.join(' / '));
  await ev(() => { DIARY_MONTH = '2026-12'; renderDiary(); }); await settle(150);
  await p.click('[data-mshift="1"]'); await settle(120);
  ok('December goes on to January of the next year', await ev(() => DIARY_MONTH) === '2027-01' && await label() === 'January 2027');
  await p.click('[data-mshift="-1"]'); await p.click('[data-mshift="-1"]'); await settle(150);
  ok('  and back past it to November', await ev(() => DIARY_MONTH) === '2026-11');
  ok('monthShift on its own: a year either way, and across years', await ev(() =>
    monthShift('2026-12', 1) === '2027-01' && monthShift('2027-01', -1) === '2026-12' && monthShift('2026-05', 12) === '2027-05'
    && monthShift('2026-05', -17) === '2024-12' && monthShift('2026-10', '1') === '2026-11'));
  await p.click('#mToday'); await settle(150);
  ok('Today still brings back this month, with today picked', await ev(() => DIARY_MONTH) === '2026-12' && await ev(() => DIARY_DAY) === '2026-12-01');

  console.log('\nThe Daily Log\'s day picker');
  await ev(() => { LOG_DATE = '2026-09-15'; openDayPick(); }); await settle(200);
  const pick = () => ev(() => document.querySelector('.daypick [data-pm="1"]').previousElementSibling.textContent.trim());
  const pw = [];
  for (let i = 0; i < 8; i++) { await p.click('.daypick [data-pm="1"]'); await settle(100); pw.push(await pick()); }
  ok('▶ goes a month at a time from September to May', pw.join() === want.slice(1).join(), pw.join(' / '));
  const pb = [];
  for (let i = 0; i < 8; i++) { await p.click('.daypick [data-pm="-1"]'); await settle(100); pb.push(await pick()); }
  ok('◀ comes back the same way', pb.join() === want.slice(0, -1).reverse().join(), pb.join(' / '));
  await ev(() => document.querySelectorAll('.daypick').forEach(x => x.remove()));

  console.log('\nOther dates worked out in world time');
  ok('a bank file\'s date written in words comes in on its own day', await ev(() =>
    parseDate('21 Dec 2026') === '2026-12-21' && parseDate('Dec 1, 2026') === '2026-12-01'), await ev(() => [parseDate('21 Dec 2026'), parseDate('Dec 1, 2026')].join()));
  ok('  dates in figures are as before', await ev(() => parseDate('01/12/2026') === '2026-12-01' && parseDate('2026-12-01') === '2026-12-01'));
  ok('nothing left that turns a moment into a day through world time', !/toISOString\(\)\.slice\(0,\s*(7|10)\)/.test(
    fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/rptUtc\(k\)\+n\*86400000\)\.toISOString\(\)\.slice\(0,10\)/, '')));

  console.log('\nML524: the lines on the Time zones map');
  // A stand-in map that keeps what is put on it (as batch1210c's), with lines.
  await ev(() => {
    const evs = o => Object.assign(o, { _h: {}, on(e, f) { (this._h[e] = this._h[e] || []).push(f); return this; }, off() { return this; },
      fire(e, d) { (this._h[e] || []).forEach(f => f(d || {})); return this; } });
    const sw = () => ({ on: false, enable() { this.on = true; }, disable() { this.on = false; } });
    let M = null;
    const xy = ll => { const a = Array.isArray(ll) ? ll : [ll.lat, ll.lng], el = M.el;
      return { x: (a[1] + 180) / 360 * el.clientWidth, y: (85 - a[0]) / 170 * el.clientHeight }; };
    const layer = (kind, extra) => evs(Object.assign({ kind, addTo(t) { (t.items || t.layers).push(this); return this; }, remove() {} }, extra));
    window.L = {
      map(id, o) { const el = $(id); const panes = {};
        M = evs({ id, el, o, layers: [], panes, setView(c, z) { this.center = c; this.zoom = z; return this; }, getZoom() { return this.zoom; },
          invalidateSize() { return this; }, remove() {}, setMinZoom() { return this; }, setMaxZoom() { return this; },
          getContainer() { return el; }, getPane(n) { return panes[n]; }, createPane(n) { return (panes[n] = document.createElement('div')); },
          latLngToContainerPoint: xy, dragging: sw(), touchZoom: sw(), doubleClickZoom: sw() });
        window.__cm = M; return M; },
      tileLayer: () => layer('tiles', {}),
      imageOverlay: (url) => layer('night', { url, setUrl(u) { this.url = u; return this; } }),
      polyline: (pts, o) => layer('line', { pts, o }),
      layerGroup: () => layer('group', { items: [], clearLayers() { this.items = []; return this; } }),
      circleMarker: (at, o) => layer('dot', { at, o, tip: null, tipO: null,
        bindTooltip(t, o) { this.tip = t; this.tipO = o; return this; }, unbindTooltip() { this.tip = null; return this; },
        getTooltip() { return { getElement() { return null; } }; } }) };
  });
  await ev(() => { MY_PROFILE.clocks = [{ name: 'Auckland', lat: -36.8485, lng: 174.7633, tz: 'Pacific/Auckland' }]; openClocks(); });
  await settle(500);
  const map = await ev(() => { const M = window.__cm, L0 = M.layers;
    const lines = L0.find(x => x.kind === 'group' && x.items.length && x.items.every(i => i.kind === 'line'));
    const dots = L0.find(x => x.kind === 'group' && !x.items.some(i => i.kind === 'line'));
    const at = k => L0.findIndex(x => x === k);
    return { n: lines ? lines.items.length : 0, order: lines && dots ? [at(L0.find(x => x.kind === 'night')), at(lines), at(dots)] : null,
      all: lines ? lines.items.map(l => ({ pts: l.pts, c: l.o.color, w: l.o.weight, op: l.o.opacity, i: l.o.interactive })) : [] }; });
  const flat = x => x.pts[0][0] === x.pts[1][0], lat = x => x.pts[0][0], lng = x => x.pts[0][1];
  const of = (fn, c) => map.all.filter(x => fn(x) && x.c === c);
  ok('40 lines: 32 faint every 15 degrees, and 8 named ones', map.n === 40 && map.all.filter(x => x.c === '#3C3C3C').length === 32, map.n);
  ok('  the faint ones: every 15 degrees each way, none on 0', (() => { const f = map.all.filter(x => x.c === '#3C3C3C');
    const la = f.filter(flat).map(lat).sort((a, b) => a - b), ln = f.filter(x => !flat(x)).map(lng).sort((a, b) => a - b);
    return la.length === 10 && la[0] === -75 && la[9] === 75 && !la.includes(0) && la.every(a => a % 15 === 0)
      && ln.length === 22 && ln[0] === -165 && ln[21] === 165 && !ln.includes(0) && ln.every(a => a % 15 === 0)
      && f.every(x => x.op < 0.5 && x.w <= 0.5); })());
  ok('the Equator in red', of(flat, '#C0392B').map(lat).join() === '0');
  ok('the Tropics of Cancer and Capricorn in gold, at 23.44 degrees', of(flat, '#D4A017').map(lat).join() === '23.44,-23.44');
  ok('the Arctic and Antarctic Circles in blue, at 66.56 degrees', of(flat, '#2471A3').map(lat).join() === '66.56,-66.56');
  ok('the Greenwich line in green, at 0', of(x => !flat(x), '#1E8449').map(lng).join() === '0');
  ok('the date line in purple, thicker, at both edges', of(x => !flat(x), '#8E44AD').map(lng).join() === '-180,180' && of(x => !flat(x), '#8E44AD').every(x => x.w >= 2));
  ok('each line runs right across the map, edge to edge or pole to pole', map.all.every(x => flat(x)
    ? x.pts[0][1] === -180 && x.pts[1][1] === 180 : x.pts[0][0] < -85 && x.pts[1][0] > 85));
  ok('  and none can be tapped, so the map and the places still can', map.all.every(x => x.i === false));
  ok('the lines are over the night shading and under the places', map.order && map.order[0] < map.order[1] && map.order[1] < map.order[2], JSON.stringify(map.order));
  const key = await ev(() => [...document.querySelectorAll('.clkkey li')].map(li => [li.textContent.trim(), (li.querySelector('i').getAttribute('style') || '')]));
  ok('a key under the map names each one, in its colour', key.length === 6 && /Equator/.test(key[0][0]) && /#C0392B/i.test(key[0][1])
    && /Tropics of Cancer and Capricorn/.test(key[1][0]) && /Arctic and Antarctic Circles/.test(key[2][0]) && /Greenwich, 0°/.test(key[3][0])
    && /Date line, about 180° \(the edges\)/.test(key[4][0]) && /Every 15° \(an hour of time apart\)/.test(key[5][0]), JSON.stringify(key));
  for (const w of [320, 412]) {
    await p.setViewportSize({ width: w, height: 800 }); await settle(150);
    const k = await ev(() => { const u = document.querySelector('.clkkey'), r = u.getBoundingClientRect();
      return { scroll: $('clkBody').scrollWidth - $('clkBody').clientWidth, right: r.right, h: Math.round(r.height),
        one: [...u.querySelectorAll('li')].every(li => li.getBoundingClientRect().height < 24) }; });
    ok(`  at ${w} wide the key fits, each entry on one line`, k.scroll <= 0 && k.right <= w && k.one && k.h < 140, JSON.stringify(k));
  }
  await p.setViewportSize({ width: 390, height: 844 });
  ok('with a map that cannot draw lines, the places still show', await ev(() => { const keep = L.polyline; delete L.polyline;
    try { renderClocks(); const M = window.__cm, g = M.layers.filter(x => x.kind === 'group');
      return g.length === 1 && g[0].items.some(i => i.kind === 'dot'); } finally { L.polyline = keep; renderClocks(); } }));
  ok('the help says what the lines are', await ev(() => { openHelp('clocks'); const h = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground();
    return /the Equator in red, the Tropics of Cancer and Capricorn in gold, the Arctic and Antarctic Circles in blue, the Greenwich line \(0°\) in green/.test(h)
      && /date line in purple/.test(h) && /each 15° across is an hour of time/.test(h); }));
  await ev(() => clkStop());

  console.log('\nML526: journeys saved before it, read the right way round');
  const said = l => ev(l => trvWho(l).replace(/\s+/g, ' '), l);
  const rows = l => ev(l => trvPaxOf(l).map(x => x.name + '|' + x.seat).join(', '), l);
  ok('"40C & 40D" with two names: a seat each', await rows({ who: 'Alex Smith, Sam Jones', people: 2, seats: '40C & 40D' })
    === 'Alex Smith|40C, Sam Jones|40D' && await said({ who: 'Alex Smith, Sam Jones', people: 2, seats: '40C & 40D' })
    === '2 people: Alex Smith 40C, Sam Jones 40D');
  ok('"40C 40D", "40C/40D" and "40C and 40D" the same', (await rows({ who: 'A, B', seats: '40C 40D' })) === 'A|40C, B|40D'
    && (await rows({ who: 'A, B', seats: '40C/40D' })) === 'A|40C, B|40D' && (await rows({ who: 'A, B', seats: '40C and 40D' })) === 'A|40C, B|40D');
  ok('one person: all of it is their seat, commas and all', await rows({ who: 'Alex', seats: 'Coach C, seat 23' }) === 'Alex|Coach C, seat 23');
  ok('seats and a number, no names: "Seats 32A, 32B · 3 people"', await said({ people: 3, seats: '32A, 32B' }) === 'Seats 32A, 32B · 3 people', await said({ people: 3, seats: '32A, 32B' }));
  ok('  just seats: "Seats 32A, 32B"; just a number: "4 people"; one seat: "Seat 1A"', await said({ seats: '32A, 32B' }) === 'Seats 32A, 32B'
    && await said({ people: 4 }) === '4 people' && await said({ seats: '1A' }) === 'Seat 1A');
  ok('more people than names: the rest are rows with no name', await rows({ who: 'Alex', people: 3 }) === 'Alex|, |, |'
    && await said({ who: 'Alex', people: 3 }) === '3 people: Alex');
  ok('nothing at all: nothing said', await said({}) === '' && await rows({}) === '');
  ok('saving: named first, a dash for a missing seat before one that is there, none after the last', await ev(() => JSON.stringify(trvPaxSave([
    { name: '', seat: '9F' }, { name: 'Alex', seat: '' }, { name: ' Sam,  Jones ', seat: '1A' }, { name: 'Jo', seat: '' }]))) ===
    JSON.stringify({ people: 4, who: 'Alex, Sam Jones, Jo', seats: '-, 1A, -, 9F' }));
  ok('  and read back as it was', await rows({ people: 4, who: 'Alex, Sam Jones, Jo', seats: '-, 1A, -, 9F' }) === 'Alex|, Sam Jones|1A, Jo|, |9F');
  ok('  nobody: all three empty', await ev(() => JSON.stringify(trvPaxSave([])) === JSON.stringify({ people: null, who: null, seats: null })));

  console.log('\nThe version');
  const vj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8'));
  // The page has moved on since (2026.12.21.2, somewhere to stay), so find 2026.12.21.1 in the history.
  const V = vj.history.find(h => h.version === '2026.12.21.1') || { changes: [] };
  ok('2026.12.21.1 is in version.json, after the newest', V.version === '2026.12.21.1' && vj.history[0].version === vj.version
    && await ev(() => APP_VERSION) === vj.version);
  ok('  three lines for What’s new, one for each change', V.changes.length === 3 && /^Diary:/.test(V.changes[0]) && /^Time zones:/.test(V.changes[1])
    && /^Travel:/.test(V.changes[2]));

  console.log('\nErrors: ' + (errors.length ? '\n  ' + errors.join('\n  ') : 'none'));
  if (errors.length) fail++;
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
