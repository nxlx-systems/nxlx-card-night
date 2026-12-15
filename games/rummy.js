/* Rummy for Card Night Scorekeeper: basic Rummy, with Gin Rummy and Rummy 500 chosen at setup.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (Rummy, Gin Rummy, 500 Rum), written in our own words. */
(function (root) {
  'use strict';

  var KINDS = {
    basic: { name: 'Rummy', target: 100 },
    gin: { name: 'Gin Rummy', target: 100 },
    500: { name: 'Rummy 500', target: 500 }
  };
  var GIN_BONUS = 20, UNDERCUT_BONUS = 10, BOX = 20, GAME_BONUS = 100;

  /* Card values for counting cards left in a hand. In Rummy 500 an ace is 15 (1 in A-2-3) and a joker 15. */
  function cardPoints(rank, kind) {
    if (rank === 'A') return kind === '500' ? 15 : 1;
    if (rank === 'Joker') return 15;
    if (rank === 'J' || rank === 'Q' || rank === 'K' || rank === '10') return 10;
    return Number(rank);
  }

  /* Basic Rummy: the player who goes out scores what is left in everyone else's hand. Going rummy
     (out in one turn with nothing laid down before) doubles it, if the table plays that way. */
  function basicHand(hand, players) {
    var out = {}, sum = 0;
    players.forEach(function (p) { out[p] = 0; if (p !== hand.out) sum += Math.max(0, hand.left[p] || 0); });
    out[hand.out] = hand.rummy ? sum * 2 : sum;
    return { points: out, what: (hand.rummy ? 'Went rummy: ' + sum + ' doubled' : 'Went out: the others held ' + sum) };
  }
  /* Gin Rummy, pagat's standard values: a knock wins the difference in deadwood; an undercut gives the
     defender the difference plus 10; gin is 20 plus the other player's deadwood. */
  function ginHand(hand, players) {
    var k = hand.knocker, d = players[0] === k ? players[1] : players[0], out = {}, what;
    out[k] = 0; out[d] = 0;
    if (hand.gin) { out[k] = GIN_BONUS + hand.defender; what = 'Gin: 20 and ' + hand.defender + ' deadwood'; }
    else if (hand.defender <= hand.knocker_dw) { out[d] = hand.knocker_dw - hand.defender + UNDERCUT_BONUS; what = 'Undercut: ' + (hand.knocker_dw - hand.defender) + ' and 10'; }
    else { out[k] = hand.defender - hand.knocker_dw; what = 'Knock: ' + hand.defender + ' less ' + hand.knocker_dw; }
    return { points: out, what: what, winner: out[k] > 0 ? k : d };
  }
  /* Rummy 500: everyone scores what they laid down, less what is still in their hand. */
  function fiveHand(hand, players) {
    var out = {};
    players.forEach(function (p) { out[p] = (hand.down[p] || 0) - (hand.left[p] || 0); });
    return { points: out, what: 'Laid down, less cards in hand' };
  }
  function handResult(state, hand) {
    return state.kind === 'gin' ? ginHand(hand, state.players) : state.kind === '500' ? fiveHand(hand, state.players) : basicHand(hand, state.players);
  }
  /* Every number typed for a hand is a whole number from 0 to MAX_HAND. No hand of these games comes near it. */
  var MAX_HAND = 999, WHOLE = 'Use whole numbers from 0 to ' + MAX_HAND + '.';
  function bad(x) { return x !== undefined && x !== null && x !== '' && !(typeof x === 'number' && x >= 0 && x <= MAX_HAND && x % 1 === 0); }
  function given(x) { return typeof x === 'number' && !isNaN(x); }
  function check(state, hand) {
    var P = state.players;
    if (state.kind === '500') {
      if (P.some(function (p) { return bad(hand.down[p]) || bad(hand.left[p]); })) return { ok: false, why: WHOLE };
      return P.every(function (p) { return given(hand.down[p]) && given(hand.left[p]); }) ? { ok: true } : { ok: false, why: 'Enter both numbers for every player (0 is fine).' };
    }
    if (state.kind === 'gin') {
      if (P.indexOf(hand.knocker) < 0) return { ok: false, why: 'Who knocked or went gin?' };
      if (!hand.gin && (bad(hand.knocker_dw) || !given(hand.knocker_dw))) return { ok: false, why: given(hand.knocker_dw) || bad(hand.knocker_dw) ? WHOLE : 'How much deadwood did the knocker have?' };
      if (!hand.gin && hand.knocker_dw > 10) return { ok: false, why: 'A knock needs 10 or less in deadwood.' };
      if (!hand.gin && hand.knocker_dw === 0) return { ok: false, why: 'No deadwood at all is gin. Tap Went gin.' };
      if (bad(hand.defender)) return { ok: false, why: WHOLE };
      if (!given(hand.defender)) return { ok: false, why: 'How much deadwood did the other player have left?' };
      return { ok: true };
    }
    if (P.indexOf(hand.out) < 0) return { ok: false, why: 'Who went out?' };
    var others = P.filter(function (p) { return p !== hand.out; });
    if (others.some(function (p) { return bad(hand.left[p]); })) return { ok: false, why: WHOLE };
    if (!others.every(function (p) { return given(hand.left[p]); })) return { ok: false, why: 'Enter the points left in each other hand (0 is fine).' };
    return { ok: true };
  }

  function newGame(playerIds, options) {
    options = options || {};
    var kind = KINDS[options.kind] ? String(options.kind) : 'basic';
    return { v: 1, kind: kind, players: playerIds.slice(), dealer: options.dealer || 0, target: KINDS[kind].target, hands: [] };
  }
  /* Basic and 500: points add up until someone reaches the target; the highest wins, and level at the
     top plays on. Gin: first to 100 ends it; then 20 for each hand won and 100 for the game (200 if the
     other player scored nothing) are added for the final score. */
  function score(state) {
    var P = state.players, pts = {}, boxes = {}, winner = null;
    P.forEach(function (p) { pts[p] = 0; boxes[p] = 0; });
    state.hands.forEach(function (h) {
      if (winner !== null) return;
      var r = handResult(state, h);
      P.forEach(function (p) { pts[p] += r.points[p]; });
      if (state.kind === 'gin' && r.points[r.winner] > 0) boxes[r.winner]++;
      var hi = Math.max.apply(null, P.map(function (p) { return pts[p]; }));
      var top = P.filter(function (p) { return pts[p] === hi; });
      if (hi >= state.target && top.length === 1) winner = top[0];
    });
    var totals = {}, extra = {};
    P.forEach(function (p) { totals[p] = pts[p]; extra[p] = []; });
    if (state.kind === 'gin' && winner !== null) {
      var other = P[0] === winner ? P[1] : P[0], bonus = pts[other] === 0 ? 2 * GAME_BONUS : GAME_BONUS;
      totals[winner] += bonus; extra[winner].push((bonus === 200 ? 'Game, a shutout: ' : 'Game: ') + bonus);
      P.forEach(function (p) { if (boxes[p]) { totals[p] += boxes[p] * BOX; extra[p].push(boxes[p] + (boxes[p] === 1 ? ' hand won: ' : ' hands won: ') + boxes[p] * BOX); } });
    }
    var high = Math.max.apply(null, P.map(function (p) { return pts[p]; }));
    return { totals: totals, points: pts, boxes: boxes, extra: extra, winner: winner, level: winner === null && high >= state.target };
  }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function clean(hand, state) {
    var h = { dealer: state.dealer }, n = function (x) { return Math.max(0, Math.floor(Number(x) || 0)); };
    if (state.kind === '500') { h.down = {}; h.left = {}; state.players.forEach(function (p) { h.down[p] = n(hand.down[p]); h.left[p] = n(hand.left[p]); }); }
    else if (state.kind === 'gin') { h.knocker = hand.knocker; h.gin = !!hand.gin; h.knocker_dw = hand.gin ? 0 : n(hand.knocker_dw); h.defender = n(hand.defender); }
    else { h.out = hand.out; h.rummy = !!hand.rummy; h.left = {}; state.players.forEach(function (p) { if (p !== hand.out) h.left[p] = n(hand.left[p]); }); }
    return h;
  }
  function addHand(state, hand) {
    if (score(state).winner !== null || !check(state, hand).ok) return state;
    return copy(state, { hands: state.hands.concat([clean(hand, state)]), dealer: (state.dealer + 1) % state.players.length });
  }
  function undo(state) {
    if (!state.hands.length) return state;
    return copy(state, { hands: state.hands.slice(0, -1), dealer: state.hands[state.hands.length - 1].dealer });
  }
  function progress(state) { return KINDS[state.kind].name + ', hand ' + (state.hands.length + 1) + ', to ' + state.target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.hands)) return [];
    var lines = [KINDS[detail.kind] ? KINDS[detail.kind].name : 'Rummy'];
    detail.hands.forEach(function (h, i) {
      var r = handResult(detail, h);
      lines.push('Hand ' + (i + 1) + ': ' + detail.players.map(function (p) { return nameOf(p) + ' ' + r.points[p]; }).join(', ') + '. ' + r.what + '.');
    });
    if (detail.kind === 'gin') {
      var sc = score(detail);
      detail.players.forEach(function (p) { if (sc.extra[p].length) lines.push('Bonuses for ' + nameOf(p) + ': ' + sc.extra[p].join(', ') + '.'); });
    }
    return lines;
  }

  /* ---------- the worked example: a basic Rummy count, a Gin knock and undercut, a Rummy 500 hand ---------- */
  function exampleSteps() {
    var steps = [], P = ['Ana', 'Ben', 'Cy'];
    var left = { Ben: ['KH', '7C', '2D'], Cy: ['AS', '5H'] };
    var vals = {}; Object.keys(left).forEach(function (p) { vals[p] = left[p].reduce(function (s, c) { return s + cardPoints(c.slice(0, -1), 'basic'); }, 0); });
    var basic = basicHand({ out: 'Ana', left: vals }, P);
    steps.push({ title: 'Melds', label: 'Ana lays down:', cards: ['7H', '7S', '7D', '3C', '4C', '5C'], scored: false, totals: { Ana: 0, Ben: 0, Cy: 0 },
      text: 'In basic Rummy, Ana lays down a [set] of three 7s on one turn, and a [run] of clubs, 3, 4, 5, on a later turn. Then she [lays off|layoff] a {6C} on her run, and melds her last cards to go out.' });
    steps.push({ title: 'Counting a basic hand', label: 'Ben and Cy still hold:', cards: left.Ben.concat(left.Cy), totals: basic.points,
      lines: [{ who: 'Ana', what: 'Ben holds ' + vals.Ben + ', Cy holds ' + vals.Cy, points: basic.points.Ana }],
      text: 'Ana went out first. Ben still holds a king (10), a 7 and a 2: ' + vals.Ben + '. Cy holds an ace (1) and a 5: ' + vals.Cy + '. Ana scores all of it: ' + basic.points.Ana + '. Ben and Cy score nothing.' });
    var two = ['Ana', 'Ben'];
    var knock = ginHand({ knocker: 'Ana', gin: false, knocker_dw: 6, defender: 17 }, two);
    steps.push({ title: 'A knock in Gin Rummy', totals: knock.points, lines: [{ who: 'Ana', what: knock.what, points: knock.points.Ana }],
      text: 'In Gin Rummy, Ana [knocks|knock] with 6 points of [deadwood]. Ben lays off what he can on her melds and is left with 17. Ana scores the difference: ' + knock.points.Ana + '.' });
    var under = ginHand({ knocker: 'Ana', gin: false, knocker_dw: 8, defender: 5 }, two);
    steps.push({ title: 'An undercut', totals: under.points, lines: [{ who: 'Ben', what: under.what, points: under.points.Ben }],
      text: 'Another time Ana knocks with 8, but after laying off Ben has only 5. That is an [undercut]: Ben scores the difference and 10 more, ' + under.points.Ben + '.' });
    var gin = ginHand({ knocker: 'Ben', gin: true, knocker_dw: 0, defender: 12 }, two);
    steps.push({ title: 'Gin', totals: gin.points, lines: [{ who: 'Ben', what: gin.what, points: gin.points.Ben }],
      text: 'Ben melds all ten cards: [gin]. Ana cannot lay off, and holds 12 in deadwood. Ben scores 20 and her 12: ' + gin.points.Ben + '.' });
    var five = fiveHand({ down: { Ana: 85, Ben: 40, Cy: 25 }, left: { Ana: 0, Ben: 15, Cy: 32 } }, P);
    steps.push({ title: 'A hand of Rummy 500', totals: five.points,
      lines: P.map(function (p) { return { who: p, what: 'Laid down less held', points: five.points[p] }; }),
      text: 'In Rummy 500 everyone scores. Ana laid down 85 and went out with nothing left. Ben laid down 40 but still held an ace (15): ' + five.points.Ben + '. Cy laid down 25 and held 32: ' + five.points.Cy + '. Scores can go below zero.' });
    return { intro: 'How cards are melded, then how a hand is counted in each kind of Rummy.', steps: steps,
      check: { basic: basic.points.Ana, knock: knock.points.Ana, undercut: under.points.Ben, gin: gin.points.Ben, five: five.points } };
  }

  var GLOSSARY = {
    meld: { word: 'Meld', means: 'Cards laid face up on the table as a set or a run.' },
    set: { word: 'Set', means: 'Three or four cards of the same rank, such as {7H} {7S} {7D}.' },
    run: { word: 'Run', means: 'Three or more cards in order in one suit, such as {3C} {4C} {5C}. In basic and Gin Rummy the ace is low only: A 2 3 is a run, Q K A is not. In Rummy 500 the ace can also be high (Q K A), but a run cannot go round the corner (K A 2).' },
    layoff: { word: 'Lay off', means: 'Add a card to a meld already on the table, such as a {6C} on {3C} {4C} {5C}.' },
    stock: { word: 'Stock', means: 'The face-down pile you draw from.' },
    discard: { word: 'Discard pile', means: 'The face-up pile. Each turn ends by putting one card on it, unless you go out with no card left.' },
    deadwood: { word: 'Deadwood', means: 'In Gin Rummy, the cards in your hand that are not in a meld, counted by their points.' },
    knock: { word: 'Knock', means: 'In Gin Rummy, ending the hand when your deadwood is 10 or less.' },
    gin: { word: 'Gin', means: 'Ending a Gin Rummy hand with every card in a meld: no deadwood at all.' },
    undercut: { word: 'Undercut', means: 'In Gin Rummy, when the other player ends with the same deadwood as the knocker, or less. They score instead.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Rummy is about collecting cards into groups, called [melds|meld]: a [set] of the same rank, or a [run] in one suit.',
        'In basic Rummy, the first player to meld every card goes out and wins the hand, scoring the cards the others still hold. Gin Rummy and Rummy 500 count a little differently: see their pages.',
        'There are many kinds. Card Night has three: basic Rummy, Gin Rummy for two, and Rummy 500. You choose one when you start a game.'
      ] },
      { title: 'What you need', body: [
        'One ordinary deck of 52 cards. Rummy 500 adds the two jokers.',
        'Card points, for counting what is left in a hand:',
        { points: [['Ace', '1. Rummy 500: 15, or 1 when laid down in A 2 3'], ['2 to 9', 'their number'], ['10, jack, queen, king', '10'], ['Joker (Rummy 500)', '15']] },
        'In basic and Gin Rummy the ace is low in a run: A 2 3, never Q K A. In Rummy 500 it can be low or high.'
      ] },
      { title: 'The deal', body: [
        { list: [
          'Basic Rummy: two players get 10 cards each, three or four get 7, five or six get 6.',
          'Gin Rummy: two players, 10 cards each. The winner of each hand deals the next.',
          'Rummy 500: two players get 13 cards each, three or four get 7.'
        ] },
        'Turn the next card face up to start the [discard pile|discard]. The rest, face down, is the [stock].',
        'In basic Rummy and Rummy 500, the deal moves one player to the left each hand.'
      ] },
      { title: 'Your turn', body: [
        'The player to the dealer\'s left goes first; with two players, the one who did not deal. Then turns go to the left.',
        'Every turn has three parts:',
        { list: [
          'Draw one card: the top of the [stock], or the top of the [discard pile|discard].',
          'If you can, lay down one [meld], and [lay off|layoff] any cards you can on melds already on the table. (Some tables allow more than one meld a turn. In Rummy 500 you may lay down as many as you like.)',
          'Discard one card face up. If you took the top discard, you cannot throw that same card back.'
        ] },
        'In basic Rummy you go out when your last card is melded or laid off. You do not need a card left to discard.',
        'Basic Rummy: if the stock runs out, turn the discard pile over, without shuffling, to make a new stock.',
        'Gin Rummy is different: nothing is laid down until someone knocks. See the Gin Rummy page.'
      ] },
      { title: 'Scoring a hand', body: [
        'Basic Rummy: the player who went out scores the points of every card still in the other players\' hands.',
        { tip: 'Some tables double the score if a player goes out in one turn, laying everything down at once. This is called going rummy.' },
        'The first player to reach 100 wins. That is the usual target; agree on another if you like.',
        { tip: 'In the app, tap who went out, then type the points left in each other hand.' }
      ] },
      { title: 'Gin Rummy', body: [
        'Two players, 10 cards each. Melds stay in your hand until the end.',
        'The first turn is special. The player who did not deal may take the face-up card or pass. If they pass, the dealer may take it or pass. If both pass, the player who did not deal draws from the stock, and play goes on as normal.',
        'When the cards not in your melds, your [deadwood], add up to 10 or less, you may [knock]: discard as usual but face down, and lay your hand down. The other player then lays down their melds and may lay off cards on yours.',
        'Knocking with no deadwood at all is [gin]. Against gin, the other player may not lay off any cards.',
        { points: [['Knock: the difference in deadwood', 'to the knocker'], ['[Undercut]: the other player has the same or less', 'the difference + 10 to them'], ['[Gin]: no deadwood at all', '20 + the other\'s deadwood']] },
        'If only two cards are left in the stock and nobody has knocked, the hand is cancelled. Nobody scores, and the same dealer deals again. There is nothing to enter in the app.',
        'First to 100 wins. Then each player adds 20 for every hand they won, and the winner adds 100, or 200 if the other player scored nothing.'
      ] },
      { title: 'Rummy 500', body: [
        'Played with the two jokers, which can stand for any card.',
        'The discard pile is spread out so every card can be seen. You may take the top card as usual. You may also take a card from deep in the discard pile, picking up every card above it too, as long as you meld that card straight away.',
        'You may lay off on anyone\'s melds; the cards still score for you.',
        'A hand ends when someone has no cards left, or when the stock is empty and the next player does not want the discard.',
        'At the end of each hand, everyone scores the points they laid down, less the points still in their hand. A score can go below zero.',
        'When someone reaches 500, the highest score wins. Level at the top: play another hand.'
      ] },
      { title: 'Winning', body: [
        'Basic Rummy and Gin Rummy: first to 100. Rummy 500: once anyone reaches 500, the highest score wins.',
        'Next, see melds, then how a hand is counted in each kind.'
      ] }
    ]
  };

  var logic = { KINDS: KINDS, cardPoints: cardPoints, basicHand: basicHand, ginHand: ginHand, fiveHand: fiveHand, check: check,
    newGame: newGame, score: score, addHand: addHand, undo: undo, progress: progress, exampleSteps: exampleSteps };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null, box = el('div');
    var P = state.players, kind = state.kind;
    function name(p) { return ctx.player(p).name; }
    if (!ui.hand || ui.handFor !== state.hands.length) { ui.hand = { left: {}, down: {} }; ui.handFor = state.hands.length; ui.why = null; }
    var hand = ui.hand;
    function numberBox(label, value, set) {
      var input = el('input', { type: 'number', inputMode: 'numeric', min: '0', value: value === undefined ? '' : String(value), label: label, class: 'pts' });
      input.addEventListener('input', function () { set(input.value === '' ? undefined : Number(input.value)); });
      /* No redraw while typing or on leaving the box: a redraw then could swallow the tap on Add. */
      return input;
    }
    if (over) {
      var lines = result.extra[result.winner].length ? ' (' + result.extra[result.winner].join(', ') + ')' : '';
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: name(result.winner) + ' wins with ' + result.totals[result.winner] + '.' }),
        lines ? el('div', { class: 'small', text: 'Bonuses' + lines + '.' }) : null,
        el('div', { class: 'row' }, [el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })])
      ]));
    }
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores, ' + KINDS[kind].name : KINDS[kind].name + '. Hand ' + (state.hands.length + 1) + '. First to ' + state.target + '.' }));
    P.forEach(function (p) {
      var t = over ? result.totals[p] : result.points[p];
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }),
        el('span', { class: 'player-name', text: name(p) }),
        el('span', { class: 'player-score', text: String(t) }),
        el('span', { class: 'player-left', text: over ? '' : kind === 'gin' && result.boxes[p] ? result.boxes[p] + (result.boxes[p] === 1 ? ' hand won' : ' hands won') : Math.max(0, state.target - t) + ' to go' }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.max(0, Math.min(100, t / state.target * 100)) + '%;background:' + ctx.player(p).color })])
      ]));
    });
    if (result.level) totals.appendChild(el('p', { class: 'small', text: 'Level at the top: play another hand.' }));
    box.appendChild(totals);

    if (!over) {
      var card = el('section', { class: 'card' });
      card.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'At the end of the hand' }),
        el('span', { class: 'small', text: 'Card points: ace ' + (kind === '500' ? '15 (1 when laid down in A 2 3)' : '1') + ', 2 to 9 their number, 10 and picture cards 10' + (kind === '500' ? ', joker 15' : '') + '.' })]));
      if (kind === 'basic') {
        card.appendChild(el('div', { class: 'cap filter-cap', text: 'Who went out?' }));
        var row = el('div', { class: 'row' });
        P.forEach(function (p) { row.appendChild(el('button', { class: 'chip', pressed: hand.out === p, label: 'Went out: ' + name(p), on: function () { hand.out = hand.out === p ? undefined : p; ctx.redraw(); } }, [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })])); });
        card.appendChild(row);
        if (hand.out) {
          card.appendChild(el('div', { class: 'cap filter-cap', text: 'Points left in each other hand' }));
          P.filter(function (p) { return p !== hand.out; }).forEach(function (p) {
            card.appendChild(el('div', { class: 'line' }, [el('span', { text: name(p) }), numberBox('Points left in ' + name(p) + '\'s hand', hand.left[p], function (v) { hand.left[p] = v; })]));
          });
          card.appendChild(el('div', { class: 'row' }, [el('button', { class: 'chip', pressed: !!hand.rummy, text: 'Went rummy: double it', label: name(hand.out) + ' went rummy, all in one turn: double the score', on: function () { hand.rummy = !hand.rummy; ctx.redraw(); } })]));
        }
      } else if (kind === 'gin') {
        card.appendChild(el('div', { class: 'cap filter-cap', text: 'Who ended the hand?' }));
        var grow = el('div', { class: 'row' });
        P.forEach(function (p) { grow.appendChild(el('button', { class: 'chip', pressed: hand.knocker === p, label: 'Knocked or went gin: ' + name(p), on: function () { hand.knocker = hand.knocker === p ? undefined : p; ctx.redraw(); } }, [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })])); });
        card.appendChild(grow);
        card.appendChild(el('div', { class: 'row' }, [
          el('button', { class: 'chip', pressed: !hand.gin, text: 'Knocked', on: function () { hand.gin = false; ctx.redraw(); } }),
          el('button', { class: 'chip', pressed: !!hand.gin, text: 'Went gin', on: function () { hand.gin = true; ctx.redraw(); } })]));
        if (hand.knocker) {
          var other = P[0] === hand.knocker ? P[1] : P[0];
          if (!hand.gin) card.appendChild(el('div', { class: 'line' }, [el('span', { text: name(hand.knocker) + '\'s deadwood (0 to 10)' }), numberBox(name(hand.knocker) + '\'s deadwood', hand.knocker_dw, function (v) { hand.knocker_dw = v; })]));
          card.appendChild(el('div', { class: 'line' }, [el('span', { text: name(other) + '\'s deadwood' + (hand.gin ? '' : ', after laying off') }), numberBox(name(other) + '\'s deadwood', hand.defender, function (v) { hand.defender = v; })]));
        }
      } else {
        card.appendChild(el('div', { class: 'cap filter-cap', text: 'Each player: points laid down, and points still in hand' }));
        P.forEach(function (p) {
          card.appendChild(el('div', { class: 'line five' }, [el('span', { text: name(p) }), el('span', { class: 'row five-boxes' }, [
            el('span', { class: 'small', text: 'down' }), numberBox('Points ' + name(p) + ' laid down', hand.down[p], function (v) { hand.down[p] = v; }),
            el('span', { class: 'small', text: 'held' }), numberBox('Points still in ' + name(p) + '\'s hand', hand.left[p], function (v) { hand.left[p] = v; })])]));
        });
      }
      if (ui.why) card.appendChild(el('p', { class: 'warn', role: 'alert', text: ui.why }));
      card.appendChild(el('button', { class: 'primary wide', text: 'Add this hand', on: function () {
        var c = check(state, hand);
        if (!c.ok) { ui.why = c.why; ctx.redraw(); return; }
        ui.why = null; var next = addHand(state, hand); ui.hand = null; ctx.save(next);
      } }));
      box.appendChild(card);
    }
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Hands so far' }));
    if (!state.hands.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    state.hands.slice().reverse().forEach(function (h, i) {
      var r = handResult(state, h);
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Hand ' + (state.hands.length - i) }),
        el('span', { class: 'small', text: P.map(function (p) { return name(p) + ' ' + r.points[p]; }).join(', ') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [el('button', { text: 'Undo last hand', disabled: !state.hands.length, on: function () { ui.hand = null; ctx.save(undo(state)); } })]));
    box.appendChild(log);
    return box;
  }

  var game = {
    id: 'rummy',
    name: 'Rummy',
    tagline: 'Collect sets and runs, and go out first. Basic, Gin or 500.',
    players: [2, 6],
    playersNote: 'Basic Rummy for two to six, Gin Rummy for two, Rummy 500 for two to four.',
    minutes: '15 to 45',
    difficulty: 'easy to learn',
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: false,
    options: [{ id: 'kind', first: true, label: 'Which rummy?', help: 'Not sure? Start with basic Rummy.', choices: [
      { value: 'basic', label: 'Rummy', help: 'The classic: go out first and score the cards left in everyone else\'s hands. Two to six players.' },
      { value: 'gin', label: 'Gin Rummy', help: 'For two. Knock when your loose cards add up to 10 or less, or go gin with none at all.' },
      { value: '500', label: 'Rummy 500', help: 'Everyone scores what they lay down, less what they hold. Take cards from deep in the discard pile. Two to four players.' }] }],
    nameFor: function (opts) { return KINDS[opts.kind] ? KINDS[opts.kind].name : 'Rummy'; },
    playersFor: function (opts) { return opts.kind === 'gin' ? [2, 2] : opts.kind === '500' ? [2, 4] : [2, 6]; },
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    details: details,
    goodState: function (m) { return Array.isArray(m.hands) && !!KINDS[m.kind] && typeof m.target === 'number'; },
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
