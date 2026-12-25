// Kaiser scoring rules. Expected values follow pagat.com (Kaiser), with Wikipedia as a second source for the pack.
// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/kaiser.js');
const L = game.logic;
const P = ['a', 'b', 'c', 'd'];            // partners: a and c (side 0), b and d (side 1)
const hand = (bidder, bid, tricks, five, three, no = false) => ({ bidder, bid, no, tricks, five, three });
const points = (h, before = [0, 0], limit = 45) => L.handPoints(h, P, before, limit).side;
const play = (g, h) => L.addHand(L.setBid(g, h), h);

test('the highest trump wins the trick; otherwise the highest card of the suit led', () => {
  assert.equal(L.trickWinner(['AH', '9H', '5H', '3S'], 'D'), 0);
  assert.equal(L.trickWinner(['AH', '9H', '7D', '3S'], 'D'), 2);
  assert.equal(L.trickWinner(['8C', 'AS', '7C', 'AD'], null), 0);    // no trump: off-suit aces do not win
  assert.equal(L.trickWinner(['3S', '8S', 'KH', 'QD'], null), 1);    // the 3 is the lowest spade
});

test('a hand always holds 10 points: 8 tricks, 5 for the 5 of hearts, 3 off for the 3 of spades', () => {
  for (let t = 1; t < 8; t++) for (const five of [0, 1]) for (const three of [0, 1]) {
    const taken = L.handPoints(hand('a', 6, t, five, three), P, [0, 0], 45).taken;
    assert.equal(taken[0] + taken[1], 10);
  }
});

test('making the bid scores all the points taken; falling short takes off the bid', () => {
  assert.deepEqual(points(hand('a', 7, 5, 0, 1)), [10, 0]);
  assert.deepEqual(points(hand('d', 8, 6, 1, 1)), [2, 8]);           // exactly the bid is enough
  assert.deepEqual(points(hand('c', 7, 5, 1, 1)), [-7, 5]);
});

test('no trump doubles the bidding side, won or lost, and never the other side', () => {
  assert.deepEqual(points(hand('a', 8, 6, 0, 1, true)), [22, -1]);
  assert.deepEqual(points(hand('a', 8, 4, 1, 1, true)), [-16, 6]);
  assert.deepEqual(points(hand('b', 12, 8, 1, 1, true)), [0, -24]);  // every trick but the 3 as well: 10 is short of 12
});

test('at 45 or more the other side adds nothing, but can still lose points', () => {
  assert.deepEqual(points(hand('a', 6, 6, 0, 0), [0, 44]), [8, 2]);
  assert.deepEqual(points(hand('a', 6, 6, 0, 0), [0, 45]), [8, 0]);
  assert.deepEqual(points(hand('a', 6, 6, 0, 1), [0, 45]), [11, -1]);
  assert.deepEqual(points(hand('a', 7, 3, 1, 1), [0, 45]), [-7, 0]);  // even when the bid fails
  assert.deepEqual(points(hand('b', 6, 5, 1, 1), [0, 45]), [3, 7]);   // the bidding side always scores
});

test('a bid and a count are checked', () => {
  const g = L.newGame(P);
  assert.equal(L.checkBid({ bidder: 'a', bid: 5 }, g).ok, false);
  assert.equal(L.checkBid({ bidder: 'a', bid: 13 }, g).ok, false);
  assert.equal(L.checkBid({ bid: 7 }, g).ok, false);
  assert.equal(L.checkBid({ bidder: 'a', bid: 5 }, L.newGame(P, { minBid: 5 })).ok, true);
  assert.equal(L.checkBid({ bidder: 'a', bid: 6 }, L.newGame(P, { minBid: 7 })).ok, false);
  assert.equal(L.check(hand('a', 6, undefined, 0, 0), P).ok, false);
  assert.equal(L.check(hand('a', 6, 9, 0, 0), P).ok, false);
  assert.equal(L.check(hand('a', 6, 4, undefined, 0), P).ok, false);
  assert.equal(L.check(hand('a', 6, 8, 1, 0), P).ok, false);          // no tricks, so no 5 of hearts
  assert.equal(L.check(hand('b', 6, 0, 0, 1), P).ok, false);
  assert.equal(L.check(hand('a', 6, 8, 0, 0), P).ok, true);
});

test('first side to 52 wins, and nothing is added after that', () => {
  let g = L.newGame(P);
  for (let i = 0; i < 4; i++) g = play(g, hand('a', 7, 8, 0, 0));     // 10 a hand
  assert.deepEqual(L.score(g).side, [40, 0]);
  g = play(g, hand('c', 7, 7, 0, 1));                                 // 12: 52
  const s = L.score(g);
  assert.equal(s.side[0], 52);
  assert.deepEqual(s.winners, ['a', 'c']);
  assert.equal(s.totals.c, 52);
  assert.equal(play(g, hand('b', 6, 8, 1, 1)), g);
});

test('the 62 option: a no trump bid made by either side raises the target, a missed one does not', () => {
  const run = (raise, no) => { let g = L.newGame(P, { raise }); g = play(g, no); for (let i = 0; i < 3; i++) g = play(g, hand('b', 7, 8, 1, 1)); return g; };
  const made = hand('b', 7, 7, 1, 0, true), missed = hand('a', 7, 4, 1, 1, true);   // made: 24 to b and d
  let g = run(62, made);
  assert.deepEqual([L.score(g).side[1], L.score(g).target, L.score(g).limit], [54, 62, 56]);
  assert.equal(L.score(g).winner, null);
  assert.match(L.progress(g), /to 62$/);
  assert.deepEqual(L.score(run(0, made)).winners, ['b', 'd']);        // the usual game ends at 52
  g = run(62, missed);
  assert.equal(L.score(g).target, 52);
  g = play(run(62, made), hand('a', 6, 6, 0, 0));                     // 54 is under the raised limit of 56: still adds 2
  assert.equal(L.score(g).side[1], 56);
  g = play(g, hand('a', 6, 6, 0, 0));                                 // 56 is not
  assert.equal(L.score(g).side[1], 56);
});

test('the deal moves left, and undo steps back to the count and then the bid', () => {
  let g = play(L.newGame(P, { dealer: 3 }), hand('a', 7, 5, 0, 1));
  assert.equal(g.dealer, 0);
  g = L.undo(g);
  assert.deepEqual([g.hands.length, g.dealer], [0, 3]);
  assert.deepEqual(g.pending, { bidder: 'a', bid: 7, no: false });
  assert.equal(L.undo(g).pending, null);
});

test('history reads hand by hand', () => {
  const g = play(L.newGame(P), hand('a', 8, 6, 0, 1, true));
  assert.deepEqual(game.details(g, (p) => p.toUpperCase()), ['Hand 1: A bid 8 no trump and made it. A and C +22, B and D -1']);
});

test('the worked example agrees with the rules', () => {
  const ex = L.exampleSteps();
  assert.equal(ex.check.trickWinner, 'Dee');
  assert.deepEqual(ex.check.totals, [{ 'Ana and Cy': 2, 'Ben and Dee': 8 }, { 'Ana and Cy': -5, 'Ben and Dee': 13 }, { 'Ana and Cy': 17, 'Ben and Dee': 12 }]);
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
  assert.equal(game.id, 'kaiser');
});
