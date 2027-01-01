// 1 Jan 2027 (version 2027.01.01.2, ML573). People who can sign in: a name or phone
// not filled in yet comes from Contacts on its own, ready to check and save. One
// already filled in is never replaced, and nothing is kept until Save.
// The people are pretend ones.
const { chromium } = require('playwright');
const path = require('path');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e !== '' ? '  <- ' + (typeof e === 'string' ? e : JSON.stringify(e)) : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Fetch API cannot load|Failed to load resource|gstatic|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205|tile\.openstreetmap|cargo-words/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London' })).newPage();
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|apple\.com|openstreetmap\.org|cyclosm|canalrivertrust|arcgis/, r => r.abort());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a), settle = (ms = 250) => p.waitForTimeout(ms);
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
  const open = async () => { await ev(() => openSettings('People who can sign in')); await settle(500);
    await ev(() => { const d = document.querySelector('[data-setcard="people"]'); if (d) d.open = true; }); await settle(150); };
  const tap = async id => { await ev(i => document.querySelector(`[data-person="${i}"]`).click(), id); await settle(300); };
  const row = id => ev(i => document.querySelector(`[data-person="${i}"]`).textContent.replace(/\s+/g, ' ').trim(), id);
  const boxes = () => ev(() => $('pfName').value + ' / ' + $('pfPhone').value);
  const note = () => ev(() => $('pfFrom') ? $('pfFrom').textContent.replace(/\s+/g, ' ').trim() : '');
  const person = (id, name, phone) => ev(async ([i, n, t]) => { const u = window.__rows.profiles.find(x => x.id === i);
    u.display_name = n; u.phone = t; await loadAll(); }, [id, name, phone]);

  await ev(async () => {
    WX_OFF = true; BSKY_OFF = true;
    window.__rows.app_owners = [{ user_id: 'me' }, { user_id: 'sandra' }];
    window.__saved = [];
    window.__rpc = (n, a) => { if (n !== 'set_person') return { data: null, error: { code: 'PGRST202', message: 'no ' + n } };
      window.__saved.push(a); const u = window.__rows.profiles.find(x => x.id === a.who);
      u.display_name = a.full_name || u.email; u.phone = a.phone_no || null; return { data: null, error: null }; };
    window.__rows.contacts.push({ id: 31, created_by: 'me', first_name: 'Annie', last_name: 'Example',
      emails: [{ label: 'Home', value: ' E@Example.com ' }],
      phones: [{ label: 'Home', value: '01234 567890' }, { label: 'Mobile', value: '07700 900222' }], contact_groups: [] });
    await loadAll();
  });

  console.log('\nSomebody new: nothing filled in yet');
  await person('other', 'e@example.com', null); await open();
  ok('the list says what Contacts can add', /Tap to add their name and phone from Contacts/.test(await row('other')), await row('other'));
  await shot('people-list');
  await tap('other');
  ok('the name and the mobile are there already', await boxes() === 'Annie Example / 07700 900222', await boxes());
  ok('  and it says where from, and who will see them', /^The name and phone below are from Contacts\. Tap Save to keep them: everyone who can sign in will see them\.$/.test(await note()), await note());
  await shot('people-box');
  await p.click('#pfCancel'); await settle(150);
  ok('Cancel keeps nothing', await ev(() => window.__saved.length === 0 && window.__rows.profiles.find(x => x.id === 'other').display_name === 'e@example.com'));
  await tap('other'); await p.click('#pfSave'); await settle(600);
  ok('Save keeps both', await ev(() => window.__saved.length === 1 && window.__saved[0].full_name === 'Annie Example' && window.__saved[0].phone_no === '07700 900222'), await ev(() => window.__saved));
  ok('  and the list has nothing more to offer', /Annie Example/.test(await row('other')) && !/Tap to add/.test(await row('other')), await row('other'));

  console.log('\nSomebody already here');
  await person('other', 'Annie E', null); await open();
  ok('a name but no phone: only the phone is offered', /Tap to add their phone from Contacts/.test(await row('other')), await row('other'));
  await tap('other');
  ok('  their own name stays, the phone is filled in', await boxes() === 'Annie E / 07700 900222', await boxes());
  ok('  the note speaks of the phone only', /^The phone below is from Contacts\. Tap Save to keep it/.test(await note()), await note());
  await p.click('#pfCancel'); await settle(150);
  await person('other', 'Annie E', '07700 900999'); await open();
  ok('both filled in: nothing offered in the list', !/Tap to add/.test(await row('other')), await row('other'));
  await tap('other');
  ok('  both left as they are, though Contacts differs', await boxes() === 'Annie E / 07700 900999' && await note() === '', await boxes());
  await p.click('#pfMatch'); await settle(100);
  ok('  Fill in from Contacts still replaces them in one tap', await boxes() === 'Annie Example / 07700 900222', await boxes());
  await p.click('#pfCancel'); await settle(150);

  console.log('\nNothing to go on');
  await ev(() => { window.__rows.profiles.push({ id: 'zed', email: 'zed@example.com', display_name: 'zed@example.com' }); });
  await person('zed', 'zed@example.com', null); await open();
  ok('nobody in Contacts with that email: nothing offered', !/Tap to add/.test(await row('zed')), await row('zed'));
  await tap('zed');
  ok('  and both boxes are empty', await boxes() === ' / ' && await note() === '', await boxes());
  await p.click('#pfCancel'); await settle(150);
  await ev(async () => { window.__rows.contacts.find(c => c.id === 31).phones = []; await loadAll(); });
  await person('other', 'e@example.com', null); await open(); await tap('other');
  ok('a contact with no phone: just the name', await boxes() === 'Annie Example / ' && /^The name below is/.test(await note()), await boxes());
  await p.click('#pfCancel'); await settle(150);

  console.log('\nYou, when you are not an owner');
  await ev(async () => { window.__rows.app_owners = [{ user_id: 'sandra' }];
    const me = window.__rows.profiles.find(x => x.id === 'me'); me.my_contact_id = 31; me.phone = null; me.display_name = me.email;
    window.__rows.contacts.find(c => c.id === 31).phones = [{ label: 'Mobile', value: '07700 900333' }]; await loadAll(); });
  await open();
  ok('your own row offers yours', /Tap to add your name and phone from Contacts/.test(await row('me')), await row('me'));
  ok('  nobody else’s row says anything', await ev(() => document.querySelectorAll('[data-setcard="people"] .pplgap').length === 1));
  ok('nothing runs off the side', await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  ok('no errors on the page', !errors.length, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
