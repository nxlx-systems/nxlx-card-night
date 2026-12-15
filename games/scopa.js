/* Scopa for Card Night Scorekeeper.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (Scopa) and Wikipedia, written in our own words. */
(function (root) {
  'use strict';

  var TARGET = 11;
  /* Card values for capturing, with a normal deck once the 8s, 9s and 10s are out. */
  var RANKS = ['A', '2', '3', '4', '5', '6', '7', 'J', 'Q', 'K'];
  var SUITS = ['Diamonds', 'Hearts', 'Spades', 'Clubs'];          // diamonds stand for coins
  var SUIT_MARKS = ['♦︎', '♥︎', '♠︎', '♣︎'];
  /* The primiera value of each rank. Jack, queen and king are all 10. */
  var PRIME = { '7': 21, '6': 18, 'A': 16, '5': 15, '4': 14, '3': 13, '2': 12, 'J': 10, 'Q': 10, 'K': 10 };
  var PRIME_CHOICES = ['7', '6', 'A', '5', '4', '3', '2', 'J'];   // J stands for any picture card here

  function value(rank) { return RANKS.indexOf(rank) + 1; }        // A 1 ... 7 7, J 8, Q 9, K 10

  /* What a played card may take from the table. One matching card must be taken before any group
     that adds up; with several matching cards, the player picks one. */
  function captures(rank, table) {
    var want = value(rank), singles = [], groups = [];
    table.forEach(function (r, i) { if (value(r) === want) singles.push([i]); });
    if (singles.length) return singles;
    var n = table.length, mask;
    for (mask = 1; mask < (1 << n); mask++) {
      var pick = [], sum = 0, i;
      for (i = 0; i < n; i++) if (mask & (1 << i)) { pick.push(i); sum += value(table[i]); }
      if (pick.length > 1 && sum === want) groups.push(pick);
    }
    return groups;
  }

  /* The primiera of one pile: the best card of each suit, added up. A missing suit means no primiera. */
  function primiera(best) {
    if (!Array.isArray(best) || best.length !== 4 || best.some(function (r) { return !PRIME[r]; })) return null;
    return best.reduce(function (s, r) { return s + PRIME[r]; }, 0);
  }

  /* The points of one round. A tie in a category gives that point to nobody. */
  var CATEGORIES = [
    { id: 'cards', name: 'Most cards', canTie: true },
    { id: 'coins', name: 'Most coins (diamonds)', canTie: true },
    { id: 'settebello', name: 'The settebello (7 of diamonds)', canTie: false },
    { id: 'primiera', name: 'The primiera', canTie: true }
  ];
  function roundPoints(round, players) {
    var out = {};
    players.forEach(function (p) { out[p] = { total: 0, lines: [] }; });
    CATEGORIES.forEach(function (c) {
      var who = round[c.id];
      if (who && out[who]) { out[who].total += 1; out[who].lines.push({ what: c.name, points: 1 }); }
    });
    players.forEach(function (p) {
      var n = round.scopas && round.scopas[p] > 0 ? Math.floor(round.scopas[p]) : 0;
      if (n) { out[p].total += n; out[p].lines.push({ what: n === 1 ? 'A scopa' : n + ' scopas', points: n }); }
    });
    return out;
  }
  function complete(round) {
    return CATEGORIES.every(function (c) { return round[c.id] !== undefined && (round[c.id] !== 'tie' || c.canTie); });
  }

  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: options.target || TARGET, rounds: [] };
  }
  /* Scores are added at the end of each round. Once someone has reached the target and is ahead of
     everyone, they win. Level at the top: play another round. */
  function score(state) {
    var totals = {}, winner = null;
    state.players.forEach(function (p) { totals[p] = 0; });
    state.rounds.forEach(function (r) {
      if (winner !== null) return;
      var pts = roundPoints(r, state.players);
      state.players.forEach(function (p) { totals[p] += pts[p].total; });
      var best = Math.max.apply(null, state.players.map(function (p) { return totals[p]; }));
      var top = state.players.filter(function (p) { return totals[p] === best; });
      if (best >= state.target && top.length === 1) winner = top[0];
    });
    var high = Math.max.apply(null, state.players.map(function (p) { return totals[p]; }));
    var level = winner === null && high >= state.target;
    return { totals: totals, winner: winner, level: level };
  }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function addRound(state, round) {
    if (score(state).winner !== null || !complete(round)) return state;
    var r = { cards: round.cards, coins: round.coins, settebello: round.settebello, primiera: round.primiera, scopas: {}, dealer: state.dealer };
    state.players.forEach(function (p) { r.scopas[p] = round.scopas && round.scopas[p] > 0 ? Math.floor(round.scopas[p]) : 0; });
    return copy(state, { rounds: state.rounds.concat([r]), dealer: nextDealer(state.dealer, state.players.length) });
  }
  function undo(state) {
    if (!state.rounds.length) return state;
    var last = state.rounds[state.rounds.length - 1];
    return copy(state, { rounds: state.rounds.slice(0, -1), dealer: last.dealer });
  }
  /* Seats are tapped going left around the table. Scopa deals to the right, so the deal moves one seat back. */
  function nextDealer(dealer, n) { return (dealer + n - 1) % n; }
  function setDealer(state, index) { return copy(state, { dealer: index }); }
  function progress(state) { return 'Round ' + (state.rounds.length + 1) + ', first to ' + state.target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.rounds)) return [];
    return detail.rounds.map(function (r, i) {
      var pts = roundPoints(r, detail.players);
      return 'Round ' + (i + 1) + ': ' + detail.players.map(function (p) { return nameOf(p) + ' ' + pts[p].total; }).join(', ');
    });
  }

  /* ---------- the worked example: the first deal of a round, then how the round ended ---------- */
  function exampleSteps() {
    var steps = [], table = ['3C', '5H', '6S', 'KD'];
    var piles = { Max: 0, Lia: 0 }, sweeps = { Max: 0, Lia: 0 };
    var r = function (code) { return code.slice(0, -1); };
    function snap(s) { s.totals = { Max: 0, Lia: 0 }; s.scored = false; steps.push(s); }
    snap({ title: 'The deal', label: 'On the table:', cards: table.slice(),
      text: 'Lia deals. Max holds {JS} {KC} {7D}, Lia holds {KH} {4D} {5C}, and four cards go face up on the table. Max sits on Lia\'s right, so he plays first.' });
    function play(who, card, say) {
      var opts = captures(r(card), table.map(r)), took = [];
      if (opts.length) {
        took = opts[0].map(function (i) { return table[i]; });
        table = table.filter(function (c, i) { return opts[0].indexOf(i) < 0; });
        piles[who] += took.length + 1;
        if (!table.length) sweeps[who]++;
      } else table.push(card);
      snap({ title: who + ' plays ' + ({ J: 'a jack', K: 'a king', A: 'an ace' }[r(card)] || 'a ' + r(card)), label: 'Now on the table:', cards: table.slice(), text: say, took: took });
    }
    play('Max', 'JS', 'A jack is worth 8. No 8 is on the table, but {3C} and {5H} add up to 8, so Max takes both, with his jack, into his pile.');
    play('Lia', '4D', 'Lia could take {KD} with her {KH}, but any card may be played. She plays {4D}: nothing on the table is a 4, and no cards add up to 4, so it stays on the table.');
    play('Max', 'KC', 'A king is worth 10. {6S} and {4D} add up to 10, but {KD} matches his king exactly, and a matching card must be taken instead of a group. Max takes {KD}.');
    play('Lia', 'KH', 'Lia\'s king takes {6S} and {4D}, which add up to 10. The table is now empty: a [scopa], worth 1 point.');
    play('Max', '7D', 'Nothing to take, so Max has to leave his {7D} on the table. That hurts: it is the [settebello], and Lia may take it.');
    play('Lia', '5C', 'Lia cannot take the 7 with a 5. Her {5C} stays. Both hands are empty, so Lia deals three more cards each, and none to the table.');
    snap({ title: 'The end of the round', scored: false,
      text: 'Five more deals later, the deck is used up. Max made the last capture, so he takes the cards still on the table. Lia had taken the settebello, and later in the round Max swept the table once too.' });
    var round = { cards: 'Max', coins: 'tie', settebello: 'Lia', primiera: 'Lia', scopas: { Max: 1, Lia: 1 } };
    var maxBest = ['6', '7', '7', 'A'], liaBest = ['7', '6', '6', '7'];
    var pts = roundPoints(round, ['Max', 'Lia']);
    var lines = [];
    ['Max', 'Lia'].forEach(function (p) { pts[p].lines.forEach(function (l) { lines.push({ who: p, what: l.what, points: l.points }); }); });
    steps.push({ title: 'Counting the round', lines: lines, totals: { Max: pts.Max.total, Lia: pts.Lia.total },
      text: 'Max has 22 cards and Lia 18, so Max takes most cards. They have 5 diamonds each: a tie, so nobody gets that point. Lia has the settebello. For the [primiera], each picks their best card in each suit: Max {6D} {7H} {7S} {AC} is ' + primiera(maxBest) + ', Lia {7D} {6H} {6S} {7C} is ' + primiera(liaBest) + ', so Lia wins it. Each scopa scores 1.' });
    steps[steps.length - 1].text += ' After one round it is Max ' + pts.Max.total + ', Lia ' + pts.Lia.total + '. Max deals the next round.';
    return { intro: 'The first deal of a round between Max and Lia, then how the round ended and how it is counted. A normal deck is used, with the 8s, 9s and 10s taken out.', steps: steps,
      check: { piles: piles, sweeps: sweeps, maxPrime: primiera(maxBest), liaPrime: primiera(liaBest), round: round } };
  }

  var GLOSSARY = {
    capture: { word: 'Capture', means: 'Taking cards from the table with the card you play: one card of the same value, or several that add up to it.' },
    pile: { word: 'Your pile', means: 'The cards you have captured, kept face down in front of you until the round is counted.' },
    scopa: { word: 'Scopa', means: 'Taking every card on the table in one go, a sweep. Worth 1 point, except on the very last play of the round.' },
    coins: { word: 'Coins', means: 'One of the four Italian suits. With a normal deck, diamonds stand for coins.' },
    settebello: { word: 'Settebello', means: 'The seven of coins, {7D} with a normal deck. Whoever captures it scores 1 point.' },
    primiera: { word: 'Primiera', means: 'A point for the best set of four cards, one of each suit, from your pile. 7s are best, then 6s, then aces.' },
    dealer: { word: 'Dealer', means: 'The player who shares out the cards this round. The deal passes to the right after each round.' },
    round: { word: 'Round', means: 'One whole use of the deck, from the first deal to the last card. Points are added at the end of each round.' },
    value: { word: 'Card values', means: 'Ace 1, 2 to 7 their number, jack 8, queen 9, king 10.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Scopa is an Italian game for two or three players. You take cards from the table, called a [capture], by matching the card you play or by adding up to it.',
        'Points are counted at the end of each [round], for the cards you took. The first player to reach 11 wins.',
        { tip: 'Most turns take a few seconds: look at the table, see what your cards can take.' }
      ] },
      { title: 'What you need', body: [
        'An Italian deck of 40 cards, or a normal deck with the 8s, 9s, 10s and jokers taken out. That leaves 40 cards.',
        'Each card has a value:',
        { points: [['Ace', '1'], ['2 to 7', 'their number'], ['Jack', '8'], ['Queen', '9'], ['King', '10']] },
        { tip: 'Some families swap these: queen 8, jack 9. Agree before you start; the app does not need to know.' },
        'With a normal deck, diamonds stand for [coins], the suit that matters most. The {7D} is the [settebello], the most wanted card in the game.'
      ] },
      { title: 'The deal', body: [
        'The [dealer] gives three cards to each player, then lays four cards face up on the table. If three or four of those are kings, shuffle and deal again.',
        'Play goes to the right, so the player on the dealer\'s right goes first.',
        'When everyone has played their three cards, the dealer gives three more to each player, and none to the table. This goes on until the deck is used up: six deals with two players, four with three.',
        'After each round, the deal passes to the right.'
      ] },
      { title: 'Your turn', body: [
        'Play one card from your hand, face up. You may play any card you hold, even one that takes nothing.',
        { list: [
          'If a card on the table has the same value, take it. If several do, pick one.',
          'If none has the same value, but two or more cards add up to yours, take that group. If more than one group adds up, pick one. A 7 could take {3H} and {4S}.',
          'If one card matches, you must take that card, not a group that adds up. A king takes a king, not a 6 and a 4.',
          'If your card can capture, it must. If it cannot, it stays on the table.'
        ] },
        'Put your card and the cards it took face down in [your pile|pile].',
        'If you take every card on the table, that is a [scopa]: 1 point. Turn one card face up in your pile to remember it. Clearing the table on the very last play of the round does not count.',
        { tip: 'Try not to leave the table adding up to 10 or less after your turn: the next player may sweep it.' }
      ] },
      { title: 'Scoring a round', body: [
        'When the last card has been played, the player who made the last capture takes whatever is left on the table. That is not a scopa.',
        'Then everyone counts their pile:',
        { points: [['Most cards', '1'], ['Most [coins]', '1'], ['The [settebello]', '1'], ['The [primiera]', '1'], ['Each [scopa]', '1']] },
        'If players tie in a category, nobody gets that point.',
        'For the primiera, pick your best card in each of the four suits and add up their primiera values. The highest total wins. Without a card in every suit, you cannot win it.',
        { points: [['7', '21'], ['6', '18'], ['Ace', '16'], ['5', '15'], ['4', '14'], ['3', '13'], ['2', '12'], ['Jack, queen or king', '10']] },
        { tip: 'You do not need to add it up: in the app, tap each player\'s best cards and it works out the primiera.' }
      ] },
      { title: 'Winning', body: [
        'Scores are added up at the end of each round. The first player to reach 11 wins.',
        'If two players reach 11 or more in the same round, the higher score wins. If they are level, play another round.',
        'Some tables play to 21 for a longer game.',
        'Next, follow the first deal of a round, and see how a round is counted.'
      ] }
    ]
  };

  var logic = {
    TARGET: TARGET, RANKS: RANKS, PRIME: PRIME, CATEGORIES: CATEGORIES,
    value: value, captures: captures, primiera: primiera, roundPoints: roundPoints, complete: complete,
    newGame: newGame, score: score, addRound: addRound, nextDealer: nextDealer, undo: undo, setDealer: setDealer, progress: progress, exampleSteps: exampleSteps
  };

  /* ---------- the score screen ---------- */
  var HELP = {
    cards: 'Count the cards in each pile. With two players, 21 or more wins it, and 20 each is a tie.',
    coins: 'Count the diamonds in each pile. With two players, 6 or more wins it, and 5 each is a tie.',
    cards3: 'Count the cards in each pile. Most cards wins it. If the top two have the same, nobody gets it.',
    coins3: 'Count the diamonds in each pile. Most diamonds wins it. If the top two have the same, nobody gets it.',
    settebello: 'Who has the {7D}?',
    primiera: 'Each player\'s best card in each suit, added up. Not sure? Work it out below.'
  };
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null;
    var box = el('div');
    function name(p) { return ctx.player(p).name; }
    /* Answers belong to one round. If the game moved on (an undo, another window), they start fresh. */
    if (!ui.round || ui.roundFor !== state.rounds.length) { ui.round = { scopas: {} }; ui.best = null; ui.roundFor = state.rounds.length; }
    var round = ui.round;

    if (over) {
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: name(result.winner) + ' wins, ' + result.totals[result.winner] + ' to ' +
          state.players.filter(function (p) { return p !== result.winner; }).map(function (p) { return result.totals[p]; }).join(' and ') + '.' }),
        el('div', { class: 'row' }, [
          el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })
        ])
      ]));
    }

    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Round ' + (state.rounds.length + 1) + '. First to ' + state.target + '.' }));
    state.players.forEach(function (p, i) {
      var t = result.totals[p];
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }),
        el('span', { class: 'player-name' }, [el('span', { text: name(p) }), i === state.dealer && !over ? el('span', { class: 'tag', text: 'Dealer' }) : null]),
        el('span', { class: 'player-score', text: String(t) }),
        el('span', { class: 'player-left', text: over ? '' : Math.max(0, state.target - t) + ' to go' }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.min(100, t / state.target * 100) + '%;background:' + ctx.player(p).color })])
      ]));
    });
    if (result.level) totals.appendChild(el('p', { class: 'small', text: 'Level at the top: play another round.' }));
    box.appendChild(totals);

    if (!over) {
      var card = el('section', { class: 'card' });
      card.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'At the end of the round' }),
        el('span', { class: 'small', text: 'Play the round at the table. When the last card is played, the last player to capture takes what is left. Then answer these.' })]));
      CATEGORIES.forEach(function (c) {
        card.appendChild(el('div', { class: 'cap filter-cap', text: c.name }));
        var help = state.players.length > 2 && HELP[c.id + '3'] ? HELP[c.id + '3'] : HELP[c.id];
        card.appendChild(ctx.rich ? ctx.rich(help) : el('p', { class: 'small', text: help }));
        var row = el('div', { class: 'row' });
        state.players.concat(c.canTie ? ['tie'] : []).forEach(function (p) {
          row.appendChild(el('button', { class: 'chip', pressed: round[c.id] === p, label: c.name + ': ' + (p === 'tie' ? 'a tie, nobody' : name(p)),
            on: function () { round[c.id] = round[c.id] === p ? undefined : p; ctx.redraw(); } },
            p === 'tie' ? [el('span', { text: 'Tie' })] : [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })]));
        });
        card.appendChild(row);
        if (c.id === 'primiera') card.appendChild(primieraHelper());
      });
      card.appendChild(el('div', { class: 'cap filter-cap', text: 'Scopas' }));
      card.appendChild(el('p', { class: 'small', text: 'How many times did each player sweep the table clear? (Not on the last play.)' }));
      state.players.forEach(function (p) {
        var n = round.scopas[p] || 0;
        card.appendChild(el('div', { class: 'line' }, [el('span', { text: name(p) }), el('span', { class: 'row stepper' }, [
          el('button', { text: '−', label: 'One fewer scopa for ' + name(p), disabled: n === 0, on: function () { round.scopas[p] = Math.max(0, n - 1); ctx.redraw(); } }),
          el('span', { class: 'num', text: String(n) }),
          el('button', { text: '+', label: 'One more scopa for ' + name(p), on: function () { round.scopas[p] = n + 1; ctx.redraw(); } })
        ])]));
      });
      var ready = complete(round);
      if (ready) {
        var pts = roundPoints(round, state.players);
        card.appendChild(el('div', { class: 'cap filter-cap', text: 'This round' }));
        var ul = el('ul', { class: 'plain' });
        state.players.forEach(function (p) {
          ul.appendChild(el('li', { class: 'line' }, [el('span', { text: name(p) + (pts[p].lines.length ? ': ' + pts[p].lines.map(function (l) { return l.what.toLowerCase(); }).join(', ') : ': nothing this round') }), el('span', { class: 'num', text: '+' + pts[p].total })]));
        });
        card.appendChild(ul);
      } else card.appendChild(el('p', { class: 'small', text: 'Answer the four questions to add the round.' }));
      card.appendChild(el('button', { class: 'primary wide', disabled: !ready, text: 'Add this round', on: function () {
        var next = addRound(state, round); ui.round = null; ui.best = null; ctx.save(next);
      } }));
      box.appendChild(card);
    }

    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Rounds so far' }));
    if (!state.rounds.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    state.rounds.slice().reverse().forEach(function (r, i) {
      var pts = roundPoints(r, state.players);
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Round ' + (state.rounds.length - i) }),
        el('span', { class: 'small', text: state.players.map(function (p) { return name(p) + ' +' + pts[p].total; }).join(', ') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [
      el('button', { text: 'Undo last round', disabled: !state.rounds.length, on: function () { ui.round = null; ui.best = null; ctx.save(undo(state)); } }),
      over ? null : el('button', { class: 'once', text: 'Change dealer', on: function () { ctx.save(setDealer(state, nextDealer(state.dealer, state.players.length))); } })
    ]));
    box.appendChild(log);
    return box;

    /* Tap each player's best card in each suit; the app adds up the primiera. */
    function primieraHelper() {
      var d = el('details', { open: !!ui.helper }, [el('summary', { text: 'Work out the primiera' })]);
      d.addEventListener('toggle', function () { ui.helper = d.open; });
      ui.best = ui.best || {};
      var totalsNow = {};
      state.players.forEach(function (p) {
        var best = ui.best[p] = ui.best[p] || [null, null, null, null];
        d.appendChild(el('div', { class: 'cap filter-cap', text: name(p) + '\'s best card in each suit' }));
        SUITS.forEach(function (s, si) {
          var row = el('div', { class: 'row prime-row' }, [el('span', { class: 'prime-suit' + (si < 2 ? ' red' : ''), text: SUIT_MARKS[si] + ' ' + s })]);
          PRIME_CHOICES.concat(['none']).forEach(function (rk) {
            var label = rk === 'J' ? 'J Q K' : rk === 'none' ? 'None' : rk;
            row.appendChild(el('button', { class: 'chip small-chip', pressed: best[si] === rk, label: name(p) + ', ' + s + ': ' + (rk === 'none' ? 'no card' : label),
              text: label, on: function () { best[si] = best[si] === rk ? null : rk; if (ui.fromHelper) { round.primiera = undefined; ui.fromHelper = false; } ctx.redraw(); } }));
          });
          d.appendChild(row);
        });
        var known = best.every(function (r) { return r; });
        totalsNow[p] = known ? primiera(best) : undefined;
        d.appendChild(el('p', { class: 'small', text: !known ? 'Tap a card, or None, for each suit.' : totalsNow[p] === null ? 'No card in one suit, so ' + name(p) + ' cannot win the primiera.' : name(p) + '\'s primiera: ' + totalsNow[p] }));
      });
      var allKnown = state.players.every(function (p) { return totalsNow[p] !== undefined; });
      if (allKnown) {
        var vals = state.players.map(function (p) { return totalsNow[p] === null ? -1 : totalsNow[p]; });
        var hi = Math.max.apply(null, vals), tops = state.players.filter(function (p, i) { return vals[i] === hi && hi >= 0; });
        var winner = tops.length === 1 ? tops[0] : 'tie';
        var nobody = hi < 0;
        d.appendChild(el('button', { class: 'wide', text: nobody ? 'Use this: nobody has all four suits, nobody gets it' : winner === 'tie' ? 'Use this: a tie, nobody gets it' : 'Use this: ' + name(winner) + ' wins the primiera',
          on: function () { round.primiera = winner; ui.fromHelper = true; ctx.redraw(); } }));
      }
      return d;
    }
  }

  var game = {
    id: 'scopa',
    name: 'Scopa',
    tagline: 'Capture cards by matching or adding up. First to 11.',
    players: [2, 3],
    playersNote: 'Two or three players, each for themselves. Four players in two teams comes later.',
    minutes: '20 to 30',
    difficulty: 'quick to learn',
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a round', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: true,
    options: [{ id: 'target', label: 'Play to', help: '11 is usual. 21 makes a longer game.', choices: [{ value: 11, label: '11 points' }, { value: 21, label: '21 points' }] }],
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    details: details,
    nextDealer: nextDealer,
    goodState: function (m) { return Array.isArray(m.rounds) && typeof m.target === 'number'; },
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
