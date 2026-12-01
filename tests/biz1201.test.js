// ML455 (1 Dec 2026): Business ticked line by line on a transaction, beside
// each Description, so one purchase can be part business and part not. A
// line's tick starts as its category's own setting, another line starts as
// the one above, and changing a tick never changes the category.
const { chromium } = require('playwright');
const path = require('path');
const errors = [];
let pass = 0, fail = 0;
const ok = (what, cond, extra='') => {
  if (cond) { pass++; console.log('  ✓ ' + what); }
  else { fail++; console.log('  ✗ ' + what + (extra ? '  <- ' + extra : '')); }
};
const settle = (p, ms=400) => p.waitForTimeout(ms);

async function open(b, opts) {
  const p = await b.newPage(opts);
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { const t = m.text();
    if (m.type()==='error' && !/ERR_FILE_NOT_FOUND|ERR_TUNNEL|ServiceWorker/i.test(t))
      errors.push('CONSOLE: ' + t); });
  p.on('dialog', d => d.accept());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await settle(p, 900);
  await p.evaluate(() => {
    window.__rows.categories.push(
      { id:5, code:null, name:'Camera kit', kind:'expense', business:true, sort:300, active:true });
    window.__rows.payees.push({ id:4, name:'Jessops', contact_id:null, category_id:5 });
    window.__rows.transactions.push(
      // Saved before ML455: the whole transaction ticked, so every line was.
      { id:80, account_id:1, tdate:'2026-11-27', kind:'expense', pay_method:'debit card',
        payee_id:null, total:-30, business:true, reconciled:false, photos:[], reference:'SCREWFIX' },
      // Part business: a lens cloth for work and a mop for the boat.
      { id:81, account_id:1, tdate:'2026-11-28', kind:'expense', pay_method:'debit card',
        payee_id:null, total:-12, business:true, reconciled:false, photos:[], reference:'WILKO' });
    window.__rows.transaction_items.push(
      { id:801, transaction_id:80, category_id:5, description:'Tripod', qty:1, amount:-20, line_total:-20, business:true, sort:0 },
      { id:802, transaction_id:80, category_id:5, description:'Bag', qty:1, amount:-10, line_total:-10, business:true, sort:1 },
      { id:811, transaction_id:81, category_id:5, description:'Lens cloth', qty:1, amount:-4, line_total:-4, business:true, sort:0 },
      { id:812, transaction_id:81, category_id:2, description:'Mop', qty:1, amount:-8, line_total:-8, business:false, sort:1 });
  });
  await p.evaluate(() => openMoney()); await settle(p, 600);
  return p;
}
const phone = { viewport:{ width:412, height:860 }, isMobile:true, hasTouch:true };
const box = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect(); return { t:r.top, b:r.bottom, l:r.left, r:r.right }; }, sel);
const sameRow = (a, b) => !!a && !!b && Math.abs((a.t + a.b) / 2 - (b.t + b.b) / 2) < 8;
const lastWrite = (p, table) => p.evaluate(t => {
  const w = (window.__writes || []).filter(x => x.op === 'insert' && x.table === t).pop(); return w ? w.rows : null; }, table);
const updWrite = (p, table) => p.evaluate(t => (window.__writes || []).filter(x => x.op === 'update' && x.table === t), table);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });

  // ---------------------------------------------------------------
  console.log('\nWhere the Business box is');
  let p = await open(b, phone);
  await p.evaluate(() => editTxn(81)); await settle(p, 600);
  ok('not beside Reference any more', !(await p.$('#txBiz')) && !(await p.$('.txf .bizbox')));
  ok('one on each line', await p.evaluate(() => document.querySelectorAll('.lrow [data-lb]').length === TXL.length && TXL.length === 2));
  ok('  beside its Description', sameRow(await box(p, '[data-ld="0"]'), await box(p, '.lrow:nth-child(1) .lbiz'))
    && sameRow(await box(p, '[data-ld="1"]'), await box(p, '.lrow:nth-child(2) .lbiz')));
  ok('  above the category and amount', (await box(p, '.lrow:nth-child(1) .lbiz')).b <= (await box(p, '[data-lc="0"]')).t + 2);
  ok('each line shows its own tick', await p.isChecked('[data-lb="0"]') && !(await p.isChecked('[data-lb="1"]')));
  ok('a ticked one has the green wash', await p.evaluate(() => {
    const [a, c] = [...document.querySelectorAll('.lrow .lbiz')].map(e => getComputedStyle(e).backgroundColor);
    return a !== c && c === 'rgb(255, 255, 255)'; }));
  for (const w of [360, 412]) {
    await p.setViewportSize({ width:w, height:860 }); await settle(p, 200);
    ok(`at ${w} wide nothing runs off the side`, await p.evaluate(() => {
      const body = $('moneyEdBody'), edge = body.getBoundingClientRect().right;
      return body.scrollWidth <= body.clientWidth &&
        [...body.querySelectorAll('.lrow > *')].every(e => e.getBoundingClientRect().right <= edge - 10); }));
  }
  await p.setViewportSize({ width:412, height:860 });

  console.log('\nSaved before ML455');
  await p.evaluate(() => editTxn(80)); await settle(p, 600);
  ok('every line keeps the tick the whole transaction had', await p.isChecked('[data-lb="0"]') && await p.isChecked('[data-lb="1"]'));

  // ---------------------------------------------------------------
  console.log('\nAnother line starts as the one above');
  await p.evaluate(() => { $('moneyEd').classList.add('hidden'); return newTxn(); });
  await settle(p, 500);
  const fresh = await p.evaluate(() => !!$('moneyEd') && !$('moneyEd').classList.contains('hidden') && !TX.id);
  ok('a new transaction is open', fresh);
  ok('its first line starts unticked', !(await p.isChecked('[data-lb="0"]')));
  await p.check('[data-lb="0"]');
  await p.fill('[data-la="0"]', '5');
  await p.click('#txAddLine'); await settle(p, 300);
  ok('ticked above, so ticked', await p.isChecked('[data-lb="1"]'));
  await p.uncheck('[data-lb="1"]');
  await p.fill('[data-la="1"]', '3');
  await p.click('#txAddLine'); await settle(p, 300);
  ok('unticked above, so unticked', !(await p.isChecked('[data-lb="2"]')));
  ok('  and the first two are as they were', await p.isChecked('[data-lb="0"]') && !(await p.isChecked('[data-lb="1"]')));

  // ---------------------------------------------------------------
  console.log('\nPicking a category');
  await p.evaluate(() => { window.__writes = []; });
  await p.selectOption('[data-lc="2"]', { label:'Camera kit' }); await settle(p, 300);
  ok('a business category ticks the line', await p.isChecked('[data-lb="2"]'));
  await p.selectOption('[data-lc="0"]', { label:'Diesel' }); await settle(p, 300);
  ok('one that is not business unticks it', !(await p.isChecked('[data-lb="0"]')));
  ok('  and leaves the other lines alone', !(await p.isChecked('[data-lb="1"]')) && await p.isChecked('[data-lb="2"]'));
  await p.check('[data-lb="0"]'); await settle(p, 200);
  ok('it can still be ticked by hand', await p.isChecked('[data-lb="0"]'));
  ok('  and that never changes the category', await p.evaluate(() =>
    FCATS.find(c => c.id === 2).business === false
    && !(window.__writes || []).some(x => x.table === 'categories')));

  console.log('\nSaving');
  await p.fill('[data-la="2"]', '2');
  await p.evaluate(() => { window.__writes = []; });
  await p.click('#moneyEdSave'); await settle(p, 700);
  const head = (await lastWrite(p, 'transactions')) || {};
  const rows = (await lastWrite(p, 'transaction_items')) || [];
  ok('each line with its own tick', JSON.stringify(rows.map(r => r.business)) === '[true,false,true]', JSON.stringify(rows));
  ok('the transaction counts as business when any line is', head.business === true, JSON.stringify(head));

  await p.evaluate(() => editTxn(81)); await settle(p, 600);
  await p.uncheck('[data-lb="0"]');
  await p.evaluate(() => { window.__writes = []; });
  await p.click('#moneyEdSave'); await settle(p, 700);
  const up = await updWrite(p, 'transactions');
  const rows2 = (await lastWrite(p, 'transaction_items')) || [];
  ok('with no business line, neither does the transaction', up.length > 0 && up[up.length - 1].patch.business === false
    && rows2.every(r => r.business === false), JSON.stringify([up.map(x => x.patch && x.patch.business), rows2.map(r => r.business)]));

  // ---------------------------------------------------------------
  console.log('\nThe list');
  await p.evaluate(() => {
    window.__rows.transaction_items.find(x => x.id === 811).business = true;
    window.__rows.transaction_items.find(x => x.id === 812).business = false;
    window.__rows.transactions.find(x => x.id === 81).business = true;
    return loadMoney().then(renderMoney); }); await settle(p, 500);
  const said = await p.evaluate(() => Object.fromEntries([80, 81].map(id => {
    const e = document.querySelector(`#moneyBody [data-tx="${id}"] .tn > span`); return [id, e ? e.textContent : null]; })));
  ok('all of it business: says business', /· business/.test(said[80]) && !/part/.test(said[80]), said[80]);
  ok('some of it: says part business', /· part business/.test(said[81]), said[81]);

  // ---------------------------------------------------------------
  console.log('\nA payee that fills the category in');
  await p.evaluate(() => { $('moneyEd').classList.add('hidden'); return newTxn(); });
  await settle(p, 500);
  await p.evaluate(() => { flushTxn(); TX.payee_id = null;
    const pk = window.pickPayee; window.pickPayee = async () => { window.pickPayee = pk; return 4; }; });
  await p.click('#txPayee'); await settle(p, 500);
  ok('brings its Business setting too', await p.evaluate(() => TXL[0].category_id === 5) && await p.isChecked('[data-lb="0"]'));
  await p.close();

  // ---------------------------------------------------------------
  console.log('\nOn the laptop');
  p = await open(b, { viewport:{ width:1180, height:900 } });
  await p.evaluate(() => editTxn(81)); await settle(p, 600);
  ok('the headings line up: Description, Business, Category, Amount', await p.evaluate(() => {
    const h = [...document.querySelectorAll('.lhead > span')].map(s => s.getBoundingClientRect());
    const r = [...document.querySelectorAll('.lrow')][0].children;
    const c = [...r].map(e => e.getBoundingClientRect());
    return h.length === 5 && r.length === 5 && Math.abs(h[0].left - c[0].left) < 2
      && Math.abs(h[2].left - c[2].left) < 2 && Math.abs(h[3].right - c[3].right) < 2; }));
  ok('Business between the Description and the Category', sameRow(await box(p, '[data-ld="0"]'), await box(p, '.lrow .lbiz'))
    && (await box(p, '.lrow .lbiz')).l > (await box(p, '[data-ld="0"]')).r
    && (await box(p, '.lrow .lbiz')).r < (await box(p, '[data-lc="0"]')).l);
  await p.close();

  await b.close();
  console.log('\n' + '='.repeat(52));
  console.log(`${pass} passed, ${fail} failed`);
  console.log(errors.length ? errors.length + ' page error(s):' : 'No page errors.');
  [...new Set(errors)].slice(0,10).forEach(e => console.log('  ' + e));
  process.exit(fail || errors.length ? 1 : 0);
})();
