// Cribbage scoring rules. Expected values follow the standard rules as given by the
// American Cribbage Congress and pagat.com. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/cribbage.js');
const L = game.logic;

const S = 0, H = 1, D = 2, C = 3;
const card = (r, s) => ({ r, s });
const count = (hand, starter, crib = false) => L.countHand(hand, starter, crib);

test('the best possible hand counts 29', () => {
  const res = count([card(5, S), card(5, H), card(5, C), card(11, D)], card(5, D));
  assert.equal(res.total, 29);
  assert.equal(res.lines.filter((l) => l.what.startsWith('Fifteen')).length, 8);
  assert.equal(res.lines.filter((l) => l.what.startsWith('Pair')).length, 6);
  assert.ok(res.lines.some((l) => l.what.includes('nobs')));
});

test('a hand with nothing counts 0', () => {
  assert.equal(count([card(2, S), card(4, H), card(6, S), card(8, H)], card(10, D)).total, 0);
});

test('fifteens: every combination that adds to 15 scores 2', () => {
  // 7 + 8 twice
  assert.equal(count([card(7, S), card(8, H), card(8, D), card(1, C)], card(13, S)).total, 2 + 2 + 2);
  // face cards count 10
  assert.equal(count([card(13, S), card(5, H), card(2, D), card(7, C)], card(4, S)).total, 2);
});

test('pairs: three of a kind is three pairs, four of a kind is six', () => {
  assert.equal(count([card(9, S), card(9, H), card(9, D), card(2, C)], card(13, S)).total, 6);
  assert.equal(count([card(9, S), card(9, H), card(9, D), card(9, C)], card(13, S)).total, 12);
});

test('runs: only the longest run counts, once for each way of making it', () => {
  // run of 3, plus two fifteens (A 2 3 9, and 2 3 K)
  assert.equal(count([card(1, S), card(2, H), card(3, D), card(9, C)], card(13, S)).total, 3 + 2 + 2);
  // run of 5, not also runs of 3 and 4
  const five = count([card(9, S), card(10, H), card(11, D), card(12, C)], card(13, S));
  assert.equal(five.lines.filter((l) => l.what.startsWith('Run')).length, 1);
  assert.equal(five.total, 5);
  // double run of 3: 7 7 8 9 = two runs (6) + pair (2) + fifteens 7+8 twice (4)
  assert.equal(count([card(7, S), card(7, H), card(8, D), card(9, C)], card(13, S)).total, 12);
  // double double run: 7 7 8 8 9 = four runs (12) + two pairs (4) + four fifteens (8)
  assert.equal(count([card(7, S), card(7, H), card(8, S), card(8, H)], card(9, D)).total, 24);
});

test('a run needs neighbouring ranks: queen king ace is not a run', () => {
  assert.equal(count([card(12, S), card(13, H), card(1, D), card(7, C)], card(9, S)).total, 0);
});

test('flush: four in the hand counts 4, with the starter 5', () => {
  assert.equal(count([card(2, S), card(4, S), card(6, S), card(8, S)], card(10, D)).total, 4);
  assert.equal(count([card(2, S), card(4, S), card(6, S), card(8, S)], card(10, S)).total, 5);
});

test('flush in the crib only counts when all five match', () => {
  assert.equal(count([card(2, S), card(4, S), card(6, S), card(8, S)], card(10, D), true).total, 0);
  assert.equal(count([card(2, S), card(4, S), card(6, S), card(8, S)], card(10, S), true).total, 5);
});

test('three hand cards matching the starter suit is not a flush', () => {
  assert.equal(count([card(2, S), card(4, S), card(6, S), card(8, H)], card(10, S)).total, 0);
});

test('his nobs: the jack must be in the hand and match the starter suit', () => {
  assert.equal(count([card(11, H), card(2, S), card(6, D), card(8, C)], card(12, H)).total, 1);
  assert.equal(count([card(11, S), card(2, S), card(6, D), card(8, C)], card(12, H)).total, 0);
  // a jack as the starter is not nobs
  assert.equal(count([card(2, H), card(4, S), card(6, D), card(8, C)], card(11, H)).total, 0);
});

test('every line carries a reason and the lines add up to the total', () => {
  const res = count([card(4, S), card(5, H), card(6, D), card(6, C)], card(5, S));
  assert.equal(res.lines.reduce((s, l) => s + l.points, 0), res.total);
  assert.ok(res.lines.every((l) => typeof l.what === 'string' && l.what.length > 3 && l.points > 0));
  assert.equal(res.total, 24); // 4 5 5 6 6: four runs of 3 (12), two pairs (4), four fifteens 4+5+6 (8)
});

test('impossible hand scores are flagged', () => {
  for (const n of [19, 25, 26, 27, 30, -1]) assert.ok(L.oddHandScore(n), String(n));
  for (const n of [0, 1, 12, 18, 20, 24, 28, 29]) assert.equal(L.oddHandScore(n), null, String(n));
});

test('numbers outside 0 to 29, and fractions, can never be saved as a hand', () => {
  for (const n of [-1, 30, 500, 2.5, NaN]) assert.equal(L.impossibleHandScore(n), true, String(n));
  for (const n of [0, 19, 29]) assert.equal(L.impossibleHandScore(n), false, String(n));
});

test('across a wide sample of every possible hand, no score is impossible and none passes 29', () => {
  const deck = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push(card(r, s));
  const seen = new Set();
  let n = 0, tried = 0;
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++)
    for (let d = c + 1; d < 52; d++) for (let e = d + 1; e < 52; e++) {
      if (n++ % 53) continue;                       // every 53rd combination, rotating which card is the starter
      const five = [deck[a], deck[b], deck[c], deck[d], deck[e]];
      const at = tried++ % 5;
      const starter = five[at], hand = five.filter((_, i) => i !== at);
      for (const crib of [false, true]) {
        const res = L.countHand(hand, starter, crib);
        seen.add(res.total);
        assert.equal(res.lines.reduce((s, l) => s + l.points, 0), res.total);
      }
    }
  assert.ok(tried > 40000);
  for (const bad of [19, 25, 26, 27]) assert.ok(!seen.has(bad), 'a hand counted ' + bad);
  assert.ok(Math.max(...seen) <= 29);
});

test('a new game starts at zero with the chosen dealer', () => {
  const g = L.newGame(['a', 'b'], { dealer: 1 });
  assert.deepEqual(L.score(g).totals, { a: 0, b: 0 });
  assert.equal(L.score(g).winner, null);
  assert.equal(g.dealer, 1);
  assert.equal(g.stage, 'play');
});

test('entries add up per player and undo removes the last one', () => {
  let g = L.newGame(['a', 'b']);
  g = L.addEntry(g, { p: 'a', pts: 2, why: 'Fifteen', kind: 'play' });
  g = L.addEntry(g, { p: 'b', pts: 6, why: 'Hand counted', kind: 'hand' });
  g = L.addEntry(g, { p: 'a', pts: 1, why: 'Go', kind: 'play' });
  assert.deepEqual(L.score(g).totals, { a: 3, b: 6 });
  g = L.undo(g);
  assert.deepEqual(L.score(g).totals, { a: 2, b: 6 });
  assert.equal(L.undo(L.newGame(['a', 'b'])).entries.length, 0);
});

test('adding an entry never changes the earlier state', () => {
  const g = L.newGame(['a', 'b']);
  const g2 = L.addEntry(g, { p: 'a', pts: 2, why: 'Pair', kind: 'play' });
  assert.equal(g.entries.length, 0);
  assert.equal(g2.entries.length, 1);
});

test('entries for someone not in the game are ignored', () => {
  const g = L.addEntry(L.newGame(['a', 'b']), { p: 'zed', pts: 5, why: 'x', kind: 'play' });
  assert.equal(g.entries.length, 0);
});

function gameAt(a, b) {
  let g = L.newGame(['a', 'b']);
  const add = (p, n) => { while (n > 0) { const k = Math.min(n, 29); g = L.addEntry(g, { p, pts: k, why: 'test', kind: 'manual' }); n -= k; } };
  add('a', a); add('b', b);
  return g;
}

test('first to 121 wins, the total stops at 121, and nothing after counts', () => {
  let g = gameAt(119, 100);
  assert.equal(L.score(g).winner, null);
  g = L.addEntry(g, { p: 'a', pts: 6, why: 'Hand counted', kind: 'hand' });
  const res = L.score(g);
  assert.equal(res.winner, 'a');
  assert.equal(res.totals.a, 121);
  const after = L.addEntry(g, { p: 'b', pts: 29, why: 'late', kind: 'hand' });
  assert.equal(after.entries.length, g.entries.length);
});

test('the player who reaches 121 first wins even if another could pass it later', () => {
  let g = gameAt(120, 120);
  g = L.addEntry(g, { p: 'b', pts: 1, why: 'Go', kind: 'play' });
  assert.equal(L.score(g).winner, 'b');
});

test('skunk under 91, double skunk under 61, neither at 91 or more', () => {
  const win = (loser) => L.score(L.addEntry(gameAt(120, loser), { p: 'a', pts: 1, why: 'Go', kind: 'play' }));
  assert.equal(win(95).skunk, null);
  assert.equal(win(91).skunk, null);
  assert.equal(win(90).skunk, 'skunk');
  assert.equal(win(61).skunk, 'skunk');
  assert.equal(win(60).skunk, 'double skunk');
});

test('undoing the winning entry reopens the game', () => {
  let g = L.addEntry(gameAt(120, 50), { p: 'a', pts: 1, why: 'Go', kind: 'play' });
  assert.equal(L.score(g).winner, 'a');
  g = L.undo(g);
  assert.equal(L.score(g).winner, null);
});

test('the deal passes to the next player each hand and wraps round', () => {
  let g = L.newGame(['a', 'b', 'c'], { dealer: 1 });
  g = L.nextHand(g); assert.equal(g.dealer, 2); assert.equal(g.hand, 2); assert.equal(g.stage, 'play');
  g = L.nextHand(g); assert.equal(g.dealer, 0);
});

test('hands are counted left of the dealer first, the dealer last, then the crib', () => {
  let g = L.newGame(['a', 'b', 'c'], { dealer: 0 });
  assert.deepEqual(L.showOrder(g).map((o) => o.p + ':' + o.kind), ['b:hand', 'c:hand', 'a:hand', 'a:crib']);
  g = L.addEntry(g, { p: 'b', pts: 4, why: 'Hand counted', kind: 'hand' });
  assert.deepEqual(L.showOrder(g).map((o) => o.done), [true, false, false, false]);
  let c = L.setDealer(L.addEntry(g, { p: 'a', pts: 2, why: 'Crib counted', kind: 'crib' }), 1);
  assert.equal(L.showOrder(c).filter((o) => o.kind === 'crib')[0].done, true, 'one crib per deal, even if the dealer is changed');
  g = L.nextHand(g);
  assert.deepEqual(L.showOrder(g).map((o) => o.done), [false, false, false, false]);
});

test('the game module has the parts the shell needs', () => {
  assert.equal(game.progress(L.newGame(['a', 'b'])), 'Hand 1');
  assert.equal(game.progress(L.setStage(L.nextHand(L.newGame(['a', 'b'])), 'show')), 'Hand 2, counting the hands');
  for (const key of ['id', 'name', 'tagline', 'players', 'minutes', 'dataVersion', 'newGame', 'score', 'screen']) assert.ok(game[key] !== undefined, key);
  assert.equal(game.id, 'cribbage');
});

/* ---------- the play and the learning pages ---------- */
const P = (...codes) => codes.map((c) => ({ r: L.RANKS.indexOf(c.slice(0, -1)) + 1, s: 'SHDC'.indexOf(c.slice(-1)) }));
const pts = (lines) => lines.reduce((s, l) => s + l.points, 0);

test('the play scores fifteens, thirty-one, pairs and runs for the card just laid', () => {
  assert.equal(pts(L.pegPoints(P('7H', '8S'))), 2);                  // fifteen
  assert.equal(pts(L.pegPoints(P('KH', 'QS', 'AC'))), 0);
  assert.deepEqual(L.pegPoints(P('KH', 'QS', '10C', 'AD')).map((l) => l.what), ['Thirty-one']);
  assert.equal(pts(L.pegPoints(P('4H', '4S'))), 2);
  assert.equal(pts(L.pegPoints(P('4H', '4S', '4C'))), 6);
  assert.equal(pts(L.pegPoints(P('3H', '3S', '3C', '3D'))), 12);
  assert.equal(pts(L.pegPoints(P('4C', '6D', '5D'))), 5);            // fifteen and a run of three
  assert.equal(pts(L.pegPoints(P('4C', '6D', '5D', '7C'))), 4);      // run of four
  assert.equal(pts(L.pegPoints(P('2C', '3D', '2H'))), 0);            // a repeat breaks the run
  assert.equal(pts(L.pegPoints(P('8D', 'JS', '9C'))), 0);            // a gap is not a run
  assert.equal(pts(L.pegPoints(P('AS', 'KH', 'QC'))), 0);            // the ace is low
});

test('the worked example scores what the teaching says', () => {
  const ex = L.exampleSteps();
  const end = ex.steps[ex.steps.length - 1];
  assert.deepEqual(end.totals, { Ben: 26, Ana: 20 });
  const byTitle = Object.fromEntries(ex.steps.map((s) => [s.title, s]));
  assert.equal(pts(byTitle['Ben lays a 5'].lines), 5);
  assert.equal(pts(byTitle['Ana lays a 7'].lines), 4);
  assert.equal(pts(byTitle['Ben counts his hand'].lines), 17);
  assert.equal(pts(byTitle['Ana counts her hand'].lines), 9);
  assert.equal(pts(byTitle['Ana counts the crib'].lines), 6);
  assert.ok(end.text.includes('Ben 26, Ana 20'));
  const counts = ex.steps.filter((s) => s.count !== undefined).map((s) => s.count);
  assert.ok(counts.every((c) => c <= 31));
  const seen = new Set();
  for (const code of [...'4C 5D 6H JS 6D 7C 8D 9C KH 2D QC 10H 5S'.split(' ')]) { assert.ok(!seen.has(code)); seen.add(code); }
});

test('the hand on the scoring page counts 14, as the page says', () => {
  const [a, b, c, d, st] = P('6H', '6S', '7C', '8D', '2C');
  assert.equal(L.countHand([a, b, c, d], st).total, 14);
});

test('every card word and small card in the learning pages is known', () => {
  const learn = game.learn;
  const texts = [];
  const walk = (x) => { if (typeof x === 'string') texts.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(learn.pages);
  walk(Object.values(learn.glossary).map((g) => g.means));
  const ex = learn.example.steps();
  walk(ex.intro); ex.steps.forEach((s) => walk(s.text));
  assert.equal(learn.pages.length, 6);
  for (const t of texts) {
    assert.ok(!/—/.test(t), 'no em dashes: ' + t);
    for (const m of t.matchAll(/\[([^\]|]+)(?:\|([^\]]+))?\]/g)) assert.ok(learn.glossary[(m[2] || m[1]).toLowerCase()], 'unknown card word: ' + m[0]);
    for (const m of t.matchAll(/\{([^}]*)\}/g)) assert.match(m[1], /^(10|[2-9AJQK])[SHDC]$/, 'bad card: ' + m[0]);
  }
});

test('undo steps back over a deal before it removes points from the hand before', () => {
  let g = L.newGame(['a', 'b']);
  g = L.addEntry(g, { p: 'b', pts: 6, why: 'Hand', kind: 'hand' });
  g = L.setStage(g, 'show');
  g = L.addEntry(g, { p: 'a', pts: 4, why: 'Crib', kind: 'crib' });
  g = L.nextHand(g);
  assert.equal(g.hand, 2); assert.equal(g.dealer, 1);
  g = L.undo(g);                                  // takes back the deal, keeps the crib's 4
  assert.equal(g.hand, 1); assert.equal(g.dealer, 0); assert.equal(g.stage, 'show');
  assert.equal(L.score(g).totals.a, 4);
  g = L.undo(g);                                  // now the crib
  assert.equal(L.score(g).totals.a, 0);
  g = L.nextHand(L.addEntry(g, { p: 'a', pts: 2, why: 'Pair', kind: 'play' }));
  g = L.addEntry(g, { p: 'b', pts: 1, why: 'Go', kind: 'play' });
  g = L.undo(g);                                  // a score in the new hand goes first
  assert.equal(g.hand, 2); assert.equal(L.score(g).totals.b, 6);
});

test('a saved game missing its target, stage or dealer is refused', () => {
  const good = L.newGame(['a', 'b']);
  assert.ok(game.goodState(good));
  for (const k of ['target', 'stage', 'dealer']) { const bad = { ...good }; delete bad[k]; assert.equal(game.goodState(bad), false, k); }
  assert.equal(game.goodState({ ...good, dealer: 5 }), false);
});

test('a game saved before deals were kept: undo never reaches into the hand before', () => {
  let g = L.newGame(['a', 'b']);
  g = L.addEntry(g, { p: 'a', pts: 4, why: 'Crib', kind: 'crib' });
  g = { ...g, hand: 3 };                         // as an older save would be: no deals list
  assert.equal(L.undo(g), g);
  assert.equal(L.score(L.undo(g)).totals.a, 4);
});

test('History details stop at 121, like the score', () => {
  let g = L.newGame(['a', 'b']);
  g = L.addEntry(g, { p: 'a', pts: 119, why: 'Manual', kind: 'manual' });
  g = L.addEntry(g, { p: 'a', pts: 3, why: 'Run of 3', kind: 'play' });
  const lines = game.details(g, (p) => p);
  assert.equal(lines[1], 'a: 2 in the play, 119 from hands');
});

test('Play again: Cribbage moves the deal itself, the others have moved it already', () => {
  assert.equal(game.dealsOnNextHand, true);
});
