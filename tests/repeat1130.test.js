// Repeating Diary entries, 30 Nov 2026 (ML433, step 71): the rule (every so
// many days, weeks, months or years, days of the week, the 6th or the first
// or last Tuesday, months left out, an end date, single dates skipped), every
// date on the calendars and Today, ticking one date, the Finished list, the
// form, the old repeat_every switching over by itself, the reminders, and the
// reminder sender moving on to the next one. rpt71.test.js runs the step.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ServiceWorker|signed\.test|font|Failed to fetch/i;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const writes = op => ev(op => window.__writes.filter(w => w.op === op && w.table === 'items'), op);
  const clearWrites = () => ev(() => { window.__writes.length = 0; window.__said = [];
    if (!window.__toastKept) { window.__toastKept = toast; toast = s => { window.__said.push(s); window.__toastKept(s); }; } });
  const said = () => ev(() => window.__said.join(' | '));
  // The stub only notes a write, so put the last one for that entry into the
  // pretend table and load again, as the real database would.
  const applyLast = id => ev(async id => {
    const w = window.__writes.filter(x => x.op === 'update' && x.table === 'items' && x.where.some(y => y[1] === 'id' && y[2] === id)).pop();
    Object.assign(window.__rows.items.find(x => x.id === id), JSON.parse(JSON.stringify(w.patch)));
    await loadAll(); renderDiary(); }, id);
  const closeAll = () => ev(() => { document.querySelectorAll('.sheet:not(#diary)').forEach(s => s.classList.add('hidden'));
    document.querySelectorAll('.alarm').forEach(a => a.remove()); });
  const show = (view, k, done) => ev(([v, k, done]) => { DIARY_VIEW = v; DIARY_DONE = !!done;
    if (k) { DIARY_MONTH = k.slice(0, 7); DIARY_DAY = k; } renderDiary(); }, [view, k, done]);
  const rowOf = (id, occ) => ev(([id, occ]) => {
    const t = document.querySelector(`#diaryBody [data-done="${id}"]${occ ? `[data-occ="${occ}"]` : ':not([data-occ])'}`);
    if (!t) return null;
    const r = t.closest('.item');
    return { on: t.classList.contains('on'), text: r.innerText.replace(/\s+/g, ' '),
      pick: r.querySelectorAll('.pickrow.dly button').length }; }, [id, occ]);

  /* ------------------------------------------------------------------ */
  console.log('\nThe rule');
  const e = await ev(() => {
    const R = o => Object.assign({ every: 1, days: [], by: 'date', notin: [], until: null, skip: [], past: {}, reminds: [] }, o);
    const hits = (r, from, to) => { const out = []; for (let k = from; k <= to; k = rptPlus(k, 1)) if (rptHits(r, k)) out.push(k); return out; };
    // 1 Dec 2026 is a Tuesday, 30 Nov a Monday.
    const rubbish = R({ unit: 'week', every: 2, days: [2], start: '2026-12-01' });
    const recycling = R({ unit: 'week', every: 2, days: [2], start: '2026-12-08' });
    const karate = R({ unit: 'week', days: [1, 4], start: '2026-11-30' });
    const school = R({ unit: 'week', days: [5], start: '2026-12-04' });
    const committee = R({ unit: 'month', start: '2026-12-06', notin: [1] });
    const lastFri = R({ unit: 'month', by: 'last', start: '2026-11-27' });
    const firstTue = R({ unit: 'month', by: 'nth', start: '2026-12-01' });
    const end31 = R({ unit: 'month', start: '2027-01-31' });
    const leap = R({ unit: 'year', start: '2028-02-29' });
    const every3 = R({ unit: 'day', every: 3, start: '2026-12-01' });
    const until = R({ unit: 'week', every: 2, days: [2], start: '2026-12-01', until: '2026-12-31' });
    const skip = R({ unit: 'week', every: 2, days: [2], start: '2026-12-01', skip: ['2026-12-15'] });
    return {
      rubbish: hits(rubbish, '2026-11-30', '2027-01-12'), recycling: hits(recycling, '2026-11-30', '2027-01-12'),
      karate: hits(karate, '2026-11-30', '2026-12-13'), school: hits(school, '2026-11-30', '2026-12-20'),
      committee: hits(committee, '2026-12-01', '2027-03-31'), lastFri: hits(lastFri, '2026-11-01', '2027-01-31'),
      firstTue: hits(firstTue, '2026-12-01', '2027-02-28'), end31: hits(end31, '2027-01-01', '2027-04-30'),
      leap: hits(leap, '2028-01-01', '2032-12-31'), every3: hits(every3, '2026-12-01', '2026-12-10'),
      until: hits(until, '2026-12-01', '2027-02-28'), untilNext: rptNext(until, '2026-12-29'),
      skipNext: rptNext(skip, '2026-12-01'),
      says: [rubbish, karate, committee, lastFri, firstTue, until, every3, leap].map(rptSays),
      legacy: [rubbish, karate, committee, R({ unit: 'month', start: '2026-12-06' }), R({ unit: 'day', start: '2026-12-01' }), every3, firstTue].map(rptLegacy),
      short: [rubbish, karate, every3, leap].map(rptShort) };
  });
  ok('household rubbish: every other Tuesday', e.rubbish.join() === '2026-12-01,2026-12-15,2026-12-29,2027-01-12', e.rubbish.join());
  ok('recycling: the Tuesdays in between', e.recycling.join() === '2026-12-08,2026-12-22,2027-01-05', e.recycling.join());
  ok('karate: Mondays and Thursdays', e.karate.join() === '2026-11-30,2026-12-03,2026-12-07,2026-12-10', e.karate.join());
  ok('the school run: every Friday', e.school.join() === '2026-12-04,2026-12-11,2026-12-18', e.school.join());
  ok('committee: the 6th of every month, not in January', e.committee.join() === '2026-12-06,2027-02-06,2027-03-06', e.committee.join());
  ok('the last Friday, even in a month with five', e.lastFri.join() === '2026-11-27,2026-12-25,2027-01-29', e.lastFri.join());
  ok('the first Tuesday', e.firstTue.join() === '2026-12-01,2027-01-05,2027-02-02', e.firstTue.join());
  ok('the 31st is the last day in a short month', e.end31.join() === '2027-01-31,2027-02-28,2027-03-31,2027-04-30', e.end31.join());
  ok('29 February is the 28th in other years', e.leap.join() === '2028-02-29,2029-02-28,2030-02-28,2031-02-28,2032-02-29', e.leap.join());
  ok('every 3 days', e.every3.join() === '2026-12-01,2026-12-04,2026-12-07,2026-12-10', e.every3.join());
  ok('nothing after the end date', e.until.join() === '2026-12-01,2026-12-15,2026-12-29' && e.untilNext === null, e.until.join());
  ok('a skipped date is passed over', e.skipNext === '2026-12-29', e.skipNext);
  ok('in words', e.says.join(' | ') === ['Every 2 weeks on Tuesday', 'Every week on Monday and Thursday',
    'Every month on the 6th, not in January', 'Every month on the last Friday', 'Every month on the first Tuesday',
    'Every 2 weeks on Tuesday, until 31 December 2026', 'Every 3 days', 'Every year on 29 February'].join(' | '), e.says.join(' | '));
  ok('the old column gets the nearest word, or none', e.legacy.join() === 'fortnightly,none,none,monthly,daily,none,none', e.legacy.join());
  ok('short, for a row', e.short.join() === 'every 2 weeks,weekly,every 3 days,yearly', e.short.join());

  console.log('\nThe clocks changing');
  const c = await ev(() => {
    const r = { every: 1, unit: 'week', days: [6], by: 'date', notin: [], until: null, skip: [], past: {}, reminds: [],
      start: '2027-03-20', cur: '2027-03-20', time: '19:00', dur: 120 };
    const it = { kind: 'appointment', starts_at: '2027-03-20T19:00:00.000Z', ends_at: '2027-03-20T21:00:00.000Z', remind_mins: 60 };
    return { before: rptDates(it, r, '2027-03-27'), after: rptDates(it, r, '2027-04-03'),
      list: rptRemindList(it, r, new Date('2027-03-19T00:00:00Z')) };
  });
  ok('7pm stays 7pm after the clocks go forward', c.before.starts_at === '2027-03-27T19:00:00.000Z'
    && c.after.starts_at === '2027-04-03T18:00:00.000Z' && c.after.ends_at === '2027-04-03T20:00:00.000Z', JSON.stringify(c));
  ok('and so do the reminders, an hour before each',
    JSON.stringify(c.list.slice(0, 3)) === JSON.stringify([['2027-03-20T18:00:00.000Z', '2027-03-20T19:00:00.000Z'],
      ['2027-03-27T18:00:00.000Z', '2027-03-27T19:00:00.000Z'], ['2027-04-03T17:00:00.000Z', '2027-04-03T18:00:00.000Z']]),
    JSON.stringify(c.list.slice(0, 3)));
  ok('a list of the next ones, not every one for ever', c.list.length > 10 && c.list.length <= 40, c.list.length);

  // ML453: a day is midnight to midnight. Sunday 31 Oct 2027 is 25 hours long
  // (the clocks go back) and Sunday 28 Mar 2027 is 23 (they go forward).
  const dst = await ev(() => {
    const at = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi).toISOString();
    const late = { id: 99101, kind: 'appointment', title: 'Late', created_by: 'me',
      starts_at: at(2027, 10, 31, 23, 30), ends_at: at(2027, 10, 31, 23, 45) };
    const pills = { id: 99102, kind: 'todo', title: 'Pills', created_by: 'me', due_at: at(2027, 10, 27, 23, 30),
      rpt: { every: 1, unit: 'day', days: [], by: 'date', notin: [], until: null, skip: [], past: {}, reminds: [],
        start: '2027-10-27', cur: '2027-10-27', time: '23:30' } };
    const early = { id: 99103, kind: 'appointment', title: 'Early', created_by: 'me',
      starts_at: at(2027, 3, 29, 0, 30), ends_at: at(2027, 3, 29, 0, 45) };
    ITEMS.push(late, pills, early);
    const has = (y, m, d, id) => itemsOn(new Date(y, m - 1, d)).filter(x => x.id === id).map(x => x._occ || 'own');
    const out = { lateSun: has(2027, 10, 31, 99101), lateMon: has(2027, 11, 1, 99101),
      pillsSun: has(2027, 10, 31, 99102), pillsMon: has(2027, 11, 1, 99102),
      earlySun: has(2027, 3, 28, 99103), earlyMon: has(2027, 3, 29, 99103) };
    [late, pills, early].forEach(x => ITEMS.splice(ITEMS.indexOf(x), 1));
    return out;
  });
  ok('11:30pm on the Sunday the clocks go back is on that Sunday', dst.lateSun.length === 1 && !dst.lateMon.length, JSON.stringify(dst));
  ok('  and so is a daily one\'s, once a day', dst.pillsSun.join() === '2027-10-31' && dst.pillsMon.join() === '2027-11-01', JSON.stringify(dst));
  ok('half past midnight after the clocks go forward is on the Monday only', !dst.earlySun.length && dst.earlyMon.length === 1, JSON.stringify(dst));

  console.log('\nBrought up to date as it loads');
  const n = await ev(() => {
    const R = o => Object.assign({ every: 1, days: [], by: 'date', notin: [], until: null, skip: [], past: {}, reminds: [] }, o);
    const at = (k, h) => new Date(k + 'T' + h).toISOString();
    // A weekly appointment on Tuesday 5 Jan 2027, not ticked.
    const a = { kind: 'appointment', starts_at: at('2027-01-05', '19:00'), ends_at: at('2027-01-05', '21:00'),
      rpt: R({ unit: 'week', days: [2], start: '2027-01-05', cur: '2027-01-05', time: '19:00', dur: 120 }) };
    const a1 = JSON.parse(JSON.stringify(a)), a2 = JSON.parse(JSON.stringify(a));
    rptNorm(a1, new Date(2027, 0, 5, 23, 0)); rptNorm(a2, new Date(2027, 0, 6, 0, 1));
    // A weekly to-do due Tuesday 5 Jan, not done.
    const t = { kind: 'todo', due_at: at('2027-01-05', '07:00'),
      rpt: R({ unit: 'week', days: [2], start: '2027-01-05', cur: '2027-01-05', time: '07:00' }) };
    const t1 = JSON.parse(JSON.stringify(t)), t2 = JSON.parse(JSON.stringify(t));
    rptNorm(t1, new Date(2027, 0, 11, 23, 0)); rptNorm(t2, new Date(2027, 0, 12, 0, 1));
    // A daily to-do for Monday put off to Tuesday.
    const d = { kind: 'todo', due_at: at('2027-01-05', '10:00'),
      rpt: R({ unit: 'day', start: '2027-01-01', cur: '2027-01-04', time: '09:00' }) };
    const d1 = JSON.parse(JSON.stringify(d)), d2 = JSON.parse(JSON.stringify(d));
    rptNorm(d1, new Date(2027, 0, 5, 20, 0)); rptNorm(d2, new Date(2027, 0, 6, 8, 0));
    // The last one ticked off: the entry is finished.
    const l = { kind: 'todo', due_at: at('2027-01-05', '07:00'),
      rpt: R({ unit: 'week', days: [2], start: '2026-12-29', cur: '2027-01-05', until: '2027-01-05', time: '07:00', past: { '2027-01-05': 'done' } }) };
    rptNorm(l, new Date(2027, 0, 6, 9, 0));
    return { a1: a1.rpt.cur, a2: [a2.rpt.cur, a2.starts_at, a2.rpt.past['2027-01-05'] || null],
      t1: t1.rpt.cur, t2: [t2.rpt.cur, t2.due_at], d1: d1.rpt.cur, d2: [d2.rpt.cur, d2.due_at], l: !!l.done_at };
  });
  ok('an appointment stays until its day is over', n.a1 === '2027-01-05', n.a1);
  ok('  then the next one takes its place, the one gone by left as it was', n.a2[0] === '2027-01-12'
    && n.a2[1] === new Date(2027, 0, 12, 19, 0).toISOString() && n.a2[2] === null, JSON.stringify(n.a2));
  ok('a to-do not done stays overdue until the next one\'s day', n.t1 === '2027-01-05', n.t1);
  ok('  and then gives way to it', n.t2[0] === '2027-01-12' && n.t2[1] === new Date(2027, 0, 12, 7, 0).toISOString(), JSON.stringify(n.t2));
  ok('one put off past the next one\'s date stays through its own day', n.d1 === '2027-01-04', n.d1);
  ok('  and goes the day after', n.d2[0] === '2027-01-06' && n.d2[1] === new Date(2027, 0, 6, 9, 0).toISOString(), JSON.stringify(n.d2));
  ok('the last one ticked off finishes it', n.l === true);

  /* ------------------------------------------------------------------ */
  // Next month, so nothing in it is overdue.
  const K = await ev(() => {
    const t = new Date(), first = dayKeyOf(new Date(t.getFullYear(), t.getMonth() + 1, 1));
    const firstOf = dow => { let k = first; while (rptDow(k) !== dow) k = rptPlus(k, 1); return k; };
    const later = dayKeyOf(new Date(t.getFullYear(), t.getMonth() + 2, 1)), after = dayKeyOf(new Date(t.getFullYear(), t.getMonth() + 3, 1));
    return { today: dayKeyOf(t), tomorrow: dayKeyOf(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)),
      lastWeek: dayKeyOf(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 7)),
      T1: firstOf(2), M1: firstOf(1), W1: firstOf(3), six: first.slice(0, 8) + '06',
      six2: later.slice(0, 8) + '06', six3: after.slice(0, 8) + '06', laterMonth: +later.slice(5, 7) };
  });
  const plus = (k, n) => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const T15 = plus(K.T1, 14), M4 = plus(K.M1, 3);
  await ev(async ([K, T15, M4]) => {
    const at = (k, h) => new Date(k + 'T' + h).toISOString();
    const R = o => Object.assign({ every: 1, days: [], by: 'date', notin: [], until: null, skip: [], past: {}, reminds: [] }, o);
    window.__rows.items.push(
      { id: 961, kind: 'todo', title: 'Bins', created_by: 'me', due_at: at(K.T1, '07:00'), remind_mins: 60,
        repeat_every: 'fortnightly', updated_at: '2026-01-01',
        rpt: R({ unit: 'week', every: 2, days: [2], start: K.T1, cur: K.T1, time: '07:00' }) },
      { id: 962, kind: 'appointment', title: 'Karate', created_by: 'me', starts_at: at(K.M1, '16:00'), ends_at: at(K.M1, '17:00'),
        repeat_every: 'none', updated_at: '2026-01-01',
        rpt: R({ unit: 'week', days: [1, 4], start: K.M1, cur: K.M1, time: '16:00', dur: 60 }) },
      { id: 963, kind: 'appointment', title: 'Committee', created_by: 'me', starts_at: at(K.six, '19:00'), ends_at: at(K.six, '23:00'),
        repeat_every: 'none', updated_at: '2026-01-01',
        rpt: R({ unit: 'month', start: K.six, cur: K.six, notin: [K.laterMonth], time: '19:00', dur: 240 }) },
      { id: 964, kind: 'appointment', title: 'Choir', created_by: 'me', starts_at: at(K.lastWeek, '19:00'), ends_at: at(K.lastWeek, '21:00'),
        repeat_every: 'weekly', remind_mins: 30, updated_at: '2026-01-01' },
      { id: 965, kind: 'todo', title: 'Pills', created_by: 'me', due_at: at(K.today, '23:30'), repeat_every: 'daily', updated_at: '2026-01-01',
        rpt: R({ unit: 'day', start: K.today, cur: K.today, time: '23:30' }) });
    window.__writes.length = 0;
    await loadAll(); await new Promise(r => setTimeout(r, 300));
  }, [K, T15, M4]);

  console.log('\nThe old way switches over by itself');
  let ups = await writes('update');
  const choir = ups.find(w => w.where.some(x => x[1] === 'id' && x[2] === 964));
  const bins = ups.find(w => w.where.some(x => x[1] === 'id' && x[2] === 961));
  ok('a weekly appointment from before, its day gone, moves on to this week', !!choir && choir.patch.rpt.unit === 'week'
    && choir.patch.rpt.cur === K.today && choir.patch.starts_at === new Date(K.today + 'T19:00').toISOString()
    && !('repeat_every' in choir.patch), JSON.stringify(choir && choir.patch));
  ok('  with its reminders filled in, and only if it is still as loaded', !!choir && choir.patch.rpt.reminds.length > 10
    && choir.patch.remind_at === choir.patch.rpt.reminds[0][0] && choir.where.some(x => x[1] === 'updated_at'), JSON.stringify(choir && choir.where));
  ok('a repeating one with a reminder gets its list of the next ones', !!bins && bins.patch.rpt.reminds.length > 10
    && bins.patch.rpt.reminds[0][1] === new Date(K.T1 + 'T07:00').toISOString(), JSON.stringify(bins && bins.patch.rpt.reminds.slice(0, 2)));
  ok('nothing written for the ones with no reminder and nothing to move', ups.length === 2, ups.length);
  // As the database would have them, so the next load has nothing to do.
  await ev(async ups => { ups.forEach(w => Object.assign(window.__rows.items.find(x => x.id === w.where.find(y => y[1] === 'id')[2]),
    JSON.parse(JSON.stringify(w.patch)))); window.__writes.length = 0; await loadAll(); await new Promise(r => setTimeout(r, 200)); }, ups);
  ok('  and the next load writes nothing', (await writes('update')).length === 0, JSON.stringify(await writes('update')));
  ok('somebody else\'s is never written', await ev(async () => {
    window.__rows.items.push({ id: 969, kind: 'todo', title: 'Theirs', created_by: 'sandra', due_at: new Date(Date.now() - 9 * 864e5).toISOString(),
      repeat_every: 'weekly', remind_mins: 30, updated_at: '2026-01-01' });
    window.__writes.length = 0; await loadAll(); await new Promise(r => setTimeout(r, 200));
    const w = window.__writes.filter(x => x.op === 'update' && x.where.some(y => y[2] === 969)).length;
    window.__rows.items = window.__rows.items.filter(x => x.id !== 969); await loadAll(); return w === 0; }));

  console.log('\nEvery date on the calendars');
  await ev(() => openDiary()); await settle(300);
  await show('month', K.T1);
  let r = await rowOf(961);
  ok('the current one on its day, with +1 hr and Done', !!r && r.pick === 4 && /every 2 weeks/.test(r.text), JSON.stringify(r));
  await show('month', T15);
  r = await rowOf(961, T15);
  ok('two weeks on, the next, ticked off on its own', !!r && !r.on && r.pick === 0, JSON.stringify(r));
  await show('month', plus(K.T1, 7));
  ok('and not the week in between', !(await rowOf(961)) && !(await rowOf(961, plus(K.T1, 7))));
  await show('month', M4);
  ok('karate on the Thursday as well as the Monday', !!(await rowOf(962, M4)));
  await show('month', K.six);
  ok('committee on the 6th', !!(await rowOf(963)));
  await show('month', K.six2);
  ok('  but not in the month left out', !(await rowOf(963, K.six2)));
  await show('month', K.six3);
  ok('  and back the month after', !!(await rowOf(963, K.six3)));
  const dots = await ev(k => { DIARY_VIEW = 'month'; DIARY_MONTH = k.slice(0, 7); DIARY_DAY = null; renderDiary();
    return !!document.querySelector(`.mcell[data-day="${k}"] .dots i.a`); }, M4);
  ok('the month grid has its dot', dots);
  await show('week');
  ok('a daily one is on every day of the week', await ev(() => document.querySelectorAll('#diaryBody [data-done="965"]').length) === 7);
  const days = await ev(k => { DIARY_VIEW = 'days'; renderDiary(); return document.body.innerText.includes('Pills'); }, K.today);
  ok('and in Days', days);

  console.log('\nTicking one date');
  await show('month', T15);
  await clearWrites();
  await p.click(`[data-done="961"][data-occ="${T15}"]`); await settle(400);
  ups = await writes('update');
  const okTick = await ev(([w, T15]) => w.length === 1 && w[0].patch.rpt.past[T15] === 'done' && !('due_at' in w[0].patch)
    && !w[0].patch.rpt.reminds.some(x => dayKeyOf(new Date(x[1])) === T15), [ups, T15]);
  ok('ticks that date only, and its reminder comes off the list', okTick, JSON.stringify(ups.map(x => x.patch)));
  await applyLast(961);
  await show('month', T15);
  ok('a done to-do comes off the calendar', !(await rowOf(961, T15)));
  await show('list', null, true);
  r = await rowOf(961, T15);
  ok('and is under Finished, ticked', !!r && r.on, JSON.stringify(r));
  await clearWrites();
  await p.click(`[data-done="961"][data-occ="${T15}"]`); await settle(400);
  ups = await writes('update');
  ok('tapping it again unticks just that date', ups.length === 1 && !(T15 in ups[0].patch.rpt.past), JSON.stringify(ups.map(x => x.patch)));
  await applyLast(961);

  console.log('\nTicking the current one');
  await show('month', K.T1);
  await clearWrites();
  await p.click('[data-fin="961"]'); await settle(400);
  ups = await writes('update');
  ok('it is ticked off and the next one is waiting', ups.length === 1 && ups[0].patch.rpt.past[K.T1] === 'done'
    && ups[0].patch.rpt.cur === T15 && ups[0].patch.due_at === new Date(T15 + 'T07:00').toISOString()
    && !('done_at' in ups[0].patch), JSON.stringify(ups.map(x => x.patch)));
  ok('  and says when', /Done — moved to/.test(await said()), await said());
  await applyLast(961);
  await show('list', null, true);
  ok('the one ticked off is under Finished', !!(await rowOf(961, K.T1)));
  await show('month', K.T1);
  ok('  and off the calendar', !(await rowOf(961, K.T1)) && !(await rowOf(961)));

  console.log('\nPutting one off');
  await show('month', T15);
  await clearWrites();
  await p.click('[data-dly="961:24"]'); await settle(400);
  ups = await writes('update');
  ok('+1 day moves this one, and its reminder list with it', ups.length === 1
    && ups[0].patch.due_at === new Date(plus(T15, 1) + 'T07:00').toISOString()
    && ups[0].patch.rpt.reminds[0][1] === ups[0].patch.due_at && ups[0].patch.rpt.cur === T15, JSON.stringify(ups.map(x => x.patch)));

  console.log('\nThe form');
  await show('month', M4);
  await p.click(`[data-item="962"][data-occ="${M4}"]`); await settle(300);
  const f1 = await ev(() => { const f = $('itForm');
    return { unit: f.elements.rpt_unit.value, every: f.elements.rpt_every.value,
      days: [...f.querySelectorAll('[data-rday][aria-pressed="true"]')].map(x => x.dataset.rday).join(),
      say: $('rptSay').textContent, skip: ($('rptSkipOne') || {}).textContent || '',
      old: !!f.elements.repeat_every }; });
  ok('a weekly one opens with its days ticked', f1.unit === 'week' && f1.every === '1' && f1.days === '1,4', JSON.stringify(f1));
  ok('  says what it does', f1.say === 'Every week on Monday and Thursday.', f1.say);
  ok('  and offers to skip the date tapped', /^Skip Thursday \d+ \w+ only$/.test(f1.skip.trim()), f1.skip);
  ok('the old Repeat list has gone', !f1.old);
  await clearWrites();
  await p.click('#rptSkipOne'); await settle(400);
  ups = await writes('update');
  ok('Skip saves straight away: that date only', ups.length === 1 && ups[0].patch.rpt.skip.includes(M4)
    && !('starts_at' in ups[0].patch) && await ev(() => $('itemEd').classList.contains('hidden')), JSON.stringify(ups.map(x => x.patch)));
  ok('  and says so', /Skipped/.test(await said()), await said());
  await applyLast(962);
  await show('month', M4);
  ok('  it is off the calendar', !(await rowOf(962, M4)));
  await ev(() => openItem(ITEMS.find(x => x.id === 962))); await settle(200);
  ok('a skipped date can be put back from the form', await ev(k => !!document.querySelector(`[data-runskip="${k}"]`), M4));
  await clearWrites();
  await p.click(`[data-runskip="${M4}"]`); await settle(400);
  ups = await writes('update');
  ok('  which saves it', ups.length === 1 && !ups[0].patch.rpt.skip.includes(M4), JSON.stringify(ups.map(x => x.patch)));
  await applyLast(962);

  await ev(() => openItem(ITEMS.find(x => x.id === 962))); await settle(200);
  await clearWrites();
  await ev(() => { $('itForm').elements.status.value = 'done'; $('itSave').click(); }); await settle(500);
  ups = await writes('update');
  ok('Completed on the form ticks off that date and moves on', ups.length === 1 && ups[0].patch.rpt.past[K.M1] === 'done'
    && ups[0].patch.rpt.cur === M4 && ups[0].patch.status === null && ups[0].patch.done_at === null
    && ups[0].patch.starts_at === new Date(M4 + 'T16:00').toISOString(), JSON.stringify(ups.map(x => x.patch)));
  ok('  and says when the next one is', /Completed — the next one is/.test(await said()), await said());
  await closeAll();

  console.log('\nA new one');
  // It leaves out the month after next: never the month it starts in, whenever
  // the test is run (ML446: leaving out January failed every December).
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  const leaveOut = K.laterMonth, leaveOutName = MONTHS[leaveOut - 1];
  await ev(k => openItem(null, null, k, 'appointment'), K.six); await settle(200);
  const f2 = await ev(([k, m]) => { const f = $('itForm');
    f.elements.title.value = 'Committee meeting';
    const set = (n, v) => { f.elements[n].value = v; f.elements[n].dispatchEvent(new Event('input', { bubbles: true })); };
    set('starts_at', k + 'T19:00'); set('ends_at', k + 'T23:00');
    f.elements.rpt_unit.value = 'month'; f.elements.rpt_unit.dispatchEvent(new Event('change'));
    f.querySelector(`[data-rmon="${m}"]`).click();
    return { by: [...f.elements.rpt_by.options].map(o => o.textContent), say: $('rptSay').textContent,
      days: $('rptDaysW').style.display, months: $('rptNotW').style.display }; }, [K.six, leaveOut]);
  ok('monthly offers the date or the day', f2.by.length === 2 && f2.by[0] === 'On the 6th' && /^On the first \w+day$/.test(f2.by[1]), JSON.stringify(f2.by));
  ok('  no days of the week for a monthly one, but months to leave out', f2.days === 'none' && f2.months === '', JSON.stringify(f2));
  ok('  and says it', f2.say === `Every month on the 6th, not in ${leaveOutName}.`, f2.say);
  await clearWrites();
  await ev(() => $('itSave').click()); await settle(500);
  let ins = await writes('insert');
  const row = ins[0] && ins[0].rows;
  ok('saved with its rule', !!row && row.rpt.unit === 'month' && row.rpt.by === 'date' && row.rpt.notin.join() === String(leaveOut)
    && row.rpt.time === '19:00' && row.rpt.dur === 240 && row.rpt.cur === K.six && row.rpt.start === K.six
    && row.repeat_every === 'none', JSON.stringify(row && row.rpt));
  ok(`  and its reminders, none in ${leaveOutName}`, !!row && row.rpt.reminds.length >= 9
    && row.rpt.reminds.every(x => new Date(x[1]).getMonth() !== leaveOut - 1) && row.remind_at === new Date(new Date(K.six + 'T19:00') - 36e5).toISOString(),
    JSON.stringify(row && row.rpt.reminds.slice(0, 3)));

  await ev(k => openItem(null, null, k, 'todo'), K.W1); await settle(200);
  const f3 = await ev(k => { const f = $('itForm');
    f.elements.title.value = 'Recycling';
    f.elements.due_at.value = k + 'T09:00'; f.elements.due_at.dispatchEvent(new Event('input', { bubbles: true }));
    f.elements.rpt_unit.value = 'week'; f.elements.rpt_unit.dispatchEvent(new Event('change'));
    const first = [...f.querySelectorAll('[data-rday][aria-pressed="true"]')].map(x => x.dataset.rday).join();
    f.querySelector('[data-rday="2"]').click(); f.querySelector('[data-rday="3"]').click();
    f.elements.rpt_every.value = '2'; f.elements.rpt_every.dispatchEvent(new Event('change'));
    return { first, now: [...f.querySelectorAll('[data-rday][aria-pressed="true"]')].map(x => x.dataset.rday).join(),
      say: $('rptSay').textContent }; }, K.W1);
  ok('weekly starts on the form\'s own day', f3.first === '3', JSON.stringify(f3));
  ok('  a date that doesn\'t fit says when the first one is', f3.now === '2'
    && /^Every 2 weeks on Tuesday\. The first one is Tuesday \d+ \w+\.$/.test(f3.say), f3.say);
  await clearWrites();
  await ev(() => $('itSave').click()); await settle(500);
  ins = await writes('insert');
  ok('  and saves it on that date', !!ins[0] && ins[0].rows.due_at === new Date(plus(K.W1, 6) + 'T09:00').toISOString()
    && ins[0].rows.rpt.cur === plus(K.W1, 6) && ins[0].rows.repeat_every === 'fortnightly', JSON.stringify(ins[0] && ins[0].rows));
  ok('  saying so', /Saved\. The first one is/.test(await said()), await said());

  console.log('\nNo longer repeating');
  await ev(() => openItem(ITEMS.find(x => x.id === 961))); await settle(200);
  await clearWrites();
  await ev(() => { const f = $('itForm'); f.elements.rpt_unit.value = ''; f.elements.rpt_unit.dispatchEvent(new Event('change')); $('itSave').click(); });
  await settle(500);
  ups = await writes('update');
  ok('"Does not repeat" clears the rule', ups.length === 1 && ups[0].patch.rpt === null && ups[0].patch.repeat_every === 'none', JSON.stringify(ups.map(x => x.patch)));
  await ev(async () => { const x = window.__rows.items.find(r => r.id === 964); delete x.rpt; x.starts_at = new Date(Date.now() + 864e5).toISOString();
    x.ends_at = null; await loadAll(); openItem(ITEMS.find(r => r.id === 964)); }); await settle(200);
  await clearWrites();
  await ev(() => { const f = $('itForm'); f.elements.title.value = 'Choir (old)'; $('itSave').click(); }); await settle(500);
  ups = await writes('update');
  let sv = ups.filter(w => 'title' in w.patch);
  ok('one from before step 71, saved as it is, gets its rule', sv.length === 1 && sv[0].patch.rpt && sv[0].patch.rpt.unit === 'week'
    && sv[0].patch.repeat_every === 'weekly', JSON.stringify(sv.map(x => x.patch)));
  await ev(async () => { const x = window.__rows.items.find(r => r.id === 965); delete x.rpt; await loadAll(); openItem(ITEMS.find(r => r.id === 965)); });
  await settle(200);
  await clearWrites();
  await ev(() => { const f = $('itForm'); f.elements.rpt_unit.value = ''; f.elements.rpt_unit.dispatchEvent(new Event('change')); $('itSave').click(); });
  await settle(500);
  ups = await writes('update');
  sv = ups.filter(w => 'title' in w.patch);
  ok('  and stopping one of those sends no rule at all, so it saves before step 71', sv.length === 1 && !('rpt' in sv[0].patch)
    && sv[0].patch.repeat_every === 'none', JSON.stringify(sv.map(x => x.patch)));
  await ev(async () => { window.__rows.items.find(r => r.id === 965).rpt = { every: 1, unit: 'day', days: [], by: 'date', notin: [],
    until: null, skip: [], past: {}, reminds: [], start: dayKeyOf(new Date()), cur: dayKeyOf(new Date()), time: '23:30' }; await loadAll(); });

  console.log('\nToday');
  const br = await ev(k => { const l = briefItems(); return { tomorrow: l.some(x => x.id === 965 && x._occ === k),
    today: l.some(x => x.id === 965 && !x._v) }; }, K.tomorrow);
  ok('today\'s is on Today, and the next ones in the week ahead', br.today && br.tomorrow, JSON.stringify(br));
  const bocc = await ev(k => { BRIEF_WEEK = true; renderBrief(); const b = document.querySelector(`[data-briefi="965"][data-bocc="${k}"]`);
    if (!b) return 'no row'; b.click(); return $('rptSkipOne') ? $('rptSkipOne').textContent.trim() : 'no skip'; }, K.tomorrow);
  ok('  tapping one opens it, ready to skip that date', /^Skip \w+ \d+ \w+ only$/.test(bocc), bocc);
  await closeAll();

  console.log('\nReminders in the app, and sending it');
  const al = await ev(() => { const it = ITEMS.find(x => x.id === 961), l = it.rpt.reminds;
    showAlarm(Object.assign({}, it, { remind_at: l[1][0] }));
    const t = document.querySelector('.alarm p').textContent;
    return { t, n: l.length, want: whenText({ kind: 'todo', due_at: l[1][1] }) }; });
  ok('the alarm says the date it is for', al.t.startsWith(al.want), JSON.stringify(al));
  await closeAll();
  const appjs = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  ok('each reminder rings in the app, not just the first of a repeating one', /RUNG\.has\(it\.id\+'@'\+it\.remind_at\)/.test(appjs));
  const send = await ev(() => itemSendWhat(ITEMS.find(x => x.id === 962)).text);
  ok('sending one says how it repeats', /Every week on Monday and Thursday/.test(send), send);

  console.log('\nThe reminder sender');
  const ts = fs.readFileSync(path.join(__dirname, '..', 'database', 'send-reminders.ts'), 'utf8');
  const code = ts.slice(ts.indexOf('function remindsOf'), ts.indexOf('// ---------- Games'))
    .replace(/: \[string, string\]\[\]/g, '').replace(/: \[string, string\] \| null/g, '')
    .replace(/: string \| null/g, '').replace(/: any/g, '').replace(/: Date/g, '');
  const S = new Function(code + '; return { forReminder, nextReminder };')();
  const it = { kind: 'appointment', starts_at: '2027-01-04T16:00:00+00:00', remind_at: '2027-01-11T15:00:00+00:00',
    rpt: { unit: 'week', reminds: [['2027-01-04T15:00:00.000Z', '2027-01-04T16:00:00.000Z'],
      ['2027-01-11T15:00:00.000Z', '2027-01-11T16:00:00.000Z'], ['2027-01-18T15:00:00.000Z', '2027-01-18T16:00:00.000Z']] } };
  ok('it says the date the reminder is for', S.forReminder(it).starts_at === '2027-01-11T16:00:00.000Z');
  ok('  and moves on to the next one', S.nextReminder(it, new Date('2027-01-11T15:05:00Z')) === '2027-01-18T15:00:00.000Z');
  ok('  never one already gone, so it cannot loop', S.nextReminder(it, new Date('2027-01-18T15:00:00Z')) === null);
  ok('an ordinary one is sent once, as before', S.nextReminder({ remind_at: it.remind_at }, new Date()) === null
    && S.forReminder({ kind: 'todo', due_at: 'x', remind_at: it.remind_at }).due_at === 'x');
  ok('the sender writes the next reminder or marks it sent', /update\(next \? \{ remind_at: next, pushed_at: null \} : \{ pushed_at: new Date\(\)\.toISOString\(\) \}\)/.test(ts)
    && /whenText\(forReminder\(it\)\)/.test(ts));
  ok('no secrets in the sender', !/sb_secret|eyJ[A-Za-z0-9]{20}|"d":\s*"/.test(ts));

  console.log('\nOn a phone');
  for (const w of [320, 360, 390, 412]) {
    await p.setViewportSize({ width: w, height: 800 }); await settle(150);
    const g = await ev(() => { openItem(null, null, null, 'appointment');
      const f = $('itForm'); f.elements.rpt_unit.value = 'week'; f.elements.rpt_unit.dispatchEvent(new Event('change'));
      const box = $('fsRpt').getBoundingClientRect();
      const bs = [...f.querySelectorAll('[data-rday]'), ...f.querySelectorAll('[data-rmon]')].map(x => x.getBoundingClientRect());
      const days = bs.slice(0, 7);
      return { inside: bs.every(x => x.left >= box.left - 0.5 && x.right <= box.right + 0.5),
        oneLine: new Set(days.map(x => Math.round(x.top))).size === 1, tall: days.every(x => x.height >= 40),
        scroll: document.documentElement.scrollWidth - innerWidth }; });
    ok(`${w} wide: the seven days on one line, big enough to tap, nothing scrolls sideways`, g.inside && g.oneLine && g.tall && g.scroll <= 0, JSON.stringify(g));
    await closeAll();
  }
  await p.setViewportSize({ width: 390, height: 844 }); await settle(150);

  console.log('\nHelp and the version');
  const help = await ev(() => { openHelp(); const t = $('helpBody').textContent.replace(/\s+/g, ' ');
    document.querySelectorAll('.sheet:not(#diary)').forEach(s => s.classList.add('hidden')); return t; });
  ok('Help says how repeating works', /Repeating\. Under Repeat/.test(help) && /ticks off that date only/.test(help)
    && /Skip … only/.test(help), help.slice(help.indexOf('Repeating'), help.indexOf('Repeating') + 120));
  const vj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8'));
  const appVer = await ev(() => APP_VERSION), V = vj.history.find(h => h.version === '2026.11.30.1');
  ok('2026.11.30.1 is in version.json, and the page is the newest', !!V && V.changes.length === 3
    && vj.version === appVer && vj.history[0].version === appVer, appVer + ' / ' + vj.version);

  ok('no page errors', errors.length === 0, errors.join(' / '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
})();
