// 31 Dec 2026 (version 2026.12.31.1). Games: score sheets on their own page and a
// drop-down of players (ML562); a new person's tiles (ML563); Lists ticked in place
// (ML564); the moon and a wider map (ML565); books others can look at (ML566).
// Step 87 itself is step87.test.js. The people are pretend ones.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /time zone map|ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;
const PLACES = {
  'auckland': { lat: '-36.8485', lon: '174.7633', address: { country_code: 'nz' }, display_name: 'Auckland, Auckland, New Zealand' },
  'rose garden': { lat: '48.80', lon: '2.10', address: { country_code: 'fr' }, display_name: 'Rose Garden, Versailles, France' },
  '1 harbour street, auckland': { lat: '-36.8440', lon: '174.7660', address: { country_code: 'nz' }, display_name: 'Harbour Street, Auckland Central, Auckland' },
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 364, height: 715 }, timezoneId: 'Europe/London' });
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
  const top = () => ev(() => SHEET_STACK[SHEET_STACK.length - 1]);
  p.setDefaultTimeout(5000);
  // As many people as Barry has.
  await ev(() => { lkReload = async () => true; GAMES = []; GAME_PLAYERS = [];
    for (let i = 1; i <= 10; i++) USERS.push({ id: 'u' + i, display_name: 'Pretend Person ' + i, email: 'p' + i + '@example.test' });
    window.__rpc = (n, x) => { window.__last = [n, x];
      if (n === 'new_sheet' || n === 'new_crowns') { GAMES.unshift({ id: 4001, kind: x.game || 'fivecrowns', status: 'playing', turn: 0, turn_no: 1, created_by: 'me',
          created_at: '2026-12-29T09:00:00Z', board: { players: x.players, rounds: [], place: x.place || '', notes: '' } });
        x.players.filter(q => q.id).forEach((q, i) => GAME_PLAYERS.push({ game_id: 4001, user_id: q.id, seat: i, sheet: {}, done_turn: 0 }));
        return { data: 4001, error: null }; }
      if (n === 'open_books') return { data: window.__open || [], error: null };
      if (n === 'set_start_tiles') return window.__noStep ? { data: null, error: { code: 'PGRST202', message: 'schema cache' } } : { data: null, error: null };
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n + ' in the schema cache' } }; };
    showSheet('games'); renderGames(); });
  await settle();
  // Wholly on the screen, and nothing else drawn over it.
  const clear = sel => ev(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight + 0.5 || r.height < 20) return false;
    const h = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return h === e || e.contains(h); }, sel);

  console.log('\nGames: score sheets on their own page, Going on first (ML562)');
  ok('Score sheets is the first thing on Games', await ev(() => $('gamesBody').firstElementChild.id) === 'gmSheetsGo');
  ok('  and Games has just the four games', await ev(() => [...document.querySelectorAll('#gamesBody h2')].map(x => x.textContent).join()) === 'Loxx,Pounds,Cargo,Backgammon');
  await shot('d-games'); await p.click('#gmSheetsGo'); await settle();
  ok('it opens a page with the four score sheets', await top() === 'gmSheets'
    && await ev(() => [...document.querySelectorAll('#gmSheetsBody h2')].map(x => x.textContent).join()) === 'Five Crowns,Phase 10,Six Handed Rummy,Rummy Sevens');
  await shot('d-sheets');
  await p.click('#gmSheetsBody #sr6Res'); await settle();
  ok('  Results opens over it, and Back returns to it', await top() === 'gmRes' && (await p.click('#gmResBack'), await settle(), !await ev(() => $('gmSheets').classList.contains('hidden')) && await ev(() => $('gmRes').classList.contains('hidden'))));

  console.log('\nWho is playing');
  await p.click('[data-fcnew="sixrummy"]'); await settle();
  await shot('d-who');
  ok('everyone is in a drop-down', await ev(() => $('fcUsers').tagName === 'SELECT' && $('fcUsers').options.length === USERS.filter(u => u.id !== 'me').length + 1));
  ok('  with Cancel, Start and Where all on show', await clear('#fcwCancel') && await clear('#fcwGo') && await clear('#fcPlace'));
  await p.selectOption('#fcUsers', 'sandra'); await settle(100);
  ok('choosing one adds them, and takes them out of the drop-down', /2 Sam/.test(await text('#fcList')) && await ev(() => ![...$('fcUsers').options].some(o => o.value === 'sandra') && $('fcUsers').value === ''), await text('#fcList'));
  for (let i = 1; i <= 8; i++) { await p.selectOption('#fcUsers', 'u' + i); }
  await settle(100); await clearToasts();
  ok('with all ten in, Cancel and Start are still on show', await clear('#fcwCancel') && await clear('#fcwGo'));
  await p.selectOption('#fcUsers', 'u9'); await settle(100);
  ok('  an eleventh is refused', /up to 10 players/.test(await toasts()) && await ev(() => document.querySelectorAll('#fcList .fcp').length) === 10);
  // The keyboard up: the space is half the height.
  await p.setViewportSize({ width: 364, height: 390 }); await ev(() => { document.documentElement.style.setProperty('--vh', '390px'); $('fcPlace').focus(); $('fcPlace').scrollIntoView({ block: 'nearest' }); }); await settle();
  await shot('d-where');
  ok('typing in Where with the keyboard up: the box and the buttons do not overlap', await clear('#fcPlace') && await clear('#fcwGo')
    && await ev(() => $('fcPlace').getBoundingClientRect().bottom <= $('fcwGo').getBoundingClientRect().top), await ev(() => [$('fcPlace').getBoundingClientRect().bottom, $('fcwGo').getBoundingClientRect().top].join()));
  await p.setViewportSize({ width: 364, height: 715 }); await ev(() => document.documentElement.style.removeProperty('--vh'));
  for (let i = 0; i < 8; i++) await ev(() => document.querySelector('#fcList [data-fcx="2"]').click());
  await p.fill('#fcPlace', 'On the boat'); await p.click('#fcwGo'); await settle();
  ok('Start starts it, with who and where', await ev(() => JSON.stringify([window.__last[1].players.map(x => x.id), window.__last[1].place])) === '[["me","sandra"],"On the boat"]', await ev(() => JSON.stringify(window.__last)));
  await p.click('#fcBack'); await settle();
  ok('  Back returns to Score sheets, with it under Going on', await ev(() => !$('gmSheets').classList.contains('hidden') && !!document.querySelector('#gmSheetsBody [data-lkgame="4001"]')));
  await p.click('#gmSheetsBack'); await settle();
  ok('Games shows it under Going on too, above the games', await top() !== 'gmSheets' && await ev(() => { const g = document.querySelector('#gamesBody [data-lkgame="4001"]'), n = $('lkNew');
    return !!g && !!(g.compareDocumentPosition(n) & 4) && g.getBoundingClientRect().bottom < innerHeight; }));
  await shot('d-going');
  await ev(() => { bgNewGame(); }); await settle();
  ok('Backgammon with someone: a drop-down and Next, all on show', await ev(() => $('bgwWho').tagName === 'SELECT') && await clear('#bgwCancel') && await clear('#bgwGo'));
  await clearToasts(); await p.click('#bgwGo'); await settle(100);
  ok('  nobody chosen: it says so', /Choose who/.test(await toasts()) && await there('#bgWho'));
  await p.click('#bgwCancel'); await settle();

  console.log('\nLists: ticked where it is (ML564)');
  await ev(() => { CHK_LISTS = [{ id: 1, name: 'Packing', owner_id: 'me' }]; CHK_SHARES = []; CHK_WHY = ''; CHK_LOADED = true; chkLoad = async () => true;
    CHK_ITEMS = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, list_id: 1, text: 'Thing ' + (i + 1), sort_order: (i + 1) * 10, done: false, created_by: 'me' }));
    chkOpen(1); $('chkListBody').scrollTop = 400; });
  await settle();
  const order = () => ev(() => [...document.querySelectorAll('#chkTodo .chkit .t')].map(x => x.textContent).join());
  const was = await order(), y = await ev(() => $('chkListBody').scrollTop);
  await ev(() => document.querySelector('[data-chktick="12"]').click()); await settle();
  ok('nothing moves', await order() === was && await ev(() => $('chkListBody').scrollTop) === y);
  ok('  its button is filled in, and the words are as they were', await ev(() => { const b = document.querySelector('[data-chktick="12"]'), o = document.querySelector('[data-chktick="13"]'), t = b.closest('.chkit').querySelector('.t');
    return b.classList.contains('on') && b.getAttribute('aria-pressed') === 'true' && getComputedStyle(b).backgroundColor !== getComputedStyle(o).backgroundColor && !/line-through/.test(getComputedStyle(t).textDecoration); }));
  await shot('d-list');
  await ev(() => document.querySelector('[data-chktick="12"]').click()); await settle();
  ok('  tapped again, it is unticked in the same place', await order() === was && await ev(() => !document.querySelector('#chkTodo .tick.on') && !$('chkUntick')));

  console.log('\nTime zones (ML565)');
  // The sun and moon are in the same place at an eclipse of the sun, and opposite at one of the moon.
  const gap = iso => ev(t => { const ms = Date.parse(t), m = clkMoon(ms), s = clkSun(ms); return { d: Math.hypot(m.lat - s.lat, m.lng - s.lng), age: m.age }; }, iso);
  let g = await gap('2026-08-12T17:46:00Z');
  ok('the moon is over the sun at the eclipse of 12 August 2026', g.d < 2 && (g.age < 2 || g.age > 358), JSON.stringify(g));
  g = await gap('2027-08-02T10:07:00Z');
  ok('  and at the one of 2 August 2027', g.d < 1.5 && (g.age < 2 || g.age > 358), JSON.stringify(g));
  g = await gap('2025-09-07T18:12:00Z');
  ok('  and full at the eclipse of the moon of 7 September 2025', Math.abs(g.age - 180) < 2, JSON.stringify(g));
  ok('it always has somewhere to be drawn', await ev(() => { for (let i = 0; i < 800; i++) { const m = clkMoon(Date.UTC(2026, 0, 1) + i * 40000000); if (!(Math.abs(m.lat) < 29 && Math.abs(m.lng) <= 180 && clkPhase(m.age))) return false; } return true; }));
  await ev(() => openClocks()); await settle();
  ok('the map goes from edge to edge', await ev(() => { const r = $('clkMap').getBoundingClientRect(); return r.left <= 0.5 && r.right >= innerWidth - 0.5 && $('clkBody').scrollWidth <= $('clkBody').clientWidth; }));
  ok('  and the words say what the moon is today', /the moon is drawn where it is overhead \(today: [^)]+\)/.test(await text('.clkmapcard .coords')), await text('.clkmapcard .coords'));

  console.log('\nBooks others can look at (ML566)');
  await ev(() => { window.__rows.books = [{ id: 1, created_by: 'me', title: 'Mine', status: 'reading', photos: [], links: [], shared_with: [], notes: 'My own note', everyone: false },
      { id: 2, created_by: 'me', title: 'Mine too', status: 'read', stars: 5, photos: [], links: [], shared_with: [], everyone: false }];
    window.__open = [{ id: 50, created_by: 'sandra', title: 'Hers', author: 'A Writer', status: 'reading', stars: null, cover: null },
      { id: 51, created_by: 'sandra', title: 'Hers, finished', status: 'read', stars: 4, cover: null, finished_on: '2026-12-01' }];
    BK_LIST = 'reading'; return openBooks(); });
  await settle();
  ok('yours first, then what the others are reading, under their name', /Mine .*What the others are reading.*Sam’s 1.*Hers/i.test(await text('#bkList')) && !/finished/.test(await text('#bkList')), await text('#bkList'));
  await shot('d-books');
  await p.click('#bkTheirs [data-trvgrp]'); await settle(100);
  ok('  tap the name to fold them away, and again', !(await there('[data-bk="50"]')) && (await p.click('#bkTheirs [data-trvgrp]'), await there('[data-bk="50"]')));
  await p.click('[data-bklist="read"]'); await settle(100);
  ok('  the read ones show their stars', /Hers, finished ★★★★☆/.test(await text('#bkTheirs')), await text('#bkTheirs'));
  await p.click('[data-bk="51"]'); await settle();
  ok('tap one: only to look at', await text('#bkViewTitle') === 'Hers, finished' && /Sam lets everyone look at this book/.test(await text('#bkView'))
    && !(await there('#bkEditBtn')) && !(await there('#bkSend')) && !(await there('#bkRevSave')), await text('#bkView'));
  await p.click('#bkBack'); await settle();
  await ev(() => { $('bkEye').open = true; }); await clearW(); await p.click('#bkEyeOn'); await settle();
  ok('Show all my books: asks first, then opens them', /Let everyone who signs in look at all your books/.test(asked[asked.length - 1]) && await ev(() => BOOKS.every(b => b.everyone))
    && (await writes()).some(w => w.table === 'books' && JSON.stringify(w).includes('"everyone":true')), JSON.stringify(await writes()));
  ok('  and says so, with a way to hide them', /The others can look at all your books/.test(await text('#bkEye')) && await there('#bkEyeOff') && !(await there('#bkEyeOn')));
  await ev(() => openBookEd(null)); await settle();
  ok('a new book is then open too, unless unticked', await ev(() => document.querySelector('#bkForm [name="everyone"]').checked));
  await ev(() => { BK_EDIT = null; $('bookEd').classList.add('hidden'); window.__rpc = null; return loadBooks().then(renderBooks); }); await settle();
  ok('before step 87: just your own books, and nothing about sharing', !(await there('#bkEye')) && !(await there('#bkTheirs')) && await ev(() => BOOKS.length === 2 && !BK_WHY));

  console.log('\nTiles a new person starts with (ML563)');
  const tiles = (home, start) => ev(([h, s]) => { MY_PROFILE = { ...MY_PROFILE, home_tiles: h }; START_TILES = s; loadTiles(); renderHome(); return TILES.map(t => t.dest); }, [home, start]);
  ok('before step 87, someone new gets every tile, as always', (await tiles(null, null)).length === await ev(() => TILE_DEFAULTS.length));
  ok('after it: just the few', (await tiles(null, [])).join() === 'contacts,log,diary,shop,lists,chats,settings');
  ok('  or the ones chosen, in the usual order, always with Settings', (await tiles(null, ['games', 'contacts', 'nonsense'])).join() === 'contacts,games,settings');
  ok('someone already using the app keeps every tile', (await tiles({ tiles: [] }, ['contacts'])).length === await ev(() => TILE_DEFAULTS.length)
    && !(await there('#tileMore')));
  await tiles(null, []); await ev(() => { document.querySelectorAll('.sheet').forEach(s => s.classList.add('hidden')); $('home').classList.remove('hidden'); }); await settle(); await clearW(); await shot('d-new');
  await p.click('#tileMore'); await settle(100); await p.click('[data-add="travel"]'); await settle();
  const blob = (await writes()).filter(w => w.table === 'profiles').map(w => w.patch || w.row || w.data || w).pop();
  ok('+ Add more tiles adds one, and saves it', await ev(() => TILES[TILES.length - 1].dest === 'travel') && /"dest":"travel"/.test(JSON.stringify(blob)), JSON.stringify(blob).slice(0, 200));
  ok('  and the next time they open the app it is the same few, plus that one', await ev(() => { loadTiles(); return TILES.map(t => t.dest).join(); }) === 'contacts,log,diary,shop,lists,chats,settings,travel');
  await p.click('#tileMoreX'); await settle(100);
  ok('  × puts the button away for good', !(await there('#tileMore')) && await ev(() => { loadTiles(); renderHome(); return !$('tileMore'); }));
  await ev(() => { OWNERS = ['me']; START_TILES = []; openSettings(); }); await settle();
  await ev(() => { let e = $('startTiles'); while (e) { if (e.tagName === 'DETAILS') e.open = true; e = e.parentElement; } $('startTiles').scrollIntoView(); }); await settle(100); await shot('d-settings');
  ok('Settings, for an owner: a tick for each tile', await ev(() => $('startTiles').querySelectorAll('input').length === Object.keys(TILE_DEST).length && $('startTiles').querySelectorAll('input:checked').length === 7));
  await ev(() => { $('startTiles').querySelector('[value="games"]').click(); $('startTilesSave').click(); }); await settle();
  ok('  saved for new people', await ev(() => window.__writes.some(w => w.op === 'rpc' && w.name === 'set_start_tiles' && w.args.tiles.includes('games') && w.args.tiles.includes('settings'))));
  ok('  and not there for anyone else', await ev(() => { OWNERS = ['sandra']; const h = startTilesHtml(); OWNERS = ['me']; return h === ''; }));

  console.log('\nNo errors on the way');
  ok('none', !errors.length, errors.slice(0, 4).join(' || '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
