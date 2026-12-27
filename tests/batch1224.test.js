// 24 Dec 2026: ML525, the Exercise tile (step 83). Before step 83 it says so
// and everything else works. Then: adding by hand, the totals for the week,
// month and year, Walks, Rides and Other, changing one without losing its
// exact figures, deleting; the Daily Log's card, on your own log and on one
// shared with you; and bringing in the file Strava gives you: the local day
// and time where each was, the exact one of two columns with the same name,
// what is already here, ones added by hand already, broken files and the
// wrong ones, 1,200 at once, and losing the signal half way.
// The exercise table is a little store that keeps what is written to it. The
// zips are made here, the way Strava's are described. The page runs on
// London time on 24 Dec 2026. The people and places are pretend ones.
const { chromium } = require('playwright');
const path = require('path'), zlib = require('zlib');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e !== '' ? '  <- ' + (typeof e === 'string' ? e : JSON.stringify(e)) : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;

/* ---------- A zip, made by hand ---------- */
const CRC = (() => { const t = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  return b => { let c = 0xFFFFFFFF; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
// Sizes are left blank at the start of each part, as many zips do.
function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, body, stored] of files) {
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(body), data = stored ? raw : zlib.deflateRawSync(raw), nm = Buffer.from(name), how = stored ? 0 : 8;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 6); h.writeUInt16LE(how, 8); h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(4, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(how, 10); c.writeUInt32LE(CRC(raw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, nm, Buffer.alloc(4), data); list.push(c, nm); at += 34 + nm.length + data.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
const HEAD = 'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed,Average Speed,Elevation Gain,Elevation Loss,Calories';
const q = s => /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
const line = a => [a.id, a.when, a.name, a.kind, a.about || '', a.gone, a.m == null ? '' : (a.m / 1000).toFixed(2), '', '', 'false', a.private || '', '', a.file || '', '', '', a.gone + '.0', a.moving + '.0', a.m == null ? '' : a.m, '3.1', '1.2', a.up ?? '', '', ''].map(x => q(String(x))).join(',');
const gpx = (la, ln) => `<?xml version="1.0" encoding="UTF-8"?>\n<gpx creator="StravaGPX" version="1.1"><metadata><time>2026-12-21T19:10:32Z</time></metadata><trk><name>x</name><trkseg>\n<trkpt lat="${la}" lon="${ln}"><ele>3</ele></trkpt>\n` + `<trkpt lat="10.0" lon="10.0"></trkpt>\n`.repeat(4000) + '</trkseg></trk></gpx>';
const tcx = (la, ln) => `<?xml version="1.0"?><TrainingCenterDatabase><Position>\n <LatitudeDegrees>${la}</LatitudeDegrees>\n <LongitudeDegrees>${ln}</LongitudeDegrees></Position></TrainingCenterDatabase>`;
const ACTS = [
  { id: 9001, when: 'Dec 21, 2026, 7:10:32 PM', name: 'Morning Walk', kind: 'Walk', gone: 4500, moving: 4320, m: 5500.4, up: 55, file: 'activities/1.gpx', private: 'keep this private' },
  { id: 9002, when: 'Jun 3, 2026, 7:05:00 AM', name: 'Out, and "back"', kind: 'Ride', about: 'Lovely <b>day</b>\nand dry', gone: 3300, moving: 3120, m: 13036, up: 20, file: 'activities/2.gpx.gz' },
  { id: 9003, when: 'Dec 22, 2026, 4:00:00 AM', name: 'Pool', kind: 'Swim', gone: 1800, moving: 1500, m: 800 },
  { id: 9004, when: 'Jan 14, 2026, 10:00:00 AM', name: 'Along the ridge', kind: 'Hike', gone: 9000, moving: 8000, m: 9656.1, up: 300, file: 'activities/4.fit.gz' },
  { id: 9005, when: '5 Feb 2026, 23:40:05', name: 'Late one', kind: 'Walk', gone: 600, moving: 600, m: 1609.344, file: 'activities/5.tcx.gz' },
];
const list = acts => HEAD + '\n' + acts.map(line).join('\n') + '\n';
const strava = (acts, extra = []) => zip([['media/photo.jpg', Buffer.alloc(300000, 7), true], ['activities/1.gpx', gpx(-38.66, 178.02)], ['activities/2.gpx.gz', zlib.gzipSync(gpx(52.19, -2.22)), true],
  ['activities/4.fit.gz', zlib.gzipSync('not one this reads')], ['activities/5.tcx.gz', zlib.gzipSync(tcx(48.85, 2.35))], ['profile.csv', 'a,b\n1,2\n'], ...extra, ['activities.csv', list(acts)]]);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-24T10:00:00Z'));   // a Thursday, whenever it is run
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let sayYes = true; const asked = [], sent = [];
  p.on('dialog', d => { asked.push(d.message()); return sayYes ? d.accept() : d.dismiss(); });
  p.on('request', r => { if (/^https?:/.test(r.url())) sent.push(r.method() + ' ' + r.url()); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com|openstreetmap\.org|cyclosm|canalrivertrust|arcgis/, r => r.abort());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a), settle = (ms = 250) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const shut = id => ev(x => $(x).classList.contains('hidden'), id);
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
  const store = () => ev(() => JSON.parse(JSON.stringify(window.__ex.rows)));
  const wide = () => ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1
    && [...document.querySelectorAll('.sheet:not(.hidden) .sheetbody')].every(e => e.scrollWidth <= e.clientWidth + 1));
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply();
    [USERS, window.__rows.profiles].forEach(l => { const u = l.find(x => x.id === 'sandra'); if (u) u.display_name = 'Sam'; }); });

  // The exercise table, with its one rule: a person and Strava's number, once.
  await ev(() => {
    const real = sb.from.bind(sb), E = window.__ex = { rows: [], nid: 100, fail: null, asked: [], most: 0 };
    sb.from = table => {
      if (table !== 'exercise') return real(table);
      const where = []; let op = 'select', body = null, opt = null, from = 0, to = 1e9;
      let cols = '*';
      const match = r => where.every(([c, v]) => String(r[c]) === String(v));
      const run = () => {
        const f = E.fail && E.fail(op, body); if (f) return { data: null, error: f };
        if (op === 'select') { E.asked.push(Object.fromEntries(where)); const out = E.rows.filter(match).sort((a, b) => a.id - b.id).slice(from, Math.min(to + 1, from + 1000));
          return { data: JSON.parse(JSON.stringify(cols === '*' ? out : out.map(r => Object.fromEntries(cols.split(',').map(c => [c, r[c]]))))), error: null }; }
        if (op === 'delete') { E.rows = E.rows.filter(r => !match(r)); return { data: null, error: null }; }
        if (op === 'update') { E.rows.filter(match).forEach(r => Object.assign(r, body)); return { data: null, error: null }; }
        E.most = Math.max(E.most, body.length);
        for (const r of body) {
          const twin = r.strava_id != null && E.rows.some(x => x.owner_id === r.owner_id && x.strava_id === r.strava_id);
          if (twin && !(op === 'upsert' && opt && opt.ignoreDuplicates && opt.onConflict === 'owner_id,strava_id')) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          if (!twin) E.rows.push(Object.assign({ id: E.nid++, source: 'hand', strava_id: null, name: null, start_time: null, tz: null, starts_at: null, distance_m: null, moving_s: null,
            elapsed_s: null, climb_m: null, notes: null, created_at: new Date().toISOString() }, r));
        }
        return { data: null, error: null };
      };
      const api = { select: c => (cols = c || '*', api), order: () => api, eq: (c, v) => (where.push([c, v]), api), range: (a, z) => (from = a, to = z, api),
        insert: r => (op = 'insert', body = [].concat(r), api), upsert: (r, o) => (op = 'upsert', body = [].concat(r), opt = o, api),
        update: r => (op = 'update', body = r, api), delete: () => (op = 'delete', api), then: (f, r) => Promise.resolve(run()).then(f, r) };
      return api;
    };
  });
  const notset = () => ev(() => { window.__ex.fail = () => ({ code: 'PGRST205', message: "Could not find the table 'public.exercise' in the schema cache" }); });

  console.log('\nBefore step 83');
  ok('a tile, on everyone’s home screen', await ev(() => TILE_DEFAULTS.includes('exercise') && TILES.some(t => t.dest === 'exercise' && t.label === 'Exercise')));
  await notset(); await ev(() => openExercise()); await settle();
  ok('it says the step 83 file needs running', /Run the step 83 file in Supabase/.test(await text('#exBody')));
  await p.click('#exAdd'); await settle(150); ok('  and so does +', /step 83 file/.test(await toasts()) && await shut('exEd')); await clearToasts();
  await ev(() => AREA_SHUT.exercise());
  await ev(() => openLog()); await settle(400);
  ok('the Daily Log is as it was', await text('#logBody') !== '' && !/Exercise/.test(await text('#logBody')));
  await ev(() => AREA_SHUT.log());
  ok('with no signal it says so, in red, not an empty list', await ev(async () => { window.__ex.fail = () => ({ message: 'offline' }); const c = console.error; console.error = () => {};
    await openExercise(); console.error = c; const d = document.querySelector('#exBody dd'); return /Could not load your exercise just now. Nothing has been lost/.test(d.textContent) && /red/.test(d.getAttribute('style')); }));

  console.log('\nAdding by hand');
  await ev(() => { window.__ex.fail = null; }); await ev(() => openExercise()); await settle();
  ok('empty: how to add one', /^Nothing here yet\. Tap the round \+ to add a walk, a ride or anything else you do\.$/.test(await text('#exBody')), await text('#exBody')); await shot('1-empty');
  await p.click('#exAdd'); await settle();
  ok('the form opens on Today', await ev(() => document.querySelector('#exDays [aria-pressed="true"]').textContent === 'Today') && !await p.$('#exDel'));
  await p.click('#exEdSave'); ok('it asks what it was', /Tap what it was/.test(await toasts()) && !await shut('exEd')); await clearToasts();
  await p.click('[data-exkind="Walk"]');
  await p.fill('#exForm [name=far]', 'three'); await p.click('#exEdSave'); ok('  and for a distance in numbers', /distance needs to be a number/.test(await toasts())); await clearToasts();
  await p.fill('#exForm [name=far]', '3.5'); await p.fill('#exForm [name=m]', 'x'); await p.click('#exEdSave'); ok('  and minutes in numbers', /hours and minutes need to be numbers/.test(await toasts())); await clearToasts();
  await p.fill('#exForm [name=h]', '1'); await p.fill('#exForm [name=m]', '15'); await p.fill('#exForm [name=start_time]', '08:00');
  await p.fill('#exForm [name=notes]', 'Saw a kingfisher'); await p.click('#exDays >> text=Yesterday'); await shot('2-form');
  ok('nothing off the side of the form', await wide());
  await p.click('#exEdSave'); await settle();
  let r = (await store())[0];
  ok('saved: yours, by hand, on that day', r.owner_id === 'me' && r.source === 'hand' && r.kind === 'Walk' && r.day === '2026-12-23' && r.start_time === '08:00' && r.notes === 'Saw a kingfisher', r);
  ok('  miles kept as metres, and the time in seconds', Math.abs(r.distance_m - 5632.704) < 0.01 && r.moving_s === 4500, r);
  ok('in the list: miles and km, how long', /Walk Wed 23 Dec, 08:00 3\.5 miles \(5\.6 km\) · 1h 15m/.test(await text('#exBody')), await text('#exBody'));
  await p.click('#exAdd'); await settle(); await p.click('[data-exkind="Swim"]'); await p.fill('#exForm [name=far]', '750'); await p.selectOption('#exForm [name=unit]', 'm');
  await p.click('#exEdSave'); await settle();
  ok('a swim in metres, with no time', /Swim Thu 24 Dec 750 m/.test(await text('#exBody')), await text('#exBody'));
  await p.click('#exAdd'); await settle();
  ok('metres isn’t remembered for the next one', await ev(() => $('exForm').elements.unit.value === 'mi'));
  await p.click('[data-exkind="Ride"]'); await p.fill('#exForm [name=far]', '10,5'); await p.selectOption('#exForm [name=unit]', 'km'); await p.fill('#exForm [name=m]', '40');
  await p.fill('#exForm [name=name]', '<img src=x onerror=alert(1)>'); await p.click('#exOther'); await settle(200);
  ok('Another day opens the date picker', !!await p.$('.pickwrap')); await ev(() => document.querySelector('.pickwrap').click()); await settle(100);
  await ev(() => { EX_FORM.day = '2026-12-20'; exDaysPaint(); });
  ok('  and its day is a button of its own', /Sun 20 Dec/.test(await text('#exDays [aria-pressed="true"]')));
  await p.click('#exEdSave'); await settle();
  ok('a ride in km, a comma for the point, and any name shown as typed', (await store()).some(x => x.kind === 'Ride' && x.distance_m === 10500 && x.moving_s === 2400) && !await p.$('#exBody img') && asked.length === 0);
  await p.click('#exAdd'); await settle(); ok('km is remembered', await ev(() => $('exForm').elements.unit.value === 'km'));
  await p.click('#exEdCancel'); await settle(100); ok('Cancel saves nothing', (await store()).length === 3 && await shut('exEd'));
  await ev(() => localStorage.setItem('exUnit', 'mi'));

  console.log('\nThe totals');
  const T = () => ev(() => [...document.querySelectorAll('.extot')].map(x => [...x.children].map(c => c.textContent).join('|')));
  await ev(() => { const E = window.__ex; E.rows = []; const add = (day, kind, mi, min, x) => E.rows.push({ id: E.nid++, owner_id: 'me', source: 'hand', strava_id: null, kind, name: null, day, start_time: null, distance_m: mi ? mi * 1609.344 : null, moving_s: min ? min * 60 : null, elapsed_s: null, climb_m: null, notes: null, created_at: '2026-12-24T09:00:00Z', ...x });
    add('2026-12-24', 'Walk', 3.4, 72); add('2026-12-21', 'Ride', 8.1, 52); add('2026-12-20', 'Hike', 5, 100); add('2026-12-01', 'Yoga', 0, 45); add('2026-11-30', 'Walk', 100, 6000); add('2025-12-24', 'Walk', 50, 600);
    E.rows.push({ ...E.rows[0], id: 9999, owner_id: 'sandra', name: 'Not yours' }); return exLoad().then(renderExercise); });
  await settle(); let t = await T();
  ok('this week from Monday, not Sunday', t[0] === 'This week|11.5 mi|2h 4m', t);
  ok('December, and 2026, not last December', t[1] === 'December|16.5 mi|4h 29m' && t[2] === '2026|117 mi|104h 29m', t);
  ok('somebody else’s are never in yours', !/Not yours/.test(await text('#exBody')) && (await ev(() => window.__ex.asked.every(a => a.owner_id))));
  ok('a heading for each month with its own', /November 2026/i.test(await text('#exBody')) && /100 mi · 100h/.test(await text('#exBody')) && /December 2025/i.test(await text('#exBody')));
  await p.click('[data-exshow="walk"]'); t = await T();
  ok('Walks: hikes with them, the totals too', t[0] === 'This week|3.4 mi|1h 12m' && t[1] === 'December|8.4 mi|2h 52m' && !/Yoga|Bike ride/.test(await text('#exBody')), t);
  await p.click('[data-exshow="other"]'); t = await T();
  ok('Other: no distance, so the time is what shows', t[0] === 'This week|0 mi|0 times' && t[1] === 'December|45m|1 time', t);
  await p.click('[data-exshow="ride"]'); ok('Rides', /Bike ride/.test(await text('#exBody')) && !/Walk Thu/.test(await text('#exBody')));
  await p.click('[data-exshow="all"]');

  console.log('\nStrava, switched off until it has read a real file');
  const strava0 = () => ev(() => { shutMenu(); openHelp(); $('helpQ').value = 'strava'; helpSearch(); const said = $('helpSaid').textContent; $('helpQ').value = ''; helpSearch(); $('help').classList.add('hidden');
    return { said, screens: /strava/i.test(['exercise', 'exEd', 'log', 'settings', 'helpBody'].map(x => $(x).textContent).join(' ')), intro: /strava/i.test(JSON.stringify(SCR_INTRO_AT)), button: !!$('exBring') }; });
  let off = await strava0();
  ok('nothing on the screens or in Help mentions it', !off.screens && !off.intro && !off.button && /^Nothing in Help mentions that/.test(off.said), off);
  await p.click('#exMenu'); await settle(); ok('  nor the menu there', /Add exercise/.test(await text('#menu')) && !/Strava/i.test(await text('#menu'))); await ev(() => shutMenu()); await settle(100);
  ok('  nor what’s new', !/strava/i.test(JSON.stringify(require('../version.json').history[0])));
  await p.click('#exBody [data-exopen]'); await settle(); ok('  nor the form', !/strava/i.test(await text('#exEd')));
  sayYes = false; await p.click('#exDel'); await settle(100); ok('  nor deleting one', /Delete/.test(asked.at(-1)) && !/strava/i.test(asked.at(-1)), asked.at(-1)); sayYes = true; asked.length = 0; await p.click('#exEdCancel'); await settle(100);
  await ev(() => { EX_STRAVA = true; });
  ok('switched on, Help has it again, once', await ev(() => { openHelp(); const n = ($('helpBody').textContent.match(/takes the file Strava gives you/g) || []).length; $('help').classList.add('hidden'); return n === 1; }));
  ok('  and the list says which were added by hand', await ev(() => { renderExercise(); return /added by hand/.test($('exBody').textContent) && !!$('exBring'); }));

  console.log('\nThe file from Strava');
  await ev(() => { const E = window.__ex; E.rows = []; E.rows.push({ id: 1, owner_id: 'me', source: 'hand', strava_id: null, kind: 'Walk', name: 'With the dog', day: '2026-12-22', start_time: '08:00', distance_m: 5632.7, moving_s: 4500, elapsed_s: null, climb_m: null, notes: 'Saw a kingfisher', created_at: '2026-12-22T09:00:00Z' });
    return exLoad().then(renderExercise); });
  const bring = async (name, buffer, wait = 700) => { await p.setInputFiles('#exFile', { name, mimeType: 'application/zip', buffer }); await settle(wait); };
  await p.click('#exBring'); await settle();
  ok('how to get the file, and a word about the page it is on', /Request download/.test(await text('#exImpBody')) && /Deleting your Strava account is on the same page/.test(await text('#exImpBody'))); await shot('3-bring');
  sent.length = 0;
  await bring('export_1.zip', strava(ACTS)); await shot('4-preview');
  let v = await text('#exImpBody');
  ok('5 new, with their dates, and nothing saved yet', /5 new to bring in, from Wed 14 Jan 2026 to Tue 22 Dec 2026/.test(v) && (await store()).length === 1, v);
  ok('what they are', /Walk 2 · /.test(v) && /Hike 1/.test(v) && /Bike ride 1/.test(v) && /Swim 1/.test(v));
  ok('the local time where each was, and which don’t say', /Auckland time for 2/.test(v) && /Paris time for 2/.test(v) && /London time for 1/.test(v) && /2 don’t say where, so the one nearest in time is used/.test(v), v);
  ok('the walk before breakfast in New Zealand is on that morning', /Morning Walk Tue 22 Dec, 08:10 3\.4 miles \(5\.5 km\) · 1h 12m · 180 ft up/.test(v), v);
  ok('one looks like yours, with both sets of figures', /Added by hand already\? 1/i.test(v) && /With the dog, Tue 22 Dec 2026 Yours: 08:00 · 3\.5 miles \(5\.6 km\) · 1h 15m Strava’s: 08:10 · 3\.4 miles/.test(v), v);
  ok('nothing off the side', await wide());
  await p.click('#exImpGo'); await settle(500);
  let S = await store(); const by = id => S.find(x => x.strava_id === id) || {};
  ok('5 brought in, and yours is one of them, not doubled', S.length === 5 && /5 brought in from Strava/.test(await toasts()) && await shut('exImp'), await toasts()); await clearToasts(); await shot('5-list');
  ok('  Strava’s figures on it, your name and notes kept', by(9001).id === 1 && by(9001).source === 'strava' && by(9001).distance_m === 5500.4 && by(9001).moving_s === 4320 && by(9001).name === 'With the dog' && by(9001).notes === 'Saw a kingfisher', by(9001));
  ok('  the exact distance, not the rounded one before it', by(9002).distance_m === 13036 && by(9003).distance_m === 800);
  ok('  UK summer time', by(9002).day === '2026-06-03' && by(9002).start_time === '08:05' && by(9002).tz === 'Europe/London', by(9002));
  ok('  the pool that afternoon in New Zealand', by(9003).day === '2026-12-22' && by(9003).start_time === '17:00', by(9003));
  ok('  just gone midnight in Paris: the next day', by(9005).day === '2026-02-06' && by(9005).start_time === '00:40' && by(9005).starts_at === '2026-02-05T23:40:05.000Z', by(9005));
  ok('  commas, quotes and new lines in the words', by(9002).name === 'Out, and "back"' && by(9002).notes === 'Lovely <b>day</b>\nand dry');
  ok('  the private note on Strava is not brought in', !JSON.stringify(S).includes('keep this private'));
  ok('the file itself was sent nowhere', !sent.length, sent.join(', '));
  ok('the list says how many and when', /^5 from Strava, last brought in on 24 Dec\./.test(await text('.exfrom')), await text('.exfrom'));

  console.log('\nA newer file');
  await p.click('#exBring'); await settle(); await bring('export_2.zip', strava(ACTS));
  ok('the same file again: nothing new', /Nothing new\. All 5 activities in that file are here already/.test(await text('#exImpBody')) && !await p.$('#exImpGo'), await text('#exImpBody'));
  await p.click('#exImpCancel'); await ev(() => { const x = window.__ex.rows.find(r => r.strava_id === 9002); x.name = 'My name for it'; });
  await p.click('#exBring'); await settle();
  await bring('export_3.zip', zip([['export_77/activities/7.gpx', gpx(-38.66, 178.02)], ['export_77/activities.csv', '\uFEFF' + list([...ACTS, { id: 9007, when: 'Dec 23, 2026, 8:15:00 PM', name: 'Christmas Eve', kind: 'Walk', gone: 700, moving: 700, m: 1200, file: 'activities/7.gpx' }, { id: 9008, when: 'sometime', name: 'x', kind: 'Walk', gone: 1, moving: 1, m: 1 }])]]));
  v = await text('#exImpBody');
  ok('only the new one, from a file with a folder round it', /1 new to bring in/.test(v) && /5 are here already and stay as they are/.test(v) && /1 line in the file can’t be read, so it is left out/.test(v), v);
  await p.click('#exImpGo'); await settle(500); S = await store();
  ok('  added, and what you had changed is as you left it', S.length === 6 && by(9007).day === '2026-12-24' && by(9007).start_time === '09:15' && by(9002).name === 'My name for it', by(9007)); await clearToasts();
  ok('untick one of yours and both are kept', await ev(async () => { window.__ex.rows = [{ id: 1, owner_id: 'me', source: 'hand', strava_id: null, kind: 'Walk', name: 'Mine', day: '2026-12-22', start_time: null, distance_m: 5000, moving_s: null, notes: null, created_at: '2026-12-22T09:00:00Z' }]; await exLoad(); return true; }));
  await ev(() => exImpOpen()); await settle(); await bring('export_1.zip', strava(ACTS)); await p.click('[data-extwin="9001"]'); await p.click('#exImpGo'); await settle(500); S = await store();
  ok('  six, with Mine as it was', S.length === 6 && S.find(x => x.id === 1).source === 'hand' && by(9001).name === 'Morning Walk'); await clearToasts();

  console.log('\nFiles that won’t do');
  const tryIt = async (n, buf) => { await ev(() => exImpOpen()); await settle(100); await bring(n, buf, 400); return text('#exImpBody'); };
  const good = strava(ACTS);
  ok('a download that stopped short', /may not have finished downloading/.test(await tryIt('a.zip', good.subarray(0, good.length - 5000))));
  ok('a zip from somewhere else', /no list of activities in that file/.test(await tryIt('b.zip', zip([['tree.ged', '0 HEAD']]))));
  ok('a photo', /no list of activities/.test(await tryIt('c.zip', Buffer.alloc(5000, 200))));
  ok('nothing in it at all', /no list of activities/.test(await tryIt('d.csv', Buffer.alloc(0))));
  ok('dates it can’t read: says so, brings in nothing', /its dates can’t be read\. Nothing has been brought in/.test(await tryIt('e.csv', Buffer.from(list([{ ...ACTS[0], when: '21/12/2026' }])))));
  await p.click('#exImpAgain'); await settle(); ok('  and Choose another file starts again', !!await p.$('#exFile'));
  ok('just the list, with no routes: brought in, saying to check the times', /None of them say where they were, so check the times below/.test(await tryIt('activities.csv', Buffer.from(list([{ ...ACTS[0], id: 1 }])))));
  ok('dates there aren’t are left out', await ev(() => exMoment('Feb 30, 2026, 7:10:32 PM') === null && exMoment('Dec 21, 2026, 25:10:32') === null && exMoment('') === null
    && exMoment('Sept 1, 2026, 12:00:00 AM') === Date.UTC(2026, 8, 1) && exMoment('Dec 21, 2026, 7:10:32\u202fPM') === Date.UTC(2026, 11, 21, 19, 10, 32) && exMoment('1 Jul 2026, 12:05:00 PM') === Date.UTC(2026, 6, 1, 12, 5)));
  const zones = await ev(() => [['Gisborne', -38.66, 178.02, 'Pacific/Auckland'], ['Invercargill', -46.4, 168.35, 'Pacific/Auckland'], ['Middlewich', 53.19, -2.44, 'Europe/London'], ['Oxford', 51.75, -1.26, 'Europe/London'],
    ['Penzance', 50.12, -5.54, 'Europe/London'], ['Dover', 51.13, 1.31, 'Europe/London'], ['Llangollen', 52.97, -3.17, 'Europe/London'], ['Leeds', 53.8, -1.55, 'Europe/London'], ['Inverness', 57.48, -4.22, 'Europe/London'], ['Lerwick', 60.15, -1.15, 'Europe/London'], ['Belfast', 54.6, -5.9, 'Europe/London'],
    ['Cork', 51.9, -8.47, 'Europe/Dublin'], ['Calais', 50.95, 1.85, 'Europe/Paris'], ['Cherbourg', 49.63, -1.62, 'Europe/Paris'], ['Toulouse', 43.6, 1.44, 'Europe/Paris'], ['Bruges', 51.2, 3.22, 'Europe/Brussels'], ['Singapore', 1.3, 103.8, 'Asia/Singapore'], ['Dubai', 25.2, 55.3, 'Asia/Dubai'], ['Fiji, over the date line', -17.8, -179.9, 'Pacific/Fiji']]
    .map(([n, la, ln, z]) => [n, exZoneNear(la, ln), z]).filter(x => x[1] !== x[2]));
  ok('the time zone of 19 towns, from Invercargill to Shetland', !zones.length, zones);
  ok('one Distance column alone is kilometres', await ev(() => exReadList('Activity ID,Activity Date,Activity Type,Distance\n5,"Dec 21, 2026, 7:10:32 PM",Walk,5.5').rows[0].distance_m === 5500));
  await ev(() => exImpShut());

  console.log('\nHundreds of them');
  const many = Array.from({ length: 1200 }, (_, i) => ({ id: 20000 + i, when: new Date(Date.UTC(2026, 11, 20) - i * 86400000).toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }), name: 'Walk ' + i, kind: 'Walk', gone: 600, moving: 600, m: 1609.344 }));
  await ev(() => { window.__ex.rows = []; window.__ex.most = 0; });
  // The signal goes after the third lot of 200.
  await ev(() => { let n = 0; window.__ex.fail = op => op === 'upsert' && ++n > 3 ? { message: 'offline' } : null; window.__ce = console.error; console.error = () => {}; });
  await tryIt('many.csv', Buffer.from(list(many))); await p.click('#exImpGo'); await settle(600);
  ok('the signal lost part way: says how many came in', /600 came in, then it stopped\. Check your signal and choose the same file again/.test(await text('#exImpBody')) && (await store()).length === 600, await text('#exImpBody'));
  await ev(() => { window.__ex.fail = null; console.error = window.__ce; });
  await p.click('#exImpAgain'); await settle(); await bring('many.csv', Buffer.from(list(many)));
  ok('  the same file again carries on: 600 new', /600 new to bring in/.test(await text('#exImpBody'))); await p.click('#exImpGo'); await settle(900);
  ok('  all 1,200, once each, in lots of 200', (await store()).length === 1200 && new Set((await store()).map(x => x.strava_id)).size === 1200 && await ev(() => window.__ex.most === 200 && EX_ROWS.length === 1200));
  ok('60 to start with, and Show more', await ev(() => document.querySelectorAll('#exBody [data-exopen]').length === 60) && /Show more \(1,140 older\)/.test(await text('#exMore')), await text('#exMore'));
  await p.click('#exMore'); ok('  shows more', await ev(() => document.querySelectorAll('#exBody [data-exopen]').length === 180)); await clearToasts();

  console.log('\nChanging one, and deleting it');
  await ev(() => { window.__ex.rows = []; }); await tryIt('export_1.zip', good); await p.click('#exImpGo'); await settle(500); await clearToasts();
  const open = async n => { await p.click(`#exBody .item:has-text("${n}")`); await settle(); };
  await open('Along the ridge');
  ok('it opens with its own kind, and a link to it on Strava', await text('#exForm [aria-pressed="true"]') === 'Hike' && await ev(() => document.querySelector('.exstrava a').href === 'https://www.strava.com/activities/9004'));
  await shot('6-change'); await p.fill('#exForm [name=name]', 'The long ridge'); await p.click('#exEdSave'); await settle(); S = await store();
  ok('a new name leaves its exact figures alone', by(9004).name === 'The long ridge' && by(9004).distance_m === 9656.1 && by(9004).moving_s === 8000 && by(9004).elapsed_s === 9000 && by(9004).starts_at === '2026-01-14T10:00:00.000Z', by(9004));
  await open('Morning Walk'); await p.fill('#exForm [name=start_time]', '09:10'); await p.fill('#exForm [name=m]', '30'); await p.click('#exEdSave'); await settle(); S = await store();
  ok('a new time moves its moment with it, where it was', by(9001).start_time === '09:10' && by(9001).starts_at === '2026-12-21T20:10:00.000Z' && by(9001).moving_s === 5400, by(9001));
  sayYes = false; await open('Pool'); await p.click('#exDel'); await settle(100);
  ok('Delete asks, and says it is still on Strava', /Delete "Pool", Tue 22 Dec 2026\?/.test(asked.at(-1)) && /comes back the next time you bring in a file/.test(asked.at(-1)) && (await store()).length === 5, asked.at(-1));
  sayYes = true; await p.click('#exDel'); await settle(); ok('  and yes takes it off', (await store()).length === 4 && !/Pool/.test(await text('#exBody'))); await clearToasts();
  await open('The long ridge'); await ev(() => { window.__ex.fail = op => op === 'update' ? { message: 'offline' } : null; window.__ce = console.error; console.error = () => {}; });
  await p.fill('#exForm [name=name]', 'Lost?'); await p.click('#exEdSave'); await settle();
  ok('a save that fails says so and keeps what you typed', /Could not save it/.test(await toasts()) && await ev(() => $('exForm').elements.name.value === 'Lost?')); await clearToasts();
  await ev(() => { window.__ex.fail = null; console.error = window.__ce; }); await p.click('#exEdCancel');
  await ev(() => AREA_SHUT.exercise());

  console.log('\nIn the Daily Log');
  await ev(() => { window.__rows.log_shares = []; window.__rows.log_days = [{ id: 1, created_by: 'me', on_date: '2026-12-22', walked: true, steps: 9240, exercise_score: 4, bike_ride: null },
      { id: 2, created_by: 'me', on_date: '2026-12-24' }, { id: 3, created_by: 'sandra', on_date: '2026-12-24', walked: false }];
    window.__ex.rows.push({ id: 50, owner_id: 'sandra', source: 'hand', strava_id: null, kind: 'Yoga', name: 'Class', day: '2026-12-24', start_time: '07:00', distance_m: null, moving_s: 3600, notes: 'private words' });
    EX_ROWS = []; EX_LOADED = false; EX_TRIED.clear(); });
  const go = async d => { await ev(x => { LOG_DATE = x; renderLog(); }, d); await settle(); };
  await ev(() => openLog()); await settle(400); await go('2026-12-22');
  let L = await text('#logBody');
  ok('on its day: the time, how far and how long', /Exercise \S+ Morning Walk 09:10 · 3\.4 miles \(5\.5 km\) · 1h 30m · 180 ft up/i.test(L), L); await shot('7-log');
  ok('  just above Activity, where your own are as you left them', await ev(() => { const h = [...document.querySelectorAll('#logBody h3, #logBody summary')].map(x => x.textContent.trim()); return h.indexOf('Activity') === h.indexOf('Exercise') + 1; })
    && await ev(() => { const x = window.__rows.log_days[0]; return x.walked === true && x.steps === 9240 && x.exercise_score === 4 && !window.__writes.some(w => w.table === 'log_days' && w.op !== 'insert'); }));
  await go('2026-12-24'); ok('nothing done, no card', !/Exercise/i.test(await text('#logBody')));
  await go('2026-06-03'); L = await text('#logBody');
  ok('a day with no log of its own still shows it', /Exercise \S+ Out, and "back"/i.test(L) && /Nothing else recorded that day/.test(L), L);
  await p.click('#logBody [data-exopen]'); await settle(); ok('tap it and it opens', !await shut('exEd')); await p.fill('#exForm [name=name]', 'Renamed'); await p.click('#exEdSave'); await settle();
  ok('  and saving goes back to the day', !await shut('log') && await shut('exEd') && await shut('exercise') && /Renamed/.test(await text('#logBody'))); await clearToasts();
  await ev(() => { MY_PROFILE.log_sections = [{ id: 'exercise', on: false }, { id: 'activity', on: true }]; }); await go('2026-12-22');
  ok('switched off in Settings, it isn’t there', !/Morning Walk/.test(await text('#logBody'))); await go('2026-06-03');
  ok('  on a day with no log either', !/Renamed/.test(await text('#logBody')) && /Nothing recorded that day/.test(await text('#logBody'))); await ev(() => { MY_PROFILE.log_sections = null; });
  ok('Settings lists it with the other sections', await ev(() => /Exercise <span class="scope">always open/.test(logSectionRows())));

  console.log('\nIn a Daily Log shared with you');
  const share = async h => { await ev(async x => { window.__rows.log_shares = [{ owner_id: 'sandra', viewer_id: 'me', can_edit: true, can_delete: true, hidden: x }]; EX_TRIED.clear(); EX_THEIRS = { owner: null, rows: [] }; await openLog(); await switchLog('sandra'); }, h); await settle(400); await go('2026-12-24'); };
  await share([]); L = await text('#logBody');
  ok('theirs is there, and yours isn’t', /Exercise \S+ Class 07:00 · 1h/i.test(L) && !/Christmas Eve/.test(L), L);
  ok('  to look at, not to open; their notes aren’t even fetched', !await p.$('#logBody [data-exopen]') && await ev(() => EX_THEIRS.rows.length === 1 && !JSON.stringify(EX_THEIRS).includes('private words')));
  await share(['activity']); ok('with Activity hidden from you, it is hidden too', !/Class/.test(await text('#logBody')));
  await share(['exercise']); ok('and with Exercise hidden', !/Class/.test(await text('#logBody')));
  await ev(() => switchLog(null)); await settle(); await go('2026-12-22'); ok('back on your own, yours is back', /Morning Walk/.test(await text('#logBody')));
  await ev(() => AREA_SHUT.log());

  console.log('\nThe rest of the app');
  await ev(() => openExercise()); await settle(); await p.click('#exMenu'); await settle();
  v = await text('#menu'); ok('the menu there: Add exercise, Bring in from Strava', /Add exercise/.test(v) && /Bring in from Strava/.test(v), v.slice(0, 200));
  await ev(() => { shutMenu(); }); await settle(100);
  ok('Refresh fetches it again', await ev(async () => { window.__ex.rows.push({ id: 60, owner_id: 'me', source: 'hand', kind: 'Run', name: 'From the laptop', day: '2026-12-24', created_at: '2026-12-24T09:00:00Z' }); await refreshAll(); return /From the laptop/.test($('exBody').textContent); })); await clearToasts();
  ok('Help opens at it, and says how', await ev(() => { openHelp(); const h = $('helpBody').textContent.replace(/\s+/g, ' '), at = HELP_AT[currentScreen()]; $('help').classList.add('hidden'); return !!at && /It isn’t linked to Strava, so nothing comes by itself/.test(h) && HELP_AT.exercise === 'h-exercise'; }));
  ok('the backup takes it', await ev(() => /'exercise',[\s\S]*from exercise t/.test(BACKUP_SQL_1)));
  for (const w of [320, 390, 768]) { await p.setViewportSize({ width: w, height: 844 }); await settle(150); ok(`nothing off the side at ${w}`, await wide()); }
  ok('no errors on the page', !errors.length, errors.join(' || '));

  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
