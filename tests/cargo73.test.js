// Step 73 (Cargo, a word game in MY Games, ML458, 2 Dec 2026) run for real in
// an in-memory Postgres (pglite), after steps 57, 58, 60 and 69, as the
// live database has them: it runs, runs again safely, and its check shows 8
// ticks. Then games played through its functions, each player asking as
// themselves: the deal, private letters, the database refusing what it
// should, swapping, passing, both ways a game ends, Stop, Clear it away and
// matches, and Loxx and Pounds still starting. cargo.test.js checks the app;
// twocargo.test.js plays it on two phones.
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
const fs = require('fs');
const path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const DB = path.join(__dirname, '..', 'database');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  kate: '00000000-0000-0000-0000-00000000000c', out: '00000000-0000-0000-0000-00000000000d' };
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const FULL = 'E'.repeat(11) + 'A'.repeat(9) + 'I'.repeat(8) + 'O'.repeat(7) + 'U'.repeat(4) + 'S'.repeat(5) + 'R'.repeat(6)
  + 'T'.repeat(6) + 'N'.repeat(6) + 'L'.repeat(5) + 'D'.repeat(4) + 'C'.repeat(3) + 'G'.repeat(3) + 'M'.repeat(3) + 'P'.repeat(2)
  + 'B'.repeat(2) + 'H'.repeat(2) + 'Y'.repeat(2) + 'F'.repeat(2) + 'W'.repeat(2) + 'KVJXZQ??';
const sorted = s => s.split('').sort().join('');

(async () => {
  const db = new PGlite();
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    grant usage on schema public, auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}'), ('${U.kate}'), ('${U.out}');`);
  for (const n of [57, 58, 60, 69]) await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8'));
  // As Supabase does: every new table can be read by signed-in people, unless a step says otherwise.
  await db.exec(`grant select on all tables in schema public to authenticated;
    alter default privileges in schema public grant select on tables to authenticated;`);
  const step = fs.readFileSync(path.join(DB, 'contacts-step73.sql'), 'utf8');

  console.log('\nStep 73');
  let ran = null; try { await db.exec(step); } catch (e) { ran = e.message; }
  ok('step 73 runs', ran === null, ran);
  ran = null; try { await db.exec(step); } catch (e) { ran = e.message; }
  ok('  and runs again safely', ran === null, ran);
  const chk = await db.query(step.slice(step.indexOf("select 'games kind allows cargo'")));
  ok('  its check at the end shows 8 ticks', chk.rows.length === 8 && chk.rows.every(r => r.ok === '✓')
    && ['games kind allows cargo', 'games board', 'table game_letters', 'function new_cargo', 'function cargo_rack',
      'function cargo_play', 'function cargo_swap', 'function cargo_pass'].every(w => chk.rows.some(r => r.what === w)), JSON.stringify(chk.rows));
  const rule = (await db.query(`select pg_get_constraintdef(oid) as d from pg_constraint
    where conrelid = 'games'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kind%'`)).rows;
  ok('one rule on kind, allowing Loxx, Pounds and Cargo', rule.length === 1 && /lockkeeper/.test(rule[0].d)
    && /pounds/.test(rule[0].d) && /cargo/.test(rule[0].d), JSON.stringify(rule));

  // Each player asks as themselves, as a signed-in person would.
  const as = (who, sql, args) => db.transaction(async tx => {
    await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]);
    await tx.query('set local role authenticated');
    return tx.query(sql, args); });
  const v = async (who, sql, args) => { try { const r = await as(who, sql, args); const x = r.rows[0] && Object.values(r.rows[0])[0];
    return { v: typeof x === 'bigint' ? Number(x) : x }; } catch (e) { return { err: e.message }; } };
  const rack = async (who, g) => (await v(who, 'select cargo_rack($1)', [g])).v;
  const game = async g => (await db.query('select * from games where id = $1', [g])).rows[0];
  const sheets = async g => Object.fromEntries((await db.query('select user_id, sheet from game_players where game_id = $1', [g])).rows
    .map(r => [Object.keys(U).find(k => U[k] === r.user_id), r.sheet]));
  const allLetters = async g => {
    const t = (await db.query('select tiles from game_letters where game_id = $1', [g])).rows.map(r => r.tiles).join('');
    const cells = Object.values((await game(g)).board.cells || {}).map(l => /[a-z]/.test(l) ? '?' : l).join('');
    return sorted(t + cells); };
  const play = (who, g, at, t, s = 5, w = ['AB'], odd = []) =>
    v(who, 'select cargo_play($1, $2, $3::jsonb)', [g, at, JSON.stringify({ t, s, w, odd })]);
  const put = (r, row, col, dir = 'across') => r.split('').map((l, i) => [dir === 'across' ? row : row + i,
    dir === 'across' ? col + i : col, l === '?' ? 'e' : l]);

  console.log('\nStarting a game');
  ok('on your own is refused: Cargo is for 2 to 6', /2 to 6 players/.test((await v('me', 'select new_cargo($1::uuid[], 0)', [[U.me]])).err || ''));
  ok('so is a game without you in it', /one of the players/.test((await v('me', 'select new_cargo($1::uuid[], 0)', [[U.sandra, U.kate]])).err || ''));
  ok('and someone twice', /twice/.test((await v('me', 'select new_cargo($1::uuid[], 0)', [[U.me, U.sandra, U.sandra]])).err || ''));
  const G = (await v('me', 'select new_cargo($1::uuid[], 1)', [[U.me, U.sandra]])).v;
  ok('Barry starts one with Sandra, Sandra first', Number.isInteger(G) && G > 0, JSON.stringify(G));
  let gm = await game(G);
  ok('  a game of Cargo, Sandra’s turn (seat 1), the board empty with 86 in the bag', gm.kind === 'cargo' && gm.turn === 1
    && gm.turn_no === 1 && gm.status === 'playing' && JSON.stringify(gm.board.cells) === '{}' && gm.board.bag === 86 && gm.board.idle === 0, JSON.stringify(gm));
  const rB = await rack('me', G), rS = await rack('sandra', G);
  ok('  each of them has 7 letters of their own', /^[A-Z?]{7}$/.test(rB) && /^[A-Z?]{7}$/.test(rS), rB + ' ' + rS);
  ok('  and the 100 letters are all there: 98 and 2 blanks', await allLetters(G) === sorted(FULL) && FULL.length === 100);
  ok('Kate, who isn’t playing, gets no letters', (await rack('kate', G)) === '');
  const peek = await v('sandra', 'select tiles from game_letters where game_id = $1', [G]);
  ok('nobody can read the letters directly, so Barry’s stay his', /permission denied/i.test(peek.err || ''), JSON.stringify(peek));
  ok('  nor use the helpers', /permission denied/i.test((await v('sandra', `select cargo_value('Q')`)).err || '')
    && /permission denied/i.test((await v('sandra', `select cargo_finish($1, null, 'x')`, [G])).err || ''));
  const scores = await sheets(G);
  ok('  both cards start at 0', scores.me.score === 0 && scores.sandra.score === 0, JSON.stringify(scores));
  const two = (await db.query('select count(*)::int as n from game_letters where game_id = $1', [G])).rows[0].n;
  ok('  the bag and the two players: 3 rows of letters', two === 3);

  console.log('\nThe first word');
  ok('Barry can’t play: it is Sandra’s turn', /not your turn/.test((await play('me', G, 1, put(rB.slice(0, 2), 7, 7))).err || ''));
  ok('Sandra on an old turn: moved', (await play('sandra', G, 9, put(rS.slice(0, 2), 7, 7))).v === 'moved');
  ok('Sandra with letters she hasn’t got is refused', /not all yours/.test((await play('sandra', G, 1,
    put(sorted(FULL).split('').filter(l => !rS.includes(l)).slice(0, 2).join(''), 7, 7))).err || ''));
  ok('off the middle square is refused', /middle square/.test((await play('sandra', G, 1, put(rS.slice(0, 2), 0, 0))).err || ''));
  ok('one letter on its own is refused', /two letters/.test((await play('sandra', G, 1, [[7, 7, rS[0] === '?' ? 'e' : rS[0]]])).err || ''));
  ok('a corner turned is refused', /one line/.test((await play('sandra', G, 1, [[7, 7, 'X'], [8, 8, 'Y']].map((x, i) =>
    [x[0], x[1], rS[i] === '?' ? 'e' : rS[i]]))).err || ''));
  ok('off the board is refused', /square of the board/.test((await play('sandra', G, 1, [[7, 7, 'A'], [7, 15, 'B']])).err || ''));
  ok('two on one square is refused', /letter on it already/.test((await play('sandra', G, 1, [[7, 7, 'A'], [7, 7, 'B']])).err || ''));
  ok('a score that isn’t a number is refused', /not a number/.test((await play('sandra', G, 1, put(rS.slice(0, 2), 7, 7), 'lots')).err || ''));
  ok('words that aren’t letters are refused', /letters only/.test((await play('sandra', G, 1, put(rS.slice(0, 2), 7, 7), 5, ['<b>'])).err || ''));
  ok('nothing changed after all that', (await rack('sandra', G)) === rS && JSON.stringify((await game(G)).board.cells) === '{}');
  const first = put(rS.slice(0, 3), 7, 6);
  ok('Sandra plays three letters across the middle for 12', (await play('sandra', G, 1, first, 12, ['ABC'])).v === 'next');
  gm = await game(G);
  const rS2 = await rack('sandra', G);
  ok('  they are on the board', first.every(([r, c, l]) => gm.board.cells[r + ',' + c] === l), JSON.stringify(gm.board.cells));
  ok('  her letters are filled up to 7 from the bag, which has 83 now', /^[A-Z?]{7}$/.test(rS2) && gm.board.bag === 83, rS2 + ' ' + gm.board.bag);
  ok('  she keeps the 4 she didn’t play', sorted(rS.slice(3)).split('').every(l => rS2.includes(l)));
  ok('  12 on her card, and the turn is Barry’s', (await sheets(G)).sandra.score === 12 && gm.turn === 0 && gm.turn_no === 2);
  ok('  the last move says what it was', gm.board.last.k === 'play' && gm.board.last.seat === 1 && gm.board.last.s === 12
    && gm.board.last.at === 1 && gm.board.last.w[0] === 'ABC' && gm.board.log.length === 1, JSON.stringify(gm.board.last));
  ok('  and every letter is still accounted for', await allLetters(G) === sorted(FULL));

  console.log('\nThe next word');
  const rB2 = await rack('me', G);
  ok('Barry away from the others is refused', /join the letters/.test((await play('me', G, 2, put(rB2.slice(0, 2), 0, 0))).err || ''));
  ok('on top of Sandra’s is refused', /letter on it already/.test((await play('me', G, 2, put(rB2.slice(0, 2), 7, 6))).err || ''));
  const down = put(rB2.slice(0, 2), 8, 6, 'down');
  ok('down from her first letter is fine, with a word not in the list', (await play('me', G, 2, down, 7, ['AXY'], ['AXY'])).v === 'next');
  gm = await game(G);
  ok('  noted in the last move for everyone to see', JSON.stringify(gm.board.last.odd) === '["AXY"]' && gm.turn === 1 && gm.turn_no === 3);
  ok('  Barry has 7 on his card, and letters to match', (await sheets(G)).me.score === 7 && (await rack('me', G)).length === 7);

  console.log('\nSwapping and passing');
  const rS3 = await rack('sandra', G);
  ok('Sandra swapping letters she hasn’t got is refused', /not all yours/.test((await v('sandra',
    'select cargo_swap($1, 3, $2)', [G, sorted(FULL).split('').filter(l => !rS3.includes(l)).slice(0, 1).join('')])).err || ''));
  ok('Sandra swaps three', (await v('sandra', 'select cargo_swap($1, 3, $2)', [G, rS3.slice(0, 3)])).v === 'next');
  gm = await game(G);
  ok('  still 7 letters, the bag the same size, one turn with no word', (await rack('sandra', G)).length === 7
    && gm.board.bag === 81 && gm.board.idle === 1 && gm.board.last.k === 'swap' && gm.board.last.n === 3, JSON.stringify(gm.board));
  ok('  every letter still accounted for', await allLetters(G) === sorted(FULL));
  ok('Barry passes', (await v('me', 'select cargo_pass($1, 4)', [G])).v === 'next');
  ok('Sandra passes', (await v('sandra', 'select cargo_pass($1, 5)', [G])).v === 'next');
  gm = await game(G);
  ok('  three turns in a row with no word, and still going', gm.status === 'playing' && gm.board.idle === 3 && gm.board.last.k === 'pass');
  const before = await sheets(G), lB = await rack('me', G), lS = await rack('sandra', G);
  ok('Barry passes: everyone has now passed twice and the game ends', (await v('me', 'select cargo_pass($1, 6)', [G])).v === 'ended');
  gm = await game(G);
  const after = await sheets(G);
  const worth = s => s.split('').reduce((a, l) => a + ({ Q: 10, Z: 9, J: 8, X: 8, K: 5, V: 5, H: 4, Y: 4, F: 4, W: 4, C: 3, G: 3, M: 3, P: 3, B: 3, U: 2, D: 2, '?': 0 }[l] ?? 1), 0);
  ok('  ended: Everyone passed twice', gm.status === 'ended' && gm.end_reason === 'Everyone passed twice');
  ok('  each loses what their own letters are worth, which are shown', after.me.score === before.me.score - worth(lB)
    && after.sandra.score === before.sandra.score - worth(lS) && after.me.held === lB && after.sandra.left === worth(lS), JSON.stringify(after));
  ok('  nothing more can be played', (await play('sandra', G, 7, put('AB', 0, 0))).v === 'ended');

  console.log('\nOut of letters');
  const H = (await v('me', 'select new_cargo($1::uuid[], 0)', [[U.me, U.sandra, U.kate]])).v;
  ok('a game of three starts, Barry first', Number.isInteger(H) && (await game(H)).turn === 0);
  // The end of a game, made up: the bag empty, Barry with two letters left.
  await db.query(`update game_letters set tiles = '' where game_id = $1 and holder = 'bag'`, [H]);
  await db.query(`update game_letters set tiles = 'AB' where game_id = $1 and holder = $2`, [H, U.me]);
  await db.query(`update game_letters set tiles = 'QE' where game_id = $1 and holder = $2`, [H, U.sandra]);
  await db.query(`update game_letters set tiles = 'K?' where game_id = $1 and holder = $2`, [H, U.kate]);
  ok('a swap is refused with fewer than 7 in the bag', /Fewer than 7/.test((await v('me', 'select cargo_swap($1, 1, $2)', [H, 'A'])).err || ''));
  ok('Barry plays his last two letters for 10: the game ends', (await play('me', H, 1, put('AB', 7, 7), 10)).v === 'ended');
  gm = await game(H);
  const end = await sheets(H);
  ok('  ended: Out of letters', gm.status === 'ended' && gm.end_reason === 'Out of letters', gm.end_reason);
  ok('  Sandra loses 11 (Q and E), Kate 5 (K and a blank)', end.sandra.score === -11 && end.sandra.held === 'QE'
    && end.kate.score === -5 && end.kate.left === 5, JSON.stringify(end));
  ok('  and Barry gets their 16 on top of his 10', end.me.score === 26 && end.me.out === 16, JSON.stringify(end.me));

  console.log('\nStop, Clear it away and matches');
  const M1 = (await v('sandra', 'select new_cargo($1::uuid[], 0)', [[U.sandra, U.me]])).v;
  ok('Sandra starts a game with Barry, as a best of 3', (await v('sandra', 'select set_match($1, $2::jsonb)', [M1, JSON.stringify({ of: 3, first: M1 })])).err === undefined);
  ok('Barry stops it', (await v('me', 'select stop_game($1)', [M1])).err === undefined && (await game(M1)).end_reason === 'Stopped');
  const M2 = (await v('sandra', 'select new_cargo($1::uuid[], 1)', [[U.sandra, U.me]])).v;
  ok('the next game in the match is noted', (await v('sandra', 'select set_match($1, $2::jsonb)', [M2, JSON.stringify({ of: 3, first: M1 })])).err === undefined
    && (await game(M2)).match.first === M1);
  const L = (await v('sandra', 'select new_game($1::uuid[], 0)', [[U.sandra, U.me]])).v;
  ok('  but a game of Loxx can’t carry on a match of Cargo', /same players/.test((await v('sandra', 'select set_match($1, $2::jsonb)',
    [L, JSON.stringify({ of: 3, first: M1 })])).err || ''));
  ok('Barry can’t clear away Sandra’s game', /Only whoever started/.test((await v('me', 'select delete_game($1)', [M1])).err || ''));
  ok('Sandra clears it away, and its letters go with it', (await v('sandra', 'select delete_game($1)', [M1])).err === undefined
    && (await db.query('select count(*)::int as n from game_letters where game_id = $1', [M1])).rows[0].n === 0);

  console.log('\nLoxx and Pounds');
  ok('Loxx still starts', Number.isInteger((await v('me', 'select new_game($1::uuid[], 0)', [[U.me, U.kate]])).v));
  ok('and Pounds', Number.isInteger((await v('me', 'select new_pounds($1::uuid[], 0, false)', [[U.me]])).v));
  ok('neither has any letters', (await db.query(`select count(*)::int as n from game_letters l join games g on g.id = l.game_id
    where g.kind <> 'cargo'`)).rows[0].n === 0);
  ok('a game of Pounds can’t be played as Cargo', /not a game of Cargo/.test((await v('me', 'select cargo_pass($1, 1)',
    [(await db.query(`select id from games where kind = 'pounds'`)).rows[0].id])).err || ''));

  console.log('\nThe step file');
  ok('a new table, said at the top for the backup scripts', /create table if not exists game_letters/.test(step)
    && /both backup scripts include game_letters/.test(step));
  ok('no names, emails or secrets in the step file', !/@[a-z0-9-]+\.[a-z]/i.test(step.replace(/YOUR-EMAIL-HERE/g, ''))
    && !/service_role|vapid|REMINDER_SECRET|sb_secret|eyJ/i.test(step) && !/Barry|Sandra|Teutenberg/i.test(step));

  console.log(`\n${pass} passed, ${fail} failed`);
})();
