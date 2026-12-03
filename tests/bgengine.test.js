// Backgammon's rules and the app's player (ML466, 2 Dec 2026), on their own,
// taken from index.html: the moves a roll allows (both numbers if possible,
// else the higher; doubles four times; the bar first; bearing off), where a
// tapped counter can go, gammons and backgammons, every play of random games
// checked against a slow count of the same thing, the app's choice of play
// (Hard better than Easy, and quick enough on a phone), and its doubling
// (when to double, take and drop). bg.test.js plays it on the screen;
// bg74.test.js and twobg.test.js check step 74 keeps the same rules.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {}; vm.createContext(ctx);
const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const ENGINE = page.slice(page.indexOf('/* ---------- the rules ----------'), page.indexOf('/* ---------- the board ----------'));
vm.runInContext(ENGINE + '\nthis.E={BG_START_PTS,bgSide,bgJoin,bgStep,bgMost,bgTurn,bgOk,bgDo,bgTargets,bgPlays,bgWinKind,bgPips,bgNoContact,bgEval,bgAppChoose,bgReply,bgOdds,bgRaceP,bgAppDoubles,bgAppTakes,bgDiceList};', ctx);
const E = ctx.E;
let pass = 0, fail = 0;
const ok = (w, c, e = '') => { if (c) { pass++; console.log('  ✓ ' + w); } else { fail++; console.log('  ✗ ' + w + (e ? '  <- ' + e : '')); } };
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const die = () => 1 + Math.floor(rnd() * 6);
const start = () => ({ pts: E.BG_START_PTS.slice(), bar: [0, 0], off: [0, 0] });

const { a, b } = E.bgSide(start(), 0);
ok('the start: 2, 5, 3 and 5 on the 24, 13, 8 and 6 points, 167 pips each', a[24] === 2 && a[13] === 5 && a[8] === 3 && a[6] === 5
  && E.bgPips(a) === 167 && E.bgPips(b) === 167 && a.reduce((x, y) => x + y) === 15 && JSON.stringify(a) === JSON.stringify(b));
const s1 = E.bgSide(start(), 1);
ok('seat 1 sees the same from its side', JSON.stringify(s1.a) === JSON.stringify(a));
ok('and back again', JSON.stringify(E.bgJoin(a, b, 0).pts) === JSON.stringify(E.BG_START_PTS) && JSON.stringify(E.bgJoin(s1.a, s1.b, 1).pts) === JSON.stringify(E.BG_START_PTS));

// Brute force: every sequence, every order, the most numbers, the higher if only one.
function brute(a, b, dice) {
  const all = []; const left0 = E.bgDiceList(dice);
  const go = (a, b, left, n) => {
    let moved = false;
    for (let i = 0; i < left.length; i++) for (let f = 25; f >= 1; f--) {
      const s = E.bgStep(a, b, f, left[i]); if (!s) continue; moved = true;
      go(s.a, s.b, left.slice(0, i).concat(left.slice(i + 1)), n.concat([left[i]]));
    }
    if (!moved) all.push({ a, b, n });
  };
  go(a, b, left0, []);
  const most = all.reduce((m, x) => Math.max(m, x.n.length), 0);
  let list = all.filter(x => x.n.length === most);
  if (most === 1 && dice[0] !== dice[1]) { const hi = Math.max(...dice), h = list.filter(x => x.n[0] === hi); if (h.length) list = h; }
  return new Set(list.map(x => x.a.join() + '|' + x.b.join()));
}
const key = p => p.a.join() + '|' + p.b.join();
// Random positions from random play.
function randomGame(onEach) {
  let bd = start(), seat = 0;
  for (let ply = 0; ply < 300; ply++) {
    const { a, b } = E.bgSide(bd, seat), dice = [die(), die()];
    onEach && onEach(a, b, dice);
    const plays = E.bgPlays(a, b, dice), p = plays[Math.floor(rnd() * plays.length)];
    if (p.a[0] === 15) return ply;
    Object.assign(bd, E.bgJoin(p.a, p.b, seat)); seat = 1 - seat;
  }
  return -1;
}
let same = 0, diff = 0, firstDiff = '';
for (let g = 0; g < 25; g++) randomGame((a, b, dice) => {
  const want = brute(a, b, dice), got = new Set(E.bgPlays(a, b, dice).map(key));
  if (want.size === got.size && [...want].every(k => got.has(k))) same++; else { diff++; if (!firstDiff) firstDiff = JSON.stringify({ a, b, dice, want: want.size, got: got.size }); }
});
ok('every way to play a roll, checked against trying every order (' + same + ' positions)', diff === 0, firstDiff);

// A turn played step by step allows exactly what some whole play allows.
let tOk = 0, tBad = '';
for (let g = 0; g < 10; g++) randomGame((a, b, dice) => {
  const want = brute(a, b, dice);
  const reach = new Set(); let stuck = 0;
  const walk = t => {
    let any = false;
    for (let f = 25; f >= 1; f--) for (const d of new Set(t.left)) if (E.bgOk(t, f, d)) { any = true; walk(E.bgDo(t, f, d)); }
    if (!any) { if (t.steps.length === t.need) reach.add(t.a.join() + '|' + t.b.join()); else stuck++; }
  };
  walk(E.bgTurn(a, b, dice));
  if (!stuck && reach.size === want.size && [...want].every(k => reach.has(k))) tOk++; else if (!tBad) tBad = JSON.stringify({ a, b, dice, stuck, reach: reach.size, want: want.size });
});
ok('moving one counter at a time: never stuck short, and every play reachable (' + tOk + ' turns)', !tBad, tBad);

// The higher number when only one can be played.
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[8] = 1; a[6] = 14;          // all at home but one on 8
  b[25 - 2] = 2; b[25 - 3] = 2; b[25 - 4] = 2; b[25 - 5] = 0; b[25 - 1] = 2; b[25 - 7] = 2; b[0] = 5;
  // a rolls 6-1: 8/2 blocked (b on a's 2), 8/7 blocked; 6/5 with the 1 is open, 6/off? not all home. So only the 1? Check what the rules allow.
  const t = E.bgTurn(a, b, [6, 1]);
  ok('a roll where only one number can be played: need is 1', t.need === 1, JSON.stringify(t));
}
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[13] = 15; b[25 - 7] = 2; b[25 - 11] = 2; b[0] = 11;   // a: 13 points; b holds a's 7 and 11
  // 6-2: 13/7 shut, 13/11 shut; 2 then 6: 13/11 shut. 6 then 2: 13/7 shut. So nothing? Both single moves are blocked.
  const t = E.bgTurn(a, b, [6, 2]);
  ok('a roll that can\'t be played at all: need is 0, and nothing is allowed', t.need === 0 && !E.bgOk(t, 13, 6) && !E.bgOk(t, 13, 2));
}
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[10] = 1; a[6] = 14; b[25 - 5] = 2; b[25 - 9] = 0; b[25 - 8] = 2; b[25 - 4] = 2; b[25 - 1] = 2; b[25 - 2] = 2; b[0] = 5;
  // a rolls 5-1: 10/5 shut, 10/9 open then 9/4 shut; 10/9 (1) only by 10? 6/5 shut, 6/1 shut. So either 10/9 with the 1... the 5: nothing. Only the 1 can be played.
  const t = E.bgTurn(a, b, [5, 1]);
  ok('only the 1 can be played, so the 1 it is', t.need === 1 && !!E.bgOk(t, 10, 1));
}
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[12] = 1; a[3] = 14; b[25 - 6] = 2; b[25 - 11] = 2; b[25 - 8] = 2; b[25 - 1] = 2; b[25 - 2] = 2; b[0] = 7;
  // a rolls 6-4: 12/6 shut, 12/8 shut... 3s can't move (not all home). So nothing? Make 4 playable only: open 8.
  b[25 - 8] = 0; b[0] = 9;
  // Now 12/8 (4) open; then 8/2 (6) shut. 12/6 (6) shut. Only the 4.
  let t = E.bgTurn(a, b, [6, 4]);
  ok('only the 4 can be played', t.need === 1 && !!E.bgOk(t, 12, 4) && !E.bgOk(t, 12, 6));
  // Make both playable singly but not together: open 6 too, shut 2 and 8-... 12/6 then 6/2 shut; 12/8 then 8/2 shut.
  b[25 - 6] = 0; b[0] = 11;
  t = E.bgTurn(a, b, [6, 4]);
  ok('either can be played but not both: the higher (6) must be', t.need === 1 && !!E.bgOk(t, 12, 6) && !E.bgOk(t, 12, 4));
}
// Bearing off.
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[5] = 1; a[2] = 2; a[0] = 12; b[0] = 15;
  ok('bearing off: a 6 takes the counter on the 5 (nothing higher)', !!E.bgStep(a, b, 5, 6) && E.bgStep(a, b, 5, 6).to === 0);
  ok('  but not one on the 2 while the 5 is still there', !E.bgStep(a, b, 2, 6));
  ok('  and exactly: a 2 takes one off the 2', !!E.bgStep(a, b, 2, 2) && E.bgStep(a, b, 2, 2).to === 0);
  a[7] = 1; a[0] = 11;
  ok('  nothing comes off with a counter still outside home', !E.bgStep(a, b, 2, 2) && !E.bgStep(a, b, 5, 6));
}
// Each way to play a roll, as the app (and Auto bear-off) is given it, can be
// played step by step. 3 Dec 2026: the last counter on the 1 with 5-4 came as
// "off with the 4", which the rules refuse, and Auto bear-off went round again.
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[1] = 1; a[0] = 14; b[1] = 1; b[0] = 14;
  const plays = E.bgPlays(a, b, [4, 5]);
  ok('the last counter, 5-4: borne off with the 5, the higher', plays.length === 1 && plays[0].steps.length === 1 && plays[0].steps[0][1] === 5,
    JSON.stringify(plays.map(p => p.steps)));
}
let pOk = 0, pBad = '';
for (let g = 0; g < 10; g++) randomGame((a, b, dice) => {
  for (const p of E.bgPlays(a, b, dice)) {
    let t = E.bgTurn(a, b, dice); for (const [f, d] of p.steps) t = E.bgDo(t, f, d);
    if (t.steps.length === p.steps.length) pOk++; else if (!pBad) pBad = JSON.stringify({ a, b, dice, steps: p.steps });
  }
});
ok('every way the app is given to play a roll is allowed step by step (' + pOk + ' plays)', !pBad, pBad);
// The bar.
{ const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[25] = 1; a[6] = 14; b[25 - 20] = 2; b[25 - 22] = 1; b[0] = 12;
  ok('on the bar: only the bar counter can move', !E.bgStep(a, b, 6, 3) && !!E.bgStep(a, b, 25, 4));
  ok('  coming in on a point the other side holds is not allowed', !E.bgStep(a, b, 25, 5));
  const s = E.bgStep(a, b, 25, 3);
  ok('  coming in on a lone counter hits it', s && s.hit && s.b[25] === 1 && s.b[3] === 0 && s.a[22] === 1);
}
// Winning.
{ const a = new Array(26).fill(0), b = new Array(26).fill(0); a[0] = 15;
  b[0] = 3; b[10] = 12; ok('a single: the other has some off', E.bgWinKind(a, b) === 1);
  b[0] = 0; b[10] = 15; ok('a gammon: none off', E.bgWinKind(a, b) === 2);
  b[10] = 14; b[20] = 1; ok('a backgammon: none off, one in the winner\'s home board', E.bgWinKind(a, b) === 3);
  b[20] = 0; b[25] = 1; ok('  or on the bar', E.bgWinKind(a, b) === 3);
}
// Targets.
{ const { a, b } = E.bgSide(start(), 0), t = E.bgTurn(a, b, [6, 5]);
  const tg = E.bgTargets(t, 24);
  ok('6-5 from the start: the back counter can go to 18, 19 or 13 (lover\'s leap)', [...tg.keys()].sort((x, y) => x - y).join() === '13,18,19'
    && JSON.stringify(tg.get(13)) === '[[24,5],[19,6]]' || JSON.stringify(tg.get(13)) === '[[24,6],[18,5]]', JSON.stringify([...tg]));
  const t3 = E.bgTurn(a, b, [3, 1]), t31 = E.bgDo(E.bgDo(t3, 8, 3), 6, 1);
  ok('3-1: 8/5 6/5 makes the 5 point and uses both', t31.steps.length === 2 && t31.a[5] === 2 && t31.need === 2);
}
// The app plays.
const t0 = Date.now();
let hardWins = 0, games = 0, plies = 0, slow = 0;
for (let g = 0; g < 20; g++) {
  let bd = start(), seat = g % 2;
  for (let ply = 0; ply < 400; ply++) {
    const { a, b } = E.bgSide(bd, seat), dice = [die(), die()];
    const t1 = Date.now();
    const p = E.bgAppChoose(a, b, dice, seat === 0 ? 'hard' : 'easy', rnd);
    if (Date.now() - t1 > 1500) slow++;
    plies++;
    if (p.a[0] === 15) { games++; if (seat === 0) hardWins++; break; }
    Object.assign(bd, E.bgJoin(p.a, p.b, seat)); seat = 1 - seat;
  }
}
const per = (Date.now() - t0) / plies;
console.log(`  (Hard against Easy: ${hardWins} of ${games}; ${plies} moves, ${per.toFixed(1)} ms a move on average)`);
ok('Hard beats Easy most of the time, and every game ends', games === 20 && hardWins >= 13, hardWins + '/' + games);
ok('  no move took more than a second and a half', slow === 0, String(slow));
// Chances.
{ const { a, b } = E.bgSide(start(), 0); const c = E.bgOdds(a, b);
  console.log(`  (the start, on roll: ${(c.win * 100).toFixed(0)}% wins, ${(c.gammon * 100).toFixed(0)}% gammons)`);
  ok('the start: about even (40 to 65%)', c.win > 0.4 && c.win < 0.65);
  ok('  the app neither doubles at the start', !E.bgAppDoubles(a, b, 'hard'));
  ok('  nor drops a double there', E.bgAppTakes(a, b, 'hard'));
  const t1 = Date.now(); for (let i = 0; i < 1000; i++) E.bgOdds(a, b);
  ok('  and it is quick: a thousand in well under a second', Date.now() - t1 < 500, (Date.now() - t1) + ' ms');
}
{ const a = new Array(26).fill(0), b = new Array(26).fill(0); a[3] = 5; a[2] = 5; a[1] = 5; b[6] = 5; b[5] = 5; b[4] = 5;
  ok('a race 30 pips against 75: the one ahead (on roll) doubles, the other drops', E.bgAppDoubles(a, b, 'hard') && !E.bgAppTakes(a, b, 'hard'));
  ok('  the race chance is high', E.bgRaceP(30, 75) > 0.97);
  const even = () => { const x = new Array(26).fill(0); x[4] = 15; return x; };
  ok('  an even race (60 each), on roll: no double, and a take', !E.bgAppDoubles(even(), even(), 'hard') && E.bgAppTakes(even(), even(), 'hard'));
}
{ // Way ahead with the other closed out: a gammon on, so too good to double.
  const a = new Array(26).fill(0), b = new Array(26).fill(0);
  a[1] = 2; a[2] = 2; a[3] = 2; a[4] = 3; a[5] = 3; a[6] = 3; b[25] = 3; b[24] = 2; b[19] = 2; b[13] = 8;
  const c = E.bgOdds(a, b);
  ok('closed out three of theirs: well ahead, the app plays on rather than doubling (' + c.eq.toFixed(2) + ')', c.win > 0.8 && !E.bgAppDoubles(a, b, 'hard'));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
