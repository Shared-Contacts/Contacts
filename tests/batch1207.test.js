// 7 Dec 2026 (version 2026.12.07.1), the first batch of Barry's requests that
// morning, from his finished game of Cargo and Sandra's iPhone mid-game:
//   ML494  Cargo: the Play button sits under your letters, in its place, and
//          no longer floats over the letters and Take back, Shuffle, Swap and
//          Pass on a phone where the game is taller than the screen.
//   ML492  Cargo: the 2L squares lilac, as pale yellow looked like a tile.
//   ML493  Backgammon: after a game, Play again's questions come up sideways
//          with the game; a first game from the Games list still starts upright.
//   ML491  Cargo: Check a word, against the game's own word list, with the
//          nearest spellings and the words that start the same way.
//   ML490  Games: Say well done to the winner, and Message everyone, at the
//          end of a game with others, through Messages.
//   ML489  Games: a chime when a game comes round to you, on any screen while
//          the app is open, once a turn.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|cargo-words|Error: offline/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 700 } });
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
  const there = sel => ev(s => !!document.querySelector(s), sel);
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const say = () => ev(() => $('cgCkOut').innerText.replace(/\s+/g, ' ').trim());
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const rect = sel => ev(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; }, sel);
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });
  await p.addScriptTag({ path: path.join(__dirname, 'lkfake.js') });
  await ev(() => window.__lkFake());
  const FULL = await ev(() => window.__cgFullBag);
  const bagOf = start => { let rest = FULL; for (const l of start) rest = rest.replace(l, ''); return start + rest.split('').sort().join(''); };
  // A game of Cargo: Barry is dealt BOATERS, Sandra CANALSE (and a third player what follows).
  const newCargo = (players, first) => ev(([b, players, first]) => { window.__cgBag = b;
    return window.__rpc('new_cargo', { players, first_seat: first }).data; }, [bagOf('BOATERS' + 'CANALSE'), players, first]);
  const sandraCanal = g => ev(g => { window.__who = 'sandra'; const r = window.__rpc('cargo_play', { g, at_turn: 1,
    m: { t: [[7, 5, 'C'], [7, 6, 'A'], [7, 7, 'N'], [7, 8, 'A'], [7, 9, 'L']], s: 14, w: ['CANAL'], odd: [] } }); window.__who = null; return r; }, g);
  const stop = g => ev(g => window.__rpc('stop_game', { g }), g);
  const openCargo = async g => { await ev(async id => { await lkReload(); cgOpen(id); }, g); await settle(600); };
  const keyOf = l => ev(l => { const t = CG_RACK.list.find(t => t.l === l && !CG_PUT.some(p => p.k === t.k)); return t ? t.k : null; }, l);

  console.log('\nML494: Cargo’s Play button under your letters, on a phone as short as Sandra’s');
  const G = await newCargo(['me', 'sandra'], 1);
  await sandraCanal(G);
  await openCargo(G);
  ok('your turn, nothing put down: no Play button', !(await there('#cgGo')) && await there('#cgBody .cgrack') && await there('#cgBody .cgctl'));
  await ev(() => { $('cgBody').scrollTop = 0; });
  for (const [l, r, c] of [['B', 8, 7], ['O', 9, 7], ['A', 10, 7], ['T', 11, 7]]) {
    const k = await keyOf(l);
    await p.click(`[data-cgk="${k}"]`); await settle(80); await p.click(`[data-cg="${r},${c}"]`); await settle(120);
  }
  await settle(300);
  ok('BOAT put down: Play NBOAT for 14', /Play NBOAT for 14/.test(await text('#cgGo')), await text('#cgGo'));
  ok('  in this order: your letters, Play, then Take back, Shuffle, Swap and Pass', await ev(() => {
    const k = [...$('cgBody').children].map(e => e.id === 'cgGo' ? 'go' : e.classList.contains('cgrack') ? 'rack' : e.classList.contains('cgctl') ? 'ctl' : null).filter(Boolean);
    return k.join() === 'rack,go,ctl'; }));
  let go = await rect('#cgGo'), rack = await rect('#cgBody .cgrack'), ctl = await rect('#cgBody .cgctl');
  ok('  it covers neither the letters nor the buttons', go.top >= rack.bottom && ctl.top >= go.bottom, JSON.stringify({ go, rack, ctl }));
  ok('  it no longer floats', await ev(() => getComputedStyle($('cgGo')).position) === 'static');
  ok('  the screen has scrolled just enough to show it', go.bottom <= 700 && go.top >= 66, JSON.stringify(go));
  ok('  the Take back row is there below it, to scroll to', await ev(() => $('cgBody').scrollHeight > $('cgBody').clientHeight));
  for (const h of [760, 844]) {
    await p.setViewportSize({ width: 390, height: h }); await ev(() => cgPaint()); await settle(200);
    go = await rect('#cgGo'); rack = await rect('#cgBody .cgrack'); ctl = await rect('#cgBody .cgctl');
    ok(`  at 390 by ${h} too: no overlap`, go.top >= rack.bottom && ctl.top >= go.bottom, JSON.stringify({ go, rack, ctl }));
  }
  ok('Pounds keeps its floating button (nothing under it there)', await ev(() => { const x = document.createElement('button');
    x.className = 'pdgo'; document.body.appendChild(x); const s = getComputedStyle(x).position; x.remove(); return s; }) === 'sticky');
  ok('the help says Play is under your letters', await ev(() => { openHelp('cargo'); const t = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground(); return /Play …, under your letters/.test(t) && !/Play … at the bottom/.test(t); }));
  await p.setViewportSize({ width: 390, height: 700 });

  console.log('\nML492: the 2L squares lilac');
  const col = await ev(() => { const l2 = document.querySelector('#cgBody .cgsq.l2'), t = document.querySelector('#cgBody .cgsq.tile'), rk = document.querySelector('#cgBody .cgtile:not(.gone)');
    return { l2: getComputedStyle(l2).backgroundColor, l2ink: getComputedStyle(l2).color, tile: getComputedStyle(t).backgroundColor, rack: getComputedStyle(rk).backgroundColor }; });
  ok('2L squares are lilac, with a purple 2L', col.l2 === 'rgb(229, 220, 244)' && col.l2ink === 'rgb(86, 63, 140)', JSON.stringify(col));
  ok('  the tiles keep their colour, on the board and on the rack', col.tile === 'rgb(244, 227, 188)' && col.rack === 'rgb(244, 227, 188)', JSON.stringify(col));
  ok('  3L, 2W and 3W as they were', await ev(() => ['l3', 'w2', 'w3'].map(k => getComputedStyle(document.querySelector('#cgBody .cgsq.' + k)).backgroundColor).join('|'))
    === 'rgb(224, 178, 27)|rgb(207, 233, 215)|rgb(46, 125, 70)');

  console.log('\nML491: Check a word');
  await ev(() => { CG_WORDS = new Set(['canal', 'canals', 'canalside', 'cannabis', 'cannon', 'canny', 'boat', 'boater', 'boaters',
    'accommodate', 'at', 'gongoozler']); });
  ok('a Check a word button beside Zoom in', /Check a word/.test(await text('#cgCheck')) && await ev(() => $('cgCheck').parentElement === $('cgZoom').parentElement));
  await p.click('#cgCheck'); await settle(200);
  ok('  it opens a box on the game’s screen, the typing box ready', await ev(() => !!document.querySelector('#cgBody > .lkask.cgcheck'))
    && await ev(() => document.activeElement === $('cgCkIn')));
  ok('  saying what to do', /Type a word of 2 to 15 letters/.test(await say()));
  await p.fill('#cgCkIn', 'canal'); await settle(100);
  ok('CANAL: in the word list', /CANAL is in the word list: you can play it/.test(await say()), await say());
  ok('  with the longer words starting CANAL', /Longer words starting CANAL CANALS CANALSIDE/i.test(await say()), await say());
  await p.fill('#cgCkIn', 'cannal'); await settle(100);
  ok('CANNAL: not in the list, and CANAL is the nearest spelling', /CANNAL is not in the word list/.test(await say())
    && /Nearest spellings CANAL/i.test(await say()), await say());
  await p.fill('#cgCkIn', 'acommodate'); await settle(100);
  ok('ACOMMODATE: ACCOMMODATE offered (a letter missing)', /Nearest spellings ACCOMMODATE/i.test(await say()), await say());
  await p.fill('#cgCkIn', 'botaer'); await settle(100);
  ok('BOTAER: BOATER offered (two letters the wrong way round)', /Nearest spellings BOATER/i.test(await say()), await say());
  await p.fill('#cgCkIn', 'cann'); await settle(100);
  ok('CANN: the words that start that way', /Words starting CANN CANNABIS CANNON CANNY/i.test(await say()), await say());
  await p.click('[data-cgw="cannon"]'); await settle(100);
  ok('  tap one: it is checked instead', await ev(() => $('cgCkIn').value) === 'CANNON' && /CANNON is in the word list/.test(await say()));
  await p.fill('#cgCkIn', 'gong-oozler'); await settle(100);
  ok('anything but letters is left out (GONGOOZLER)', /GONGOOZLER is in the word list/.test(await say()), await say());
  await p.fill('#cgCkIn', 'zzzqx'); await settle(100);
  ok('nothing like it: says so', /ZZZQX is not in the word list/.test(await say()) && /Nothing in the list is close to it/.test(await say()));
  await ev(() => cgPaint()); await settle(100);
  ok('the game being drawn again (a move arriving) leaves the box and its word', await there('#cgBody > .cgcheck') && await ev(() => $('cgCkIn').value.toUpperCase()) === 'ZZZQX');
  await p.click('#cgCkShut'); await settle(100);
  ok('Close puts it away', !(await there('.cgcheck')));
  ok('the letters you had put down are still there', await ev(() => CG_PUT.length) === 4);
  const words = await ev(() => CG_WORDS);
  await ev(() => { CG_WORDS = null; CG_WORDS_P = null; window.__realFetch = window.fetch; window.fetch = () => Promise.reject(new Error('offline')); });
  await p.click('#cgCheck'); await settle(400);
  ok('no word list and no signal: it says so', /Could not fetch the word list: check your signal/.test(await say()), await say());
  await p.click('#cgCkShut');
  await ev(() => { window.fetch = window.__realFetch; CG_WORDS = new Set(['canal', 'canals', 'boat', 'at']); });
  await p.setViewportSize({ width: 360, height: 700 }); await ev(() => cgPaint()); await settle(200);
  ok('at 360 wide the bag count and both buttons fit', await ev(() => [...document.querySelectorAll('#cgBody .cgbar, #cgBody .cgbar *')]
    .every(e => e.getBoundingClientRect().right <= innerWidth + 1)));
  await p.setViewportSize({ width: 390, height: 700 });
  ok('the help has Check a word', await ev(() => { openHelp('cargo'); const t = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground(); return /Check a word: the Check a word button above the board/.test(t); }));
  await ev(() => cgTakeBack()); await settle(100);
  await ev(() => cgShut());

  console.log('\nML490: Say well done, Message everyone');
  await ev(() => { CHATS_READY = true; CHATS = [{ id: 901, title: null, created_by: 'me' }];
    CHATMEM = [{ chat_id: 901, user_id: 'me' }, { chat_id: 901, user_id: 'sandra' }]; MSGS = []; });
  const G2 = await newCargo(['me', 'sandra'], 1);
  await sandraCanal(G2); await stop(G2);
  await openCargo(G2);
  ok('Sandra won: Say well done to Sandra on the end of the game', /Say well done to Sandra/.test(await text('#cgBody .cgover')), await text('#cgBody .cgover'));
  ok('  and nothing else to message (it is just the two of you)', await ev(() => document.querySelectorAll('#cgBody [data-gmcheer]').length) === 1);
  await p.click('[data-gmcheer="win"]'); await settle(500);
  ok('  tapped: your conversation with Sandra opens on top of the game', await ev(() => !$('chat').classList.contains('hidden')
    && SHEET_STACK[SHEET_STACK.length - 1] === 'chat' && CUR_CHAT === 901) && await text('#chatTitle') === 'Sandra');
  ok('  with a note ready, not sent', await ev(() => $('chatText').value) === 'Well done, Sandra, on winning our game of Cargo! 🏆'
    && await ev(() => MSGS.length) === 0, await ev(() => $('chatText').value));
  await p.click('#chatBack'); await settle(300);
  ok('Back: the end of the game again', await ev(() => $('chat').classList.contains('hidden') && !$('cgPlay').classList.contains('hidden')));
  await ev(() => { $('chatText').value = 'My own words'; });
  await p.click('[data-gmcheer="win"]'); await settle(400);
  ok('  words of your own already there are kept', await ev(() => $('chatText').value) === 'My own words');
  await p.click('#chatBack'); await settle(300);
  await ev(() => { $('chatText').value = ''; cgShut(); });
  const G3 = await newCargo(['me', 'sandra'], 0);
  await ev(g => window.__rpc('cargo_play', { g, at_turn: 1, m: { t: [[7, 5, 'B'], [7, 6, 'O'], [7, 7, 'A'], [7, 8, 'T']], s: 12, w: ['BOAT'], odd: [] } }), G3);
  await stop(G3);
  await openCargo(G3);
  ok('you won: Message Sandra, and no well done to yourself', /Message Sandra/.test(await text('#cgBody .cgover')) && !/well done/i.test(await text('#cgBody .lkoverbtns, #cgBody .gmcheer')));
  await p.click('[data-gmcheer="all"]'); await settle(500);
  ok('  tapped: the same conversation, Good game, Sandra! ready', await ev(() => CUR_CHAT) === 901 && await ev(() => $('chatText').value) === 'Good game, Sandra!');
  await p.click('#chatBack'); await settle(300);
  await ev(() => { $('chatText').value = ''; cgShut(); window.__started = []; window.__startChat0 = startChat;
    startChat = async (who, title) => { window.__started.push({ who, title }); }; });
  const G4 = await newCargo(['me', 'sandra', 'other'], 1);
  await sandraCanal(G4); await stop(G4);
  await openCargo(G4);
  ok('three players, Sandra won: Say well done to Sandra, and Message everyone', /Say well done to Sandra/.test(await text('#cgBody .cgover'))
    && /Message everyone/.test(await text('#cgBody .cgover')));
  await p.click('[data-gmcheer="all"]'); await settle(300);
  ok('  Message everyone with no conversation of just the three of you: a new one, with them both', await ev(() =>
    window.__started.length === 1 && window.__started[0].who.slice().sort().join() === 'other,sandra' && window.__started[0].title === null));
  await ev(() => { CHATS.push({ id: 902, title: 'Boaters', created_by: 'sandra' });
    CHATMEM.push({ chat_id: 902, user_id: 'me' }, { chat_id: 902, user_id: 'sandra' }, { chat_id: 902, user_id: 'other' }); });
  await p.click('[data-gmcheer="all"]'); await settle(500);
  ok('  with one already (any name): that one, Good game, everyone! ready', await ev(() => window.__started.length === 1 && CUR_CHAT === 902)
    && await ev(() => $('chatText').value) === 'Good game, everyone!');
  await p.click('#chatBack'); await settle(300);
  await ev(() => { $('chatText').value = ''; startChat = window.__startChat0; cgShut(); });
  const lx = await ev(() => { const r = window.__rpc('new_game', { players: ['me', 'sandra'], first_seat: 0 }); window.__rpc('stop_game', { g: r.data }); return r.data; });
  const pd = await ev(() => { const r = window.__rpc('new_pounds', { players: ['me', 'sandra'], first_seat: 0 }); window.__rpc('stop_game', { g: r.data }); return r.data; });
  const solo = await ev(() => { const r = window.__rpc('new_pounds', { players: ['me'], first_seat: 0 }); window.__rpc('stop_game', { g: r.data }); return r.data; });
  await ev(() => lkReload()); await settle(200);
  ok('Loxx and Pounds have them at the end too', await ev(([a, b]) => /data-gmcheer/.test(lkOverHtml(lkGame(a))) && /data-gmcheer/.test(pdOverHtml(lkGame(b))), [lx, pd]));
  ok('  Pounds on your own has none', await ev(s => !/data-gmcheer/.test(pdOverHtml(lkGame(s))), solo));
  ok('the games help says what they do', await ev(() => { openHelp('games'); const t = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground(); return /Well done: at the end of a game with others, Say well done opens Messages with the winner/.test(t)
      && /nothing is sent until you tap Send/.test(t); }));

  console.log('\nML489: a chime when it is your turn, on any screen');
  ok('the chime plays without a fault', await ev(() => { try { gmChime(); return true; } catch (e) { return String(e); } }) === true);
  await ev(() => { window.__chimes = 0; gmChime = () => { window.__chimes++; }; GM_TURN_SEEN = null; GM_BELLED = new Set();
    showSheet('home'); });
  const chimes = () => ev(() => window.__chimes);
  const G5 = await newCargo(['me', 'sandra'], 0);       // already your turn
  const G6 = await newCargo(['me', 'sandra'], 1);       // Sandra's turn
  await clearToasts();
  await ev(() => gmTurnLook()); await settle(200);
  ok('first look after the app opens: no chime for a game already waiting', await chimes() === 0 && !/Your turn/.test(await toasts()));
  await sandraCanal(G6);
  await ev(() => gmTurnLook()); await settle(300);
  ok('Sandra plays: the next look chimes once', await chimes() === 1);
  ok('  and says whose game', /Your turn in Cargo with Sandra/.test(await toasts()), await toasts());
  await clearToasts();
  await ev(() => gmTurnLook()); await settle(200);
  ok('  the look after: no second chime for the same turn', await chimes() === 1 && !/Your turn/.test(await toasts()));
  const G7 = await newCargo(['me', 'sandra'], 1);
  await openCargo(G7);
  await sandraCanal(G7);
  await ev(() => gmTurnLook()); await settle(200);
  ok('a game open: the look leaves it to the game', await chimes() === 1);
  await ev(g => cgReload(g), G7); await settle(300);
  ok('  the open game fetches her move: Your turn, and the chime', await chimes() === 2 && /Your turn/.test(await toasts()), await toasts());
  await ev(g => cgReload(g), G7); await settle(200);
  ok('  fetched again: no second chime', await chimes() === 2);
  await ev(() => cgShut()); await clearToasts();
  await ev(() => gmTurnLook()); await settle(200);
  ok('  out of the game: the look doesn’t chime for it again', await chimes() === 2 && !/Your turn/.test(await toasts()));
  ok('a game on your own never chimes', await ev(() => gmBell({ id: 99999, turn_no: 1 })) === false && await chimes() === 2);
  ok('the games help says so', await ev(() => { openHelp('games'); const t = $('helpBody').textContent.replace(/\s+/g, ' ');
    $('help').classList.add('hidden'); lockBackground(); return /Your turn: when a game comes round to you while the app is open, on any screen, it plays a short chime/.test(t); }));
  await ev(() => { GM_TURN_SEEN = null; });

  console.log('\nML493: Backgammon’s Play again, sideways with the game');
  const won = { v: 1, level: 'easy', status: 'ended', turn: 0, n: 9, started: new Date().toISOString(),
    board: { pts: new Array(24).fill(0).map((x, i) => i === 20 ? -15 : 0), bar: [0, 0], off: [15, 0], dice: null, open: null, cube: 1, owner: null,
      offer: null, cubeon: false, crawford: false, last: null, win: { seat: 0, kind: 1, pts: 1 } } };
  await p.setViewportSize({ width: 390, height: 844 });
  await ev(w => { localStorage.setItem('bgApp:' + ME.id, JSON.stringify(w)); BG_T = null; BG_SEL = null; }, won);
  await ev(() => bgOpen(BG_APP)); await settle(400);
  ok('a game against the app won: the end box, with Play again', await there('#bgStage .bgover #bgAgain'));
  await p.click('#bgAgain'); await settle(300);
  ok('Play again: Easy or Hard comes up on the game’s own screen', await ev(() => $('bgLevel') && $('bgLevel').parentElement === $('bgStage')));
  ok('  so it turns with the game: the stage is turned on a phone held upright', await ev(() => getComputedStyle($('bgStage')).transform !== 'none'
    && getComputedStyle($('bgLevel')).position === 'absolute'));
  ok('  and fits the sideways screen', await ev(() => { const s = $('bgStage').getBoundingClientRect(), l = $('bgLevel').getBoundingClientRect();
    return l.left >= s.left - 1 && l.right <= s.right + 1 && l.top >= s.top - 1 && l.bottom <= s.bottom + 1; }));
  await ev(() => bgPaint()); await settle(100);
  ok('  the game drawn again leaves it there', await ev(() => !!$('bgLevel') && $('bgLevel').parentElement === $('bgStage')));
  await p.click('#bglCancel'); await settle(200);
  ok('  Cancel: back to the end box', !(await there('#bgLevel')) && await there('#bgStage .bgover'));
  await ev(() => { bgPickPlayer(); }); await settle(200);
  ok('Who is playing with you (Play again with someone): on the stage too, fitting its height', await ev(() => {
    const w = $('bgWho'); if (!w || w.parentElement !== $('bgStage')) return false;
    return w.querySelector('.inner').offsetHeight <= $('bgStage').offsetHeight + 1; }));
  await ev(() => $('bgwCancel').click()); await settle(100);
  ok('the questions every game shares go there too while Backgammon is open', await ev(() => gmPopHost() === $('bgStage')));
  await p.click('#bgAgain'); await settle(300);
  await p.click('[data-bglevel="easy"]'); await settle(500);
  ok('Easy: a new game, straight on, sideways', await ev(() => !$('bgLevel') && bgAppLoad().status === 'playing' && !$('bgPlay').classList.contains('hidden')));
  await ev(() => bgBackToList()); await settle(300);
  ok('from the Games list: the page, so a first game starts upright', await ev(() => gmPopHost() === document.body));
  await ev(() => { bgAppStart(true); }); await settle(200);
  ok('  Easy or Hard there is on the page, not the game', await ev(() => !!$('bgLevel') && $('bgLevel').parentElement === document.body));
  await ev(() => $('bglCancel').click()); await settle(100);
  await ev(() => localStorage.removeItem('bgApp:' + ME.id));

  console.log('\nThe version');
  const fs = require('fs');
  const ver = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf8'));
  const V = ver.history.find(h => h.version === '2026.12.07.1');
  ok('2026.12.07.1 is in version.json, and the page is the newest', !!V && await ev(() => APP_VERSION) === ver.version && ver.history[0].version === ver.version);
  ok('  its lines are each 11 to 159 characters', !!V && V.changes.length >= 3
    && V.changes.every(c => c.length > 10 && c.length < 160), JSON.stringify(V && V.changes.map(c => c.length)));

  console.log('\nErrors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
