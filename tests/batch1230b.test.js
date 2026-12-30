// 30 Dec 2026 (version 2026.12.30.2). Games: the Phase 10, Six Handed Rummy and
// Rummy Sevens score sheets (ML557 to ML559), on the screen Five Crowns has.
// Step 86 itself is step86.test.js. The people are pretend ones.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;
const PLACES = {
  'auckland': { lat: '-36.8485', lon: '174.7633', address: { country_code: 'nz' }, display_name: 'Auckland, Auckland, New Zealand' },
  'rose garden': { lat: '48.80', lon: '2.10', address: { country_code: 'fr' }, display_name: 'Rose Garden, Versailles, France' },
  '1 harbour street, auckland': { lat: '-36.8440', lon: '174.7660', address: { country_code: 'nz' }, display_name: 'Harbour Street, Auckland Central, Auckland' },
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-29T10:00:00Z'));   // the same day whenever it is run
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  let sayYes = true; const asked = [];
  p.on('dialog', d => { asked.push(d.message()); return sayYes ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com|tile\.openstreetmap\.org|cyclosm|canalrivertrust|arcgis/, r => r.abort());
  const looked = [], rev = [];
  const json = (r, body) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await p.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const q = new URL(r.request().url()).searchParams.get('q').toLowerCase(); looked.push(q);
    json(r, PLACES[q] ? [PLACES[q]] : []); });
  await p.route(/nominatim\.openstreetmap\.org\/reverse/, r => {
    const u = new URL(r.request().url()), la = +u.searchParams.get('lat'), ln = +u.searchParams.get('lon');
    rev.push({ la, ln, z: u.searchParams.get('zoom') });
    if (la < -30 && la > -48 && ln > 165) return json(r, { name: 'Somewhere in New Zealand', address: { town: 'Gisborne', country_code: 'nz' },
      display_name: 'Marine Parade, Gisborne, New Zealand' });
    json(r, { name: '', address: { town: 'Somewhere', country_code: 'fr' }, display_name: 'Somewhere, Loire, France' }); });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const words = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const writes = () => ev(() => JSON.parse(JSON.stringify(window.__writes)));
  const clearW = () => ev(() => { window.__writes.length = 0; });
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });
  // The other person on the trip is called Sam here.
  // (in the pretend database too, as Contacts loading again reads it afresh)
  await ev(() => { [USERS, window.__rows.profiles].forEach(l => { const u = l.find(x => x.id === 'sandra'); if (u) u.display_name = 'Sam'; }); });

  const there = sel => ev(s => !!document.querySelector(s), sel);
  p.setDefaultTimeout(5000);
  await ev(() => { window.__wasRpc = sb.rpc; lkReload = async () => true; GAMES = []; GAME_PLAYERS = []; let id = 3000;
    // As step 86 does it.
    const keep = (g, l) => { g.board.rounds = l; const over = g.kind === 'sixrummy' ? l.length >= 6 : g.kind === 'rummysevens' ? l.length >= 7
        : g.board.players.some((_, i) => l.filter(r => r.k[i]).length >= 10);
      g.status = over ? 'ended' : 'playing'; g.ended_at = over ? '2026-12-29T10:00:00Z' : null; return { data: over ? 'ended' : 'saved', error: null }; };
    sb.rpc = async (n, x) => { window.__last = [n, x];
      if (window.__noStep && /sheet/.test(n)) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n + ' in the schema cache' } };
      if (window.__noSignal && n === 'sheet_round') return { data: null, error: { message: 'Failed to fetch' } };
      if (n === 'new_sheet') { id++; GAMES.unshift({ id, kind: x.game, status: 'playing', turn: 0, turn_no: 1, created_by: 'me', created_at: '2026-12-29T09:00:00Z',
          board: { players: x.players, rounds: [], place: x.place || '', notes: '' } });
        x.players.filter(q => q.id).forEach((q, i) => GAME_PLAYERS.push({ game_id: id, user_id: q.id, seat: i, sheet: {}, done_turn: 0 })); return { data: id, error: null }; }
      const g = GAMES.find(q => q.id === (x && x.g));
      if (n === 'sheet_round') { const l = g.board.rounds.slice(); l[x.r] = g.kind === 'phase10' ? { p: x.pts, k: x.done, d: x.dealer } : { p: x.pts, o: x.went_out }; return keep(g, l); }
      if (n === 'sheet_unround') return keep(g, g.board.rounds.filter((_, i) => i !== x.r));
      if (n === 'sheet_note') { g.board.place = x.place; g.board.notes = x.notes; return { data: null, error: null }; }
      return window.__wasRpc.call(sb, n, x); };
    showSheet('games'); renderGames(); });
  await settle();
  const put = async v => { for (let i = 0; i < v.length; i++) await p.fill('#fcI' + i, String(v[i])); };
  const save = async () => { await p.click('#fcSave'); await settle(120); };
  const start = async (kind, others) => { await ev(() => { document.querySelectorAll('.daypick').forEach(x => x.remove()); if (FC_CUR != null) fcShut(); showSheet('games'); renderGames(); gmSheetsOpen(); });
    await p.click(`[data-fcnew="${kind}"]`); await settle(); await p.selectOption('#fcUsers', 'sandra');
    for (const o of others) { await p.fill('#fcName', o); await p.click('#fcNameAdd'); } };
  const hint = () => text('#fcHint');

  console.log('\nGames');
  await ev(() => gmSheetsOpen());   // on their own page since ML562
  ok('a card for each, under Score sheets', await ev(() => [...document.querySelectorAll('#gmSheetsBody h2')].map(x => x.textContent).join()) === 'Five Crowns,Phase 10,Six Handed Rummy,Rummy Sevens');
  await ev(() => document.querySelector('[data-fcnew="phase10"]').scrollIntoView({ block: 'center' })); await shot('c-games');

  console.log('\nSix Handed Rummy');
  await start('sixrummy', ['Robin']);
  ok('its own name and numbers when choosing who plays', /Six Handed Rummy: who is playing/i.test(await text('#fcWho')) && /2 to 10 players/.test(await text('#fcWho')));
  await p.click('#fcwGo'); await settle();
  ok('started as that game', await ev(() => window.__last[1].game) === 'sixrummy' && await text('#fcPlay .title') === 'Six Handed Rummy');
  ok('  the round, what to lay down and who deals', /Round 1 of 6 A group of three and a run of four You deal this round/.test(await text('#fcForm')), await text('#fcForm'));
  await put([0, 0, 5]);
  ok('two on 0 is not allowed', await p.isDisabled('#fcSave') && /only one 0/.test(await hint()), await hint());
  await p.click('[data-fcout="1"]'); await settle(100);
  ok('  tap Went out: theirs is the 0, the other is emptied', await p.inputValue('#fcI0') === '' && await p.inputValue('#fcI1') === '0' && await p.isDisabled('#fcSave'));
  await p.fill('#fcI0', '12'); await save();
  ok('  saved as it was typed, on to round 2', await ev(() => JSON.stringify(window.__last[1].pts) + window.__last[1].went_out) === '[12,0,5]1' && /Round 2 of 6 Two groups of four Sam deals/.test(await text('#fcForm')), await text('#fcForm'));
  await shot('c-six');
  ok('  0 counts as 0', /Total 12 0 5/.test(await text('.fctab tfoot')), await text('.fctab tfoot'));
  for (let i = 1; i < 6; i++) { await put([0, 10, 3]); if (i === 5) ok('the last says Finish the game, and is the all out round', await text('#fcSave') === 'Finish the game' && /Round 6 of 6 Two groups of three and a run of four, all out/.test(await text('#fcForm')), await text('#fcForm')); await save(); }
  ok('six rounds: finished, the lowest wins', /You won with 12 points/i.test(await text('.pdover')) && /You 12 Robin 20 Sam 50/.test(await text('.pdover')), await text('.pdover'));

  console.log('\nRummy Sevens');
  await start('rummysevens', ['Robin', 'Alex']); await p.click('#fcwGo'); await settle();
  await put([0, 20, 5, 10]); await save();
  ok('going out is 10 off for each player', /1 −40 20 5 10/.test(await text('.fctab tbody')) && /Total −40 20 5 10/.test(await text('.fctab tfoot')) && /worth −40/.test(await text('#fcBody')), await text('.fctab'));
  await p.click('[data-fcround="0"]'); await settle();
  ok('  putting it right shows the 0 that was typed', await p.inputValue('#fcI0') === '0' && /Change Round 1/.test(await text('#fcForm h3')));
  await p.click('#fcFixNo'); await settle();
  for (let i = 1; i < 7; i++) { if (i === 5) ok('round 6 is the run of seven', /run of seven/.test(await text('#fcForm'))); await put([0, 1, 1, 1]); await save(); }
  await clearToasts(); await shot('c-sevens');
  ok('seven rounds: finished, below nothing', /You won with −280 points/i.test(await text('.pdover')), await text('.pdover'));

  console.log('\nPhase 10');
  await start('phase10', ['Robin']);
  for (const n of ['A1', 'A2', 'A3']) { await p.fill('#fcName', n); await p.click('#fcNameAdd'); }
  await clearToasts(); await p.fill('#fcName', 'A4'); await p.click('#fcNameAdd'); await settle();
  ok('up to 6 players', /up to 6 players/.test(await toasts()) && await ev(() => document.querySelectorAll('#fcList .fcp').length) === 6);
  await start('phase10', ['Robin']); await p.click('#fcwGo'); await settle();
  ok('each has their phase and what it is', /You Phase 1: 2 sets of 3/.test(await text('#fcForm')) && await p.isDisabled('#fcSave'), await text('#fcForm'));
  await put([0, 12, 25]);
  ok('scores go up in fives', await p.isDisabled('#fcSave') && /up in fives/.test(await hint()));
  await put([0, 15, 25]); await p.click('[data-fcdid="0"]'); await p.click('[data-fcdid="1"]'); await settle(100);
  ok('Done is ticked and can be unticked', await p.getAttribute('[data-fcdid="1"]', 'aria-pressed') === 'true' && (await p.click('[data-fcdid="1"]'), await p.getAttribute('[data-fcdid="1"]', 'aria-pressed')) === 'false');
  await ev(() => { window.__noSignal = true; }); await clearToasts(); await save();
  ok('no signal: kept', /Your numbers are kept/.test(await toasts()));
  await ev(() => { fcBackToList(); }); await settle();
  ok('under Going on, with the phase you are on', /Phase 10 with Sam and Robin Round 1 · you are on Phase 1/.test(await text('#gamesBody')) && !/<span|&lt;/.test(await text('#gamesBody')), (await text('#gamesBody')).slice(-200));
  ok('  not waiting for you', await ev(() => lkWaitingCount()) === 0);
  await p.click('#gmSheetsBody [data-crowns]'); await settle();
  ok('  opened again: the score and the tick are still there', await p.inputValue('#fcI1') === '15' && await p.getAttribute('[data-fcdid="0"]', 'aria-pressed') === 'true');
  await ev(() => { window.__noSignal = false; }); await save();
  ok('saved: you are on Phase 2, the others still on 1', await ev(() => JSON.stringify([window.__last[1].done, window.__last[1].dealer])) === '[[true,false,false],0]' && /Phase 2 1 1/.test(await text('.fctab tfoot')) && /You Phase 2: 1 set of 3/.test(await text('#fcForm')) && /Sam Phase 1/.test(await text('#fcForm')), await text('#fcBody'));
  ok('  the deal has gone round', await p.inputValue('#fcDealer') === '1');
  await ev(() => { const x = $('fcDealer'); x.value = '2'; x.dispatchEvent(new Event('change')); });
  await put([5, 0, 5]); await p.click('[data-fcdid="1"]'); await save();
  ok('  someone else dealt: it goes on from them', await ev(() => window.__last[1].dealer) === 2 && await p.inputValue('#fcDealer') === '0');
  await clearToasts(); await shot('c-phase');
  await p.click('[data-fcround="1"]'); await settle();
  ok('putting a round right: the phase they were on then', /You Phase 2:/.test(await text('#fcForm')) && /Sam Phase 1:/.test(await text('#fcForm')) && await there('#fcUnround'));
  await p.click('#fcUnround'); await settle();
  ok('  or taking it out', asked.some(a => /Take Round 2 out/.test(a)) && await ev(() => GAMES[0].board.rounds.length) === 1 && /Phase 2 1 1/.test(await text('.fctab tfoot')));
  for (let i = 1; i < 9; i++) { await put([10, 5, 0]); await p.click('[data-fcdid="0"]'); if (i < 8) await p.click('[data-fcdid="1"]'); await save(); }
  await put([10, 5, 0]); ok('on Phase 10: Done turns the button to Finish the game', await text('#fcSave') === 'Save the round' && (await p.click('[data-fcdid="0"]'), await text('#fcSave')) === 'Finish the game');
  await save();
  ok('finished: the first to complete Phase 10 wins, though not the lowest', /You won with 90 points/i.test(await text('.pdover')) && /You · Phase 10 done 90 Sam · on Phase 8 60 Robin · on Phase 1 25/.test(await text('.pdover')), await text('.pdover'));
  await clearToasts(); await shot('c-phase-end');
  ok('two in the same round: the lowest of them; the same total is a draw', await ev(() => { const k = Array(10).fill(0).map((_, r) => ({ p: [10, 5, 0], k: [true, true, false], d: 0 }));
    const g = { id: 1, kind: 'phase10', status: 'ended', board: { players: GAMES[0].board.players, rounds: k } }; const one = fcResults(g).line; k[0].p = [10, 55, 0]; return one + '|' + fcResults(g).line; }) === 'Sam won with 50 points|A draw: You and Sam, 100 points each');

  console.log('\nResults, each on its own');
  const res = async k => { await ev(k => { fcShut(); showSheet('games'); renderGames(); gmOpenRes(k); }, k); await settle(); return text('#gmResBody'); };
  let r = await res('phase10');
  ok('Phase 10: with the phases completed', /You 1 1 90 90 10/.test(await text('#fcRec')) && /Sam 1 0 60 60 7/.test(await text('#fcRec')) && !/Six Handed|Sevens/.test(r), r);
  r = await res('sixrummy'); ok('Six Handed Rummy', /You 1 1 12 12 5/.test(await text('#fcRec')) && /all 6 rounds/.test(r) && !/Phase 10/.test(r), r);
  r = await res('rummysevens'); ok('Rummy Sevens', /You 1 1 −280 −280 7/.test(await text('#fcRec')) && /all 7 rounds/.test(r), r); await shot('c-results');
  ok('Five Crowns has none of them', !/won with/.test(await res('fivecrowns')));

  await ev(() => { window.__noStep = true; }); await start('sixrummy', []); await clearToasts(); await p.click('#fcwGo'); await settle();
  ok('before step 86 it says so', /Six Handed Rummy needs the step 86 file/.test(await toasts()), await toasts());
  await ev(() => document.querySelectorAll('.daypick').forEach(x => x.remove()));

  console.log('\nFitting a small phone');
  await ev(() => { window.__noStep = false; GAMES = [{ id: 1, kind: 'phase10', status: 'playing', created_by: 'me', created_at: '2026-12-29T09:00:00Z', board: { place: '', notes: '',
      players: [{ id: 'me', name: 'Me' }, { id: 'sandra', name: 'Sam' }].concat(['Bartholomew', 'Wilhelmina', 'Alexandria', 'Montgomery'].map(name => ({ id: null, name }))), rounds: [{ p: [0, 125, 50, 50, 50, 50], k: [true, false, false, false, false, false], d: 0 }] } }];
    GAME_PLAYERS = [{ game_id: 1, user_id: 'me', seat: 0 }]; showSheet('games'); fcOpen(1); });
  for (const w of [320, 360]) { await p.setViewportSize({ width: w, height: 640 }); await settle();
    const out = await ev(() => [...document.querySelectorAll('#fcForm input,#fcForm button,#fcForm select')].filter(x => { const q = x.getBoundingClientRect(); return q.right > innerWidth - 8 || q.left < 8; }).length + '/' + ($('fcBody').scrollWidth - $('fcBody').clientWidth));
    ok(`six players at ${w} wide: nothing off the side`, out === '0/0', out); }
  await shot('c-small');

  for (const [k, w] of [['phase10', /1: 2 sets of 3; 2: 1 set of 3/], ['sixrummy', /6: two groups of three and a run of four, all out/], ['rummysevens', /6: a group of three and a run of seven/]]) {
    await ev(k => openHelp(k), k); await settle(100); ok('Help: ' + k, await ev(k => !!$('h-' + k), k) && w.test(await words('#helpBody'))); }
  ok('no errors on the page', !errors.length, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
