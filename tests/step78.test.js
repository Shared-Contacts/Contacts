// Step 78 (Travel, ML488, 7 Dec 2026) run for real in an in-memory Postgres
// (pglite), with the Calendar's items and item_shares as the live database
// has them: it runs, runs again safely, and its check shows 4 ticks. Then,
// signed in as each person in turn: who can see, add to, change and delete
// a trip and its journeys; each journey coming up in the Calendar by
// itself, kept in step when it changes, shared with the trip, and gone when
// it goes; and the app unable to point a journey at someone else's
// Calendar entry.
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
  const step = fs.readFileSync(path.join(DB, 'contacts-step78.sql'), 'utf8');
  let err = null;
  try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 78 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 4 lines, each with a tick', rows.length === 4 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 4 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));

  // Signed in as someone, as the app is: the authenticated role, row by row security and all.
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
      arr_local, arr_tz, starts_at, ends_at, service, booking_ref, cost, currency, notes, remind_mins)
    values ($1, $2, $3, $4, $5, $6::jsonb, $7, 'Europe/London', $8, 'Pacific/Auckland', $9, $10, $11, $12, $13, 'GBP', $14, $15) returning id`,
    [trip, U[who], x.how || 'plane', x.from ?? 'London Heathrow', x.to ?? 'Auckland', JSON.stringify(x.stops || [{ name: 'Singapore', lat: 1.36, lng: 103.99 }]),
      '2026-12-17T21:30', '2026-12-19T06:10', x.at || day(10), x.till || day(11.5), x.service ?? 'NZ1, Air New Zealand', x.ref ?? 'ABC123', x.cost ?? 1234.5,
      x.notes ?? null, x.remind === undefined ? 180 : x.remind]);
  const itemOf = async id => { const l = (await q('select item_id from trip_legs where id = $1', [id]))[0];
    return l && l.item_id ? (await q('select * from items where id = $1', [l.item_id]))[0] : null; };

  console.log('\nA trip, and who can see it');
  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'New Zealand at Christmas') returning id`, [U.me])).v;
  ok('you can start a trip', !!T);
  ok('  not one in someone else’s name', !!(await as('me', `insert into trips (owner_id, name) values ($1, 'x')`, [U.sandra])).err);
  const L1 = (await leg(T, 'me')).v;
  ok('you can add a journey to it', !!L1);
  ok('  nobody else can see your trip or its journeys', (await as('sandra', 'select * from trips')).rows.length === 0
    && (await as('sandra', 'select * from trip_legs')).rows.length === 0);
  ok('  or add a journey to it', !!(await leg(T, 'sandra')).err);
  let r = await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.sandra]);
  ok('share it with Sandra', !r.err, r.err);
  ok('  she can see it and its journeys', (await as('sandra', 'select * from trips')).rows.length === 1
    && (await as('sandra', 'select * from trip_legs')).rows.length === 1);
  const L2 = (await leg(T, 'sandra', { from: 'Auckland', to: 'Gisborne', stops: [], service: 'NZ5017', ref: 'XYZ9', cost: 99, at: day(12), till: day(12.05), remind: 60 })).v;
  ok('  and add one of her own', !!L2);
  r = await as('sandra', `update trip_legs set notes = 'Window seat' where id = $1`, [L1]);
  ok('  and change yours', !r.err && r.n === 1 && (await q('select notes from trip_legs where id = $1', [L1]))[0].notes === 'Window seat', r.err);
  ok('  but not rename the trip, share it, or delete it', (await as('sandra', `update trips set name = 'Mine' where id = $1`, [T])).n === 0
    && !!(await as('sandra', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.other])).err
    && (await as('sandra', 'delete from trips where id = $1', [T])).n === 0
    && (await q('select name from trips where id = $1', [T]))[0].name === 'New Zealand at Christmas');
  ok('  nor in someone else’s name', !!(await as('sandra', `insert into trip_legs (trip_id, created_by, to_place) values ($1, $2, 'x')`, [T, U.me])).err);
  ok('someone it isn’t shared with sees none of it', (await as('other', 'select * from trips')).rows.length === 0
    && (await as('other', 'select * from trip_legs')).rows.length === 0 && (await as('other', 'select * from trip_shares')).rows.length === 0);
  ok('  and cannot change or delete a journey', (await as('other', `update trip_legs set notes = 'x' where id = $1`, [L1])).n === 0
    && (await as('other', 'delete from trip_legs where id = $1', [L1])).n === 0);

  console.log('\nEach journey coming up, in the Calendar');
  let it = await itemOf(L1);
  ok('your flight is in the Calendar, in your name', !!it && it.created_by === U.me && it.kind === 'appointment' && !it.all_day);
  ok('  "✈️ Flight to Auckland", at the time it leaves', it && it.title === '✈️ Flight to Auckland'
    && new Date(it.starts_at).getTime() === new Date((await q('select starts_at from trip_legs where id = $1', [L1]))[0].starts_at).getTime(), it && it.title);
  ok('  with where from, the stops, the flight and the booking reference', it && /From London Heathrow/.test(it.notes) && /Stopping at Singapore/.test(it.notes)
    && /NZ1, Air New Zealand/.test(it.notes) && /Booking reference ABC123/.test(it.notes) && /Window seat/.test(it.notes)
    && /From the Travel tile: change it there\./.test(it.notes), it && it.notes);
  ok('  and a reminder three hours before', it && it.remind_mins === 180
    && new Date(it.starts_at).getTime() - new Date(it.remind_at).getTime() === 3 * 3600000);
  ok('  Sandra sees it too, without being able to change it', (await q('select * from item_shares where item_id = $1', [it.id])).map(x => x.user_id + ':' + x.can_edit).join() === U.sandra + ':false');
  const it2 = await itemOf(L2);
  ok('Sandra’s journey on your trip: in the Calendar in your name, as the trip is yours, and shared with her',
    !!it2 && it2.created_by === U.me && it2.title === '✈️ Flight to Gisborne' && it2.remind_mins === 60
    && (await q('select user_id from item_shares where item_id = $1', [it2.id])).map(x => x.user_id).join() === U.sandra);
  const before = it;
  await db.query('update items set pushed_at = now() where id = $1', [it.id]);
  r = await as('me', `update trip_legs set notes = 'Aisle seat' where id = $1`, [L1]);
  it = await itemOf(L1);
  ok('changing the notes changes the entry, and keeps a reminder already sent as sent', !r.err && it.id === before.id && /Aisle seat/.test(it.notes) && !!it.pushed_at, r.err);
  r = await as('me', `update trip_legs set starts_at = $2, ends_at = $3 where id = $1`, [L1, day(20), day(21.5)]);
  it = await itemOf(L1);
  ok('a new time moves the entry and its reminder, ready to be sent again', !r.err && it.id === before.id
    && Math.abs(new Date(it.starts_at).getTime() - new Date(day(20)).getTime()) < 5000 && it.pushed_at === null
    && new Date(it.starts_at).getTime() - new Date(it.remind_at).getTime() === 3 * 3600000, r.err || JSON.stringify(it));
  r = await as('me', `update trip_legs set how = 'train', to_place = 'Manchester', remind_mins = null where id = $1`, [L1]);
  it = await itemOf(L1);
  ok('by train to Manchester, no reminder: "🚆 Train to Manchester", with none', !r.err && it.title === '🚆 Train to Manchester' && it.remind_at === null && it.remind_mins === null, r.err || JSON.stringify(it));
  r = await as('me', 'update trip_legs set in_calendar = false where id = $1', [L1]);
  ok('out of the Calendar: its entry goes', !r.err && !(await itemOf(L1)) && (await q('select * from items where id = $1', [before.id])).length === 0
    && (await q('select * from item_shares where item_id = $1', [before.id])).length === 0, r.err);
  r = await as('me', 'update trip_legs set in_calendar = true where id = $1', [L1]);
  it = await itemOf(L1);
  ok('  back in: a new entry, shared with Sandra again', !r.err && !!it && it.id !== before.id
    && (await q('select user_id from item_shares where item_id = $1', [it.id])).length === 1, r.err);
  const L3 = (await leg(T, 'me', { to: 'Rotorua', at: day(-30), till: day(-29.9) })).v;
  ok('a journey already over when it is written down: not in the Calendar', !!L3 && !(await itemOf(L3)));
  const L4 = (await as('me', `insert into trip_legs (trip_id, created_by, to_place) values ($1, $2, 'Napier') returning id`, [T, U.me])).v;
  ok('one with no date yet: not in the Calendar', !!L4 && !(await itemOf(L4)));
  await as('me', 'update trip_legs set starts_at = $2 where id = $1', [L4, day(30)]);
  ok('  given a date: in it', (await itemOf(L4))?.title === '✈️ Flight to Napier');
  await as('me', 'update trip_legs set starts_at = null where id = $1', [L4]);
  ok('  the date taken away again: out of it', !(await itemOf(L4)));

  console.log('\nOnly the database says which entry is a journey’s');
  const mine = (await as('sandra', `insert into items (created_by, kind, title, starts_at) values ($1, 'appointment', 'Dentist', $2) returning id`, [U.sandra, day(3)])).v;
  ok('the app cannot point a journey at another Calendar entry', !!(await as('me', 'update trip_legs set item_id = $2 where id = $1', [L1, mine])).err);
  ok('  nor make one with it', !!(await as('me', `insert into trip_legs (trip_id, created_by, to_place, item_id) values ($1, $2, 'x', $3)`, [T, U.me, mine])).err);
  ok('  nor move a journey to another trip', !!(await as('me', 'update trip_legs set trip_id = $2 where id = $1', [L1, T])).err);
  ok('  so the dentist is left alone', (await q('select title from items where id = $1', [mine]))[0]?.title === 'Dentist');

  console.log('\nSharing, and deleting');
  const T2 = (await as('me', `insert into trips (owner_id, name) values ($1, 'Scotland') returning id`, [U.me])).v;
  const L5 = (await leg(T2, 'me', { from: 'London Euston', to: 'Glasgow', how: 'train', stops: [] })).v;
  const it5 = await itemOf(L5);
  ok('a trip not shared: only you see its Calendar entry', (await q('select * from item_shares where item_id = $1', [it5.id])).length === 0);
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T2, U.sandra]);
  ok('  shared afterwards: she sees the entries already there', (await q('select user_id from item_shares where item_id = $1', [it5.id])).map(x => x.user_id).join() === U.sandra);
  await as('me', 'delete from trip_shares where trip_id = $1 and user_id = $2', [T2, U.sandra]);
  ok('  no longer shared: nor does she', (await q('select * from item_shares where item_id = $1', [it5.id])).length === 0);
  await db.query('delete from items where id = $1', [it5.id]);
  ok('an entry deleted in the Calendar: the journey stays, without it', (await q('select item_id from trip_legs where id = $1', [L5]))[0].item_id === null);
  r = await as('me', `update trip_legs set notes = 'Sleeper' where id = $1`, [L5]);
  ok('  changing the journey puts it back', !r.err && !!(await itemOf(L5)), r.err);
  const it1 = await itemOf(L1);
  r = await as('sandra', 'delete from trip_legs where id = $1', [L1]);
  ok('a journey deleted: its Calendar entry goes too, whoever deletes it', !r.err && r.n === 1 && (await q('select * from items where id = $1', [it1.id])).length === 0, r.err);
  const left = (await q('select item_id from trip_legs where trip_id = $1 and item_id is not null', [T])).map(x => x.item_id);
  r = await as('me', 'delete from trips where id = $1', [T]);
  ok('the trip deleted: its journeys and their Calendar entries go', !r.err && left.length > 0
    && (await q('select * from trip_legs where trip_id = $1', [T])).length === 0
    && (await q('select * from items where id = any($1::bigint[])', [left])).length === 0
    && (await q('select * from trip_shares where trip_id = $1', [T])).length === 0, r.err || JSON.stringify(left));
  ok('  and nothing else', (await q('select title from items where id = $1', [mine]))[0]?.title === 'Dentist' && !!(await itemOf(L5)));
  ok('stops must be a list', !!(await as('me', `insert into trip_legs (trip_id, created_by, stops) values ($1, $2, '{}'::jsonb)`, [T2, U.me])).err);
  ok('signed out, nothing at all', await db.transaction(async tx => { await tx.query('set local role anon');
    try { await tx.query('select * from trip_legs'); return false; } catch (e) { return /permission denied/.test(e.message); } }));

  ok('no names, emails, phone numbers or secrets in the step file',
    !/@[a-z0-9-]+\.[a-z]|\b0\d{9,10}\b|\+44|sb_secret|service_role|eyJ[A-Za-z0-9]{20}|Barry|Sandra|Teutenberg/i.test(step));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
