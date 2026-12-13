// Scopa scoring rules. Expected values follow pagat.com (Scopa) and Wikipedia. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/scopa.js');
const L = game.logic;

test('card values: ace 1, 2 to 7, jack 8, queen 9, king 10', () => {
  assert.deepEqual(['A', '2', '7', 'J', 'Q', 'K'].map(L.value), [1, 2, 7, 8, 9, 10]);
});

test('a matching card must be taken before a group that adds up', () => {
  assert.deepEqual(L.captures('K', ['6', 'K', '4']), [[1]]);
  assert.deepEqual(L.captures('7', ['3', '4', '7', '7']), [[2], [3]]);    // two matches: the player picks one
});

test('with no match, any group that adds up can be taken', () => {
  assert.deepEqual(L.captures('J', ['3', '5', '6', 'K']), [[0, 1]]);       // 3 + 5 = 8
  assert.deepEqual(L.captures('7', ['A', '2', '4', '3']).length, 2);        // 1+2+4 and 4+3
  assert.deepEqual(L.captures('2', ['5', 'K']), []);
});

test('primiera values, and a missing suit means no primiera', () => {
  assert.equal(L.primiera(['7', '7', '7', '7']), 84);
  assert.equal(L.primiera(['6', '7', '7', 'A']), 76);
  assert.equal(L.primiera(['J', 'Q', 'K', '2']), 42);
  assert.equal(L.primiera(['7', '7', '7', null]), null);
  assert.equal(L.primiera(['7', '7', '7', 'none']), null);
});

test('a round gives one point per category and one per scopa; a tie gives nobody the point', () => {
  const pts = L.roundPoints({ cards: 'a', coins: 'tie', settebello: 'b', primiera: 'b', scopas: { a: 2, b: 0 } }, ['a', 'b']);
  assert.equal(pts.a.total, 3);
  assert.equal(pts.b.total, 2);
  assert.ok(!pts.a.lines.concat(pts.b.lines).some((l) => /coins/i.test(l.what)));
});

test('a round needs all four answers, and the settebello cannot be a tie', () => {
  assert.equal(L.complete({ cards: 'a', coins: 'b', settebello: 'a' }), false);
  assert.equal(L.complete({ cards: 'a', coins: 'b', settebello: 'tie', primiera: 'a' }), false);
  assert.equal(L.complete({ cards: 'tie', coins: 'tie', settebello: 'a', primiera: 'tie' }), true);
});

const R = (cards, coins, settebello, primiera, scopas) => ({ cards, coins, settebello, primiera, scopas });

test('first to 11 wins at the end of a round; both over 11 means the higher score wins', () => {
  let g = L.newGame(['a', 'b']);
  for (let i = 0; i < 2; i++) g = L.addRound(g, R('a', 'a', 'a', 'a', { a: 0, b: 0 }));   // a: 8
  assert.equal(L.score(g).winner, null);
  g = L.addRound(g, R('b', 'b', 'b', 'b', { a: 0, b: 4 }));                                // b: 8
  g = L.addRound(g, R('a', 'a', 'a', 'a', { a: 1, b: 0 }));                                // a: 13
  assert.equal(L.score(g).winner, 'a');
  const before = g.rounds.length;
  g = L.addRound(g, R('b', 'b', 'b', 'b', { a: 0, b: 9 }));
  assert.equal(g.rounds.length, before, 'no round is added after a win');
});

test('level at the top over 11: no winner yet, play another round', () => {
  let g = L.newGame(['a', 'b']);
  g = L.addRound(g, R('a', 'b', 'a', 'b', { a: 9, b: 9 }));   // a 11, b 11
  const s = L.score(g);
  assert.equal(s.winner, null);
  assert.equal(s.level, true);
  g = L.addRound(g, R('a', 'tie', 'b', 'tie', { a: 0, b: 0 }));
  assert.equal(L.score(g).winner, null);                          // 12 to 12
  g = L.addRound(g, R('a', 'tie', 'a', 'tie', { a: 0, b: 0 }));
  assert.equal(L.score(g).winner, 'a');
});

test('playing to 21', () => {
  let g = L.newGame(['a', 'b'], { target: 21 });
  g = L.addRound(g, R('a', 'a', 'a', 'a', { a: 8, b: 0 }));   // 12
  assert.equal(L.score(g).winner, null);
});

test('the deal passes to the right after each round, and undo brings it back', () => {
  let g = L.newGame(['a', 'b', 'c'], { dealer: 1 });   // seats are tapped going left, so the right is one seat back
  g = L.addRound(g, R('a', 'a', 'a', 'a', {}));
  assert.equal(g.dealer, 0);
  assert.equal(L.nextDealer(0, 3), 2);
  g = L.undo(g);
  assert.equal(g.dealer, 1);
  assert.equal(g.rounds.length, 0);
});

test('the worked example agrees with the rules', () => {
  const ex = L.exampleSteps();
  assert.deepEqual(ex.check.sweeps, { Max: 0, Lia: 1 });          // Lia's scopa in the first deal
  assert.equal(ex.check.maxPrime, 76);
  assert.equal(ex.check.liaPrime, 78);
  assert.ok(ex.check.liaPrime > ex.check.maxPrime && ex.check.round.primiera === 'Lia');
  const end = ex.steps[ex.steps.length - 1];
  assert.deepEqual(end.totals, { Max: 2, Lia: 3 });
  assert.ok(end.text.includes('Max 2, Lia 3'));
  const kingStep = ex.steps.find((s) => s.title === 'Max plays a king');
  assert.deepEqual(kingStep.took, ['KD']);
  const jackStep = ex.steps.find((s) => s.title === 'Max plays a jack');
  assert.deepEqual(jackStep.took, ['3C', '5H']);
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
    for (const m of t.matchAll(/\{([^}]*)\}/g)) assert.match(m[1], /^(10|[2-7AJQK])[SHDC]$/, 'bad card for Scopa: ' + m[0]);
  }
});

test('the game module has the parts the shell needs', () => {
  for (const key of ['id', 'name', 'tagline', 'players', 'minutes', 'dataVersion', 'newGame', 'score', 'screen', 'progress', 'details']) assert.ok(game[key] !== undefined, key);
  assert.equal(game.id, 'scopa');
});
