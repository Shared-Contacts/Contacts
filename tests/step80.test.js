// Step 80 (a trip's tickets, documents and photos, ML509, and the places
// on the Time zones tile, ML505; 10 Dec 2026) run for real in an in-memory
// Postgres (pglite), after steps 78 and 79 as on the live database: it
// runs, runs again safely, and its check shows 4 ticks. Then, signed in as
// the app is: who can see a trip's files, add them and take them off, in
// the table and in the photos store (stood in for here by a table with
// the same name and columns); the limits; a deleted trip taking its files'
// rows with it; and your places kept on your profile, within their limits.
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
  // The Calendar's tables, as step 78 needs them, and the photos store.
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public to authenticated, anon;
    create table profiles (id uuid primary key, display_name text);
    insert into profiles values ('${U.me}', 'Me'), ('${U.sandra}', 'Sandra'), ('${U.other}', 'Someone');
    alter table profiles enable row level security;
    create policy "own profile" on profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
    grant select, update on profiles to authenticated;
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
    grant select, insert, update, delete on items, item_shares to authenticated;
    create schema storage;
    create table storage.objects (id bigint generated always as identity primary key, bucket_id text, name text,
      owner uuid default auth.uid());
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, delete on storage.objects to authenticated;`);
  for (const n of [78, 79, 80]) {
    let e = null; try { await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8')); } catch (x) { e = x.message; }
    ok(`step ${n} runs`, !e, e);
  }
  const step = fs.readFileSync(path.join(DB, 'contacts-step80.sql'), 'utf8');
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 4 lines, each with a tick', rows.length === 4 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 4 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  nothing in it but the step: no emails or keys', !/@|eyJ[A-Za-z0-9]|service_role|REMINDER_SECRET/.test(step));

  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(sql, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const file = (who, trip, name, kind = 'pdf', by = who) => as(who,
    `insert into trip_files (trip_id, path, name, kind, created_by) values ($1, $2, $3, $4, $5) returning id`,
    [trip, `trv/${U[by]}/${name}.${kind === 'pdf' ? 'pdf' : 'jpg'}`, name, kind, U[by]]);
  const store = (who, name) => as(who, `insert into storage.objects (bucket_id, name) values ('photos', $1) returning id`, [name]);
  const seen = async (who, tbl = 'trip_files') => (await as(who, `select count(*)::int as n from ${tbl === 'objects' ? 'storage.objects' : tbl}`)).v;

  console.log('\nA trip\'s tickets, documents and photos');
  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'New Zealand at Christmas') returning id`, [U.me])).v;
  let r = await file('me', T, 'Boarding pass');
  const F1 = r.v;
  ok('the trip\'s owner adds a PDF', !r.err && !!F1, r.err);
  r = await store('me', `trv/${U.me}/Boarding pass.pdf`);
  ok('  and its file goes in the photos store, in their own folder', !r.err, r.err);
  ok('  with when, and who added it', (await q('select created_by, created_at from trip_files where id = $1', [F1]))[0].created_by === U.me);
  ok('somebody the trip is not shared with cannot see it', await seen('sandra') === 0 && await seen('sandra', 'objects') === 0);
  r = await file('sandra', T, 'Mine');
  ok('  nor add to it', !!r.err && /row-level security/.test(r.err), r.err);

  await as('me', `insert into trip_shares (trip_id, user_id) values ($1, $2)`, [T, U.sandra]);
  ok('shared: they see it, and its file in the store', await seen('sandra') === 1 && await seen('sandra', 'objects') === 1);
  r = await file('sandra', T, 'Harbour', 'photo');
  const F2 = r.v;
  ok('  and can add a photo of their own', !r.err && !!F2, r.err);
  r = await store('sandra', `trv/${U.sandra}/Harbour.jpg`);
  ok('  into their own folder in the store', !r.err, r.err);
  r = await store('sandra', `trv/${U.me}/Sneaky.jpg`);
  ok('  but not into anyone else\'s', !!r.err && /row-level security/.test(r.err), r.err);
  r = await file('sandra', T, 'Sneaky', 'photo', 'me');
  ok('  nor add one as if someone else had', !!r.err && /row-level security/.test(r.err), r.err);
  r = await as('sandra', `insert into trip_files (trip_id, path, name, kind, created_by) values ($1, $2, 'x', 'pdf', $3)`,
    [T, `trv/${U.me}/x.pdf`, U.sandra]);
  ok('  nor point at a file in someone else\'s folder', !!r.err, r.err);
  ok('the owner sees both, and both files', await seen('me') === 2 && await seen('me', 'objects') === 2);
  ok('somebody else sees neither', await seen('other') === 0 && await seen('other', 'objects') === 0);

  console.log('\nLimits');
  r = await file('me', T, 'Virus', 'exe');
  ok('a photo or a PDF only', !!r.err && /trip_files_kind/.test(r.err), r.err);
  r = await as('me', `insert into trip_files (trip_id, path, name, kind, created_by) values ($1, $2, $3, 'pdf', $4)`,
    [T, `trv/${U.me}/long.pdf`, 'A'.repeat(201), U.me]);
  ok('a name up to 200 letters', !!r.err && /trip_files_name_len/.test(r.err), r.err);
  r = await file('me', T, 'Boarding pass');
  ok('one row for each file', !!r.err && /unique|duplicate/i.test(r.err), r.err);
  r = await as('me', `update trip_files set name = 'Changed' where id = $1`, [F1]);
  ok('added and taken off, never changed', !!r.err && /permission denied/.test(r.err), r.err);
  r = await as('me', `insert into trip_files (id, trip_id, path, name, kind, created_by) overriding system value values (999, $1, $2, 'x', 'pdf', $3)`,
    [T, `trv/${U.me}/id.pdf`, U.me]);
  ok('  and the app cannot choose a row\'s number', !!r.err && /permission denied/.test(r.err), r.err);

  console.log('\nTaking them off');
  r = await as('sandra', `delete from trip_files where id = $1 returning id`, [F1]);
  ok('someone it is shared with cannot take off the owner\'s', !r.err && r.rows.length === 0);
  r = await as('sandra', `delete from storage.objects where name = $1 returning id`, [`trv/${U.me}/Boarding pass.pdf`]);
  ok('  nor its file in the store', !r.err && r.rows.length === 0);
  r = await as('me', `delete from storage.objects where name = $1 returning id`, [`trv/${U.sandra}/Harbour.jpg`]);
  ok('the trip\'s owner can take out someone else\'s file', !r.err && r.rows.length === 1, r.err);
  r = await as('me', `delete from trip_files where id = $1 returning id`, [F2]);
  ok('  and its row', !r.err && r.rows.length === 1, r.err);
  const F3 = (await file('sandra', T, 'Ferry ticket')).v;
  await store('sandra', `trv/${U.sandra}/Ferry ticket.pdf`);
  r = await as('sandra', `delete from storage.objects where name = $1 returning id`, [`trv/${U.sandra}/Ferry ticket.pdf`]);
  ok('whoever added one can take it out', !r.err && r.rows.length === 1, r.err);
  r = await as('sandra', `delete from trip_files where id = $1 returning id`, [F3]);
  ok('  and its row', !r.err && r.rows.length === 1, r.err);

  const F4 = (await file('sandra', T, 'Hotel')).v;
  await store('sandra', `trv/${U.sandra}/Hotel.pdf`);
  await as('me', `delete from trip_shares where trip_id = $1 and user_id = $2`, [T, U.sandra]);
  ok('no longer shared: they no longer see the trip\'s files', await seen('sandra') === 0);
  ok('  only the ones in their own folder in the store', (await as('sandra', 'select name from storage.objects')).rows.map(x => x.name).join() === `trv/${U.sandra}/Hotel.pdf`);
  ok('  and the owner still sees what they added', await seen('me') === 2);
  r = await as('me', `delete from trips where id = $1`, [T]);
  ok('a deleted trip takes the rows of its files with it', !r.err && (await q('select count(*)::int as n from trip_files'))[0].n === 0, r.err);
  ok('the store functions cannot be called by someone signed out', (await q(`select has_function_privilege('anon', 'trip_file_seen_by_me(text)', 'execute') as a,
    has_function_privilege('anon', 'trip_file_trip_is_mine(text)', 'execute') as b`)).every(x => !x.a && !x.b));
  void F4;

  console.log('\nYour places on the Time zones tile');
  const places = JSON.stringify([{ name: 'Auckland', lat: -36.8485, lng: 174.7633, tz: 'Pacific/Auckland' },
    { name: 'London', lat: 51.5, lng: -0.12, tz: 'Europe/London' }]);
  r = await as('me', `update profiles set clocks = $1::jsonb where id = $2 returning id`, [places, U.me]);
  ok('kept on your profile', !r.err && r.rows.length === 1 && (await q('select clocks from profiles where id = $1', [U.me]))[0].clocks[0].tz === 'Pacific/Auckland', r.err);
  r = await as('me', `update profiles set clocks = $1::jsonb where id = $2 returning id`, [places, U.sandra]);
  ok('  nobody else\'s', !r.err && r.rows.length === 0, r.err);
  r = await as('me', `update profiles set clocks = '{"name":"Auckland"}'::jsonb where id = $1`, [U.me]);
  ok('a list, nothing else', !!r.err && /profiles_clocks_ok/.test(r.err), r.err);
  r = await as('me', `update profiles set clocks = $1::jsonb where id = $2`,
    [JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ name: 'P' + i, lat: 0, lng: 0, tz: 'UTC' }))), U.me]);
  ok('  of up to 24 places', !!r.err && /profiles_clocks_ok/.test(r.err), r.err);
  r = await as('me', `update profiles set clocks = null where id = $1 returning id`, [U.me]);
  ok('  or none', !r.err && r.rows.length === 1, r.err);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
