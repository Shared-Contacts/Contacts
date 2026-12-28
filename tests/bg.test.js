// MY Games: Backgammon (ML466, 2 Dec 2026) on one phone: the game against
// the app, kept on the phone. The card on the Games screen, Easy or Hard,
// the board drawn on its side (turned round on a phone held upright), the
// opening roll, moving by tapping a counter and then a lit place, Undo and
// Done, the bar, a turn with no move, the higher number when only one can
// be played, bearing off, a gammon, the doubling cube both ways, a game
// without it, Stop game, the running score, and Help. The rules themselves
// are checked on their own in bgengine.test.js; two phones playing on the
// real SQL of step 74 in twobg.test.js.
// 3 Dec 2026 (ML475): the wooden board and rounded counters, the other
// side's move slower and left marked (faded dice, arrows, Show again)
// until you roll, Auto bear-off once the two sides have passed, and the
// doubling cube unticked to start with.
// 10 Dec 2026 (ML515-ML519): the board filling the screen under a bar along
// the top (each side's pip count, whoever's turn it is lit up), Roll and the
// turn's buttons on the board, no point numbers, and the ⋮ menu (How to
// play, Show their move again, Stop game, the pop-up messages tick box).
// The new layout itself is checked in batch1210c.test.js.
const { chromium } = require('playwright');
const path = require('path');
const { answerLkAsks } = require('./lkask');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|Server unwell|^\[object Object\]$|JSHandle@object/i;

// A board as the game keeps it: seat 0 (you) plus, the app minus, each
// given here by your own point numbers.
const sum = o => Object.values(o).reduce((a, n) => a + n, 0);
function board(mine, app, more = {}) {
  const pts = new Array(24).fill(0);
  for (const [p, n] of Object.entries(mine)) pts[p - 1] += n;
  for (const [p, n] of Object.entries(app)) pts[p - 1] -= n;
  const bar = more.bar || [0, 0];
  return { pts, bar, off: [15 - sum(mine) - bar[0], 15 - sum(app) - bar[1]], dice: null, open: null, cube: 1, owner: null,
    offer: null, cubeon: true, crawford: false, last: null, win: null, ...more };
}
const game = (bd, more = {}) => ({ v: 1, level: 'hard', status: 'playing', turn: 0, n: 7, started: new Date().toISOString(), board: bd, ...more });

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let answer = true; const asked = [];
  p.on('dialog', d => { asked.push('DIALOG ' + d.message()); return answer ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  await answerLkAsks(p, m => { asked.push(m); return answer; });
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  await p.addScriptTag({ path: path.join(__dirname, 'lkfake.js') });
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 250) => p.waitForTimeout(ms);
  const tap = sel => p.click(sel, { timeout: 4000 });
  const there = async sel => !!(await p.$(sel));
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const status = () => text('#bgStatus');
  const pt = async n => { await tap(`[data-bgp="${n}"]`); await settle(120); };
  const btn = id => there('#' + id);
  // The game as this phone has it, and as the screen shows it.
  const saved = () => ev(() => JSON.parse(localStorage.getItem('bgApp:' + ME.id) || 'null'));
  const put = (s) => ev(s => { localStorage.setItem('bgApp:' + ME.id, JSON.stringify(s)); BG_T = null; BG_SEL = null; }, s);
  const mineAt = () => ev(() => { const v = bgView(), t = bgTurnNow(v); return t ? t.a : bgSide(v.bd, 0).a; });
  const lit = () => ev(() => [...document.querySelectorAll('#bgStage path.bgtgt')].length + (document.querySelector('#bgStage rect.bgtgt') ? 100 : 0));
  // The dice the phone will roll next, one number at a time.
  const roll = (...d) => ev(d => { window.__dq.push(...d); }, d);
  // The app has finished its turn (or the game).
  const appDone = async () => { for (let i = 0; i < 120; i++) {
    if (await ev(() => { const s = bgAppLoad(); return !BG_SHOW && !BG_THINK && !!s && (s.turn === 0 || s.status !== 'playing'); })) return true;
    await settle(50); } return false; };
  const open = async () => { await ev(() => bgOpen(BG_APP)); await settle(300); };
  await ev(() => {
    WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); window.__lkFake();
    BG_PACE = 0.05;
    window.__dq = [];
    const real = crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: a => {
      if (a instanceof Uint8Array && a.length === 1 && window.__dq.length) { a[0] = window.__dq.shift() - 1; return a; }
      return real(a); } });
    localStorage.removeItem('bgApp:' + ME.id); localStorage.removeItem('bgAppTally:' + ME.id);
  });

  // ---------------------------------------------------------------
  console.log('\nThe Games screen');
  await ev(() => openGames()); await settle(500);
  ok('a Backgammon card, with Against the app, With someone, How to play and Results', await text('#gamesBody') !== null
    && (await text('#gamesBody')).includes('Backgammon') && await btn('bgVsApp') && await btn('bgNew') && await btn('bgHow') && await btn('bgRes'));
  ok('  the buttons fit across the screen (they wrap rather than run off it)', await ev(() =>
    ['bgVsApp', 'bgNew', 'bgHow'].every(id => { const r = $(id).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
  ok('  no running score yet', !(await text('#gamesBody')).includes('Against the app so far'));
  await tap('#bgVsApp'); await settle(300);
  ok('Against the app asks Easy or Hard, and offers the doubling cube, unticked to start with (ML475)', await there('#bgLevel [data-bglevel="easy"]')
    && await there('#bgLevel [data-bglevel="hard"]') && await ev(() => !$('bglCube').checked));
  await tap('#bglCancel'); await settle(200);
  ok('  Cancel starts nothing', !(await there('#bgLevel')) && await saved() === null && await ev(() => BG_CUR) === null);

  console.log('\nThe opening roll, and moving');
  await roll(5, 2);
  await tap('#bgVsApp'); await settle(250); await ev(() => { $('bglCube').checked = true; }); await tap('#bgLevel [data-bglevel="hard"]'); await settle(500);
  let s = await saved();
  ok('Hard: a game kept on this phone, you to go first with 5-2 (you rolled 5, the app 2)', s && s.level === 'hard' && s.turn === 0
    && s.board.dice.join() === '5,2' && s.board.open.join() === '5,2' && s.board.cubeon === true);
  ok('  the Backgammon screen is open', await ev(() => !$('bgPlay').classList.contains('hidden') && BG_CUR === BG_APP));
  ok('  it says so: opening roll, you go first, move 5 and 2', /Opening roll: you 5, the app 2, so you go first/.test(await status())
    && /Move 5 and 2/.test(await status()), await status());
  ok('  30 counters on the board, 15 light (yours) and 15 dark', await ev(() => document.querySelectorAll('#bgStage circle.bgc').length === 30
    && document.querySelectorAll('#bgStage circle.bgc.l').length === 15));
  ok('  at the usual start: 2 on your 24, 5 on 13, 3 on 8, 5 on 6', (await mineAt()).slice(1, 25).join() === '0,0,0,0,0,5,0,3,0,0,0,0,5,0,0,0,0,0,0,0,0,0,0,2');
  ok('  no numbers round the frame (ML519)', await ev(() => !document.querySelector('#bgStage .bgnum')
    && [...document.querySelectorAll('#bgStage svg text')].every(t => t.closest('.bgcube') || t.classList.contains('bgcn'))));
  ok('  your two dice drawn, and the cube in the middle showing 64', await ev(() => document.querySelectorAll('#bgStage .bgdie').length === 2
    && document.querySelector('#bgStage .bgcube text').textContent === '64'));
  ok('  the pip count: 167 each', /Pip count: you 167, the app 167/.test(await text('.bgmeta')), await text('.bgmeta'));
  ok('  the bar along the top: Hard, your light counter and pip count lit up (your turn), the app\'s dark one',
    await there('.bgbar .bgpl.on[data-bgpl="me"] .bgchip.l') && await there('.bgbar .bgpl[data-bgpl="them"]:not(.on) .bgchip.d')
    && await text('.bglevel') === 'Hard' && await text('[data-bgpl="me"]') === 'You 167' && await text('[data-bgpl="them"]') === 'The app 167', await text('.bgbar'));
  await clearToasts();
  await pt(12);
  ok('tapping a point with none of yours on it says to tap one of yours first', /Tap one of your counters first/.test(await toasts()), await toasts());
  await pt(13);
  ok('tapping your 13: three places light up (8 with the 5, 11 with the 2, 6 with both)', await lit() === 3, String(await lit()));
  ok('  the counter is picked out', await there('#bgStage .bgsel'));
  await pt(8);
  let a = await mineAt();
  ok('tapping 8: one counter moved there with the 5', a[13] === 4 && a[8] === 4);
  ok('  2 left to move, Undo there, Done not yet', /Move 2/.test(await status()) && await btn('bgUndo') && !(await btn('bgDone')));
  ok('  the 5 faded on the dice', await ev(() => [...document.querySelectorAll('#bgStage .bgdie')].map(d => d.classList.contains('used')).join() === 'true,false'));
  await pt(13); await pt(11);
  a = await mineAt();
  ok('then 13 to 11 with the 2: Done appears', a[11] === 1 && a[13] === 3 && await btn('bgDone') && /That’s your move/.test(await status()));
  await tap('#bgUndo'); await settle(150);
  a = await mineAt();
  ok('Undo puts the whole turn back', a[13] === 5 && a[8] === 3 && a[11] === 0 && !(await btn('bgDone')) && !(await btn('bgUndo')));
  await pt(13); await pt(6);
  a = await mineAt();
  ok('13 straight to 6 uses both numbers in one go', a[13] === 4 && a[6] === 6 && await btn('bgDone'));
  ok('  nothing saved until Done', (await saved()).board.pts.join() === (await ev(() => BG_START_PTS.join())));
  await roll(3, 1);
  await tap('#bgDone');
  ok('Done: the turn is saved and passes to the app', await appDone());
  s = await saved();
  ok('  your move kept', s.board.pts[12] === 4 && s.board.pts[5] === 6);
  ok('  the app rolled 3-1 and moved (its pip count down 4)', s.board.last && s.board.last.k === 'move' && s.board.last.seat === 1
    && s.board.last.d.join() === '3,1' && new RegExp('the app ' + (167 - 4)).test(await text('.bgmeta')), JSON.stringify(s.board.last) + ' ' + await text('.bgmeta'));
  const justSaid = await text('.bgjust span'), noReplay = !(await btn('bgReplay'));
  await tap('#bgMenu'); await settle(100);
  ok('  its roll and move written out (for a screen reader), in your numbering; Show their move again in the ⋮ menu (ML475)',
    /^The app rolled 3 and 1: \d+\/\d+, \d+\/\d+$/.test(justSaid) && noReplay && await btn('bgReplay'), justSaid);
  await tap('#bgMenuBack'); await settle(100);
  ok('  where it landed ringed in gold', await there('#bgStage .bglast'));
  ok('  its dice left on the board, faded, with an arrow from where each counter came (ML475)', await ev(() =>
    document.querySelectorAll('#bgStage .bgdie.past').length === 2 && document.querySelectorAll('#bgStage .bgarrow').length === 2
    && document.querySelectorAll('#bgStage .bgfrom').length === 2),
    JSON.stringify(await ev(() => ['.bgdie.past', '.bgarrow', '.bgfrom'].map(s => document.querySelectorAll('#bgStage ' + s).length))));
  ok('  the board in wood and baize, the counters rounded, each with its shadow', await ev(() =>
    document.querySelectorAll('#bgStage circle.bgc').length === 30 && document.querySelectorAll('#bgStage .bgk .bgsh').length === 30
    && !!document.querySelector('#bgStage .bgframe') && !!document.querySelector('#bgStage #bgWood') && !!document.querySelector('#bgStage #bgBaize')));
  const was = (await saved()).board.pts.join();
  await ev(() => { BG_PACE = 1; });
  await tap('#bgMenu'); await settle(100); await tap('#bgReplay'); await settle(100);
  ok('  Show again plays its move again, a counter at a time', await ev(() => !!BG_SHOW) && /The app moving/.test(await status()), await status());
  await ev(() => { BG_PACE = 0.05; });
  const doneAgain = await appDone(), menuShut = !(await there('.bgmenu'));
  await tap('#bgMenu'); await settle(100);
  ok('  then the board is as it was, the menu shut, with Show their move again and the faded dice still there', doneAgain && menuShut
    && (await saved()).board.pts.join() === was && await btn('bgReplay') && await ev(() => document.querySelectorAll('#bgStage .bgdie.past').length === 2));
  await tap('#bgMenuBack'); await settle(100);
  ok('  your turn: Roll, or Double (the cube is in the middle)', /Your turn\. Roll, or double/.test(await status()) && await btn('bgRoll') && await btn('bgDouble'));
  await clearToasts(); await pt(13);
  ok('  tapping a counter before rolling says to roll first', /Roll first/.test(await toasts()));
  await roll(4, 4); await tap('#bgRoll'); await settle(200);
  ok('Roll: 4-4, a double, shown as four dice to play', await ev(() => document.querySelectorAll('#bgStage .bgdie').length === 4) && /Move 4 × 4/.test(await status()), await status());
  // 13 to 9, four times (the app's 3-1 can't reach your 9, its 16).
  for (let i = 0; i < 4; i++) { await pt(13); await pt(9); }
  ok('  four moves of 4, then Done', await btn('bgDone') && await ev(() => document.querySelectorAll('#bgStage .bgdie.used').length === 4));
  await roll(2, 1); await tap('#bgDone');
  ok('  and the app plays again', await appDone() && (await saved()).turn === 0);

  console.log('\nGone away and back');
  await ev(() => bgBackToList()); await settle(400);
  ok('Back to Games: the game against the app listed under Going on, your turn, Hard', /Backgammon against the app/.test(await text('#gamesBody'))
    && /Your turn · Hard/.test(await text('#bgAppGo')), await text('#bgAppGo'));
  const before = (await saved()).board.pts.join();
  await tap('#bgAppGo'); await settle(300);
  ok('  tapping it opens the same game', await ev(() => BG_CUR === BG_APP) && (await ev(() => bgView().bd.pts.join())) === before);
  await ev(() => bgBackToList()); await settle(300);
  await tap('#bgVsApp'); await settle(300);
  ok('  Against the app, while one is going on, goes straight back to it (no Easy or Hard)', !(await there('#bgLevel')) && await ev(() => BG_CUR === BG_APP));

  console.log('\nOn its side');
  const lay = () => ev(() => {
    const st = $('bgStage'), svg = st.querySelector('svg').getBoundingClientRect(), bar = st.querySelector('.bgbar').getBoundingClientRect();
    const inside = r => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    const btns = [...st.querySelectorAll('.bgbar button, .bgact')], roll = $('bgRoll'), bb = $('bgBoard');
    return { turned: getComputedStyle(st).transform !== 'none', tall: svg.height > svg.width, inside: inside(svg) && inside(bar),
      big: Math.max(svg.width, svg.height) > 0.9 * Math.max(innerWidth, innerHeight),
      thin: Math.min(bar.width, bar.height) < 0.13 * Math.min(innerWidth, innerHeight),
      btns: btns.length >= 4 && btns.every(b => inside(b.getBoundingClientRect())),
      right: !!roll && roll.offsetLeft + roll.offsetWidth / 2 > bb.offsetWidth / 2,
      out: btns.filter(b => !inside(b.getBoundingClientRect())).map(b => b.id + ':' + JSON.stringify(b.getBoundingClientRect())).join(' '),
      toasts: getComputedStyle($('toasts')).transform !== 'none' };
  });
  let L = await lay();
  ok('a phone held upright: the game is turned round to lie along it', L.turned && L.tall, JSON.stringify(L));
  ok('  a narrow bar along the top and the board nearly the whole length of the screen, Roll on its right-hand half (ML516, ML518)',
    L.inside && L.big && L.thin && L.btns && L.right, JSON.stringify(L));
  ok('  messages turned round with it', L.toasts);
  ok('  the version strip and the bottom tray out of the way', await ev(() => {
    const v = $('verBar'); return (!v || getComputedStyle(v).display === 'none' || v.classList.contains('hidden')); }));
  await p.setViewportSize({ width: 844, height: 390 }); await settle(300);
  L = await lay();
  ok('a phone held sideways: not turned, the bar above the board', !L.turned && !L.tall && L.inside && L.big && L.thin && L.btns && L.right, JSON.stringify(L));
  await p.setViewportSize({ width: 390, height: 844 }); await settle(300);

  console.log('\nThe bar');
  await put(game(board({ 6: 5, 8: 4, 13: 5 }, { 20: 2, 21: 2, 22: 2, 23: 2, 24: 2, 12: 5 }, { bar: [1, 0], dice: [6, 5] })));
  await open();
  ok('a counter of yours on the bar is picked out for you', await ev(() => BG_SEL === 25) && await there('#bgStage .bgsel'));
  ok('  only where it can come in lights up (19 with the 6; 20 is theirs), or 14 with both', await lit() === 2
    && await ev(() => [...bgTargets(BG_T, 25).keys()].sort((a, b) => a - b).join() === '14,19'));
  await clearToasts(); await pt(13);
  ok('  tapping another counter: the one on the bar comes in first', /Your counter on the bar comes in first/.test(await toasts()), await toasts());
  await pt(19);
  a = await mineAt();
  ok('  in on 19, the bar empty, 5 to move', a[25] === 0 && a[19] === 1 && /Move 5/.test(await status()));

  console.log('\nNo move');
  await put(game(board({ 6: 5, 8: 4, 13: 5 }, { 19: 2, 20: 2, 21: 2, 22: 2, 23: 2, 24: 2, 12: 3 }, { bar: [1, 0], dice: [4, 2] })));
  await open();
  ok('shut out on the bar with 4-2: it says no move can be made, and offers Pass', /No move.*can be made with 4-2/.test(await status())
    && await btn('bgPass') && !(await btn('bgDone')), await status());
  await roll(1, 2); await tap('#bgPass');
  ok('  Pass: the app’s turn', await appDone());
  s = await saved();
  ok('  noted as your pass', s.turn === 0 && s.n > 7);

  console.log('\nOnly one number can be played');
  await put(game(board({ 24: 1 }, { 13: 2, 7: 13 }, { dice: [6, 5] })));
  await open();
  await pt(24);
  ok('6-5 from your 24 with 13 blocked: only one can be played, so the 6 (to 18), not the 5', await lit() === 1
    && await ev(() => [...bgTargets(BG_T, 24).keys()].join() === '18'));
  await pt(18);
  ok('  and that is the turn', await btn('bgDone'));

  console.log('\nBearing off, and a gammon');
  await put(game(board({ 1: 1 }, { 19: 5, 20: 5, 21: 5 }, { dice: [2, 1] })));
  await open();
  await pt(1);
  ok('all yours home, the last one on your 1: the tray lights up', (await lit()) >= 100);
  await tap('[data-bgp="0"]'); await settle(150);
  ok('  tapping the tray bears it off', (await mineAt())[0] === 15 && await btn('bgDone'));
  await tap('#bgDone'); await settle(300);
  s = await saved();
  ok('Done: you win a gammon, 2 points (the app has none off)', s.status === 'ended' && s.board.win && s.board.win.seat === 0
    && s.board.win.kind === 2 && s.board.win.pts === 2);
  ok('  the end box says so', /You win, 2 points/.test(await text('.bgover')) && /A gammon/.test(await text('.bgover')), await text('.bgover'));
  ok('  with the running score', /^Games won\s*1\s*0$/.test(await text('.bgover .bgrec tbody tr:nth-child(1)')) && /^Points scored\s*2\s*0\s*2\s*0$/.test(await text('.bgover .bgrec tbody tr:nth-child(2)')));
  ok('  and Play again', await btn('bgAgain'));
  await ev(() => bgBackToList()); await settle(300);
  ok('  Backgammon results shows the running score, not the Games screen (ML472)', !/Against the app so far/.test(await text('#gamesBody'))
    && await ev(() => { gmOpenRes('backgammon'); const t = $('gmResBody').textContent; gmResShut(); return /Against the app so far: you 1 game/.test(t); }));
  ok('  and nothing under Going on', !(await there('#bgAppGo')));

  console.log('\nAuto bear-off (ML475)');
  const tally = await ev(() => localStorage.getItem('bgAppTally:' + ME.id));
  await put(game(board({ 6: 5, 8: 3, 13: 5, 24: 2 }, { 1: 2, 12: 5, 17: 3, 19: 5 })));
  await open();
  ok('while the two sides can still meet, no Auto bear-off', !(await btn('bgAuto')) && await btn('bgRoll'));
  await put(game(board({ 6: 5, 5: 5, 4: 5 }, { 19: 5, 21: 5, 23: 5 }, { cubeon: false })));
  await open();
  ok('once they have passed each other, Auto bear-off appears', await btn('bgAuto') && await text('#bgAuto') === 'Auto bear-off' && await btn('bgRoll'));
  await ev(() => { BG_PACE = 1; });
  await tap('#bgAuto'); await settle(100);
  ok('  tap it: it reads Stop auto bear-off, and Roll goes, as it plays for you', await text('#bgAuto') === 'Stop auto bear-off'
    && !(await btn('bgRoll')) && /Auto bear-off/.test(await status()), await status());
  await tap('#bgAuto'); await settle(100);
  ok('  tap it again before it rolls: it stops, nothing rolled, Roll back', await ev(() => BG_AUTO === null) && !(await saved()).board.dice
    && await btn('bgRoll') && await text('#bgAuto') === 'Auto bear-off');
  await ev(() => { BG_PACE = 0.05; });
  await tap('#bgAuto');
  let end = false; for (let i = 0; i < 600 && !end; i++) { await settle(100); end = (await saved()).status !== 'playing'; }
  end = end && await appDone();   // the app's last move (if it won) is saved first, then shown
  s = await saved();
  ok('  left on, it rolls and moves for you, turn after turn, to the end of the game', end && !!s.board.win
    && (s.board.off[0] === 15 || s.board.off[1] === 15), JSON.stringify(s.board));
  ok('  and then it is off, with the end box', await ev(() => BG_AUTO === null) && await there('.bgover'));
  await put(game(board({ 6: 5, 5: 5, 4: 5 }, { 19: 5, 21: 5, 23: 5 }), { turn: 1 }));
  await ev(() => { BG_AUTO = BG_APP; }); await clearToasts(); await open();
  ok('a double from the app stops it, for you to take or drop', await appDone() && (await saved()).board.offer === 1 && await ev(() => BG_AUTO === null)
    && /Auto bear-off stopped: take or drop the double/.test(await toasts()) && await btn('bgTake'), await toasts());
  await put(game(board({ 6: 2 }, { 24: 1 }, { cubeon: false }), { turn: 1 }));
  await roll(3, 2);
  await ev(() => { BG_AUTO = BG_APP; }); await open();
  s = await saved();
  ok('the app finishing first while it is on: its last move shown, then the end box, and Auto bear-off off', await appDone()
    && (await saved()).status === 'ended' && (await saved()).board.win.seat === 1 && await ev(() => BG_AUTO === null && !BG_SHOW)
    && await there('.bgover') && /The app wins/.test(await text('.bgover')), await text('.bgover'));
  await ev(t => { if (t) localStorage.setItem('bgAppTally:' + ME.id, t); else localStorage.removeItem('bgAppTally:' + ME.id); }, tally);

  console.log('\nDoubling the app');
  await put(game(board({ 1: 2, 2: 2, 3: 2, 4: 3, 5: 3, 6: 3 }, { 13: 15 })));
  await open();
  ok('your turn, before rolling: Double and Roll', await btn('bgDouble') && await btn('bgRoll'));
  answer = true; asked.length = 0;
  await tap('#bgDouble'); await settle(200);
  ok('  Double asks first, on the game itself', asked.some(m => /Double to 2\?/.test(m)), asked.join(' | '));
  ok('  far behind, the app drops', await appDone());
  s = await saved();
  ok('  so you win the game, 1 point', s.status === 'ended' && s.board.win.seat === 0 && s.board.win.pts === 1 && s.board.win.kind === 0);
  ok('  the end box: the app dropped your double', /You win, 1 point/.test(await text('.bgover')) && /The app dropped your double/.test(await text('.bgover')), await text('.bgover'));
  await put(game(board({ 6: 5, 8: 3, 13: 5, 24: 2 }, { 1: 2, 12: 5, 17: 3, 19: 5 })));
  await open(); await clearToasts();
  await tap('#bgDouble'); await settle(200);
  ok('at the start, the app takes', await appDone() && /The app takes: the game is now worth 2/.test(await toasts()), await toasts());
  s = await saved();
  ok('  the cube at 2 and the app’s, your turn to roll', s.board.cube === 2 && s.board.owner === 1 && s.turn === 0 && !s.board.dice);
  ok('  the cube drawn at 2 on the app’s side; no Double for you now', await text('#bgStage .bgcube text') === '2' && !(await btn('bgDouble')) && await btn('bgRoll'));
  ok('  the panel says whose cube it is', /The cube: the app’s, the game worth 2/.test(await text('.bgmeta')), await text('.bgmeta'));

  console.log('\nThe app doubles you');
  const race = () => game(board({ 6: 5, 5: 5, 4: 5 }, { 19: 5, 21: 5, 23: 5 }), { turn: 1 });
  await put(race()); await open();
  ok('ahead in the race, the app doubles before it rolls', await appDone() && (await saved()).board.offer === 1);
  ok('  you are asked: take or drop', /The app doubles to 2/.test(await status()) && await btn('bgTake') && await btn('bgDrop'), await status());
  await clearToasts(); await pt(6);
  ok('  tapping the board says to answer first', /Take or drop the double first/.test(await toasts()));
  await roll(6, 5);
  await tap('#bgTake');
  ok('Take: the cube yours at 2, and the app plays on', await appDone());
  s = await saved();
  ok('  it rolled and moved; your turn, and you may double back', s.board.cube === 2 && s.board.owner === 0 && s.board.last.k === 'move'
    && s.turn === 0 && await btn('bgDouble'), JSON.stringify(s.board.last));
  await put(race()); await open();
  await appDone();
  answer = true; asked.length = 0;
  await tap('#bgDrop'); await settle(300);
  s = await saved();
  ok('Drop (after asking): the app wins 1 point', asked.some(m => /Drop, and lose this game, 1 point to the app/.test(m))
    && s.status === 'ended' && s.board.win.seat === 1 && s.board.win.pts === 1, asked.join(' | '));
  ok('  the end box: you dropped the double; the score counts it', /The app wins, 1 point/.test(await text('.bgover'))
    && /You dropped the double/.test(await text('.bgover')) && /^Games won\s*\d+\s*1$/.test(await text('.bgover .bgrec tbody tr:nth-child(1)')), await text('.bgover'));

  console.log('\nEasy, and no cube');
  await ev(() => localStorage.removeItem('bgApp:' + ME.id));
  await ev(() => bgBackToList()); await settle(300);
  await roll(6, 1); await tap('#bgVsApp'); await settle(300);
  await ev(() => { $('bglCube').checked = false; }); await tap('#bgLevel [data-bglevel="easy"]'); await settle(400);
  s = await saved();
  ok('Easy, without the cube: kept so', s.level === 'easy' && s.board.cubeon === false);
  ok('  no cube on the board, and the panel says so', !(await there('#bgStage .bgcube')) && /No doubling cube in this game/.test(await text('.bgmeta')));
  ok('  the bar says Easy', await text('.bglevel') === 'Easy', await text('.bgbar'));
  await pt(13); await pt(7); await pt(8); await pt(7);
  await roll(3, 2); await tap('#bgDone');
  ok('  Easy plays its turn too', await appDone());
  ok('  and on your next turn there is no Double', await btn('bgRoll') && !(await btn('bgDouble')));

  console.log('\nStop game');
  const tally0 = await ev(() => JSON.stringify(bgTally()));
  answer = true; asked.length = 0;
  await tap('#bgMenu'); await settle(100); await tap('#bgStop'); await settle(300);
  s = await saved();
  ok('Stop game, in the ⋮ menu, asks, then ends it for nobody', asked.some(m => /Stop this game against the app\?/.test(m)) && s.status === 'ended' && !s.board.win);
  ok('  the end box says it was stopped; the score unchanged', /The game was stopped/.test(await text('.bgover')) && await ev(() => JSON.stringify(bgTally())) === tally0);

  console.log('\nHelp and Back');
  await tap('#bgOverBack'); await settle(300);
  await tap('#bgHow'); await settle(400);
  ok('How to play opens Help at Backgammon', await ev(() => !$('help').classList.contains('hidden') && !!$('h-backgammon')
    && $('h-backgammon').getBoundingClientRect().top < innerHeight) && /Crawford/.test(await ev(() => $('help').textContent)));
  await ev(() => { $('help').classList.add('hidden'); lockBackground(); });
  await ev(() => localStorage.setItem('bgApp:' + ME.id, JSON.stringify({ v: 1, level: 'hard', status: 'playing', turn: 0, n: 1, board: { pts: BG_START_PTS, dice: [3, 1], open: [3, 1] } })));
  await open();
  await ev(() => backStep()); await settle(400);
  ok('the phone’s Back button goes from the game to the list of games', await ev(() => $('bgPlay').classList.contains('hidden')
    && !$('games').classList.contains('hidden') && BG_CUR === null));
  await open();
  await tap('#bgMenu'); await settle(100); await tap('#bgHelp'); await settle(300);
  ok('  How to play, in the ⋮ menu on the game, opens Help there too, and shuts the menu', !(await there('.bgmenu')) && await ev(() => !$('help').classList.contains('hidden')));
  await ev(() => { $('help').classList.add('hidden'); });

  console.log('\nA game that won’t load');
  await ev(() => { localStorage.setItem('bgApp:' + ME.id, '{nonsense'); });
  await ev(() => bgPaint()); await settle(150);
  ok('a game this phone can’t read says so, rather than a blank board', /There is no game against the app on this phone/.test(await text('#bgStage')));
  await ev(() => bgBackToList());

  console.log('\nNothing went wrong');
  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
