// Step 79 (seats, and who is travelling, ML502, 10 Dec 2026) run for real in
// an in-memory Postgres (pglite), after step 78 as on the live database: it
// runs, runs again safely, and its check shows 3 ticks. Then, signed in as
// the app is: the seats, how many are travelling and who, saved on a
// journey and shown in its Calendar entry, kept in step when they change;
// the limits on each; and step 78's Calendar part otherwise as it was.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const DB = path.join(__dirname, '..', 'database');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  other: '00000000-0000-0000-0000-00000000000c' };
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };

(async () => {
  const db = new PGlite();
  // The Calendar's tables, with every column the live ones have (steps 11, 14, 38, 54 and 71).
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public to authenticated, anon;
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}'), ('${U.other}');
    create table contacts (id bigint primary key);
    create function touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
    create table items (
      id bigint generated always as identity primary key,
      created_by uuid not null references profiles on delete cascade,
      kind text not null check (kind in ('appointment','todo')),
      title text not null, notes text, contact_id bigint references contacts on delete set null,
      starts_at timestamptz, ends_at timestamptz, all_day boolean not null default false,
      due_at timestamptz, due_from timestamptz, remind_at timestamptz, remind_mins int,
      repeat_every text default 'none', done_at timestamptz,
      created_at timestamptz default now(), updated_at timestamptz default now(),
      pushed_at timestamptz, away text, status text, rpt jsonb);
    create trigger items_touch before update on items for each row execute function touch_updated_at();
    create table item_shares (item_id bigint not null references items on delete cascade,
      user_id uuid not null references profiles on delete cascade, can_edit boolean not null default true,
      primary key (item_id, user_id));
    grant select, insert, update, delete on items, item_shares to authenticated;`);
  for (const n of [78, 79]) {
    let e = null; try { await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8')); } catch (x) { e = x.message; }
    ok(`step ${n} runs`, !e, e);
  }
  const step = fs.readFileSync(path.join(DB, 'contacts-step79.sql'), 'utf8');
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 3 lines, each with a tick', rows.length === 3 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 3 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));

  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(sql, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const day = n => new Date(Date.now() + n * 86400000).toISOString();
  const leg = (trip, who, x = {}) => as(who, `insert into trip_legs (trip_id, created_by, how, from_place, to_place, stops, dep_local, dep_tz,
      arr_local, arr_tz, starts_at, ends_at, service, booking_ref, seats, people, who, remind_mins)
    values ($1, $2, 'plane', 'London Heathrow', 'Auckland', '[{"name":"Singapore","lat":1.36,"lng":103.99}]'::jsonb, '2026-12-17T21:30', 'Europe/London',
      '2026-12-19T06:10', 'Pacific/Auckland', $3, $4, 'NZ1, Air New Zealand', 'ABC123', $5, $6, $7, 180) returning id`,
    [trip, U[who], day(10), day(11.5), x.seats ?? null, x.people ?? null, x.who ?? null]);
  const itemOf = async id => { const l = (await q('select item_id from trip_legs where id = $1', [id]))[0];
    return l && l.item_id ? (await q('select * from items where id = $1', [l.item_id]))[0] : null; };
  const lines = it => (it && it.notes || '').split('\n');

  console.log('\nThe seats, and who is travelling');
  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'New Zealand at Christmas') returning id`, [U.me])).v;
  const L1 = (await leg(T, 'me', { seats: ' 32A, 32B ', people: 2, who: 'Alex, Sam' })).v;
  const l1 = (await q('select seats, people, who from trip_legs where id = $1', [L1]))[0] || {};
  ok('saved on the journey', !!L1 && l1.seats === ' 32A, 32B ' && l1.people === 2 && l1.who === 'Alex, Sam', JSON.stringify(l1));
  let it = await itemOf(L1);
  ok('  and in its Calendar entry, under the flight: "Seats 32A, 32B" and "Travelling: 2 people (Alex, Sam)"', !!it
    && lines(it).join('|') === 'From London Heathrow|Stopping at Singapore|NZ1, Air New Zealand|Seats 32A, 32B|Travelling: 2 people (Alex, Sam)|Booking reference ABC123|From the Travel tile: change it there.',
    it && it.notes);
  ok('  the title as before', it && it.title === '✈️ Flight to Auckland', it && it.title);
  let r = await as('me', `update trip_legs set seats = '14C' where id = $1`, [L1]);
  it = await itemOf(L1);
  ok('changing only the seats changes the Calendar entry too', !r.err && lines(it).includes('Seats 14C') && !lines(it).includes('Seats 32A, 32B'), r.err || (it && it.notes));
  r = await as('me', `update trip_legs set people = 1, who = null where id = $1`, [L1]);
  it = await itemOf(L1);
  ok('  one person, no names: "Travelling: 1 person"', !r.err && lines(it).includes('Travelling: 1 person'), r.err || (it && it.notes));
  r = await as('me', `update trip_legs set people = null, who = 'Alex' where id = $1`, [L1]);
  it = await itemOf(L1);
  ok('  names, no number: "Travelling: Alex"', !r.err && lines(it).includes('Travelling: Alex'), r.err || (it && it.notes));
  const L2 = (await leg(T, 'me')).v;
  it = await itemOf(L2);
  ok('a journey with none of them: no Seats or Travelling line', !!it && !/Seats|Travelling/.test(it.notes), it && it.notes);
  r = await as('me', `update trip_legs set seats = '   ', who = '' where id = $1`, [L2]);
  it = await itemOf(L2);
  ok('  nor with only spaces in them', !r.err && !/Seats|Travelling/.test(it.notes), r.err || (it && it.notes));

  console.log('\nLimits');
  r = await as('me', `update trip_legs set people = 0 where id = $1`, [L2]);
  ok('no fewer than 1 person', !!r.err && /people_range/.test(r.err), r.err);
  r = await as('me', `update trip_legs set people = 100 where id = $1`, [L2]);
  ok('  nor more than 99', !!r.err && /people_range/.test(r.err), r.err);
  r = await as('me', `update trip_legs set seats = $2 where id = $1`, [L2, 'A'.repeat(201)]);
  ok('seats: up to 200 letters', !!r.err && /seats_len/.test(r.err), r.err);
  r = await as('me', `update trip_legs set who = $2 where id = $1`, [L2, 'A'.repeat(501)]);
  ok('who: up to 500', !!r.err && /who_len/.test(r.err), r.err);

  console.log('\nSharing, and the rest of step 78 as it was');
  await as('me', `insert into trip_shares (trip_id, user_id) values ($1, $2)`, [T, U.sandra]);
  r = await as('sandra', `update trip_legs set seats = '40K', people = 2, who = 'Sandra, Alex' where id = $1 returning id`, [L2]);
  it = await itemOf(L2);
  ok('someone the trip is shared with can fill them in too', !r.err && r.rows.length === 1 && lines(it).includes('Travelling: 2 people (Sandra, Alex)'), r.err || (it && it.notes));
  ok('  and still sees the Calendar entry', (await as('sandra', 'select count(*)::int as n from item_shares where item_id = $1 and user_id = $2', [it.id, U.sandra])).v === 1);
  r = await as('other', `update trip_legs set seats = '1A' where id = $1 returning id`, [L2]);
  ok('somebody else cannot', !r.err && r.rows.length === 0);
  r = await as('me', `update trip_legs set item_id = 1 where id = $1`, [L2]);
  ok('the app still cannot point a journey at a Calendar entry', !!r.err && /permission denied/.test(r.err), r.err);
  r = await as('me', `update trip_legs set in_calendar = false where id = $1`, [L1]);
  ok('out of the Calendar: its entry goes, as before', !r.err && (await itemOf(L1)) === null);
  ok('  function still not callable by the app', (await q(`select has_function_privilege('authenticated', 'trip_leg_calendar()', 'execute') as x`))[0].x === false);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
