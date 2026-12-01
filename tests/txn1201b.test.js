// ML447 (1 Dec 2026): the Transaction screen's follow-ups. The money-moved
// button's shorter wording and raised look, + New category… at the top, an
// empty Description where it only repeated the Reference, and the Finances
// dropdowns drawn by the app on a phone.
const { chromium } = require('playwright');
const path = require('path');
const errors = [];
let pass = 0, fail = 0;
const ok = (what, cond, extra='') => {
  if (cond) { pass++; console.log('  ✓ ' + what); }
  else { fail++; console.log('  ✗ ' + what + (extra ? '  <- ' + extra : '')); }
};
const settle = (p, ms=400) => p.waitForTimeout(ms);

const CSV = [
  'Date,Description,Amount',
  '29/11/2026,JD WETHERSPOONS ON 28 NOV CPM,-9.40',
  '30/11/2026,ASPIRE COMPETITIONS ASPIRECOMPS.C,-6.00'
].join('\n');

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
    window.__rows.transactions.push(
      // Imported before ML447: the bank's words in both places, spaced differently.
      { id:90, account_id:1, tdate:'2026-11-27', kind:'expense', pay_method:null,
        payee_id:null, total:-8.2, business:false, reconciled:false, photos:[],
        reference:'JD WETHERSPOONS      ON 26 NOV CPM', bank_ref:'a', imported_at:'2026-11-30T12:00:00Z' },
      // Your own words in the description: kept.
      { id:91, account_id:1, tdate:'2026-11-28', kind:'expense', pay_method:'debit card',
        payee_id:null, total:-5, business:false, reconciled:false, photos:[],
        reference:'ASPIRE COMPETITIONS', bank_ref:'b', imported_at:'2026-11-30T12:00:00Z' });
    window.__rows.transaction_items.push(
      { id:90, transaction_id:90, category_id:null, description:'jd wetherspoons on 26 nov cpm',
        qty:1, amount:-8.2, line_total:-8.2, business:false, sort:0 },
      { id:91, transaction_id:91, category_id:null, description:'Raffle tickets',
        qty:1, amount:-5, line_total:-5, business:false, sort:0 });
  });
  await p.evaluate(() => openMoney());
  await settle(p, 500);
  return p;
}
const phone = { viewport:{ width:412, height:860 }, isMobile:true, hasTouch:true };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });

  // ---------------------------------------------------------------
  console.log('\nThe money-moved button');
  let p = await open(b, phone);
  await p.evaluate(() => editTxn(90)); await settle(p, 600);
  const pb = await p.evaluate(() => { const e = $('txPair'), s = getComputedStyle(e);
    return { text:e.textContent.replace(/\s+/g, ' ').trim(), h:e.getBoundingClientRect().height,
      bg:s.backgroundColor, shadow:s.boxShadow }; });
  ok('says This money moved between accounts…', pb.text === 'This money moved between accounts…', pb.text);
  ok('  on one line on a phone', pb.h < 46, String(pb.h));
  ok('  with a light wash behind it, not plain white', pb.bg !== 'rgb(255, 255, 255)' && pb.bg !== 'rgba(0, 0, 0, 0)', pb.bg);
  ok('  and raised off the page', pb.shadow && pb.shadow !== 'none', pb.shadow);
  ok('Help uses the same words', await p.evaluate(() =>
    document.body.innerHTML.includes('This money moved between') && !document.body.innerHTML.includes('This is money moved between')));

  // ---------------------------------------------------------------
  console.log('\n+ New category… at the top');
  const opts = await p.evaluate(() => [...document.querySelectorAll('[data-lc="0"] option')].map(o => o.textContent));
  ok('straight under Category…', opts[0] === 'Category…' && opts[1] === '+ New category…', JSON.stringify(opts.slice(0, 3)));
  ok('  and only once', opts.filter(o => o === '+ New category…').length === 1);

  // ---------------------------------------------------------------
  console.log('\nThe Description, when it only repeats the Reference');
  ok('it shows empty', (await p.inputValue('[data-ld="0"]')) === '');
  ok('the Reference still has the bank\'s words', /WETHERSPOONS/.test(await p.inputValue('#txRef')));
  await p.evaluate(() => { window.__writes = []; });
  await p.click('#moneyEdSave'); await settle(p, 600);
  let items = await p.evaluate(() => {
    const w = (window.__writes || []).filter(x => x.op === 'insert' && x.table === 'transaction_items').pop();
    return w ? w.rows : []; });
  ok('and is saved empty', items.length === 1 && items[0].description === null, JSON.stringify(items));
  await p.evaluate(() => editTxn(91)); await settle(p, 600);
  ok('your own words in it are kept', (await p.inputValue('[data-ld="0"]')) === 'Raffle tickets');
  await p.evaluate(() => { $('moneyEd').classList.add('hidden'); });

  console.log('\nWhat the list calls it');
  await p.evaluate(() => {
    window.__rows.transaction_items.find(x => x.id === 90).description = null;
    return loadMoney().then(renderMoney); }); await settle(p, 400);
  ok('no Paid to and no description: the Reference', await p.evaluate(() =>
    /WETHERSPOONS/.test(document.querySelector('#moneyBody [data-tx="90"]').textContent)));
  await p.evaluate(() => {
    window.__rows.transactions.find(x => x.id === 90).payee_id = 1;
    return loadMoney().then(renderMoney); }); await settle(p, 400);
  ok('with Paid to: the payee', await p.evaluate(() => {
    const t = document.querySelector('#moneyBody [data-tx="90"] .tn b').textContent;
    return /Tesco/.test(t) && !/WETHERSPOONS/.test(t); }));
  await p.evaluate(() => { window.__rows.transactions.find(x => x.id === 90).payee_id = null; });
  ok('the reports call a line with no description by its Reference', await p.evaluate(() => {
    const t = window.__rows.transactions.find(x => x.id === 90);
    const l = repLines([t], [{ id:90, transaction_id:90, category_id:null, description:null, qty:1, amount:-8.2, line_total:-8.2 }]);
    return l.lines.length === 1 && /WETHERSPOONS/.test(l.lines[0].desc); }));

  // ---------------------------------------------------------------
  console.log('\nA bank file brought in now');
  await p.evaluate(() => openImport()); await settle(p, 300);
  await p.evaluate(() => { IMPORT.acc = 1; });
  await p.fill('#impPaste', CSV);
  await p.click('#impRead'); await settle(p, 400);
  await p.click('#impPreview'); await settle(p, 500);
  await p.evaluate(() => { window.__writes = []; });
  await p.click('#impGo'); await settle(p, 800);
  const w = await p.evaluate(() => window.__writes);
  const heads = (w.find(x => x.op==='insert' && x.table==='transactions')||{}).rows || [];
  const lines = (w.find(x => x.op==='insert' && x.table==='transaction_items')||{}).rows || [];
  ok('two came in', heads.length === 2 && lines.length === 2, heads.length + ' / ' + lines.length);
  ok('the bank\'s words are in the Reference', heads.every(h => /WETHERSPOONS|ASPIRE/.test(h.reference || '')),
    JSON.stringify(heads.map(h => h.reference)));
  ok('and not copied into the description', lines.every(l => l.description === null),
    JSON.stringify(lines.map(l => l.description)));
  await p.close();

  // ---------------------------------------------------------------
  console.log('\nFinances dropdowns on a phone');
  p = await open(b, phone);
  await p.evaluate(() => editTxn(90)); await settle(p, 600);
  const ap = await p.evaluate(() => ({
    supported: CSS.supports('appearance', 'base-select'),
    coarse: matchMedia('(pointer:coarse)').matches,
    cat: getComputedStyle(document.querySelector('[data-lc="0"]')).appearance,
    acc: getComputedStyle($('txAcc')).appearance,
    how: getComputedStyle($('txMethod')).appearance }));
  ok('this browser can draw its own lists, and is a touch phone', ap.supported && ap.coarse, JSON.stringify(ap));
  ok('the Transaction screen\'s dropdowns are drawn by the app', ap.cat === 'base-select'
    && ap.acc === 'base-select' && ap.how === 'base-select', JSON.stringify(ap));
  await p.click('[data-lc="0"]'); await settle(p, 300);
  const pk = await p.evaluate(() => {
    const s = document.querySelector('[data-lc="0"]');
    const o = [...s.options].find(x => x.textContent === 'Diesel');
    const r = o.getBoundingClientRect();
    return { open: s.matches(':open'), fs: getComputedStyle(o).fontSize, shown: r.height > 0,
      under: r.top >= s.getBoundingClientRect().bottom - 2, top: r.top, sb: s.getBoundingClientRect().bottom }; });
  ok('tapping one opens its list', pk.open && pk.shown, JSON.stringify(pk));
  ok('  in the app\'s own text size', pk.fs === '16px', pk.fs);
  ok('  next to the box, not over the whole screen', pk.top > 60, JSON.stringify(pk));
  await p.click('[data-lc="0"] option:has-text("Diesel")'); await settle(p, 300);
  ok('tapping a choice picks it', await p.evaluate(() =>
    document.querySelector('[data-lc="0"]').selectedOptions[0].textContent === 'Diesel' && TXL[0].category_id === 2));
  await p.click('[data-lc="0"]'); await settle(p, 300);
  await p.click('[data-lc="0"] option[value="new"]'); await settle(p, 400);
  ok('tapping + New category… opens the box', await p.isVisible('#fcName'));
  await p.click('#fcCancel'); await settle(p, 200);
  ok('  and Cancel leaves Diesel', await p.evaluate(() => TXL[0].category_id === 2));
  ok('nothing runs off the side', await p.evaluate(() => {
    const body = $('moneyEdBody'), edge = body.getBoundingClientRect().right;
    return body.scrollWidth <= body.clientWidth &&
      [...body.querySelectorAll('select')].every(e => e.getBoundingClientRect().right <= edge - 10); }));
  await p.evaluate(() => { $('moneyEd').classList.add('hidden'); }); await settle(p, 200);
  await p.evaluate(() => openRecon(1)); await settle(p, 700);
  ok('the Reconcile screen\'s dropdowns too', await p.evaluate(() => {
    const s = [...$('reconBody').querySelectorAll('select')];
    return s.length > 0 && s.every(x => getComputedStyle(x).appearance === 'base-select'); }));
  ok('  with the arrow on the same line as the words', await p.evaluate(() =>
    [...$('reconBody').querySelectorAll('select')].every(x => x.getBoundingClientRect().height < 50)));
  // Every other screen followed in ML450 (drop1201.test.js).
  ok('dropdowns outside Finances too, since ML450', await p.evaluate(() => {
    const s = document.createElement('select'); s.innerHTML = '<option>a</option>';
    document.body.appendChild(s); const a = getComputedStyle(s).appearance; s.remove();
    return a === 'base-select'; }));
  await p.close();

  console.log('\nOn the laptop');
  p = await open(b, { viewport:{ width:1180, height:900 } });
  await p.evaluate(() => editTxn(90)); await settle(p, 600);
  ok('the dropdowns stay as they were', await p.evaluate(() =>
    getComputedStyle(document.querySelector('[data-lc="0"]')).appearance !== 'base-select'));
  await p.close();

  await b.close();
  console.log('\n' + '='.repeat(52));
  console.log(`${pass} passed, ${fail} failed`);
  console.log(errors.length ? errors.length + ' page error(s):' : 'No page errors.');
  [...new Set(errors)].slice(0,10).forEach(e => console.log('  ' + e));
  process.exit(fail || errors.length ? 1 : 0);
})();
