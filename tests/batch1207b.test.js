// 7 Dec 2026 (version 2026.12.07.2), ML497: a notification when a game comes
// round to you while the app is shut. The reminders sender sends it (tested
// in step77.test.js); this suite is the app's side:
//   - a turn the app has said on screen is marked told (game_turn_seen,
//     step 77), so it doesn't come again as a notification: the look every
//     20 seconds, a game open on your turn, a game's own reload, and coming
//     back to the app with a game open. Never while the app is out of sight.
//   - tapping the notification opens that game, with the app open (a message
//     from the service worker) or shut (#game=N at start).
//   - before step 77 is run, nothing changes.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|cargo-words|Error: offline/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 760 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com/, r => r.abort());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });
  await p.addScriptTag({ path: path.join(__dirname, 'lkfake.js') });
  await ev(() => window.__lkFake());
  // Step 77 run: game_turn_seen as the database has it, recorded in turn_told.
  await ev(() => { const before = window.__rpc; window.__seen = [];
    window.__rpc = (name, a) => {
      if (name !== 'game_turn_seen') return before(name, a);
      window.__seen.push([a.g, a.t]);
      if (window.__no77) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.game_turn_seen(g, t) in the schema cache' } };
      const g = window.__rows.games.find(x => x.id === a.g);
      const mine = window.__rows.game_players.some(x => x.game_id === a.g && x.user_id === (window.__who || 'me'));
      if (g && mine && g.turn_no === a.t && (g.turn_told || 0) < a.t) g.turn_told = a.t;
      return { data: null, error: null };
    }; });
  const seen = () => ev(() => window.__seen.map(x => x.join('@')));
  const told = g => ev(g => window.__rows.games.find(x => x.id === g).turn_told || 0, g);
  const turnNo = g => ev(g => window.__rows.games.find(x => x.id === g).turn_no, g);
  const reset = () => ev(() => { window.__seen = []; });
  const newCargo = (players, first) => ev(([players, first]) => window.__rpc('new_cargo', { players, first_seat: first }).data, [players, first]);
  const play = (g, who) => ev(([g, who]) => { window.__who = who; const gm = window.__rows.games.find(x => x.id === g);
    gm.board = { ...gm.board, idle: 0 };     // passing for ever, without the game ending
    const r = window.__rpc('cargo_pass', { g, at_turn: gm.turn_no }); window.__who = null; return r; }, [g, who]);
  const hide = h => ev(h => { if (h) Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }, h);
  await ev(() => { gmChime = () => {}; GM_TURN_SEEN = null; GM_BELLED = new Set(); GM_TOLD = new Set(); showSheet('home'); });

  console.log('\nA turn said on screen is marked told');
  const A = await newCargo(['me', 'sandra'], 0);       // your turn already
  const B = await newCargo(['me', 'sandra'], 1);       // Sandra's turn
  await ev(() => gmTurnLook()); await settle(200);
  ok('the first look: the game waiting for you is marked told, with the Games tile showing it', (await seen()).join() === A + '@1' && await told(A) === 1, JSON.stringify(await seen()));
  ok('  not Sandra’s game', await told(B) === 0);
  await ev(() => gmTurnLook()); await settle(200);
  ok('  looked again: not asked twice', (await seen()).length === 1);
  await play(B, 'sandra');
  await ev(() => gmTurnLook()); await settle(300);
  ok('Sandra plays: the next look chimes and marks it told', (await seen()).includes(B + '@' + await turnNo(B)) && await told(B) === await turnNo(B), JSON.stringify(await seen()));

  console.log('\nA game open on your turn');
  await reset(); await ev(() => { GM_TOLD = new Set(); });
  const C = await newCargo(['me', 'sandra'], 0);
  await ev(async g => { await lkReload(); cgOpen(g); }, C); await settle(600);
  ok('opening a game on your turn marks it told', (await seen()).includes(C + '@1') && await told(C) === 1, JSON.stringify(await seen()));
  await play(C, 'me');
  await ev(g => cgReload(g), C); await settle(300);
  await reset();
  await play(C, 'sandra');
  await ev(g => cgReload(g), C); await settle(300);
  ok('  her move arrives in the open game: marked told for the new turn', (await seen()).join() === C + '@' + await turnNo(C) && await told(C) === await turnNo(C), JSON.stringify(await seen()));
  await ev(g => cgReload(g), C); await settle(200);
  ok('  fetched again: not asked twice', (await seen()).length === 1);
  await reset();
  await play(C, 'me');
  await ev(g => cgReload(g), C); await settle(300);
  ok('  Sandra’s turn: nothing to mark', (await seen()).length === 0);

  console.log('\nOut of sight, the notification still comes');
  await reset();
  await hide(true);
  await play(C, 'sandra');
  await ev(g => cgReload(g), C); await settle(300);
  ok('a game open but the app out of sight (a phone in a pocket): not marked', (await seen()).length === 0 && await told(C) < await turnNo(C));
  await ev(() => { GM_TURN_SEEN = null; }); await ev(() => gmTurnLook()); await settle(200);
  ok('  nor by the look', (await seen()).length === 0);
  await hide(false); await settle(200);
  ok('back in the app with the game in front of you: marked then', (await seen()).join() === C + '@' + await turnNo(C) && await told(C) === await turnNo(C), JSON.stringify(await seen()));
  await ev(() => cgShut());

  console.log('\nGames on your own, and before step 77');
  await reset();
  await ev(() => gmTold({ id: 1, turn_no: 0 }));
  ok('a game with no turn yet: nothing asked', (await seen()).length === 0);
  const solo = await ev(() => window.__rpc('new_pounds', { players: ['me'], first_seat: 0 }).data);
  if (solo) {
    await ev(async g => { await lkReload(); pdOpen(g); }, solo); await settle(500);
    ok('Pounds on your own: nothing to mark, as nobody is told', !(await seen()).some(x => x.startsWith(solo + '@')), JSON.stringify(await seen()));
    await ev(() => pdShut());
  } else ok('Pounds on your own: nothing to mark (no game made)', false);
  await reset(); await ev(() => { window.__no77 = true; GM_TOLD = new Set(); });
  const D = await newCargo(['me', 'sandra'], 0);
  await ev(async g => { await lkReload(); cgOpen(g); }, D); await settle(600);
  ok('before step 77: the database says no, and the game opens as always', (await seen()).includes(D + '@1') && await ev(g => CG_CUR === g && !$('cgPlay').classList.contains('hidden'), D));
  await ev(() => { cgShut(); window.__no77 = false; });

  console.log('\nTapping the notification');
  await clearToasts();
  await ev(() => showSheet('home'));
  await ev(g => gmFromNote(g), B); await settle(600);
  ok('the app asked to open a game opens it, whichever screen was showing', await ev(g => CG_CUR === g && !$('cgPlay').classList.contains('hidden'), B));
  await ev(() => cgShut());
  await ev(() => gmFromNote(987654)); await settle(500);
  ok('a game since deleted: says so, and opens nothing', /That game has been deleted/.test(await toasts()) && await ev(() => CG_CUR == null && LK_CUR == null && PD_CUR == null && BG_CUR == null), await toasts());
  await clearToasts();
  const down = await ev(async () => { const real = sb.from; sb.from = t => t === 'games' ? { select: () => ({ order: () => Promise.resolve({ data: null, error: new Error('Failed to fetch') }),
    eq: () => Promise.resolve({ data: null, error: new Error('Failed to fetch') }) }) } : real.call(sb, t);
    try { await gmFromNote(987655); } finally { sb.from = real; } return [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '); });
  ok('  no connection: says so, rather than that the game has gone', /Could not open the game/.test(down) && !/deleted/.test(down), down);
  await clearToasts();
  const hasSW = await ev(() => !!navigator.serviceWorker);
  if (hasSW) {
    await ev(g => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { openGame: g } })), A); await settle(600);
    ok('with the app open: the service worker’s message opens the game', await ev(g => CG_CUR === g, A));
    await ev(() => cgShut());
  } else ok('with the app open: the app listens for the service worker’s message', fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').includes('if(og) gmFromNote(og);'));

  // With the app shut: it starts at #game=N.
  const p2 = await b.newPage({ viewport: { width: 390, height: 760 } });
  p2.on('pageerror', e => errors.push('PAGE ERROR (2): ' + e.message));
  await p2.goto('file://' + path.join(__dirname, 'boot.html') + '#game=424242');
  await p2.waitForTimeout(1500);
  const st = await p2.evaluate(() => ({ hash: location.hash, note: GM_NOTE, t: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '),
    home: !$('home').classList.contains('hidden') }));
  ok('with the app shut: it starts at the game’s address and goes to that game once signed in', st.note === null && st.hash === ''
    && /That game has been deleted|Could not open the game/.test(st.t), JSON.stringify(st));
  await p2.close();
  // And a game that is there: a game of Loxx, Sandra's go done, yours now.
  const p3 = await b.newPage({ viewport: { width: 390, height: 760 } });
  p3.on('pageerror', e => errors.push('PAGE ERROR (3): ' + e.message));
  await p3.addInitScript(() => { let r; Object.defineProperty(window, '__rows', { configurable: true, get: () => r, set: v => { r = v;
    r.games = [{ id: 515, kind: 'lockkeeper', created_by: 'sandra', created_at: new Date().toISOString(), status: 'playing', turn: 1, turn_no: 2,
      closed: {}, ended_at: null, end_reason: null }];
    r.game_players = [{ game_id: 515, user_id: 'sandra', seat: 0, sheet: {}, done_turn: 1 }, { game_id: 515, user_id: 'me', seat: 1, sheet: {}, done_turn: 0 }]; } }); });
  await p3.goto('file://' + path.join(__dirname, 'boot.html') + '#game=515');
  await p3.waitForTimeout(2000);
  const st3 = await p3.evaluate(() => ({ hash: location.hash, cur: LK_CUR, open: !$('lkPlay').classList.contains('hidden'),
    top: (() => { const r = $('lkPlay').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!e && $('lkPlay').contains(e); })() }));
  ok('  the game there: it opens in front, after the home screen', st3.hash === '' && Number(st3.cur) === 515 && st3.open && st3.top, JSON.stringify(st3));
  await p3.close();

  console.log('\nThe help, and the version');
  ok('the games help says so', await ev(() => { openHelp('games'); const t = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground();
    return /With the app shut: it comes as a notification instead/.test(t) && /reminders turned on/.test(t) && /iPhone/.test(t); }));
  const vj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8'));
  const V = vj.history.find(h => h.version === '2026.12.07.2');
  ok('2026.12.07.2 is in version.json, and the page is the newest', !!V && await ev(() => APP_VERSION) === vj.version && vj.history[0].version === vj.version);
  ok('  its lines are each 11 to 159 characters', !!V && V.changes.length >= 1 && V.changes.every(c => c.length > 10 && c.length < 160));

  console.log('\nErrors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
  if (errors.length) fail++;
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
