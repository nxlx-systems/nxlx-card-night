// Classic Canasta scoring rules. Expected values follow pagat.com (Classic Canasta), with Bicycle and Wikipedia as second sources.
// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/canasta.js');
const L = game.logic;
const P = ['a', 'b', 'c', 'd'];            // partners: a and c, b and d
const side = (natural, mixed, red, down, held) => ({ natural, mixed, red, down, held });
const none = side(0, 0, 0, 0, 0);
const hand = (out, sides, concealed = false) => ({ out, concealed, sides });

test('four play in partnerships; two or three play for themselves', () => {
  assert.deepEqual(L.sides(P), [['a', 'c'], ['b', 'd']]);
  assert.deepEqual(L.sides(['a', 'b', 'c']), [['a'], ['b'], ['c']]);
  assert.deepEqual(L.sides(['a', 'b']), [['a'], ['b']]);
});

test('card values, and the whole pack is 1180', () => {
  const each = { Joker: 50, 2: 20, A: 20, K: 10, Q: 10, J: 10, 10: 10, 9: 10, 8: 10, 7: 5, 6: 5, 5: 5, 4: 5, 3: 5 };
  for (const [rank, pts] of Object.entries(each)) assert.equal(L.cardPoints(rank), pts, rank);
  const pack = Object.keys(each).reduce((s, r) => s + L.cardPoints(r) * (r === 'Joker' || r === '3' ? 4 : 8), 0);   // the four black threes
  assert.equal(pack, 1180);
});

test('the first meld a side needs goes by its score', () => {
  for (const [total, need] of [[-5, 15], [0, 50], [1495, 50], [1500, 90], [2995, 90], [3000, 120], [4995, 120]]) assert.equal(L.opening(total), need, String(total));
});

test('canastas, red threes, going out and cards add up', () => {
  assert.equal(L.sideHand(side(1, 1, 2, 285, 25), true, false).points, 500 + 300 + 200 + 100 + 285 - 25);
  assert.equal(L.sideHand(side(1, 0, 0, 150, 0), true, true).points, 500 + 200 + 150);
  assert.equal(L.sideHand(side(0, 0, 4, 60, 0), false, false).points, 860);
  assert.equal(L.sideHand(side(0, 0, 0, 40, 95), false, false).points, -55);
});

test('red threes count against a side that has melded nothing', () => {
  assert.equal(L.sideHand(side(0, 0, 1, 0, 140), false, false).points, -240);
  assert.equal(L.sideHand(side(0, 0, 4, 0, 30), false, false).points, -830);
});

test('a hand is checked', () => {
  const ok = (h, players = P) => L.check(h, players).ok;
  assert.equal(ok(hand('a', [side(1, 0, 0, 70, 10), none])), true);          // the partner may still hold cards
  assert.equal(ok(hand(undefined, [none, none])), false);
  assert.equal(ok(hand(null, [none, none])), true);                          // nobody went out
  assert.equal(ok(hand('a', [side(0, 0, 0, 70, 0), none])), false);          // no canasta, no going out
  assert.equal(ok(hand(null, [side(0, 0, 0, 72, 0), none])), false);
  assert.equal(ok(hand(null, [side(0, 0, 0, -5, 0), none])), false);
  assert.equal(ok(hand(null, [side(0, 0, 0, undefined, 0), none])), false);
  assert.equal(ok(hand(null, [side(1, 0, 0, 30, 0), none])), false);         // seven cards are worth at least 35
  assert.equal(ok(hand(null, [side(0, 1, 0, 45, 0), none])), false);         // six 5s and a 2 are 50
  assert.equal(ok(hand(null, [side(0, 0, 3, 50, 0), side(0, 0, 2, 50, 0)])), false);
  assert.equal(ok(hand(null, [side(0, 0, 0, 1000, 0), side(0, 0, 0, 100, 85)])), false);
  assert.equal(ok(hand('a', [side(1, 0, 0, 70, 10), none]), ['a', 'b']), false);   // alone, the player who went out holds nothing
  assert.equal(ok(hand('a', [side(1, 0, 0, 70, 0), none, none]), ['a', 'b', 'c']), true);
});

test('the highest side at 5000 or more wins at the end of a hand; level plays on', () => {
  const big = side(5, 0, 0, 500, 0);                                          // 3000 without going out
  let g = L.newGame(P);
  g = L.addHand(g, hand(null, [big, side(4, 1, 0, 500, 0)]));                 // 3000, 2800
  assert.equal(L.score(g).winner, null);
  g = L.addHand(g, hand('b', [side(4, 0, 0, 200, 0), side(4, 0, 0, 500, 0)]));   // 5200, 5400: both past 5000
  const s = L.score(g);
  assert.deepEqual(s.side, [5200, 5400]);
  assert.deepEqual(s.winners, ['b', 'd']);
  assert.equal(L.addHand(g, hand(null, [none, none])), g);
  let h = L.newGame(P, { target: 3000 });
  h = L.addHand(h, hand(null, [big, big]));
  assert.equal(L.score(h).winner, null);
  assert.equal(L.score(h).level, true);
});

test('three players keep a score each; the deal moves left and undo brings it back', () => {
  const three = ['a', 'b', 'c'];
  let g = L.addHand(L.newGame(three, { dealer: 2 }), hand('b', [side(0, 0, 0, 40, 20), side(1, 0, 1, 100, 0), side(0, 0, 0, 0, 90)]));
  assert.deepEqual(L.score(g).totals, { a: 20, b: 800, c: -90 });
  assert.equal(g.dealer, 0);
  g = L.undo(g);
  assert.deepEqual([g.hands.length, g.dealer], [0, 2]);
});

test('history gives every reason', () => {
  const g = L.addHand(L.newGame(P), hand('a', [side(1, 0, 0, 70, 0), side(0, 0, 1, 0, 25)]));
  assert.deepEqual(game.details(g, (p) => p.toUpperCase()), ['Hand 1: A and C +670 (1 natural canasta +500, went out +100, cards melded +70). B and D -125 (1 red three, but nothing melded -100, cards melded 0, cards left in hand -25).']);
});

test('the worked example agrees with the rules, and its hands pass the check', () => {
  const ex = L.exampleSteps();
  assert.equal(ex.check.first, 70);
  assert.equal(ex.check.canasta, 70);
  assert.deepEqual(ex.check.totals, [{ 'Ana and Cy': 1360, 'Ben and Dee': 485 }, { 'Ana and Cy': 1120, 'Ben and Dee': 960 }, { 'Ana and Cy': 1910, 'Ben and Dee': 940 }]);
  assert.match(ex.steps[4].text, /need 90 to open.*need 50\./);
  assert.equal(L.worth(['QH', 'QH', 'QS', 'QS', 'QD', 'QD', 'QC', 'AH', 'AS', 'AD', 'AC']), 150);
});

test('every card word and small card in the learning pages is known', () => {
  const learn = game.learn, texts = [];
  const walk = (x) => { if (typeof x === 'string') texts.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(learn.pages); walk(Object.values(learn.glossary).map((g) => g.means));
  const ex = learn.example.steps(); walk(ex.intro); ex.steps.forEach((s) => walk(s.text));
  assert.equal(learn.pages.length, 6);
  for (const t of texts) {
    assert.ok(!/—/.test(t), 'no em dashes: ' + t);
    for (const m of t.matchAll(/\[([^\]|]+)(?:\|([^\]]+))?\]/g)) assert.ok(learn.glossary[(m[2] || m[1]).toLowerCase()], 'unknown card word: ' + m[0]);
    for (const m of t.matchAll(/\{([^}]*)\}/g)) assert.match(m[1], /^(10|[2-9AJQK])[SHDC]$/, 'bad card: ' + m[0]);
  }
});

test('the game module has the parts the shell needs', () => {
  for (const key of ['id', 'name', 'tagline', 'players', 'minutes', 'dataVersion', 'newGame', 'score', 'screen', 'progress', 'details', 'goodState', 'teams']) assert.ok(game[key] !== undefined, key);
  assert.equal(game.id, 'canasta');
});
