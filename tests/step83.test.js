// Step 83 (exercise, ML525, 24 Dec 2026) run for real in an in-memory
// Postgres (pglite), with step 39's list of who a Daily Log is shared with:
// it runs, runs again safely, and its check shows 3 ticks. Then, signed in
// as each person in turn: who can see, add, change and delete what; what
// somebody you share your Daily Log with sees, and doesn't once Activity or
// Exercise is hidden from them or the log is no longer shared; the same one
// from Strava never twice; and what the table will not take.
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
  const s39 = fs.readFileSync(path.join(DB, 'contacts-step39.sql'), 'utf8').replace(/\r\n/g, '\n');
  const shares = s39.slice(s39.indexOf('create table if not exists log_shares'), s39.indexOf('-- ---------- The one question every rule below asks'));
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public, auth to authenticated, anon;
    create table profiles (id uuid primary key, display_name text);
    insert into profiles values ('${U.me}', 'Me'), ('${U.sandra}', 'Sam'), ('${U.other}', 'Someone');
    ${shares}
    grant select, insert, update, delete on log_shares to authenticated;`);
  const step = fs.readFileSync(path.join(DB, 'contacts-step83.sql'), 'utf8');
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 83 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 3 lines, each with a tick', rows.length === 3 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));

  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who] || '']);
        await tx.query('set local role ' + (who === 'nobody' ? 'anon' : 'authenticated'));
        return tx.query(sql, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const add = (who, x = {}) => as(who, `insert into exercise (owner_id, source, strava_id, kind, name, day, start_time, distance_m, moving_s, notes)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
    [U[x.owner || who], x.source ?? (x.sid ? 'strava' : 'hand'), x.sid ?? null, x.kind ?? 'Walk', x.name ?? 'Morning walk',
      x.day ?? '2026-12-22', x.at === undefined ? '08:10' : x.at, x.m === undefined ? 5500 : x.m, x.s === undefined ? 4320 : x.s, x.notes ?? null]);
  const seen = async who => (await as(who, 'select id from exercise')).rows.length;

  console.log('\nYours alone');
  const A = (await add('me')).v, B = (await add('me', { sid: 9000000001, name: 'Along the river' })).v;
  ok('you can add one by hand, and one from Strava', !!A && !!B);
  err = null; try { await db.exec(step); } catch (e) { err = e.message; } rows = await check();
  ok('the step runs again safely, and keeps them', !err && rows.every(r => r.ok === '✓') && await seen('me') === 2, err);
  ok('nobody else sees them', await seen('sandra') === 0 && await seen('other') === 0);
  ok('  and somebody not signed in is refused', !!(await as('nobody', 'select * from exercise')).err);
  ok('nobody can add one in your name', !!(await add('sandra', { owner: 'me' })).err);
  ok('  change yours', (await as('sandra', `update exercise set name = 'Mine' where id = $1`, [A])).n === 0);
  ok('  or delete it', (await as('sandra', 'delete from exercise where id = $1', [A])).n === 0 && await seen('me') === 2);
  ok('you can’t give one of yours to somebody else', !!(await as('me', 'update exercise set owner_id = $1 where id = $2', [U.sandra, A])).err);
  const was = (await db.query('select updated_at from exercise where id = $1', [A])).rows[0].updated_at;
  await new Promise(r => setTimeout(r, 15));
  ok('you can change your own, and when is noted', (await as('me', `update exercise set name = 'Evening walk' where id = $1`, [A])).n === 1
    && (await db.query('select updated_at from exercise where id = $1', [A])).rows[0].updated_at > was);

  console.log('\nIn a Daily Log you share');
  const share = h => as('me', `insert into log_shares (owner_id, viewer_id, can_edit, can_delete, hidden) values ($1, $2, true, true, $3)
    on conflict (owner_id, viewer_id) do update set hidden = excluded.hidden`, [U.me, U.sandra, JSON.stringify(h)]);
  await share([]);
  ok('they see it, and nobody else does', await seen('sandra') === 2 && await seen('other') === 0);
  ok('  but can’t change or delete it, even with a log they may change', (await as('sandra', `update exercise set name = 'x'`)).n === 0
    && (await as('sandra', 'delete from exercise')).n === 0 && await seen('me') === 2);
  await add('sandra', { name: 'Theirs' });
  ok('  and theirs isn’t shown to you: sharing goes one way', await seen('me') === 2 && await seen('sandra') === 3);
  await share(['bp']); ok('something else hidden makes no difference', await seen('sandra') === 3);
  await share(['bp', 'activity']); ok('with Activity hidden from them, they don’t', await seen('sandra') === 1);
  await share(['exercise']); ok('with Exercise hidden, the same', await seen('sandra') === 1);
  await share([]); await as('me', 'delete from log_shares where owner_id = $1', [U.me]);
  ok('no longer shared: gone from theirs', await seen('sandra') === 1);

  console.log('\nThe same one never twice');
  ok('Strava’s number again is refused', /exercise_strava_once|duplicate/.test((await add('me', { sid: 9000000001 })).err || ''));
  const skip = await as('me', `insert into exercise (owner_id, source, strava_id, kind, day) values
    ($1, 'strava', 9000000001, 'Walk', '2026-12-22'), ($1, 'strava', 9000000002, 'Ride', '2026-12-23')
    on conflict (owner_id, strava_id) do nothing returning id`, [U.me]);
  ok('  and bringing a file in again adds only what is new', skip.rows.length === 1 && await seen('me') === 3, skip.err);
  ok('two people can each have the same one', !!(await add('sandra', { sid: 9000000001 })).v);
  ok('any number added by hand on the same day', !!(await add('me')).v && !!(await add('me')).v);

  console.log('\nWhat it won’t take');
  for (const [w, x] of [['a day that isn’t one', { day: '22/12/2026' }], ['a time that isn’t one', { at: '8:10' }], ['nothing for what it was', { kind: '  ' }],
    ['less than no distance', { m: -1 }], ['more than a year', { s: 40000000 }], ['a very long name', { name: 'x'.repeat(201) }],
    ['one from Strava with no number', { source: 'strava' }], ['one by hand with a Strava number', { source: 'hand', sid: 5 }]])
    ok(w, !!(await add('me', x)).err);
  ok('only what it was and the day are needed', !!(await add('me', { at: null, m: null, s: null })).v);
  await db.query('delete from profiles where id = $1', [U.sandra]);
  ok('somebody removed from the app takes theirs with them', (await db.query('select count(*)::int as n from exercise where owner_id = $1', [U.sandra])).rows[0].n === 0);
  ok('nothing in the step but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
