// 4 Dec 2026 (version 2026.12.04.1), Barry's three requests that day:
//   ML479  Every screen a tile opens says what it is for, in a note under its
//          bar: How this screen works opens its help, Park folds it to one
//          line, Hide for good takes it away (Settings > Home screen brings
//          them back, or turns them all off). Kept with the home screen's
//          settings, so it follows you onto every phone.
//   ML480  The Daily Log's main photo as a slideshow when the day has more
//          than one: it starts by itself and moves on every few seconds.
//   ML481  Nudge, on a game waiting for somebody else: WhatsApp or Messages
//          opens with a note that it is their turn, for you to send.
// lkfake.js stands in for the games' functions.
const { chromium } = require('playwright');
const path = require('path');
const { answerLkAsks } = require('./lkask');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Failed to load resource|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|cargo-words\.txt/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com/, r => r.abort());
  // Real pictures for the Daily Log's photos, so they have a size to tap.
  const pic = require('fs').readFileSync(path.join(__dirname, 'fit.png'));
  await p.route(/signed\.test\/log\//, r => r.fulfill({ status: 200, contentType: 'image/png', body: pic }));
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
  const saved = () => ev(() => { const w = window.__writes.filter(x => x.op === 'update' && x.table === 'profiles' && x.patch && x.patch.home_tiles).pop();
    return w ? w.patch.home_tiles.intro : null; });
  const help = re => ev(r => new RegExp(r).test($('helpBody').innerHTML), re);
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); window.__lkFake(); });

  // ---------------------------------------------------------------
  console.log('\nWhat each screen is for (ML479)');
  const boxes = await ev(() => SCR_INTRO_AT.map(([k, h, t]) => { const host = $(h), x = host && host.querySelector(':scope > .scrintro');
    const before = x && x.previousElementSibling;
    return { k, x: !!x, under: !!before && (h === 'app' ? before.id === 'topbar' : before.classList.contains('sheetbar')),
      said: !!x && x.querySelector('p').textContent === t, key: x && x.dataset.intro }; }));
  ok('a note on each of the 27 screens a tile opens, straight under its bar, saying what it is for (Lists, the 24th, came on 4 Dec 2026; Travel, the 25th, on 7 Dec; Time zones, the 26th, on 10 Dec; Exercise, the 27th, on 28 Dec)', boxes.length === 27
    && boxes.every(x => x.x && x.under && x.said && x.key === x.k), JSON.stringify(boxes.filter(x => !(x.x && x.under && x.said))));
  ok('  every tile that opens a screen has one (Multi Select, Menu and Alarm do not open screens)', await ev(() =>
    Object.keys(TILE_DEST).filter(k => !['pick', 'menu', 'alarm'].includes(k)).every(k => SCR_INTRO_AT.some(x => x[0] === k))));
  ok('  each opens its own part of the help', await ev(() => SCR_INTRO_AT.every(([k]) => !!HELP_AT[k === 'offers' ? 'sharing' : k])));
  ok('Barry\'s own words on Daily Log and URL Links', await ev(() => SCR_INTRO_AT.find(x => x[0] === 'log')[2]
    === 'Record your daily activities, your overnight location, highlight images from the day, visited attractions, medication etc.'
    && /^An area to store links to your favourite websites/.test(SCR_INTRO_AT.find(x => x[0] === 'links')[2])));
  ok('  each one short: one or two sentences', await ev(() => SCR_INTRO_AT.every(x => x[2].length > 40 && x[2].length < 170)));
  ok('Contacts: the note under the search, above the count', await ev(() => {
    const x = $('app').querySelector(':scope > .scrintro'); return !!x && x.nextElementSibling === $('count') && x.getBoundingClientRect().height > 40; }));
  ok('  three buttons: How this screen works, Park, Hide for good', await ev(() =>
    [...$('app').querySelectorAll('.scrintro .sibtns button')].map(x => x.textContent).join('|') === 'How this screen works|Park|Hide for good'));

  await ev(() => openLinks()); await settle(400);
  ok('URL Links opens with its note showing', await top() === 'links' && await ev(() => {
    const x = $('links').querySelector('.scrintro'), r = x.getBoundingClientRect(); return r.height > 40 && r.top >= $('links').querySelector('.sheetbar').getBoundingClientRect().bottom - 1; }));
  ok('  the list still has room underneath', await ev(() => $('linksBody').getBoundingClientRect().height > 500));
  await p.click('#links [data-sihow]'); await settle(400);
  ok('How this screen works opens the help at URL Links', await top() === 'help' && await ev(() => {
    const h = document.getElementById('h-urllinks'), body = $('helpBody'); const r = h.getBoundingClientRect(), b = body.getBoundingClientRect();
    return r.top >= b.top - 2 && r.top < b.top + 140; }));
  await ev(() => { $('help').classList.add('hidden'); lockBackground(); }); await settle(200);

  await ev(() => { window.__writes.length = 0; });
  await p.click('#links [data-sipark]'); await settle(300);
  ok('Park folds it down to one line', await ev(() => { const x = $('links').querySelector('.scrintro');
    return x.classList.contains('parked') && !x.querySelector('p') && x.getBoundingClientRect().height < 36
      && /What this screen is for/.test(x.textContent); }));
  ok('  and is saved with the home screen\'s settings', JSON.stringify(await saved()) === JSON.stringify({ hide: [], park: ['links'], off: false }), JSON.stringify(await saved()));
  ok('  only that screen: Games still has its note open', await ev(() => !$('games').querySelector('.scrintro').classList.contains('parked')));
  await p.click('#links [data-siopen]'); await settle(300);
  ok('a tap on the line opens it again, and that is saved', await ev(() => !!$('links').querySelector('.scrintro p'))
    && JSON.stringify(await saved()) === JSON.stringify({ hide: [], park: [], off: false }));
  await clearToasts();
  await p.click('#links [data-sigone]'); await settle(300);
  ok('Hide for good takes it away, and says where to bring it back', !(await there('#links .scrintro'))
    && /Hidden for good\. Settings › Home screen brings it back/.test(await toasts()), await toasts());
  ok('  saved as hidden', JSON.stringify(await saved()) === JSON.stringify({ hide: ['links'], park: [], off: false }));
  await ev(() => { $('links').classList.add('hidden'); lockBackground(); });

  console.log('\nSettings > Home screen');
  await ev(() => $('games').querySelector('[data-sipark]').click()); await settle(300);
  await ev(() => openSettings()); await settle(300);
  await ev(() => { const h = [...document.querySelectorAll('#setBody summary, #setBody [data-setcard], #setBody h3')].find(x => /Home screen/.test(x.textContent));
    const d = h && h.closest('details'); if (d) d.open = true; });
  await settle(200);
  ok('a tick for the notes, and a button to bring back the two hidden or parked', await ev(() => $('introOn').checked)
    && /Bring back the 2 you hid or parked/.test(await text('#introBack')), await text('#introBack'));
  await ev(() => { window.__writes.length = 0; });
  await ev(() => $('introBack').click()); await settle(300);
  ok('  which brings them all back', await there('#links .scrintro') && await ev(() => !$('games').querySelector('.scrintro').classList.contains('parked'))
    && JSON.stringify(await saved()) === JSON.stringify({ hide: [], park: [], off: false }) && !(await there('#introBack')));
  await ev(() => { const x = $('introOn'); x.checked = false; x.dispatchEvent(new Event('change')); }); await settle(300);
  ok('unticking it takes the notes off every screen, Contacts too', await ev(() => !document.querySelector('.scrintro'))
    && (await saved()).off === true);
  await ev(() => { const x = $('introOn'); x.checked = true; x.dispatchEvent(new Event('change')); }); await settle(300);
  ok('  ticking it puts them back', await ev(() => document.querySelectorAll('.scrintro').length === 27) && (await saved()).off === false);
  await ev(() => { $('settings').classList.add('hidden'); lockBackground(); });

  console.log('\nThe same on every phone');
  await ev(() => { MY_PROFILE = { ...MY_PROFILE, home_tiles: { ...(MY_PROFILE.home_tiles || {}), intro: { hide: ['log', 'nonsense'], park: ['games'], off: false } } }; loadTiles(); });
  ok('another phone loading the settings: Daily Log has none, Games is parked, the rest open', await ev(() =>
    !$('log').querySelector('.scrintro') && $('games').querySelector('.scrintro').classList.contains('parked')
    && !$('shop').querySelector('.scrintro').classList.contains('parked')));
  await ev(() => { MY_PROFILE = { ...MY_PROFILE, home_tiles: { ...(MY_PROFILE.home_tiles || {}), intro: 'rubbish' } }; loadTiles(); });
  ok('  settings it cannot read leave every note showing', await ev(() => document.querySelectorAll('.scrintro:not(.parked)').length === 27));
  await ev(() => { MY_PROFILE = { ...MY_PROFILE, home_tiles: { ...(MY_PROFILE.home_tiles || {}), intro: undefined } }; loadTiles(); });

  console.log('\nOn small and big phones');
  await ev(() => openLinks()); await settle(300);
  for (const w of [320, 360, 390, 412]) {
    await p.setViewportSize({ width: w, height: 760 }); await settle(150);
    const m = await ev(() => { const x = $('links').querySelector('.scrintro'), r = x.getBoundingClientRect();
      const bs = [...x.querySelectorAll('.sibtns button')].map(b => b.getBoundingClientRect());
      return { inside: bs.every(q => q.left >= r.left && q.right <= r.right + 0.5), rows: new Set(bs.map(q => Math.round(q.top))).size,
        h: Math.round(r.height), over: x.scrollWidth > x.clientWidth + 1, page: document.documentElement.scrollWidth <= window.innerWidth }; });
    ok(`  ${w} wide: the buttons inside the note, ${w >= 360 ? 'on one row' : 'wrapping neatly'}, nothing off the side`,
      m.inside && !m.over && m.page && (w >= 360 ? m.rows === 1 : m.rows <= 2) && m.h < (w >= 360 ? 135 : 170), JSON.stringify(m));
  }
  await p.setViewportSize({ width: 390, height: 844 }); await settle(150);
  await ev(() => { $('links').classList.add('hidden'); lockBackground(); });

  // ---------------------------------------------------------------
  console.log('\nThe Daily Log\'s main photo (ML480)');
  const day = (photos) => ev(async ph => {
    const today = isoDay(new Date());
    window.__rows.log_days = [{ id: 1, created_by: 'me', on_date: today, diary_notes: 'A day', boat_address: 'Little Venice', photos: ph }];
    await loadLog(); LOG_DATE = today; LOG_HERO = { date: null, i: 0, t: null }; await openLog();
  }, photos);
  await day([{ path: 'log/me/a.jpg' }]); await settle(500);
  ok('one photo: the big one at the top of Where, as before, with no dots', await there('#logBody .hero img[data-big="log/me/a.jpg"]')
    && !(await there('#logHero')) && !(await there('.herodots')));
  await day([{ path: 'log/me/a.jpg' }, { path: 'log/me/b.jpg' }, { path: 'log/me/c.jpg' }]); await settle(500);
  const show = () => ev(() => { const h = $('logHero'); if (!h) return null;
    return { on: [...h.querySelectorAll('img')].findIndex(x => x.classList.contains('on')), n: h.querySelectorAll('img').length,
      dot: [...h.querySelectorAll('.herodots i')].findIndex(x => x.classList.contains('on')), dots: h.querySelectorAll('.herodots i').length,
      ticking: !!LOG_HERO.t }; });
  let s = await show();
  ok('three photos: a slideshow at the top of Where, starting on the main one, three dots', s && s.n === 3 && s.on === 0 && s.dots === 3 && s.dot === 0
    && s.ticking && await ev(() => !!$('logHero').closest('.card')), JSON.stringify(s));
  ok('  every few seconds, by itself', await ev(() => LOG_HERO_MS >= 3000 && LOG_HERO_MS <= 6000));
  await settle(4300);
  s = await show();
  ok('  it has moved on to the second, and the dot with it', s && s.on === 1 && s.dot === 1, JSON.stringify(s));
  ok('  only the one showing can be tapped', await ev(() => [...$('logHero').querySelectorAll('img')].map(x => getComputedStyle(x).pointerEvents).join() === 'none,auto,none'));
  await p.click('#logHero img.on'); await settle(200);
  ok('a tap opens the one showing, full size', await ev(() => { const l = document.querySelector('.lightbox img'); return !!l && /b\.jpg$/.test(l.src); }));
  await ev(() => document.querySelectorAll('.lightbox').forEach(x => x.remove()));
  await ev(() => renderLog()); await settle(200);
  s = await show();
  ok('a redraw of the same day carries on from the photo it was on', s && s.on === 1 && s.ticking, JSON.stringify(s));
  await ev(() => { $('log').classList.add('hidden'); lockBackground(); }); await settle(4300);
  ok('put away, it stops', await ev(() => LOG_HERO.t === null));
  await day([{ path: 'log/me/a.jpg' }, { path: 'log/me/b.jpg' }]); await settle(300);
  await ev(() => { LOG_DATE = '2020-01-01'; renderLog(); }); await settle(200);
  ok('another day with no photos: no slideshow', !(await there('#logHero')) && await ev(() => LOG_HERO.t === null));
  await ev(() => { $('log').classList.add('hidden'); lockBackground(); });

  // ---------------------------------------------------------------
  console.log('\nNudge (ML481)');
  await ev(async () => {
    window.__rows.games = []; window.__rows.game_players = [];
    window.__rows.profiles.find(x => x.id === 'sandra').phone = '07700 900123';
    window.__rows.profiles.find(x => x.id === 'other').phone = '';
    const at = '2026-12-01T10:00:00Z';
    const add = (id, kind, seats, turn = 0, extra = {}) => {
      window.__rows.games.push({ id, kind, created_by: 'me', created_at: at, status: 'playing', turn, turn_no: 3, closed: {}, dice: { real: false }, ...extra });
      seats.forEach((u, i) => window.__rows.game_players.push({ game_id: id, user_id: u, seat: i, sheet: {}, done_turn: 2 }));
    };
    add(931, 'pounds', ['sandra', 'me']);          // her turn
    add(932, 'pounds', ['sandra', 'me'], 1);       // mine
    add(933, 'pounds', ['me']);                    // on my own
    add(934, 'cargo', ['sandra', 'me']);
    add(935, 'backgammon', ['sandra', 'me']);
    add(936, 'lockkeeper', ['sandra', 'me']);      // her roll, the phone's dice not rolled
    add(937, 'lockkeeper', ['me', 'sandra', 'other'], 0, { dice: { real: false, at: 3, v: [3, 4, 1, 2, 5, 6] } });
    await loadAll(); await lkReload(); GM_OPEN.clear();
  });
  const waits = await ev(() => Object.fromEntries([931, 932, 933, 934, 935, 936].map(id => [id, gmWaitingOn(lkGame(id)).join()])));
  ok('who each game is waiting for: hers, not mine, not on my own', waits[931] === 'sandra' && waits[932] === '' && waits[933] === ''
    && waits[934] === 'sandra' && waits[935] === 'sandra' && waits[936] === 'sandra', JSON.stringify(waits));
  const lx = await ev(() => { const g = lkGame(937), me = lkMe(937); const a = gmWaitingOn(g).join();
    me.done_turn = g.turn_no; const b = gmWaitingOn(g).join(); lkPlayers(937).find(x => x.user_id === 'sandra').done_turn = g.turn_no;
    const c = gmWaitingOn(g).join(); me.done_turn = 2; lkPlayers(937).find(x => x.user_id === 'sandra').done_turn = 2; return [a, b, c]; });
  ok('Loxx, my roll: nobody until I tap Done, then whoever has not', lx[0] === '' && lx[1] === 'sandra,other' && lx[2] === 'other', JSON.stringify(lx));
  ok('  a finished game is waiting for nobody', await ev(() => { const g = { ...lkGame(931), status: 'ended' }; return gmWaitingOn(g).length === 0; }));

  await ev(() => openGames()); await settle(400);
  const rows = await ev(() => [...document.querySelectorAll('#gamesBody [data-lkgame]')].map(x => x.dataset.lkgame + (x.parentElement.classList.contains('gmnrow')
    && x.parentElement.querySelector('[data-gmnudge]') ? '+' : '')).sort().join());
  ok('Games › Going on: Nudge beside each game waiting for someone else, and not beside yours', rows === '931+,932,933,934+,935+,936+,937', rows);
  ok('  the row still opens the game, with Nudge beside it on the same line', await ev(() => {
    const n = document.querySelector('#gamesBody [data-gmnudge="931"]'), r = n.previousElementSibling;
    const a = n.getBoundingClientRect(), c = r.getBoundingClientRect(); return r.dataset.lkgame === '931' && a.left >= c.right - 1 && a.top >= c.top && a.bottom <= c.bottom + 1
      && n.textContent === 'Nudge' && /Nudge Sandra/.test(n.getAttribute('aria-label')); }));
  for (const w of [320, 412]) {
    await p.setViewportSize({ width: w, height: 760 }); await settle(150);
    ok(`  ${w} wide: the rows fit, Nudge inside the card`, await ev(() => [...document.querySelectorAll('#gamesBody .gmnrow')].every(r => {
      const n = r.querySelector('.gmnudge').getBoundingClientRect(), c = r.closest('.card').getBoundingClientRect();
      return n.right <= c.right && r.scrollWidth <= r.clientWidth + 1 && n.width > 50; })));
  }
  await p.setViewportSize({ width: 390, height: 844 }); await settle(150);

  await p.click('#gamesBody [data-gmnudge="931"]'); await settle(200);
  const links = await ev(() => [...document.querySelectorAll('.gmnudgebox [data-gmnway]')].map(a => ({ t: a.textContent, h: a.getAttribute('href'), tg: a.getAttribute('target') })));
  ok('Nudge asks WhatsApp or Text, with the note written for you', await there('.gmnudgebox.gmnfixed') && /Nudge Sandra/.test(await text('.gmnudgebox'))
    && links.length === 2 && links[0].t === 'WhatsApp' && links[1].t === 'Text', JSON.stringify(links));
  ok('  WhatsApp to her number, the UK way, saying it is her turn in Pounds, with the app\'s link', links[0]
    && links[0].h === 'https://wa.me/447700900123?text=' + encodeURIComponent('Hi Sandra, it’s your turn in Pounds. https://shared-contacts.github.io/Contacts/')
    && links[0].tg === '_blank', links[0] && links[0].h);
  ok('  Text to the same number', links[1] && /^sms:07700900123\?body=Hi%20Sandra%2C%20it%E2%80%99s%20your%20turn%20in%20Pounds/.test(links[1].h), links[1] && links[1].h);
  ok('  nothing is sent by the app itself', await ev(() => !window.__writes.some(w => w.op === 'insert' || w.op === 'invoke' || (w.op === 'rpc' && /nudge/i.test(w.name)))));
  await p.click('.gmnudgebox [data-gmnshut]'); await settle(150);
  ok('Cancel puts it away', !(await there('.gmnudgebox')));
  await p.click('#gamesBody [data-gmnudge="931"]'); await settle(150);
  await ev(() => { document.querySelector('.gmnudgebox [data-gmnway="whatsapp"]').addEventListener('click', e => e.preventDefault(), { once: true }); });
  await p.click('.gmnudgebox [data-gmnway="whatsapp"]'); await settle(250);
  ok('choosing WhatsApp puts it away too', !(await there('.gmnudgebox')));
  ok('  and the game was not opened by the tap', await top() === 'games');

  await ev(() => { lkGame(931).turn_no = lkGame(931).turn_no; window.__rows.profiles.find(x => x.id === 'sandra').phone = ''; });
  await ev(async () => { await loadAll(); });
  await ev(() => { USERS.find(u => u.id === 'sandra').phone = ''; CONTACTS.find(c => c.id === 2).emails = [{ label: 'Home', value: 's@example.com' }];
    CONTACTS.find(c => c.id === 2).phones = [{ label: 'Mobile', value: '07700 900456' }]; renderGames(); });
  await p.click('#gamesBody [data-gmnudge="934"]'); await settle(150);
  ok('no number under People who can sign in: the mobile on her card in Contacts, and the words for Cargo', await ev(() => {
    const a = document.querySelector('.gmnudgebox [data-gmnway="whatsapp"]'); return !!a && /^https:\/\/wa\.me\/447700900456\?text=/.test(a.href)
      && decodeURIComponent(a.href.split('text=')[1]).startsWith('Hi Sandra, it’s your turn in Cargo.'); }));
  await p.click('.gmnudgebox [data-gmnshut]');
  await ev(() => { CONTACTS.find(c => c.id === 2).emails = []; renderGames(); });
  await p.click('#gamesBody [data-gmnudge="934"]'); await settle(150);
  ok('  no number anywhere: it says where to put one in', !(await there('.gmnudgebox [data-gmnway]'))
    && /No phone number for them yet\. Put one in under Settings › The app › People who can sign in/.test(await text('.gmnudgebox')));
  await p.click('.gmnudgebox [data-gmnshut]');
  await ev(() => { USERS.find(u => u.id === 'sandra').phone = '07700 900123'; renderGames(); });

  console.log('\nNudge in the games themselves');
  await ev(() => pdOpen(931)); await settle(400);
  ok('Pounds, her turn: Nudge beside "Sandra\'s turn"', /Sandra’s turn\. Waiting for them to roll\. Nudge/.test(await text('#pdStatus'))
    && await there('#pdStatus [data-gmnudge="931"]'));
  await p.click('#pdStatus [data-gmnudge]'); await settle(150);
  ok('  it opens the same box, over the game', await there('.gmnudgebox.gmnfixed') && await top() === 'pdPlay');
  await p.click('.gmnudgebox [data-gmnshut]');
  await ev(() => { $('pdPlay').classList.add('hidden'); lockBackground(); });
  await ev(() => pdOpen(932)); await settle(400);
  ok('  my turn: no Nudge', !(await there('#pdStatus [data-gmnudge]')), await text('#pdStatus'));
  await ev(() => { $('pdPlay').classList.add('hidden'); lockBackground(); });
  await ev(() => cgOpen(934)); await settle(400);
  ok('Cargo, her turn: Nudge', await there('#cgStatus [data-gmnudge="934"]'), await text('#cgStatus'));
  await ev(() => { $('cgPlay').classList.add('hidden'); lockBackground(); });
  await ev(() => lkOpen(936)); await settle(500);
  ok('Loxx, her roll: Nudge beside "Sandra is rolling"', await there('#lkStatus [data-gmnudge="936"]'), await text('#lkStatus'));
  await p.click('#lkStatus [data-gmnudge]'); await settle(150);
  ok('  the box sits on the game sheet, so it turns with the game', await ev(() => { const x = document.querySelector('.gmnudgebox');
    return !!x && x.parentElement === $('lkStage') && !x.classList.contains('gmnfixed'); })
    && /Hi Sandra, Loxx is waiting for you\./.test(await ev(() => decodeURIComponent(document.querySelector('.gmnudgebox [data-gmnway="whatsapp"]').href))));
  await p.click('.gmnudgebox [data-gmnshut]'); await settle(150);
  ok('  Cancel, and the game is as it was', !(await there('.gmnudgebox')) && await top() === 'lkPlay');
  await ev(() => lkBackToList()); await settle(300);
  await ev(() => bgOpen(935)); await settle(500);
  ok('Backgammon with Sandra, her turn: Nudge, in the bar along the top (ML516)', await there('#bgMsg [data-gmnudge="935"]'), await text('.bgbar'));
  await p.click('#bgMsg [data-gmnudge]'); await settle(150);
  ok('  inside the game sheet', await ev(() => { const x = document.querySelector('.gmnudgebox'); return !!x && x.parentElement === $('bgStage'); }));
  await p.click('.gmnudgebox [data-gmnshut]');
  await ev(() => { $('bgPlay').classList.add('hidden'); lockBackground(); });
  ok('against the app: no Nudge anywhere', await ev(() => !/data-gmnudge/.test(bgAppLine())));

  console.log('\nHelp and the version');
  await ev(() => openHelp()); await settle(200);
  ok('the help explains the notes, the slideshow and Nudge', await help('<strong>What each screen is for\\.</strong>')
    && await help('<strong>The main photo</strong> sits above Where’s the Boat') && await help('<strong>Nudge:</strong> when a game is waiting'));
  await ev(() => { $('help').classList.add('hidden'); lockBackground(); });
  const vj = require('../version.json');
  const V = vj.history.find(h => h.version === '2026.12.04.1');
  ok('2026.12.04.1 is in version.json, and the page is the newest', !!V && await ev(() => APP_VERSION) === vj.version && vj.history[0].version === vj.version);
  ok('  three lines for What\'s new, each short enough', V && V.changes.length === 3 && V.changes.every(x => x.length > 10 && x.length < 160));

  console.log('\nErrors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
  ok('no page errors', errors.length === 0);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
