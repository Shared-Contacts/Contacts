// ML539 (28 Dec 2026): a business has no Boat or Where we met, and
// has a Staff list: people found in Contacts or added new, each with a role.
// A member of staff is an ordinary "Employs" connection with the role in its
// notes, so their own card says "Works for".
const { chromium } = require('playwright');
const path = require('path');
const errors = [];
let pass = 0, fail = 0;
const ok = (what, cond, extra='') => {
  if (cond) { pass++; console.log('  ✓ ' + what); }
  else { fail++; console.log('  ✗ ' + what + (extra ? '  <- ' + extra : '')); }
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { const t = m.text();
    if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME|ERR_INTERNET|Failed to load resource|ServiceWorker/i.test(t)) errors.push('CONSOLE: ' + t); });
  const asked = []; let answer = true;
  p.on('dialog', d => { asked.push(d.message()); answer ? d.accept() : d.dismiss(); });
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 400) => p.waitForTimeout(ms);
  const writes = (op, table) => ev(([op, table]) =>
    window.__writes.filter(w => w.op === op && w.table === table), [op, table]);
  const clearWrites = () => ev(() => { window.__writes.length = 0; });
  const heads = () => ev(() => [...document.querySelectorAll('#detBody .card h3')].map(h => h.textContent.trim()));
  const card = id => ev(id => openDetail(id), id).then(() => settle(300));
  const seen = sel => ev(s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }, sel);
  const toastText = () => ev(() => $('toasts') ? $('toasts').textContent : '');
  const staffRows = () => ev(() => [...document.querySelectorAll('#staffCard .staffrow')].map(r =>
    r.querySelector('.to').textContent.trim() + '|' + (r.querySelector('.role') ? r.querySelector('.role').value : '-')));

  await ev(() => {
    const R = window.__rows, base = { contact_groups: [{ group_id: 1 }] };
    R.link_kinds = [{ id: 1, name: 'Works for', inverse_name: 'Employs', sort_order: 70 },
      { id: 2, name: 'Employs', inverse_name: 'Works for', sort_order: 80 },
      { id: 3, name: 'Friend of', inverse_name: 'Friend of', sort_order: 120 }];
    R.contacts.push(
      // A business with things saved in the hidden boxes from before.
      { ...base, id: 60, created_by: 'me', is_organisation: true, company: 'Acme Marina', town: 'Botley',
        boat_name: 'Old Tub', boat_number: '12345', boat_notes: 'Red', met_where: 'The Lock', met_date: '2020-05-01',
        met_what3words: 'one.two.three', met_latitude: 52.1, met_longitude: -1.2, updated_at: 'u1' },
      { ...base, id: 61, created_by: 'me', is_organisation: true, company: 'Bolt Boats' },
      { ...base, id: 62, created_by: 'other', is_organisation: true, company: 'Shared Shop' },
      { ...base, id: 70, created_by: 'me', first_name: 'Jane', last_name: 'Boss', boat_name: 'Swan',
        met_where: 'Pub', met_latitude: 52.2, met_longitude: -1.3 },
      { ...base, id: 71, created_by: 'me', first_name: 'Terry', last_name: 'Tealady' },
      { ...base, id: 72, created_by: 'me', first_name: 'Una', last_name: 'Usual' });
    R.relationships = [
      { id: 200, from_contact: 60, to_contact: 72, kind: 'Friend of', pinned: false, on_tile: false },
      { id: 201, from_contact: 71, to_contact: 60, kind: 'Works for', notes: null, pinned: false, on_tile: false },
      { id: 202, from_contact: 62, to_contact: 72, kind: 'Employs', notes: 'Cook', pinned: false, on_tile: false }];
    return loadAll();
  });
  await settle();

  console.log('\nBoat and Where we met');
  await card(60);
  let h = await heads();
  ok('a business shows no Boat and no Where we met', !h.includes('Boat') && !h.includes('Where we met'), h.join());
  ok('  and no map for it', !(await p.$('#metMap')));
  ok('  but it has a Staff card', h.includes('Staff'));
  await card(70); h = await heads();
  ok('a person still shows both', h.includes('Boat') && h.includes('Where we met') && !!(await p.$('#metMap')));
  ok('  and has no Staff card', !h.includes('Staff'));

  await ev(() => openEditor(CONTACTS.find(c => c.id === 60))); await settle();
  ok('changing a business: neither section is on the form', !(await seen('#fsBoat')) && !(await seen('#fsMet')));
  await clearWrites();
  await p.click('#edSave'); await settle(600);
  let w = (await writes('update', 'contacts')).pop();
  ok('saving it keeps everything that was in them', !!w && w.patch.boat_name === 'Old Tub' && w.patch.boat_number === '12345'
    && w.patch.boat_notes === 'Red' && w.patch.met_where === 'The Lock' && w.patch.met_date === '2020-05-01'
    && w.patch.met_what3words === 'one.two.three' && w.patch.met_latitude === 52.1 && w.patch.met_longitude === -1.2, JSON.stringify(w && w.patch));
  await ev(() => openEditor(CONTACTS.find(c => c.id === 70))); await settle();
  ok('changing a person: both are on the form', await seen('#fsBoat') && await seen('#fsMet'));
  await ev(() => $('edCancel').click());

  await ev(() => openEditor(null)); await settle();
  ok('a new contact starts with both', await seen('#fsBoat') && await seen('#fsMet'));
  await ev(() => { const f = $('edForm'); f.elements.boat_name.value = 'Typed First'; f.elements.met_where.value = 'Somewhere'; });
  await p.check('#edForm [name="is_organisation"]'); await settle(100);
  ok('  ticking business takes them away', !(await seen('#fsBoat')) && !(await seen('#fsMet')));
  await p.uncheck('#edForm [name="is_organisation"]'); await settle(100);
  ok('  and unticking brings them back as typed', await seen('#fsBoat') && await ev(() => $('edForm').elements.boat_name.value === 'Typed First'));
  await p.check('#edForm [name="is_organisation"]');
  await ev(() => { $('edForm').elements.company.value = 'New Firm'; $('edForm').querySelector('[name="grp"]').checked = true; });
  await clearWrites();
  await p.click('#edSave'); await settle(600);
  w = (await writes('insert', 'contacts')).pop();
  ok('  a new business is not saved with a boat nobody can see', !!w && w.rows.company === 'New Firm'
    && w.rows.boat_name === null && w.rows.met_where === null, JSON.stringify(w && w.rows));

  console.log('\nThe Staff card');
  await card(60);
  ok('a Works for made on the person\'s card counts', (await staffRows()).join() === 'Terry Tealady|', (await staffRows()).join());
  ok('  and is not listed again under Connections', await ev(() =>
    [...document.querySelectorAll('#detBody .linkrow:not(.staffrow) .to')].map(e => e.textContent.trim()).join() === 'Una Usual'));
  await p.fill('#staffRole', 'CEO');
  await p.fill('#staffSearch', 'jan'); await settle(100);
  ok('typing finds people in Contacts', !!(await p.$('[data-staffpick="70"]')));
  await p.fill('#staffSearch', 'bolt'); await settle(100);
  ok('  but not other businesses', !(await p.$('[data-staffpick]')) && !!(await p.$('[data-staffnew]')));
  await p.fill('#staffSearch', 'terry'); await settle(100);
  ok('  someone already on the list says so', /already here/.test(await ev(() => $('staffResults').textContent)));
  await clearWrites();
  await p.click('[data-staffpick="71"]'); await settle(200);
  ok('  and is not added twice', (await writes('insert', 'relationships')).length === 0);
  ok('  the role typed is still there', await p.inputValue('#staffRole') === 'CEO');
  await p.fill('#staffSearch', 'jane'); await settle(100);
  await p.click('[data-staffpick="70"]'); await settle(500);
  w = (await writes('insert', 'relationships')).pop();
  ok('picking Jane links her to the business with her role', !!w && w.rows.from_contact === 60 && w.rows.to_contact === 70
    && w.rows.kind === 'Employs' && w.rows.notes === 'CEO' && w.rows.pinned === false, JSON.stringify(w));

  // The stand-in database only notes what is saved, so put it there.
  await ev(() => { window.__rows.relationships.push({ id: 203, from_contact: 60, to_contact: 70, kind: 'Employs',
    notes: 'CEO', pinned: false, on_tile: false }); return loadAll(); });
  await card(60);
  ok('both show, by name, with their roles', (await staffRows()).join() === 'Jane Boss|CEO,Terry Tealady|', (await staffRows()).join());
  for (const wd of [320, 390]) {
    await p.setViewportSize({ width: wd, height: 844 }); await settle(150);
    ok(`nothing runs off the side at ${wd} wide`, await ev(() => { const c = $('staffCard').getBoundingClientRect();
      return [...$('staffCard').querySelectorAll('*')].every(e => e.getBoundingClientRect().right <= c.right + 1); }));
  }
  if (process.env.SHOTS) { await ev(() => $('staffCard').scrollIntoView()); await p.screenshot({ path: process.env.SHOTS + '/staff.png' }); }

  console.log('\nRoles');
  await clearWrites();
  await p.fill('[data-staffrole="201"]', 'Tea lady'); await p.press('[data-staffrole="201"]', 'Enter'); await settle(200);
  w = (await writes('update', 'relationships')).pop();
  ok('typing a role saves it on that connection', !!w && w.patch.notes === 'Tea lady' && w.where.some(x => x[1] === 'id' && x[2] === 201), JSON.stringify(w));
  ok('  and says so', /Role saved/.test(await toastText()));
  await clearWrites();
  await p.fill('[data-staffrole="203"]', ''); await p.press('[data-staffrole="203"]', 'Enter'); await settle(200);
  w = (await writes('update', 'relationships')).pop();
  ok('emptying it clears the role only', !!w && w.patch.notes === null && (await writes('delete', 'relationships')).length === 0);
  await ev(() => { window.__rows.relationships = window.__rows.relationships.filter(r => r.id !== 201); });
  await p.fill('[data-staffrole="201"]', 'Nobody'); await p.press('[data-staffrole="201"]', 'Enter'); await settle(200);
  ok('a change that did not save puts the old role back and says so', await p.inputValue('[data-staffrole="201"]') === 'Tea lady'
    && /Could not save/.test(await toastText()), await toastText());
  await ev(() => { window.__rows.relationships.push({ id: 201, from_contact: 71, to_contact: 60, kind: 'Works for', notes: 'Tea lady' }); return loadAll(); });

  console.log('\nThe person\'s own card');
  await card(60);
  await p.click('#staffCard [data-go="70"]'); await settle(400);
  ok('tapping a name opens their contact', await ev(() => CURRENT.id === 70));
  const row = await ev(() => { const r = document.querySelector('#detBody .linkrow'); return r ? r.textContent.replace(/\s+/g, ' ').trim() : ''; });
  ok('it says Works for, the business and the role', /^Works for/.test(row) && /Acme Marina/.test(row) && /CEO/.test(row), row);
  if (process.env.SHOTS) { await ev(() => document.querySelector('#detBody .linkrow').scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.SHOTS + '/person.png' }); }
  await p.click('#detBody .linkrow .to'); await settle(400);
  ok('  and tapping the business goes back to it', await ev(() => CURRENT.id === 60));

  console.log('\nTaking someone off');
  await clearWrites(); asked.length = 0; answer = false;
  await p.click('[data-staffdel="203"]'); await settle(200);
  ok('it asks first, and No leaves them', asked.length === 1 && /Jane Boss/.test(asked[0]) && (await writes('delete', 'relationships')).length === 0);
  answer = true;
  await p.click('[data-staffdel="203"]'); await settle(300);
  ok('Yes takes off the connection, never the contact', (await writes('delete', 'relationships')).length === 1
    && (await writes('delete', 'contacts')).length === 0 && (await staffRows()).join() === 'Terry Tealady|Tea lady', (await staffRows()).join());

  console.log('\nSomeone new');
  await card(61);
  ok('an empty list says so', /Nobody added yet/.test(await ev(() => $('staffCard').textContent)));
  await p.fill('#staffRole', 'Manager'); await p.fill('#staffSearch', 'Nora Newman'); await settle(100);
  await p.click('[data-staffnew]'); await settle(500);
  ok('the new contact form opens with their name in', await ev(() => $('edForm').elements.first_name.value === 'Nora'
    && $('edForm').elements.last_name.value === 'Newman' && !$('edForm').elements.is_organisation.checked));
  await ev(() => { $('edForm').querySelector('[name="grp"]').checked = true; });
  await clearWrites();
  await p.click('#edSave'); await settle(700);
  const c = (await writes('insert', 'contacts')).pop(); w = (await writes('insert', 'relationships')).pop();
  ok('saving adds the contact', !!c && c.rows.first_name === 'Nora');
  ok('  and puts them on the staff with the role', !!w && w.rows.from_contact === 61 && w.rows.kind === 'Employs' && w.rows.notes === 'Manager' && w.rows.to_contact > 0, JSON.stringify(w));
  ok('  then goes back to the business', await ev(() => CURRENT.id === 61 && !$('detail').classList.contains('hidden')));

  await p.fill('#staffRole', 'Welder'); await p.fill('#staffSearch', 'Una Usual'); await settle(100);
  await p.click('[data-staffnew]'); await settle(400);
  await ev(() => { $('edForm').querySelector('[name="grp"]').checked = true; });
  await clearWrites();
  await p.click('#edSave'); await settle(400);
  await p.click('[data-same="72"]'); await settle(600);
  w = (await writes('insert', 'relationships')).pop();
  ok('a name already in Contacts: using that one links it, with the role', !!w && w.rows.to_contact === 72 && w.rows.notes === 'Welder'
    && (await writes('insert', 'contacts')).length === 0, JSON.stringify(w));

  await p.fill('#staffSearch', 'Will Walkaway'); await settle(100);
  await p.click('[data-staffnew]'); await settle(400);
  await ev(() => $('edCancel').click()); await settle(200);
  ok('Cancel leaves nothing waiting to be linked', await ev(() => PENDING === null));

  console.log('\nA business someone else shared to look at');
  await card(62);
  ok('its staff show, with their role to read', /Una Usual/.test(await ev(() => $('staffCard').textContent)) && /Cook/.test(await ev(() => $('staffCard').textContent)));
  ok('  with nothing to add, change or remove', !(await p.$('#staffSearch')) && !(await p.$('[data-staffrole]')) && !(await p.$('[data-staffdel]')));

  console.log('\nOther connections');
  await card(70);
  await ev(() => { $('linkKind').value = 'Friend of'; $('linkSearch').value = 'Una'; $('linkSearch').dispatchEvent(new Event('input')); });
  await clearWrites();
  await p.click('#linkResults [data-pick="72"]'); await settle(400);
  w = (await writes('insert', 'relationships')).pop();
  ok('connecting a friend works as before', !!w && w.rows.kind === 'Friend of' && !('notes' in w.rows));
  ok('Help covers it', await ev(() => !!$('h-staff') || /id="h-staff"/.test(document.documentElement.innerHTML)));

  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
