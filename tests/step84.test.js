// Step 84 (29 Dec 2026: Completed on journeys and stays, who a trip is for,
// and Backgammon's doubles and hits) run for real in an in-memory Postgres
// (pglite), after the steps it stands on, as on the live database: it runs,
// runs again safely, and its check shows 4 ticks. Then, signed in as each
// person: ticking on the trip completes the Calendar entry and the other way
// round; names on the Calendar titles, kept in step; and a random game of
// Backgammon whose counts are checked against counting them here.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), vm = require('vm'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const ctx = {}; vm.createContext(ctx);
const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
vm.runInContext(page.slice(page.indexOf('/* ---------- the rules ----------'), page.indexOf('/* ---------- the board ----------'))
  + '\nthis.E={bgSide,bgPlays};', ctx);
const E = ctx.E;
const DB = path.join(__dirname, '..', 'database');
const sql = n => fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8');
// The tables these steps lean on, taken from step 82's own test so the two agree.
const src82 = fs.readFileSync(path.join(__dirname, 'step82.test.js'), 'utf8');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  other: '00000000-0000-0000-0000-00000000000c' };
const BASE = new Function('U', 'return `' + src82.split('await db.exec(`')[1].split('`);')[0] + '`')(U);
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
let seed = 777; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

(async () => {
  const db = new PGlite();
  await db.exec(BASE);
  for (const n of [52, 78, 79, 80, 81, 82, 57, 58, 60, 69, 73, 74, 77]) {
    try { await db.exec(sql(n)); } catch (e) { ok(`step ${n} runs first`, false, e.message); }
  }
  const as = async (who, s, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(s, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const q = async (s, args) => (await db.query(s, args)).rows;
  const at = h => new Date(Date.now() + h * 3600000).toISOString();
  const leg = (trip, x = {}) => as('me', `insert into trip_legs (trip_id, created_by, how, from_place, to_place, dep_local, arr_local, starts_at, ends_at, who, remind_mins)
    values ($1, $2, 'plane', 'Here', $3, '2027-01-01T10:00', '2027-01-01T12:00', $4, $5, $6, 180) returning id`,
    [trip, U.me, x.to ?? 'There', x.at ?? at(48), x.till ?? at(50), x.who ?? null]);
  const stay = trip => as('me', `insert into trip_stays (trip_id, created_by, kind, place, in_local, out_local, tz, starts_at, ends_at)
    values ($1, $2, 'hotel', 'Seaview', '2027-01-01T16:00', '2027-01-03T10:00', 'Europe/London', $3, $4) returning id`, [trip, U.me, at(55), at(90)]);
  const plan = trip => as('me', `insert into trip_plans (trip_id, created_by, what, day, from_time, tz, starts_at, remind_mins)
    values ($1, $2, 'Gardens', '2027-01-02', '10:00', 'Europe/London', $3, 60) returning id`, [trip, U.me, at(72)]);
  const item = async (t, id) => (await q(`select i.* from items i join ${t} x on x.item_id = i.id where x.id = $1`, [id]))[0];
  const done = async (t, id) => (await q(`select done from ${t} where id = $1`, [id]))[0].done;

  // Made before the step: one thing ticked on the trip, one entry completed in the Calendar.
  const T0 = (await as('me', `insert into trips (owner_id, name) values ($1, 'Before') returning id`, [U.me])).v;
  const L0 = (await leg(T0)).v, P0 = (await plan(T0)).v;
  await db.query(`update items set done_at = now(), status = 'done' where id = (select item_id from trip_legs where id = $1)`, [L0]);
  await as('me', 'update trip_plans set done = true where id = $1', [P0]);
  const G0 = Number((await as('me', 'select new_backgammon($1::uuid[]) as v', [[U.me, U.sandra]])).v);
  await db.query('update games set turn_no = 9 where id = $1', [G0]);

  const step = sql(84);
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 84 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 4 lines, each with a tick', rows.length === 4 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 4 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  nothing in it but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step));
  ok('a journey whose Calendar entry was completed before is ticked now', await done('trip_legs', L0) === true);
  ok('a thing to do ticked before has its Calendar entry completed now', !!(await item('trip_plans', P0)).done_at);

  console.log('\nCompleted');
  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'Trip') returning id`, [U.me])).v;
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.sandra]);
  const ids = { trip_legs: (await leg(T)).v, trip_stays: (await stay(T)).v, trip_plans: (await plan(T)).v };
  for (const [t, id] of Object.entries(ids)) {
    let r = await as('sandra', `update ${t} set done = true where id = $1`, [id]);
    let i = await item(t, id);
    ok(`${t}: ticked by someone it is shared with, and its entry is completed`, !r.err && r.n === 1 && !!i.done_at && i.status === 'done', r.err);
    r = await as('me', `update ${t} set done = false where id = $1`, [id]); i = await item(t, id);
    ok('  unticked: the entry is open again', !r.err && !i.done_at && !i.status, r.err || JSON.stringify(i));
    await db.query(`update items set done_at = now(), status = 'done' where id = $1`, [i.id]);
    ok('  completed in the Calendar: ticked on the trip', await done(t, id) === true);
    await db.query(`update items set done_at = null, status = null where id = $1`, [i.id]);
    ok('  opened again in the Calendar: unticked', await done(t, id) === false && !(await item(t, id)).done_at);
    await db.query(`update items set done_at = now(), status = 'missed' where id = $1`, [i.id]);
    ok('  Missed stays Missed', await done(t, id) === true && (await item(t, id)).status === 'missed');
    await db.query(`update items set done_at = null, status = null where id = $1`, [i.id]);
  }
  const gone = (await leg(T)).v;
  await db.query('delete from items where id = (select item_id from trip_legs where id = $1)', [gone]);
  await as('me', 'update trip_legs set done = true where id = $1', [gone]);
  ok('ticking one whose entry was deleted does not put it back', !(await item('trip_legs', gone)) && await done('trip_legs', gone));
  ok('someone it isn’t shared with can’t tick it', (await as('other', 'update trip_legs set done = true where id = $1', [ids.trip_legs])).n === 0);

  console.log('\nWho it is for');
  const title = async t => (await item(t, ids[t])).title;
  ok('nobody named: the titles as before', await title('trip_legs') === '✈️ Flight to There' && await title('trip_plans') === '📍 Gardens');
  const before = await item('trip_legs', ids.trip_legs);
  let r = await as('me', 'update trips set who = $1::jsonb where id = $2', [JSON.stringify([{ id: 1, name: 'Alex Smith' }]), T]);
  ok('one person: their first name on every entry, so on the notification', !r.err && await title('trip_legs') === '✈️ Flight to There · Alex'
    && await title('trip_stays') === '🛏️ Staying at Seaview · Alex' && await title('trip_plans') === '📍 Gardens · Alex', r.err || await title('trip_stays'));
  const after = await item('trip_legs', ids.trip_legs);
  ok('  the reminder and the notes left as they were', String(before.remind_at) === String(after.remind_at) && before.notes === after.notes);
  await as('me', 'update trips set who = $1::jsonb where id = $2', [JSON.stringify([{ name: 'Alex Smith' }, { name: 'Jo Jones' }, { name: 'Lee Low' }]), T]);
  ok('three people: Alex, Jo and Lee', await title('trip_legs') === '✈️ Flight to There · Alex, Jo and Lee');
  await as('me', `update trip_legs set who = 'Pat Brown, Jo Jones' where id = $1`, [ids.trip_legs]);
  ok('a journey with its own names uses those', await title('trip_legs') === '✈️ Flight to There · Pat and Jo' && /Alex/.test(await title('trip_stays')));
  await as('me', `update trips set who = '[]' where id = $1`, [T]);
  ok('nobody again: the names come off', await title('trip_stays') === '🛏️ Staying at Seaview');
  ok('only whoever made the trip can say who it is for', (await as('sandra', `update trips set who = '[{"name":"X"}]' where id = $1`, [T])).n === 0);
  ok('only a list will do', !!(await as('me', `update trips set who = '{}' where id = $1`, [T])).err);
  r = await as('me', 'delete from trips where id = $1', [T]);
  ok('the trip deleted: its entries go', !r.err && (await q(`select 1 from items where title like '%There%'`)).length === 1, r.err);

  console.log('\nBackgammon');
  const G = Number((await as('me', 'select new_backgammon($1::uuid[], false, false) as v', [[U.me, U.sandra]])).v);
  const want = { dbl: [0, 0], hit: [0, 0] }; let bad = '', gm, turns = 0;
  for (let i = 0; i < 400; i++) {
    gm = (await q('select * from games where id = $1', [G]))[0]; if (gm.status !== 'playing') break;
    const who = gm.turn === 0 ? 'me' : 'sandra';
    if (!gm.board.dice) { await as(who, 'select bg_roll($1, $2)', [G, gm.turn_no]); gm = (await q('select * from games where id = $1', [G]))[0]; }
    const { a, b } = E.bgSide(gm.board, gm.turn), plays = E.bgPlays(a, b, gm.board.dice), p = plays[Math.floor(rnd() * plays.length)];
    const x = await as(who, 'select bg_move($1, $2, $3::jsonb)', [G, gm.turn_no, JSON.stringify(p.steps.map(s => [s[0], s[1]]))]);
    if (x.err) { bad = x.err; break; }
    turns++;
    if (gm.board.dice[0] === gm.board.dice[1]) want.dbl[gm.turn]++;
    want.hit[gm.turn] += p.steps.filter(s => s[3]).length;
  }
  ok(`a whole game (${turns} turns): the doubles and hits counted for each side`, !bad && gm.status === 'ended'
    && JSON.stringify(gm.board.stats.dbl) === JSON.stringify(want.dbl) && JSON.stringify(gm.board.stats.hit) === JSON.stringify(want.hit)
    && want.dbl[0] + want.dbl[1] > 0 && want.hit[0] + want.hit[1] > 0, bad || JSON.stringify([gm.board.stats, want]));
  const g0 = (await q('select * from games where id = $1', [G0]))[0], w0 = g0.turn === 0 ? 'me' : 'sandra';
  const p0 = E.bgPlays(E.bgSide(g0.board, g0.turn).a, E.bgSide(g0.board, g0.turn).b, g0.board.dice)[0];
  const m0 = await as(w0, 'select bg_move($1, $2, $3::jsonb)', [G0, 9, JSON.stringify(p0.steps.map(s => [s[0], s[1]]))]);
  ok('a game under way before: plays on, not half counted', !m0.err && !(await q('select board from games where id = $1', [G0]))[0].board.stats, m0.err);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
