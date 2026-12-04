// MY Games: Cargo (ML458, step 73, 2 Dec 2026): a word game of our own for 2
// to 6 players, a phone each. Seven letters each from a bag of 100, words
// across and down a board of 15 by 15, bonus squares, a blank or two, and a
// British word list: only words in it can be played (ML465, 2026.12.02.3;
// before that "Play it anyway" let one through, marked for everyone, and old
// moves still show the star). lkfake.js stands in for step 73's functions here, with the same
// rules; window.__who plays Sandra. And (ML462, 2026.12.02.2) your letters put
// in your own order by holding one and sliding it along the rack. twocargo.test.js plays it on two phones
// against the real SQL.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { answerLkAsks } = require('./lkask');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|Server unwell|^\[object Object\]$|JSHandle@object/i;
const APP = path.join(__dirname, '..');
const WORTH = { Q: 10, Z: 9, J: 8, X: 8, K: 5, V: 5, H: 4, Y: 4, F: 4, W: 4, C: 3, G: 3, M: 3, P: 3, B: 3, U: 2, D: 2, '?': 0 };
const worth = s => s.split('').reduce((a, l) => a + (WORTH[l] ?? 1), 0);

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
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const tap = sel => p.click(sel, { timeout: 4000 });
  const there = async sel => !!(await p.$(sel));
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const rpcs = name => ev(n => window.__writes.filter(w => w.op === 'rpc' && w.name === n).map(w => w.args), name);
  const clear = () => ev(() => { window.__writes.length = 0; });
  const text = sel => ev(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const status = () => text('#cgStatus');
  const lastLine = () => text('#cgBody .pdjust');
  const rack = () => ev(() => CG_RACK ? CG_RACK.list.map(t => t.l).join('') : null);
  const letters = id => ev(i => JSON.parse(JSON.stringify(window.__cgLetters[i] || null)), id);
  const sq = (r, c) => ev(k => { const e = document.querySelector(`[data-cg="${k}"]`); return e ? { cls: e.className, t: e.textContent, l: e.getAttribute('aria-label') } : null; }, r + ',' + c);
  // Tap one of your letters (the first on the rack not yet down), then a square.
  const keyOf = l => ev(l => { const t = CG_RACK.list.find(t => t.l === l && !CG_PUT.some(p => p.k === t.k)); return t ? t.k : null; }, l);
  const tile = async l => { const k = await keyOf(l); if (k == null) throw new Error('no ' + l + ' on the rack'); await tap(`[data-cgk="${k}"]`); await settle(80); };
  const put = async (l, r, c) => { await tile(l); await tap(`[data-cg="${r},${c}"]`); await settle(80); };
  const word = async (w, r, c, down) => { for (let i = 0; i < w.length; i++) await put(w[i], down ? r + i : r, down ? c : c + i); };
  // Sandra does something on her phone; then this phone hears of it.
  const as = async (who, name, args) => { const r = await ev(([w, n, a]) => { window.__who = w; const r = window.__rpc(n, a); window.__who = null; return r; }, [who, name, args]);
    await ev(async () => { if (CG_CUR != null) { await cgReload(CG_CUR); cgPaint(); } }); await settle(150); return r; };
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); window.__lkFake(); });
  const FULL = await ev(() => window.__cgFullBag);
  // A bag that deals these letters first, then the rest in a fixed order.
  const bagOf = start => { let rest = FULL; for (const l of start) rest = rest.replace(l, ''); return start + rest.split('').sort().join(''); };

  // ---------------------------------------------------------------
  console.log('\nThe letters and the board');
  const page = await ev(() => ({ val: CG_VAL, count: CG_COUNT, sq: CG_SQ, n: CG_N, full: CG_FULL }));
  const counted = Object.values(page.count).reduce((a, n) => a + n, 0);
  ok('100 letters: 98 with a letter on and 2 blanks, every letter of the alphabet there', counted === 98
    && Object.keys(page.count).sort().join('') === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' && FULL.length === 100 && FULL.split('?').length - 1 === 2);
  ok('  E the commonest, then A; one each of K, V, J, X, Z and Q', page.count.E === 11 && page.count.A === 9
    && ['K', 'V', 'J', 'X', 'Z', 'Q'].every(l => page.count[l] === 1) && Math.max(...Object.values(page.count)) === 11);
  ok('  worth 1 (E, S and the like) up to 10 for Q', page.val.E === 1 && page.val.S === 1 && page.val.Q === 10 && page.val.Z === 9
    && Object.values(page.val).every(v => v >= 1 && v <= 10));
  ok('  a blank is worth nothing, whatever letter it is', await ev(() => cgVal('e') === 0 && cgVal('q') === 0 && cgVal('E') === 1 && cgVal('?') === 0));
  const sql = fs.readFileSync(path.join(APP, 'database', 'contacts-step73.sql'), 'utf8');
  const sqlCount = {}; for (const m of sql.matchAll(/repeat\('([A-Z])', (\d+)\)/g)) sqlCount[m[1]] = Number(m[2]);
  'KVJXZQ'.split('').forEach(l => { sqlCount[l] = 1; });
  ok('the same letters as step 73’s bag, letter for letter', Object.keys(page.count).every(l => sqlCount[l] === page.count[l])
    && Object.keys(sqlCount).length === 26 && /\|\| '\?\?'/.test(sql), JSON.stringify(sqlCount));
  const sqlVal = {}; for (const m of sql.matchAll(/when '([A-Z])' then (\d+)/g)) sqlVal[m[1]] = Number(m[2]);
  ok('  and the same worth as step 73 gives them, for what is left at the end', Object.keys(page.val).every(l => (sqlVal[l] || 1) === page.val[l]));
  ok('  and the same bag as lkfake.js deals from', Object.keys(page.count).every(l => FULL.split(l).length - 1 === page.count[l]));
  const kinds = {}; Object.values(page.sq).forEach(k => { kinds[k] = (kinds[k] || 0) + 1; });
  ok('the board is 15 by 15 with 8 3W, 13 2W (the middle one of them), 12 3L and 28 2L', page.n === 15
    && kinds.w3 === 8 && kinds.w2 === 13 && kinds.l3 === 12 && kinds.l2 === 28 && page.sq['7,7'] === 'w2', JSON.stringify(kinds));
  ok('  the same turned or mirrored, every way', Object.entries(page.sq).every(([k, v]) => { const [r, c] = k.split(',').map(Number);
    return [[c, r], [14 - r, c], [r, 14 - c], [14 - r, 14 - c]].every(([a, b]) => page.sq[a + ',' + b] === v); }));
  ok('  3W in from the corners, not on them, and the corners 2L', page.sq['0,4'] === 'w3' && page.sq['0,0'] === 'l2' && page.sq['14,14'] === 'l2' && !page.sq['0,1']);
  ok('all seven letters at once is 50 more', page.full === 50);

  // ---------------------------------------------------------------
  console.log('\nScoring a word');
  const mv = (cells, put) => ev(([c, p]) => cgMove(c, p), [cells, put]);
  const across = (w, r, c) => w.split('').map((l, i) => ({ r, c: c + i, l }));
  const CANAL = { '7,5': 'C', '7,6': 'A', '7,7': 'N', '7,8': 'A', '7,9': 'L' };
  let m = await mv({}, across('CANAL', 7, 5));
  ok('CANAL through the middle: 3+1+1+1+1, doubled by the middle square, is 14', m.ok && m.score === 14
    && JSON.stringify(m.words) === JSON.stringify([{ w: 'CANAL', s: 14 }]) && !m.full, JSON.stringify(m));
  m = await mv({}, [{ r: 7, c: 5, l: 'C' }, { r: 7, c: 6, l: 'a' }, { r: 7, c: 7, l: 'N' }, { r: 7, c: 8, l: 'A' }, { r: 7, c: 9, l: 'L' }]);
  ok('  with a blank for the first A, 12: the word is still CANAL', m.ok && m.score === 12 && m.words[0].w === 'CANAL');
  m = await mv({}, across('BOATERS', 7, 4));
  ok('BOATERS, all seven: 9, doubled, and 50 more is 68', m.ok && m.score === 68 && m.full && m.words[0].s === 18, JSON.stringify(m));
  m = await mv(CANAL, [{ r: 7, c: 10, l: 'S' }]);
  ok('an S on the end makes CANALS, 8: the middle square counted the first time only', m.ok && m.score === 8 && m.words[0].w === 'CANALS');
  m = await mv(CANAL, [{ r: 8, c: 8, l: 'A' }, { r: 8, c: 9, l: 'T' }]);
  ok('AT under CANAL makes AA and LT across it too: every word counts, 3 + 3 + 2', m.ok && m.score === 8
    && m.words.map(x => x.w + x.s).join(' ') === 'AT3 AA3 LT2', JSON.stringify(m.words));
  m = await mv({ '1,4': 'T' }, [{ r: 0, c: 4, l: 'O' }]);
  ok('a letter on a 3W trebles the word, a letter already on a 2L counts once: OT is 6', m.ok && m.score === 6 && m.words[0].w === 'OT');
  m = await mv({ '1,2': 'I' }, [{ r: 1, c: 1, l: 'Q' }]);
  ok('Q on a 3L is 30, so QI is 31', m.ok && m.score === 31);
  m = await mv({ '7,7': 'N' }, [{ r: 7, c: 5, l: 'C' }, { r: 7, c: 6, l: 'A' }, { r: 7, c: 8, l: 'A' }, { r: 7, c: 9, l: 'L' }]);
  ok('a word can run through a letter already down: CANAL round an N, 7', m.ok && m.score === 7 && m.words[0].w === 'CANAL');
  const why = async (cells, put) => (await mv(cells, put)).why;
  ok('the first word must cross the middle square', await why({}, across('CANAL', 6, 5)) === 'The first word goes across or down the middle square');
  ok('  and be two letters at least', await why({}, [{ r: 7, c: 7, l: 'A' }]) === 'A word is at least two letters');
  ok('letters in one line only, across or down', await why({}, [{ r: 7, c: 7, l: 'C' }, { r: 8, c: 8, l: 'A' }]) === 'Your letters go in one line, across or down');
  ok('no gaps', await why(CANAL, [{ r: 8, c: 5, l: 'B' }, { r: 8, c: 7, l: 'T' }]) === 'Leave no gaps between your letters');
  ok('and it must join what is on the board', await why(CANAL, across('AT', 0, 0)) === 'Your word must join the letters on the board');
  ok('nothing put down is no move at all', (await mv(CANAL, [])).ok === false);

  // ---------------------------------------------------------------
  console.log('\nThe word list');
  const file = fs.readFileSync(path.join(APP, 'cargo-words.txt'), 'utf8');
  const cut = file.indexOf('\n---\n'), list = file.slice(cut + 5).split('\n').filter(Boolean);
  ok('cargo-words.txt: a header, the list’s own licence kept, then a line of dashes', cut > 0
    && /SCOWL/.test(file.slice(0, cut)) && /Kevin Atkinson/.test(file.slice(0, cut)) && /Copyright/i.test(file.slice(0, cut)));
  ok('  then about 189,000 words, lower case, 2 to 15 letters, in order, no repeats', list.length > 185000 && list.length < 195000
    && list.every(w => /^[a-z]{2,15}$/.test(w)) && list.every((w, i) => !i || list[i - 1] < w), String(list.length));
  const has = w => list.includes(w);
  ok('  British: colour and realise, with realize too', has('colour') && has('realise') && has('realize') && !has('color'));
  ok('  with the canal words added: gongoozler, lengthsman, narrowboat, liveaboard', has('gongoozler') && has('lengthsman') && has('narrowboat') && has('liveaboard'));
  ok('  and the short ones: qi, aa, ox', has('qi') && has('aa') && has('ox'));
  ok('  no line endings from Windows in it', !/\r/.test(file));
  const loaded = await ev(async txt => {
    const real = window.fetch; CG_WORDS = null; CG_WORDS_P = null;
    window.fetch = u => u === 'cargo-words.txt' ? Promise.resolve(new Response(txt)) : real(u);
    const r = await cgLoadWords(); window.fetch = real;
    return { r, n: CG_WORDS.size, g: cgKnown('GONGOOZLER'), canal: cgKnown('canal'), head: [...CG_WORDS].some(w => /\s|-/.test(w)), no: cgKnown('lt') };
  }, file);
  ok('the phone reads it: every word, none of the header, any capitals', loaded.r === true && loaded.n === list.length
    && loaded.g && loaded.canal && !loaded.head && !loaded.no, JSON.stringify(loaded));
  const failed = await ev(async () => {
    const real = window.fetch; CG_WORDS = null; CG_WORDS_P = null;
    window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
    const r = await cgLoadWords(); window.fetch = real;
    return { r, again: CG_WORDS_P === null, words: CG_WORDS };
  });
  ok('  no signal: it says so, and tries again next time', failed.r === false && failed.again && failed.words === null);
  await ev(() => { CG_WORDS = new Set(['canal', 'canals', 'boaters', 'at', 'aa']); });

  // ---------------------------------------------------------------
  console.log('\nIn MY Games, the menu and Help');
  await ev(() => openGames()); await settle(500);
  const gb = await text('#gamesBody');
  ok('MY Games has a Cargo card, after Loxx and Pounds, with New game and How to play', /Cargo/.test(gb)
    && gb.indexOf('Loxx') < gb.indexOf('Pounds') && gb.indexOf('Pounds') < gb.indexOf('Cargo') && await there('#cgNew') && await there('#cgHow'));
  ok('  it says what it is: a word game for 2 to 6, a phone each', /A word game for 2 to 6 players, a phone each/.test(gb));
  ok('the Games menu has New game of Cargo, last', await ev(() => areaItems('games').map(x => x.label).pop() === 'New game of Cargo'));
  await tap('#cgHow'); await settle(400);
  ok('How to play opens Help at the Cargo rules, in a box of their own', await ev(() => {
    const h = document.getElementById('h-cargo'); if (!h) return false;
    const t = h.parentElement.textContent;
    return HELP_AT.cargo === 'h-cargo' && h.parentElement.classList.contains('helpbox') && /50 more/.test(t)
      && /blank/.test(t) && /gongoozler/.test(t) && /Nobody else can see your letters/.test(t) && !$('help').classList.contains('hidden'); }));
  await ev(() => { $('help').classList.add('hidden'); lockBackground(); });

  // ---------------------------------------------------------------
  console.log('\nStarting a game with Sandra');
  await clear();
  await ev(b => { window.__cgBag = b; }, bagOf('CANALS?' + 'BOATERS' + 'EIOUT' + 'D'));
  await tap('#cgNew'); await settle(300);
  ok('New game asks who is playing: one to five others, a phone each', await ev(() => !!$('cgWho')
    && /One to five others, each on their own phone/.test($('cgWho').textContent.replace(/\s+/g, ' ')) && !$('cgWho').querySelector('input:checked')));
  await clearToasts(); await tap('#cgwGo'); await settle(200);
  ok('  Next with nobody ticked says to tick someone, and waits', /Tick at least one person: Cargo is for 2 to 6 players/.test(await toasts()) && await there('#cgWho'));
  await tap('#cgWho input[value="sandra"]'); await tap('#cgwGo'); await settle(300);
  ok('then who goes first, without the dice', await ev(() => !!$('lkFirst') && /Who goes first\?/.test($('lkFirst').textContent)
    && /The turns then go round in this order/.test($('lkFirst').textContent) && !/roll/i.test($('lkFirst').textContent)));
  await tap('[data-lkfirst="0"]'); await settle(700);
  const n1 = await rpcs('new_cargo');
  ok('  me first: new_cargo with the two of us', n1.length === 1 && JSON.stringify(n1[0]) === JSON.stringify({ players: ['me', 'sandra'], first_seat: 0 }), JSON.stringify(n1));
  const G1 = await ev(() => CG_CUR);
  ok('it opens, and the bottom strip steps out of the way', await ev(() => !$('cgPlay').classList.contains('hidden')
    && SHEET_STACK[SHEET_STACK.length - 1] === 'cgPlay' && $('tray').style.display === 'none') && G1 != null);
  ok('your seven letters come from cargo_rack, and only yours: C A N A L S and a blank', await rack() === 'CANALS?'
    && (await rpcs('cargo_rack')).every(a => a.g === G1));
  ok('  on the rack with what each is worth; the blank says any', await ev(() => [...document.querySelectorAll('.cgtile')].map(t => t.getAttribute('aria-label')).join('|'))
    === 'C, 3|A, 1|N, 1|A, 1|L, 1|S, 1|A blank, any letter' && await text('[data-cgk]:last-child') === 'any');
  ok('  Sandra’s are not on this phone at all', await ev(() => !JSON.stringify(window.__writes).includes('BOATERS') && !document.body.textContent.includes('BOATERS')));
  ok('  each phone is given its own: hers to her, nothing to someone not playing', await ev(g => {
    const r = w => { window.__who = w; const x = window.__rpc('cargo_rack', { g }).data; window.__who = null; return x; };
    return r('sandra') === 'BOATERS' && r('other') === ''; }, G1));
  ok('it says it is your turn, and how', await status() === 'Your turn. Tap a letter, then a square.');
  ok('  86 letters in the bag', await text('.cgbag') === '86 letters in the bag');
  ok('  both of you at the top, on 0, you to play', await ev(() => [...document.querySelectorAll('.pdwho .cgchip')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).join('|') === '▶You 0|Sandra 0'
    && document.querySelector('.pdwho .roll').textContent.includes('You')));
  ok('the board: 225 squares, the bonus ones marked, the middle a diamond', await ev(() => document.querySelectorAll('[data-cg]').length === 225
    && document.querySelectorAll('.cgsq.w3').length === 8 && document.querySelectorAll('.cgsq.w2').length === 13
    && document.querySelectorAll('.cgsq.l3').length === 12 && document.querySelectorAll('.cgsq.l2').length === 28
    && $('cgBody').querySelector('[data-cg="7,7"]').textContent === '◆' && $('cgBody').querySelector('[data-cg="0,4"]').textContent === '3W'
    && /triple word/.test($('cgBody').querySelector('[data-cg="0,4"]').getAttribute('aria-label'))));
  ok('  Shuffle, Swap, Pass and Stop game; no Play yet', await there('#cgMix') && await there('#cgSwap') && await there('#cgPass')
    && await there('#cgStop') && !(await there('#cgGo')) && !(await there('#cgBack1')));
  ok('  the Games tile counts it: your turn', await ev(() => lkWaitingCount() === 1));

  // ---------------------------------------------------------------
  console.log('\nPutting letters down');
  await clearToasts(); await tap('[data-cg="7,7"]'); await settle(150);
  ok('a square first says to tap a letter first', /Tap one of your letters first, then a square/.test(await toasts()));
  await tile('C');
  ok('a letter tapped stands up, and it says to tap a square', await ev(() => document.querySelector('.cgtile.sel').getAttribute('aria-label') === 'C, 3, picked')
    && await status() === 'Your turn. Now tap a square.');
  await tile('C');
  ok('  tapped again, it sits back down', !(await there('.cgtile.sel')));
  await put('C', 7, 5);
  let s = await sq(7, 5);
  ok('then a square puts it there, marked as yours, and its place on the rack is empty', /tile/.test(s.cls) && /put/.test(s.cls) && s.t === 'C3'
    && /Your C, row 8 column 6: tap to take it back/.test(s.l) && await ev(() => document.querySelectorAll('.cgtile.gone').length === 1));
  ok('  one letter off the middle: it says the first word goes through it', /The first word goes across or down the middle square/.test(await status())
    && await there('#cgStatus .bad') && !(await there('#cgGo')));
  await word('ANAL', 7, 6);
  ok('CANAL: the words and the score as you go', await status() === 'CANAL 14 = 14');
  ok('  and Play CANAL for 14 at the bottom, with Take back', await text('#cgGo') === 'Play CANAL for 14' && await there('#cgBack1'));
  await tap('[data-cg="7,9"]'); await settle(100);
  ok('a letter of yours on the board, tapped, comes back', await status() === 'CANA 12 = 12' && await ev(() => document.querySelectorAll('.cgtile.gone').length === 4)
    && !/tile/.test((await sq(7, 9)).cls));
  await tap('#cgBack1'); await settle(100);
  ok('  Take back brings them all back', await status() === 'Your turn. Tap a letter, then a square.' && await ev(() => !document.querySelector('.cgtile.gone') && !CG_PUT.length)
    && !(await there('#cgGo')));
  await put('C', 7, 7); await put('A', 8, 8);
  ok('letters not in one line say so, with no Play button', await status() === 'Your letters go in one line, across or down' && !(await there('#cgGo')));
  await tap('#cgBack1'); await settle(100);
  const before = await rack();
  await ev(() => { let i = 0; const r = Math.random; Math.random = () => [0.1, 0.9, 0.3, 0.7, 0.5, 0.2][i++ % 6]; cgShuffle(); Math.random = r; });
  ok('Shuffle mixes up your letters, on this phone only', (await rack()) !== before && (await rack()).split('').sort().join('') === before.split('').sort().join('')
    && !(await rpcs('cargo_play')).length && !(await rpcs('cargo_swap')).length);

  // ---------------------------------------------------------------
  console.log('\nYour letters in your own order (ML462)');
  const sortedL = s => s.split('').sort().join('');
  const tileBox = l => ev(l => { const t = CG_RACK.list.find(t => t.l === l && !CG_PUT.some(p => p.k === t.k));
    const r = document.querySelector(`[data-cgk="${t.k}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, l);
  // Press, hold, slide in steps, let go (with something to do while it is held).
  const slide = async (from, toX, o = {}) => { await p.mouse.move(from.x, from.y); await p.mouse.down(); await settle(o.hold ?? 500);
    for (let i = 1; i <= 8; i++) await p.mouse.move(from.x + (toX - from.x) * i / 8, from.y + (o.dy || 0) * i / 8);
    if (o.mid) await o.mid(); await p.mouse.up(); await settle(200); };
  const domOrder = () => ev(() => [...document.querySelectorAll('.cgrack [data-cgk]')].map(x => CG_RACK.list.find(t => t.k === Number(x.dataset.cgk)).l).join(''));
  const saved = () => ev(g => localStorage.getItem('cgRack:' + g + ':me'), G1);
  const rk = await ev(() => { const r = document.querySelector('.cgrack').getBoundingClientRect(); return { l: r.left, r: r.right }; });
  const start = await rack(); await clear();
  await slide(await tileBox('S'), rk.l + 4);
  ok('hold a letter, slide it to the left end and let go: it goes first', (await rack())[0] === 'S' && sortedL(await rack()) === sortedL(start)
    && await domOrder() === await rack(), start + ' -> ' + await rack());
  ok('  and that is all: nothing picked up, nothing on the board, nothing still lifted', await ev(() => CG_SEL === null && !CG_PUT.length
    && !document.querySelector('.cgtile.drag') && !document.body.classList.contains('jobdrag') && !document.querySelector('.cgtile[style*="transform"]')));
  ok('  this phone keeps the order, for this game; nothing is sent anywhere', await saved() === await rack()
    && await ev(() => !window.__writes.some(w => w.op === 'rpc')));
  await slide(await tileBox('C'), rk.r - 4);
  ok('slid to the right end, it goes last', (await rack()).endsWith('C') && (await rack())[0] === 'S');
  const r2 = await rack();
  const two = await ev(() => { const b = [...document.querySelectorAll('.cgrack [data-cgk]')].map(x => x.getBoundingClientRect()); return (b[1].right + b[2].left) / 2; });
  const atBox = i => ev(i => { const r = document.querySelectorAll('.cgrack [data-cgk]')[i].getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i);
  await slide(await atBox(5), two);
  ok('  and between two others, it goes between them', (await rack())[2] === r2[5] && (await rack()).length === 7, r2 + ' -> ' + await rack());
  const r3 = await rack(), still = await atBox(3);
  await p.mouse.move(still.x, still.y); await p.mouse.down(); await settle(500); await p.mouse.up(); await settle(200);
  ok('held still and let go, it is just a tap: that letter is picked up, the order the same', await rack() === r3
    && await ev(l => CG_SEL !== null && CG_RACK.list.find(t => t.k === CG_SEL).l === l, r3[3]));
  await tap(`[data-cgk="${await ev(() => CG_SEL)}"]`); await settle(100);
  const fast = await atBox(1);
  await p.mouse.move(fast.x, fast.y); await p.mouse.down(); await p.mouse.move(fast.x + 90, fast.y, { steps: 4 }); await p.mouse.up(); await settle(200);
  ok('moved straight away without a hold: nothing moves, nothing is picked up', await rack() === r3 && await ev(() => CG_SEL === null));
  let mid = null;
  await slide(await atBox(6), rk.l + 4, { mid: async () => { await ev(() => cgPaint());
    mid = await ev(() => { const e = document.querySelector('.cgtile.drag'); return !!e && e.isConnected; });
    await p.screenshot({ path: path.join(__dirname, 'cargo-drag.png'), clip: { x: 0, y: 560, width: 390, height: 200 } }); } });
  ok('the screen is not redrawn under a letter while it is held (a word from another phone waits)', mid === true && (await rack())[0] === r3[6]);
  let inside = null; const r4 = await rack();
  await slide(await atBox(0), rk.r + 120, { dy: 40, mid: async () => { inside = await ev(() => {
    const e = document.querySelector('.cgtile.drag').getBoundingClientRect(), r = document.querySelector('.cgrack').getBoundingClientRect();
    return e.right <= r.right + 3 && e.left >= r.left - 3; }); } });
  ok('  a letter slid past the end stays on the rack, and goes last', inside === true && await rack() === r4.slice(1) + r4[0], inside + ' ' + r4 + ' -> ' + await rack());
  const kept = await rack();
  await ev(async g => { cgShut(); await cgOpen(g); }, G1); await settle(400);
  ok('closed and opened again: your order, not the order they came out of the bag', await rack() === kept && kept !== 'CANALS?' && await domOrder() === kept, kept);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const ft = await atBox(6), y0 = await ev(() => $('cgBody').scrollTop);
  await touch('touchStart', ft.x, ft.y); await settle(550);
  for (let i = 1; i <= 10; i++) await touch('touchMove', ft.x + (rk.l + 4 - ft.x) * i / 10, ft.y + 3 * i);
  await touch('touchEnd'); await settle(300);
  ok('with a finger: held, slid to the front (wobbling down a little), and the screen did not scroll', (await rack())[0] === kept[6]
    && await ev(() => $('cgBody').scrollTop) === y0 && await ev(() => CG_SEL === null), await rack());
  const tt = await atBox(2);
  await ev(() => { window.__seen = []; ['pointerdown','pointerup','click'].forEach(n => document.addEventListener(n, e => window.__seen.push(n + ':' + (e.target.dataset && e.target.dataset.cgk || e.target.tagName)), true)); });
  await touch('touchStart', tt.x, tt.y); await touch('touchEnd'); await settle(250);
  ok('  and a quick tap with a finger on another letter straight after still picks it up', await ev(() => CG_SEL !== null), await ev(() => window.__seen.join(' ')));
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.detach();
  await ev(() => { CG_SEL = null; cgPaint(); });
  ok('Help says how', await ev(() => /press and hold a letter and slide it along your rack/.test(document.getElementById('h-cargo').parentElement.textContent.replace(/\s+/g, ' '))));

  // ---------------------------------------------------------------
  console.log('\nPlaying a word');
  await word('CANAL', 7, 5);
  await ev(() => { CG_WORDS = null; CG_WORDS_P = null; window.__realFetch = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); });
  answer = true; asked.length = 0; await clear(); await clearToasts();
  await tap('#cgGo'); await settle(400);
  ok('with no word list to check against, nothing is played: it says to try again, nothing asked', /The word list couldn’t be fetched to check your words: check your signal and try again/.test(await toasts())
    && !asked.length && !(await rpcs('cargo_play')).length && await status() === 'CANAL 14 = 14' && await ev(() => CG_PUT.length === 5 && !CG_BUSY));
  await ev(() => { window.fetch = window.__realFetch; CG_WORDS = new Set(['canal', 'canals', 'boaters', 'at', 'aa']); });
  answer = true; asked.length = 0; await clear();
  await tap('#cgGo'); await settle(700);
  const p1 = await rpcs('cargo_play');
  ok('Play sends the letters, the score and the word; nothing asked, CANAL is a word', p1.length === 1 && JSON.stringify(p1[0]) === JSON.stringify({ g: G1, at_turn: 1,
    m: { t: [[7, 5, 'C'], [7, 6, 'A'], [7, 7, 'N'], [7, 8, 'A'], [7, 9, 'L']], s: 14, w: ['CANAL'], odd: [] } }) && !asked.length, JSON.stringify(p1));
  ok('  your rack is filled up from the bag: S, the blank, and E I O U T', [...await rack()].sort().join('') === [...'S?EIOUT'].sort().join('')
    && (await rack()).endsWith('EIOUT') && (await rpcs('cargo_rack')).length >= 1, await rack());
  ok('  81 letters left in the bag', await text('.cgbag') === '81 letters in the bag');
  ok('  it says what you played, and it is Sandra’s turn', await lastLine() === 'You played CANAL for 14'
    && await status() === 'Sandra’s turn. Waiting for them to play. Nudge');
  ok('  your word stays picked out on the board until the next', await ev(() => ['7,5', '7,6', '7,7', '7,8', '7,9'].every(k =>
    document.querySelector(`[data-cg="${k}"]`).classList.contains('last'))));
  ok('  you are on 14', await ev(() => document.querySelector('.pdwho .me').textContent.replace(/\s+/g, ' ').trim() === 'You 14'));
  ok('  no Swap or Pass while it is not your turn; Shuffle still there', !(await there('#cgSwap')) && !(await there('#cgPass')) && await there('#cgMix'));
  await clearToasts(); await tap('[data-cg="0,0"]'); await settle(150);
  ok('a square now says whose turn it is', /Wait for your turn: it is Sandra’s/.test(await toasts()));
  await clearToasts(); await tap('[data-cg="7,7"]'); await settle(150);
  ok('  and a square with a letter on says it is taken', /That square is taken/.test(await toasts()));
  ok('the Games tile no longer counts it', await ev(() => lkWaitingCount() === 0));
  const gl = await ev(g => { const d = document.createElement('div'); d.innerHTML = cgGameLine(lkGame(g));
    return { t: d.textContent.replace(/\s+/g, ' ').trim(), tag: !!d.querySelector('[data-cargo="1"]') }; }, G1);
  ok('in Going on: Cargo with Sandra, her turn, the bag, your score', gl.t === 'Cargo with SandraSandra’s turn · 81 in the bag 14›' && gl.tag, JSON.stringify(gl));

  // ---------------------------------------------------------------
  console.log('\nSandra plays on her phone');
  await clearToasts();
  await as('sandra', 'cargo_play', { g: G1, at_turn: 2, m: { t: [[7, 10, 'S']], s: 8, w: ['CANALS'], odd: [] } });
  ok('her word shows here: Sandra played CANALS for 8', await lastLine() === 'Sandra played CANALS for 8');
  ok('  her S picked out now, not your CANAL', /last/.test((await sq(7, 10)).cls) && !/last/.test((await sq(7, 5)).cls) && (await sq(7, 10)).t === 'S1');
  ok('  your turn again, with a buzz and a note', await status() === 'Your turn. Tap a letter, then a square.' && /Your turn/.test(await toasts()));
  ok('  Sandra on 8, the bag down to 80, the tile counting it again', await ev(() => /Sandra 8/.test(document.querySelector('.pdwho').textContent.replace(/\s+/g, ' ')))
    && await text('.cgbag') === '80 letters in the bag' && await ev(() => lkWaitingCount() === 1));

  // ---------------------------------------------------------------
  console.log('\nA blank, and a word not in the list');
  await tile('?'); asked.length = 0;
  await tap('[data-cg="8,10"]'); await settle(250);
  ok('a blank put down asks which letter it is to be, from A to Z', asked.some(a => /Which letter is your blank to be\? It scores nothing, whatever it is\./.test(a))
    && await ev(() => document.querySelectorAll('#cgBody .lkask [data-cgl]').length === 26));
  await tap('#cgBody .lkask [data-ask="0"]'); await settle(150);
  ok('  Cancel puts nothing down', await ev(() => !CG_PUT.length && !document.querySelector('#cgBody .lkask')));
  await tap('[data-cg="8,10"]'); await settle(250);
  await tap('#cgBody .lkask [data-cgl="E"]'); await settle(150);
  s = await sq(8, 10);
  ok('  E: it goes down as an E, marked as a blank, with no worth on it', /blank/.test(s.cls) && s.t === 'E' && /\(a blank\)/.test(s.l));
  await put('T', 9, 10);
  ok('SET down from Sandra’s S: 1 + 0 + 1 is 2', await status() === 'SET 2 = 2' && await text('#cgGo') === 'Play SET for 2');
  answer = true; asked.length = 0; await clear(); await clearToasts();
  await tap('#cgGo'); await settle(400);
  ok('SET isn’t in this word list: it says so, with nothing to ask and no way to play it anyway', /SET isn’t in the word list/.test(await toasts())
    && !asked.length && !(await there('#cgBody .lkask')));
  ok('  nothing is played, and your letters stay where they are to change', !(await rpcs('cargo_play')).length && await status() === 'SET 2 = 2'
    && await ev(() => CG_PUT.length === 2 && !CG_BUSY) && await text('#cgGo') === 'Play SET for 2');
  await ev(() => { CG_WORDS.add('set'); });
  await clear(); await clearToasts();
  await tap('#cgGo'); await settle(700);
  const p2 = await rpcs('cargo_play');
  ok('  once SET is in the list it plays, the blank as a small e, nothing marked', p2.length === 1 && JSON.stringify(p2[0].m) === JSON.stringify({
    t: [[8, 10, 'e'], [9, 10, 'T']], s: 2, w: ['SET'], odd: [] }), JSON.stringify(p2[0]));
  ok('  and it says so without a star', await lastLine() === 'You played SET for 2' && !(await there('#cgBody .pdjust .odd')));
  const oldStar = await ev(g => { const x = JSON.parse(JSON.stringify(lkGame(g))); x.board.last = Object.assign({}, x.board.last, { w: ['SET'], odd: ['SET'] });
    const d = document.createElement('div'); d.innerHTML = cgLastLine(x, lkPlayers(g)); return d.textContent; }, G1);
  ok('a word played with a star before this rule still shows its star', oldStar === 'You played SET* for 2 (* not in the word list)', oldStar);
  const await_r = await rack();
  ok('  the blank and the T are off your rack, two new letters in their place', await_r.length === 7 && 'SEIOU'.split('').every(l => await_r.includes(l)) && !await_r.includes('T'), await_r);
  ok('the server was told only what was put down, never the rack', await ev(() => !window.__writes.some(w => w.op === 'rpc' && /^cargo_(play|pass)$/.test(w.name) && 'rack' in (w.args || {}))));

  // ---------------------------------------------------------------
  console.log('\nSwapping and passing, to the end');
  await as('sandra', 'cargo_pass', { g: G1, at_turn: 4 });
  ok('Sandra passed: it says so, and it is your turn', await lastLine() === 'Sandra passed' && /^Your turn\./.test(await status()));
  const bagBefore = await text('.cgbag');
  await tap('#cgSwap'); await settle(150);
  ok('Swap: tap the letters to put back, then Swap', await status() === 'Swapping. Tap the letters to put back in the bag, then Swap.'
    && await ev(() => $('cgSwapGo').disabled && $('cgSwapGo').textContent.trim() === 'Swap letters') && !(await there('#cgPass')));
  await tile('I'); await tile('O');
  ok('  two tapped: Swap 2 letters, both marked', await text('#cgSwapGo') === 'Swap 2 letters' && await ev(() => document.querySelectorAll('.cgtile.swap').length === 2));
  await tile('I');
  ok('  one tapped again comes off: Swap 1 letter', await text('#cgSwapGo') === 'Swap 1 letter');
  await clearToasts(); await tap('[data-cg="0,0"]'); await settle(100);
  ok('  the board takes no letters meanwhile', await ev(() => !CG_PUT.length));
  await tap('#cgSwapNo'); await settle(100);
  ok('  Cancel: back as you were', !(await there('#cgSwapGo')) && await there('#cgPass') && !(await there('.cgtile.swap')));
  await tap('#cgSwap'); await settle(100); await tile('I'); await tile('O'); await clear(); await clearToasts();
  await tap('#cgSwapGo'); await settle(700);
  const sw = await rpcs('cargo_swap');
  ok('Swap 2 letters swaps the I and the O', sw.length === 1 && JSON.stringify(sw[0]) === JSON.stringify({ g: G1, at_turn: 5, give: 'IO' }) && /2 letters swapped/.test(await toasts()));
  ok('  seven letters still, the bag the same size, Sandra’s turn', (await rack()).length === 7 && await text('.cgbag') === bagBefore
    && await lastLine() === 'You swapped 2 letters' && /^Sandra’s turn/.test(await status()));
  await as('sandra', 'cargo_pass', { g: G1, at_turn: 6 });
  answer = false; asked.length = 0; await clear();
  await tap('#cgPass'); await settle(300);
  ok('Pass asks first, and says how a game ends that way', asked.some(a => a === 'Pass your turn? If everyone passes twice in a row, the game ends.') && !(await rpcs('cargo_pass')).length);
  const held = await letters(G1);
  answer = true; await clear(); await clearToasts();
  await tap('#cgPass'); await settle(800);
  ok('  Pass: everyone has now passed or swapped twice, so the game ends', JSON.stringify(await rpcs('cargo_pass')) === JSON.stringify([{ g: G1, at_turn: 7 }])
    && /Everyone has passed twice: that is the end of the game/.test(await toasts()));
  const meEnd = 16 - worth(held.me), saEnd = 8 - worth(held.sandra);
  const over = await text('#cgBody .cgover');
  ok('the end: who won, and why it ended', over.includes(meEnd > saEnd ? `You won, ${meEnd} to ${saEnd}` : meEnd < saEnd ? `Sandra won, ${saEnd} to ${meEnd}` : 'A draw')
    && /Everyone passed twice in a row\. The letters each player was left with are taken off their score\./.test(over), over);
  ok('  what each was left holding, taken off: Sandra −10 (BOATERD)', held.sandra === 'BOATERD' && over.includes('Sandra−10 (BOATERD)' + saEnd)
    && over.includes(`You−${worth(held.me)} (${held.me})${meEnd}`), over);
  ok('  Play again, Back to games and Clear it away (you started it)', await there('#cgPlayAgain') && await there('#cgOverBack') && await there('#cgClear'));
  ok('  this phone lets go of your letter order for it', await ev(g => localStorage.getItem('cgRack:' + g + ':me') === null, G1));
  ok('  no rack, no Stop game, the board as it ended', !(await there('.cgrack')) && !(await there('#cgStop')) && await text('.cgbag') === 'The board at the end'
    && (await sq(8, 10)).t === 'E');

  // ---------------------------------------------------------------
  console.log('\nPlay again, and using the last letter');
  await ev(b => { window.__cgBag = b; }, 'BOATERS' + 'CANALSX');
  await clear(); await tap('#cgPlayAgain'); await settle(300);
  ok('Play again asks who, with Sandra ticked', await ev(() => !!$('cgWho') && /Play again/.test($('cgWho').textContent)
    && $('cgWho').querySelector('input[value="sandra"]').checked && !$('cgWho').querySelector('input[value="other"]').checked));
  await tap('#cgwGo'); await settle(300); await tap('[data-lkfirst="0"]'); await settle(700);
  const G2 = await ev(() => CG_CUR);
  ok('  a new game, with Sandra, open', G2 !== G1 && (await rpcs('new_cargo')).length === 1 && await rack() === 'BOATERS');
  ok('  an empty bag: no swapping', await text('.cgbag') === '0 letters in the bag' && await ev(() => $('cgSwap').disabled));
  await ev(() => cgBackToList()); await settle(300); await clear();
  await tap('#cgNew'); await settle(300); await tap('#cgWho input[value="sandra"]'); await tap('#cgwGo'); await settle(500);
  ok('a second game with Sandra asks first: you already have a game of Cargo going', await ev(() =>
    !!$('lkAlready') && /a game of Cargo going with Sandra/.test($('lkAlready').textContent)));
  await tap('#lkaOpen'); await settle(500);
  ok('  Open that game opens it, and starts nothing', await ev(id => CG_CUR === id, G2) && !(await rpcs('new_cargo')).length);
  ok('  only Cargo games count for that, not Loxx or Pounds ones', await ev(g => lkSameGame(['me', 'sandra'], 'cargo').id === g
    && lkSameGame(['me', 'sandra'], 'pounds') === null, G2));
  await word('BOATERS', 7, 4);
  ok('all seven letters: BOATERS 18 + 50 for all seven = 68', await status() === 'BOATERS 18 + 50 for all seven = 68' && await text('#cgGo') === 'Play BOATERS for 68');
  await clearToasts(); await clear(); await tap('#cgGo'); await settle(800);
  ok('  played: 50 more, and that is the end of the game', /All seven letters: 50 more/.test(await toasts()) && /That is the end of the game/.test(await toasts()));
  const over2 = await text('#cgBody .cgover');
  ok('  you used the last letter: Sandra’s 16 taken off hers and added to yours', /You won, 84 to -16/.test(over2)
    && /You used the last letter\. Everyone else’s letters left are taken off their score and added to yours\./.test(over2)
    && over2.includes('You+1684') && over2.includes('Sandra−16 (CANALSX)-16'), over2);
  ok('  the last word line goes once the game is over', !(await there('#cgBody .pdjust')));

  // ---------------------------------------------------------------
  console.log('\nIn the list of games');
  await tap('#cgOverBack'); await settle(400);
  ok('Back to games: the screen is closed, and Cargo results lists the match (ML472)', await ev(() => $('cgPlay').classList.contains('hidden') && CG_CUR === null)
    && await ev(() => { gmOpenRes('cargo'); const t = $('gmResBody').textContent; gmResShut(); return /Matches/.test(t) && /with Sandra/.test(t); }));
  ok('  each game tells whose it was and who won', await ev(([a, b]) => [a, b].every(id => {
    const d = document.createElement('div'); d.innerHTML = cgGameLine(lkGame(id)); return /^Cargo with Sandra/.test(d.textContent.trim()); })
    && /You won, 84 to -16/.test((() => { const d = document.createElement('div'); d.innerHTML = cgGameLine(lkGame(b)); return d.textContent; })()), [G1, G2]));
  ok('  and its winner counts in Loxx’s tally of who won', await ev(g => gmWinner(lkGame(g)) === 'me', G2));

  // ---------------------------------------------------------------
  console.log('\nStop game and Clear it away');
  const G3 = await ev(() => window.__rpc('new_cargo', { players: ['me', 'sandra'], first_seat: 1 }).data);
  await ev(async id => { await lkReload(); cgOpen(id); }, G3); await settle(500);
  ok('Sandra first: her turn, and no Play, Swap or Pass for you', /^Sandra’s turn/.test(await status()) && !(await there('#cgSwap')) && await rack() !== null);
  answer = true; await clear();
  await tap('#cgStop'); await settle(500);
  ok('Stop game asks, then stops it for everyone', asked.some(a => a === 'Stop this game for everyone? The scores so far are kept.')
    && JSON.stringify(await rpcs('stop_game')) === JSON.stringify([{ g: G3 }]) && /The game was stopped\./.test(await text('#cgBody .cgover')));
  await tap('#cgClear'); await settle(500);
  ok('  Clear it away asks, clears it, and goes back to the list', asked.some(a => a === 'Clear this game away, for everyone who played it?')
    && JSON.stringify(await rpcs('delete_game')) === JSON.stringify([{ g: G3 }]) && await ev(id => !GAMES.some(g => g.id === id) && $('cgPlay').classList.contains('hidden'), G3));
  ok('  and the letters go with it', await letters(G3) === null);

  // ---------------------------------------------------------------
  console.log('\nOn a phone, zoomed in, and with six players');
  const G4 = await ev(b => { window.__cgBag = b; return window.__rpc('new_cargo', { players: ['me', 'sandra'], first_seat: 0 }).data; }, bagOf('CANALS?BOATERS'));
  await ev(async id => { await lkReload(); cgOpen(id); }, G4); await settle(500);
  await word('CAN', 7, 6);
  const fit = () => ev(() => {
    const B = $('cgBody'), r = e => e.getBoundingClientRect(), sqs = [...document.querySelectorAll('.cgsq')];
    return { wide: B.scrollWidth <= B.clientWidth, board: r(document.querySelector('.cgwrap')).right <= innerWidth,
      square: sqs.every(x => Math.abs(r(x).width - r(x).height) < 1), size: Math.round(r(sqs[0]).width),
      tiles: [...document.querySelectorAll('.cgtile')].every(x => r(x).right <= innerWidth && r(x).left >= 0),
      tileSize: Math.round(r(document.querySelector('.cgtile')).width),
      rack: r(document.querySelector('.cgrack')).bottom, go: $('cgGo') ? r($('cgGo')).bottom : null, h: innerHeight, top: B.scrollTop }; });
  let f = await fit();
  ok('390 wide: the whole board fits across, every square square', f.wide && f.board && f.square && f.size >= 22, JSON.stringify(f));
  ok('  the board, your letters and Play all in sight without scrolling', f.rack <= f.h && f.go <= f.h && f.top === 0, JSON.stringify(f));
  ok('  letters big enough to tap', f.tileSize >= 40, String(f.tileSize));
  await p.screenshot({ path: path.join(__dirname, 'cargo.png') });
  await tap('#cgZoom'); await settle(300);
  const z = await ev(() => { const w = document.querySelector('.cgwrap'), sq = document.querySelector('[data-cg="7,8"]').getBoundingClientRect(), wr = w.getBoundingClientRect();
    return { zoom: w.classList.contains('zoom'), big: document.querySelector('.cgboard').offsetWidth > 2 * w.clientWidth - 30, scrolls: w.scrollWidth > w.clientWidth,
      size: Math.round(sq.width), seen: sq.left >= wr.left && sq.right <= wr.right && sq.top >= wr.top && sq.bottom <= wr.bottom,
      label: $('cgZoom').textContent.trim(), pressed: $('cgZoom').getAttribute('aria-pressed'), page: $('cgBody').scrollWidth <= $('cgBody').clientWidth,
      rack: document.querySelector('.cgrack').getBoundingClientRect().bottom <= innerHeight, top: $('cgBody').scrollTop }; });
  ok('Zoom in: the board twice the size, in a box that scrolls; the page itself does not', z.zoom && z.big && z.scrolls && z.page && z.size >= 44, JSON.stringify(z));
  ok('  your letters still in sight below it, without scrolling', z.rack && z.top === 0, JSON.stringify(z));
  ok('  opened where your letters are, with the button now Whole board', z.seen && z.label === 'Whole board' && z.pressed === 'true', JSON.stringify(z));
  await put('A', 7, 9);
  ok('  letters go down zoomed in just the same', await ev(() => CG_PUT.length === 4) && await status() === 'CANA 12 = 12');
  await p.screenshot({ path: path.join(__dirname, 'cargo-zoom.png') });
  await tap('#cgZoom'); await settle(200);
  ok('Whole board: back to the whole board', await ev(() => !document.querySelector('.cgwrap.zoom') && $('cgZoom').textContent.trim() === 'Zoom in'));
  await tap('#cgBack1');
  await p.setViewportSize({ width: 360, height: 740 }); await settle(200);
  await ev(() => { const more = [{ id: 'p4', display_name: 'Margaret' }, { id: 'p5', display_name: 'Christopher' }, { id: 'p6', display_name: 'Jo' }];
    window.__rows.profiles.push(...more); USERS.push(...more.map(x => ({ ...x }))); });
  const SIX = await ev(b => { window.__cgBag = b; return window.__rpc('new_cargo', { players: ['me', 'sandra', 'other', 'p4', 'p5', 'p6'], first_seat: 0 }).data; }, bagOf('CANALS?'));
  await ev(async id => { await lkReload(); cgOpen(id); }, SIX); await settle(500);
  await word('A', 7, 7);
  f = await fit();
  ok('360 wide with six players: nothing runs off the side', f.wide && f.board && f.tiles && f.square, JSON.stringify(f));
  ok('  six names across the top, wrapping, each by name', await ev(() => document.querySelectorAll('.pdwho .cgchip').length === 6
    && [...document.querySelectorAll('.pdwho .cgchip')].every(x => x.getBoundingClientRect().right <= innerWidth)
    && /Christopher/.test(document.querySelector('.pdwho').textContent) && /Margaret/.test(document.querySelector('.pdwho').textContent)));
  ok('  the bag dealt 42: 58 left', await text('.cgbag') === '58 letters in the bag');
  await p.screenshot({ path: path.join(__dirname, 'cargo-small.png') });
  await tap('#cgBack1');
  await p.setViewportSize({ width: 390, height: 844 }); await settle(200);

  // ---------------------------------------------------------------
  console.log('\nWhen something fails');
  await ev(() => { const f = window.__rpc; window.__rpcWas = f; window.__rpc = (n, a) => n === 'cargo_rack' ? { data: null, error: { message: 'Failed to fetch' } } : f(n, a); });
  await ev(async id => { cgShut(); await cgOpen(id); }, G4); await settle(400);
  ok('your letters not fetched: it says so, and still shows the board', /Could not fetch your letters: check your signal, then the refresh button\./.test(await text('.cgrack'))
    && await ev(() => document.querySelectorAll('[data-cg]').length === 225));
  await ev(() => { window.__rpc = window.__rpcWas; });
  await ev(async id => { await cgReload(id); await cgFetchRack(id); cgPaint(); }, G4); await settle(200);
  ok('  and the refresh brings them back', await rack() === 'CANALS?');
  await clear(); await word('AN', 7, 7); await ev(() => CG_WORDS.add('an'));
  await ev(g => { window.__who = 'sandra'; window.__rpc('stop_game', { g }); window.__who = null; }, G4);
  await clearToasts(); await tap('#cgGo'); await settle(600);
  ok('a game stopped on another phone meanwhile: nothing is played, it says the game is over', (await rpcs('cargo_play')).length === 1
    && await ev(g => lkGame(g).status === 'ended', G4) && await there('#cgBody .cgover') && !(await there('#cgGo')));
  await ev(() => cgBackToList()); await settle(300);
  await ev(() => { const f = window.__rpc; window.__rpc = (n, a) => /cargo/.test(n) ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n } } : f(n, a); window.__rpcNo73 = f; });
  await clearToasts();
  await tap('#cgNew'); await settle(300); await tap('#cgWho input[value="p6"]'); await tap('#cgwGo'); await settle(300);
  await tap('[data-lkfirst="0"]'); await settle(500);
  ok('without step 73, New game says step 73 is needed, and nothing opens', /Cargo needs step 73 run in Supabase first/.test(await toasts())
    && await ev(() => $('cgPlay').classList.contains('hidden')));
  await ev(() => { window.__rpc = window.__rpcNo73; });

  // ---------------------------------------------------------------
  console.log('\nMatches (step 69)');
  await ev(async () => { window.__step69 = true; window.__rows.games = []; window.__rows.game_players = []; await lkReload(); renderGames(); });
  await clear();
  await tap('#cgNew'); await settle(300); await tap('#cgWho input[value="sandra"]'); await tap('#cgwGo');
  await p.waitForSelector('#gmPick', { timeout: 3000 }).catch(() => {});
  ok('with step 69, New game asks how many games, as Loxx and Pounds do', await there('#gmPick') && /How many games\?/.test(await text('#gmPick')));
  await tap('[data-gmof="3"]'); await p.waitForSelector('#lkFirst', { timeout: 3000 }).catch(() => {});
  await tap('[data-lkfirst="1"]'); await settle(700);
  const M1 = await ev(() => CG_CUR);
  ok('  best of 3: the game started, then noted as the first of the match', JSON.stringify(await rpcs('new_cargo')) === JSON.stringify([{ players: ['me', 'sandra'], first_seat: 1 }])
    && JSON.stringify((await rpcs('set_match')).filter(a => a.g)) === JSON.stringify([{ g: M1, m: { of: 3, first: M1 } }]));
  for (const [who, at] of [['sandra', 1], [null, 2], ['sandra', 3], [null, 4]]) await as(who, 'cargo_pass', { g: M1, at_turn: at });
  ok('  ended by passing: Next game, and how the match stands', await there('#cgNext') && /Best of 3, the first to 2 wins/.test(await text('#cgBody .cgover')) && !(await there('#cgPlayAgain')));
  await clear(); await tap('#cgNext'); await p.waitForSelector('#lkFirst', { timeout: 3000 }).catch(() => {});
  ok('  Next game goes straight to who goes first, with no other questions', await there('#lkFirst') && !(await there('#cgWho')) && !(await there('#gmPick')));
  await tap('[data-lkfirst="0"]'); await settle(700);
  const M2 = await ev(() => CG_CUR);
  ok('  the second game of the same match, open', M2 !== M1 && JSON.stringify(await rpcs('set_match')) === JSON.stringify([{ g: M2, m: { of: 3, first: M1 } }])
    && /^Your turn/.test(await status()));
  await ev(() => cgBackToList()); await settle(400);
  ok('  in Games, Cargo’s match, apart from Loxx’s and Pounds’s', await ev(() => { const m = gmMatches('cargo'); return m.length === 1 && m[0].games.length === 2
    && !gmMatches(false).length && !gmMatches(true).length && /Cargo with Sandra/.test($('gamesBody').textContent); }));

  // ---------------------------------------------------------------
  console.log('\nNothing secret, nothing borrowed');
  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
  ok('the page never reads the letters table itself: only cargo_rack, for your own', !/from\(\s*['"]game_letters/.test(html)
    && await ev(() => !window.__writes.some(w => w.table === 'game_letters')));
  ok('  and it is in the monthly backup', /from game_letters t\b/.test(html));
  ok('no other word game’s name anywhere in the page', !/scrabble|wordfeud|words with friends|bananagrams|boggle/i.test(html));

  ok('no errors on the page', !errors.length, errors.slice(0, 5).join(' || '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
