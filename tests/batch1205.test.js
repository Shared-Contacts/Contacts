// 4 Dec 2026 (version 2026.12.04.2), Barry's two requests that afternoon:
//   ML484  A Lists tile: your own tick lists (things to pack when travelling,
//          people to visit in NZ). Ticked lines drop to the bottom until
//          Untick all; hold a line or a list and slide it; share a list so
//          others can add to it and tick things off. Step 76.
//   ML485  A contact's Connections in order: friends, colleagues, moored near
//          and the like at the top, then partners (newest first), children
//          and brothers and sisters (youngest first), parents at the bottom.
//          Hold one and slide it to change it, kept for you alone.
// The three Lists tables are stood in for here by a little store that keeps
// what is written to it, so the screen can be used as it would be for real.
const { chromium } = require('playwright');
const path = require('path');
const { holdSlide } = require('./hold');
const errors = []; let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); }
  else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const quiet = /ERR_FILE_NOT_FOUND|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_FAILED|ServiceWorker|signed\.test|font|Failed to fetch|Failed to load resource|gstatic|nominatim|bsky|open-meteo|PGRST202|does not exist|schema cache|PGRST205/;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  // What to type when the app asks, and whether to say OK to a question.
  let answer = null, sayYes = true; const asked = [];
  p.on('dialog', d => { asked.push(d.message());
    if (d.type() === 'prompt') return answer === null ? d.dismiss() : d.accept(answer);
    return sayYes ? d.accept() : d.dismiss(); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route(/gov\.uk|bsky\.app|bsky\.social|open\.spotify\.com\/oembed|apple\.com/, r => r.abort());
  await p.goto('file://' + path.join(__dirname, 'boot.html'));
  await p.waitForTimeout(900);
  if (await p.$('#noticeX')) { await p.click('#noticeX'); await p.waitForTimeout(300); }
  const ev = (f, a) => p.evaluate(f, a);
  const settle = (ms = 300) => p.waitForTimeout(ms);
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const clearToasts = () => ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const there = sel => ev(s => !!document.querySelector(s), sel);
  const top = () => ev(() => SHEET_STACK[SHEET_STACK.length - 1]);
  const writes = (table, op) => ev(([t, o]) => window.__writes.filter(w => w.table === t && (!o || w.op === o)), [table, op]);
  const homeTiles = () => ev(() => { const w = window.__writes.filter(x => x.op === 'update' && x.table === 'profiles' && x.patch && x.patch.home_tiles).pop();
    return w ? w.patch.home_tiles : null; });
  await ev(() => { WX_OFF = true; BSKY_OFF = true; if (typeof bskyApply === 'function') bskyApply(); });

  // The Lists tables, kept as they are written to.
  await ev(() => {
    const real = sb.from.bind(sb), T = window.__chk = { checklists: [], checklist_items: [], checklist_shares: [] };
    let nid = 500, tick = 0;
    window.__chkFail = null;
    sb.from = table => {
      if (!(table in T)) return real(table);
      const where = []; let op = 'select', patch = null, rows = null, single = false;
      const match = r => where.every(([c, v]) => String(r[c]) === String(v));
      const run = () => {
        const f = window.__chkFail && window.__chkFail(table, op); if (f) return { data: null, error: f };
        if (op === 'select') { const out = JSON.parse(JSON.stringify(T[table].filter(match))); return { data: single ? out[0] || null : out, error: null }; }
        if (op === 'insert') {
          window.__writes.push({ op, table, rows });
          const made = rows.map(r => Object.assign(table === 'checklist_shares' ? {} : { id: nid++ },
            { created_at: new Date(Date.UTC(2026, 11, 4, 12, 0, tick++)).toISOString() },
            table === 'checklist_items' ? { done: false, done_at: null, sort_order: 100 } : {}, r));
          T[table].push(...made);
          return { data: single ? JSON.parse(JSON.stringify(made[0])) : JSON.parse(JSON.stringify(made)), error: null };
        }
        if (op === 'update') { window.__writes.push({ op, table, patch, where: where.slice() });
          T[table].filter(match).forEach(r => Object.assign(r, patch)); return { data: null, error: null }; }
        if (op === 'delete') { window.__writes.push({ op, table, where: where.slice() });
          const gone = T[table].filter(match); T[table] = T[table].filter(r => !match(r));
          if (table === 'checklists') { const ids = gone.map(r => r.id);
            T.checklist_items = T.checklist_items.filter(r => !ids.includes(r.list_id));
            T.checklist_shares = T.checklist_shares.filter(r => !ids.includes(r.list_id)); }
          return { data: null, error: null }; }
      };
      const api = {
        select() { return api; }, order() { return api; },
        eq(c, v) { where.push([c, v]); return api; },
        insert(r) { op = 'insert'; rows = Array.isArray(r) ? r : [r]; return api; },
        update(x) { op = 'update'; patch = x; return api; },
        delete() { op = 'delete'; return api; },
        single() { single = true; return Promise.resolve(run()); },
        then(f, r) { return Promise.resolve(run()).then(f, r); } };
      return api;
    };
  });
  const store = () => ev(() => JSON.parse(JSON.stringify(window.__chk)));
  const lines = sel => ev(s => [...document.querySelectorAll(s + ' .chkit .t')].map(e => e.textContent.trim()), sel);

  // ---------------------------------------------------------------
  console.log('\nThe Lists tile (ML484)');
  ok('Lists is one of the screens a tile can open, with its own colour', await ev(() =>
    TILE_DEST.lists && TILE_DEST.lists.label === 'Lists' && TILE_DEST.lists.go === openLists && !!TILE_DEFAULT_COLOUR.lists));
  ok('  it joins the end of a home screen arranged before it came, but not if you had taken it off', await ev(() => {
    const was = MY_PROFILE.home_tiles;
    MY_PROFILE.home_tiles = { tiles: [{ dest: 'contacts', label: 'Contacts', colour: '#2F4858' }, { dest: 'shop', label: 'Shopping', colour: '#4A5340' }], hidden: [] };
    loadTiles(); const a = TILES.map(t => t.dest);
    MY_PROFILE.home_tiles = { tiles: [{ dest: 'contacts', label: 'Contacts', colour: '#2F4858' }], hidden: ['lists'] };
    loadTiles(); const b2 = TILES.map(t => t.dest);
    MY_PROFILE.home_tiles = was; loadTiles();
    return a[0] === 'contacts' && a[1] === 'shop' && a.includes('lists') && !b2.includes('lists'); }));
  await ev(() => showHome()); await settle(300);
  const tileAt = await ev(() => { const t = [...document.querySelectorAll('#homeBody .tile')].find(x => x.querySelector('.tname').textContent === 'Lists');
    return t ? t.dataset.tile : null; });
  ok('the home screen shows a Lists tile', tileAt !== null);

  console.log('\nBefore step 76 has been run');
  await ev(() => { window.__chkFail = (t, op) => op === 'select' ? { code: 'PGRST205', message: "Could not find the table 'public.checklists' in the schema cache" } : null; });
  await p.click(`#homeBody .tile[data-tile="${tileAt}"]`); await settle(500);
  ok('tapping the tile opens Lists', await top() === 'lists');
  ok('  it says step 76 is needed first, not that there are no lists', await ev(() =>
    /step 76 file in Supabase/.test($('lstBody').textContent) && !/No lists yet/.test($('lstBody').textContent)));
  await ev(() => { window.__chkFail = (t, op) => op === 'select' && t === 'checklist_items' ? { message: 'TypeError: Failed to fetch' } : null; });
  await ev(() => refreshAll()); await settle(500);
  ok('A load that fails says so, in red, and that nothing has been lost', await ev(() =>
    /Could not load your lists/.test($('lstBody').textContent) && /Nothing has been lost/.test($('lstBody').textContent)
    && !/No lists yet/.test($('lstBody').textContent)));
  await ev(() => { window.__chkFail = null; });
  await ev(() => refreshAll()); await settle(500);
  ok('Working again: no lists yet, and how to make one', await ev(() => /No lists yet/.test($('lstBody').textContent)
    && /Things to pack/.test($('lstBody').textContent)));
  ok('  a note under the bar says what Lists is for, in Barry\'s words', await ev(() => {
    const x = $('lists').querySelector(':scope > .scrintro'); return !!x && /things to pack when travelling or people to visit in NZ/.test(x.textContent); }));
  ok('  How this screen works goes to the Lists help', await ev(() => { openHelp('lists'); const h = document.getElementById('h-lists');
    const said = !!h && /Untick all/.test(h.nextElementSibling.nextElementSibling.textContent) && /Who can use this list/.test($('helpBody').innerHTML);
    $('help').classList.add('hidden'); lockBackground(); return HELP_AT.lists === 'h-lists' && said; }));
  ok('  the menu can make a new list', await ev(() => areaItems('lists').some(x => x.label === 'Make a new list')));

  console.log('\nMaking a list');
  answer = 'Things to pack travelling';
  await p.click('#lstAdd'); await settle(500);
  let st = await store();
  ok('the round + asks what it is for, and makes it as Barry\'s', st.checklists.length === 1
    && st.checklists[0].name === 'Things to pack travelling' && st.checklists[0].owner_id === 'me');
  ok('  and opens it, named at the top, with Rename and Back', await top() === 'chkList'
    && await ev(() => $('chkListTitle').textContent === 'Things to pack travelling' && !$('chkListName').hidden
      && $('chkListBack').textContent === 'Back'));
  ok('  empty, saying so', await ev(() => /Nothing on this list yet/.test($('chkListBody').textContent)));
  await p.fill('#chkNew', 'Passport'); await p.press('#chkNew', 'Enter'); await settle(300);
  await p.fill('#chkNew', 'Phone charger'); await p.click('#chkAdd'); await settle(300);
  for (const t of ['Toothbrush', 'Sun cream', 'Reading glasses']) { await p.fill('#chkNew', t); await p.press('#chkNew', 'Enter'); await settle(250); }
  ok('lines added with Enter or Add it, in the order typed', JSON.stringify(await lines('#chkTodo'))
    === JSON.stringify(['Passport', 'Phone charger', 'Toothbrush', 'Sun cream', 'Reading glasses']), JSON.stringify(await lines('#chkTodo')));
  ok('  the box is empty and ready for the next one', await ev(() => $('chkNew').value === '' && document.activeElement === $('chkNew')));
  ok('  each saved by Barry, on this list', (await store()).checklist_items.every(x => x.created_by === 'me' && x.list_id === st.checklists[0].id));
  const L1 = st.checklists[0].id;
  sayYes = false; await p.fill('#chkNew', 'passport'); await p.press('#chkNew', 'Enter'); await settle(300);
  ok('Typing one already there asks first; Cancel leaves it', asked.some(q => /"Passport" is already on this list/.test(q))
    && (await store()).checklist_items.length === 5);
  sayYes = true;
  await p.fill('#chkNew', ''); await p.click('#chkAdd'); await settle(200);
  ok('  an empty box adds nothing', (await store()).checklist_items.length === 5 && /Type what to add/.test(await toasts()));
  await clearToasts();

  console.log('\nTicking');
  const id = async t => (await store()).checklist_items.find(x => x.text === t).id;
  await p.click(`[data-chktick="${await id('Phone charger')}"]`); await settle(250);
  await p.click(`[data-chktick="${await id('Sun cream')}"]`); await settle(250);
  ok('a ticked line stays where it is, its button filled in (ML564)', JSON.stringify(await lines('#chkTodo')) === JSON.stringify(['Passport', 'Phone charger', 'Toothbrush', 'Sun cream', 'Reading glasses'])
    && await ev(() => [...document.querySelectorAll('#chkTodo .chkit')].filter(e => e.querySelector('.tick.on')).map(e => e.querySelector('.t').textContent).join('|')) === 'Phone charger|Sun cream');
  ok('  saved as ticked, with when', (await store()).checklist_items.filter(x => x.done && x.done_at).map(x => x.text).sort().join('|') === 'Phone charger|Sun cream');
  ok('  the counts: 5 on the list, 2 ticked', await ev(() => [...document.querySelectorAll('#chkListBody .dsec .lcount')].map(e => e.textContent).join('|')) === '5|2');
  ok('  every line can be held and moved, ticked or not, with a grip to hold', await ev(() =>
    document.querySelectorAll('#chkTodo [data-hm^="chki:"] > .grip').length === 5));

  console.log('\nHold and slide a line');
  await ev(() => { window.__writes.length = 0; });
  await holdSlide(p, `[data-hm="chki:${await id('Reading glasses')}"]`, `[data-hm="chki:${await id('Passport')}"]`, { below: false });
  ok('Reading glasses moved to the top of the list', JSON.stringify(await lines('#chkTodo')) === JSON.stringify(['Reading glasses', 'Passport', 'Phone charger', 'Toothbrush', 'Sun cream']),
    JSON.stringify(await lines('#chkTodo')));
  ok('  and saved', (await writes('checklist_items', 'update')).some(w => 'sort_order' in w.patch));
  await clearToasts();
  await p.click('#chkUntick'); await settle(400);
  ok('Untick all asks, then unticks every line', asked.some(q => /Untick everything on "Things to pack travelling"/.test(q))
    && !(await store()).checklist_items.some(x => x.done) && /All unticked/.test(await toasts()));
  ok('  each still in its place', JSON.stringify(await lines('#chkTodo'))
    === JSON.stringify(['Reading glasses', 'Passport', 'Phone charger', 'Toothbrush', 'Sun cream']), JSON.stringify(await lines('#chkTodo')));
  ok('  nothing said of ticked ones', await ev(() => !$('chkUntick') && !/ ticked /.test($('chkListBody').textContent)));
  await holdSlide(p, `[data-hm="chki:${await id('Sun cream')}"] .mid`, `[data-hm="chki:${await id('Passport')}"]`, { below: false });
  ok('Holding the words (not the grip) lifts a line too', (await lines('#chkTodo')).indexOf('Sun cream') < 4, JSON.stringify(await lines('#chkTodo')));
  await clearToasts();

  console.log('\nChanging and taking off');
  answer = 'Passports (both)';
  await p.click(`[data-chkedit="${await id('Passport')}"]`); await settle(300);
  ok('tapping the words asks for the new wording, and saves it', (await lines('#chkTodo')).includes('Passports (both)')
    && (await store()).checklist_items.some(x => x.text === 'Passports (both)'));
  await p.click(`[data-chkdel="${await id('Toothbrush')}"]`); await settle(300);
  ok('× takes a line off', !(await lines('#chkTodo')).includes('Toothbrush') && (await store()).checklist_items.length === 4);
  answer = 'Packing list';
  await p.click('#chkListName'); await settle(300);
  ok('Rename changes the list\'s name at the top', await ev(() => $('chkListTitle').textContent === 'Packing list')
    && (await store()).checklists[0].name === 'Packing list');

  console.log('\nSharing');
  ok('Who can use this list shows the others who sign in', await ev(() =>
    [...document.querySelectorAll('[data-chkshare]')].map(x => x.dataset.chkshare).join('|') === 'sandra|other'));
  await ev(() => { const d = document.querySelector('#chkListBody details'); d.open = true; });
  await p.check('[data-chkshare="sandra"]'); await settle(400);
  ok('ticking Sandra shares it with her', (await store()).checklist_shares.some(x => x.list_id === L1 && x.user_id === 'sandra') && /Shared/.test(await toasts()));
  await clearToasts();
  await ev(() => { document.querySelector('#chkListBody details').open = true; });
  await p.uncheck('[data-chkshare="sandra"]'); await settle(400);
  ok('  unticking stops it', !(await store()).checklist_shares.length && /No longer shared/.test(await toasts()));
  await ev(() => { document.querySelector('#chkListBody details').open = true; });
  await p.check('[data-chkshare="sandra"]'); await settle(400);

  console.log('\nBack to all the lists');
  await ev(() => backStep()); await settle(400);
  ok('the phone\'s Back goes from a list to all the lists', await top() === 'lists' && await ev(() => $('chkList').classList.contains('hidden')));
  ok('  each list with how much is ticked, and shared', await ev(() => /Packing list/.test($('lstBody').textContent)
    && /4 lines · shared/.test($('lstBody').textContent.replace(/\s+/g, ' '))));
  // A list Sandra made and shared with Barry, with a line she added and one ticked.
  await ev(() => { const T = window.__chk;
    T.checklists.push({ id: 900, owner_id: 'sandra', name: 'NZ catch up with', created_at: '2026-11-01T10:00:00Z' });
    T.checklist_shares.push({ list_id: 900, user_id: 'me' });
    T.checklist_items.push({ id: 901, list_id: 900, created_by: 'sandra', text: 'Auntie Pat', done: false, sort_order: 10, created_at: '2026-11-01T10:00:00Z' },
      { id: 902, list_id: 900, created_by: 'sandra', text: 'Ray', done: true, done_at: '2026-11-02T10:00:00Z', sort_order: 20, created_at: '2026-11-01T10:00:01Z' }); });
  answer = 'Estate agents';
  await p.click('#lstAdd'); await settle(500);
  await ev(() => backStep()); await settle(400);
  const names = () => ev(() => [...document.querySelectorAll('#lstBody .chkrow .t')].map(e => e.textContent));
  ok('new lists, and ones just shared with you, go at the top, the newest first', JSON.stringify(await names())
    === JSON.stringify(['Estate agents', 'Packing list', 'NZ catch up with']), JSON.stringify(await names()));
  ok('  Sandra\'s says whose it is, with 1 of 2 ticked', await ev(() =>
    /1 of 2 ticked · Sandra’s/.test(document.querySelector('[data-chkopen="900"]').textContent.replace(/\s+/g, ' '))));
  await ev(() => { window.__writes.length = 0; });
  await holdSlide(p, '[data-hm="chkl:900"]', '[data-hm="chkl:' + (await store()).checklists.find(x => x.name === 'Estate agents').id + '"]', { below: false });
  ok('Holding a list and sliding it puts it where you want it', JSON.stringify(await names())
    === JSON.stringify(['NZ catch up with', 'Estate agents', 'Packing list']), JSON.stringify(await names()));
  const ht = await homeTiles();
  ok('  that order is yours, kept with the home screen settings', ht && Array.isArray(ht.chkorder) && ht.chkorder[0] === 900 && ht.chkorder.length === 3
    && ht.tiles && ht.intro);
  ok('  and comes back next time', await ev(() => { MY_PROFILE.home_tiles = window.__writes.filter(x => x.op === 'update' && x.table === 'profiles').pop().patch.home_tiles;
    CHK_ORDER = []; loadTiles(); return CHK_ORDER.join(',') === MY_PROFILE.home_tiles.chkorder.join(','); }));
  await p.click('[data-chkopen="900"]'); await settle(400);
  ok('Sandra\'s list: no Rename, nothing to share or delete, and a word that it is hers', await ev(() =>
    $('chkListName').hidden && !document.querySelector('[data-chkshare]') && !$('chkDelList')
    && /Sandra shared this list with you/.test($('chkListBody').textContent)));
  ok('  her lines say who added them; Barry can still add and tick', await ev(() => /added by Sandra/.test($('chkTodo').textContent)) && await there('#chkNew'));
  await p.fill('#chkNew', 'Kevin'); await p.press('#chkNew', 'Enter'); await settle(300);
  ok('  a line Barry adds goes on her list as his', (await store()).checklist_items.some(x => x.list_id === 900 && x.text === 'Kevin' && x.created_by === 'me'));
  // Somebody else changes it meanwhile: Refresh shows it.
  await ev(() => window.__chk.checklist_items.push({ id: 903, list_id: 900, created_by: 'sandra', text: 'Cousin Jo', done: false, sort_order: 5, created_at: '2026-12-04T13:00:00Z' }));
  await ev(() => refreshAll()); await settle(600);
  ok('Refresh at the top picks up what someone else added', (await lines('#chkTodo'))[0] === 'Cousin Jo' && await top() === 'chkList');
  await p.click('#chkListBack'); await settle(300);

  console.log('\nDeleting a list');
  const E = (await store()).checklists.find(x => x.name === 'Estate agents').id;
  await p.click(`[data-chkopen="${E}"]`); await settle(300);
  await ev(() => { document.querySelector('#chkListBody details').open = true; });
  sayYes = false; await p.click('#chkDelList'); await settle(300);
  ok('Delete this list asks first; Cancel keeps it', asked.some(q => /Delete the list "Estate agents"/.test(q) && /cannot be undone/.test(q))
    && (await store()).checklists.some(x => x.id === E));
  sayYes = true; await p.click('#chkDelList'); await settle(500);
  ok('  OK deletes it and goes back to all the lists', !(await store()).checklists.some(x => x.id === E) && await top() === 'lists'
    && !(await names()).includes('Estate agents') && /List deleted/.test(await toasts()));

  console.log('\nOn a narrow phone (360 wide)');
  await p.setViewportSize({ width: 360, height: 760 });
  await p.click(`[data-chkopen="${L1}"]`); await settle(400);
  const wide = () => ev(() => [...document.querySelectorAll('#lists *, #chkList *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1)
    .map(e => e.tagName + '.' + e.className).slice(0, 4));
  ok('nothing off the side of a list or of all the lists', (await wide()).length === 0, JSON.stringify(await wide()));
  ok('  the tick and the × big enough for a thumb', await ev(() => { const t = document.querySelector('#chkTodo .tick').getBoundingClientRect(),
    d = document.querySelector('#chkTodo .del').getBoundingClientRect(); return t.width >= 26 && d.height >= 26; }));
  await ev(() => AREA_SHUT.lists()); await settle(200);
  ok('Leaving Lists puts both screens away', await ev(() => $('lists').classList.contains('hidden') && $('chkList').classList.contains('hidden') && CHK_CUR === null));
  await p.setViewportSize({ width: 390, height: 844 });
  ok('the app\'s own backup copies the three Lists tables', await ev(() => /from checklists t\b/.test(BACKUP_SQL_1)
    && /from checklist_items t\b/.test(BACKUP_SQL_1) && /from checklist_shares t\b/.test(BACKUP_SQL_1)));

  // ---------------------------------------------------------------
  console.log('\nConnections in order (ML485)');
  await ev(async () => {
    const R = window.__rows;
    R.link_kinds = [
      { id: 1, name: 'Friend of', inverse_name: 'Friend of', sort_order: 10, tree_role: null },
      { id: 2, name: 'Colleague of', inverse_name: 'Colleague of', sort_order: 20, tree_role: null },
      { id: 3, name: 'Moored near', inverse_name: 'Moored near', sort_order: 30, tree_role: null },
      { id: 4, name: 'Married to', inverse_name: 'Married to', sort_order: 40, tree_role: 'partner' },
      { id: 5, name: 'Partner of', inverse_name: 'Partner of', sort_order: 45, tree_role: 'partner' },
      { id: 6, name: 'Parent of', inverse_name: 'Child of', sort_order: 50, tree_role: 'parent' },
      { id: 7, name: 'Child of', inverse_name: 'Parent of', sort_order: 60, tree_role: 'child' },
      { id: 8, name: 'Sibling of', inverse_name: 'Sibling of', sort_order: 70, tree_role: 'sibling' }];
    const c = (id, first, last, birth, who = 'me') => ({ id, created_by: who, first_name: first, last_name: last, birth_date: birth || null, contact_groups: [] });
    R.contacts.push(c(10, 'Barry', 'Teutenberg', '1960-05-05'), c(11, 'Jamie', 'Teutenberg', '1990-03-01'), c(12, 'Tom', 'Teutenberg', '1993-07-01'),
      c(13, 'Frank', 'Teutenberg', '1930-01-01'), c(14, 'June', 'Teutenberg', '1934-01-01'), c(15, 'Kate', 'Teutenberg', '1963-01-01'),
      c(16, 'Pam', 'Boater'), c(17, 'Pete', 'Boater'), c(18, 'Ann', 'Office'), c(19, 'Bob', 'Moorings'), c(20, 'Liz', 'Earlier'),
      c(30, 'Shared', 'Person', null, 'sandra'));
    const l = (id, from, to, kind, made, extra = {}) => Object.assign({ id, from_contact: from, to_contact: to, kind, created_at: made, pinned: false, on_tile: false }, extra);
    R.relationships = [
      l(101, 10, 2, 'Married to', '2024-01-01T00:00:00Z', { family: { married: { d: '2005-06-01' } } }),
      l(102, 20, 10, 'Partner of', '2023-01-01T00:00:00Z', { family: { married: { d: '1985-01-01' } } }),
      l(103, 10, 11, 'Parent of', '2024-02-01T00:00:00Z'),
      l(104, 12, 10, 'Child of', '2024-02-02T00:00:00Z'),
      l(105, 10, 13, 'Child of', '2024-03-01T00:00:00Z'),
      l(106, 14, 10, 'Parent of', '2024-03-02T00:00:00Z'),
      l(107, 15, 10, 'Sibling of', '2024-04-01T00:00:00Z'),
      l(108, 10, 17, 'Friend of', '2026-01-01T00:00:00Z'),
      l(109, 10, 16, 'Friend of', '2026-06-01T00:00:00Z'),
      l(110, 18, 10, 'Colleague of', '2025-01-01T00:00:00Z'),
      l(111, 10, 19, 'Moored near', '2025-05-01T00:00:00Z'),
      l(112, 30, 13, 'Friend of', '2025-05-01T00:00:00Z'),
      l(113, 30, 14, 'Friend of', '2025-06-01T00:00:00Z')];
    await loadAll();
  });
  const rows = () => ev(() => [...document.querySelectorAll('#detBody .linkrow')].map(r =>
    r.querySelector('.kind').textContent + ' ' + r.querySelector('.to').textContent.split(' ')[0]));
  await ev(() => openDetail(10)); await settle(500);
  const want = ['Friend of Pam', 'Friend of Pete', 'Colleague of Ann', 'Moored near Bob', 'Married to Sandra', 'Partner of Liz',
    'Parent of Tom', 'Parent of Jamie', 'Sibling of Kate', 'Child of June', 'Child of Frank'];
  ok('Barry\'s card: friends, colleague and moored near at the top, the newest friend first', JSON.stringify((await rows()).slice(0, 4)) === JSON.stringify(want.slice(0, 4)),
    JSON.stringify(await rows()));
  ok('  then Married to, the newest partner first by wedding date', JSON.stringify((await rows()).slice(4, 6)) === JSON.stringify(want.slice(4, 6)));
  ok('  then his children, youngest first, whichever way round the link was made', JSON.stringify((await rows()).slice(6, 8)) === JSON.stringify(want.slice(6, 8)));
  ok('  then his sister, then his parents at the bottom', JSON.stringify((await rows()).slice(8)) === JSON.stringify(want.slice(8)));
  ok('  each row has a grip, and the name is not a button so it can be held', await ev(() =>
    [...document.querySelectorAll('#detBody .linkrow')].every(r => r.querySelector(':scope > .grip') && r.querySelector('div.to[role="button"]') && r.dataset.hm)));
  ok('  the note says how to change the order', await ev(() => /Hold one for a moment and slide it to change the order/.test($('detBody').textContent)));
  ok('  no Back to the usual order yet', !(await there('#linkOrderBack')));

  await ev(() => { window.__writes.length = 0; });
  await holdSlide(p, '[data-hm="clink:10:111"]', '[data-hm="clink:10:109"]', { below: false });
  ok('Holding Bob and sliding him to the top moves him there', (await rows())[0] === 'Moored near Bob' && (await rows())[1] === 'Friend of Pam', JSON.stringify(await rows()));
  let h = await homeTiles();
  ok('  saved for Barry alone, with his home screen settings, and Order saved', h && Array.isArray(h.linkorder['10']) && h.linkorder['10'][0] === 111
    && h.linkorder['10'].length === 11 && /Order saved/.test(await toasts()));
  ok('  the contact itself is not changed, so the Family Tree keeps its own order', !(await writes('contacts', 'update')).length && !(await writes('relationships')).length);
  await clearToasts();
  await holdSlide(p, '[data-hm="clink:10:105"] .to', '[data-hm="clink:10:101"]', { below: false });
  // (How far it goes depends on how long it is held near the top, where the screen creeps along.)
  ok('Holding a name (not the grip) lifts the row too: Frank moved up', (await rows()).indexOf('Child of Frank') < 9
    && (await homeTiles()).linkorder['10'].indexOf(105) < 9, JSON.stringify(await rows()));
  ok('Back to the usual order shows once it has been moved', await there('#linkOrderBack'));

  // A new connection after the order was set goes in where it would have come.
  await ev(async () => { window.__rows.relationships.push({ id: 114, from_contact: 10, to_contact: 1, kind: 'Friend of', created_at: '2026-11-30T00:00:00Z', pinned: false, on_tile: false });
    LINKS = await famEverydayLinks(); openDetail(10, true); });
  await settle(400);
  ok('a connection made since goes in where it would have come: the newest friend, at the top, with Bob after it', (await rows())[0] === 'Friend of Dickie'
    && (await rows())[1] === 'Moored near Bob', JSON.stringify(await rows()));

  await clearToasts();
  await p.click('#linkOrderBack'); await settle(500);
  h = await homeTiles();
  ok('Back to the usual order puts it back, and forgets the order', (await rows())[0] === 'Friend of Dickie' && (await rows())[1] === 'Friend of Pam'
    && (await rows()).slice(-2).join('|') === 'Child of June|Child of Frank' && !('10' in h.linkorder) && /Back in the usual order/.test(await toasts()));
  ok('  and it goes away', !(await there('#linkOrderBack')));

  await p.click('[data-hm="clink:10:108"] .to'); await settle(500);
  ok('A quick tap on a name still opens that contact', await ev(() => CURRENT && CURRENT.id === 17));
  ok('  Pete has one connection: no grip, his link is a button as before', await ev(() => {
    const r = document.querySelectorAll('#detBody .linkrow'); return r.length === 1 && !r[0].dataset.hm && !r[0].querySelector('.grip') && r[0].querySelector('button.to'); }));
  await ev(() => openDetail(30)); await settle(400);
  ok('A contact Sandra shared with Barry can be put in order too (the order is his alone)', await ev(() =>
    document.querySelectorAll('#detBody .linkrow[data-hm]').length === 2));
  await ev(() => openDetail(10)); await settle(400);
  await p.click('[data-pin="101"]'); await settle(400);
  ok('Top of page still works on a row that can be moved', (await writes('relationships', 'update')).some(w => w.patch.pinned === true));
  ok('the Connections help says how the order works', await ev(() => /Back to the usual order/.test($('helpBody').innerHTML) || (openHelp('contacts'), /Back to the usual order/.test($('helpBody').innerHTML))));
  await ev(() => { $('help').classList.add('hidden'); lockBackground(); });
  await p.setViewportSize({ width: 360, height: 760 });
  await ev(() => openDetail(10, true)); await settle(400);
  ok('nothing off the side of the Connections card at 360 wide', await ev(() =>
    [...document.querySelectorAll('#detBody .linkrow, #detBody .linkrow *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)));

  console.log('\nErrors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
