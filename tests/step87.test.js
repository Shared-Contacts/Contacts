// Step 87 (31 Dec 2026: the tiles a new person starts with, and books others can
// look at) run for real in an in-memory Postgres (pglite), after steps 56 and 61.
// It runs, runs again safely, and its check shows 3 ticks. Then, signed in as each
// person: who can choose the starting tiles, and what others see of a book.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const sql = n => fs.readFileSync(path.join(__dirname, '..', 'database', `contacts-step${n}.sql`), 'utf8');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  other: '00000000-0000-0000-0000-00000000000c', fresh: '00000000-0000-0000-0000-00000000000d' };
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };

(async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    grant usage on schema auth, storage, public to anon, authenticated;
    create table profiles (id uuid primary key, email text, display_name text, home_tiles jsonb);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select, insert, delete on storage.objects to authenticated;
    insert into profiles values ('${U.me}', 'barry@example.test', 'Barry', '{"tiles":[{"dest":"contacts"}]}'),
      ('${U.sandra}', 'sandra@example.test', 'Sandra', null), ('${U.other}', 'other@example.test', 'Other', null);`);
  for (const n of [56, 61]) { try { await db.exec(sql(n)); } catch (e) { ok(`step ${n} runs first`, false, e.message); } }
  await db.exec('grant select, insert, update, delete on books, book_reviews to authenticated; grant select on app_owners, profiles to authenticated;');
  const as = async (who, s, args, role = 'authenticated') => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [who ? U[who] : '']);
        await tx.query('set local role ' + role);
        return tx.query(s, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const add = async (who, title, more = {}) => (await as(who, `insert into books (title, author, status, stars, notes, price, lent_to, links, photos, shared_with)
    values ($1, 'A Writer', $2, 4, 'PRIVATENOTE', 9.87, 'LENTNAME', '[{"url":"https://private.example"}]', $3, $4) returning id`,
    [title, more.status || 'read', JSON.stringify(more.photos || []), more.shared || []])).v;
  const A = await add('me', 'Before', { photos: [{ path: `bk/${U.me}/cover.jpg` }, { path: `bk/${U.me}/inside.jpg` }] });

  const step = sql(87);
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 87 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 3 lines, each with a tick', rows.length === 3 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));

  console.log('\nStarting tiles');
  const tiles = async w => (await db.query('select home_tiles from profiles where id = $1', [U[w]])).rows[0].home_tiles;
  ok('someone who never arranged theirs is marked as here already', JSON.stringify(await tiles('sandra')) === '{"tiles":[]}');
  ok('  and an arrangement already saved is left alone', JSON.stringify(await tiles('me')) === '{"tiles":[{"dest":"contacts"}]}');
  await db.query(`insert into profiles values ($1, 'fresh@example.test', 'Fresh', null)`, [U.fresh]);
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('it runs again safely', !err && rows.length === 3 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  and someone new since is still new', await tiles('fresh') === null);
  ok('  nothing in it but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step.replace(/photos @>/g, '')));
  const set = (w, l) => as(w, 'select set_start_tiles($1::jsonb)', [JSON.stringify(l)]);
  ok('an owner can choose them', !(await set('sandra', ['contacts', 'shop', 'settings'])).err);
  ok('  and everyone signed in can read them', JSON.stringify((await as('fresh', 'select start_tiles from app_owners limit 1')).v) === '["contacts","shop","settings"]');
  ok('nobody else can', /Only an owner/.test((await set('other', ['games'])).err || ''));
  ok('  nor by changing the table', (await as('other', `update app_owners set start_tiles = '[]'`)).n !== 2);
  ok('only a list of names is taken', !!(await set('me', { a: 1 })).err && !!(await set('me', [])).err && !!(await set('me', [1, 2])).err && !!(await set('me', ['x'.repeat(40)])).err);
  ok('  and those left it as it was', JSON.stringify((await as('me', 'select start_tiles from app_owners limit 1')).v) === '["contacts","shop","settings"]');

  console.log('\nBooks');
  await db.query(`insert into storage.objects (bucket_id, name) values ('photos', $1), ('photos', $2)`, [`bk/${U.me}/cover.jpg`, `bk/${U.me}/inside.jpg`]);
  const open = async (w, role) => (await as(w, 'select open_books() as v', [], role));
  const pics = async w => (await as(w, 'select name from storage.objects order by name')).rows.map(r => r.name.split('/').pop()).join();
  ok('a book from before is as private as it was', JSON.stringify((await open('other')).v) === '[]' && await pics('other') === '');
  ok('  and nobody else can open it', (await as('other', 'update books set everyone = true where id = $1', [A])).n === 0);
  ok('whoever added it can', (await as('me', 'update books set everyone = true where id = $1', [A])).n === 1);
  const seen = (await open('other')).v;
  ok('others then see it, with the stars and where it is up to', seen.length === 1 && seen[0].title === 'Before' && seen[0].author === 'A Writer'
    && seen[0].stars === 4 && seen[0].status === 'read' && seen[0].created_by === U.me && seen[0].cover.endsWith('cover.jpg'), JSON.stringify(seen));
  ok('  never the notes, price, lending or links', !/PRIVATENOTE|9\.87|LENTNAME|private\.example|inside\.jpg/.test(JSON.stringify(seen)));
  ok('  its cover, but no other photo on it', await pics('other') === 'cover.jpg', await pics('other'));
  ok('  whoever added it still sees both', await pics('me') === 'cover.jpg,inside.jpg');
  ok('  the table itself still shows them nothing', (await as('other', 'select * from books')).rows.length === 0);
  ok('  they cannot change it, delete it or review it', (await as('other', `update books set title = 'x'`)).n === 0 && (await as('other', 'delete from books')).n === 0
    && !!(await as('other', 'insert into book_reviews (book_id, stars) values ($1, 1)', [A])).err);
  ok('your own are not in it', JSON.stringify((await open('me')).v) === '[]');
  const S = await add('me', 'Shared', { shared: [U.other] });
  await as('me', 'update books set everyone = true where id = $1', [S]);
  ok('one already shared with you is not there twice', (await open('other')).v.length === 1 && (await open('sandra')).v.length === 2);
  ok('nobody signed out can ask', !!(await open(null, 'anon')).err);
  ok('  and signed in as nobody, nothing comes', JSON.stringify((await open(null)).v) === '[]');
  await as('me', 'update books set everyone = false');
  ok('hidden again: gone, and its cover too', JSON.stringify((await open('other')).v) === '[]' && await pics('other') === '');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
