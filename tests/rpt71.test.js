// Step 71 (repeating Diary entries, ML433, 30 Nov 2026) run for real in an
// in-memory Postgres (pglite): it runs, runs again safely, adds the rpt
// column to items, leaves the rows already there alone, and its check at the
// end shows a tick. repeat1130.test.js checks the app and the sender.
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
  await db.exec(`create table items (id bigint generated always as identity primary key, kind text,
      title text, repeat_every text default 'none', starts_at timestamptz, due_at timestamptz);
    insert into items (kind, title, repeat_every) values ('appointment', 'Choir', 'weekly'), ('todo', 'Bins', 'none');`);
  const step = fs.readFileSync(path.join(DB, 'contacts-step71.sql'), 'utf8');

  console.log('\nStep 71');
  let ran = null; try { await db.exec(step); } catch (e) { ran = e.message; }
  ok('step 71 runs', ran === null, ran);
  ran = null; try { await db.exec(step); } catch (e) { ran = e.message; }
  ok('  and runs again safely', ran === null, ran);
  const chk = await db.query(step.slice(step.indexOf('select \'items rpt\'')));
  ok('  its check at the end shows 1 tick', chk.rows.length === 1 && chk.rows[0].ok === '✓', JSON.stringify(chk.rows));
  const rows = (await db.query('select title, repeat_every, rpt from items order by id')).rows;
  ok('the entries already there are left as they were', rows.length === 2 && rows.every(r => r.rpt === null)
    && rows[0].repeat_every === 'weekly', JSON.stringify(rows));
  const rule = { every: 2, unit: 'week', days: [2], start: '2026-12-01', cur: '2026-12-01', past: { '2026-11-17': 'done' },
    reminds: [['2026-12-01T06:00:00.000Z', '2026-12-01T07:00:00.000Z']] };
  await db.query('update items set rpt = $1 where title = $2', [JSON.stringify(rule), 'Bins']);
  const back = (await db.query('select rpt from items where title = $1', ['Bins'])).rows[0].rpt;
  const same = (a, b) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(a).sort());
  ok('a rule goes in and comes back as it went', same(back, rule) && JSON.stringify(back.past) === JSON.stringify(rule.past)
    && JSON.stringify(back.reminds) === JSON.stringify(rule.reminds), JSON.stringify(back));
  ok('  and can be read by its parts', (await db.query(`select rpt->>'unit' as u from items where title = 'Bins'`)).rows[0].u === 'week');
  const c = (await db.query(`select col_description('items'::regclass, (select attnum from pg_attribute
    where attrelid = 'items'::regclass and attname = 'rpt')) as d`)).rows[0].d;
  ok('the column says what it holds', /ML433/.test(c || ''), c);
  ok('no names, emails or secrets in the step file', !/@[a-z0-9-]+\.[a-z]/i.test(step.replace(/YOUR-EMAIL-HERE/g, ''))
    && !/service_role|vapid|REMINDER_SECRET|sb_secret|eyJ/i.test(step));

  console.log(`\n${pass} passed, ${fail} failed`);
})();
