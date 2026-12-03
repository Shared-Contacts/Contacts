// Step 75 (anyone who played a game can delete it, ML473, 3 Dec 2026) run
// for real in an in-memory Postgres (pglite), after steps 57, 58, 60, 69, 73
// and 74, as the live database has them: it runs, runs again safely, and its
// check shows 1 tick. Then, for each kind of game: a game still going on
// can't be deleted; once it has ended, whoever didn't start it can delete it,
// for everyone, its players (and Cargo's letters) going with it; someone who
// didn't play in it can't; and whoever started it still can.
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
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}'), ('${U.kate}');`);
  for (const n of [57, 58, 60, 69, 73, 74]) await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8'));
  const sql75 = fs.readFileSync(path.join(DB, 'contacts-step75.sql'), 'utf8');
  const v = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => { await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]); return tx.query(sql, args); });
      return { v: r.rows[0] && Object.values(r.rows[0])[0] }; } catch (e) { return { err: e.message }; } };
  const game = async g => (await db.query('select * from games where id = $1', [g])).rows[0];
  const players = async g => (await db.query('select count(*)::int as n from game_players where game_id = $1', [g])).rows[0].n;
  const letters = async g => (await db.query('select count(*)::int as n from game_letters where game_id = $1', [g])).rows[0].n;

  console.log('\nBefore step 75');
  const B = (await v('sandra', 'select new_game($1::uuid[], 0)', [[U.sandra, U.me]])).v;
  await v('sandra', 'select stop_game($1)', [B]);
  ok('only whoever started a game could delete it', /Only whoever started/.test((await v('me', 'select delete_game($1)', [B])).err || ''));

  console.log('\nRunning it');
  await db.exec(sql75);
  const check = await db.query(sql75.split('-- ---------- Check it took ----------')[1]);
  ok('step 75 runs, and its check shows 1 tick', check.rows.length === 1 && check.rows[0].ok === '✓', JSON.stringify(check.rows));
  await db.exec(sql75);
  ok('  and runs again safely', (await db.query(sql75.split('-- ---------- Check it took ----------')[1])).rows.length === 1);
  ok('  a game from before it: now Barry can delete the one Sandra started', (await v('me', 'select delete_game($1)', [B])).err === undefined
    && !(await game(B)) && await players(B) === 0);

  const kinds = [
    ['Loxx', who => v(who, 'select new_game($1::uuid[], 0)', [[U.sandra, U.me]])],
    ['Pounds', who => v(who, 'select new_pounds($1::uuid[], 0, false)', [[U.sandra, U.me]])],
    ['Cargo', who => v(who, 'select new_cargo($1::uuid[], 0)', [[U.sandra, U.me]])],
    ['Backgammon', who => v(who, 'select new_backgammon($1::uuid[], true, false)', [[U.sandra, U.me]])],
  ];
  for (const [name, start] of kinds) {
    console.log('\n' + name);
    const r = await start('sandra'); const G = Number(r.v);
    ok('Sandra starts one with Barry', Number.isInteger(G) && (await game(G)).status === 'playing', JSON.stringify(r));
    ok('  still going on: nobody can delete it, not even Sandra', /Only someone who played/.test((await v('me', 'select delete_game($1)', [G])).err || '')
      && /Only someone who played/.test((await v('sandra', 'select delete_game($1)', [G])).err || '') && !!(await game(G)));
    ok('  Barry stops it', (await v('me', 'select stop_game($1)', [G])).err === undefined && (await game(G)).status === 'ended');
    ok('  Kate, who didn’t play, can’t delete it', /Only someone who played/.test((await v('kate', 'select delete_game($1)', [G])).err || '')
      && !!(await game(G)));
    if (name === 'Cargo') ok('  (its letters are there till then)', await letters(G) > 0);
    ok('  Barry, who didn’t start it, deletes it: gone for both, players and all', (await v('me', 'select delete_game($1)', [G])).err === undefined
      && !(await game(G)) && await players(G) === 0 && (name !== 'Cargo' || await letters(G) === 0));
    ok('  deleting it again says so, rather than nothing', /Only someone who played/.test((await v('sandra', 'select delete_game($1)', [G])).err || ''));
  }

  console.log('\nWhoever started it');
  const S = Number((await v('me', 'select new_game($1::uuid[], 0)', [[U.me, U.sandra]])).v);
  await v('me', 'select stop_game($1)', [S]);
  ok('still deletes their own', (await v('me', 'select delete_game($1)', [S])).err === undefined && !(await game(S)));
  const O = Number((await v('me', 'select new_pounds($1::uuid[], 0, false)', [[U.me]])).v);
  await v('me', 'select stop_game($1)', [O]);
  ok('  and a game of Pounds on their own', (await v('me', 'select delete_game($1)', [O])).err === undefined && !(await game(O)));
  ok('nobody signed in can delete anything', /permission denied|Only someone/.test(await (async () => {
    const G = Number((await v('me', 'select new_game($1::uuid[], 0)', [[U.me, U.sandra]])).v); await v('me', 'select stop_game($1)', [G]);
    try { await db.query('select delete_game($1)', [G]); return 'let through'; } catch (e) { return e.message; } })()));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
