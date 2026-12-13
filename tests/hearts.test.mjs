// Hearts scoring rules. Expected values follow pagat.com (Hearts), with Wikipedia as a second source. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/hearts.js');
const L = game.logic;
const P = ['a', 'b', 'c', 'd'];
const H = (hearts, queen) => ({ hearts, queen });

test('pass directions: four players go left, right, across, none; others left, right, none', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((h) => L.passFor(h, 4)), ['left', 'right', 'across', 'none', 'left']);
  assert.deepEqual([1, 2, 3, 4].map((h) => L.passFor(h, 3)), ['left', 'right', 'none', 'left']);
});

test('the highest card of the suit led wins the trick; other suits never win', () => {
  assert.equal(L.trickWinner(['2C', '9C', 'KC', '4C']), 2);
  assert.equal(L.trickWinner(['3D', '10D', 'AH', 'JD']), 3);   // the ace of hearts cannot win a diamond trick
  assert.equal(L.trickWinner(['5S', 'AC', 'AD', 'AH']), 0);
  assert.equal(L.trickWinner(['10H', 'JH', 'QH', 'AH']), 3);
});

test('each heart is 1 and the queen of spades 13: 26 in a hand', () => {
  const r = L.handPoints(H({ a: 2, b: 6, c: 4, d: 1 }, 'c'), P, 'plus');
  assert.deepEqual(P.map((p) => r.points[p].total), [2, 6, 17, 1]);
  assert.equal(P.reduce((s, p) => s + r.points[p].total, 0), 26);
  assert.equal(r.shooter, null);
});

test('shooting the moon: the shooter scores 0 and the others 26, or 26 off the shooter', () => {
  const plus = L.handPoints(H({ a: 0, b: 13, c: 0, d: 0 }, 'b'), P, 'plus');
  assert.equal(plus.shooter, 'b');
  assert.deepEqual(P.map((p) => plus.points[p].total), [26, 0, 26, 26]);
  const minus = L.handPoints(H({ a: 0, b: 13, c: 0, d: 0 }, 'b'), P, 'minus');
  assert.deepEqual(P.map((p) => minus.points[p].total), [0, -26, 0, 0]);
  const notQuite = L.handPoints(H({ a: 0, b: 13, c: 0, d: 0 }, 'a'), P, 'plus');   // all hearts but not the queen
  assert.equal(notQuite.shooter, null);
  assert.equal(notQuite.points.b.total, 13);
});

test('a hand needs 13 hearts in all and someone holding the queen', () => {
  assert.equal(L.check(H({ a: 2, b: 6, c: 4, d: 1 }), P).ok, false);
  assert.equal(L.check(H({ a: 2, b: 6, c: 4, d: 0 }, 'a'), P).ok, false);
  assert.equal(L.check(H({ a: 2, b: 6, c: 4, d: 1 }, 'a'), P).ok, true);
});

test('the game ends when someone reaches the target; lowest wins; a tie for lowest plays on', () => {
  let g = L.newGame(P);
  for (let i = 0; i < 3; i++) g = L.addHand(g, H({ a: 0, b: 13, c: 0, d: 0 }, 'a'));   // a 39, b 39
  assert.equal(L.score(g).winner, null);
  g = L.addHand(g, H({ a: 13, b: 0, c: 0, d: 0 }, 'b'));                               // a 52, b 52
  g = L.addHand(g, H({ a: 13, b: 0, c: 0, d: 0 }, 'a'));                               // a moon: 52, b 78, c 26, d 26
  assert.equal(L.score(g).winner, null);
  g = L.addHand(g, H({ a: 0, b: 13, c: 0, d: 0 }, 'c'));                               // b 91, c 39
  g = L.addHand(g, H({ a: 0, b: 13, c: 0, d: 0 }, 'd'));                               // b 104 ends it; c 39 and d 39 tie
  const s = L.score(g);
  assert.ok(s.totals.b >= 100);
  assert.equal(s.winner, null);
  assert.equal(s.level, true);
  g = L.addHand(g, H({ a: 0, b: 0, c: 13, d: 0 }, 'b'));                               // c takes hearts: d is lowest
  assert.equal(L.score(g).winner, 'd');
});

test('undo takes back the last hand and the deal', () => {
  let g = L.newGame(['a', 'b', 'c'], { dealer: 2 });
  g = L.addHand(g, H({ a: 13, b: 0, c: 0 }, 'b'));
  assert.equal(g.dealer, 0);
  g = L.undo(g);
  assert.equal(g.dealer, 2);
  assert.equal(g.hands.length, 0);
});

test('the worked example agrees with the rules', () => {
  const ex = L.exampleSteps();
  assert.deepEqual(ex.check.winners, ['Ana', 'Dee', 'Cy']);
  assert.deepEqual(ex.check.hand, { Ana: 2, Ben: 6, Cy: 17, Dee: 1 });
  assert.equal(ex.check.shooter, 'Dee');
  assert.deepEqual(ex.check.moon, { Ana: 28, Ben: 32, Cy: 43, Dee: 1 });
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
  for (const key of ['id', 'name', 'tagline', 'players', 'minutes', 'dataVersion', 'newGame', 'score', 'screen', 'progress', 'details', 'goodState']) assert.ok(game[key] !== undefined, key);
  assert.equal(game.id, 'hearts');
});
