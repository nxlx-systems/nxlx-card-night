// Euchre scoring rules (North American). Expected values follow pagat.com (Euchre), with Wikipedia as a second source.
// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/euchre.js');
const L = game.logic;
const P = ['a', 'b', 'c', 'd'];            // partners: a and c, b and d

test('the left bower belongs to the trump suit', () => {
  assert.equal(L.suitOf('JD', 'H'), 'H');
  assert.equal(L.suitOf('JC', 'S'), 'S');
  assert.equal(L.suitOf('JS', 'H'), 'S');
  assert.equal(L.suitOf('AD', 'H'), 'D');
});

test('right bower, then left bower, then other trumps; off-suit cards cannot win', () => {
  assert.equal(L.trickWinner(['AH', 'JD', 'JH', 'KH'], 'H'), 2);     // right bower beats the left and the ace
  assert.equal(L.trickWinner(['AH', 'JD', 'KH', 'QH'], 'H'), 1);     // left bower beats the ace of trump
  assert.equal(L.trickWinner(['AS', 'JD', '9S', 'KS'], 'H'), 1);     // a left bower on a spade lead is a trump
  assert.equal(L.trickWinner(['9C', 'AD', 'KD', '10C'], 'H'), 3);    // no trump: highest club
  assert.equal(L.trickWinner(['JD', 'AD', '9H', 'KD'], 'H'), 0);     // led left bower is a heart: the 9 of hearts cannot beat it
});

test('makers take 3 or 4: 1; all 5: 2; alone all 5: 4; alone 3 or 4: 1; euchred: 2 to the defenders', () => {
  const pts = (maker, alone, tricks) => L.handPoints({ maker, alone, tricks }, P).side;
  assert.deepEqual(pts('a', false, 3), [1, 0]);
  assert.deepEqual(pts('c', false, 4), [1, 0]);
  assert.deepEqual(pts('a', false, 5), [2, 0]);
  assert.deepEqual(pts('b', true, 5), [0, 4]);
  assert.deepEqual(pts('b', true, 4), [0, 1]);
  assert.deepEqual(pts('d', false, 2), [2, 0]);
  assert.deepEqual(pts('d', true, 0), [2, 0]);
});

test('first side to the target wins, and nothing is added after', () => {
  let g = L.newGame(P, { target: 5 });
  g = L.addHand(g, { maker: 'a', alone: true, tricks: 5 });     // 4
  assert.equal(L.score(g).winner, null);
  g = L.addHand(g, { maker: 'd', alone: false, tricks: 1 });    // euchred: a/c 6
  const s = L.score(g);
  assert.deepEqual(s.winners, ['a', 'c']);
  assert.equal(L.addHand(g, { maker: 'b', alone: false, tricks: 5 }).hands.length, 2);
});

test('a hand needs a maker and 0 to 5 tricks; passing moves the deal; undo brings it back', () => {
  assert.equal(L.check({ tricks: 3 }, P).ok, false);
  assert.equal(L.check({ maker: 'a', tricks: 6 }, P).ok, false);
  let g = L.newGame(P, { dealer: 3 });
  g = L.passDeal(g);
  assert.equal(g.dealer, 0);
  g = L.addHand(g, { maker: 'b', tricks: 3 });
  assert.equal(g.dealer, 1);
  g = L.undo(g);
  assert.equal(g.dealer, 0);
  assert.equal(L.check({ maker: 'a' }, P).ok, false, 'tricks start unset');
});

test('undo takes back a mistaken pass first, and never a real hand in its place', () => {
  let g = L.newGame(P);
  g = L.addHand(g, { maker: 'a', tricks: 3 });     // dealer 0 -> 1
  g = L.passDeal(g);                               // dealer 2
  g = L.undo(g);
  assert.equal(g.hands.length, 1);
  assert.equal(g.dealer, 1);
  g = L.undo(g);
  assert.equal(g.hands.length, 0);
  assert.equal(g.dealer, 0);
});

test('the worked example agrees with the rules', () => {
  const ex = L.exampleSteps();
  assert.equal(ex.check.trickWinner, 'Ben');
  assert.deepEqual(ex.check.final, { 'Ana and Cy': 7, 'Ben and Dee': 2 });
});

test('every card word and small card in the learning pages is known, and only 9 to ace appear', () => {
  const learn = game.learn, texts = [];
  const walk = (x) => { if (typeof x === 'string') texts.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(learn.pages); walk(Object.values(learn.glossary).map((g) => g.means));
  const ex = learn.example.steps(); walk(ex.intro); ex.steps.forEach((s) => walk(s.text));
  assert.equal(learn.pages.length, 6);
  for (const t of texts) {
    assert.ok(!/—/.test(t), 'no em dashes: ' + t);
    for (const m of t.matchAll(/\[([^\]|]+)(?:\|([^\]]+))?\]/g)) assert.ok(learn.glossary[(m[2] || m[1]).toLowerCase()], 'unknown card word: ' + m[0]);
    for (const m of t.matchAll(/\{([^}]*)\}/g)) assert.match(m[1], /^(9|10|J|Q|K|A)[SHDC]$/, 'not a Euchre card: ' + m[0]);
  }
});

test('the game module has the parts the shell needs', () => {
  for (const key of ['id', 'name', 'tagline', 'players', 'minutes', 'dataVersion', 'newGame', 'score', 'screen', 'progress', 'details', 'goodState', 'teams']) assert.ok(game[key] !== undefined, key);
  assert.equal(game.id, 'euchre');
});
