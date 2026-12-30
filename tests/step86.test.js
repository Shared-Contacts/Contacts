// Step 86 (Phase 10, Rummy Sevens and Six Handed Rummy score sheets) run for
// real in an in-memory Postgres (pglite), after the steps it stands on. It
// runs, runs again safely, and its check shows 3 ticks. Then each game is
// played through, signed in as each person.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const sql = n => fs.readFileSync(path.join(__dirname, '..', 'database', `contacts-step${n}.sql`), 'utf8');
const src82 = fs.readFileSync(path.join(__dirname, 'step82.test.js'), 'utf8');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  other: '00000000-0000-0000-0000-00000000000c' };
const BASE = new Function('U', 'return `' + src82.split('await db.exec(`')[1].split('`);')[0] + '`')(U);
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };

(async () => {
  const db = new PGlite();
  await db.exec(BASE);
  // The Wishlist as steps 22 and 24 left it.
  await db.exec(`create table if not exists wishes (id bigint generated always as identity primary key,
    created_by uuid not null references profiles, title text not null, status text not null default 'idea');
    alter table wishes enable row level security; grant select, insert, update, delete on wishes to authenticated;
    create policy "read wishes" on wishes for select to authenticated using (true);
    create policy "add wishes" on wishes for insert to authenticated with check (created_by = auth.uid());
    create policy "edit wishes" on wishes for update to authenticated using (true);`);
  for (const n of [52, 78, 79, 80, 81, 82, 57, 58, 60, 69, 73, 74, 75, 77, 84, 85]) {
    try { await db.exec(sql(n)); } catch (e) { ok(`step ${n} runs first`, false, e.message); }
  }
  await db.exec('grant select on games, game_players to authenticated');   // as Supabase gives by itself
  const as = async (who, s, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(s, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };


  const CROWN = Number((await as('me', 'select new_crowns($1::jsonb) as v', [JSON.stringify([{ id: U.me, name: 'Me' }, { id: null, name: 'Alex' }])])).v);
  const step = sql(86);
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 86 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 3 lines, each with a tick', rows.length === 3 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 3 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  nothing in it but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step));

  const three = [{ id: U.me, name: 'Me' }, { id: U.sandra, name: 'Sam' }, { id: null, name: ' Alex ' }];
  const make = (who, kind, ps) => as(who, 'select new_sheet($1, $2::jsonb, $3, null) as v', [kind, JSON.stringify(ps), 'The pub']);
  const game = async (w, G) => (await as(w, 'select * from games where id = $1', [G])).rows[0];
  const round = (who, G, r, pts, out, done = null, dealer = null) => as(who, 'select sheet_round($1, $2, $3::int[], $4, $5::boolean[], $6) as v', [G, r, pts, out, done, dealer]);
  const many = n => [three[0]].concat(Array.from({ length: n - 1 }, (_, i) => ({ id: null, name: 'P' + i })));

  console.log('\nStarting');
  ok('you have to be playing', /one of the players/.test((await make('other', 'phase10', three)).err || ''));
  ok('Phase 10 is for 2 to 6, the rummies for 2 to 10', /2 to 6/.test((await make('me', 'phase10', many(7))).err || '') && !(await make('me', 'phase10', many(6))).err
    && /2 to 10/.test((await make('me', 'sixrummy', many(11))).err || '') && !(await make('me', 'rummysevens', many(10))).err && /2 to 10/.test((await make('me', 'sixrummy', many(1))).err || ''));
  ok('no other game this way', /not a score sheet/.test((await make('me', 'fivecrowns', three)).err || '') && /not a score sheet/.test((await make('me', 'backgammon', three)).err || ''));
  ok('nobody twice', /twice/.test((await make('me', 'sixrummy', [three[0], three[0]])).err || ''));

  console.log('\nThe two rummies');
  for (const [kind, len] of [['sixrummy', 6], ['rummysevens', 7]]) {
    const G = Number((await make('me', kind, three)).v);
    let g = await game('sandra', G);
    ok(kind + ': the other player sees it, someone else does not', !!g && g.kind === kind && g.board.players.map(x => x.name).join() === 'Me,Sam,Alex' && g.board.place === 'The pub' && g.turn_told > 100 && !(await game('other', G)));
    ok('  one 0, and only one', /nobody else/.test((await round('me', G, 0, [0, 0, 5], 0)).err || '') && /nobody else/.test((await round('me', G, 0, [3, 4, 5], 0)).err || '') && /nobody else/.test((await round('me', G, 0, [0, 4, 5], 1)).err || ''));
    ok('  not a round ahead, not by someone else', /next round/.test((await round('me', G, 1, [0, 5, 5], 0)).err || '') && /not yours/.test((await round('other', G, 0, [0, 5, 5], 0)).err || ''));
    for (let r = 0; r < len - 1; r++) await round(r % 2 ? 'me' : 'sandra', G, r, [0, 12, 7], 0);
    ok('  still going before the last', (await game('me', G)).status === 'playing' && (await game('me', G)).board.rounds.length === len - 1);
    ok('  put right along the way', (await round('me', G, 1, [4, 0, 7], 1)).v === 'saved' && (await game('me', G)).board.rounds[1].o === 1);
    ok('  the last round ends it', (await round('me', G, len - 1, [0, 1, 2], 0)).v === 'ended' && (await game('me', G)).status === 'ended');
    const at = String((await game('me', G)).ended_at);
    ok('  one can still be put right, and it stays ended', (await round('me', G, 0, [9, 0, 2], 1)).v === 'ended' && String((await game('me', G)).ended_at) === at && (await game('me', G)).status === 'ended');
    ok('  but not another round, or one taken out', /next round/.test((await round('me', G, len, [0, 1, 2], 0)).err || '') && /not yours/.test((await as('me', 'select sheet_unround($1, 0)', [G])).err || ''));
  }

  console.log('\nPhase 10');
  const G = Number((await make('me', 'phase10', three)).v), T = true, F = false;
  ok('scores in fives', /fives/.test((await round('me', G, 0, [0, 12, 5], null, [T, F, F], 0)).err || ''));
  ok('who completed their phase, and who dealt', /phase/.test((await round('me', G, 0, [0, 10, 5], null, [T, F], 0)).err || '') && /phase/.test((await round('me', G, 0, [0, 10, 5], null, null, 0)).err || '') && /dealt/.test((await round('me', G, 0, [0, 10, 5], null, [T, F, F], 3)).err || ''));
  for (let r = 0; r < 9; r++) await round('sandra', G, r, [0, 25, 50], null, [T, r > 3, F], r % 3);
  ok('nine phases done: still going', (await game('me', G)).status === 'playing' && (await game('me', G)).board.rounds.length === 9);
  ok('the tenth ends it', (await round('me', G, 9, [0, 25, 50], null, [T, T, F], 0)).v === 'ended' && (await game('me', G)).status === 'ended');
  ok('put right so it was not the tenth: it carries on', (await round('me', G, 2, [5, 0, 50], null, [F, T, F], 2)).v === 'saved' && (await game('me', G)).status === 'playing' && !(await game('me', G)).ended_at);
  ok('  another round finishes it', (await round('me', G, 10, [0, 5, 5], null, [T, T, F], 1)).v === 'ended');
  ok('a round taken out by mistake or on purpose', (await as('me', 'select sheet_unround($1, 10) as v', [G])).v === 'saved' && (await game('me', G)).board.rounds.length === 10 && (await game('me', G)).status === 'playing');
  ok('  not one that is not there, nor by someone else', /no such/.test((await as('me', 'select sheet_unround($1, 10)', [G])).err || '') && /not yours/.test((await as('other', 'select sheet_unround($1, 0)', [G])).err || ''));
  await as('sandra', 'select stop_game($1)', [G]);
  ok('stopped: no more rounds, and putting one right does not start it again', /next round/.test((await round('me', G, 10, [0, 5, 5], null, [T, T, F], 1)).err || '')
    && (await round('me', G, 0, [0, 5, 5], null, [F, F, F], 0)).v === 'saved' && (await game('me', G)).status === 'ended');
  await as('sandra', 'select sheet_note($1, $2, $3)', [G, 'Home', 'Raining']);
  ok('where and a note can change, but not by someone else', (await game('me', G)).board.place === 'Home' && (await game('me', G)).board.notes === 'Raining' && /not yours/.test((await as('other', `select sheet_note($1, 'X', 'X')`, [G])).err || ''));
  ok('nobody can call the inside part themselves', /permission denied/.test((await as('me', `select sheet_keep($1, '[]'::jsonb)`, [G])).err || ''));
  ok('a player can delete a finished one', !(await as('sandra', 'select delete_game($1)', [G])).err && !(await game('me', G)));

  console.log('\nFive Crowns as before');
  ok('one started before the step goes on', (await as('me', 'select crowns_round($1, 0, $2::int[], 0) as v', [CROWN, [0, 5]])).v === 'saved');
  ok('  and the new way of putting in a round leaves it alone', /not yours/.test((await round('me', CROWN, 1, [0, 5], 0)).err || ''));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
