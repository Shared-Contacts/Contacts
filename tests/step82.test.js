// Step 82 (things to do on a trip, ML528, 23 Dec 2026) run for real in an
// in-memory Postgres (pglite), after steps 52 and 78 to 81 as on the live
// database: it runs, runs again safely, and its check shows 3 ticks. Then,
// signed in as each person in turn: who can see, add, change, tick and
// delete one; the ones with a time in the Calendar, kept in step, shared
// with the trip and gone when they go; no reminder once ticked; a contact
// one of them uses counting as in use, and blending moving it across; and
// the journeys and stays working as before.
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
  // The tables steps 52 and 78 to 81 lean on, with the columns they use.
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public to authenticated, anon;
    create table profiles (id uuid primary key, display_name text, my_contact_id bigint, partner_contact_id bigint);
    insert into profiles (id, display_name) values ('${U.me}', 'Me'), ('${U.sandra}', 'Sam'), ('${U.other}', 'Someone');
    alter table profiles enable row level security;
    create policy "own profile" on profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
    grant select, update on profiles to authenticated;
    create table contacts (id bigint primary key, created_by uuid references profiles on delete cascade, company text);
    create table contact_shares (contact_id bigint references contacts on delete cascade, user_id uuid, can_edit boolean,
      primary key (contact_id, user_id));
    create table contact_groups (contact_id bigint references contacts on delete cascade, group_id bigint, user_id uuid,
      primary key (contact_id, group_id, user_id));
    create table contact_favourites (contact_id bigint references contacts on delete cascade, user_id uuid,
      primary key (contact_id, user_id));
    create table contact_offers (id bigint generated always as identity primary key, source_id bigint);
    create table relationships (id bigint generated always as identity primary key, from_contact bigint references contacts on delete cascade,
      to_contact bigint references contacts on delete cascade, kind text);
    create table payees (id bigint generated always as identity primary key, contact_id bigint references contacts on delete set null);
    create table stuff (id bigint generated always as identity primary key, details jsonb not null default '{}');
    create table stuff_service (id bigint generated always as identity primary key, where_contact bigint references contacts on delete set null);
    create table log_days (id bigint generated always as identity primary key, buys jsonb);
    create function mine(cid bigint) returns boolean language sql stable as $$
      select exists (select 1 from contacts where id = cid and created_by = auth.uid()) $$;
    create function shared_to_me(cid bigint) returns boolean language sql stable as $$
      select exists (select 1 from contact_shares where contact_id = cid and user_id = auth.uid()) $$;
    create function shared_to_me_editable(cid bigint) returns boolean language sql stable as $$
      select exists (select 1 from contact_shares where contact_id = cid and user_id = auth.uid() and can_edit) $$;
    grant select, insert, update, delete on contacts to authenticated;
    insert into contacts values (1, '${U.me}', 'Seaview Motel'), (2, '${U.me}', 'Seaview Motel Ltd'), (3, '${U.me}', 'Unused');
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
    grant select, insert, update, delete on items, item_shares to authenticated;
    create schema storage;
    create table storage.objects (id bigint generated always as identity primary key, bucket_id text, name text,
      owner uuid default auth.uid());
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, delete on storage.objects to authenticated;`);
  for (const n of [52, 78, 79, 80, 81]) {
    let e = null; try { await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8')); } catch (x) { e = x.message; }
    ok(`step ${n} runs first`, !e, e);
  }
  const step = fs.readFileSync(path.join(DB, 'contacts-step82.sql'), 'utf8');
  let err = null;
  try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 82 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 3 lines, each with a tick', rows.length === 3 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 3 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  nothing in it but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step));

  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(sql, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const at = n => new Date(Date.now() + n * 3600000).toISOString();
  const plan = (trip, who, x = {}) => as(who, `insert into trip_plans (trip_id, created_by, what, day, from_time, to_time, tz, starts_at, ends_at,
      place, contact_id, phone, address, lat, lng, url, booking, booking_ref, cost, currency, notes, remind_mins)
    values ($1, $2, $3, $4, $5, $6, 'Pacific/Auckland', $7, $8, $9, $10, $11, $12, -38.6, 177.9, $13, $14, $15, $16, 'NZD', $17, $18) returning id`,
    [trip, U[who], x.what ?? 'Visit the gardens', x.day === undefined ? '2027-01-20' : x.day, x.from === undefined ? '10:00' : x.from,
      x.to === undefined ? '12:30' : x.to, x.at === undefined ? at(240) : x.at, x.till === undefined ? at(242.5) : x.till,
      x.place ?? 'Botanical Gardens', x.contact === undefined ? 1 : x.contact, '06 000 0000', '1 Garden Road, Gisborne',
      x.url === undefined ? 'https://example.com/gardens' : x.url, x.booking === undefined ? 'tobook' : x.booking, x.ref ?? null, x.cost ?? 40,
      x.notes ?? null, x.remind === undefined ? 60 : x.remind]);
  const itemOf = async id => { const s = (await q('select item_id from trip_plans where id = $1', [id]))[0];
    return s && s.item_id ? (await q('select * from items where id = $1', [s.item_id]))[0] : null; };
  const count = async t => (await q(`select count(*)::int as n from ${t}`))[0].n;

  console.log('\nThings to do, and who can see them');
  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'New Zealand at Christmas') returning id`, [U.me])).v;
  const P1 = (await plan(T, 'me')).v;
  ok('you can add something to do to your trip', !!P1);
  ok('  nobody else can see it yet', (await as('sandra', 'select * from trip_plans')).rows.length === 0);
  ok('  or add one to your trip', !!(await plan(T, 'sandra')).err);
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.sandra]);
  ok('shared with Sam: Sam sees it', (await as('sandra', 'select * from trip_plans')).rows.length === 1);
  const P2 = (await plan(T, 'sandra', { what: 'Dinner by the harbour', from: '19:00', to: null, at: at(249), till: null, contact: null })).v;
  ok('  and adds one', !!P2);
  let r = await as('sandra', 'update trip_plans set done = true where id = $1', [P1]);
  ok('  and ticks yours', !r.err && r.n === 1 && (await q('select done from trip_plans where id = $1', [P1]))[0].done === true, r.err);
  await as('me', 'update trip_plans set done = false where id = $1', [P1]);
  ok('  but not in someone else’s name', !!(await as('sandra', `insert into trip_plans (trip_id, created_by, what) values ($1, $2, 'x')`, [T, U.me])).err);
  ok('someone it isn’t shared with sees none of it, and cannot change or delete it',
    (await as('other', 'select * from trip_plans')).rows.length === 0
    && (await as('other', `update trip_plans set what = 'x' where id = $1`, [P1])).n === 0
    && (await as('other', 'delete from trip_plans where id = $1', [P1])).n === 0);
  const T2 = (await as('me', `insert into trips (owner_id, name) values ($1, 'Scotland') returning id`, [U.me])).v;
  ok('the app cannot move one to another trip, or point it at a Calendar entry',
    !!(await as('me', 'update trip_plans set trip_id = $1 where id = $2', [T2, P1])).err
    && !!(await as('me', 'update trip_plans set item_id = 1 where id = $1', [P1])).err);

  console.log('\nWhat it will take');
  const idea = (await plan(T, 'me', { what: 'See the rock slide', day: null, from: null, to: null, at: null, till: null, contact: null })).v;
  ok('an idea with no day', !!idea);
  const allday = (await plan(T, 'me', { what: 'Walk on the beach', from: null, to: null, at: at(230), till: at(253), contact: null })).v;
  ok('a day with no time', !!allday);
  ok('a time with no day is refused', !!(await plan(T, 'me', { day: null })).err);
  ok('  and a finishing time with no starting one', !!(await plan(T, 'me', { from: null })).err);
  ok('nothing to do, or only spaces, is refused', !!(await plan(T, 'me', { what: '   ' })).err);
  ok('a web address must be one: javascript: is refused', !!(await plan(T, 'me', { url: 'javascript:alert(1)' })).err);
  ok('booked "perhaps", or a day written 20/01/2027, is refused', !!(await plan(T, 'me', { booking: 'perhaps' })).err
    && !!(await plan(T, 'me', { day: '20/01/2027' })).err);

  console.log('\nThe ones with a time, in the Calendar');
  let it = await itemOf(P1);
  ok('one entry, in your name, from start to finish: "📍 Visit the gardens"', !!it && it.created_by === U.me && it.kind === 'appointment'
    && !it.all_day && it.title === '📍 Visit the gardens'
    && await (async () => { const s = (await q('select starts_at, ends_at from trip_plans where id = $1', [P1]))[0];
      return +new Date(it.starts_at) === +new Date(s.starts_at) && +new Date(it.ends_at) === +new Date(s.ends_at); })(), it && it.title);
  ok('  with where, the address, phone, Still to book and the website', it && /^Botanical Gardens$/m.test(it.notes)
    && /^1 Garden Road, Gisborne$/m.test(it.notes) && /^Phone 06 000 0000$/m.test(it.notes) && /^Still to book$/m.test(it.notes)
    && /^https:\/\/example\.com\/gardens$/m.test(it.notes) && /From the Travel tile: change it there\./.test(it.notes), it && it.notes);
  ok('  and a reminder an hour before', it && it.remind_mins === 60 && new Date(it.starts_at) - new Date(it.remind_at) === 3600000);
  ok('  Sam sees it too, without being able to change it', (await q('select * from item_shares where item_id = $1', [it.id]))
    .map(x => x.user_id + ':' + x.can_edit).join() === U.sandra + ':false');
  ok('Sam’s own: in the trip owner’s name, with no finishing time', await (async () => { const x = await itemOf(P2);
    return !!x && x.created_by === U.me && x.ends_at === null; })());
  ok('the idea, and the day with no time, are not in the Calendar', !(await itemOf(idea)) && !(await itemOf(allday)));
  await as('me', `update trip_plans set booking = 'booked', booking_ref = '7714', what = 'Visit the big gardens' where id = $1`, [P1]);
  let again = await itemOf(P1);
  ok('change it and the same entry changes', again && again.id === it.id && again.title === '📍 Visit the big gardens'
    && !/Still to book/.test(again.notes) && /Booking reference 7714/.test(again.notes), again && again.notes);
  await as('me', 'update trip_plans set cost = 45 where id = $1', [P1]);
  ok('  the cost changing leaves it alone', (await itemOf(P1)).id === it.id);
  await as('me', `update trip_plans set day = '2027-01-21', from_time = '09:00', to_time = null, starts_at = $2, ends_at = null where id = $1`, [idea, at(263)]);
  ok('give an idea a day and a time and it goes in', (await itemOf(idea) || {}).title === '📍 See the rock slide');
  await as('me', 'update trip_plans set from_time = null where id = $1', [idea]);
  ok('  take the time off and it goes', !(await itemOf(idea)));
  await as('me', 'update trip_plans set in_calendar = false where id = $1', [P1]);
  ok('switched off for the Calendar: its entry goes', !(await itemOf(P1)) && (await q('select * from items where id = $1', [it.id])).length === 0);
  await as('me', 'update trip_plans set in_calendar = true where id = $1', [P1]);
  it = await itemOf(P1);
  ok('  switched on again: a new entry, shared again', !!it && (await q('select * from item_shares where item_id = $1', [it.id])).length === 1);
  const old = (await plan(T, 'me', { what: 'Old visit', day: '2026-01-02', at: at(-48), till: at(-46), contact: null })).v;
  ok('one already over isn’t put in', !!old && !(await itemOf(old)));

  console.log('\nTicking it');
  await as('me', 'update trip_plans set done = true where id = $1', [P1]);
  again = await itemOf(P1);
  ok('ticked before its reminder: the entry stays, with no reminder', !!again && again.id === it.id && again.remind_at === null);
  await as('me', 'update trip_plans set done = false where id = $1', [P1]);
  again = await itemOf(P1);
  ok('  unticked: the reminder is back', !!again && +new Date(again.remind_at) === +new Date(it.remind_at));
  const near = (await plan(T, 'me', { what: 'Coffee', to: null, at: at(2), till: null, remind: 60, contact: null })).v;
  await as('me', 'update trip_plans set done = true where id = $1', [near]);
  await q(`update trip_plans set starts_at = now() + interval '10 minutes' where id = $1`, [near]);
  await as('me', 'update trip_plans set done = false where id = $1', [near]);
  ok('  but not once its time has gone by: no late reminder', (await itemOf(near)).remind_at === null, JSON.stringify(await itemOf(near)));
  const mine = (await itemOf(P1)).id;
  await as('me', 'delete from items where id = $1', [mine]);
  await q('delete from items where id = $1', [mine]);
  ok('its entry deleted by hand in the Calendar stays deleted', !(await itemOf(P1)));
  await as('me', 'update trip_plans set done = true where id = $1', [P1]);
  ok('  and ticking it does not put it back', !(await itemOf(P1)));
  await as('me', 'update trip_plans set done = false where id = $1', [P1]);
  ok('  nor unticking it', !(await itemOf(P1)));

  console.log('\nSharing the trip moves every entry: journeys, stays and things to do');
  const L = (await as('me', `insert into trip_legs (trip_id, created_by, how, from_place, to_place, dep_local, starts_at)
    values ($1, $2, 'plane', 'London', 'Auckland', '2027-01-17T21:30', $3) returning id`, [T, U.me, at(200)]));
  const S = (await as('me', `insert into trip_stays (trip_id, created_by, place, in_local, out_local, starts_at, ends_at)
    values ($1, $2, 'Seaview Motel', '2027-01-19T14:00', '2027-02-01T10:00', $3, $4) returning id`, [T, U.me, at(220), at(500)]));
  ok('a journey and a stay still go in as before', !L.err && !S.err
    && !!(await q('select item_id from trip_legs where id = $1', [L.v]))[0].item_id
    && !!(await q('select item_id from trip_stays where id = $1', [S.v]))[0].item_id, L.err || S.err);
  const entries = (await q(`select item_id from trip_legs where item_id is not null union select item_id from trip_stays where item_id is not null
    union select item_id from trip_plans where item_id is not null`)).length;
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.other]);
  ok('shared with someone else: they get all of them', entries === 4
    && (await q('select count(*)::int as n from item_shares where user_id = $1', [U.other]))[0].n === entries, String(entries));
  await as('me', 'delete from trip_shares where trip_id = $1 and user_id = $2', [T, U.other]);
  ok('  and lose them when it isn’t any more', (await q('select count(*)::int as n from item_shares where user_id = $1', [U.other]))[0].n === 0);

  console.log('\nA contact with something to do is in use');
  await as('me', 'update trip_stays set contact_id = 1 where id = $1', [S.v]);
  const u = (await q('select contact_use_counts(1) as u'))[0].u;
  ok('it counts as used, beside a stay', u.plans === 1 && u.stays === 1, JSON.stringify(u));
  ok('  and wears the link mark', (await as('me', 'select * from linked_contacts()')).rows.map(x => Number(Object.values(x)[0])).includes(1));
  r = await as('me', 'delete from contacts where id = 1');
  ok('  so it can’t be deleted', /CONTACT IN USE/.test(r.err || ''), r.err);
  r = await as('me', 'select merge_contacts(2, 1)');
  ok('blended into another: both move across', !r.err && (await q('select contact_id from trip_plans where id = $1', [P1]))[0].contact_id === 2
    && (await q('select contact_id from trip_stays where id = $1', [S.v]))[0].contact_id === 2, r.err);
  ok('  a contact with nothing to do counts none', !(await q('select contact_use_counts(3) as u'))[0].u.plans);

  console.log('\nDeleting');
  const was = (await itemOf(P2)).id;
  r = await as('sandra', 'delete from trip_plans where id = $1', [P2]);
  ok('one deleted: its entry goes', !r.err && r.n === 1 && (await q('select * from items where id = $1', [was])).length === 0, r.err);
  r = await as('me', 'delete from trips where id = $1', [T]);
  ok('the whole trip deleted: everything on it goes, and every entry', !r.err && await count('trip_plans') === 0
    && await count('trip_stays') === 0 && await count('trip_legs') === 0 && await count('items') === 0, r.err);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
