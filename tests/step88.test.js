// Step 88 (1 Jan 2027: steps, and how many, on exercise) run for real in an
// in-memory Postgres (pglite), after step 83. It runs, runs again safely, and its
// check shows 2 ticks. What was there is untouched, each person can still see and
// change only their own, and numbers that can't be right are refused.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const sql = n => fs.readFileSync(path.join(__dirname, '..', 'database', `contacts-step${n}.sql`), 'utf8').replace(/\r\n/g, '\n');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b' };
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };

(async () => {
  const db = new PGlite(), s39 = sql(39);
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public, auth to authenticated, anon;
    create table profiles (id uuid primary key, display_name text);
    insert into profiles values ('${U.me}', 'Me'), ('${U.sandra}', 'Sam');
    ${s39.slice(s39.indexOf('create table if not exists log_shares'), s39.indexOf('-- ---------- The one question every rule below asks'))}
    grant select, insert, update, delete on log_shares to authenticated;`);
  await db.exec(sql(83));
  const as = async (who, s, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated'); return tx.query(s, args); });
      return { rows: r.rows, n: r.affectedRows }; }
    catch (e) { return { err: e.message, rows: [] }; } };
  const old = (await as('me', `insert into exercise (kind, day, distance_m, notes) values ('Walk', '2026-12-31', 5000, 'mine') returning *`)).rows[0];

  const step = sql(88), check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  for (const again of ['', ' again, safely']) {
    let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
    const rows = await check();
    ok('step 88 runs' + again + ', and its check shows 2 ticks', !err && rows.length === 2 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  }
  const now = (await as('me', 'select * from exercise')).rows;
  ok('what was there is as it was, with neither', now.length === 1 && now[0].distance_m === 5000 && now[0].notes === 'mine' && now[0].id === old.id && now[0].steps === null && now[0].reps === null);
  const add = (who, steps, reps) => as(who, `insert into exercise (kind, day, steps, reps) values ('Squats', '2027-01-01', $1, $2) returning id`, [steps, reps]);
  ok('you can add squats, and steps', !(await add('me', null, 30)).err && !(await add('me', 10000, null)).err);
  ok('numbers below nothing, or past a million, are refused', !!(await add('me', -1, null)).err && !!(await add('me', null, -1)).err && !!(await add('me', 1000001, null)).err && !!(await add('me', null, 1000001)).err);
  ok('nobody else sees them, or can change them', (await as('sandra', 'select * from exercise')).rows.length === 0 && (await as('sandra', 'update exercise set reps = 1')).n === 0);
  await as('me', `insert into log_shares (owner_id, viewer_id) values ('${U.me}', '${U.sandra}')`);
  ok('in a Daily Log you share they are seen, and still not changed', (await as('sandra', 'select * from exercise')).rows.some(r => r.reps === 30) && (await as('sandra', 'update exercise set reps = 1')).n === 0);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
