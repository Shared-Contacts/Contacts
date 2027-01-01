// 1 Jan 2027 (version 2027.01.01.1). The Daily Log's photos on a dark square above
// the heading Where's the Boat. Exercise: steps and how many (step 88), Squats, a
// line for each thing done, Something else included, and the totals in miles or km,
// whichever was chosen; and before step 88 is run, everything else still works.
// The exercise table is the little store batch1224 uses. The page runs on London
// time on 1 Jan 2027. The people and places are pretend ones.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e !== '' ? '  <- ' + (typeof e === 'string' ? e : JSON.stringify(e)) : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;


(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'));   // a Friday, New Year's Day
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
            elapsed_s: null, climb_m: null, notes: null, steps: null, reps: null, created_at: new Date().toISOString() }, r));
        }
        return { data: null, error: null };
      };
      const api = { select: c => (cols = c || '*', api), order: () => api, eq: (c, v) => (where.push([c, v]), api), range: (a, z) => (from = a, to = z, api),
        insert: r => (op = 'insert', body = [].concat(r), api), upsert: (r, o) => (op = 'upsert', body = [].concat(r), opt = o, api),
        update: r => (op = 'update', body = r, api), delete: () => (op = 'delete', api), then: (f, r) => Promise.resolve(run()).then(f, r) };
      return api;
    };
  });

  console.log('\nThe Daily Log’s photos');
  const pic = (w, h, c) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${c}"/></svg>`);
  const day = (photos, more = {}) => ev(async ([ps, m]) => { window.__rows.log_shares = []; window.__rows.log_days = [{ id: 1, created_by: 'me', on_date: '2027-01-01', photos: ps.map(x => ({ path: x[0] })), ...m }];
    await openLog(); ps.forEach(x => { SIGNED[x[0]] = x[1]; }); LOG_DATE = '2027-01-01'; renderLog(); }, [photos, more]).then(() => settle(400));
  const at = { stay_label: 'Boat Mooring', boat_address: 'Ellesmere' };
  const U = ['log/me/up.jpg', pic(600, 800, 'green')], W = ['log/me/wide.jpg', pic(800, 600, 'blue')];
  const box = () => ev(() => { const h = document.querySelector('#logBody .hero'), r = h.getBoundingClientRect(), t = [...document.querySelectorAll('#logBody h3')].find(x => /Boat/.test(x.textContent)), c = h.closest('.card').getBoundingClientRect();
    return { w: r.width, h: r.height, bg: getComputedStyle(h).backgroundColor, below: !!t && t.getBoundingClientRect().top >= r.bottom - 1, top: Math.abs(r.top - c.top) < 2, title: t && t.textContent,
      imgs: [...h.querySelectorAll('img')].map(i => { const q = i.getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height), getComputedStyle(i).objectFit]; }) }; });
  await day([W, U], at); let B = await box();
  ok('the photos sit on a square', Math.abs(B.w - B.h) < 1 && B.w > 300, B);
  ok('  every one fills it, whole, so an upright one is as tall as a sideways one is wide', B.imgs.length === 2 && B.imgs.every(i => Math.abs(i[0] - B.w) < 2 && Math.abs(i[1] - B.h) < 2 && i[2] === 'contain'), B);
  ok('  on dark grey', B.bg === 'rgb(28, 28, 28)', B.bg);
  ok('the heading is under them, and says Where’s the Boat', B.below && B.top && B.title === "Where's the Boat", B); await shot('log-wide');
  await ev(() => { clearInterval(LOG_HERO.t); const i = document.querySelectorAll('#logHero img'); i[0].classList.remove('on'); i[1].classList.add('on'); }); await settle(100); await shot('log-upright');
  await day([U], at); B = await box(); ok('one photo on its own, the same', Math.abs(B.w - B.h) < 1 && B.below && B.title === "Where's the Boat", B);
  await p.click('#logBody .hero img'); await settle(200); ok('  and a tap still opens it', await ev(() => !!document.querySelector('.lightbox, #lightbox:not(.hidden), .lb')) , 'no box'); await ev(() => document.querySelectorAll('.lightbox, .lb').forEach(x => x.remove()));
  await day([], at); ok('no photos: the heading is at the top as before', await ev(() => document.querySelector('#logBody .card h3').textContent === "Where's the Boat" && !document.querySelector('#logBody .hero')));
  await day([U]); ok('a photo and nothing else: no heading with nothing under it', await ev(() => !!document.querySelector('#logBody .hero') && ![...document.querySelectorAll('#logBody h3')].some(x => /Boat$/.test(x.textContent))));
  ok('Settings calls it the same', await ev(() => /Where's the Boat|Where&#39;s the Boat/.test(logSectionRows())));
  await p.setViewportSize({ width: 1200, height: 800 }); await day([U], at); B = await box(); ok('on a laptop it stops short of the whole window', B.h <= 601 && B.h > 400, B); await p.setViewportSize({ width: 390, height: 844 });
  await ev(() => AREA_SHUT.log());

  console.log('\nBefore step 88');
  const no88 = () => ev(() => { window.__ce = console.error; console.error = () => {}; window.__ex.fail = (op, body) => { const has = [].concat(body || []).some(r => 'steps' in r || 'reps' in r); return has ? { code: 'PGRST204', message: "Could not find the 'reps' column of 'exercise' in the schema cache" } : null; }; });
  const yes88 = () => ev(() => { window.__ex.fail = null; console.error = window.__ce; });
  await no88(); await ev(() => openExercise()); await settle(); await p.click('#exAdd'); await settle();
  await p.click('[data-exkind="Walk"]'); await p.fill('#exForm [name=far]', '5'); await p.selectOption('#exForm [name=unit]', 'km'); await p.click('#exEdSave'); await settle();
  ok('a walk still saves', (await store()).length === 1 && !('steps' in Object.fromEntries(Object.entries((await store())[0]).filter(x => x[1] != null)))); await clearToasts();
  await p.click('#exAdd'); await settle(); await p.click('[data-exkind="Squats"]'); await p.fill('#exForm [name=reps]', '30'); await p.click('#exEdSave'); await settle();
  ok('squats say what is needed, and keep what was typed', /Steps and How many need the step 88 file/.test(await toasts()) && await ev(() => $('exForm').elements.reps.value === '30') && (await store()).length === 1, await toasts());
  await clearToasts(); await yes88(); await p.click('#exEdSave'); await settle();
  ok('  and save once it has been run', (await store()).some(x => x.kind === 'Squats' && x.reps === 30 && x.distance_m == null)); await clearToasts();
  ok('in the list as 30 squats', /Squats Fri 1 Jan 30 squats/.test(await text('#exBody')), await text('#exBody'));

  console.log('\nThe form');
  const hid = () => ev(() => [$('exFarRow'), $('exStepsBox')].map(x => x.classList.contains('hidden')));
  await p.click('#exAdd'); await settle(); ok('steps and how many are on it', !(await hid()).some(Boolean) && await ev(() => $('exManyName').textContent === 'How many')); await shot('form');
  await p.click('[data-exkind="Squats"]'); ok('squats: only how many squats, and how long', (await hid()).every(Boolean) && await ev(() => $('exManyName').textContent === 'How many squats')); await shot('form-squats');
  await p.click('[data-exkind="Walk"]'); ok('  a walk again: the distance is back', !(await hid()).some(Boolean));
  await p.fill('#exForm [name=steps]', '10.5'); await p.click('#exEdSave'); ok('steps must be a whole number', /steps need to be a whole number/.test(await toasts())); await clearToasts();
  await p.fill('#exForm [name=steps]', '10,000'); await p.fill('#exForm [name=reps]', 'lots'); await p.click('#exEdSave'); ok('  and so must how many', /How many needs to be a whole number/.test(await toasts())); await clearToasts();
  await p.fill('#exForm [name=reps]', ''); await p.fill('#exForm [name=far]', '7'); await p.click('#exEdSave'); await settle();
  let S = await store(); ok('10,000 is ten thousand, not ten', S.some(x => x.steps === 10000 && x.reps == null && x.distance_m === 7000), S); await clearToasts();
  ok('  in the list', /7 km \(4\.3 miles\) · 10,000 steps/.test(await text('#exBody')), await text('#exBody'));
  await p.click('#exBody .item:has-text("10,000 steps")'); await settle(); ok('it opens with its steps in', await ev(() => $('exForm').elements.steps.value === '10000'));
  await p.fill('#exForm [name=steps]', ''); await p.click('#exEdSave'); await settle(); ok('  and they can be taken off', (await store()).every(x => !x.steps)); await clearToasts();

  console.log('\nThe totals');
  await ev(() => { const E = window.__ex; E.rows = []; const add = (day, kind, x) => E.rows.push({ id: E.nid++, owner_id: 'me', source: 'hand', strava_id: null, kind, name: null, day, start_time: null, distance_m: null, moving_s: null, elapsed_s: null, climb_m: null, notes: null, steps: null, reps: null, created_at: '2027-01-01T09:00:00Z', ...x });
    add('2027-01-01', 'Walk', { distance_m: 5000, moving_s: 3600, steps: 6500 }); add('2026-12-31', 'Walk', { distance_m: 3000, steps: 4000 });
    add('2027-01-01', 'Squats', { reps: 30 }); add('2026-12-31', 'Other', { name: 'squats', reps: 25 }); add('2026-12-30', 'Other', { name: 'Daily Squats' });
    add('2027-01-01', 'Other', { name: 'Press-ups', reps: 12 }); add('2026-12-29', 'Other', { name: 'press-ups ', reps: 10 }); add('2027-01-01', 'Yoga', { moving_s: 1800 }); add('2027-01-01', 'Other', {}); add('2026-11-01', 'Swim', { distance_m: 900 });
    return exLoad().then(renderExercise); }); await settle(); await shot('totals');
  const T = () => ev(() => [...document.querySelectorAll('.extot')].map(x => [...x.children].map(c => c.textContent).join('|')));
  const Y = () => ev(() => [...document.querySelectorAll('.exby tr')].map(x => [...x.children].map(c => c.textContent.replace(/[^\x20-\x7e–]/g, '').trim()).join('|')));
  let t = await T(), y = await Y(); const has = l => y.includes(l);
  ok('km was chosen, so the totals are in km', t[0] === 'This week|8 km|1h 30m' && t[1] === 'January|5 km|1h 30m' && t[2] === '2027|5 km|1h 30m', t);
  ok('  and nothing in them says miles', !/\bmi\b/.test(await text('#exBody')), await text('#exBody'));
  ok('a line for each, with headings', y[0] === 'Each one|Week|Jan|2027' && y.length === 7, y);
  ok('squats counted, whichever way they were added', has('Squats|55|30|30'), y);
  ok('Something else by the name it was given', has('Press-ups|22|12|12') && has('Something else|1 time|1 time|1 time'), y);
  ok('walks by distance, yoga by time', has('Walk|8 km|5 km|5 km') && has('Yoga|30m|30m|30m'), y);
  ok('steps added up on the last line', y.at(-1) === 'Steps|10,500|6,500|6,500', y);
  ok('last year’s swim isn’t there', !y.some(l => /Swim/.test(l)));
  await p.click('[data-exshow="other"]'); t = await T(); y = await Y();
  ok('Other has its own overview', has('Squats|55|30|30') && !has('Walk|8 km|5 km|5 km') && !y.some(l => /^Steps/.test(l)), y); await shot('totals-other');
  await p.click('[data-exshow="ride"]'); ok('nothing there: no lines, and no miles', (await Y()).length === 0 && (await T())[0] === 'This week|0|times', await T());
  await p.click('[data-exshow="walk"]'); ok('Walks: itself and its steps', (await Y()).length === 3, await Y()); await p.click('[data-exshow="all"]');
  await p.click('#exAdd'); await settle(); await p.click('[data-exkind="Yoga"]'); await p.selectOption('#exForm [name=unit]', 'mi'); await p.click('#exEdSave'); await settle(); await clearToasts();
  ok('choosing miles changes them, even with no distance put in', (await T())[1] === 'January|3.1 mi|1h 30m' && /3\.1 miles \(5 km\)/.test(await text('#exBody')), await T());
  await ev(() => { window.__ex.rows = window.__ex.rows.filter(r => r.kind === 'Squats'); return exLoad().then(renderExercise); }); ok('only squats: their line still shows', (await Y()).length === 2 && (await Y())[1] === 'Squats|30|30|30', await Y());
  ok('a long name doesn’t push it off the side', await ev(async () => { window.__ex.rows.push({ ...window.__ex.rows[0], id: 900, kind: 'Other', name: 'Stretching against the cabin side ' + 'x'.repeat(60), reps: 999999 }); await exLoad(); renderExercise(); return true; }) && await wide());
  for (const w of [320, 768]) { await p.setViewportSize({ width: w, height: 844 }); await settle(150); ok(`nothing off the side at ${w}`, await wide()); } await p.setViewportSize({ width: 390, height: 844 });
  await ev(() => AREA_SHUT.exercise());

  console.log('\nIn the Daily Log');
  await ev(() => { const E = window.__ex; E.rows = [{ id: 1, owner_id: 'me', source: 'hand', kind: 'Squats', day: '2027-01-01', reps: 30 }, { id: 2, owner_id: 'sandra', source: 'hand', kind: 'Walk', day: '2027-01-01', distance_m: 5000, steps: 7000, notes: 'private words' }]; EX_LOADED = false; EX_TRIED.clear(); });
  await day([], { ...at, steps: 9240 }); await settle(300);
  ok('your squats are on the day, and its own steps are left alone', /Squats 30 squats/.test(await text('#logBody')) && await ev(() => window.__rows.log_days[0].steps === 9240), await text('#logBody'));
  const share = () => ev(async () => { window.__rows.log_days.push({ id: 3, created_by: 'sandra', on_date: '2027-01-01' }); window.__rows.log_shares = [{ owner_id: 'sandra', viewer_id: 'me', can_edit: false, can_delete: false, hidden: [] }]; EX_TRIED.clear(); EX_THEIRS = { owner: null, rows: [] }; await openLog(); await switchLog('sandra'); LOG_DATE = '2027-01-01'; renderLog(); }).then(() => settle(400));
  await share(); ok('in a log shared with you, their steps, never their notes', /7,000 steps/.test(await text('#logBody')) && await ev(() => !JSON.stringify(EX_THEIRS).includes('private words')), await text('#logBody'));
  // Before step 88 the two columns can't be asked for.
  await ev(() => { const real = sb.from; sb.from = t => { const q = real(t); if (t !== 'exercise') return q; const sel = q.select; q.select = c => /steps/.test(c) ? { eq: () => ({ order: () => ({ range: () => Promise.resolve({ data: null, error: { code: '42703', message: 'column exercise.steps does not exist' } }) }) }) } : sel(c); return q; }; });
  await share(); ok('  and before step 88 the rest of theirs still shows', /Walk 3\.1 miles/.test(await text('#logBody')), await text('#logBody'));

  ok('Help says how', await ev(() => { const h = ($('helpBody').textContent || (openHelp(), $('helpBody').textContent)).replace(/\s+/g, ' '); return /Each one has a line for everything you do/.test(h) && /sits above Where’s the Boat/.test(h); }));
  ok('no errors on the page', !errors.length, errors.join(' || '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
