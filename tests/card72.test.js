// Step 72 (a credit card's number, locked, ML437, 30 Nov 2026) run for real
// in an in-memory Postgres (pglite): it runs, runs again safely, adds the two
// card columns to accounts, leaves the accounts already there alone, and its
// check at the end shows two ticks. card1130.test.js checks the app.
// Needs @electric-sql/pglite (npm install @electric-sql/pglite@0.2.17).
const fs = require('fs');
const path = require('path');
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch (e) { console.log('\nSkipped: needs @electric-sql/pglite for a real database.\n\n0 passed, 0 failed'); process.exit(0); }
const DB = path.join(__dirname, '..', 'database');
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };

(async () => {
  const db = new PGlite();
  await db.exec(`create table accounts (id bigint generated always as identity primary key, name text,
      kind text default 'current', sort_code text);
    insert into accounts (name, kind, sort_code) values ('Barclays Current', 'current', '20-00-00'), ('Amex Gold', 'credit card', null);`);
  const step = fs.readFileSync(path.join(DB, 'contacts-step72.sql'), 'utf8');

  console.log('\nStep 72');
  let ran = null; try { await db.exec(step); } catch (e) { ran = e.message; }
  ok('step 72 runs', ran === null, ran);
  ran = null; try { await db.exec(step); } catch (e) { ran = e.message; }
  ok('  and runs again safely', ran === null, ran);
  const chk = await db.query(step.slice(step.indexOf('select \'accounts \'')));
  ok('  its check at the end shows 2 ticks: card_last4 and card_lock', chk.rows.length === 2 && chk.rows.every(r => r.ok === '✓')
    && chk.rows.map(r => r.what).join() === 'accounts card_last4,accounts card_lock', JSON.stringify(chk.rows));
  const rows = (await db.query('select name, sort_code, card_last4, card_lock from accounts order by id')).rows;
  ok('the accounts already there are left as they were', rows.length === 2 && rows[0].sort_code === '20-00-00'
    && rows.every(r => r.card_last4 === null && r.card_lock === null), JSON.stringify(rows));
  const lock = { v: 1, kid: 'MxYjvJ1fxcSP', ps: 'AAAA', pi: 600000, pw: ['iv', 'ct'], rs: 'BBBB', ri: 600000, rc: ['iv', 'ct'], d: ['iv', 'ct'] };
  await db.query('update accounts set card_lock = $1, card_last4 = $2 where name = $3', [JSON.stringify(lock), '0005', 'Amex Gold']);
  const back = (await db.query(`select card_lock, card_last4 from accounts where name = 'Amex Gold'`)).rows[0];
  ok('a lock goes in and comes back as it went, with the last 4', JSON.stringify(Object.keys(back.card_lock).sort()) === JSON.stringify(Object.keys(lock).sort())
    && back.card_lock.kid === lock.kid && JSON.stringify(back.card_lock.d) === JSON.stringify(lock.d) && back.card_last4 === '0005', JSON.stringify(back));
  await db.query(`update accounts set card_lock = null, card_last4 = null where name = 'Amex Gold'`);
  ok('  and can be taken off again', (await db.query(`select card_lock from accounts where name = 'Amex Gold'`)).rows[0].card_lock === null);
  const c = (await db.query(`select col_description('accounts'::regclass, attnum) as d from pg_attribute
    where attrelid = 'accounts'::regclass and attname in ('card_last4', 'card_lock') order by attname`)).rows.map(r => r.d);
  ok('both columns say what they hold', c.length === 2 && c.every(d => /ML437/.test(d || '')), JSON.stringify(c));
  ok('no new table, so the backup scripts need no change', !/create table/i.test(step));
  ok('no names, emails or secrets in the step file', !/@[a-z0-9-]+\.[a-z]/i.test(step.replace(/YOUR-EMAIL-HERE/g, ''))
    && !/service_role|vapid|REMINDER_SECRET|sb_secret|eyJ/i.test(step) && !/Barry|Sandra|Teutenberg/i.test(step));

  console.log(`\n${pass} passed, ${fail} failed`);
})();
