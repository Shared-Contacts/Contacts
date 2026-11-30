// 30 Nov 2026 (2026.11.30.2), driven through the real page on a phone-sized
// touch screen:
//   ML436 Diary: the date chooser is always six weeks tall, so it stays the
//         same size from month to month and the arrows stay under the thumb;
//         a greyed day from the month before picks the day it shows.
//   ML437 Finances: each kind of account shows the boxes it needs, and a
//         credit card has its number and expiry date locked with a card
//         password (step 72), with a recovery code for a forgotten password.
//   ML440 (2026.11.30.3): a current account holds its debit cards too, and
//         an account can hold more than one card, each with the name on it.
// card72.test.js runs step 72 itself in a real (in-memory) database.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ERR_BLOCKED|ServiceWorker|signed\.test|font|Failed to fetch|gstatic|nominatim|bsky|open-meteo|set_person|PGRST202|PGRST204|does not exist|^\[object Object\]$|JSHandle@object/i;
const ROOT = path.join(__dirname, '..');
const VJ = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
const AMEX = '378282246310005', VISA = '4111111111111111', VISA2 = '4012888888881881';
const DEBIT1 = '4000056655665556', DEBIT2 = '5555555555554444';
const PW1 = 'correct horse 1', PW2 = 'new password 22', PW3 = 'third password 3';
const CODE_RE = /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){4}$/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    timezoneId: 'Europe/London' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  const native = []; let dismissNext = false;
  p.on('dialog', d => { native.push(d.message()); if (dismissNext) { dismissNext = false; return d.dismiss(); } return d.accept(); });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply();
    window.__said = []; const t = toast; toast = s => { window.__said.push(s); t(s); }; });
  const said = () => ev(() => window.__said.join(' | '));
  const clear = () => ev(() => { window.__writes.length = 0; window.__said = []; });
  const accWrites = () => ev(() => JSON.parse(JSON.stringify(window.__writes.filter(w => w.table === 'accounts' && w.op === 'update'))));

  // ---------------------------------------------------------------
  console.log('\nThis version');
  const appVer = await ev(() => APP_VERSION);
  const V = VJ.history.find(h => h.version === '2026.11.30.2');
  ok('2026.11.30.2 is in version.json, and the page is the newest', !!V && VJ.version === appVer && VJ.history[0].version === appVer, appVer + ' / ' + VJ.version);
  const vs = (V ? V.changes : []).join(' ');
  ok('  saying what changed: the card number, its password, the boxes for each kind, the date chooser',
    /credit card/.test(vs) && /recovery code/.test(vs) && /current or savings/.test(vs) && /date chooser/.test(vs), vs);

  // ---------------------------------------------------------------
  console.log('\nThe date chooser (ML436)');
  await ev(() => { whenPicker({ value: '2026-11-30T13:30', withTime: true, title: 'Ends' }); }); await settle(200);
  const months = [];
  for (let i = 0; i < 12; i++) {
    months.push(await ev(() => {
      const box = document.querySelector('.daypick .inner').getBoundingClientRect();
      const fwd = document.querySelector('.daypick [data-mv="1"]').getBoundingClientRect();
      return { m: document.querySelector('.daypick .pmy').textContent.trim(), cells: document.querySelectorAll('.daypick .pcell').length,
        h: Math.round(box.height), top: Math.round(box.top), arrow: Math.round(fwd.top) };
    }));
    await p.click('.daypick [data-mv="1"]'); await p.waitForTimeout(60);
  }
  ok('every month has six weeks of days (42), the spare ones from the months either side',
    months.every(m => m.cells === 42), months.map(m => m.m + ' ' + m.cells).join(', '));
  ok('  so the box is the same height every month', new Set(months.map(m => m.h)).size === 1, months.map(m => m.m + ' ' + m.h).join(', '));
  ok('  and the arrows don\'t move: they stay under the thumb', new Set(months.map(m => m.arrow)).size === 1 && new Set(months.map(m => m.top)).size === 1,
    months.map(m => m.m + ' ' + m.arrow).join(', '));
  await ev(() => document.querySelectorAll('.daypick').forEach(d => d.remove()));
  const grey = await ev(async () => {
    const out = [];
    for (const which of [0, -1]) {
      whenPicker({ value: '2026-11-30T13:30', withTime: true, title: 'Ends' });
      await new Promise(r => setTimeout(r, 100));
      const cells = [...document.querySelectorAll('.daypick .pcell.out')];
      const c = cells.at(which), shown = c.textContent.trim(); c.click();
      await new Promise(r => setTimeout(r, 60));
      out.push({ shown, picked: document.querySelector('.daypick .pv').textContent });
      document.querySelectorAll('.daypick').forEach(d => d.remove());
    }
    return out;
  });
  ok('a greyed day from the month before picks the day it shows (26 October)',
    new RegExp('\\b' + grey[0].shown + ' Oct').test(grey[0].picked) && grey[0].shown === '26', JSON.stringify(grey[0]));
  ok('  and one from the month after does too (6 December)', new RegExp('\\b' + grey[1].shown + ' Dec').test(grey[1].picked)
    && grey[1].shown === '6', JSON.stringify(grey[1]));

  // ---------------------------------------------------------------
  console.log('\nEach kind of account shows the boxes it needs (ML437)');
  // The stub only notes a write: here an account's changes go into the
  // pretend table straight away, as the real database would.
  await ev(() => {
    const from = sb.from.bind(sb);
    sb.from = t => { const q = from(t); if (t !== 'accounts') return q;
      const up = q.update;
      q.update = patch => { const r = up(patch); const eq = r.eq;
        r.eq = (c, v) => { const rr = eq(c, v);
          if (window.__failCard) { rr.then = (f, x) => Promise.resolve({ data: null, error: { code: 'PGRST204', message: "Could not find the 'card_lock' column of 'accounts'" } }).then(f, x); return rr; }
          const row = c === 'id' && window.__rows.accounts.find(x => x.id === v);
          if (row) Object.assign(row, JSON.parse(JSON.stringify(patch)));
          return rr; };
        return r; };
      return q; };
    const acc = (id, name, kind, more) => Object.assign({ id, name, group_name: name.split(' ')[0], kind, currency: 'GBP',
      opening_balance: 0, opening_date: '2026-01-01', active: true, sort: id * 10, created_by: 'me' }, more || {});
    window.__rows.accounts = [acc(1, 'Barclays Current', 'current'), acc(2, 'Barclays Saver', 'savings'),
      acc(3, 'Amex Gold', 'credit card'), acc(4, 'Cash', 'cash'), acc(5, 'PayPal', 'processor', { sort_code: '20-00-00' }),
      acc(6, 'Sandra Visa', 'credit card', { created_by: 'sandra' }), acc(7, 'Visa Card', 'credit card'),
      acc(8, 'Sandra Mastercard', 'credit card', { created_by: 'sandra' })];
  });
  const openFin = async () => { await ev(async () => { await loadMoney(); openSettings('Finances'); }); await settle(400);
    await ev(() => { document.querySelectorAll('.card.logsec').forEach(d => d.open = true);
      document.querySelectorAll('.accmini').forEach(r => accBoxOpen(r, true)); }); await settle(150); };
  await openFin();
  const boxes = () => ev(() => Object.fromEntries([...document.querySelectorAll('[data-arow]')].map(r => [r.dataset.arow, {
    bank: [...r.querySelectorAll('.accbank label')].map(l => l.firstChild.textContent.trim()).join('|'),
    card: r.querySelector('.acccard') ? r.querySelector('.acccard').innerText.replace(/\s+/g, ' ').trim() : '' }])));
  let bx = await boxes();
  const ALL4 = 'Sort code|Account number|International number (IBAN)|SWIFT code (BIC)';
  ok('a current account: the four bank boxes, and room for its debit cards', bx[1].bank === ALL4 && /Add a debit card/.test(bx[1].card), JSON.stringify(bx[1]));
  const kd = await ev(() => { const s = document.querySelector('[data-afield="1:kind"]'), r = s.getBoundingClientRect(),
    box = s.closest('.accbox').getBoundingClientRect(), o = s.options[s.selectedIndex];
    return { word: o.textContent, value: o.value, words: [...s.options].map(x => x.textContent).join('|'), inside: r.right <= box.right && r.width >= 140 }; });
  ok('  its type reads current / debit (saved as current, as before), and fits', kd.word === 'current / debit' && kd.value === 'current'
    && kd.words === 'current / debit|savings|credit card|cash|processor' && kd.inside, JSON.stringify(kd));
  await ev(() => { openMoney && openMoney(); });
  await settle(300);
  ok('  and on the Finances screen too', await ev(() => [...document.querySelectorAll('.acct[data-acc="1"] .an span')].some(s => /^current \/ debit/.test(s.textContent))));
  await openFin();
  ok('a savings account: the same', bx[2].bank === ALL4 && !bx[2].card, JSON.stringify(bx[2]));
  ok('a credit card: no bank boxes, a card number box instead', !bx[3].bank && /Card number/.test(bx[3].card) && /Add the card number/.test(bx[3].card), JSON.stringify(bx[3]));
  ok('cash: neither', !bx[4].bank && !bx[4].card, JSON.stringify(bx[4]));
  ok('a payment service with a sort code typed in: that box still shows, the rest don\'t', bx[5].bank === 'Sort code' && !bx[5].card, JSON.stringify(bx[5]));
  ok('somebody else\'s credit card with no number: nothing to add, as only its owner can', !bx[6].bank && !bx[6].card, JSON.stringify(bx[6]));
  ok('no card password line until you have a card', await ev(() => !document.querySelector('[data-cardpw]')));
  await clear();
  await ev(() => { const s = document.querySelector('[data-afield="1:kind"]'); s.value = 'credit card'; s.dispatchEvent(new Event('change')); });
  await settle(600);
  bx = await boxes();
  ok('changing the kind to credit card: saved, and the box changes there and then',
    (await accWrites()).some(w => w.patch.kind === 'credit card') && !bx[1].bank && /Add the card number/.test(bx[1].card), JSON.stringify(bx[1]));
  ok('  the account stays open', await ev(() => !document.querySelector('[data-arow="1"]').classList.contains('accmini')));
  await ev(() => { const s = document.querySelector('[data-afield="1:kind"]'); s.value = 'current'; s.dispatchEvent(new Event('change')); });
  await settle(600);
  bx = await boxes();
  ok('  and back to current: the bank boxes are back', bx[1].bank === ALL4 && /Add a debit card/.test(bx[1].card), JSON.stringify(bx[1]));

  // ---------------------------------------------------------------
  console.log('\nAdding a credit card\'s number: the first card makes the card password');
  await clear();
  await p.click('[data-acadd="3"]'); await settle(200);
  let st = await ev(() => { const b = $('cardLockBox'); return b && { form: !!b.querySelector('form'), title: b.querySelector('.dsec').textContent,
    ins: [...b.querySelectorAll('input')].map(i => i.name + ':' + i.getAttribute('autocomplete') + ':' + (i.getAttribute('inputmode') || '')),
    text: b.innerText }; });
  ok('Add the card number opens a box for the number and the expiry date, named for the card', st && /Amex Gold/.test(st.title)
    && st.ins.join(',') === 'n:off:numeric,x:off:numeric,who:off:', JSON.stringify(st));
  ok('  no form, so Chrome doesn\'t offer to keep the card itself', st && !st.form);
  ok('  it never asks for the 3-digit security code, and says so', st && /security code on the back is never asked for or saved/.test(st.text)
    && !/cvc|cvv|csc/i.test(st.ins.join()), st && st.text);
  await p.fill('#cardLockBox [name="n"]', '3782 8224 63');
  await p.click('#cardLockBox .go'); await settle(150);
  ok('too short a number is turned back', /usually 15 or 16 numbers/.test(await said()) && await ev(() => !!$('cardLockBox')), await said());
  await p.fill('#cardLockBox [name="n"]', '3782-822463-10005'); await p.fill('#cardLockBox [name="x"]', '13/29');
  await p.click('#cardLockBox .go'); await settle(150);
  ok('so is a 13th month', /like 08\/29/.test(await said()) && await ev(() => !!$('cardLockBox')), await said());
  await p.fill('#cardLockBox [name="x"]', '0829');
  await p.click('#cardLockBox [name="n"]'); await settle(50);
  ok('  the expiry goes into MM/YY as you move on', await ev(() => document.querySelector('#cardLockBox [name="x"]').value) === '08/29');
  await p.click('#cardLockBox [name="x"]'); await settle(50);
  ok('  and an American Express number into 4, 6 and 5', await ev(() => document.querySelector('#cardLockBox [name="n"]').value) === '3782 822463 10005');
  await p.click('#cardLockBox .go'); await settle(250);
  st = await ev(() => { const b = $('cardLockBox'); return b && { form: !!b.querySelector('form'), title: b.querySelector('.dsec').textContent, text: b.innerText,
    user: (b.querySelector('[name="username"]') || {}).value, pw: [...b.querySelectorAll('input[type="password"]')].map(i => i.getAttribute('autocomplete')) }; });
  ok('Next: choose a card password, in a form Chrome can save to Google Password Manager', st && st.form && /Choose a card password/.test(st.title)
    && st.user === 'MY Life card password' && st.pw.join() === 'new-password,new-password', JSON.stringify(st));
  ok('  saying one password does every card, a replacement too', st && /One password does every card of yours, a replacement card too/.test(st.text));
  ok('  nothing saved yet', (await accWrites()).length === 0);
  await p.fill('#cardLockBox [name="pw"]', 'short'); await p.fill('#cardLockBox [name="pw2"]', 'short');
  await p.click('#cardLockBox .go'); await settle(150);
  ok('a password under 8 characters is turned back', /at least 8/.test(await said()));
  await p.fill('#cardLockBox [name="pw"]', PW1); await p.fill('#cardLockBox [name="pw2"]', PW1 + 'x');
  await p.click('#cardLockBox .go'); await settle(150);
  ok('  and two that don\'t match', /do not match/.test(await said()));
  await p.fill('#cardLockBox [name="pw2"]', PW1);
  await p.click('#cardLockBox .go');
  await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[data-ccode]'), null, { timeout: 15000 });
  st = await ev(() => { const b = $('cardLockBox'); return { code: b.querySelector('[data-ccode]').textContent, text: b.innerText,
    cancel: !!b.querySelector('[data-cno]'), ok: b.querySelector('.go').textContent }; });
  const CODE1 = st.code;
  ok('then the recovery code, shown this once: 20 letters and numbers in fours, nothing to mix up', CODE_RE.test(CODE1), CODE1);
  ok('  saying to keep it in the note on MY Life card password in Google Password Manager, or on paper', /note on “MY Life card password” in Google Password Manager/.test(st.text)
    && /write it down/.test(st.text) && /not shown again/.test(st.text), st.text);
  ok('  with Copy it, and no Cancel: only I have saved it closes it', /Copy it/.test(st.text) && !st.cancel && st.ok === 'I have saved it');
  await ev(() => $('cardLockBox').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  ok('  tapping outside it doesn\'t lose it', await ev(() => !!$('cardLockBox')));
  let w = await accWrites();
  const lock1 = w.length && w[0].patch.card_lock;
  ok('the card is saved before the code shows: just its last 4 plain', w.length === 1 && w[0].patch.card_last4 === '0005'
    && w[0].where.some(x => x[1] === 'id' && x[2] === 3), JSON.stringify(w.map(x => x.patch.card_last4)));
  const blob = JSON.stringify(w);
  ok('  and nothing else readable: not the number, the expiry, the password or the recovery code',
    !blob.includes(AMEX) && !blob.includes('822463') && !blob.includes('08/29') && !blob.includes(PW1)
    && !blob.includes(CODE1) && !blob.includes(CODE1.replace(/-/g, '')), blob.slice(0, 200));
  ok('  the lock holds the card key twice, by password and by recovery code, and the card',
    lock1 && lock1.v === 2 && lock1.kid && lock1.ps && lock1.pw && lock1.rs && lock1.rc && lock1.cards.length === 1 && lock1.cards[0].d
    && lock1.cards[0].l4 === '0005' && lock1.cards[0].who === 'Barry' && lock1.pi === 600000 && lock1.ri === 600000,
    JSON.stringify(lock1).slice(0, 200));
  await p.click('#cardLockBox .go'); await settle(500);
  ok('I have saved it: the box goes and it says Card saved', await ev(() => !$('cardLockBox')) && /Card saved/.test(await said()), await said());
  bx = await boxes();
  ok('the card shows as **** **** **** 0005, Expires **/**, with Show', /\*\*\*\* \*\*\*\* \*\*\*\* 0005/.test(bx[3].card) && /Expires \*\*\/\*\*/.test(bx[3].card)
    && /Show/.test(bx[3].card) && /Change the card/.test(bx[3].card) && /Remove it/.test(bx[3].card), bx[3].card);
  ok('under the accounts: Change the card password, Make a new recovery code', await ev(() => !!document.querySelector('[data-cardpw]')
    && !!document.querySelector('[data-cardcode]') && /saved in Google Password Manager as “MY Life card password”/.test($('setBody').textContent.replace(/\s+/g, ' '))));
  const fit = await ev(() => { const r = document.querySelector('[data-acard="3"]'); const n = r.querySelector('.cardnum').getBoundingClientRect(),
    s = r.querySelector('[data-acshow]').getBoundingClientRect(), box = r.closest('.accbox').getBoundingClientRect();
    return { same: Math.abs((n.top + n.bottom) / 2 - (s.top + s.bottom) / 2) < 6, inside: s.right <= box.right, size: getComputedStyle(r.querySelector('.cardnum')).fontSize }; });
  ok('  the number large, with Show beside it, inside the box', fit.same && fit.inside && parseFloat(fit.size) >= 18, JSON.stringify(fit));

  // ---------------------------------------------------------------
  console.log('\nShowing it: the card password, then a minute');
  await ev(() => cardForget());
  await p.click('[data-acshow^="3:"]'); await settle(200);
  st = await ev(() => { const b = $('cardLockBox'); return b && { form: !!b.querySelector('form'), user: (b.querySelector('[name="username"]') || {}).value,
    auto: (b.querySelector('[name="pw"]') || {}).autocomplete, forgot: /Forgotten password\?/.test(b.innerText) }; });
  ok('Show asks for the card password, a form Chrome fills in', st && st.form && st.user === 'MY Life card password' && st.auto === 'current-password', JSON.stringify(st));
  ok('  with Forgotten password? as it is your own card', st && st.forgot);
  await p.fill('#cardLockBox [name="pw"]', 'wrong password');
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => /That is not it/.test(window.__said.join()), null, { timeout: 15000 });
  ok('the wrong one: That is not it, and the box stays', await ev(() => !!$('cardLockBox') && document.querySelector('#cardLockBox [name="pw"]').value === ''));
  // A minute is a long time in a test: the minute is made shorter here.
  await ev(() => { window.__st = window.setTimeout; window.setTimeout = (f, ms, ...a) => window.__st(f, ms === 60000 ? 1500 : ms, ...a); });
  await p.fill('#cardLockBox [name="pw"]', PW1);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => !$('cardLockBox'), null, { timeout: 15000 }); await settle(100);
  bx = await boxes();
  ok('the right one: the whole number in 4-6-5 and the expiry date, and Hide', /3782 822463 10005/.test(bx[3].card) && /Expires 08\/29/.test(bx[3].card) && /Hide/.test(bx[3].card), bx[3].card);
  await settle(1700);
  bx = await boxes();
  ok('a minute on, it is hidden again by itself', /\*\*\*\* \*\*\*\* \*\*\*\* 0005/.test(bx[3].card) && /Expires \*\*\/\*\*/.test(bx[3].card), bx[3].card);
  ok('  and the card key is forgotten, so the password is needed again', await ev(() => Object.keys(CARD_KEYS).length === 0));
  ok('  nowhere on the page or in what the app holds is the number left', await ev(n => !document.body.innerHTML.includes('822463')
    && !JSON.stringify(ACCOUNTS).includes(n), AMEX));
  await ev(() => { window.setTimeout = window.__st; });
  await p.click('[data-acshow^="3:"]'); await settle(150);
  await p.fill('#cardLockBox [name="pw"]', PW1);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => !$('cardLockBox'), null, { timeout: 15000 }); await settle(100);
  await p.click('[data-acshow^="3:"]'); await settle(100);
  ok('Hide hides it at once', /\*\*\*\* 0005/.test((await boxes())[3].card));
  await p.click('[data-acshow^="3:"]'); await settle(150);
  ok('  and Show within the minute doesn\'t ask again', await ev(() => !$('cardLockBox')) && /3782 822463 10005/.test((await boxes())[3].card));
  await ev(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; });
  await settle(100);
  ok('the app going into the background hides it and forgets the key', /\*\*\*\* 0005/.test((await boxes())[3].card)
    && await ev(() => Object.keys(CARD_KEYS).length === 0));

  // ---------------------------------------------------------------
  console.log('\nA second card: the same card password');
  await clear();
  await p.click('[data-acadd="7"]'); await settle(200);
  st = await ev(() => { const b = $('cardLockBox'); return b && { title: b.querySelector('.dsec').textContent, pw: !!b.querySelector('[name="pw"]') }; });
  ok('Add the card number on another card asks for the card password first', st && /Card password/.test(st.title) && st.pw, JSON.stringify(st));
  await p.fill('#cardLockBox [name="pw"]', PW1);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[name="n"]'), null, { timeout: 15000 });
  await p.fill('#cardLockBox [name="n"]', VISA); await p.fill('#cardLockBox [name="x"]', '12/27');
  ok('  then the number, with Save rather than Next', await ev(() => document.querySelector('#cardLockBox .go').textContent) === 'Save');
  await p.click('#cardLockBox .go'); await settle(600);
  ok('  saved, with no new password and no recovery code to see', await ev(() => !$('cardLockBox')) && /Card saved/.test(await said()), await said());
  w = await accWrites();
  const lock7 = w.length && w[0].patch.card_lock;
  ok('  the same card key, the same password lock, its own card', w.length === 1 && lock7.kid === lock1.kid && lock7.ps === lock1.ps
    && JSON.stringify(lock7.pw) === JSON.stringify(lock1.pw) && JSON.stringify(lock7.cards[0].d) !== JSON.stringify(lock1.cards[0].d) && w[0].patch.card_last4 === '1111', JSON.stringify(w).slice(0, 300));
  ok('  four groups of four once shown', await ev(async () => { const a = accOf(7); return fmtCardNo((await cardRead(a, cardList(a)[0])).n); }) === '4111 1111 1111 1111');

  console.log('\nChanging a card (a replacement): the number checks itself');
  await clear();
  await p.click('[data-acset^="7:"]'); await settle(200);
  st = await ev(() => ({ n: document.querySelector('#cardLockBox [name="n"]').value, x: document.querySelector('#cardLockBox [name="x"]').value }));
  ok('Change the card (within the minute) opens straight on the number and expiry as they are', st.n === '4111 1111 1111 1111' && st.x === '12/27', JSON.stringify(st));
  await p.fill('#cardLockBox [name="n"]', '4111 1111 1111 1112');
  dismissNext = true; native.length = 0;
  await p.click('#cardLockBox .go'); await settle(200);
  ok('a number that doesn\'t add up (Luhn) is questioned, and No leaves the box open', /doesn’t add up/.test(native.join()) && await ev(() => !!$('cardLockBox')), native.join());
  await p.fill('#cardLockBox [name="n"]', VISA2); await p.fill('#cardLockBox [name="x"]', '3/30');
  await p.click('#cardLockBox .go'); await settle(600);
  w = await accWrites();
  ok('the new number saved, with its own last 4: Card changed', w.length === 1 && w[0].patch.card_last4 === '1881' && /Card changed/.test(await said()), await said());
  ok('  and the expiry 3/30 kept as 03/30', await ev(async () => (await cardRead(accOf(7), cardList(accOf(7))[0])).x) === '03/30');

  // ---------------------------------------------------------------
  console.log('\nChanging the card password');
  await clear();
  await p.click('[data-cardpw]'); await settle(200);
  ok('Change the card password asks for the one you have now, even within the minute', await ev(() => !!$('cardLockBox')
    && /Card password/.test($('cardLockBox').querySelector('.dsec').textContent)));
  await p.fill('#cardLockBox [name="pw"]', PW1);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[name="pw2"]'), null, { timeout: 15000 });
  await p.fill('#cardLockBox [name="pw"]', PW2); await p.fill('#cardLockBox [name="pw2"]', PW2);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => !$('cardLockBox'), null, { timeout: 15000 }); await settle(400);
  w = await accWrites();
  const ids = w.map(x => x.where.find(y => y[1] === 'id')[2]).sort().join();
  ok('a new password goes on every card of yours: New card password saved', ids === '3,7' && /New card password saved/.test(await said()), ids + ' / ' + await said());
  ok('  only the password lock changes; the cards and the recovery code stay', w.every(x => x.patch.card_lock.ps !== lock1.ps
    && x.patch.card_lock.rs === lock1.rs && Object.keys(x.patch).join() === 'card_lock'));
  const opens = (id, s, byCode) => ev(async ([id, s, byCode]) => !!await cardOpenRing(cardRing(accOf(id).card_lock), s, byCode), [id, s, byCode]);
  ok('  the old password no longer opens them; the new one does', !await opens(3, PW1) && await opens(3, PW2) && await opens(7, PW2));
  ok('  the card itself is untouched', await ev(async () => (await cardRead(accOf(3), cardList(accOf(3))[0])).n) === AMEX);

  // ---------------------------------------------------------------
  console.log('\nForgotten the card password: the recovery code');
  await clear(); await ev(() => cardForget());
  await p.click('[data-acshow^="3:"]'); await settle(200);
  await p.click('#cardLockBox [data-clink]'); await settle(200);
  st = await ev(() => { const b = $('cardLockBox'); return b && { title: b.querySelector('.dsec').textContent, text: b.innerText,
    ins: [...b.querySelectorAll('input')].map(i => i.name) }; });
  ok('Forgotten password? asks for the recovery code', st && /Forgotten the card password/.test(st.title) && st.ins.join() === 'code', JSON.stringify(st));
  await p.fill('#cardLockBox [name="code"]', 'ABCD-EFGH-JKMN-PQRS-TUVW');
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => /does not fit/.test(window.__said.join()), null, { timeout: 15000 });
  ok('a code that isn\'t yours: does not fit, and the box stays', await ev(() => !!$('cardLockBox')));
  await p.fill('#cardLockBox [name="code"]', ' ' + CODE1.toLowerCase().replace(/-/g, ' ') + ' ');
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[name="pw2"]'), null, { timeout: 15000 });
  ok('yours (typed small, with spaces) opens it, then: choose a new card password', await ev(() => /Choose a new card password/.test($('cardLockBox').textContent)));
  await p.fill('#cardLockBox [name="pw"]', PW3); await p.fill('#cardLockBox [name="pw2"]', PW3);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => !$('cardLockBox'), null, { timeout: 15000 }); await settle(200);
  ok('  saved on every card, and saying the recovery code still works', (await accWrites()).length === 2 && /The recovery code still works/.test(await said()), await said());
  ok('  and the card it was asked for shows', /3782 822463 10005/.test((await boxes())[3].card));
  ok('  the new password opens them, the one before doesn\'t', await opens(7, PW3) && !await opens(7, PW2));

  // ---------------------------------------------------------------
  console.log('\nA new recovery code');
  await clear(); native.length = 0;
  await p.click('[data-cardcode]'); await settle(200);
  await p.fill('#cardLockBox [name="pw"]', PW3);
  await p.click('#cardLockBox .go');
  await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[data-ccode]'), null, { timeout: 15000 });
  const CODE2 = await ev(() => $('cardLockBox').querySelector('[data-ccode]').textContent);
  ok('Make a new recovery code: the password, Are you sure, then a new code shown once', /stops working/.test(native.join()) && CODE_RE.test(CODE2) && CODE2 !== CODE1, CODE2);
  await p.click('#cardLockBox .go'); await settle(500);
  w = await accWrites();
  ok('  on every card of yours; the password lock stays as it was', w.length === 2 && w.every(x => x.patch.card_lock.rs !== lock1.rs
    && x.patch.card_lock.ps === w[0].patch.card_lock.ps), JSON.stringify(w.map(x => x.patch.card_lock.rs)));
  ok('  the old code no longer opens them; the new one does', !await opens(3, CODE1, true) && await opens(3, CODE2, true) && await opens(7, CODE2, true));

  // ---------------------------------------------------------------
  console.log('\nA card shared with you');
  await ev(async () => {
    const made = await cardNewRing('sandras pw 1');
    const d = await cardSeal(made.k.key, new TextEncoder().encode(JSON.stringify({ n: '5555555555554444', x: '01/28' })));
    Object.assign(window.__rows.accounts.find(x => x.id === 6), { card_lock: Object.assign({}, made.ring, { d }), card_last4: '4444' });
    cardForget(); await loadMoney(); openSettings('Finances'); });
  await settle(400);
  await ev(() => document.querySelectorAll('.accmini').forEach(r => accBoxOpen(r, true)));
  bx = await boxes();
  ok('it shows as **** **** **** 4444 with Show, but no Change or Remove: only its owner can', /\*\*\*\* 4444/.test(bx[6].card)
    && /Show/.test(bx[6].card) && !/Change the card|Remove it/.test(bx[6].card), bx[6].card);
  await p.click('[data-acshow^="6:"]'); await settle(200);
  st = await ev(() => { const b = $('cardLockBox'); return { user: b.querySelector('[name="username"]').value, text: b.innerText }; });
  ok('Show asks for the card password of whoever shares it, saved under a name of its own', st.user === 'Card password for Sandra Visa'
    && /Ask them for it/.test(st.text) && !/Forgotten password/.test(st.text), JSON.stringify(st));
  await p.fill('#cardLockBox [name="pw"]', PW3);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => /That is not it/.test(window.__said.join()), null, { timeout: 15000 });
  ok('  your own card password doesn\'t open it', await ev(() => !!$('cardLockBox')));
  await p.fill('#cardLockBox [name="pw"]', 'sandras pw 1');
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => !$('cardLockBox'), null, { timeout: 15000 }); await settle(100);
  ok('  theirs does', /5555 5555 5555 4444/.test((await boxes())[6].card) && /Expires 01\/28/.test((await boxes())[6].card));
  ok('a card password line only for your own cards: Change the card password is still about yours', await ev(() => cardRing(cardMyFirst().card_lock).kid !== cardRing(accOf(6).card_lock).kid));

  // ---------------------------------------------------------------
  console.log('\nTwo debit cards on one current account (ML440)');
  await clear(); await ev(() => cardForget());
  await p.click('[data-acadd="1"]'); await settle(200);
  ok('Add a debit card on a current account asks for your card password first', await ev(() => !!document.querySelector('#cardLockBox [name="pw"]')));
  await p.fill('#cardLockBox [name="pw"]', PW3);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[name="n"]'), null, { timeout: 15000 });
  st = await ev(() => ({ who: document.querySelector('#cardLockBox [name="who"]').value, ph: document.querySelector('#cardLockBox [name="who"]').placeholder,
    title: $('cardLockBox').querySelector('.dsec').textContent }));
  ok('  then the card, named for the account, with Whose card filled in as you for the first one', /Barclays Current/.test(st.title) && st.who === 'Barry'
    && st.ph === 'The name on it', JSON.stringify(st));
  await p.fill('#cardLockBox [name="n"]', DEBIT1); await p.fill('#cardLockBox [name="x"]', '05/28');
  await p.click('#cardLockBox .go'); await settle(600);
  w = await accWrites();
  let l1 = w.length && w[0].patch.card_lock;
  ok('saved on the account, locked with the same card key as your other cards', w.length === 1 && l1.v === 2 && l1.cards.length === 1
    && l1.cards[0].who === 'Barry' && l1.cards[0].l4 === '5556' && w[0].patch.card_last4 === '5556'
    && l1.kid === lock1.kid, JSON.stringify(w).slice(0, 300));
  bx = await boxes();
  ok('  it shows Barry and **** **** **** 5556, with + Add another card', /Barry/.test(bx[1].card) && /\*\*\*\* \*\*\*\* \*\*\*\* 5556/.test(bx[1].card)
    && /\+ Add another card/.test(bx[1].card) && bx[1].bank === ALL4, bx[1].card);
  await clear();
  await p.click('[data-acadd="1"]'); await settle(200);
  st = await ev(() => ({ n: !!document.querySelector('#cardLockBox [name="n"]'), who: document.querySelector('#cardLockBox [name="who"]').value }));
  ok('+ Add another card (within the minute): straight to the card, Whose card left empty', st.n && st.who === '', JSON.stringify(st));
  await p.fill('#cardLockBox [name="n"]', DEBIT2); await p.fill('#cardLockBox [name="x"]', '09/27'); await p.fill('#cardLockBox [name="who"]', 'Sandra');
  await p.click('#cardLockBox .go'); await settle(600);
  w = await accWrites();
  l1 = w.length && w[0].patch.card_lock;
  ok('the second card goes on the same account: both kept, each with its own name and last 4', w.length === 1 && l1.cards.length === 2
    && l1.cards.map(c => c.who + ' ' + c.l4).join(', ') === 'Barry 5556, Sandra 4444' && w[0].patch.card_last4 === '5556 4444'
    && l1.cards[0].i !== l1.cards[1].i, JSON.stringify(l1.cards.map(c => [c.i, c.who, c.l4])));
  const two = await ev(() => { const r = document.querySelector('[data-acard="1"]'); return { lbl: r.querySelector('.cardlbl').textContent.trim(),
    ones: [...r.querySelectorAll('.cardone')].map(o => o.innerText.replace(/\s+/g, ' ').trim()) }; });
  ok('  shown under Cards, one after the other, each with its own Show, Change the card and Remove it', /^Cards/.test(two.lbl) && two.ones.length === 2
    && /^Barry \*\*\*\* \*\*\*\* \*\*\*\* 5556 Show Expires \*\*\/\*\* Change the card Remove it$/.test(two.ones[0])
    && /^Sandra \*\*\*\* \*\*\*\* \*\*\*\* 4444 Show/.test(two.ones[1]), JSON.stringify(two));
  const sid = l1.cards[1].i, bid = l1.cards[0].i;
  await p.click(`[data-acshow="1:${sid}"]`); await settle(200);
  const sh = await ev(() => [...document.querySelectorAll('[data-acard="1"] .cardone')].map(o => o.innerText.replace(/\s+/g, ' ')));
  ok('Show on Sandra\'s card shows hers, and only hers', /5555 5555 5555 4444/.test(sh[1]) && /Expires 09\/27/.test(sh[1]) && /\*\*\*\* 5556/.test(sh[0]), JSON.stringify(sh));
  await clear(); native.length = 0; dismissNext = true;
  await p.click('[data-acadd="1"]'); await settle(200);
  await p.fill('#cardLockBox [name="n"]', DEBIT2);
  await p.click('#cardLockBox .go'); await settle(200);
  ok('adding a card the account already has (the same last 4) asks first, and No leaves it', /already has a card ending 4444/.test(native.join())
    && await ev(() => !!$('cardLockBox')) && (await accWrites()).length === 0, native.join());
  await p.click('#cardLockBox [data-cno]'); await settle(100);
  await clear();
  await p.click(`[data-acset="1:${bid}"]`); await settle(200);
  st = await ev(() => ({ n: document.querySelector('#cardLockBox [name="n"]').value, x: document.querySelector('#cardLockBox [name="x"]').value,
    who: document.querySelector('#cardLockBox [name="who"]').value }));
  ok('Change the card on Barry\'s opens on his: number, expiry and name', st.n === '4000 0566 5566 5556' && st.x === '05/28' && st.who === 'Barry', JSON.stringify(st));
  await p.fill('#cardLockBox [name="x"]', '06/29');
  await p.click('#cardLockBox .go'); await settle(600);
  w = await accWrites();
  const l2 = w.length && w[0].patch.card_lock;
  ok('  saved: only his card changes; Sandra\'s stays exactly as it was', w.length === 1 && l2.cards.length === 2 && l2.cards[0].i === bid
    && JSON.stringify(l2.cards[0].d) !== JSON.stringify(l1.cards[0].d) && JSON.stringify(l2.cards[1]) === JSON.stringify(l1.cards[1])
    && await ev(async ([i]) => { const a = accOf(1); return (await cardRead(a, cardOf(a, i))).x; }, [bid]) === '06/29', JSON.stringify(w).slice(0, 200));
  await clear(); native.length = 0;
  await p.click(`[data-acdrop="1:${sid}"]`); await settle(600);
  w = await accWrites();
  ok('Remove it on Sandra\'s asks first, by name, and takes only hers', /Remove Sandra’s card ending 4444 from "Barclays Current"/.test(native.join())
    && w.length === 1 && w[0].patch.card_lock.cards.length === 1 && w[0].patch.card_lock.cards[0].who === 'Barry' && w[0].patch.card_last4 === '5556', native.join());
  bx = await boxes();
  ok('  leaving Barry\'s, under Card number again', /^Card number/.test(bx[1].card) && /Barry/.test(bx[1].card) && !/Sandra/.test(bx[1].card), bx[1].card);

  console.log('\nA card saved before this (one card, the first way of saving it)');
  await ev(async () => { const r = window.__rows.accounts.find(x => x.id === 3), l = r.card_lock;
    r.card_lock = Object.assign(cardRing(l), { v: 1, d: l.cards[0].d }); r.card_last4 = '0005';
    cardForget(); await loadMoney(); openSettings('Finances'); });
  await settle(400);
  await ev(() => document.querySelectorAll('.accmini').forEach(r => accBoxOpen(r, true)));
  bx = await boxes();
  ok('still shows as **** **** **** 0005 with Show', /\*\*\*\* \*\*\*\* \*\*\*\* 0005/.test(bx[3].card) && /Show/.test(bx[3].card), bx[3].card);
  await p.click('[data-acshow^="3:"]'); await settle(150);
  await p.fill('#cardLockBox [name="pw"]', PW3);
  await p.click('#cardLockBox .go'); await p.waitForFunction(() => !$('cardLockBox'), null, { timeout: 15000 }); await settle(100);
  ok('  and opens with the card password', /3782 822463 10005/.test((await boxes())[3].card));
  await clear();
  await p.click('[data-acadd="3"]'); await settle(200);
  await p.fill('#cardLockBox [name="n"]', VISA); await p.fill('#cardLockBox [name="who"]', 'Sandra');
  await p.click('#cardLockBox .go'); await settle(600);
  w = await accWrites();
  ok('adding a second card to it keeps the first, now saved the new way', w.length === 1 && w[0].patch.card_lock.v === 2 && !w[0].patch.card_lock.d
    && w[0].patch.card_lock.cards.map(c => c.i + ' ' + c.l4).join().startsWith('c0 0005,') && w[0].patch.card_last4 === '0005 1111',
    JSON.stringify(w[0] && w[0].patch.card_lock.cards.map(c => [c.i, c.who, c.l4])));
  ok('  and both open', await ev(async () => { const a = accOf(3); return (await Promise.all(cardList(a).map(c => cardRead(a, c)))).map(v => v && v.n).join(); })
    === AMEX + ',' + VISA);

  // ---------------------------------------------------------------
  console.log('\nRemoving a card number, and step 72 not run yet');
  await clear(); native.length = 0;
  await p.click('[data-acdrop^="7:"]'); await settle(500);
  w = await accWrites();
  ok('Remove it asks first, then clears the number and its last 4', /The account and its transactions stay/.test(native.join())
    && w.length === 1 && w[0].patch.card_lock === null && w[0].patch.card_last4 === null, JSON.stringify(w));
  ok('  and the account is back to Add the card number', /Add the card number/.test((await boxes())[7].card));
  await clear(); await ev(() => { window.__failCard = true; });
  ok('somebody else\'s credit card has no Add the card number', await ev(() => !document.querySelector('[data-acadd="8"]')
    && !!document.querySelector('[data-arow="8"]')));
  await p.click('[data-acadd="7"]'); await settle(200);
  await p.fill('#cardLockBox [name="pw"]', PW3).catch(() => {});
  if (await ev(() => !!document.querySelector('#cardLockBox [name="pw"]'))) {
    await p.click('#cardLockBox .go'); await p.waitForFunction(() => $('cardLockBox') && $('cardLockBox').querySelector('[name="n"]'), null, { timeout: 15000 }); }
  await p.fill('#cardLockBox [name="n"]', VISA);
  await p.click('#cardLockBox .go'); await settle(500);
  ok('before step 72 is run, saving a card says so', /need step 72 run in Supabase first/.test(await said()), await said());
  await ev(() => { window.__failCard = false; });

  // ---------------------------------------------------------------
  console.log('\nThe pieces');
  const pieces = await ev(AMEX => ({
    amex: fmtCardNo(AMEX), visa: fmtCardNo('4111-1111-1111-1111'),
    luhn: [cardNoOk(AMEX), cardNoOk('4111111111111111'), cardNoOk('4111111111111112'), cardNoOk('1234')],
    exp: ['8/29', '0829', '08/2029', '08-29', '13/29', ''].map(fmtCardExp),
    expOk: ['08/29', '12/30', '13/29', '00/29', '8/29'].map(cardExpOk),
    codes: Array.from({ length: 300 }, cardNewCode), norm: cardCodeNorm(' abcd-efgh jkmn ') }), AMEX);
  ok('American Express in 4-6-5, every other card in fours', pieces.amex === '3782 822463 10005' && pieces.visa === '4111 1111 1111 1111', pieces.amex + ' / ' + pieces.visa);
  ok('the Luhn check: good numbers pass, a changed one and a short one don\'t', pieces.luhn.join() === 'true,true,false,false', pieces.luhn.join());
  ok('the expiry tidied to MM/YY however it is typed; anything else kept as typed to be turned back', pieces.exp.join() === '08/29,08/29,08/29,08/29,13/29,', pieces.exp.join());
  ok('  and only months 01 to 12 pass', pieces.expOk.join() === 'true,true,false,false,false', pieces.expOk.join());
  const chars = new Set(pieces.codes.join('').replace(/-/g, ''));
  ok('recovery codes: all different, never an I, L, O, 0 or 1', new Set(pieces.codes).size === 300 && pieces.codes.every(c => CODE_RE.test(c))
    && ![...'ILO01'].some(c => chars.has(c)) && chars.size === 31, chars.size);
  ok('  typed back in small letters with spaces, still the same code', pieces.norm === 'ABCDEFGHJKMN');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok('the page asks for no security code anywhere (cc-csc)', !/cc-csc|name="cvc"|name="cvv"/i.test(html));

  // ---------------------------------------------------------------
  console.log('\nHelp');
  const help = html.slice(html.indexOf('A card number is locked'), html.indexOf('A card number is locked') + 600);
  ok('Help explains the card password, the minute, the recovery code and the security code', /card password/.test(help)
    && /for a minute/.test(help) && /recovery code/.test(help) && /never saved/.test(help), help.slice(0, 120));

  console.log(errors.length ? '\nErrors:\n' + errors.join('\n') : '\nNo page errors');
  ok('no page errors', errors.length === 0);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
})();
