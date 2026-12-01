// ML443 (1 Dec 2026): the Transaction screen made compact, Qty gone, and
// + New category… on every line's Category list.
const { chromium } = require('playwright');
const path = require('path');
const errors = [];
let pass = 0, fail = 0;
const ok = (what, cond, extra='') => {
  if (cond) { pass++; console.log('  ✓ ' + what); }
  else { fail++; console.log('  ✗ ' + what + (extra ? '  <- ' + extra : '')); }
};
const settle = (p, ms=400) => p.waitForTimeout(ms);

// An imported row like Barry's: the bank said 8.20 and nothing else.
async function open(b, w, h) {
  const p = await b.newPage({ viewport:{ width:w, height:h } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { const t = m.text();
    if (m.type()==='error' && !/ERR_FILE_NOT_FOUND|ERR_TUNNEL|ServiceWorker/i.test(t))
      errors.push('CONSOLE: ' + t); });
  p.on('dialog', d => d.accept());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await settle(p, 900);
  await p.evaluate(() => {
    window.__rows.transactions.push(
      { id:90, account_id:1, tdate:'2026-11-27', kind:'expense', pay_method:null,
        payee_id:null, total:-8.2, business:false, reconciled:false, photos:[],
        reference:'JD WETHERSPOONS ON 26 NOV CPM', bank_ref:'2026-11-27|-8.2',
        imported_at:'2026-11-30T12:00:00Z' },
      // Saved before ML443: three at 2.50, and a 1.00 discount as a minus quantity.
      { id:91, account_id:1, tdate:'2026-11-20', kind:'expense', pay_method:'debit card',
        payee_id:null, total:-6.5, business:false, reconciled:false, photos:[] },
      { id:92, account_id:1, tdate:'2026-11-21', kind:'income', pay_method:'transfer',
        payee_id:null, total:5, business:false, reconciled:false, photos:[] });
    window.__rows.transaction_items.push(
      { id:90, transaction_id:90, category_id:null, description:'J.D WETHERSPOONS',
        qty:1, amount:-8.2, line_total:-8.2, business:false, sort:0 },
      { id:91, transaction_id:91, category_id:1, description:'Milk', qty:3, amount:-2.5,
        line_total:-7.5, business:false, sort:0 },
      { id:92, transaction_id:91, category_id:1, description:'Money off', qty:-1, amount:-1,
        line_total:1, business:false, sort:1 },
      { id:93, transaction_id:92, category_id:null, description:'Prize', qty:1, amount:5,
        line_total:5, business:false, sort:0 });
    window.__rows.categories.push(
      { id:7, code:'440', name:'Competition prizes', kind:'income', business:false, sort:5, active:true });
  });
  await p.evaluate(() => openMoney());
  await settle(p, 500);
  return p;
}
const box = (p, sel) => p.evaluate(s => { const e = document.querySelector(s);
  if (!e) return null; const r = e.getBoundingClientRect();
  return { l:r.left, t:r.top, r:r.right, b:r.bottom }; }, sel);
const sameRow = (a, b) => a && b && Math.abs(a.t - b.t) < 4;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });

  // ---------------------------------------------------------------
  console.log('\nOn a phone (412 wide, Barry\'s Oppo)');
  let p = await open(b, 412, 860);
  await p.evaluate(() => editTxn(90)); await settle(p, 600);
  ok('What it was for starts on the first screen', await p.evaluate(() => {
    const h = [...document.querySelectorAll('#moneyEdBody h3')].find(x => x.textContent === 'What it was for');
    return h && h.getBoundingClientRect().top < 560; }));
  ok('  and so do its line and the total', ((await box(p, '#txTotal')) || {}).b < 800,
    JSON.stringify(await box(p, '#txTotal')));
  ok('Date and How share a row', sameRow(await box(p, '#txDate'), await box(p, '#txMethod')));
  ok('Business sits beside each line\'s Description (ML455)', sameRow(await box(p, '[data-ld="0"]'), await box(p, '.lrow .lbiz')));
  ok('each label is over its box', await p.evaluate(() =>
    [...document.querySelectorAll('.txf > label, .txf > div')].every(f =>
      f.firstChild && f.querySelector('input,select,button') &&
      f.querySelector('input,select,button').getBoundingClientRect().top > f.getBoundingClientRect().top + 8)));
  ok('the money-moved button is slim, and above What it was for', await p.evaluate(() => {
    const b = $('txPair').getBoundingClientRect();
    const h = [...document.querySelectorAll('#moneyEdBody h3')].find(x => x.textContent === 'What it was for');
    return b.height < 50 && b.bottom <= h.getBoundingClientRect().top; }));
  ok('  with no help line under it', !/Joins it to the other side/.test(await p.textContent('#moneyEdBody')));
  ok('no Qty box any more', (await p.$$('[data-lq]')).length === 0);
  ok('the description goes along the top of the line, Business beside it (ML455)', await p.evaluate(() => {
    const d = document.querySelector('[data-ld="0"]').getBoundingClientRect();
    const c = document.querySelector('[data-lc="0"]').getBoundingClientRect();
    const z = document.querySelector('.lrow .lbiz').getBoundingClientRect();
    return d.bottom <= c.top + 1 && d.width >= c.width - 1 && Math.abs(z.top - d.top) < 6; }));
  ok('Category and the amount share the row under it',
    sameRow(await box(p, '[data-lc="0"]'), await box(p, '[data-la="0"]')));
  ok('the amount is the bank\'s', (await p.inputValue('[data-la="0"]')) === '8.2');
  ok('the total still says all accounted for', /all accounted for/.test(await p.textContent('#txLeft')));
  await p.screenshot({ path: path.join(__dirname, 'txn1201.png') });

  for (const [w, h] of [[320, 640], [360, 740], [412, 860]]) {
    const q = w === 412 ? p : await open(b, w, h);
    if (q !== p) { await q.evaluate(() => editTxn(90)); await settle(q, 600); }
    ok(`at ${w} wide nothing runs off the side`, await q.evaluate(() => {
      const body = $('moneyEdBody'), edge = body.getBoundingClientRect().right;
      return body.scrollWidth <= body.clientWidth &&
        [...body.querySelectorAll('.txf input, .txf select, .txf button, .lrow > *')]
          .every(e => e.getBoundingClientRect().right <= edge - 10); }));
    if (q !== p) await q.close();
  }

  // ---------------------------------------------------------------
  console.log('\n+ New category… on a line');
  const opts = await p.evaluate(() => [...document.querySelectorAll('[data-lc="0"] option')].map(o => o.textContent));
  ok('it is in the Category list, straight under Category… (since ML447)', opts[1] === '+ New category…', JSON.stringify(opts));
  await p.fill('[data-la="0"]', '8.20');
  await p.selectOption('[data-lc="0"]', 'new'); await settle(p, 300);
  ok('choosing it opens the New category box', await p.isVisible('#fcName'));
  ok('  with the name box ready to type in', await p.evaluate(() => document.activeElement && document.activeElement.id === 'fcName'));
  ok('  Expense chosen, as this is an expense', await p.getAttribute('[data-fck="expense"]', 'aria-pressed') === 'true');
  ok('  and Business not ticked, as the transaction isn\'t', !(await p.isChecked('#fcBiz')));
  ok('the line underneath is still Category…, not "new"', await p.evaluate(() =>
    document.querySelector('[data-lc="0"]').value === ''));
  await p.fill('#fcName', 'comp'); await settle(p, 150);
  ok('typing shows a category you already have', /Competition prizes/.test(await p.textContent('#fcHits')));
  ok('  marked when it doesn\'t belong on this one', /income only/.test(await p.textContent('#fcHits')));

  console.log('\nCancel changes nothing');
  await p.click('#fcCancel'); await settle(p, 200);
  ok('the box goes', !(await p.$('#fcName')));
  ok('the line has no category still', await p.evaluate(() => TXL[0].category_id === null));
  await p.selectOption('[data-lc="0"]', { label:'Diesel' });
  await p.selectOption('[data-lc="0"]', 'new'); await settle(p, 300);
  await p.click('#fcCancel'); await settle(p, 200);
  ok('a line that had Diesel keeps Diesel', await p.evaluate(() =>
    document.querySelector('[data-lc="0"]').selectedOptions[0].textContent === 'Diesel' && TXL[0].category_id === 2));

  console.log('\nMaking one with its code, type and business in one go');
  await p.evaluate(() => { window.__writes = []; });
  await p.selectOption('[data-lc="0"]', 'new'); await settle(p, 300);
  await p.fill('#fcName', 'Prizes');
  await p.fill('#fcCode', '450');
  await p.click('[data-fck="both"]');
  await p.check('#fcBiz');
  await p.click('#fcAdd'); await settle(p, 400);
  const ins = await p.evaluate(() => (window.__writes || []).filter(w => w.op === 'insert' && w.table === 'categories'));
  ok('one category is saved', ins.length === 1, JSON.stringify(ins));
  const row = ins[0] && ins[0].rows || {};
  ok('  with its name, code, type and business', row.name === 'Prizes' && row.code === '450'
    && row.kind === 'both' && row.business === true && row.created_by === 'me', JSON.stringify(row));
  ok('the box closes', !(await p.$('#fcName')));
  ok('the line now has it, code and all', await p.evaluate(() =>
    document.querySelector('[data-lc="0"]').selectedOptions[0].textContent === '450 — Prizes'));
  ok('what was typed in the line is kept', (await p.inputValue('[data-la="0"]')) === '8.2');
  ok('a business category ticks Business on that line', await p.isChecked('[data-lb="0"]'));
  ok('it is in every other line\'s list too', await p.evaluate(() => {
    $('txAddLine').click();
    return [...document.querySelectorAll('[data-lc="1"] option')].some(o => o.textContent === '450 — Prizes'); }));

  console.log('\nA name you already have is used, not made twice');
  await p.evaluate(() => { window.__writes = []; });
  await p.selectOption('[data-lc="1"]', 'new'); await settle(p, 300);
  await p.fill('#fcName', 'diesel');
  await p.press('#fcName', 'Enter'); await settle(p, 300);
  ok('nothing new is saved', await p.evaluate(() => !(window.__writes || []).some(w => w.op === 'insert')));
  ok('the line gets the Diesel you had', await p.evaluate(() => TXL[1].category_id === 2));

  console.log('\nOne from the wrong side is made Both first (with a yes)');
  await p.evaluate(() => { window.__writes = []; });
  await p.selectOption('[data-lc="1"]', 'new'); await settle(p, 300);
  await p.fill('#fcName', 'competition'); await settle(p, 150);
  await p.click('[data-fcuse="7"]'); await settle(p, 300);
  const up = await p.evaluate(() => (window.__writes || []).filter(w => w.op === 'update' && w.table === 'categories'));
  ok('it is changed to both', up.length === 1 && up[0].patch.kind === 'both', JSON.stringify(up));
  ok('and goes on the line', await p.evaluate(() =>
    document.querySelector('[data-lc="1"]').selectedOptions[0].textContent === '440 — Competition prizes'));

  console.log('\nSaving');
  await p.fill('[data-la="1"]', '0');
  await p.evaluate(() => { window.__writes = []; });
  await p.click('#moneyEdSave'); await settle(p, 600);
  const items = await p.evaluate(() => {
    const w = (window.__writes || []).filter(x => x.op === 'insert' && x.table === 'transaction_items').pop();
    return w ? w.rows : []; });
  ok('the line is saved with the new category', items.length === 1 && items[0].category_id > 7,
    JSON.stringify(items));
  ok('  as one amount, quantity 1, money out', items[0] && items[0].qty === 1 && items[0].amount === -8.2);

  // ---------------------------------------------------------------
  console.log('\nOlder lines with a quantity');
  await p.evaluate(() => editTxn(91)); await settle(p, 600);
  ok('three at 2.50 shows as 7.5', (await p.inputValue('[data-la="0"]')) === '7.5');
  ok('the minus-quantity discount keeps its minus', (await p.inputValue('[data-la="1"]')) === '-1');
  ok('the total is what it always was', (await p.textContent('#txTotal')) === '−£6.50',
    await p.textContent('#txTotal'));
  await p.evaluate(() => { window.__writes = []; });
  await p.click('#moneyEdSave'); await settle(p, 600);
  const old = await p.evaluate(() => {
    const w = (window.__writes || []).filter(x => x.op === 'insert' && x.table === 'transaction_items').pop();
    return w ? w.rows.map(r => [r.qty, r.amount]) : []; });
  ok('saved again, they add up the same', JSON.stringify(old) === JSON.stringify([[1, -7.5], [1, 1]]),
    JSON.stringify(old));

  console.log('\nOn an income');
  await p.evaluate(() => editTxn(92)); await settle(p, 600);
  ok('the amount shows the right way round', (await p.inputValue('[data-la="0"]')) === '5');
  await p.selectOption('[data-lc="0"]', 'new'); await settle(p, 300);
  ok('New category starts on Income', await p.getAttribute('[data-fck="income"]', 'aria-pressed') === 'true');
  await p.click('#fcCancel'); await settle(p, 200);
  ok('From, not Paid to', /From/.test(await p.textContent('.txf')) && !/Paid to/.test(await p.textContent('.txf')));
  await p.close();

  // ---------------------------------------------------------------
  console.log('\nOn the laptop');
  p = await open(b, 1180, 900);
  await p.evaluate(() => editTxn(90)); await settle(p, 600);
  const heads = await p.evaluate(() => [...document.querySelectorAll('.lhead span')]
    .map(s => s.textContent.trim()).filter(Boolean).join(' '));
  ok('the headings are Description, Category and Amount', heads === 'Description Category Amount', heads);
  ok('the line is one row', sameRow(await box(p, '[data-ld="0"]'), await box(p, '[data-la="0"]')));

  console.log('\nA transfer');
  await p.click('[data-kind="transfer"]'); await settle(p, 300);
  ok('Out of, Into and Arrived on are all there', await p.evaluate(() =>
    !!$('txAcc') && !!$('txAcc2') && !!$('txDate2')));
  ok('Date and Arrived on share a row', sameRow(await box(p, '#txDate'), await box(p, '#txDate2')));
  await p.close();

  await b.close();
  console.log('\n' + '='.repeat(52));
  console.log(`${pass} passed, ${fail} failed`);
  console.log(errors.length ? errors.length + ' page error(s):' : 'No page errors.');
  [...new Set(errors)].slice(0,10).forEach(e => console.log('  ' + e));
  process.exit(fail || errors.length ? 1 : 0);
})();
