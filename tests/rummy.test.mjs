// Rummy scoring rules: basic Rummy, Gin Rummy and Rummy 500. Expected values follow pagat.com. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const game = require('../games/rummy.js');
const L = game.logic;

test('card points: ace 1 (15 in Rummy 500), pictures and tens 10, joker 15', () => {
  assert.deepEqual(['A', '2', '9', '10', 'J', 'K'].map((r) => L.cardPoints(r, 'basic')), [1, 2, 9, 10, 10, 10]);
  assert.equal(L.cardPoints('A', '500'), 15);
  assert.equal(L.cardPoints('Joker', '500'), 15);
});

test('basic Rummy: the player who goes out scores the cards left in the other hands; going rummy doubles', () => {
  const P = ['a', 'b', 'c'];
  assert.deepEqual(L.basicHand({ out: 'a', left: { b: 19, c: 6 } }, P).points, { a: 25, b: 0, c: 0 });
  assert.equal(L.basicHand({ out: 'a', rummy: true, left: { b: 19, c: 6 } }, P).points.a, 50);
});

test('basic Rummy: first to 100 wins', () => {
  let g = L.newGame(['a', 'b']);
  assert.equal(g.target, 100);
  g = L.addHand(g, { out: 'a', left: { b: 60 } });
  assert.equal(L.score(g).winner, null);
  g = L.addHand(g, { out: 'a', left: { b: 45 } });
  assert.equal(L.score(g).winner, 'a');
});

test('Gin Rummy: knock wins the difference; undercut is the difference plus 10; gin is 20 plus deadwood', () => {
  const P = ['a', 'b'];
  assert.deepEqual(L.ginHand({ knocker: 'a', knocker_dw: 6, defender: 17 }, P).points, { a: 11, b: 0 });
  assert.deepEqual(L.ginHand({ knocker: 'a', knocker_dw: 8, defender: 5 }, P).points, { a: 0, b: 13 });
  assert.deepEqual(L.ginHand({ knocker: 'a', knocker_dw: 7, defender: 7 }, P).points, { a: 0, b: 10 });   // equal is an undercut
  assert.deepEqual(L.ginHand({ knocker: 'b', gin: true, knocker_dw: 0, defender: 12 }, P).points, { a: 0, b: 32 });
});

test('Gin Rummy: a knock needs 10 or less; the game adds 20 a hand won and 100 (200 for a shutout)', () => {
  let g = L.newGame(['a', 'b'], { kind: 'gin' });
  assert.equal(L.check(g, { knocker: 'a', knocker_dw: 11, defender: 20 }).ok, false);
  assert.equal(L.check(g, { knocker: 'a', knocker_dw: 0, defender: 0 }).ok, false, 'a knock with no deadwood is gin');
  g = L.addHand(g, { knocker: 'a', gin: true, defender: 40 });   // 60
  g = L.addHand(g, { knocker: 'a', gin: true, defender: 30 });   // 110: game
  const s = L.score(g);
  assert.equal(s.winner, 'a');
  assert.equal(s.points.a, 110);
  assert.equal(s.totals.a, 110 + 200 + 2 * 20);                 // b scored nothing: a shutout
  let h = L.newGame(['a', 'b'], { kind: 'gin' });
  h = L.addHand(h, { knocker: 'b', knocker_dw: 2, defender: 12 });  // b 10
  h = L.addHand(h, { knocker: 'a', gin: true, defender: 90 });       // a 110
  const t = L.score(h);
  assert.equal(t.totals.a, 110 + 100 + 20);
  assert.equal(t.totals.b, 10 + 20);
});

test('Rummy 500: laid down less held, scores can go below zero; at 500 the highest wins, level plays on', () => {
  const P = ['a', 'b', 'c'];
  assert.deepEqual(L.fiveHand({ down: { a: 85, b: 40, c: 25 }, left: { a: 0, b: 15, c: 32 } }, P).points, { a: 85, b: 25, c: -7 });
  let g = L.newGame(P, { kind: '500' });
  assert.equal(g.target, 500);
  g = L.addHand(g, { down: { a: 300, b: 300, c: 0 }, left: { a: 0, b: 0, c: 10 } });
  g = L.addHand(g, { down: { a: 200, b: 200, c: 0 }, left: { a: 0, b: 0, c: 10 } });   // 500 each
  assert.equal(L.score(g).winner, null);
  assert.equal(L.score(g).level, true);
  g = L.addHand(g, { down: { a: 10, b: 0, c: 0 }, left: { a: 0, b: 5, c: 0 } });
  assert.equal(L.score(g).winner, 'a');
});

test('which rummy decides the players: Gin is for two', () => {
  assert.deepEqual(game.playersFor({ kind: 'gin' }), [2, 2]);
  assert.deepEqual(game.playersFor({ kind: '500' }), [2, 4]);
  assert.deepEqual(game.playersFor({ kind: 'basic' }), [2, 6]);
  assert.equal(L.newGame(['a', 'b'], { kind: 'nonsense' }).kind, 'basic');
});

test('undo takes back the last hand and the deal', () => {
  let g = L.newGame(['a', 'b'], { dealer: 1 });
  g = L.addHand(g, { out: 'a', left: { b: 5 } });
  assert.equal(g.dealer, 0);
  g = L.undo(g);
  assert.equal(g.dealer, 1);
});

test('the worked example agrees with the rules', () => {
  const c = L.exampleSteps().check;
  assert.equal(c.basic, 25);       // king 10 + 7 + 2, and ace 1 + 5
  assert.equal(c.knock, 11);
  assert.equal(c.undercut, 13);
  assert.equal(c.gin, 32);
  assert.deepEqual(c.five, { Ana: 85, Ben: 25, Cy: -7 });
});

test('every card word and small card in the learning pages is known', () => {
  const learn = game.learn, texts = [];
  const walk = (x) => { if (typeof x === 'string') texts.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(learn.pages); walk(Object.values(learn.glossary).map((g) => g.means));
  const ex = learn.example.steps(); walk(ex.intro); ex.steps.forEach((s) => walk(s.text));
  for (const t of texts) {
    assert.ok(!/—/.test(t), 'no em dashes: ' + t);
    for (const m of t.matchAll(/\[([^\]|]+)(?:\|([^\]]+))?\]/g)) assert.ok(learn.glossary[(m[2] || m[1]).toLowerCase()], 'unknown card word: ' + m[0]);
    for (const m of t.matchAll(/\{([^}]*)\}/g)) assert.match(m[1], /^(10|[2-9AJQK])[SHDC]$/, 'bad card: ' + m[0]);
  }
});

test('the game module has the parts the shell needs', () => {
  for (const key of ['id', 'name', 'tagline', 'players', 'minutes', 'dataVersion', 'newGame', 'score', 'screen', 'progress', 'details', 'goodState', 'playersFor']) assert.ok(game[key] !== undefined, key);
  assert.equal(game.options[0].label, 'Which rummy?');
});

test('typed numbers must be whole, 0 or more, and no more than 999', () => {
  const b = L.newGame(['a', 'b', 'c']);
  const basic = (left) => L.check(b, { out: 'a', left });
  assert.equal(basic({ b: 12, c: 0 }).ok, true);
  assert.match(basic({ b: -3, c: 0 }).why, /whole numbers/);
  assert.match(basic({ b: 25.9, c: 0 }).why, /whole numbers/);
  assert.match(basic({ b: 1e23, c: 0 }).why, /whole numbers/);
  assert.match(basic({ b: NaN, c: 0 }).why, /whole numbers/);
  assert.match(basic({ b: 4 }).why, /points left/);
  const g = L.newGame(['a', 'b'], { kind: 'gin' });
  assert.match(L.check(g, { knocker: 'a', knocker_dw: 4.5, defender: 9 }).why, /whole numbers/);
  assert.match(L.check(g, { knocker: 'a', knocker_dw: 4, defender: -1 }).why, /whole numbers/);
  assert.match(L.check(g, { knocker: 'a', knocker_dw: 4 }).why, /other player/);
  const f = L.newGame(['a', 'b'], { kind: '500' });
  assert.match(L.check(f, { down: { a: 1000, b: 0 }, left: { a: 0, b: 0 } }).why, /whole numbers/);
  assert.equal(L.check(f, { down: { a: 85, b: 0 }, left: { a: 0, b: 7 } }).ok, true);
});
