// Step 77 and the reminders sender (ML497, 7 Dec 2026): a notification when
// a game comes round to you while the app is shut.
//
//   Step 77, run for real in an in-memory Postgres (pglite) after steps 57,
//   58, 60, 69, 73 and 74, as the live database has them: it runs, runs
//   again safely, its check shows 3 ticks, games going on are taken as told,
//   and game_turn_seen marks a turn told only for a player, only for the
//   turn it is now, only once, and without moving the game's updated_at.
//
//   The sender (database/send-reminders.ts), its game part run in node with
//   a stand-in for the database and the push service: who is told, when, in
//   what words, once a turn; a game on your own, or one you have just
//   started yourself, quietly marked told; and before step 77, games left
//   alone with the reminders still sent.
//
//   The service worker (sw.js): the notification keeps the game, and
//   tapping it opens that game in the app, open or shut.
//
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17) for
// the first part. Without it that part says it was skipped.
const fs = require('fs'), vm = require('vm'), path = require('path');
const DB = path.join(__dirname, '..', 'database');
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
const U = { me: '00000000-0000-0000-0000-00000000000a', sandra: '00000000-0000-0000-0000-00000000000b',
  other: '00000000-0000-0000-0000-00000000000c' };

async function database() {
  let PGlite;
  try { ({ PGlite } = require('@electric-sql/pglite')); }
  catch (e) { console.log('\nStep 77: skipped, needs @electric-sql/pglite for a real database.'); return; }
  console.log('\nStep 77, in a real database');
  const db = new PGlite();
  await db.exec(`create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
    create role authenticated; create role anon;
    create table profiles (id uuid primary key);
    insert into profiles values ('${U.me}'), ('${U.sandra}'), ('${U.other}');`);
  for (const n of [57, 58, 60, 69, 73, 74]) await db.exec(fs.readFileSync(path.join(DB, `contacts-step${n}.sql`), 'utf8'));
  const as = async (who, sql, args) => {
    try { const r = await db.transaction(async tx => { await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]); return tx.query(sql, args); });
      return { v: r.rows[0] && r.rows[0].v }; } catch (e) { return { err: e.message }; } };
  const game = async g => (await db.query('select *, xmin::text as x from games where id = $1', [g])).rows[0];

  // A game going on before step 77: Sandra's turn, the turn it is already.
  const G0 = Number((await as('me', 'select new_game($1::uuid[], 1) as v', [[U.me, U.sandra]])).v);
  const step = fs.readFileSync(path.join(DB, 'contacts-step77.sql'), 'utf8');
  let err = null;
  try { await db.exec(step); } catch (e) { err = e.message; }
  ok('step 77 runs', !err, err);
  const check = async () => (await db.query(step.split('-- ---------- Check it took ----------')[1])).rows;
  let rows = await check();
  ok('  its check shows 3 lines, each with a tick', rows.length === 3 && rows.every(r => r.ok === '✓'), JSON.stringify(rows));
  ok('  a game going on is taken as told: no notification for a turn from before', (await game(G0)).turn_told === 1);
  err = null; try { await db.exec(step); } catch (e) { err = e.message; }
  rows = await check();
  ok('  and runs again safely', !err && rows.length === 3 && rows.every(r => r.ok === '✓'), err || JSON.stringify(rows));

  // A new game: Sandra's turn, not told yet.
  const G1 = Number((await as('me', 'select new_game($1::uuid[], 1) as v', [[U.me, U.sandra]])).v);
  let g = await game(G1);
  ok('a new game is not told yet', g.turn_told === null && g.turn_no === 1 && g.turn === 1, JSON.stringify(g));
  const upd = String(g.updated_at);
  await as('other', 'select game_turn_seen($1, $2) as v', [G1, 1]);
  ok('  someone not in the game cannot mark it', (await game(G1)).turn_told === null);
  await as('sandra', 'select game_turn_seen($1, $2) as v', [G1, 2]);
  ok('  nor can a player for a turn it isn’t', (await game(G1)).turn_told === null);
  await as('sandra', 'select game_turn_seen($1, $2) as v', [G1, 1]);
  g = await game(G1);
  ok('  a player can, for the turn it is now', g.turn_told === 1);
  ok('  and the game’s time is left alone, as the sender waits on it', String(g.updated_at) === upd);
  const x = g.x;
  await as('me', 'select game_turn_seen($1, $2) as v', [G1, 1]);
  ok('  marked again: nothing is written, so nobody’s game reloads for it', (await game(G1)).x === x);
  // Whose turn moves on: told no longer covers it.
  await db.query('update games set turn = 0, turn_no = 2, updated_at = now() where id = $1', [G1]);
  g = await game(G1);
  ok('the turn moves on: the next one is not told yet', g.turn_told === 1 && g.turn_no === 2);

  const role = async (r, who) => { try { await db.transaction(async tx => {
    await tx.query(`select set_config('app.uid', $1, true)`, [U[who]]); await tx.query('set local role ' + r);
    await tx.query('select game_turn_seen($1, $2)', [G1, 2]); }); return 'ok'; } catch (e) { return e.message; } };
  ok('signed out, the app cannot call it', /permission denied/.test(await role('anon', 'me')));
  ok('signed in, it can', await role('authenticated', 'me') === 'ok' && (await game(G1)).turn_told === 2);

  ok('no names, emails, phone numbers or secrets in the step file',
    !/@[a-z0-9-]+\.[a-z]|\b0\d{9,10}\b|\+44|sb_secret|service_role|eyJ[A-Za-z0-9]{20}|REMINDER_SECRET\s*=|Barry|Sandra|Teutenberg/i.test(step));
  ok('no new tables, so the backup scripts need nothing new', !/create table/i.test(step));
}

// ---------- The sender ----------
function fakeAdmin(T, log) {
  return { from(t) {
    const q = { t, op: 'select', f: [], d: [], patch: null };
    const b = {
      select() { return b; },
      eq(k, v) { q.f.push(r => String(r[k]) === String(v)); q.d.push(k + '=' + v); return b; },
      in(k, vs) { q.f.push(r => vs.map(String).includes(String(r[k]))); q.d.push(k + ' in ' + vs.join('/')); return b; },
      is(k, v) { q.f.push(r => (r[k] ?? null) === v); return b; },
      lte(k, v) { q.f.push(r => r[k] <= v); return b; },
      gte(k, v) { q.f.push(r => r[k] >= v); return b; },
      update(p) { q.op = 'update'; q.patch = p; return b; },
      delete() { q.op = 'delete'; return b; },
      maybeSingle() { q.one = true; return b; },
      then(res, rej) {
        try {
          if (T.__error && T.__error[t] && q.op === 'select') return res({ data: null, error: { message: T.__error[t] } });
          const rows = (T[t] || []).filter(r => q.f.every(f => f(r)));
          if (q.op !== 'select') log.push(q.op + ' ' + t + ' ' + q.d.join(' & ') + (q.patch ? ' ' + JSON.stringify(q.patch) : ''));
          if (q.op === 'update') rows.forEach(r => Object.assign(r, q.patch));
          if (q.op === 'delete') T[t] = T[t].filter(r => !rows.includes(r));
          return res({ data: q.one ? rows[0] || null : JSON.parse(JSON.stringify(rows)), error: null });
        } catch (e) { return rej(e); }
      },
    };
    return b;
  } };
}

async function sender() {
  console.log('\nThe reminders sender: game turns');
  const ts = fs.readFileSync(path.join(DB, 'send-reminders.ts'), 'utf8');
  const a = ts.indexOf('// ---------- Games'), z = ts.indexOf('Deno.serve');
  ok('the game part sits between the reminders’ dates and Deno.serve', a > ts.indexOf('function nextReminder') && z > a);
  const code = ts.slice(a, z).replace(/: (any|string|number|Date)(\[\])?/g, '');
  const T = {}, log = [], sent = [];
  const build = async ({ subscription, message }) => ({ endpoint: subscription.endpoint, headers: { topic: message.options.topic, ttl: message.options.ttl },
    body: JSON.stringify(message.payload) });
  const fetch = async (endpoint, o) => { sent.push({ endpoint, p: JSON.parse(o.body), h: o.headers });
    const gone = /gone/.test(endpoint); return { ok: !gone, status: gone ? 410 : 201, text: async () => '' }; };
  const S = new Function('admin', 'buildPushHTTPRequest', 'fetch', 'whenText', 'forReminder', 'nextReminder',
    code + '; return { turnsToTell, firstName, andList, turnMessage, pushTo, sendTurns };')(fakeAdmin(T, log), build, fetch, () => '', x => x, () => null);

  const now = new Date('2026-12-07T12:00:00Z'), ago = s => new Date(now.getTime() - s * 1000).toISOString();
  const pl = (game_id, ...us) => us.map((u, seat) => ({ game_id, user_id: u, seat }));
  T.profiles = [{ id: 'B', display_name: 'Barry Teutenberg', email: 'b@example.com' }, { id: 'S', display_name: 'Sandra', email: 's@example.com' },
    { id: 'P', display_name: 'pat.jones@example.com', email: 'pat.jones@example.com' }, { id: 'Q', display_name: null, email: 'quinn@example.com' }];
  T.push_subscriptions = [{ id: 1, user_id: 'S', endpoint: 'https://push/s-phone', keys: {} }, { id: 2, user_id: 'S', endpoint: 'https://push/s-gone', keys: {} },
    { id: 3, user_id: 'B', endpoint: 'https://push/b-phone', keys: {} }, { id: 4, user_id: 'P', endpoint: 'https://push/p-phone', keys: {} }];
  T.games = [
    { id: 1, kind: 'cargo', status: 'playing', turn: 1, turn_no: 6, turn_told: 5, created_by: 'B', updated_at: ago(120) },      // Sandra's turn, 2 min ago
    { id: 2, kind: 'cargo', status: 'playing', turn: 1, turn_no: 6, turn_told: 5, created_by: 'B', updated_at: ago(10) },       // only 10 seconds ago
    { id: 3, kind: 'pounds', status: 'playing', turn: 0, turn_no: 6, turn_told: 6, created_by: 'B', updated_at: ago(600) },     // told already
    { id: 4, kind: 'pounds', status: 'playing', turn: 0, turn_no: 3, turn_told: 1, created_by: 'B', updated_at: ago(600) },     // on your own
    { id: 5, kind: 'backgammon', status: 'playing', turn: 0, turn_no: 1, turn_told: null, created_by: 'B', updated_at: ago(90) }, // you started it, your go
    { id: 6, kind: 'backgammon', status: 'playing', turn: 1, turn_no: 1, turn_told: null, created_by: 'B', updated_at: ago(90) }, // you started it, her go
    { id: 7, kind: 'lockkeeper', status: 'playing', turn: 2, turn_no: 9, turn_told: 7, created_by: 'S', updated_at: ago(300) },  // Loxx, three of you
    { id: 8, kind: 'cargo', status: 'ended', turn: 1, turn_no: 9, turn_told: 3, created_by: 'B', updated_at: ago(300) },        // over
    { id: 9, kind: null, status: 'playing', turn: 1, turn_no: 4, turn_told: 3, created_by: 'S', updated_at: ago(300) },          // the first Loxx games had no kind
  ];
  T.game_players = [...pl(1, 'B', 'S'), ...pl(2, 'B', 'S'), ...pl(3, 'B', 'S'), ...pl(4, 'B'), ...pl(5, 'B', 'S'), ...pl(6, 'B', 'S'),
    ...pl(7, 'S', 'Q', 'P'), ...pl(8, 'B', 'S'), ...pl(9, 'S', 'B')];

  const r = await S.sendTurns(now, {}, 'mailto:x@example.invalid');
  const to = (id, ep) => sent.filter(s => s.p.game === id && (!ep || s.endpoint.includes(ep)));
  const told = id => T.games.find(g => g.id === id).turn_told;
  ok('Sandra’s turn, two minutes on: her phone is told', to(1, 's-phone').length === 1 && told(1) === 6, JSON.stringify(sent.map(s => s.endpoint + ' ' + s.p.game)));
  const m1 = to(1, 's-phone')[0]?.p || {};
  ok('  "Your turn in Cargo", "Playing with Barry"', m1.title === 'Your turn in Cargo' && m1.body === 'Playing with Barry', JSON.stringify(m1));
  ok('  tapping it goes to the game', m1.url === '/Contacts/#game=1' && m1.game === 1 && m1.tag === 'game1' && !m1.itemId);
  ok('  only to her: not to Barry, who has just played', to(1, 'b-phone').length === 0);
  ok('  a phone the browser has thrown away is forgotten', !T.push_subscriptions.some(s => s.id === 2) && log.some(l => /^delete push_subscriptions id=2/.test(l)));
  ok('  it keeps for an hour, not six like a reminder', to(1, 's-phone')[0]?.h.ttl === 3600 && to(1, 's-phone')[0]?.h.topic === 'game1');
  ok('only ten seconds on: it waits, as a phone with the app open says so itself', to(2).length === 0 && told(2) === 5);
  ok('told already: not again', to(3).length === 0 && told(3) === 6);
  ok('a game on your own: marked told, with no message', to(4).length === 0 && told(4) === 3);
  ok('a game you started, your go first: no message for that', to(5).length === 0 && told(5) === 1);
  ok('a game you started, her go first: "Barry has started a game with you"', to(6, 's-phone').length === 1
    && to(6, 's-phone')[0].p.title === 'Your turn in Backgammon' && to(6, 's-phone')[0].p.body === 'Barry has started a game with you' && told(6) === 1,
    JSON.stringify(to(6)[0]?.p));
  const m7 = to(7, 'p-phone')[0]?.p || {};
  ok('Loxx with three: "Your turn in Loxx", the others named', m7.title === 'Your turn in Loxx' && m7.body === 'Playing with Sandra and quinn' && told(7) === 9, JSON.stringify(m7));
  ok('  a name that is only an email address: the start of it, as in the app', S.firstName({ display_name: 'pat.jones@example.com', email: 'pat.jones@example.com' }) === 'pat.jones'
    && S.firstName({ display_name: 'Barry Teutenberg' }) === 'Barry' && S.firstName(null) === 'Someone');
  ok('a game that is over: left alone', to(8).length === 0 && told(8) === 3);
  ok('an early Loxx game with no kind: Loxx', to(9, 'b-phone')[0]?.p.title === 'Your turn in Loxx' && told(9) === 4);
  ok('each marked for its own turn only, in case the game has moved on meanwhile',
    log.filter(l => /^update games/.test(l)).every(l => /id=\d+ & turn_no=\d+ \{"turn_told":\d+\}$/.test(l)), log.join('\n'));
  ok('the sender says how many it looked at and sent', r.turns === 6 && r.turnsSent === 4, JSON.stringify(r));
  ok('three or more: "Sandra, Quinn and Pat"', S.andList(['Sandra', 'Quinn', 'Pat']) === 'Sandra, Quinn and Pat' && S.andList(['Sandra']) === 'Sandra' && S.andList([]) === '');

  sent.length = 0; log.length = 0;
  const again = await S.sendTurns(new Date(now.getTime() + 60000), {}, 'mailto:x@example.invalid');
  ok('a minute later: the game that waited is told, nothing twice', sent.length === 1 && sent[0].p.game === 2 && told(2) === 6, JSON.stringify(sent.map(s => s.p.game)));

  sent.length = 0; log.length = 0;
  T.__error = { games: 'column games.turn_told does not exist' };
  T.games.find(g => g.id === 2).turn_no = 7;
  const before = await S.sendTurns(new Date(now.getTime() + 120000), {}, 'mailto:x@example.invalid');
  ok('before step 77 is run: games are left alone, without a fault', before.turns === 0 && sent.length === 0 && log.length === 0);
  delete T.__error;

  ok('the reminders are sent first, and a fault with games cannot stop them',
    /const r = await sendReminders\(now, privateJWK, adminContact\);\s*if \("error" in r\)[\s\S]*?try \{\s*t = await sendTurns\(now, privateJWK, adminContact\);\s*\} catch/.test(ts)
    && /JSON\.stringify\(\{ \.\.\.r, \.\.\.t \}\)/.test(ts));
  ok('a reminder still goes to its owner and everyone it is shared with, with its buttons', /\[\.\.\.new Set\(\[it\.created_by, \.\.\.\(shares \?\? \[\]\)\.map/.test(ts)
    && /itemId: it\.id,/.test(ts) && /pushTo\(people, payload, "item" \+ it\.id, 6 \* 60 \* 60/.test(ts));
  ok('no secrets in the sender', !/sb_secret|eyJ[A-Za-z0-9]{20}|"d":\s*"|service_role/.test(ts));
}

// ---------- The service worker ----------
async function worker() {
  console.log('\nThe service worker: the game’s notification');
  const src = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const on = {}, shown = [], opened = [], said = [];
  let clients = [];
  const self = { addEventListener: (k, f) => { on[k] = f; },
    registration: { showNotification: async (title, o) => { shown.push({ title, o }); } },
    clients: { matchAll: async () => clients, openWindow: async u => { opened.push(u); }, claim: async () => {} }, skipWaiting: () => {} };
  vm.runInNewContext(src, { self, URL, Response, console, setTimeout });
  const fire = async (k, e) => { let w; e.waitUntil = p => { w = p; }; on[k](e); await w; };
  await fire('push', { data: { json: () => ({ title: 'Your turn in Cargo', body: 'Playing with Barry', tag: 'game1', game: 1, url: '/Contacts/#game=1' }) } });
  const n = shown[0] || { o: {} };
  ok('it shows "Your turn in Cargo", keeping which game', n.title === 'Your turn in Cargo' && n.o.data.game === 1 && n.o.data.url === '/Contacts/#game=1' && n.o.tag === 'game1');
  ok('  with no Put off buttons, which are for reminders', Array.isArray(n.o.actions) && n.o.actions.length === 0);
  const tap = data => fire('notificationclick', { notification: { data, close() {} }, action: '' });
  let focused = 0;
  clients = [{ url: 'https://shared-contacts.github.io/Contacts/', postMessage: m => said.push(m), focus: async () => { focused++; } }];
  await tap(n.o.data);
  ok('tapped with the app open: the app is asked to open game 1, and comes to the front', said.length === 1 && said[0].openGame === 1 && focused === 1 && !opened.length, JSON.stringify(said));
  clients = [];
  await tap(n.o.data);
  ok('tapped with the app shut: it starts at the game', opened[0] === '/Contacts/#game=1', JSON.stringify(opened));
  said.length = 0; opened.length = 0;
  clients = [{ url: 'https://shared-contacts.github.io/Contacts/', postMessage: m => said.push(m), focus: async () => {} }];
  await fire('push', { data: { json: () => ({ title: 'Dentist', body: 'Tomorrow', tag: 'item5', itemId: 5, url: '/Contacts/' }) } });
  ok('a reminder is as before: with its Put off buttons', shown[1].o.actions.length === 3 && shown[1].o.data.itemId === 5 && shown[1].o.data.game === null);
  await tap(shown[1].o.data);
  ok('  and tapping it just brings the app to the front', said.length === 0 && !opened.length);
  await fire('notificationclick', { notification: { data: shown[1].o.data, close() {} }, action: 'snooze-1' });
  ok('  Put off still asks the app to put it off', said.length === 1 && said[0].snooze && said[0].snooze.itemId === 5 && said[0].snooze.hours === 1);
}

(async () => {
  try { await database(); } catch (e) { fail++; console.log('  ✗ the database part crashed  <- ' + e.message); }
  try { await sender(); } catch (e) { fail++; console.log('  ✗ the sender part crashed  <- ' + e.stack); }
  try { await worker(); } catch (e) { fail++; console.log('  ✗ the service worker part crashed  <- ' + e.stack); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
