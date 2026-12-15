// Spades scoring rules. Expected values follow pagat.com (basic Spades for four), with Wikipedia as a second source.
// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/spades.js');
const L = game.logic;
const P = ['a', 'b', 'c', 'd'];            // partners: a and c, b and d
const hand = (bids, tricks, blind = {}) => ({ bids, tricks, blind, nilBags: true });

test('partners sit opposite: seats 1 and 3, and 2 and 4', () => {
  assert.deepEqual(L.teams(P), [['a', 'c'], ['b', 'd']]);
});

test('a spade wins the trick; otherwise the highest card of the suit led', () => {
  assert.equal(L.trickWinner(['KH', '4H', '9H', '3S']), 3);
  assert.equal(L.trickWinner(['KH', 'AS', '9H', '3S']), 1);
  assert.equal(L.trickWinner(['5D', 'AC', 'KD', '2H']), 2);    // an off-suit ace does not win
  assert.equal(L.trickWinner(['2S', 'AH', 'AD', 'AC']), 0);
});

test('making the bid: 10 a trick bid and 1 a bag; falling short: 10 off a trick bid', () => {
  assert.deepEqual(L.teamHand(['a', 'c'], hand({ a: 3, c: 2 }, { a: 4, c: 2 })), { points: 51, bags: 1, lines: L.teamHand(['a', 'c'], hand({ a: 3, c: 2 }, { a: 4, c: 2 })).lines });
  assert.equal(L.teamHand(['a', 'c'], hand({ a: 3, c: 2 }, { a: 3, c: 1 })).points, -50);
  assert.equal(L.teamHand(['a', 'c'], hand({ a: 3, c: 2 }, { a: 1, c: 4 })).points, 50);   // partners count together
});

test('nil: 100 or 100 off; the nil tricks never help the partner but are bags', () => {
  const made = L.teamHand(['a', 'c'], hand({ a: 0, c: 4 }, { a: 0, c: 5 }));
  assert.equal(made.points, 100 + 41);
  const failed = L.teamHand(['a', 'c'], hand({ a: 0, c: 4 }, { a: 2, c: 3 }));
  assert.equal(failed.points, -100 + 2 - 40);          // c took 3 of 4; a's 2 do not help, but score 1 each as bags
  assert.equal(failed.bags, 2);
  const blind = L.teamHand(['a', 'c'], hand({ a: 0, c: 4 }, { a: 0, c: 4 }, { a: true }));
  assert.equal(blind.points, 200 + 40);
  const both = L.teamHand(['a', 'c'], hand({ a: 0, c: 0 }, { a: 0, c: 1 }));
  assert.equal(both.points, 1);                          // one nil made, one failed with 1 bag
});

test('every 10 bags cost 100, and the count carries on', () => {
  let g = L.newGame(P);
  const play = (bids, tricks) => { g = L.setBids(g, bids); g = L.addHand(g, tricks); };
  play({ a: 1, b: 1, c: 1, d: 1 }, { a: 6, b: 0, c: 5, d: 2 });      // a/c bid 2 take 11: 29, 9 bags. b/d bid 2 take 2: 20
  let s = L.score(g);
  assert.equal(s.team[0].score, 29);
  assert.equal(s.team[0].bags, 9);
  play({ a: 1, b: 5, c: 1, d: 5 }, { a: 2, b: 5, c: 1, d: 5 });      // a/c bid 2 take 3: 21, the tenth bag
  s = L.score(g);
  assert.equal(s.team[0].score, 29 + 21 - 100);
  assert.equal(s.team[0].bags, 0);
  assert.equal(s.team[1].score, 20 + 100);
});

test('a hand needs every bid and 13 tricks', () => {
  assert.equal(L.check(hand({ a: 1, b: 1, c: 1 }, { a: 13 }), P).ok, false);
  assert.equal(L.check(hand({ a: 1, b: 1, c: 1, d: 1 }, { a: 12 }), P).ok, false);
  assert.equal(L.check(hand({ a: 1, b: 1, c: 1, d: 1 }, { a: 13 }), P).ok, true);
});

test('the game ends at the end of a hand in which a side reaches the target; level plays on', () => {
  let g = L.newGame(P, { target: 300 });
  const play = (bids, tricks) => { g = L.setBids(g, bids); g = L.addHand(g, tricks); };
  for (let i = 0; i < 2; i++) play({ a: 7, b: 3, c: 0, d: 3 }, { a: 7, b: 3, c: 0, d: 3 });   // a/c 170 each hand, b/d 60
  const s = L.score(g);
  assert.equal(s.team[0].score, 340);
  assert.deepEqual(s.winners, ['a', 'c']);
  assert.equal(s.totals.c, 340);
  let h = L.newGame(P, { target: 100 });
  h = L.setBids(h, { a: 5, b: 5, c: 1, d: 1 }); h = L.addHand(h, { a: 5, b: 6, c: 1, d: 1 });   // a/c 60, b/d 61
  h = L.setBids(h, { a: 5, b: 5, c: 1, d: 1 }); h = L.addHand(h, { a: 6, b: 5, c: 1, d: 1 });   // a/c 121, b/d 121
  assert.equal(L.score(h).winner, null);
  assert.equal(L.score(h).level, true);
});

test('blind nil only for a side 100 or more behind; undo goes back to the bids', () => {
  let g = L.newGame(P);
  assert.equal(L.blindAllowed(g, 'a'), false);
  g = L.setBids(g, { a: 6, b: 1, c: 6, d: 1 }); g = L.addHand(g, { a: 6, b: 1, c: 6, d: 0 });     // a/c 120, b/d 20 off
  assert.equal(L.blindAllowed(g, 'b'), true);
  assert.equal(L.blindAllowed(g, 'a'), false);
  g = L.undo(g);
  assert.equal(g.hands.length, 0);
  assert.deepEqual(g.pending.bids, { a: 6, b: 1, c: 6, d: 1 });
  g = L.undo(g);
  assert.equal(g.pending, null);
});

test('the worked example agrees with the rules', () => {
  const ex = L.exampleSteps();
  assert.equal(ex.check.trickWinner, 'Dee');
  assert.deepEqual(ex.check.first, { 'Ana and Cy': 141, 'Ben and Dee': 71 });
  assert.deepEqual(ex.check.afterBags, { 'Ana and Cy': 171, 'Ben and Dee': 50 });
  assert.equal(ex.check.bagsLeft, 0);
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
  assert.equal(game.id, 'spades');
});

test('hands from before the failed-nil bag rule keep the score they were played under', () => {
  const old = { bids: { a: 0, c: 4 }, tricks: { a: 2, c: 3 }, blind: {} };      // no nilBags: an older hand
  assert.equal(L.teamHand(['a', 'c'], old).points, -100 - 40);
  assert.equal(L.teamHand(['a', 'c'], old).bags, 2);
  let g = L.newGame(['a', 'b', 'c', 'd']);
  g = L.setBids(g, { a: 0, b: 3, c: 4, d: 3 });
  g = L.addHand(g, { a: 2, b: 3, c: 3, d: 5 });
  assert.equal(g.hands[0].nilBags, true);                                         // new hands score failed-nil tricks
});
