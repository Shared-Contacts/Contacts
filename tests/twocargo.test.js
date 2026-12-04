// Cargo on two phones at once (ML458, 2 Dec 2026): Barry's and Sandra's, two
// pages of the real app, playing against the real SQL of steps 57, 58, 60, 69
// and 73 in an in-memory Postgres (pglite), each asking the database as
// themselves. Every change one phone makes reaches the other as Supabase's
// live link would. Covers each phone getting only its own letters, words
// appearing on the other phone as they are played, the turn passing, a blank,
// a word not in the list, swapping, passing to the end, using the last
// letter, a match carried on, and Stop game.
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
const FULL = 'E'.repeat(11) + 'A'.repeat(9) + 'I'.repeat(8) + 'O'.repeat(7) + 'U'.repeat(4) + 'S'.repeat(5) + 'R'.repeat(6)
  + 'T'.repeat(6) + 'N'.repeat(6) + 'L'.repeat(5) + 'D'.repeat(4) + 'C'.repeat(3) + 'G'.repeat(3) + 'M'.repeat(3) + 'P'.repeat(2)
  + 'B'.repeat(2) + 'H'.repeat(2) + 'Y'.repeat(2) + 'F'.repeat(2) + 'W'.repeat(2) + 'KVJXZQ??';
const sorted = s => s.split('').sort().join('');
const WORTH = { Q: 10, Z: 9, J: 8, X: 8, K: 5, V: 5, H: 4, Y: 4, F: 4, W: 4, C: 3, G: 3, M: 3, P: 3, B: 3, U: 2, D: 2, '?': 0 };
const worth = s => s.split('').reduce((a, l) => a + (WORTH[l] ?? 1), 0);

(async () => {
  const db = new PGlite();
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}');`);
  for (const n of [57, 58, 60, 69, 73, 75]) await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8'));

  const pages = {};
  const out = r => { const o = { ...r };
    ['user_id', 'created_by'].forEach(k => { if (o[k]) o[k] = back[o[k]] || o[k]; });
    ['created_at', 'ended_at', 'updated_at'].forEach(k => { if (o[k] instanceof Date) o[k] = o[k].toISOString(); });
    ['id', 'game_id'].forEach(k => { if (o[k] != null) o[k] = Number(o[k]); }); return o; };
  const asUser = (who, sql, args) => db.transaction(async tx => {
    await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]); return tx.query(sql, args); });
  async function call(who, kind, name, a) {
    try {
      if (kind === 'select') {     // what row-level security lets this player see
        const where = a.eq ? ` and ${a.eq[0] === 'game_id' ? 'game_id' : 'id'} = ${Number(a.eq[1])}` : '';
        const r = await asUser(who, name === 'games' ? `select * from games where in_game(id)${where} order by created_at desc`
          : `select * from game_players where in_game(game_id)${where}`);
        return { data: r.rows.map(out), error: null };
      }
      const sql = {
        new_cargo: ['select new_cargo($1::uuid[], $2) as v', a => [a.players.map(x => U[x] || x), a.first_seat]],
        cargo_rack: ['select cargo_rack($1) as v', a => [a.g]],
        cargo_play: ['select cargo_play($1, $2, $3::jsonb) as v', a => [a.g, a.at_turn, JSON.stringify(a.m)]],
        cargo_swap: ['select cargo_swap($1, $2, $3) as v', a => [a.g, a.at_turn, a.give]],
        cargo_pass: ['select cargo_pass($1, $2) as v', a => [a.g, a.at_turn]],
        set_match: ['select set_match($1, $2::jsonb) as v', a => [a.g, JSON.stringify(a.m)]],
        stop_game: ['select stop_game($1) as v', a => [a.g]], delete_game: ['select delete_game($1) as v', a => [a.g]] }[name];
      if (!sql) return null;                   // not a game function: the page's own stand-in answers
      const r = await asUser(who, sql[0], sql[1](a));
      let v = r.rows[0].v; if (typeof v === 'bigint') v = Number(v);
      if (name !== 'cargo_rack') for (const [k, pg] of Object.entries(pages)) if (k !== who)
        pg.evaluate(() => (window.__live || []).forEach(f => f())).catch(() => {});
      return { data: v === '' && name !== 'cargo_rack' ? null : v, error: null };
    } catch (e) { return { data: null, error: { message: e.message } }; }
  }
  // Deal chosen letters, as the bag might have: the database's own rows, changed directly.
  const deal = async (g, mine, hers, bag) => {
    for (const [h, t] of [[U.me, mine], [U.sandra, hers], ['bag', bag]])
      await db.query('update game_letters set tiles = $3 where game_id = $1 and holder = $2', [g, h, t]);
    await db.query(`update games set board = jsonb_set(board, '{bag}', to_jsonb($2::int)) where id = $1`, [g, bag.length]);
  };
  const held = async g => Object.fromEntries((await db.query('select holder, tiles from game_letters where game_id = $1', [g])).rows
    .map(r => [back[r.holder] || r.holder, r.tiles]));
  const scores = async g => Object.fromEntries((await db.query('select user_id, sheet from game_players where game_id = $1', [g])).rows
    .map(r => [back[r.user_id], r.sheet]));
  const bagOf = start => { let rest = FULL; for (const l of start) rest = rest.replace(l, ''); return rest.split('').sort().join(''); };

  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const errors = [];
  const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|not your turn|Only whoever started|^\[object Object\]$|JSHandle@object/i;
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
    await answerLkAsks(p, m => { asked.push(m); return true; });
    if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
    await p.evaluate(() => {
      WX_OFF = true; BSKY_OFF = true;
      // The word list: on GitHub, cargo-words.txt; here, enough of it.
      CG_WORDS = new Set(['canal', 'canals', 'boaters', 'at']);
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
  const status = p => txt(p, '#cgStatus');
  const lastLine = p => txt(p, '#cgBody .pdjust');
  const rack = p => p.evaluate(() => CG_RACK ? CG_RACK.list.map(t => t.l).join('') : null);
  const toasts = p => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = p => p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const cur = p => p.evaluate(() => CG_CUR);
  const board = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cgBody .cgsq.tile:not(.put)')].map(x => [x.dataset.cg, x.textContent.replace(/\d+$/, '')])));
  const keyOf = (p, l) => p.evaluate(l => { const t = CG_RACK.list.find(t => t.l === l && !CG_PUT.some(q => q.k === t.k)); return t ? t.k : null; }, l);
  const put = async (p, l, r, c) => { const k = await keyOf(p, l); if (k == null) throw new Error('no ' + l + ' on the rack');
    await p.click(`[data-cgk="${k}"]`, { timeout: 4000 }); await p.click(`[data-cg="${r},${c}"]`, { timeout: 4000 }); await wait(p, 80); };
  const word = async (p, w, r, c, down) => { for (let i = 0; i < w.length; i++) await put(p, w[i], down ? r + i : r, down ? c : c + i); };
  const freshRack = (p, g) => p.evaluate(async g => { await cgReload(g); await cgFetchRack(g); cgPaint(); }, g);
  async function openFromList(p, id) {
    await p.evaluate(() => openGames()); await wait(p, 500);
    await p.click(`[data-lkgame="${id}"]`); await wait(p, 800);
  }

  // ---------------------------------------------------------------
  console.log('\nBarry starts a game of Cargo with Sandra, best of 3, Barry first');
  await B.evaluate(() => openGames()); await wait(B, 500);
  await B.click('#cgNew'); await wait(B, 300);
  await B.click('#cgWho input[value="sandra"]'); await B.click('#cgwGo');
  await B.waitForSelector('#gmPick', { timeout: 4000 }).catch(() => {});
  ok('step 69 is there, so it asks how many games', !!(await B.$('#gmPick')));
  await B.click('[data-gmof="3"]'); await B.waitForSelector('#lkFirst', { timeout: 4000 }).catch(() => {});
  await B.click('[data-lkfirst="0"]'); await wait(B, 1200);
  const G = await cur(B);
  const g0 = (await db.query('select kind, status, turn, board, match from games where id = $1', [G])).rows[0];
  ok('new_cargo made it: Cargo, Barry to play, 86 in the bag, the first of a best of 3', g0 && g0.kind === 'cargo' && g0.status === 'playing'
    && g0.turn === 0 && g0.board.bag === 86 && g0.match.of === 3 && Number(g0.match.first) === G, JSON.stringify(g0));
  const dealt = await held(G);
  ok('  seven letters each, dealt from the 100, the other 86 in the bag', dealt.me.length === 7 && dealt.sandra.length === 7
    && sorted(dealt.me + dealt.sandra + dealt.bag) === sorted(FULL));
  ok('  Barry’s phone has his seven, and only his', await rack(B) === dealt.me && !(await B.evaluate(s => document.body.textContent.includes(s), dealt.sandra)),
    JSON.stringify([await rack(B), dealt.me, dealt.sandra, await B.evaluate(s => { const t = document.body.textContent, i = t.indexOf(s); return i < 0 ? null : t.slice(Math.max(0, i - 40), i + 40); }, dealt.sandra)]));
  await deal(G, 'CANALS?', 'BOATERS', 'EIOUT' + 'D' + bagOf('CANALS?BOATERSEIOUTD'));
  await freshRack(B, G);
  ok('  (the letters dealt again, chosen for the test: CANALS and a blank for Barry)', sorted(await rack(B)) === sorted('CANALS?') && await txt(B, '.cgbag') === '86 letters in the bag', await rack(B));

  await S.evaluate(() => lkReload());
  ok('it is on Sandra’s list, and her Games tile has nothing yet', await S.evaluate(id => lkGame(id) && lkGame(id).kind === 'cargo' && lkWaitingCount() === 0, G));
  await openFromList(S, G);
  ok('  she opens it: Barry’s turn, waiting for him to play', await status(S) === 'Barry’s turn. Waiting for them to play. Nudge', await status(S));
  ok('  her own seven letters on her rack: BOATERS', await rack(S) === 'BOATERS');
  const seen = await S.evaluate(() => { const t = document.body.innerText + JSON.stringify(CG_RACK); const i = t.search(/CANALS|SLANAC/); return i < 0 ? '' : t.slice(Math.max(0, i - 60), i + 20); });
  ok('  and none of Barry’s anywhere on her phone', !seen, seen);
  ok('  asking for her letters gets hers, whoever’s game it is', await S.evaluate(async g => (await sb.rpc('cargo_rack', { g })).data, G) === 'BOATERS');

  // ---------------------------------------------------------------
  console.log('\nBarry plays CANAL');
  await word(B, 'CANAL', 7, 5);
  ok('his phone shows CANAL 14 as he puts it down; Sandra’s shows nothing yet', await status(B) === 'CANAL 14 = 14'
    && !Object.keys(await board(S)).length);
  await clearToasts(S);
  await B.click('#cgGo'); await both(1200);
  ok('Sandra sees it at once: CANAL on the board, picked out', JSON.stringify(await board(S)) === JSON.stringify({ '7,5': 'C', '7,6': 'A', '7,7': 'N', '7,8': 'A', '7,9': 'L' })
    && await S.evaluate(() => document.querySelectorAll('#cgBody .cgsq.last').length === 5), JSON.stringify(await board(S)));
  ok('  Barry played CANAL for 14, and it is her turn, with a note', await lastLine(S) === 'Barry played CANAL for 14'
    && await status(S) === 'Your turn. Tap a letter, then a square.' && /Your turn/.test(await toasts(S)));
  ok('  his score on her phone too, and 81 in the bag', /Barry 14/.test(await txt(S, '.pdwho')) && await txt(S, '.cgbag') === '81 letters in the bag');
  ok('Barry’s rack filled up from the front of the bag: S, the blank, E I O U T', sorted(await rack(B)) === sorted('S?EIOUT') && (await held(G)).me === 'S?EIOUT');
  ok('  his phone: You played CANAL for 14, Sandra’s turn', await lastLine(B) === 'You played CANAL for 14' && await status(B) === 'Sandra’s turn. Waiting for them to play. Nudge');
  ok('  the Games tile: hers counts it now, his does not', await S.evaluate(() => lkWaitingCount()) === 1 && await B.evaluate(() => lkWaitingCount()) === 0);
  const sneak = await B.evaluate(g => sb.rpc('cargo_play', { g, at_turn: 2, m: { t: [[8, 9, 'S']], s: 2, w: ['LS'], odd: [] } }), G);
  ok('Barry cannot play again in her turn: the database says no', /It is not your turn/.test(sneak.error && sneak.error.message));
  await clearToasts(B); await B.click('[data-cg="0,0"]'); await wait(B, 150);
  ok('  and his phone says whose turn it is', /Wait for your turn: it is Sandra’s/.test(await toasts(B)));

  // ---------------------------------------------------------------
  console.log('\nSandra makes it CANALS');
  await put(S, 'S', 7, 10);
  ok('her phone: CANALS 8', await status(S) === 'CANALS 8 = 8' && /Play CANALS for 8/.test(await txt(S, '#cgGo')));
  await S.click('#cgGo'); await both(1200);
  ok('Barry sees it: Sandra played CANALS for 8, and it is his turn', await lastLine(B) === 'Sandra played CANALS for 8'
    && /^Your turn\./.test(await status(B)) && (await board(B))['7,10'] === 'S');
  ok('  her rack filled up with the D', await rack(S) === 'BOATERD' && /Sandra 8/.test(await txt(B, '.pdwho')));

  // ---------------------------------------------------------------
  console.log('\nBarry plays a blank: first in a word not in the list, which is refused');
  await B.evaluate(() => { CG_WORDS = new Set(['canal', 'canals']); });
  const k = await keyOf(B, '?'); await B.click(`[data-cgk="${k}"]`); await B.click('[data-cg="8,10"]');
  await B.waitForSelector('#cgBody .lkask [data-cgl="E"]', { timeout: 3000 }); await B.click('#cgBody .lkask [data-cgl="E"]'); await wait(B, 150);
  await put(B, 'T', 9, 10);
  B.asked.length = 0; await clearToasts(B);
  await B.click('#cgGo'); await both(1300);
  ok('SET isn’t in his word list: his phone says so, asks nothing, and plays nothing', /SET isn’t in the word list/.test(await toasts(B))
    && !B.asked.length && (await held(G)).me.length === 7
    && await db.query('select board from games where id = $1', [G]).then(r => !r.rows[0].board.cells['8,10']));
  ok('  Sandra sees nothing yet: still his turn', /^Barry’s turn\./.test(await status(S)) && await lastLine(S) === 'You played CANALS for 8');
  await B.evaluate(() => { CG_WORDS.add('set'); });
  await B.click('#cgGo'); await both(1300);
  ok('with SET in the list it plays: his rack filled up again', (await held(G)).me.length === 7);
  ok('the database has the blank as a small e, worth nothing, and nothing marked', await db.query('select board from games where id = $1', [G]).then(r => {
    const bd = r.rows[0].board; return bd.cells['8,10'] === 'e' && bd.cells['9,10'] === 'T' && bd.last.s === 2 && JSON.stringify(bd.last.odd) === '[]'; }));
  ok('Sandra sees it: Barry played SET for 2', await lastLine(S) === 'Barry played SET for 2'
    && await S.evaluate(() => { const e = document.querySelector('[data-cg="8,10"]'); return e.classList.contains('blank') && e.textContent === 'E'; }));
  ok('  the blank came off his rack, not a letter he still has', !(await held(G)).me.includes('T') && (await held(G)).me.startsWith('SEIOU'));

  // ---------------------------------------------------------------
  console.log('\nSandra swaps, then everyone passes');
  const sBefore = await rack(S), bagN = await txt(S, '.cgbag');
  await S.click('#cgSwap'); await wait(S, 150);
  for (const l of ['B', 'D']) { const kk = await keyOf(S, l); await S.click(`[data-cgk="${kk}"]`); await wait(S, 80); }
  await clearToasts(S);
  await S.click('#cgSwapGo'); await both(1200);
  const sAfter = (await held(G)).sandra;
  ok('Sandra swaps the B and the D: two new letters, the bag the same size', /2 letters swapped/.test(await toasts(S))
    && sAfter.startsWith('OATER') && sAfter.length === 7 && await rack(S) === sAfter && await txt(S, '.cgbag') === bagN && sBefore === 'BOATERD', sAfter);
  ok('  every one of the 100 letters is still somewhere (the blank on the board as a blank)', await held(G).then(h => sorted(h.me + h.sandra + h.bag + 'CANALS?T')) === sorted(FULL));
  ok('  Barry sees: Sandra swapped 2 letters, his turn', await lastLine(B) === 'Sandra swapped 2 letters' && /^Your turn\./.test(await status(B)));
  await B.click('#cgPass'); await both(1000);
  ok('Barry passes (it asks first): Sandra sees it', B.asked.includes('Pass your turn? If everyone passes twice in a row, the game ends.')
    && await lastLine(S) === 'Barry passed' && /^Your turn\./.test(await status(S)));
  await S.click('#cgPass'); await both(1000);
  const end1 = await held(G);
  await B.click('#cgPass'); await both(1500);
  const sc = await scores(G);
  ok('four in a row without a word: the game ends, Everyone passed twice', await db.query('select status, end_reason from games where id = $1', [G])
    .then(r => r.rows[0].status === 'ended' && r.rows[0].end_reason === 'Everyone passed twice'));
  ok('  what each was left holding taken off their score', sc.me.score === 16 - worth(end1.me) && sc.sandra.score === 8 - worth(end1.sandra)
    && sc.me.held === end1.me && sc.sandra.left === worth(end1.sandra), JSON.stringify(sc));
  const w1 = sc.me.score > sc.sandra.score ? 'me' : sc.me.score < sc.sandra.score ? 'sandra' : null;
  const line1 = w1 === 'me' ? [`You won, ${sc.me.score} to ${sc.sandra.score}`, `Barry won, ${sc.me.score} to ${sc.sandra.score}`]
    : w1 === 'sandra' ? [`Sandra won, ${sc.sandra.score} to ${sc.me.score}`, `You won, ${sc.sandra.score} to ${sc.me.score}`] : ['A draw', 'A draw'];
  ok('both phones show the end, each from its own side', (await txt(B, '#cgBody .cgover h3')).startsWith(line1[0])
    && (await txt(S, '#cgBody .cgover h3')).startsWith(line1[1]), (await txt(B, '#cgBody .cgover h3')) + ' / ' + (await txt(S, '#cgBody .cgover h3')));
  ok('  with Next game, as the match is not won yet; Clear it away for both (step 75)', !!(await B.$('#cgNext')) && !!(await S.$('#cgNext'))
    && !!(await B.$('#cgClear')) && !!(await S.$('#cgClear')));

  // ---------------------------------------------------------------
  console.log('\nThe next game of the match: Barry uses his last letter');
  await B.click('#cgNext'); await B.waitForSelector('#lkFirst', { timeout: 4000 }).catch(() => {});
  await B.click('[data-lkfirst="0"]'); await wait(B, 1200);
  const G2 = await cur(B);
  const m2 = (await db.query('select match from games where id = $1', [G2])).rows[0];
  ok('Next game started the second game of the same match, and set_match took it', G2 !== G && m2 && m2.match.of === 3 && Number(m2.match.first) === G, JSON.stringify(m2));
  await both(1500);
  ok('  Sandra’s phone, on the finished game, follows to the new one', await cur(S) === G2, String(await cur(S)));
  await deal(G2, 'BOATERS', 'CANALSX', '');
  await freshRack(B, G2); await freshRack(S, G2);
  ok('  (dealt: BOATERS for Barry, CANALSX for Sandra, nothing in the bag)', sorted(await rack(B)) === sorted('BOATERS') && sorted(await rack(S)) === sorted('CANALSX')
    && await txt(B, '.cgbag') === '0 letters in the bag' && await B.evaluate(() => $('cgSwap').disabled));
  await B.evaluate(() => { CG_WORDS = new Set(['boaters']); });
  await word(B, 'BOATERS', 7, 4);
  await clearToasts(B);
  await B.click('#cgGo'); await both(1500);
  const sc2 = await scores(G2);
  ok('all seven letters with the bag empty: the game ends, Out of letters', await db.query('select status, end_reason from games where id = $1', [G2])
    .then(r => r.rows[0].status === 'ended' && r.rows[0].end_reason === 'Out of letters') && /All seven letters: 50 more/.test(await toasts(B)));
  ok('  68 for BOATERS and Sandra’s 16 added: 84; Sandra −16', sc2.me.score === 84 && sc2.me.out === 16 && sc2.sandra.score === -16 && sc2.sandra.held === 'CANALSX', JSON.stringify(sc2));
  const o2 = await txt(S, '#cgBody .cgover');
  ok('Sandra’s phone says so, from her side', /Barry won, 84 to -16/.test(o2)
    && /Barry used the last letter\. Everyone else’s letters left are taken off their score and added to Barry’s\./.test(o2)
    && o2.includes('You−16 (CANALSX)-16') && o2.includes('Barry+1684'), o2);
  const wonMatch = w1 === 'me';
  ok(wonMatch ? '  Barry has won both: the match is his, on both phones' : '  one game each or one drawn: the match goes on',
    wonMatch ? /You win the match!/.test(await txt(B, '#cgBody .cgover')) && /Barry wins the match!/.test(o2)
      : /Best of 3/.test(o2) && !/wins the match/.test(o2), o2);

  // ---------------------------------------------------------------
  console.log('\nStop game from Sandra’s phone');
  const G3 = await S.evaluate(async () => (await sb.rpc('new_cargo', { players: ['sandra', 'me'], first_seat: 1 })).data);
  ok('Sandra starts one, Barry first', typeof G3 === 'number' && G3 > G2);
  await both(1500);
  ok('  Barry’s phone, on the finished game, follows to it by itself', await cur(B) === G3, String(await cur(B)));
  await S.evaluate(() => cgBackToList()); await openFromList(S, G3);
  ok('  both phones on it: Barry’s turn', /^Your turn\./.test(await status(B)) && await status(S) === 'Barry’s turn. Waiting for them to play. Nudge');
  await S.click('#cgStop'); await both(1300);
  ok('she stops it: it ends on Barry’s phone too, The game was stopped', /The game was stopped\./.test(await txt(B, '#cgBody .cgover') || '')
    && !(await B.$('#cgGo')) && !(await B.$('.cgrack')));
  await B.evaluate(() => cgBackToList()); await wait(B, 400);
  await S.click('#cgClear'); await both(1000);
  await B.evaluate(async () => { await lkReload(); renderGames(); }); await wait(B, 300);
  ok('  she clears it away: gone from both lists, and its letters with it', await B.evaluate(g => !lkGame(g) && !document.querySelector(`[data-lkgame="${g}"]`), G3)
    && await S.evaluate(g => !lkGame(g), G3) && (await db.query('select count(*)::int as n from game_letters where game_id = $1', [G3])).rows[0].n === 0);

  console.log('\nNo errors');
  ok('no errors on either phone', !errors.length, errors.slice(0, 6).join(' || '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
