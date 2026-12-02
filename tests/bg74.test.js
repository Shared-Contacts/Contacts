// Step 74 (Backgammon with someone, ML466, 2 Dec 2026) run for real in an
// in-memory Postgres (pglite), after steps 57, 58, 60, 69 and 73, as the
// live database has them: it runs, runs again safely, and its check shows 7
// ticks. Then random games, every play checked both ways against the rules
// in index.html (what the database allows, the app allows, and the other
// way round), wrong plays refused, the higher number, a turn with no move,
// the bar, gammons and backgammons with the cube, doubling, taking,
// redoubling and dropping, a game without the cube, the Crawford game, and
// whose turn it is.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const fs = require('fs'), vm = require('vm'), path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const ctx = {}; vm.createContext(ctx);
const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const ENGINE = page.slice(page.indexOf('/* ---------- the rules ----------'), page.indexOf('/* ---------- the board ----------'));
vm.runInContext(ENGINE + '\nthis.E={BG_START_PTS,bgSide,bgJoin,bgStep,bgPlays,bgWinKind,bgDiceList,bgMost};', ctx);
const E = ctx.E;
const DB = path.join(__dirname, '..', 'database');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b' };
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
let seed = 4242; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
(async () => {
  const db = new PGlite();
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}');`);
  for (const n of [57, 58, 60, 69, 73, 74]) await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8'));
  const r74 = await db.query(fs.readFileSync(path.join(DB, 'contacts-step74.sql'), 'utf8').split('-- ---------- Check it took ----------')[1]);
  ok('step 74 runs (twice), and its check shows 7 ticks', r74.rows.length === 7, JSON.stringify(r74.rows));
  await db.exec(fs.readFileSync(path.join(DB, 'contacts-step74.sql'), 'utf8'));
  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => { await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]); return tx.query(sql, args); });
      return { v: r.rows[0] && r.rows[0].v }; } catch (e) { return { err: e.message }; } };
  const game = async g => (await db.query('select * from games where id = $1', [g])).rows[0];
  const seatOf = (gm, who) => db.query('select seat from game_players where game_id = $1 and user_id = $2', [gm, U[who]]).then(r => r.rows[0].seat);

  // Start one.
  const st = await as('me', 'select new_backgammon($1::uuid[], true, false) as v', [[U.me, U.sandra]]);
  const G = Number(st.v);
  let gm = await game(G);
  const o = gm.board.open;
  ok('a new game: the opening roll differs, and the higher goes first with both numbers', o[0] !== o[1] && gm.turn === (o[0] > o[1] ? 0 : 1)
    && JSON.stringify(gm.board.dice) === JSON.stringify(o) && JSON.stringify(gm.board.pts) === JSON.stringify(E.BG_START_PTS), JSON.stringify(gm.board));
  ok('  nobody else can start one for the two of you', !!(await as('me', 'select new_backgammon($1::uuid[]) as v', [[U.me, U.me]])).err
    && !!(await as('me', 'select new_backgammon($1::uuid[]) as v', [[U.sandra, U.sandra]])).err);
  const whoSeat = async s => (await seatOf(G, 'me')) === s ? 'me' : 'sandra';

  // Play the game out at random, checking the server agrees with the engine every turn.
  let agree = 0, bad = '', refused = 0, wrongRefusal = '', turns = 0;
  for (let ply = 0; ply < 400; ply++) {
    gm = await game(G); if (gm.status !== 'playing') break;
    const who = await whoSeat(gm.turn), other = who === 'me' ? 'sandra' : 'me';
    if (!gm.board.dice) {
      const notYou = await as(other, 'select bg_roll($1, $2) as v', [G, gm.turn_no]);
      if (!/not your turn/.test(notYou.err || '')) bad = bad || 'the other could roll: ' + JSON.stringify(notYou);
      const r = await as(who, 'select bg_roll($1, $2) as v', [G, gm.turn_no]);
      if (r.v !== 'ok') { bad = bad || 'roll: ' + JSON.stringify(r); break; }
      gm = await game(G);
    }
    const dice = gm.board.dice, { a, b } = E.bgSide(gm.board, gm.turn);
    const plays = E.bgPlays(a, b, dice);
    // Try a wrong play now and then: one number short, or a die not rolled.
    if (plays[0].steps.length >= 1 && rnd() < 0.3) {
      const short = plays[0].steps.slice(0, -1).map(s => [s[0], s[1]]);
      const r = await as(who, 'select bg_move($1, $2, $3::jsonb) as v', [G, gm.turn_no, JSON.stringify(short)]);
      if (r.err) refused++; else wrongRefusal = wrongRefusal || 'a play one short was let through: ' + JSON.stringify({ dice, short });
      const notRolled = [1, 2, 3, 4, 5, 6].find(d => !dice.includes(d));
      const r2 = await as(who, 'select bg_move($1, $2, $3::jsonb) as v', [G, gm.turn_no, JSON.stringify([[24, notRolled]])]);
      if (r2.err) refused++; else wrongRefusal = wrongRefusal || 'a number not rolled was let through';
    }
    const p = plays[Math.floor(rnd() * plays.length)];
    const r = await as(who, 'select bg_move($1, $2, $3::jsonb) as v', [G, gm.turn_no, JSON.stringify(p.steps.map(s => [s[0], s[1]]))]);
    if (r.err) { bad = bad || 'refused a legal play: ' + r.err + ' ' + JSON.stringify({ a, b, dice, steps: p.steps }); break; }
    const after = await game(G), want = E.bgJoin(p.a, p.b, gm.turn);
    const same = JSON.stringify(after.board.pts) === JSON.stringify(want.pts) && JSON.stringify(after.board.bar) === JSON.stringify(want.bar)
      && JSON.stringify(after.board.off) === JSON.stringify(want.off)
      && JSON.stringify(after.board.last.m) === JSON.stringify(p.steps.map(s => [s[0], s[2], s[3]]));
    if (same) agree++; else { bad = bad || 'different board: ' + JSON.stringify({ got: after.board, want }); break; }
    turns++;
    if (after.status === 'ended') {
      const kind = E.bgWinKind(p.a, p.b);
      ok(`the game ends when ${who === 'me' ? 'Barry' : 'Sandra'} bears off the last: ${kind === 1 ? 'a single' : kind === 2 ? 'a gammon' : 'a backgammon'}, `
        + kind + ' point' + (kind > 1 ? 's' : ''), after.board.win.seat === gm.turn && after.board.win.pts === kind && after.board.win.kind === kind
        && after.end_reason === 'Borne off', JSON.stringify(after.board.win));
      const sc = (await db.query('select user_id, sheet from game_players where game_id = $1 order by seat', [G])).rows;
      ok('  the winner\'s card has the points', sc[gm.turn].sheet.score === kind && sc[1 - gm.turn].sheet.score === 0);
      break;
    }
    if (after.turn !== 1 - gm.turn || after.turn_no !== gm.turn_no + 1 || after.board.dice !== null) { bad = bad || 'the turn did not pass'; break; }
  }
  ok(`every legal play accepted, and the server's board the same as the phone's (${agree} turns)`, !bad && agree === turns && turns > 20, bad);
  ok(`wrong plays refused (${refused})`, !wrongRefusal && refused > 5, wrongRefusal);

  // Positions set directly: the special rules.
  const setBoard = async (bd, turn) => { await db.query(`update games set status = 'playing', ended_at = null, turn = $2, board = $3::jsonb where id = $1`, [G, turn, JSON.stringify(bd)]); return game(G); };
  const make = (a, b) => Object.assign({ cube: 1, owner: null, offer: null, cubeon: true, crawford: false }, E.bgJoin(a, b, 0));
  const meSeat = await seatOf(G, 'me');
  const tryMove = async (bd, m) => { const g0 = await setBoard(Object.assign({}, bd, { dice: bd.dice }), meSeat); return as('me', 'select bg_move($1, $2, $3::jsonb) as v', [G, g0.turn_no, JSON.stringify(m)]); };
  const side = (a, b) => meSeat === 0 ? make(a, b) : Object.assign({ cube: 1, owner: null, offer: null, cubeon: true, crawford: false }, E.bgJoin(a, b, 1));
  { const a = new Array(26).fill(0), b = new Array(26).fill(0);
    a[12] = 1; a[3] = 14; b[25 - 11] = 2; b[25 - 1] = 2; b[25 - 2] = 2; b[0] = 9;
    const bd = Object.assign(side(a, b), { dice: [6, 4] });
    ok('either number alone but not both: the 4 alone is refused', /must be the higher/.test((await tryMove(bd, [[12, 4]])).err || ''));
    ok('  and the 6 alone is accepted', (await tryMove(bd, [[12, 6]])).v === 'next');
  }
  { const a = new Array(26).fill(0), b = new Array(26).fill(0);
    a[13] = 15; b[25 - 7] = 2; b[25 - 11] = 2; b[0] = 11;
    const bd = Object.assign(side(a, b), { dice: [6, 2] });
    ok('nothing can be played: an empty move passes the turn', (await tryMove(bd, [])).v === 'next');
    const bd2 = Object.assign(side(a, b), { dice: [5, 2] });
    ok('  but not when something can', /as many of your numbers/.test((await tryMove(bd2, [])).err || ''));
  }
  { const a = new Array(26).fill(0), b = new Array(26).fill(0);
    a[25] = 1; a[6] = 14; b[3] = 1; b[5] = 2; b[0] = 12;
    const bd = Object.assign(side(a, b), { dice: [5, 3] });
    ok('on the bar: moving another counter first is refused', /cannot move/.test((await tryMove(bd, [[6, 3], [25, 5]])).err || ''));
    ok('  coming in on their point is refused', /cannot move/.test((await tryMove(bd, [[25, 5]])).err || ''));
    const r = await tryMove(bd, [[25, 3], [6, 5]]);
    const g1 = await game(G), s1 = E.bgSide(g1.board, meSeat);
    ok('  coming in on a lone counter hits it: it goes to their bar', r.v === 'next' && s1.b[25] === 1 && s1.a[22] === 1 && g1.board.last.m[0][2] === true);
  }
  { const a = new Array(26).fill(0), b = new Array(26).fill(0);
    a[2] = 1; a[0] = 14; b[25 - 20] = 15;     // their counters all still in my... far away: none off
    let bd = Object.assign(side(a, b), { dice: [6, 1], cube: 2, owner: meSeat });
    let r = await tryMove(bd, [[2, 6]]);
    let g1 = await game(G);
    ok('the last counter off, theirs none off: a gammon, at the cube\'s 2 is 4 points', r.v === 'ended' && g1.board.win.pts === 4 && g1.board.win.kind === 2, JSON.stringify(g1.board.win));
    b[25 - 20] = 14; b[25 - 3] = 1;           // one still in my home board
    bd = Object.assign(side(a, b), { dice: [6, 1], cube: 1 });
    r = await tryMove(bd, [[2, 6]]); g1 = await game(G);
    ok('  one of theirs still in my home board: a backgammon, 3', r.v === 'ended' && g1.board.win.pts === 3 && g1.board.win.kind === 3);
  }
  // The cube.
  { const g0 = await setBoard(Object.assign(side((() => { const { a } = E.bgSide({ pts: E.BG_START_PTS, bar: [0, 0], off: [0, 0] }, 0); return a; })(),
      (() => { const { a } = E.bgSide({ pts: E.BG_START_PTS, bar: [0, 0], off: [0, 0] }, 0); return a; })()), { dice: null }), meSeat);
    let r = await as('me', 'select bg_double($1, $2) as v', [G, g0.turn_no]);
    let g1 = await game(G);
    ok('doubling: the turn goes to Sandra to answer, the cube offered at 2', r.v === 'next' && g1.turn === 1 - meSeat && g1.board.offer === meSeat && g1.board.last.v === 2);
    ok('  Barry can\'t roll meanwhile', /not your turn/.test((await as('me', 'select bg_roll($1, $2) as v', [G, g1.turn_no])).err || ''));
    ok('  nor can Sandra roll before answering', /Take or drop/.test((await as('sandra', 'select bg_roll($1, $2) as v', [G, g1.turn_no])).err || ''));
    r = await as('sandra', 'select bg_take($1, $2) as v', [G, g1.turn_no]); g1 = await game(G);
    ok('  she takes: the cube is hers at 2, and it is Barry\'s turn to roll', r.v === 'next' && g1.board.cube === 2 && g1.board.owner === 1 - meSeat
      && g1.board.offer === null && g1.turn === meSeat && !g1.board.dice);
    ok('  Barry can\'t double again: the cube is hers', /not yours/.test((await as('me', 'select bg_double($1, $2) as v', [G, g1.turn_no])).err || ''));
    await as('me', 'select bg_roll($1, $2) as v', [G, g1.turn_no]);
    g1 = await game(G);
    const s = E.bgSide(g1.board, meSeat), p = E.bgPlays(s.a, s.b, g1.board.dice)[0];
    await as('me', 'select bg_move($1, $2, $3::jsonb) as v', [G, g1.turn_no, JSON.stringify(p.steps.map(x => [x[0], x[1]]))]);
    g1 = await game(G);
    r = await as('sandra', 'select bg_double($1, $2) as v', [G, g1.turn_no]); g1 = await game(G);
    ok('  she redoubles to 4', r.v === 'next' && g1.board.last.v === 4 && g1.board.offer === 1 - meSeat);
    r = await as('me', 'select bg_drop($1, $2) as v', [G, g1.turn_no]); g1 = await game(G);
    ok('  Barry drops: she wins 2 (the cube before), the game over', r.v === 'ended' && g1.status === 'ended' && g1.board.win.seat === 1 - meSeat
      && g1.board.win.pts === 2 && g1.board.win.kind === 0 && g1.end_reason === 'Dropped');
  }
  { const start = E.bgSide({ pts: E.BG_START_PTS, bar: [0, 0], off: [0, 0] }, 0).a;
    let g0 = await setBoard(Object.assign(side(start, start), { dice: null, cubeon: false }), meSeat);
    ok('without the cube: no doubling', /without the doubling cube/.test((await as('me', 'select bg_double($1, $2) as v', [G, g0.turn_no])).err || ''));
    g0 = await setBoard(Object.assign(side(start, start), { dice: null, crawford: true }), meSeat);
    ok('  nor in the Crawford game', /Crawford/.test((await as('me', 'select bg_double($1, $2) as v', [G, g0.turn_no])).err || ''));
    g0 = await setBoard(Object.assign(side(start, start), { dice: [3, 1] }), meSeat);
    ok('  nor after rolling', /before you roll/.test((await as('me', 'select bg_double($1, $2) as v', [G, g0.turn_no])).err || ''));
    ok('a move at an old turn number is turned away as moved on', (await as('me', 'select bg_move($1, $2, $3::jsonb) as v', [G, g0.turn_no - 1, '[]'])).v === 'moved');
    ok('Sandra can\'t move for Barry', /not your turn/.test((await as('sandra', 'select bg_move($1, $2, $3::jsonb) as v', [G, g0.turn_no, '[[8,3],[6,1]]'])).err || ''));
  }
  ok('a stranger can\'t see or touch it', !!(await (async () => { try { await db.transaction(async tx => { await tx.query(`select set_config('app.uid', '00000000-0000-0000-0000-00000000000c', true)`); await tx.query('select bg_roll($1, 1)', [G]); }); return null; } catch (e) { return e.message; } })()));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
