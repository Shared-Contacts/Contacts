// Step 85 (30 Dec 2026: Wishlist priorities, trips everyone can look at, Five
// Crowns, and Backgammon matches to 11) run for real in an in-memory Postgres
// (pglite), after the steps it stands on. It runs, runs again safely, and its
// check shows 4 ticks. Then, signed in as each person: a trip is as private as
// it was until its owner opens it, what others then see leaves out everything
// private, and they can change nothing; and Five Crowns, round by round.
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
  for (const n of [52, 78, 79, 80, 81, 82, 57, 58, 60, 69, 73, 74, 75, 77, 84]) {
    try { await db.exec(sql(n)); } catch (e) { ok(`step ${n} runs first`, false, e.message); }
  }
  // The Wishlist as steps 22 and 24 left it.
  await db.exec('grant select on games, game_players to authenticated');   // as Supabase gives by itself
  await db.exec(`create table if not exists wishes (id bigint generated always as identity primary key,
    created_by uuid not null references profiles, title text not null, status text not null default 'idea');
    alter table wishes enable row level security; grant select, insert, update, delete on wishes to authenticated;
    create policy "read wishes" on wishes for select to authenticated using (true);
    create policy "add wishes" on wishes for insert to authenticated with check (created_by = auth.uid());
    create policy "edit wishes" on wishes for update to authenticated using (true);`);
  const as = async (who, s, args) => {
    try { const r = await db.transaction(async tx => {
        await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
        await tx.query('set local role authenticated');
        return tx.query(s, args); });
      return { rows: r.rows, n: r.affectedRows, v: r.rows[0] && Object.values(r.rows[0])[0] }; }
    catch (e) { return { err: e.message, rows: [] }; } };

  const T = (await as('me', `insert into trips (owner_id, name) values ($1, 'Made before') returning id`, [U.me])).v;
  const step = sql(85);
  let err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 85 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 4 lines, each with a tick', rows.length === 4 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 4 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));
  ok('  nothing in it but plain words: no names, emails or keys', !/@|service_role|eyJ|secret|sandra|barry/i.test(step));

  console.log('\nWishlist');
  const W = (await as('me', `insert into wishes (created_by, title) values ($1, 'Travel') returning id`, [U.me])).v;
  ok('anyone can say how much an idea matters', (await as('sandra', 'update wishes set priority = 1 where id = $1', [W])).n === 1);
  ok('  and take it off again', (await as('me', 'update wishes set priority = null where id = $1', [W])).n === 1);
  ok('  nothing but high, medium or low', /check/.test((await as('me', 'update wishes set priority = 4 where id = $1', [W])).err || ''));

  console.log('\nTrips');
  await as('me', `insert into trip_legs (trip_id, created_by, how, from_place, to_place, who, service, booking_ref, cost, notes)
    values ($1, $2, 'plane', 'Here', 'There', 'PAXNAME', 'SERVICENO', 'LEGREF', 987.65, 'LEGNOTE')`, [T, U.me]);
  const S = (await as('me', `insert into trip_stays (trip_id, created_by, place, phone, address, room, booking_ref, cost, notes)
    values ($1, $2, 'Seaview', 'STAYPHONE', '1 Shore Road', 'ROOMNO', 'STAYREF', 876.54, 'STAYNOTE') returning id`, [T, U.me])).v;
  await as('me', `insert into trip_plans (trip_id, created_by, what, phone, url, booking_ref, notes)
    values ($1, $2, 'Gardens', 'PLANPHONE', 'https://plan.example', 'PLANREF', 'PLANNOTE')`, [T, U.me]);
  await as('me', `insert into trip_stay_reviews (stay_id, stars, words, again) values ($1, 4, 'REVIEWWORDS', 'yes')`, [S]);
  const open = async w => (await as(w, 'select open_trips() as v')).v;
  let o = await open('sandra');
  ok('a trip from before stays private', o.trips.length === 0 && o.legs.length === 0 && (await as('sandra', 'select * from trips')).rows.length === 0, JSON.stringify(o));
  ok('only its owner can open it to everyone', (await as('sandra', 'update trips set everyone = true where id = $1', [T])).n === 0
    && (await as('me', 'update trips set everyone = true where id = $1', [T])).n === 1);
  o = await open('sandra');
  ok('  then the others see it: where, when and the stars', o.trips.length === 1 && o.trips[0].name === 'Made before' && o.legs[0].to_place === 'There'
    && o.stays[0].place === 'Seaview' && o.plans[0].what === 'Gardens' && o.reviews[0].stars === 4, JSON.stringify(o));
  const all = JSON.stringify(o);
  const leaks = ['PAXNAME', 'SERVICENO', 'LEGREF', '987', 'LEGNOTE', 'STAYPHONE', 'ROOMNO', 'STAYREF', '876', 'STAYNOTE', 'PLANPHONE', 'plan.example', 'PLANREF', 'PLANNOTE', 'REVIEWWORDS'].filter(x => all.includes(x));
  ok('  and nothing private: no references, seats, costs, notes, phones or links', !leaks.length, leaks.join());
  ok('  the tables themselves still show them nothing', (await as('sandra', 'select * from trips')).rows.length === 0
    && (await as('sandra', 'select * from trip_legs')).rows.length === 0 && (await as('sandra', 'select * from trip_stays')).rows.length === 0);
  ok('  and they can change nothing', (await as('sandra', `update trip_stays set place = 'X' where id = $1`, [S])).n === 0
    && !!(await as('sandra', `insert into trip_legs (trip_id, created_by, how) values ($1, $2, 'car')`, [T, U.sandra])).err);
  ok('  its owner does not get it twice', (await open('me')).trips.length === 0);
  await as('me', 'insert into trip_shares (trip_id, user_id) values ($1, $2)', [T, U.sandra]);
  ok('  nor does someone it is shared with', (await open('sandra')).trips.length === 0 && (await open('other')).trips.length === 1);
  await as('me', 'update trips set everyone = false where id = $1', [T]);
  ok('hidden again: gone for the others', (await open('other')).trips.length === 0);
  let anon = null; try { await db.transaction(async tx => { await tx.query('set local role anon'); await tx.query('select open_trips()'); }); } catch (e) { anon = e.message; }
  ok('nobody gets in without signing in', /permission denied/.test(anon || ''), anon);

  console.log('\nFive Crowns');
  const crowns = (who, ps, place = 'The pub', notes = '') => as(who, 'select new_crowns($1::jsonb, $2, $3) as v', [JSON.stringify(ps), place, notes]);
  const three = [{ id: U.me, name: 'Me' }, { id: U.sandra, name: 'Sam' }, { id: null, name: ' Alex ' }];
  ok('you have to be playing', /one of the players/.test((await crowns('other', three)).err || ''));
  ok('2 to 7 players, each with a name', /2 to 7/.test((await crowns('me', three.slice(0, 1))).err || '') && /name/.test((await crowns('me', [three[0], { id: null, name: ' ' }])).err || ''));
  ok('nobody twice, nobody unknown', /twice/.test((await crowns('me', [three[0], three[0]])).err || '')
    && /nobody/.test((await crowns('me', [three[0], { id: '00000000-0000-0000-0000-0000000000ff', name: 'X' }])).err || ''));
  const made = await crowns('me', three), G = Number(made.v);
  ok('a game with someone who has no sign-in', !made.err, made.err);
  const game = async w => (await as(w, 'select * from games where id = $1', [G])).rows[0];
  let g = await game('sandra');
  ok('  the other player sees it, everyone named in order', !!g && g.board.players.map(x => x.name).join() === 'Me,Sam,Alex' && g.board.place === 'The pub');
  ok('  someone not in it does not', !(await game('other')));
  ok('  the reminders never announce a turn', g.turn_told > 100);
  const round = (who, r, pts, out) => as(who, 'select crowns_round($1, $2, $3::int[], $4) as v', [G, r, pts, out]);
  ok('not a round ahead', /next round/.test((await round('me', 1, [0, 5, 5], 0)).err || ''));
  ok('whoever went out scores 0', /scores 0/.test((await round('me', 0, [3, 5, 5], 0)).err || ''));
  ok('everyone needs a score', /Everyone/.test((await round('me', 0, [0, 5], 0)).err || '') && /Everyone/.test((await round('me', 0, [0, 5, -1], 0)).err || ''));
  ok('someone not playing cannot score', /not yours/.test((await round('other', 0, [0, 5, 6], 0)).err || ''));
  ok('a round goes in, from any player', (await round('sandra', 0, [0, 5, 6], 0)).v === 'saved');
  ok('  and can be put right', (await round('me', 0, [7, 0, 6], 1)).v === 'saved' && (await game('me')).board.rounds.length === 1 && (await game('me')).board.rounds[0].p[0] === 7);
  for (let r = 1; r < 10; r++) await round('me', r, [r, 0, 10], 1);
  ok('still going after ten', (await game('me')).status === 'playing');
  ok('the 11th ends it', (await round('me', 10, [0, 20, 1], 0)).v === 'ended' && (await game('me')).status === 'ended' && (await game('me')).board.rounds.length === 11);
  const at = (await game('me')).ended_at;
  ok('  a score can still be put right, and it ended when it ended', (await round('me', 10, [0, 21, 1], 0)).v === 'ended'
    && (await game('me')).board.rounds[10].p[1] === 21 && String((await game('me')).ended_at) === String(at));
  ok('  but not a 12th', /next round/.test((await round('me', 11, [0, 1, 1], 0)).err || ''));
  await as('sandra', 'select crowns_note($1, $2, $3)', [G, 'Home', 'Raining']);
  g = await game('me');
  ok('where and a note can change', g.board.place === 'Home' && g.board.notes === 'Raining' && g.board.rounds.length === 11);
  const G2 = Number((await crowns('me', three.slice(0, 2))).v);
  await round('me', 0, [0, 1, 1], 0);
  await as('sandra', 'select stop_game($1)', [G2]);
  ok('stopped early: no more rounds', /next round/.test((await as('me', 'select crowns_round($1, 0, $2::int[], 0)', [G2, [0, 5]])).err || ''));
  ok('a player can delete a finished one', !(await as('sandra', 'select delete_game($1)', [G])).err && !(await game('me')));

  console.log('\nMatches');
  const B = Number((await as('me', 'select new_backgammon($1::uuid[]) as v', [[U.me, U.sandra]])).v);
  ok('Backgammon: a match to 11', !(await as('me', `select set_match($1, '{"of": 11}')`, [B])).err);
  const P = Number((await as('me', 'select new_pounds($1::uuid[]) as v', [[U.me, U.sandra]])).v);
  ok('  the others are 3, 5 or 7 as before', /best of 3, 5 or 7/.test((await as('me', `select set_match($1, '{"of": 11}')`, [P])).err || '')
    && !(await as('me', `select set_match($1, '{"of": 5}')`, [P])).err);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
