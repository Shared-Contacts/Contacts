// Step 76 (Lists, ML484, 4 Dec 2026) run for real in an in-memory Postgres
// (pglite), signed in as each person in turn with the database's own rules
// switched on: it runs, runs again safely, and its check shows 3 ticks.
// Then: your lists are yours alone until you share one; whoever it is shared
// with can add lines, tick them and take them off, but cannot rename, share
// or delete the list; someone it is not shared with sees none of it; and
// deleting a list takes its lines and shares with it.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const DB = path.join(__dirname, '..', 'database');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  kate: '00000000-0000-0000-0000-00000000000c' };
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
(async () => {
  const db = new PGlite();
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public, auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    create table profiles (id uuid primary key);
    grant select on profiles to authenticated;
    insert into profiles values ('${U.me}'), ('${U.sandra}'), ('${U.kate}');`);
  const sql = fs.readFileSync(path.join(DB, 'contacts-step76.sql'), 'utf8');
  const check = () => db.query(sql.split('-- ---------- Check it took ----------')[1]);
  // As someone signed in: their id, and the role every signed-in person has,
  // so the database's rules apply as they do in Supabase.
  const as = async (who, q, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(q, args); });
      return { rows: r.rows, n: r.affectedRows }; } catch (e) { return { err: e.message }; } };
  const count = async (t, w = 'true') => (await db.query(`select count(*)::int as n from ${t} where ${w}`)).rows[0].n;

  console.log('\nRunning it');
  await db.exec(sql);
  let c = await check();
  ok('step 76 runs, and its check shows 3 ticks', c.rows.length === 3 && c.rows.every(r => r.ok === '✓'), JSON.stringify(c.rows));
  await db.exec(sql);
  c = await check();
  ok('  and runs again safely', c.rows.length === 3 && c.rows.every(r => r.ok === '✓'));
  ok('  nothing personal in the file: no emails, phone numbers or keys',
    !/@[a-z0-9-]+\.[a-z]|\b0\d{9,10}\b|\+44|service_role|secret|eyJ/i.test(sql.replace(/auth\.uid\(\)/g, '')));

  console.log('\nYour own lists');
  const L = (await as('me', `insert into checklists (owner_id, name) values ($1, 'Things to pack') returning id`, [U.me])).rows[0].id;
  ok('Barry makes a list', Number(L) > 0);
  ok('  nobody can make a list in someone else\'s name', /row-level security/.test(
    (await as('me', `insert into checklists (owner_id, name) values ($1, 'Not mine')`, [U.sandra])).err || ''));
  await as('me', `insert into checklist_items (list_id, created_by, text, sort_order) values ($1, $2, 'Passport', 10), ($1, $2, 'Chargers', 20)`, [L, U.me]);
  ok('  and puts two lines on it', await count('checklist_items', `list_id = ${L}`) === 2);
  ok('Sandra can\'t see it yet', (await as('sandra', 'select * from checklists')).rows.length === 0
    && (await as('sandra', 'select * from checklist_items')).rows.length === 0);
  ok('  nor add to it', /row-level security/.test((await as('sandra',
    `insert into checklist_items (list_id, created_by, text) values ($1, $2, 'Sneaky')`, [L, U.sandra])).err || ''));
  ok('  nor tick, change or take off its lines', (await as('sandra', `update checklist_items set done = true where list_id = $1`, [L])).n === 0
    && (await as('sandra', `delete from checklist_items where list_id = $1`, [L])).n === 0
    && await count('checklist_items', `list_id = ${L} and done`) === 0);
  ok('  nor share it with herself', /row-level security/.test((await as('sandra',
    `insert into checklist_shares (list_id, user_id) values ($1, $2)`, [L, U.sandra])).err || ''));

  const K = (await as('kate', `insert into checklists (owner_id, name) values ($1, 'Kate''s') returning id`, [U.kate])).rows[0].id;

  console.log('\nShared with Sandra');
  ok('Barry shares it with Sandra', (await as('me', `insert into checklist_shares (list_id, user_id) values ($1, $2)`, [L, U.sandra])).err === undefined);
  ok('  now she sees the list and its lines', (await as('sandra', 'select * from checklists')).rows.length === 1
    && (await as('sandra', 'select * from checklist_items')).rows.length === 2);
  ok('  she can add a line, as herself', (await as('sandra',
    `insert into checklist_items (list_id, created_by, text) values ($1, $2, 'Sun cream')`, [L, U.sandra])).err === undefined);
  ok('    but not in Barry\'s name', /row-level security/.test((await as('sandra',
    `insert into checklist_items (list_id, created_by, text) values ($1, $2, 'Fake')`, [L, U.me])).err || ''));
  ok('  she can tick lines and untick them all', (await as('sandra', `update checklist_items set done = true, done_at = now() where list_id = $1`, [L])).n === 3
    && (await as('sandra', `update checklist_items set done = false, done_at = null where list_id = $1 and done`, [L])).n === 3);
  ok('  she can change a line and take one off', (await as('sandra', `update checklist_items set text = 'Passports' where text = 'Passport'`)).n === 1
    && (await as('sandra', `delete from checklist_items where text = 'Sun cream'`)).n === 1);
  ok('  she can\'t move a line onto a list she can\'t see (Kate\'s)', /row-level security/.test((await as('sandra',
    `update checklist_items set list_id = $2 where list_id = $1`, [L, K])).err || '')
    && await count('checklist_items', `list_id = ${L}`) === 2);
  ok('  she can\'t rename it or delete it', (await as('sandra', `update checklists set name = 'Mine now' where id = $1`, [L])).n === 0
    && (await as('sandra', `delete from checklists where id = $1`, [L])).n === 0
    && (await db.query('select name from checklists where id = $1', [L])).rows[0].name === 'Things to pack');
  ok('  nor share it on with Kate', /row-level security/.test((await as('sandra',
    `insert into checklist_shares (list_id, user_id) values ($1, $2)`, [L, U.kate])).err || ''));
  ok('  she sees that it is shared with her, and Kate sees only her own list', (await as('sandra', 'select * from checklist_shares')).rows.length === 1
    && (await as('kate', 'select * from checklists')).rows.length === 1
    && (await as('kate', 'select * from checklist_items')).rows.length === 0
    && (await as('kate', 'select * from checklist_shares')).rows.length === 0);
  ok('Barry can\'t hand his list over to Sandra', /row-level security/.test((await as('me',
    `update checklists set owner_id = $2 where id = $1`, [L, U.sandra])).err || ''));
  ok('Barry stops sharing it: it goes from Sandra\'s screen', (await as('me', `delete from checklist_shares where list_id = $1 and user_id = $2`, [L, U.sandra])).n === 1
    && (await as('sandra', 'select * from checklists')).rows.length === 0);

  console.log('\nDeleting a list');
  await as('me', `insert into checklist_shares (list_id, user_id) values ($1, $2)`, [L, U.sandra]);
  ok('Barry renames it, then deletes it', (await as('me', `update checklists set name = 'Packing' where id = $1`, [L])).n === 1
    && (await as('me', `delete from checklists where id = $1`, [L])).n === 1);
  ok('  its lines and who it was shared with go with it', await count('checklist_items') === 0 && await count('checklist_shares') === 0);
  ok('Nobody signed out can see a thing', await (async () => {
    try { const r = await db.transaction(async tx => { await tx.query('set local role anon'); return tx.query('select * from checklists'); });
      return r.rows.length === 0; }
    catch (e) { return /permission denied/.test(e.message); } })());

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
