// 3 Dec 2026 (version 2026.12.03.1), Barry's four requests that day:
//   ML472  A Results button on each game, opening a screen of that game's
//          finished games and matches; the finished lists off the Games
//          screen (a match between games stays there, under Going on).
//   ML473  Deleting finished games: Select games to delete on Results, any
//          number at once, by anyone who played them (step 75; step75.test.js
//          checks the SQL itself). Clear it away for every player.
//   ML474  A sideways slideshow on a phone that never says it has turned
//          (slideshow.test.js).
//   ML475  Backgammon's board, the other side's move, Auto bear-off and the
//          cube unticked (bg.test.js, bgengine.test.js, twobg.test.js).
// lkfake.js stands in for the games' functions; window.__who plays the others.
const { chromium } = require('playwright');
const path = require('path');
const { answerLkAsks } = require('./lkask');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Failed to load resource|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|Server unwell|Only whoever started|Only someone who played|^\[object Object\]$/i;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let answer = true; const asked = [];
  p.on('dialog', d => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com/, r => r.abort());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  await answerLkAsks(p, () => true);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  await p.addScriptTag({ path: path.join(__dirname, 'lkfake.js') });
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const there = sel => ev(s => !!document.querySelector(s), sel);
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const top = () => ev(() => SHEET_STACK[SHEET_STACK.length - 1]);
  const rpcs = name => ev(n => window.__writes.filter(w => w.op === 'rpc' && w.name === n).map(w => w.args), name);
  const ticks = () => ev(() => [...document.querySelectorAll('#gmResBody [data-gmdel]')].map(x => Number(x.dataset.gmdel) + (x.checked ? '+' : '')));
  const help = re => ev(r => new RegExp(r).test(document.documentElement.innerHTML), re);
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); window.__lkFake(); });

  // Finished games of Pounds: two Sandra started, one Barry did, one on his
  // own; one still going on; and a Loxx game, apart.
  await ev(async () => {
    window.__rows.games = []; window.__rows.game_players = [];
    const at = (d, h) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00Z`;
    const game = (id, kind, d, by, sheets, status = 'ended') => {
      window.__rows.games.push({ id, kind, created_by: by, created_at: at(d, 10), ended_at: status === 'ended' ? at(d, 11) : null, status,
        end_reason: status === 'ended' ? 'Every box filled' : null, turn: 0, turn_no: status === 'ended' ? 27 : 3, closed: {}, dice: { real: false } });
      Object.keys(sheets).forEach((u, i) => window.__rows.game_players.push({ game_id: id, user_id: u, seat: i, sheet: sheets[u], done_turn: 26 }));
    };
    const pd = n => ({ box: { ch: n }, extra: 0 }), lx = pen => ({ pen, locked: [], marks: {} });
    game(901, 'pounds', 1, 'sandra', { sandra: pd(10), me: pd(20) });
    game(902, 'pounds', 2, 'sandra', { sandra: pd(25), me: pd(5) });
    game(903, 'pounds', 3, 'me', { me: pd(15), sandra: pd(14) });
    game(904, 'pounds', 4, 'me', { me: pd(120) });
    game(905, 'pounds', 5, 'me', { me: pd(0), sandra: pd(0) }, 'playing');
    game(911, 'lockkeeper', 6, 'sandra', { sandra: lx(0), me: lx(1) });
    GM_OPEN.clear();
    await openGames();
  });
  await settle(500);

  console.log('\nResults (ML472)');
  ok('the Games screen: the game going on, and no finished games (the Loxx match between games stays, under Going on)',
    await there('#gamesBody [data-lkgame="905"]') && await there('#gamesBody [data-gmmatch="911"]')
    && !(await ev(() => [901, 902, 903, 904].some(id => !!document.querySelector(`#gamesBody [data-lkgame="${id}"]`)))),
    await ev(() => [...document.querySelectorAll('#gamesBody [data-lkgame], #gamesBody [data-gmmatch]')].map(x => (x.dataset.lkgame || 'm' + x.dataset.gmmatch)).join()));
  ok('  each game’s card: New game, How to play and Results; Backgammon’s Against the app and With someone too', await ev(() =>
    ['lk', 'pd', 'cg'].every(k => !!$(k + 'New') && !!$(k + 'How') && $(k + 'Res').textContent === 'Results' && $(k + 'Res').parentElement === $(k + 'New').parentElement)
    && !!$('bgVsApp') && !!$('bgNew') && !!$('bgHow') && $('bgRes').textContent === 'Results'));
  const btnsAt = () => ev(() => ['lk', 'pd', 'cg'].map(k => [k + 'New', k + 'How', k + 'Res'].map(id => { const r = $(id).getBoundingClientRect();
    return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), spill: $(id).scrollWidth > $(id).clientWidth + 1 }; })));
  for (const w of [360, 390, 412]) {
    await p.setViewportSize({ width: w, height: 800 }); await settle(150);
    const L = await btnsAt();
    ok(`  at ${w} wide: New game and How to play side by side, Results across under them, each on one line`, L.every(([n, h, r]) =>
      n.t === h.t && n.h === h.h && n.h < 62 && r.t > n.t + n.h && r.l === n.l && r.r === h.r && r.h === n.h && r.r <= w && !n.spill && !h.spill && !r.spill), JSON.stringify(L[0]));
  }
  await p.setViewportSize({ width: 320, height: 800 }); await settle(150);
  ok('  at 320 wide: nothing spills off the side', await ev(() => $('gamesBody').scrollWidth <= $('gamesBody').clientWidth + 1
    && [...document.querySelectorAll('#gamesBody .lkbtns .btn')].every(x => x.getBoundingClientRect().right <= innerWidth)));
  await p.setViewportSize({ width: 390, height: 844 }); await settle(200);
  await p.click('#cgRes'); await settle(300);
  ok('Cargo, with none finished: its Results says so', await top() === 'gmRes' && await text('#gmResTitle') === 'Cargo results'
    && /No finished games of Cargo yet/.test(await text('#gmResBody')) && !(await there('#gmSelect')));
  await p.click('#gmResBack'); await settle(300);
  await p.click('#pdRes'); await settle(300);
  ok('Pounds results: the matches and On your own, with Select games to delete', await text('#gmResTitle') === 'Pounds results'
    && await ev(() => [...document.querySelectorAll('#gmResBody .dsec')].map(x => x.textContent.trim()).join()) === 'Matches,On your own'
    && await there('#gmSelect'));
  ok('  nothing of Loxx\'s, and not the game going on', !(await there('#gmResBody [data-lkgame="911"]')) && !(await there('#gmResBody [data-lkgame="905"]')));

  console.log('\nSelect games to delete (ML473)');
  await p.click('#gmSelect'); await settle(200);
  ok('Select games to delete: every finished game of Pounds, newest first, none ticked', (await ticks()).join() === '904,903,902,901', JSON.stringify(await ticks()));
  ok('  each row says what the game was', /Pounds on your own/.test(await text('#gmResBody label:has([data-gmdel="904"])'))
    && /Sandra won, 25 to 5/.test(await text('#gmResBody label:has([data-gmdel="902"])')), await text('#gmResBody label:has([data-gmdel="902"])'));
  ok('  Delete can\'t be tapped till one is ticked', await ev(() => $('gmDelGo').disabled && $('gmDelGo').textContent.trim() === 'Delete'));
  await p.click('#gmResBody label:has([data-gmdel="902"])'); await settle(100);
  await p.click('#gmResBody label:has([data-gmdel="903"])'); await settle(100);
  ok('  ticking two: Delete 2', (await ticks()).join() === '904,903+,902+,901' && await ev(() => !$('gmDelGo').disabled && $('gmDelGo').textContent.trim() === 'Delete 2'),
    (await ticks()).join());
  await p.click('#gmDelAll'); await settle(100);
  ok('  Tick all ticks them all, and turns into Untick all', (await ticks()).join() === '904+,903+,902+,901+' && await text('#gmDelAll') === 'Untick all');
  await p.click('#gmDelAll'); await settle(100);
  ok('  Untick all', (await ticks()).join() === '904,903,902,901' && await text('#gmDelAll') === 'Tick all');
  await p.click('#gmDelCancel'); await settle(100);
  ok('  Cancel: back to the results, nothing deleted', await there('#gmSelect') && !(await there('#gmResBody [data-gmdel]')) && !(await rpcs('delete_game')).length);

  await p.click('#gmSelect'); await settle(100);
  await p.click('#gmResBody label:has([data-gmdel="902"])'); await p.click('#gmResBody label:has([data-gmdel="903"])'); await settle(100);
  answer = false; asked.length = 0;
  await p.click('#gmDelGo'); await settle(300);
  ok('Delete 2 asks first, saying they go for everyone and can\'t be brought back', asked.length === 1
    && /^Delete 2 games for everyone who played them\? They can’t be brought back\.$/.test(asked[0]), asked.join(' | '));
  ok('  No: nothing deleted, still ticked', !(await rpcs('delete_game')).length && (await ticks()).join() === '904,903+,902+,901');
  answer = true; await clearToasts();
  await p.click('#gmDelGo'); await settle(500);
  ok('  Yes: both gone, the one Sandra started too, for everyone', JSON.stringify((await rpcs('delete_game')).map(a => a.g).sort()) === '[902,903]'
    && await ev(() => ![902, 903].some(id => GAMES.some(g => g.id === id) || window.__rows.games.some(g => g.id === id))), JSON.stringify(await rpcs('delete_game')));
  ok('  a message says so, and the list is back, without them', /2 games deleted/.test(await toasts()) && await there('#gmSelect')
    && !(await there('#gmResBody [data-lkgame="902"]')) && !(await there('#gmResBody [data-lkgame="903"]')) && await there('#gmResBody [data-lkgame="901"]'),
    await toasts());

  console.log('\nBefore step 75 is run');
  await ev(() => { window.__no75 = true; window.__writes.length = 0; });
  await p.click('#gmSelect'); await settle(100);
  await p.click('#gmDelAll'); await settle(100);
  await clearToasts(); asked.length = 0;
  await p.click('#gmDelGo'); await settle(500);
  ok('deleting the one Sandra started and Barry\'s own: his goes, and a message says hers needs step 75', asked.length === 1
    && /^Delete 2 games/.test(asked[0]) && await ev(() => !GAMES.some(g => g.id === 904) && GAMES.some(g => g.id === 901))
    && /1 game deleted\. One started by someone else needs step 75 run in Supabase first/.test(await toasts()), await toasts());
  ok('  hers is still there', await there('#gmResBody [data-lkgame="901"]'));
  await clearToasts();
  await ev(() => gmResShut()); await settle(200);
  await ev(() => gmOpenRes('lockkeeper')); await settle(200);
  await p.click('#gmResBody [data-lkgame="911"]'); await settle(500);
  ok('Clear it away is on a game Sandra started too', await there('#lkClear'));
  await p.click('#lkClear'); await settle(500);
  ok('  before step 75, it says what to do, and the game stays', /needs step 75 run in Supabase first/.test(await toasts())
    && await ev(() => GAMES.some(g => g.id === 911)), await toasts());
  await ev(() => { window.__no75 = false; }); await clearToasts();
  await p.click('#lkClear'); await settle(500);
  ok('  once it is run, Clear it away deletes it, and back on Loxx results', await ev(() => !GAMES.some(g => g.id === 911)) && await top() === 'gmRes'
    && /No finished games of Loxx yet/.test(await text('#gmResBody')), await top());
  await ev(() => gmResShut()); await settle(200);
  ok('Back from Results: the Games screen, the game going on still there', await top() === 'games' && await there('#gamesBody [data-lkgame="905"]'));

  console.log('\nHelp and the version');
  ok('the help explains Results and deleting games', await help('<strong>Results:</strong> each game has a <strong>Results</strong> button')
    && await help('<strong>Deleting games:</strong> on a game&rsquo;s Results, tap'));
  const vj = require('../version.json');
  const V = vj.history.find(h => h.version === '2026.12.03.1');
  ok('2026.12.03.1 is in version.json, and the page is the newest', !!V && await ev(() => APP_VERSION) === vj.version && vj.history[0].version === vj.version);
  ok('  four lines for What\'s new, each short enough', V && V.changes.length === 4 && V.changes.every(x => x.length > 10 && x.length < 160));

  console.log('\nErrors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
  ok('no page errors', errors.length === 0);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
