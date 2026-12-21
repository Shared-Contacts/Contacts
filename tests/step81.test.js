// Step 81 (somewhere to stay on a trip, ML527, 22 Dec 2026) run for real in
// an in-memory Postgres (pglite), after steps 52, 78, 79 and 80 as on the
// live database: it runs, runs again safely, and its check shows 4 ticks.
// Then, signed in as each person in turn: who can see, add, change and
// delete a stay; each stay coming up in the Calendar as one entry from
// check-in to check-out, kept in step, shared with the trip and gone when
// it goes; everyone's own review; a hotel in Contacts with a stay counting
// as in use, and blending two contacts moving the stay across.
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
  // The tables steps 52 and 78 to 80 lean on, with the columns they use.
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
  for (const n of [52, 78, 79, 80]) {
    let e = null; try { await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8')); } catch (x) { e = x.message; }
    ok(`step ${n} runs first`, !e, e);
  }
  const step = fs.readFileSync(path.join(DB, 'contacts-step81.sql'), 'utf8');
  let err = null;
  try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 81 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 4 lines, each with a tick', rows.length === 4 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 4 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  nothing in it but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step.replace(/auth\.uid|trip_stays?_?\w*/g, '')));

  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(sql, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const day = n => new Date(Date.now() + n * 86400000).toISOString();
  const stay = (trip, who, x = {}) => as(who, `insert into trip_stays (trip_id, created_by, kind, place, contact_id, phone, address, lat, lng, tz,
      in_local, out_local, starts_at, ends_at, room, booking_ref, cost, currency, paid, notes, remind_mins)
    values ($1, $2, $3, $4, $5, $6, $7, -38.67, 178.02, 'Pacific/Auckland', $8, $9, $10, $11, $12, $13, $14, 'NZD', $15, $16, $17) returning id`,
    [trip, U[who], x.kind || 'motel', x.place ?? 'Seaview Motel', x.contact === undefined ? 1 : x.contact, '06 000 0000',
      '1 Marine Parade, Gisborne', x.inL ?? '2026-12-21T14:00', x.outL ?? '2027-01-03T10:00', x.at || day(10), x.till || day(23),
      x.room ?? '6', x.ref ?? 'SV-1', x.cost ?? 1690, x.paid ?? false, x.notes ?? null, x.remind === undefined ? 180 : x.remind]);
  const itemOf = async id => { const s = (await q('select item_id from trip_stays where id = $1', [id]))[0];
    return s && s.item_id ? (await q('select * from items where id = $1', [s.item_id]))[0] : null; };

  console.log('\nSomewhere to stay, and who can see it');
  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'New Zealand at Christmas') returning id`, [U.me])).v;
  const S1 = (await stay(T, 'me')).v;
  ok('you can add a stay to your trip', !!S1);
  ok('  nobody else can see it yet', (await as('sandra', 'select * from trip_stays')).rows.length === 0);
  ok('  or add one to your trip', !!(await stay(T, 'sandra')).err);
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.sandra]);
  ok('shared with Sam: Sam sees it', (await as('sandra', 'select * from trip_stays')).rows.length === 1);
  const S2 = (await stay(T, 'sandra', { kind: 'hotel', place: 'Harbourside Hotel', contact: null, inL: '2026-12-19T15:00', outL: '2026-12-21T11:00',
    at: day(8), till: day(10), room: '412', ref: 'HH9', cost: 420, paid: true })).v;
  ok('  and adds one of her own', !!S2);
  let r = await as('sandra', `update trip_stays set room = '7' where id = $1`, [S1]);
  ok('  and changes yours', !r.err && r.n === 1 && (await q('select room from trip_stays where id = $1', [S1]))[0].room === '7', r.err);
  ok('  but not in someone else’s name', !!(await as('sandra', `insert into trip_stays (trip_id, created_by, place) values ($1, $2, 'x')`, [T, U.me])).err);
  ok('someone it isn’t shared with sees none of it, and cannot change or delete it',
    (await as('other', 'select * from trip_stays')).rows.length === 0
    && (await as('other', `update trip_stays set room = 'x' where id = $1`, [S1])).n === 0
    && (await as('other', 'delete from trip_stays where id = $1', [S1])).n === 0);
  const T2 = (await as('me', `insert into trips (owner_id, name) values ($1, 'Scotland') returning id`, [U.me])).v;
  ok('the app cannot move a stay to another trip', !!(await as('me', 'update trip_stays set trip_id = $1 where id = $2', [T2, S1])).err
    && (await q('select trip_id from trip_stays where id = $1', [S1]))[0].trip_id === T);
  ok('  or point it at a Calendar entry', !!(await as('me', 'update trip_stays set item_id = 1 where id = $1', [S1])).err);
  ok('a kind it doesn’t know, or a time that isn’t one, is refused',
    !!(await stay(T, 'me', { kind: 'castle' })).err && !!(await stay(T, 'me', { inL: '21/12/2026' })).err);

  console.log('\nEach stay coming up, in the Calendar');
  let it = await itemOf(S1);
  ok('one entry, in your name, from check-in to check-out', !!it && it.created_by === U.me && it.kind === 'appointment' && !it.all_day
    && await (async () => { const s = (await q('select starts_at, ends_at from trip_stays where id = $1', [S1]))[0];
      return +new Date(it.starts_at) === +new Date(s.starts_at) && +new Date(it.ends_at) === +new Date(s.ends_at); })());
  ok('  "🛏️ Staying at Seaview Motel"', it && it.title === '🛏️ Staying at Seaview Motel', it && it.title);
  ok('  with the check-in time, check-out day and time, room, address, phone and booking reference', it
    && /^Check in 14:00$/m.test(it.notes) && /^Check out Sun 3 Jan, 10:00$/m.test(it.notes) && /^Room 7$/m.test(it.notes)
    && /1 Marine Parade, Gisborne/.test(it.notes) && /Phone 06 000 0000/.test(it.notes) && /Booking reference SV-1/.test(it.notes)
    && /From the Travel tile: change it there\./.test(it.notes), it && it.notes);
  ok('  and a reminder three hours before check-in', it && it.remind_mins === 180
    && new Date(it.starts_at).getTime() - new Date(it.remind_at).getTime() === 3 * 3600000);
  ok('  Sam sees it too, without being able to change it', (await q('select * from item_shares where item_id = $1', [it.id]))
    .map(x => x.user_id + ':' + x.can_edit).join() === U.sandra + ':false');
  const it2 = await itemOf(S2);
  ok('Sam’s stay on your trip: in your name and shared with Sam', !!it2 && it2.created_by === U.me
    && it2.title === '🛏️ Staying at Harbourside Hotel' && (await q('select user_id from item_shares where item_id = $1', [it2.id])).map(x => x.user_id).join() === U.sandra);
  const till = day(24);
  await as('me', `update trip_stays set out_local = '2027-01-04T10:00', ends_at = $2 where id = $1`, [S1, till]);
  let again = await itemOf(S1);
  ok('change the stay and the same entry changes', again && again.id === it.id && /Check out Mon 4 Jan, 10:00/.test(again.notes)
    && new Date(again.ends_at).getTime() === new Date(till).getTime(), again && again.notes);
  await as('me', 'update trip_stays set cost = 1800, paid = true where id = $1', [S1]);
  ok('  the cost or paid changing leaves the entry alone', (await itemOf(S1)).id === it.id);
  await as('me', 'update trip_stays set in_calendar = false where id = $1', [S1]);
  ok('taken out of the Calendar: its entry goes', !(await itemOf(S1)) && (await q('select * from items where id = $1', [it.id])).length === 0);
  await as('me', 'update trip_stays set in_calendar = true where id = $1', [S1]);
  it = await itemOf(S1);
  ok('  put back: a new entry, shared again', !!it && (await q('select user_id from item_shares where item_id = $1', [it.id])).length === 1);
  const S3 = (await stay(T, 'me', { place: 'Old Inn', at: day(-10), till: day(-8), inL: '2026-12-01T14:00', outL: '2026-12-03T10:00' })).v;
  ok('a stay already over isn’t put in the Calendar', !!S3 && !(await itemOf(S3)));
  const S4 = (await stay(T, 'me', { place: '', kind: 'campsite', contact: null })).v;
  ok('a campsite with no name: "⛺ Somewhere to stay"', (await itemOf(S4)).title === '⛺ Somewhere to stay');

  console.log('\nSharing the trip moves the stays’ entries too');
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.other]);
  ok('shared with someone else: they get every stay’s entry', (await q('select count(*)::int as n from item_shares where user_id = $1', [U.other]))[0].n === 3);
  await as('me', 'delete from trip_shares where trip_id = $1 and user_id = $2', [T, U.other]);
  ok('  and lose them when it isn’t any more', (await q('select count(*)::int as n from item_shares where user_id = $1', [U.other]))[0].n === 0);

  console.log('\nEveryone’s own review');
  r = await as('me', `insert into trip_stay_reviews (stay_id, user_id, stars, words, again) values ($1, $2, 4, 'Quiet and clean', 'yes')
    on conflict (stay_id, user_id) do update set stars = excluded.stars, words = excluded.words, again = excluded.again returning id`, [S1, U.me]);
  const R1 = r.v;
  ok('you can give it stars, words and Would go back', !!R1, r.err);
  r = await as('me', `insert into trip_stay_reviews (stay_id, user_id, stars, words, again) values ($1, $2, 5, 'Better than I said', 'yes')
    on conflict (stay_id, user_id) do update set stars = excluded.stars, words = excluded.words, again = excluded.again`, [S1, U.me]);
  ok('  and change it (saved over, not a second one)', !r.err && (await q('select stars from trip_stay_reviews where stay_id = $1', [S1])).map(x => x.stars).join() === '5', r.err);
  ok('Sam writes their own', !(await as('sandra', `insert into trip_stay_reviews (stay_id, user_id, stars, again) values ($1, $2, 3, 'maybe')`, [S1, U.sandra])).err);
  ok('  and sees yours', (await as('sandra', 'select * from trip_stay_reviews where stay_id = $1', [S1])).rows.length === 2);
  ok('  but cannot change it, delete it or write one in your name',
    (await as('sandra', `update trip_stay_reviews set stars = 1 where id = $1`, [R1])).n === 0
    && (await as('sandra', `delete from trip_stay_reviews where id = $1`, [R1])).n === 0
    && !!(await as('sandra', `insert into trip_stay_reviews (stay_id, user_id, stars) values ($1, $2, 1)`, [S2, U.me])).err);
  ok('someone the trip isn’t shared with sees no reviews, and cannot write one',
    (await as('other', 'select * from trip_stay_reviews')).rows.length === 0
    && !!(await as('other', `insert into trip_stay_reviews (stay_id, user_id, stars) values ($1, $2, 2)`, [S1, U.other])).err);
  await as('me', 'update trip_stay_reviews set stay_id = $1 where id = $2', [S2, R1]);
  ok('a review stays on its stay', (await q('select stay_id from trip_stay_reviews where id = $1', [R1]))[0].stay_id === S1);
  ok('six stars, or "perhaps", is refused', !!(await as('me', `update trip_stay_reviews set stars = 6 where id = $1`, [R1])).err
    && !!(await as('me', `update trip_stay_reviews set again = 'perhaps' where id = $1`, [R1])).err);

  console.log('\nA hotel in Contacts with a stay is in use');
  ok('it counts as used: 2 stays (Seaview Motel twice)', (await q('select contact_use_counts(1) as u'))[0].u.stays === 2);
  ok('  and wears the link mark', (await as('me', 'select * from linked_contacts()')).rows.map(x => Number(Object.values(x)[0])).includes(1));
  r = await as('me', 'delete from contacts where id = 1');
  ok('  so it can’t be deleted', /CONTACT IN USE/.test(r.err || '') && (await q('select * from contacts where id = 1')).length === 1, r.err);
  r = await as('me', 'select merge_contacts(2, 1)');
  ok('blended into another: the stay moves across', !r.err && (await q('select contact_id from trip_stays where id = $1', [S1]))[0].contact_id === 2
    && (await q('select * from contacts where id = 1')).length === 0, r.err);
  ok('  a contact with no stay counts none', !(await q('select contact_use_counts(3) as u'))[0].u.stays);

  console.log('\nDeleting');
  const was = (await itemOf(S2)).id;
  r = await as('sandra', 'delete from trip_stays where id = $1', [S2]);
  ok('a stay deleted: its entry goes', !r.err && r.n === 1 && (await q('select * from items where id = $1', [was])).length === 0, r.err);
  const items = (await q('select item_id from trip_stays where trip_id = $1 and item_id is not null', [T])).map(x => x.item_id);
  r = await as('me', 'delete from trips where id = $1', [T]);
  ok('the whole trip deleted: its stays, reviews and entries go with it', !r.err
    && (await q('select count(*)::int as n from trip_stays'))[0].n === 0 && (await q('select count(*)::int as n from trip_stay_reviews'))[0].n === 0
    && (await q('select count(*)::int as n from items where id = any($1)', [items]))[0].n === 0, r.err);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
