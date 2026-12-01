// ML450 (1 Dec 2026): every dropdown in the app opens as the app's own list on
// a phone, as the Finances ones have since ML447: next to the box, 16px text.
// A blank choice keeps its height, a long one stays on one line with the arrow
// showing, and the laptop is unchanged.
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
  return p;
}
const phone = { viewport:{ width:360, height:800 }, isMobile:true, hasTouch:true };
const shown = () => [...document.querySelectorAll('select')].filter(s => {
  const r = s.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
const hideSheets = p => p.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.classList.add('hidden')));

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });

  // ---------------------------------------------------------------
  console.log('\nEvery screen, on a phone');
  let p = await open(b, phone);
  ok('this browser can draw its own lists, and is a touch phone', await p.evaluate(() =>
    CSS.supports('appearance', 'base-select') && matchMedia('(pointer:coarse)').matches));
  const screens = [
    ['Contacts', () => { VIEW='grouped'; applyView(); render(); hideHome(); }],
    ['a Diary entry', () => openItem(null)],
    ['the Daily Log', () => editLog(window.__TODAY || new Date().toISOString().slice(0,10))],
    ['the Timeline', () => openTimeline()],
    ['a Timeline entry', () => tmlEdit(null)],
    ['Settings', () => openSettings('Finances')],
    ['a transaction', () => { openMoney(); return editTxn(4); }],
  ];
  for (const [name, fn] of screens) {
    await hideSheets(p);
    await p.evaluate(`(${fn.toString()})()`); await settle(p, 500);
    await p.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true)); await settle(p, 150);
    const r = await p.evaluate(`(${shown.toString()})().map(s => {
      const c = getComputedStyle(s), q = s.getBoundingClientRect();
      return { k: s.id || s.name || Object.keys(s.dataset).join(','), app: c.appearance,
        h: Math.round(q.height), right: q.right, vw: innerWidth }; })`);
    ok(`${name}: ${r.length} dropdown(s), each drawn by the app`, r.length > 0 && r.every(x => x.app === 'base-select'),
      JSON.stringify(r.filter(x => x.app !== 'base-select')));
    ok(`  none runs off the side`, r.every(x => x.right <= x.vw), JSON.stringify(r.filter(x => x.right > x.vw)));
    ok(`  none squashed below a line of text`, r.every(x => x.h >= 30), JSON.stringify(r.filter(x => x.h < 30)));
  }

  // ---------------------------------------------------------------
  console.log('\nA blank choice keeps its height');
  await hideSheets(p);
  await p.evaluate(() => tmlEdit(null)); await settle(p, 500);
  const tm = await p.evaluate(() => {
    const d = document.querySelector('[name=start_d]'), y = document.querySelector('[name=start_y]');
    return { blank: d.value === '', d: d.getBoundingClientRect().height, y: y ? y.getBoundingClientRect().height : 0 }; });
  ok('an empty day is as tall as the year box beside it', tm.blank && tm.y > 0 && Math.abs(tm.d - tm.y) <= 2, JSON.stringify(tm));

  console.log('\nA long choice stays on one line');
  await hideSheets(p);
  await p.evaluate(() => openSettings('Finances')); await settle(p, 500);
  await p.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true)); await settle(p, 150);
  const lg = await p.evaluate(() => {
    const s = document.querySelector('select[data-pfield]'), before = s.getBoundingClientRect();
    const o = document.createElement('option');
    o.value = 'x'; o.textContent = 'Groceries, household shopping and everything else besides';
    s.appendChild(o); s.value = 'x';
    const after = s.getBoundingClientRect();
    return { h0: before.height, h1: after.height, w0: before.width, w1: after.width,
      over: s.scrollWidth > s.clientWidth, pr: parseFloat(getComputedStyle(s).paddingRight) }; });
  ok('the box keeps its height and width', Math.abs(lg.h1 - lg.h0) < 1 && Math.abs(lg.w1 - lg.w0) < 1, JSON.stringify(lg));
  ok('  with room kept at the right for the arrow', lg.pr >= 26, JSON.stringify(lg));

  // ---------------------------------------------------------------
  console.log('\nOpening one outside Finances');
  await hideSheets(p);
  await p.evaluate(() => openItem(null)); await settle(p, 600);
  await p.click('[name=remind_mins]'); await settle(p, 300);
  const pk = await p.evaluate(() => {
    const s = document.querySelector('[name=remind_mins]'), o = s.options[s.options.length - 1];
    const r = o.getBoundingClientRect();
    return { open: s.matches(':open'), fs: getComputedStyle(o).fontSize, shown: r.height > 0, top: r.top }; });
  ok('a Diary entry\'s Remind me opens its list', pk.open && pk.shown, JSON.stringify(pk));
  ok('  in the app\'s 16px text, next to the box', pk.fs === '16px' && pk.top > 60, JSON.stringify(pk));
  const last = await p.evaluate(() => { const s = document.querySelector('[name=remind_mins]');
    return s.options[s.options.length - 1].value; });
  await p.click(`[name=remind_mins] option[value="${last}"]`); await settle(p, 300);
  ok('  and tapping a choice picks it', await p.evaluate(v => document.querySelector('[name=remind_mins]').value === v, last));

  await hideSheets(p);
  await p.evaluate(() => { VIEW='grouped'; applyView(); render(); hideHome(); }); await settle(p, 400);
  await p.click('#viewPick'); await settle(p, 300);
  await p.click('#viewPick option[value="birthdays"]'); await settle(p, 400);
  ok('Contacts\' list picker still changes the list', await p.evaluate(() => VIEW === 'birthdays'));
  ok('  with its arrow kept at the right of the box', await p.evaluate(() =>
    getComputedStyle($('viewPick'), '::picker-icon').position === 'absolute'));
  await p.close();

  // ---------------------------------------------------------------
  console.log('\nOn the laptop');
  p = await open(b, { viewport:{ width:1180, height:900 } });
  await p.evaluate(() => openItem(null)); await settle(p, 600);
  ok('the dropdowns stay as they were', await p.evaluate(() =>
    getComputedStyle(document.querySelector('[name=remind_mins]')).appearance !== 'base-select'
    && getComputedStyle($('viewPick')).appearance !== 'base-select'));
  await p.close();

  await b.close();
  console.log('\n' + '='.repeat(52));
  console.log(`${pass} passed, ${fail} failed`);
  console.log(errors.length ? errors.length + ' page error(s):' : 'No page errors.');
  [...new Set(errors)].slice(0,10).forEach(e => console.log('  ' + e));
  process.exit(fail || errors.length ? 1 : 0);
})();
