// A stand-in for step 57's functions (and step 58's reopen_row), for the tests: the same rules, kept in
// window.__rows. window.__who says who is asking (the page itself is 'me'). Step 69's matches
// (set_match, and a match on every new game) only once a suite sets window.__step69.
window.__lkFake = function(){
  window.__rows.games = window.__rows.games || [];
  window.__rows.game_players = window.__rows.game_players || [];
  let next = 100;
  const G = () => window.__rows.games, P = () => window.__rows.game_players;
  const gm = id => G().find(x => x.id === id);
  const who = () => window.__who || 'me';
  const inG = id => P().some(p => p.game_id === id && p.user_id === who());
  const bad = m => ({ data: null, error: { message: m } });
  const fns = {
    new_game(a){
      const ps = a.players || [];
      if (!ps.includes(who())) return bad('You need to be one of the players');
      if (ps.length < 2 || ps.length > 5) return bad('Lock Keeper is for 2 to 5 players');
      const id = ++next;
      G().push({ id, kind: 'lockkeeper', created_by: who(), created_at: new Date().toISOString(), status: 'playing',
        turn: Math.max(0, Math.min(a.first_seat || 0, ps.length - 1)), turn_no: 1, closed: {}, ended_at: null, end_reason: null,
        ...(window.__step69 ? { match: {} } : {}) });
      ps.forEach((u, i) => P().push({ game_id: id, user_id: u, seat: i, sheet: {}, done_turn: 0 }));
      return { data: id, error: null };
    },
    // Matches (step 69): the same rules as set_match.
    set_match(a){
      if (!window.__step69) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.set_match(g, m) in the schema cache' } };
      const g = gm(a.g);
      if (!g || g.created_by !== who()) return bad('Only whoever started a game can say which match it is in');
      const m = a.m || {};
      if (![3, 5, 7].includes(m.of)) return bad('A match is best of 3, 5 or 7');
      const first = m.first == null ? g.id : m.first, cur = g.match || {};
      if (cur.of === m.of && cur.first === first) return { data: null, error: null };
      if (Object.keys(cur).length) return bad('This game is already part of a match');
      if (first !== g.id) {
        const f = gm(first), ids = id => P().filter(p => p.game_id === id).map(p => p.user_id).sort().join(',');
        if (!f || first > g.id || f.kind !== g.kind || ids(first) !== ids(g.id)) return bad('That match is not between the same players');
        if (f.match && Object.keys(f.match).length && (f.match.first !== first || f.match.of !== m.of)) return bad('That is not the start of a best of ' + m.of);
      }
      g.match = { of: m.of, first }; return { data: null, error: null };
    },
    // Loxx with the phone's dice (step 62): the same rules as its functions.
    new_loxx(a){
      const r = fns.new_game(a); if (r.error) return r;
      gm(r.data).dice = { real: a.real_dice !== false };
      return r;
    },
    loxx_dice(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (g.kind !== 'lockkeeper') return bad('That is not a game of Loxx');
      if (!g.dice || g.dice.real !== false) return bad('This game is played with real dice');
      if (g.status !== 'playing') return { data: 'ended', error: null };
      if (a.at_turn !== g.turn_no) return { data: 'moved', error: null };
      const me = P().find(p => p.game_id === a.g && p.user_id === who());
      if (me.seat !== g.turn) return bad('It is not your roll');
      if (Number(g.dice.at) === a.at_turn) return { data: 'rolled', error: null };
      const v = (a.d || {}).v;
      if (!Array.isArray(v) || v.length !== 6 || v.some(n => !(n >= 0 && n <= 6 && n === Math.floor(n)))) return bad('Six dice, each 1 to 6');
      if (!v[0] || !v[1]) return bad('Both white dice are always rolled');
      if (['red', 'yellow', 'green', 'blue'].some((c, i) => (g.closed[c] != null) !== (v[2 + i] === 0))) return bad('Only a colour whose lock has closed is left out');
      g.dice = { real: false, v: v.slice(), at: a.at_turn };
      return { data: 'ok', error: null };
    },
    save_sheet(a){
      const p = P().find(x => x.game_id === a.g && x.user_id === who()), g = gm(a.g);
      if (!p || !g || g.status !== 'playing') return bad('That game is not running, or you are not in it');
      p.sheet = JSON.parse(JSON.stringify(a.s || {})); return { data: null, error: null };
    },
    close_row(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (g.status === 'playing' && g.closed[a.colour] == null) g.closed = { ...g.closed, [a.colour]: g.turn_no };
      return { data: null, error: null };
    },
    reopen_row(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (!['red', 'yellow', 'green', 'blue'].includes(a.colour)) return bad('There is no ' + a.colour + ' row');
      if (g.status !== 'playing') return bad('That game is not running');
      if (g.closed[a.colour] == null) return { data: 'open', error: null };
      if (Number(g.closed[a.colour]) !== g.turn_no) return bad('That lock was closed on an earlier roll');
      const me = P().find(p => p.game_id === a.g && p.user_id === who());
      if (me.done_turn >= g.turn_no) return bad('You have finished with this roll');
      if (P().some(p => p.game_id === a.g && p.user_id !== who() && Array.isArray((p.sheet || {}).locked)
        && p.sheet.locked.includes(a.colour))) return { data: 'kept', error: null };
      const c = { ...g.closed }; delete c[a.colour]; g.closed = c;
      return { data: 'open', error: null };
    },
    finish_turn(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (g.status !== 'playing') return { data: 'ended', error: null };
      if (a.at_turn !== g.turn_no) return { data: 'moved', error: null };
      const ps = P().filter(p => p.game_id === a.g), me = ps.find(p => p.user_id === who());
      me.done_turn = Math.max(me.done_turn, a.at_turn);
      const waiting = ps.filter(p => p.done_turn < a.at_turn).length;
      if (waiting && !(a.move_on && me.seat === g.turn)) return { data: 'waiting', error: null };
      let why = null;
      if (Object.keys(g.closed).length >= 2) why = 'Two rows closed';
      else if (ps.some(p => (parseInt((p.sheet || {}).pen, 10) || 0) >= 4)) why = 'Four penalties';
      if (why){ Object.assign(g, { status: 'ended', ended_at: new Date().toISOString(), end_reason: why }); return { data: 'ended', error: null }; }
      g.turn = (g.turn + 1) % ps.length; g.turn_no += 1;
      return { data: 'next', error: null };
    },
    stop_game(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (g.status === 'playing') Object.assign(g, { status: 'ended', ended_at: new Date().toISOString(), end_reason: 'Stopped' });
      return { data: null, error: null };
    },
    // Pounds (step 60): the same rules as its functions.
    new_pounds(a){
      const ps = a.players || [];
      if (!ps.includes(who())) return bad('You need to be one of the players');
      if (ps.length < 1 || ps.length > 6) return bad('Pounds is for 1 to 6 players');
      if (new Set(ps).size !== ps.length) return bad('Someone is in the list twice');
      const id = ++next;
      G().push({ id, kind: 'pounds', created_by: who(), created_at: new Date().toISOString(), status: 'playing',
        turn: Math.max(0, Math.min(a.first_seat || 0, ps.length - 1)), turn_no: 1, closed: {}, ended_at: null, end_reason: null,
        dice: { real: !!a.real_dice }, ...(window.__step69 ? { match: {} } : {}) });
      ps.forEach((u, i) => P().push({ game_id: id, user_id: u, seat: i, sheet: {}, done_turn: 0 }));
      return { data: id, error: null };
    },
    pounds_dice(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (g.kind !== 'pounds') return bad('That is not a game of Pounds');
      if (g.status !== 'playing') return { data: 'ended', error: null };
      if (a.at_turn !== g.turn_no) return { data: 'moved', error: null };
      const me = P().find(p => p.game_id === a.g && p.user_id === who());
      if (me.seat !== g.turn) return bad('It is not your turn');
      const d = a.d || {};
      if (!Array.isArray(d.v) || d.v.length !== 5 || d.v.some(n => !(n >= 0 && n <= 6 && n === Math.floor(n)))) return bad('Five dice, each 1 to 6');
      if (!(d.rolls >= 0 && d.rolls <= 3)) return bad('Three rolls is the most');
      g.dice = { real: !!(g.dice && g.dice.real), v: d.v.slice(), held: Array.isArray(d.held) ? d.held.slice() : [], rolls: d.rolls, at: a.at_turn };
      return { data: 'ok', error: null };
    },
    pounds_score(a){
      const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
      if (g.kind !== 'pounds') return bad('That is not a game of Pounds');
      if (g.status !== 'playing') return { data: 'ended', error: null };
      if (a.at_turn !== g.turn_no) return { data: 'moved', error: null };
      const ps = P().filter(p => p.game_id === a.g), me = ps.find(p => p.user_id === who());
      if (me.seat !== g.turn) return bad('It is not your turn');
      const old = (me.sheet && me.sheet.box) || {}, nb = (a.s && a.s.box) || {};
      const same = Object.keys(old).every(k => JSON.stringify(old[k]) === JSON.stringify(nb[k]));
      if (!same || Object.keys(nb).length !== Object.keys(old).length + 1) return bad('One box a turn, and the ones filled stay as they are');
      me.sheet = JSON.parse(JSON.stringify(a.s)); me.done_turn = Math.max(me.done_turn, a.at_turn);
      const real = !!(g.dice && g.dice.real);
      if (ps.every(p => Object.keys((p.sheet && p.sheet.box) || {}).length >= 13)) {
        Object.assign(g, { status: 'ended', ended_at: new Date().toISOString(), end_reason: 'Every box filled', dice: { real } });
        return { data: 'ended', error: null };
      }
      g.turn = (g.turn + 1) % ps.length; g.turn_no += 1; g.dice = { real };
      return { data: 'next', error: null };
    },
    delete_game(a){
      const g = gm(a.g);
      // Since step 75 (ML473) anyone who played it; window.__no75 plays the database before it.
      if (!g || g.status !== 'ended' || (window.__no75 ? g.created_by !== who() : !inG(a.g)))
        return bad(window.__no75 ? 'Only whoever started a game can clear it away, once it has ended'
          : 'Only someone who played a game can delete it, once it has ended');
      window.__rows.games = G().filter(x => x.id !== a.g);
      window.__rows.game_players = P().filter(x => x.game_id !== a.g);
      delete L()[a.g];
      return { data: null, error: null };
    },
    // Cargo (step 73): the same rules as its functions. The letters are kept
    // apart, in window.__cgLetters (the bag, and each player's), as
    // game_letters is; window.__cgBag, if set, is the bag in the order dealt.
    new_cargo(a){
      const ps = a.players || [];
      if (!ps.includes(who())) return bad('You need to be one of the players');
      if (ps.length < 2 || ps.length > 6) return bad('Cargo is for 2 to 6 players');
      if (new Set(ps).size !== ps.length) return bad('Someone is in the list twice');
      let bag = window.__cgBag || CG_BAG.split('').sort(() => Math.random() - .5).join('');
      window.__cgBag = null;
      const id = ++next, l = { bag: '' };
      G().push({ id, kind: 'cargo', created_by: who(), created_at: new Date().toISOString(), status: 'playing',
        turn: Math.max(0, Math.min(a.first_seat || 0, ps.length - 1)), turn_no: 1, closed: {}, ended_at: null, end_reason: null,
        dice: {}, board: { cells: {}, bag: bag.length - 7 * ps.length, idle: 0, log: [] }, ...(window.__step69 ? { match: {} } : {}) });
      ps.forEach((u, i) => { P().push({ game_id: id, user_id: u, seat: i, sheet: { score: 0 }, done_turn: 0 }); l[u] = bag.slice(0, 7); bag = bag.slice(7); });
      l.bag = bag; L()[id] = l;
      return { data: id, error: null };
    },
    cargo_rack(a){ return { data: inG(a.g) && L()[a.g] ? L()[a.g][who()] || '' : '', error: null }; },
    cargo_play(a){
      const t0 = cgTurn(a); if (t0) return t0;
      const g = gm(a.g), me = P().find(p => p.game_id === a.g && p.user_id === who()), m = a.m || {}, t = m.t;
      const cells = g.board.cells || {}, added = {};
      if (!Array.isArray(t) || t.length < 1 || t.length > 7) return bad('Put down 1 to 7 letters');
      let need = '', touches = false;
      for (const x of t) {
        if (!Array.isArray(x) || x.length !== 3 || !(x[0] >= 0 && x[0] <= 14 && x[0] === Math.floor(x[0]))
          || !(x[1] >= 0 && x[1] <= 14 && x[1] === Math.floor(x[1])) || !/^[A-Za-z]$/.test(x[2])) return bad('Each letter goes on a square of the board');
        const k = x[0] + ',' + x[1];
        if (cells[k] || added[k]) return bad('That square has a letter on it already');
        added[k] = x[2]; need += /[a-z]/.test(x[2]) ? '?' : x[2];
        if ([[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dr, dc]) => cells[(x[0] + dr) + ',' + (x[1] + dc)])) touches = true;
      }
      if (new Set(t.map(x => x[0])).size > 1 && new Set(t.map(x => x[1])).size > 1) return bad('The letters go in one line, across or down');
      if (!Object.keys(cells).length) {
        if (!added['7,7']) return bad('The first word goes on the middle square');
        if (t.length < 2) return bad('A word is at least two letters');
      } else if (!touches) return bad('A word must join the letters on the board');
      if (!/^[0-9]{1,4}$/.test(String(m.s))) return bad('That score is not a number');
      const words = [].concat(Array.isArray(m.w) ? m.w : [], Array.isArray(m.odd) ? m.odd : []);
      if (words.some(w => typeof w !== 'string' || !/^[A-Za-z]{1,15}$/.test(w)) || (Array.isArray(m.w) && m.w.length > 8)) return bad('Words are letters only');
      const l = L()[a.g]; let rack = take(l[who()] || '', need);
      if (rack == null) return bad('Those letters are not all yours');
      const n = Math.min(need.length, l.bag.length);
      rack += l.bag.slice(0, n); l.bag = l.bag.slice(n); l[who()] = rack;
      me.sheet = { ...me.sheet, score: (me.sheet.score || 0) + Number(m.s) }; me.done_turn = Math.max(me.done_turn, a.at_turn);
      g.board = { cells: { ...cells, ...added }, bag: l.bag.length, idle: 0,
        last: { k: 'play', seat: me.seat, at: a.at_turn, t, s: Number(m.s), w: Array.isArray(m.w) ? m.w : [], odd: Array.isArray(m.odd) ? m.odd : [] },
        log: (g.board.log || []).concat([{ seat: me.seat, k: 'play', s: Number(m.s), w: (m.w || [])[0] || null }]) };
      if (!rack && !l.bag) { cgFinish(g, me.seat, 'Out of letters'); return { data: 'ended', error: null }; }
      return { data: cgNext(g), error: null };
    },
    cargo_swap(a){
      const t0 = cgTurn(a); if (t0) return t0;
      if (!/^[A-Z?]{1,7}$/.test(a.give || '')) return bad('Swap 1 to 7 of your letters');
      const g = gm(a.g), me = P().find(p => p.game_id === a.g && p.user_id === who()), l = L()[a.g];
      if (l.bag.length < 7) return bad('Fewer than 7 letters are left in the bag, so no more swapping');
      let rack = take(l[who()] || '', a.give);
      if (rack == null) return bad('Those letters are not all yours');
      const n = a.give.length;
      rack += l.bag.slice(0, n); l.bag = (l.bag.slice(n) + a.give).split('').sort(() => Math.random() - .5).join(''); l[who()] = rack;
      me.done_turn = Math.max(me.done_turn, a.at_turn);
      g.board = { ...g.board, idle: (g.board.idle || 0) + 1, last: { k: 'swap', seat: me.seat, at: a.at_turn, n },
        log: (g.board.log || []).concat([{ seat: me.seat, k: 'swap', n }]) };
      return { data: cgNext(g), error: null };
    },
    cargo_pass(a){
      const t0 = cgTurn(a); if (t0) return t0;
      const g = gm(a.g), me = P().find(p => p.game_id === a.g && p.user_id === who());
      me.done_turn = Math.max(me.done_turn, a.at_turn);
      g.board = { ...g.board, idle: (g.board.idle || 0) + 1, last: { k: 'pass', seat: me.seat, at: a.at_turn },
        log: (g.board.log || []).concat([{ seat: me.seat, k: 'pass' }]) };
      return { data: cgNext(g), error: null };
    }
  };
  const CG_BAG = 'E'.repeat(11) + 'A'.repeat(9) + 'I'.repeat(8) + 'O'.repeat(7) + 'U'.repeat(4) + 'S'.repeat(5) + 'R'.repeat(6)
    + 'T'.repeat(6) + 'N'.repeat(6) + 'L'.repeat(5) + 'D'.repeat(4) + 'C'.repeat(3) + 'G'.repeat(3) + 'M'.repeat(3) + 'P'.repeat(2)
    + 'B'.repeat(2) + 'H'.repeat(2) + 'Y'.repeat(2) + 'F'.repeat(2) + 'W'.repeat(2) + 'KVJXZQ??';
  window.__cgFullBag = CG_BAG;
  window.__cgLetters = window.__cgLetters || {};
  const L = () => window.__cgLetters;
  const take = (rack, give) => { for (const c of give) { const i = rack.indexOf(c); if (i < 0) return null; rack = rack.slice(0, i) + rack.slice(i + 1); } return rack; };
  const worth = s => s.split('').reduce((a, l) => a + ({ Q: 10, Z: 9, J: 8, X: 8, K: 5, V: 5, H: 4, Y: 4, F: 4, W: 4, C: 3, G: 3, M: 3, P: 3, B: 3, U: 2, D: 2, '?': 0 }[l] ?? 1), 0);
  function cgTurn(a){
    const g = gm(a.g); if (!g || !inG(a.g)) return bad('That game is not yours');
    if (g.kind !== 'cargo') return bad('That is not a game of Cargo');
    if (g.status !== 'playing') return { data: 'ended', error: null };
    if (a.at_turn !== g.turn_no) return { data: 'moved', error: null };
    if (P().find(p => p.game_id === a.g && p.user_id === who()).seat !== g.turn) return bad('It is not your turn');
    return null;
  }
  function cgFinish(g, outSeat, why){
    const ps = P().filter(p => p.game_id === g.id), l = L()[g.id]; let gain = 0;
    ps.forEach(p => { if (outSeat == null || p.seat !== outSeat) { const held = l[p.user_id] || '', v = worth(held); gain += v;
      p.sheet = { ...p.sheet, score: (p.sheet.score || 0) - v, left: v, held }; } });
    if (outSeat != null) { const p = ps.find(x => x.seat === outSeat); p.sheet = { ...p.sheet, score: (p.sheet.score || 0) + gain, out: gain }; }
    Object.assign(g, { status: 'ended', ended_at: new Date().toISOString(), end_reason: why });
  }
  function cgNext(g){
    const n = P().filter(p => p.game_id === g.id).length;
    if ((g.board.idle || 0) >= 2 * n) { cgFinish(g, null, 'Everyone passed twice'); return 'ended'; }
    g.turn = (g.turn + 1) % n; g.turn_no += 1; return 'next';
  }
  const before = window.__rpc;
  window.__rpc = (name, a) => fns[name] ? fns[name](a || {})
    : (before ? before(name, a) : { data: null, error: { code: 'PGRST202', message: 'no ' + name } });
};
