// Backgammon on two phones at once (ML466, 2 Dec 2026): Barry's and
// Sandra's, two pages of the real app, playing against the real SQL of
// steps 57, 58, 60, 69, 73 and 74 in an in-memory Postgres (pglite), each
// asking the database as themselves. The dice are the database's, set in
// turn by the test. Covers starting a match, the opening roll, a move
// appearing on the other phone counter by counter and in that phone's own
// numbering, a hit and the bar, the doubling cube (double, take, drop), a
// game won (with the cube, and a gammon), the match carried on with Next
// game, the Crawford game and the one after it, the match won, Stop game and
// Clear it away.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
// Without it this suite says it was skipped, rather than failing.
const path = require('path'), fs = require('fs');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const { chromium } = require('playwright');
const { answerLkAsks } = require('./lkask');
const DB = path.join(__dirname, '..', 'database');
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b' };
const back = Object.fromEntries(Object.entries(U).map(([k, v]) => [v, k]));
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
// A board in the database's own terms (Barry plus, Sandra minus): Barry's
// counters by his point numbers, Sandra's by hers.
function PTS(barry, sandra) {
  const x = new Array(24).fill(0);
  for (const [p, n] of Object.entries(barry)) x[p - 1] += n;
  for (const [q, n] of Object.entries(sandra)) x[24 - q] -= n;
  return x;
}

(async () => {
  const db = new PGlite();
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}');`);
  for (const n of [57, 58, 60, 69, 73, 74, 75]) await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8'));
  // The dice: the next numbers the test has queued, else random as usual.
  await db.exec(`create table test_dice (n serial primary key, d int);
    create or replace function bg_die() returns int language plpgsql volatile set search_path = public as $$
    declare k int; r int;
    begin
      select n, d into k, r from test_dice order by n limit 1;
      if k is null then return 1 + floor(random() * 6)::int; end if;
      delete from test_dice where n = k;
      return r;
    end $$;`);
  const dice = async (...d) => { for (const x of d) await db.query('insert into test_dice (d) values ($1)', [x]); };

  const pages = {};
  const out = r => { const o = { ...r };
    ['user_id', 'created_by'].forEach(k => { if (o[k]) o[k] = back[o[k]] || o[k]; });
    ['created_at', 'ended_at', 'updated_at'].forEach(k => { if (o[k] instanceof Date) o[k] = o[k].toISOString(); });
    ['id', 'game_id'].forEach(k => { if (o[k] != null) o[k] = Number(o[k]); }); return o; };
  const asUser = (who, sql, args) => db.transaction(async tx => {
    await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]); return tx.query(sql, args); });
  async function call(who, kind, name, a) {
    try {
      if (kind === 'select') {
        const where = a.eq ? ` and ${a.eq[0] === 'game_id' ? 'game_id' : 'id'} = ${Number(a.eq[1])}` : '';
        const r = await asUser(who, name === 'games' ? `select * from games where in_game(id)${where} order by created_at desc`
          : `select * from game_players where in_game(game_id)${where}`);
        return { data: r.rows.map(out), error: null };
      }
      const turn = ['select %s($1, $2) as v', a => [a.g, a.at_turn]];
      const sql = {
        new_backgammon: ['select new_backgammon($1::uuid[], $2, $3) as v', a => [a.players.map(x => U[x] || x), a.cube, a.crawford]],
        bg_roll: turn, bg_double: turn, bg_take: turn, bg_drop: turn,
        bg_move: ['select bg_move($1, $2, $3::jsonb) as v', a => [a.g, a.at_turn, JSON.stringify(a.m)]],
        set_match: ['select set_match($1, $2::jsonb) as v', a => [a.g, JSON.stringify(a.m)]],
        stop_game: ['select stop_game($1) as v', a => [a.g]], delete_game: ['select delete_game($1) as v', a => [a.g]] }[name];
      if (!sql) return null;
      const r = await asUser(who, sql[0].replace('%s', name), sql[1](a));
      let v = r.rows[0].v; if (typeof v === 'bigint') v = Number(v);
      for (const [k, pg] of Object.entries(pages)) if (k !== who)
        pg.evaluate(() => (window.__live || []).forEach(f => f())).catch(() => {});
      return { data: v === '' ? null : v, error: null };
    } catch (e) { return { data: null, error: { message: e.message } }; }
  }
  const row = async g => (await db.query('select kind, status, turn, turn_no, board, match, end_reason from games where id = $1', [g])).rows[0];
  const sheets = async g => Object.fromEntries((await db.query('select user_id, seat, sheet from game_players where game_id = $1', [g])).rows
    .map(r => [back[r.user_id], r]));
  // Change the board in the database (a position chosen for the test), and
  // let both phones fetch it.
  const setBoard = async (g, patch, turn) => {
    await db.query(`update games set board = board || $2::jsonb${turn != null ? ', turn = ' + Number(turn) : ''} where id = $1`, [g, JSON.stringify(patch)]);
    for (const p of Object.values(pages)) await p.evaluate(async g => { await lkReload(g); BG_T = null; BG_SEL = null; bgPaint(); }, g);
  };

  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const errors = [];
  const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|not your turn|Crawford|cannot move|^\[object Object\]$|JSHandle@object/i;
  async function phone(who) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    await p.emulateMedia({ reducedMotion: 'reduce' });
    p.on('pageerror', e => errors.push(who + ' PAGE ERROR: ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push(who + ' CONSOLE: ' + m.text()); });
    await p.exposeFunction('__db', (kind, name, a) => call(who, kind, name, a));
    if (who !== 'me') await p.addInitScript(w => { let real;
      Object.defineProperty(window, 'supabase', { configurable: true, get: () => real, set: v => { real = { createClient: (...x) => {
        const c = v.createClient(...x); c.auth.getUser = () => Promise.resolve({ data: { user: { id: w, email: w + '@example.com' } } }); return c; } }; } }); }, who);
    await p.goto('file://' + path.join(__dirname, 'boot.html'));
    await p.waitForTimeout(900);
    const asked = [];
    await answerLkAsks(p, m => { asked.push(m); return p.answer !== false; });
    if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
    await p.evaluate(() => {
      WX_OFF = true; BSKY_OFF = true; BG_PACE = 0.05;
      const rpc0 = sb.rpc, from0 = sb.from;
      sb.rpc = async (name, a) => (await window.__db('rpc', name, a)) || rpc0(name, a);
      sb.from = t => {
        if (t !== 'games' && t !== 'game_players') return from0(t);
        const q = { eq: null }, api = {};
        ['select', 'order'].forEach(m => api[m] = () => api);
        api.eq = (c, v) => { q.eq = [c, v]; return api; };
        api.then = (f, r) => window.__db('select', t, q).then(f, r);
        return api;
      };
      window.__live = [];
      sb.channel = () => ({ on(_a, _b, cb) { window.__live.push(cb); return this; }, subscribe() { return this; } });
      sb.removeChannel = () => { window.__live = []; };
    });
    p.asked = asked;
    pages[who] = p;
    return p;
  }
  const B = await phone('me'), S = await phone('sandra');
  ok('Sandra’s phone is signed in as Sandra', await S.evaluate(() => ME.id) === 'sandra' && await B.evaluate(() => ME.id) === 'me');
  const wait = (p, ms = 400) => p.waitForTimeout(ms);
  const both = (ms = 1000) => B.waitForTimeout(ms);
  const txt = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const status = p => txt(p, '#bgStatus');
  const meta = p => txt(p, '.bgmeta');
  const just = p => txt(p, '#bgStage .bgjust span');
  const over = p => txt(p, '.bgover');
  const toasts = p => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = p => p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const cur = p => p.evaluate(() => BG_CUR);
  const has = async (p, sel) => !!(await p.$(sel));
  const pt = async (p, n) => { await p.click(`[data-bgp="${n}"]`, { timeout: 4000 }); await wait(p, 120); };
  const mine = p => p.evaluate(() => { const v = bgView(), t = bgTurnNow(v); return t ? t.a : bgSide(v.bd, v.seat).a; });
  const settled = async p => { for (let i = 0; i < 60; i++) { if (await p.evaluate(() => !BG_SHOW && !BG_BUSY)) return; await wait(p, 50); } };
  async function openFromList(p, id) {
    await p.evaluate(() => openGames()); await wait(p, 500);
    await p.click(`[data-lkgame="${id}"]`); await wait(p, 800);
  }

  // ---------------------------------------------------------------
  console.log('\nBarry starts a match with Sandra, to 5 points');
  await B.evaluate(() => openGames()); await wait(B, 500);
  await B.click('#bgNew'); await wait(B, 300);
  ok('With someone: who, and the doubling cube, unticked to start with (ML475)', await has(B, '#bgwWho option[value="sandra"]') && await B.evaluate(() => !$('bgwCube').checked));
  await B.evaluate(() => { $('bgwCube').checked = true; });
  await dice(5, 2);
  await B.selectOption('#bgwWho', 'sandra'); await B.click('#bgwGo');
  await B.waitForSelector('#gmPick', { timeout: 4000 }).catch(() => {});
  ok('then a match to how many points: 3, 5 or 7', /A match to how many points\?/.test(await txt(B, '#gmPick'))
    && /Match to 5 points/.test(await txt(B, '#gmPick')) && /gammon 2/.test(await txt(B, '#gmPick')), await txt(B, '#gmPick'));
  await B.click('[data-gmof="5"]'); await wait(B, 1200);
  const G1 = await cur(B);
  let r = await row(G1);
  ok('new_backgammon made it: Barry 5, Sandra 2, so Barry goes first with 5-2', r && r.kind === 'backgammon' && r.status === 'playing'
    && r.turn === 0 && r.board.dice.join() === '5,2' && r.board.open.join() === '5,2', JSON.stringify(r && r.board));
  ok('  with the cube, not a Crawford game, the first of a match to 5', r.board.cubeon === true && r.board.crawford === false
    && r.match.of === 5 && Number(r.match.first) === G1);
  ok('  Barry’s phone is on it: the opening roll, his to move', /Opening roll: you 5, Sandra 2, so you go first/.test(await status(B)), await status(B));
  ok('  he has the light counters, lit up in the bar as it is his turn', await has(B, '.bgmeta .bgchip.l') && await has(B, '.bgpl.on[data-bgpl="me"] .bgchip.l'));
  await S.evaluate(() => lkReload());
  ok('on Sandra’s list, not yet her turn', await S.evaluate(id => lkGame(id) && lkGame(id).kind === 'backgammon' && lkWaitingCount() === 0, G1));
  await S.evaluate(() => openGames()); await wait(S, 400);
  ok('  listed as Backgammon with Barry, his turn, game 1 of a match to 5', /Backgammon with Barry/.test(await txt(S, `[data-lkgame="${G1}"]`))
    && /Barry’s turn · match to 5, game 1/.test(await txt(S, `[data-lkgame="${G1}"]`)), await txt(S, `[data-lkgame="${G1}"]`));
  await openFromList(S, G1);
  ok('  she opens it: Barry’s turn, he rolled 5-2', /Barry’s turn\. Rolled 5-2/.test(await status(S)), await status(S));
  ok('  her counters dark, the board from her side: 2 on her 24, 5 on her 13, 3 on 8, 5 on 6', await has(S, '.bgmeta .bgchip.d')
    && (await mine(S)).slice(1, 25).join() === '0,0,0,0,0,5,0,3,0,0,0,0,5,0,0,0,0,0,0,0,0,0,0,2');
  await clearToasts(S); await pt(S, 6);
  ok('  tapping the board in his turn: wait for your turn', /Wait for your turn: it is Barry’s/.test(await toasts(S)));

  // ---------------------------------------------------------------
  console.log('\nBarry plays 13/8, 13/11');
  await pt(B, 13); await pt(B, 8); await pt(B, 13); await pt(B, 11);
  await clearToasts(S);
  await B.click('#bgDone'); await both(1200); await settled(S);
  r = await row(G1);
  ok('bg_move took it: his counters moved, Sandra’s turn', r.turn === 1 && r.board.pts[12] === 3 && r.board.pts[7] === 4 && r.board.pts[10] === 1
    && JSON.stringify(r.board.last.m) === '[[13,8,false],[13,11,false]]', JSON.stringify(r.board.last));
  ok('Sandra’s phone: her turn, roll or double, with a note', /Your turn\. Roll, or double/.test(await status(S)) && /Your turn/.test(await toasts(S)), await status(S));
  await S.click('#bgMenu'); await S.waitForTimeout(100);
  ok('  his roll and move written out, in her numbering, and Show their move again in the ⋮ menu (ML475)', /^Barry rolled 5 and 2: 12\/17, 12\/14$/.test(await just(S))
    && await S.evaluate(() => !!$('bgReplay')), await just(S));
  await S.click('#bgMenuBack'); await S.waitForTimeout(100);
  ok('  where his counters landed ringed in gold on her board', await S.evaluate(() => document.querySelectorAll('#bgStage .bglast').length) === 2);
  ok('  the Games tile: hers counts it, his does not', await S.evaluate(() => lkWaitingCount()) === 1 && await B.evaluate(() => lkWaitingCount()) === 0);
  ok('Barry’s phone: Sandra’s turn, waiting for her to roll', /Sandra’s turn\. Waiting for them to roll/.test(await status(B)), await status(B));
  const sneak = await B.evaluate(g => sb.rpc('bg_roll', { g, at_turn: lkGame(g).turn_no }), G1);
  ok('  he can’t roll for her: the database says no', /It is not your turn/.test(sneak.error && sneak.error.message));

  // ---------------------------------------------------------------
  console.log('\nSandra rolls 6-4 and hits');
  await dice(6, 4);
  await S.click('#bgRoll'); await wait(S, 600);
  ok('her roll comes from the database: 6-4', (await row(G1)).board.dice.join() === '6,4' && /Move 6 and 4/.test(await status(S)), await status(S));
  ok('  Barry’s phone sees the roll', await B.evaluate(() => true) && (await both(800), /Rolled 6-4/.test(await status(B))), await status(B));
  await pt(S, 24);
  ok('  from her 24, his blot on her 14 is one of the lit places', await S.evaluate(() => bgTargets(BG_T, 24).has(14)));
  await pt(S, 14);
  await clearToasts(B);
  await S.click('#bgDone'); await both(1200); await settled(B);
  r = await row(G1);
  ok('the hit: Barry’s counter on the bar', r.board.bar.join() === '1,0' && r.board.last.m.some(x => x[2] === true), JSON.stringify(r.board));
  ok('  on his phone too, with her roll and move written his way: Sandra rolled 6 and 4: 1/5, 5/11*', (await mine(B))[25] === 1
    && /^Sandra rolled 6 and 4: 1\/5, 5\/11\*$/.test(await just(B)), await just(B));
  ok('  his turn, with a note', /Your turn\. Roll, or double/.test(await status(B)) && /Your turn/.test(await toasts(B)));

  // ---------------------------------------------------------------
  console.log('\nThe doubling cube');
  B.answer = true; B.asked.length = 0; await clearToasts(S);
  await B.click('#bgDouble'); await both(1200);
  r = await row(G1);
  ok('Barry doubles (asked first): Sandra to answer', B.asked.some(m => /Double to 2\?/.test(m)) && r.board.offer === 0 && r.turn === 1);
  ok('  her phone: Barry has doubled, take or drop', /Barry has doubled/.test(await toasts(S)) && /Barry doubles to 2/.test(await status(S))
    && await has(S, '#bgTake') && await has(S, '#bgDrop'), await status(S));
  ok('  his: waiting for her', /You have doubled\. Waiting for Sandra to take or drop/.test(await status(B)), await status(B));
  await clearToasts(B);
  await S.click('#bgTake'); await both(1200);
  r = await row(G1);
  ok('she takes: the cube at 2, hers, back to Barry to roll', r.board.cube === 2 && r.board.owner === 1 && r.board.offer === null && r.turn === 0);
  ok('  his phone: Sandra took, the game worth 2; no Double for him now', /Sandra took: the game is now worth 2/.test(await toasts(B))
    && /Your turn\. Roll\./.test(await status(B)) && !(await has(B, '#bgDouble')) && await txt(B, '#bgStage .bgcube text') === '2', await toasts(B));
  const d2 = await B.evaluate(g => sb.rpc('bg_double', { g, at_turn: lkGame(g).turn_no }), G1);
  ok('  nor will the database let him', /The cube is not yours to double/.test(d2.error && d2.error.message), JSON.stringify(d2));
  await dice(5, 6);
  await B.click('#bgRoll'); await wait(B, 600);
  ok('he rolls 5-6: the counter on the bar is picked out; only the 5 brings it in (19 is hers)', await B.evaluate(() => BG_SEL === 25
    && bgTargets(BG_T, 25).has(20) && !bgTargets(BG_T, 25).has(19)));
  const wrong = await B.evaluate(g => sb.rpc('bg_move', { g, at_turn: lkGame(g).turn_no, m: [[13, 6], [25, 5]] }), G1);
  ok('  moving another counter first is refused by the database too', !!(wrong.error && /cannot move/.test(wrong.error.message)), JSON.stringify(wrong));
  await pt(B, 20); await pt(B, 13); await pt(B, 7);
  await B.click('#bgDone'); await both(1200); await settled(S);
  ok('  in, and 13/7: Sandra’s turn', (await row(G1)).turn === 1 && /Your turn/.test(await status(S)));

  // ---------------------------------------------------------------
  console.log('\nSandra wins the game, with the cube at 2');
  await setBoard(G1, { pts: PTS({ 6: 13 }, { 1: 1 }), bar: [0, 0], off: [2, 14], dice: null }, 1);
  await dice(3, 1);
  await S.click('#bgRoll'); await wait(S, 600);
  await pt(S, 1);
  ok('her last counter, on her 1: the tray lights up', await S.evaluate(() => !!document.querySelector('#bgStage rect.bgtgt')));
  await S.click('[data-bgp="0"]'); await wait(S, 150);
  await S.click('#bgDone'); await both(1400);
  r = await row(G1);
  const sh = await sheets(G1);
  ok('borne off: she wins a single game, 2 with the cube (Barry has 2 off)', r.status === 'ended' && r.end_reason === 'Borne off'
    && r.board.win.seat === 1 && r.board.win.pts === 2 && r.board.win.kind === 1 && sh.sandra.sheet.score === 2 && sh.me.sheet.score === 0,
    JSON.stringify(r.board.win) + JSON.stringify(sh));
  ok('Sandra’s phone: You win, 2 points; a single, with the cube at 2', /You win, 2 points/.test(await over(S)) && /A single, with the cube at 2/.test(await over(S)), await over(S));
  ok('  the match: to 5 points, her 2 to his 0, and Next game', /Match to 5 points: You 2, Barry 0/.test(await over(S)) && await has(S, '#bgNext'), await over(S));
  ok('Barry’s phone: Sandra wins, 2 points; Next game there too', /Sandra wins, 2 points/.test(await over(B)) && await has(B, '#bgNext'), await over(B));
  await B.evaluate(() => bgBackToList()); await wait(B, 400);
  ok('Barry’s Games: under Going on, the match to 5 with Sandra, not finished, Sandra 2', /Going on/.test(await txt(B, '#gamesBody'))
    && /Match to 5 with Sandra/.test(await txt(B, '#gamesBody')) && /Not finished: Sandra 2, You 0/.test(await txt(B, '#gamesBody'))
    && /The first to 5 points wins/.test(await txt(B, '#gamesBody')), await txt(B, '#gamesBody'));
  ok('  the game itself: Sandra won, 2 points; 0 for him', /Sandra won, 2 points/.test(await txt(B, `[data-lkgame="${G1}"]`))
    && /0/.test(await txt(B, `[data-lkgame="${G1}"] .lkpts`)), await txt(B, `[data-lkgame="${G1}"]`));

  // ---------------------------------------------------------------
  console.log('\nNext game, and a gammon');
  await dice(1, 4);
  await B.click(`[data-gmnext]`); await wait(B, 1400);
  const G2 = await cur(B);
  r = await row(G2);
  ok('Next game: the same match, with the cube, not Crawford; Sandra (4) goes first', G2 > G1 && r.match.of === 5 && Number(r.match.first) === G1
    && r.board.cubeon === true && r.board.crawford === false && r.turn === 1, JSON.stringify(r));
  await both(800);
  ok('  Sandra’s phone, on the finished game, follows to it by itself', await cur(S) === G2 && /Barry has started a new game/.test(await toasts(S)), String(await cur(S)));
  ok('  game 2 of the match, in the bar', /^Match to 5, game 2$/.test(await txt(S, '.bglevel')), await txt(S, '.bgbar'));
  await setBoard(G2, { pts: PTS({ 6: 15 }, { 1: 1 }), bar: [0, 0], off: [0, 14] });
  await pt(S, 1); await S.click('[data-bgp="0"]'); await wait(S, 150);
  await S.click('#bgDone'); await both(1400);
  r = await row(G2);
  ok('Barry has none off: a gammon, 2 points', r.status === 'ended' && r.board.win.kind === 2 && r.board.win.pts === 2);
  ok('  his phone: Sandra wins, 2 points; a gammon. The match: Sandra 4, you 0', /Sandra wins, 2 points/.test(await over(B)) && /A gammon/.test(await over(B))
    && /Match to 5 points: Sandra 4, You 0/.test(await over(B)), await over(B));

  // ---------------------------------------------------------------
  console.log('\nThe Crawford game');
  await dice(6, 2);
  await B.click('#bgNext'); await wait(B, 1400);
  const G3 = await cur(B);
  r = await row(G3);
  ok('Sandra is a point from winning: the next game is the Crawford game', G3 > G2 && r.board.crawford === true && r.board.cubeon === true, JSON.stringify(r.board));
  await both(800);
  ok('  both phones on it, and both say no doubling', await cur(S) === G3 && /The Crawford game: no doubling/.test(await meta(B))
    && /The Crawford game: no doubling/.test(await meta(S)));
  await setBoard(G3, { dice: null }, 0);
  ok('  Barry on roll: Roll, but no Double', /Your turn\. Roll\./.test(await status(B)) && !(await has(B, '#bgDouble')) && await has(B, '#bgRoll'), await status(B));
  const d3 = await B.evaluate(g => sb.rpc('bg_double', { g, at_turn: lkGame(g).turn_no }), G3);
  ok('  and the database refuses one', /No doubling in the Crawford game/.test(d3.error && d3.error.message));
  await setBoard(G3, { pts: PTS({ 1: 1 }, { 6: 5, 5: 5, 4: 3 }), bar: [0, 0], off: [14, 2] });
  await dice(2, 1);
  await B.click('#bgRoll'); await wait(B, 600);
  await pt(B, 1); await B.click('[data-bgp="0"]'); await wait(B, 150);
  await B.click('#bgDone'); await both(1400);
  r = await row(G3);
  ok('Barry wins it: 1 point (Sandra has some off)', r.status === 'ended' && r.board.win.seat === 0 && r.board.win.pts === 1);
  ok('  the match: Sandra 4, Barry 1', /Match to 5 points: You 1, Sandra 4|Match to 5 points: Sandra 4, You 1/.test(await over(B)), await over(B));

  console.log('\nThe game after');
  await dice(3, 5);
  await B.click('#bgNext'); await wait(B, 1400);
  const G4 = await cur(B);
  r = await row(G4);
  ok('after the Crawford game, doubling is back', G4 > G3 && r.board.crawford === false && r.board.cubeon === true, JSON.stringify(r.board));
  await both(800);
  await setBoard(G4, { dice: null }, 1);
  ok('  Sandra on roll: Double is there', await cur(S) === G4 && await has(S, '#bgDouble'));
  S.answer = true; B.answer = true;
  await S.click('#bgDouble'); await both(1200);
  await B.click('#bgDrop'); await both(1400);
  r = await row(G4);
  ok('she doubles, Barry drops: she wins 1 point', r.status === 'ended' && r.end_reason === 'Dropped' && r.board.win.seat === 1 && r.board.win.pts === 1
    && r.board.win.kind === 0, JSON.stringify(r));
  ok('  and with it the match, 5 points to 1, on both phones', /You win the match!/.test(await over(S)) && /Sandra wins the match!/.test(await over(B))
    && /Match to 5, 5 points to 1/.test(await over(S)), await over(S));
  ok('  his end box: you dropped the double', /You dropped the double/.test(await over(B)));
  ok('  no Next game now; Play again instead', !(await has(B, '#bgNext')) && await has(B, '#bgAgain'));
  await B.evaluate(() => bgBackToList()); await wait(B, 400);
  await B.evaluate(() => gmOpenRes('backgammon'));
  ok('  Barry’s Backgammon results: Match to 5 with Sandra, Sandra won 5–1', /Match to 5 with Sandra/.test(await txt(B, '#gmResBody'))
    && /Sandra won 5–1/.test(await txt(B, '#gmResBody')), await txt(B, '#gmResBody'));
  await B.evaluate(() => gmResShut());

  // ---------------------------------------------------------------
  console.log('\nStop game, and Clear it away');
  await dice(2, 6);
  const G5 = await S.evaluate(async () => (await sb.rpc('new_backgammon', { players: ['sandra', 'me'], cube: false, crawford: false })).data);
  ok('Sandra starts one, without the cube (Barry 6 to her 2: his turn)', typeof G5 === 'number' && G5 > G4
    && (await row(G5)).board.cubeon === false && (await row(G5)).turn === 1, JSON.stringify(await row(G5)));
  await S.evaluate(() => bgBackToList()); await openFromList(S, G5);
  await B.evaluate(() => lkReload()); await openFromList(B, G5);
  ok('  Barry has the dark counters in this one: she started it', await has(B, '.bgmeta .bgchip.d') && /Opening roll: you 6, Sandra 2/.test(await status(B)), await status(B));
  ok('  no cube on either board', !(await has(B, '#bgStage .bgcube')) && !(await has(S, '#bgStage .bgcube')));
  await S.click('#bgMenu'); await S.waitForTimeout(100); await S.click('#bgStop'); await both(1300);
  ok('she stops it: it ends on Barry’s phone too, The game was stopped', /The game was stopped/.test(await over(B) || '')
    && (await row(G5)).end_reason === 'Stopped' && !(await has(B, '#bgDone')));
  await B.evaluate(() => bgBackToList()); await wait(B, 400);
  await S.click('#bgClear'); await both(1000);
  await B.evaluate(async () => { await lkReload(); renderGames(); }); await wait(B, 300);
  ok('  she clears it away: gone from both lists', await B.evaluate(g => !lkGame(g) && !document.querySelector(`[data-lkgame="${g}"]`), G5)
    && await S.evaluate(g => !lkGame(g), G5) && !(await row(G5)));

  console.log('\nNo errors');
  ok('no errors on either phone', !errors.length, errors.slice(0, 6).join(' || '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
