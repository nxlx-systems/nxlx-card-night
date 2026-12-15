/* Hearts for Card Night Scorekeeper.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (Hearts), with Wikipedia as a second source, written in our own words. */
(function (root) {
  'use strict';

  var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];   // the ace is high
  var HEARTS = 13, QUEEN = 13, ALL = 26;

  /* Pass directions by hand: four players go left, right, across, then keep their cards. */
  function passFor(handNo, n) {
    var cycle = n === 4 ? ['left', 'right', 'across', 'none'] : ['left', 'right', 'none'];
    return cycle[(handNo - 1) % cycle.length];
  }
  function passText(dir) {
    return { left: 'Pass three cards to the left', right: 'Pass three cards to the right', across: 'Pass three cards across', none: 'No passing this hand' }[dir];
  }

  /* Who wins a trick: the highest card of the suit that was led. A card is a code such as 10H. */
  function trickWinner(cards) {
    var led = cards[0].slice(-1), best = 0;
    cards.forEach(function (c, i) {
      if (c.slice(-1) === led && RANKS.indexOf(c.slice(0, -1)) > RANKS.indexOf(cards[best].slice(0, -1))) best = i;
    });
    return best;
  }

  /* The points of one hand. `hand` = {hearts: {player: count}, queen: player}. Taking every heart and
     the queen is shooting the moon: 0 for the shooter, and 26 for everyone else (or 26 off the shooter). */
  function handPoints(hand, players, moon) {
    var out = {}, shooter = null;
    players.forEach(function (p) {
      var h = hand.hearts && hand.hearts[p] > 0 ? Math.floor(hand.hearts[p]) : 0;
      out[p] = { total: h + (hand.queen === p ? QUEEN : 0), lines: [] };
      if (h) out[p].lines.push({ what: h === 1 ? '1 heart' : h + ' hearts', points: h });
      if (hand.queen === p) out[p].lines.push({ what: 'The queen of spades', points: QUEEN });
      if (h === HEARTS && hand.queen === p) shooter = p;
    });
    if (shooter) {
      players.forEach(function (p) {
        if (p === shooter) out[p] = moon === 'minus' ? { total: -ALL, lines: [{ what: 'Shot the moon: 26 off', points: -ALL }] } : { total: 0, lines: [{ what: 'Shot the moon', points: 0 }] };
        else out[p] = moon === 'minus' ? { total: 0, lines: [] } : { total: ALL, lines: [{ what: 'Someone else shot the moon', points: ALL }] };
      });
    }
    return { points: out, shooter: shooter };
  }
  function check(hand, players) {
    var sum = players.reduce(function (s, p) { return s + (hand.hearts && hand.hearts[p] > 0 ? Math.floor(hand.hearts[p]) : 0); }, 0);
    if (players.indexOf(hand.queen) < 0) return { ok: false, why: 'Who took the queen of spades?' };
    if (sum !== HEARTS) return { ok: false, why: 'The hearts add up to ' + sum + '. There are 13 in the deck.' };
    return { ok: true };
  }

  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: options.target || 100, moon: options.moon || 'plus', hands: [] };
  }
  /* The game ends at the end of a hand in which someone reached the target. Lowest score wins;
     a tie for lowest means another hand. */
  function score(state) {
    var totals = {}, winner = null;
    state.players.forEach(function (p) { totals[p] = 0; });
    state.hands.forEach(function (h) {
      if (winner !== null) return;
      var pts = handPoints(h, state.players, state.moon).points;
      state.players.forEach(function (p) { totals[p] += pts[p].total; });
      var high = Math.max.apply(null, state.players.map(function (p) { return totals[p]; }));
      if (high >= state.target) {
        var low = Math.min.apply(null, state.players.map(function (p) { return totals[p]; }));
        var lows = state.players.filter(function (p) { return totals[p] === low; });
        if (lows.length === 1) winner = lows[0];
      }
    });
    var hi = Math.max.apply(null, state.players.map(function (p) { return totals[p]; }));
    return { totals: totals, winner: winner, level: winner === null && hi >= state.target };
  }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function addHand(state, hand) {
    if (score(state).winner !== null || !check(hand, state.players).ok) return state;
    var h = { hearts: {}, queen: hand.queen, dealer: state.dealer };
    state.players.forEach(function (p) { h.hearts[p] = hand.hearts && hand.hearts[p] > 0 ? Math.floor(hand.hearts[p]) : 0; });
    return copy(state, { hands: state.hands.concat([h]), dealer: (state.dealer + 1) % state.players.length });
  }
  function undo(state) {
    if (!state.hands.length) return state;
    return copy(state, { hands: state.hands.slice(0, -1), dealer: state.hands[state.hands.length - 1].dealer });
  }
  function progress(state) { return 'Hand ' + (state.hands.length + 1) + ', to ' + state.target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.hands)) return [];
    return detail.hands.map(function (h, i) {
      var r = handPoints(h, detail.players, detail.moon);
      return 'Hand ' + (i + 1) + ': ' + detail.players.map(function (p) { return nameOf(p) + ' ' + r.points[p].total; }).join(', ') + (r.shooter ? ' (' + nameOf(r.shooter) + ' shot the moon)' : '');
    });
  }

  /* ---------- the worked example: a few tricks of one hand, then the count ---------- */
  function exampleSteps() {
    var P = ['Ana', 'Ben', 'Cy', 'Dee'], taken = { Ana: [], Ben: [], Cy: [], Dee: [] }, steps = [];
    var zero = { Ana: 0, Ben: 0, Cy: 0, Dee: 0 };
    steps.push({ title: 'The pass', scored: false, totals: zero,
      text: 'Four players: Ana, Ben, Cy and Dee, seated in that order going left. It is the first hand, so each passes three cards to the left. Ana is glad to pass on her {QS}, with {AH} and {KH}, to Ben.' });
    function trick(title, leader, cards, say) {
      var order = []; for (var i = 0; i < 4; i++) order.push(P[(P.indexOf(leader) + i) % 4]);
      var w = order[trickWinner(cards)];
      taken[w] = taken[w].concat(cards);
      steps.push({ title: title, label: order.join(', ') + ' play:', cards: cards, text: say.replace('%W', w), winner: w, scored: false, totals: zero });
      return w;
    }
    var w1 = trick('The first trick', 'Cy', ['2C', '9C', 'KC', '4C'], 'Cy holds the {2C}, so Cy leads it. Everyone follows with a club. Ana\'s king is highest, so %W takes the trick and leads next.');
    var w2 = trick('Hearts are broken', w1, ['3D', '10D', '7H', 'JD'], 'Ana leads a diamond. Cy has no diamonds, so Cy may play anything, and gets rid of a heart. Dee\'s jack is the highest diamond: %W takes the trick, and the heart with it. Hearts are now [broken|broken].');
    trick('The queen of spades', w2, ['5S', '2S', 'QS', 'AS'], 'Dee leads a spade. Ana plays low. Ben must play a spade, and the {QS} he was passed is his only one, so out it goes. He hopes Cy plays higher. Cy\'s ace wins, so %W takes the queen: 13 points.');
    var hand = { hearts: { Ana: 2, Ben: 6, Cy: 4, Dee: 1 }, queen: 'Cy' };
    var r = handPoints(hand, P, 'plus');
    var lines = []; P.forEach(function (p) { r.points[p].lines.forEach(function (l) { lines.push({ who: p, what: l.what, points: l.points }); }); });
    var totals = {}; P.forEach(function (p) { totals[p] = r.points[p].total; });
    steps.push({ title: 'Counting the hand', lines: lines, totals: totals,
      text: 'After all 13 tricks, each player counts the hearts in the tricks they took, and the queen of spades. Ana took 2 hearts, Ben 6, Cy 4 and the queen, Dee 1. Low is good: Dee is doing best.' });
    var moonHand = { hearts: { Ana: 0, Ben: 0, Cy: 0, Dee: 13 }, queen: 'Dee' };
    var m = handPoints(moonHand, P, 'plus'), mLines = [], mTotals = {};
    P.forEach(function (p) { mTotals[p] = totals[p] + m.points[p].total; m.points[p].lines.forEach(function (l) { mLines.push({ who: p, what: l.what, points: l.points }); }); });
    steps.push({ title: 'Shooting the moon', lines: mLines, totals: mTotals,
      text: 'Next hand, Dee takes every heart and the queen of spades. That is [shooting the moon|moon]: Dee scores nothing, and everyone else scores 26.' });
    return { intro: 'Three tricks from one hand of four-player Hearts, then how the hand is counted, and what shooting the moon does.', steps: steps,
      check: { winners: [w1, w2, steps[3].winner], hand: totals, moon: mTotals, shooter: m.shooter } };
  }

  var GLOSSARY = {
    trick: { word: 'Trick', means: 'One card from each player, played in turn. The highest card of the suit that was led wins it.' },
    lead: { word: 'Lead', means: 'To play the first card of a trick. Whoever wins a trick leads the next one.' },
    follow: { word: 'Follow suit', means: 'Play a card of the same suit as the first card of the trick. You must if you can.' },
    broken: { word: 'Hearts broken', means: 'Hearts cannot be led until someone has played a heart on a trick of another suit, unless the leader holds nothing but hearts.' },
    queen: { word: 'The queen of spades', means: 'The most dangerous card: whoever takes it scores 13 points.' },
    moon: { word: 'Shooting the moon', means: 'Taking every heart and the queen of spades in one hand. The shooter scores nothing and everyone else scores 26. Some tables take 26 off the shooter instead.' },
    pass: { word: 'The pass', means: 'Three cards each player gives away before a hand. The direction changes every hand.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Hearts is a game for four players, each for themselves. You want to score as few points as possible.',
        'Each heart you take is 1 point. [The queen of spades|queen] is 13. Points come in [tricks|trick], so the art is to avoid winning the wrong ones.',
        'When a hand ends with someone on 100 points or more, the game is over and the lowest score wins.',
        { tip: 'Three or five can play too. The changes are on the next pages.' }
      ] },
      { title: 'What you need', body: [
        'One ordinary deck of 52 cards, with no jokers.',
        'In each suit the ace is highest, then king, queen, jack, 10 and so on down to 2. There is no trump suit.',
        { list: [
          'Four players: all 52 cards, 13 each.',
          'Three players: take out the {2D}, and deal 17 each.',
          'Five players: take out the {2C} and {2D}, and deal 10 each.'
        ] }
      ] },
      { title: 'The deal and the pass', body: [
        'Deal all the cards, one at a time. The deal moves one player to the left each hand.',
        'Before playing, everyone chooses three cards and passes them face down. Put yours down before you pick up the ones passed to you. This is [the pass|pass]:',
        { list: [
          'Four players: first hand to the left, then to the right, then across the table, then no passing. Then start again.',
          'Three or five players: left, right, then no passing.'
        ] },
        { tip: 'Pass the cards you least want: high hearts, and the queen, king or ace of spades.' }
      ] },
      { title: 'Your turn', body: [
        'The player with the {2C} [leads|lead] it to start the first [trick]. With five players the {2C} is out, so the {3C} starts.',
        'Going left, everyone plays one card. You must [follow suit|follow] if you can. If you cannot, play any card you like: this is your chance to get rid of a heart or the queen of spades.',
        'The highest card of the suit that was led wins the trick. The winner takes it, face down, and leads the next one.',
        'You may not lead a heart until [hearts are broken|broken], unless you hold nothing but hearts.',
        { tip: 'Many tables, and most computer versions, add a rule: no hearts and no queen of spades on the first trick. Agree on it before you start. The app scores the same either way.' }
      ] },
      { title: 'Scoring a hand', body: [
        'When all the cards have been played, everyone counts what is in the tricks they took:',
        { points: [['Each heart', '1'], ['The queen of spades', '13']] },
        'That makes 26 points in every hand.',
        'If one player takes all 13 hearts and the queen, they have [shot the moon|moon]. They score nothing, and every other player scores 26. Some tables take 26 off the shooter instead; you choose when you start a game.',
        { tip: 'In the app, count each player\'s hearts and tap who took the queen. It spots a moon shot by itself.' }
      ] },
      { title: 'Winning', body: [
        'Points add up from hand to hand.',
        'At the end of a hand in which someone reaches 100, the game is over. The player with the lowest score wins.',
        'If two players tie for the lowest score, play another hand.',
        'Next, follow three tricks of a hand, and see how a hand is counted.'
      ] }
    ]
  };

  var logic = { RANKS: RANKS, passFor: passFor, trickWinner: trickWinner, handPoints: handPoints, check: check,
    newGame: newGame, score: score, addHand: addHand, undo: undo, progress: progress, exampleSteps: exampleSteps };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null;
    var n = state.players.length, handNo = state.hands.length + 1, box = el('div');
    function name(p) { return ctx.player(p).name; }
    /* Answers belong to one hand. If the game moved on (an undo, another window), they start fresh. */
    if (!ui.hand || ui.handFor !== state.hands.length) { ui.hand = { hearts: {} }; ui.handFor = state.hands.length; }
    var hand = ui.hand;

    if (over) {
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: name(result.winner) + ' wins with ' + result.totals[result.winner] + ', the lowest score.' }),
        el('div', { class: 'row' }, [
          el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })
        ])
      ]));
    }
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + handNo + '. Lowest wins when someone reaches ' + state.target + '.' }));
    var low = Math.min.apply(null, state.players.map(function (p) { return result.totals[p]; }));
    state.players.forEach(function (p) {
      var t = result.totals[p];
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }),
        el('span', { class: 'player-name' }, [el('span', { text: name(p) }), state.hands.length && t === low ? el('span', { class: 'tag', text: 'Lowest' }) : null]),
        el('span', { class: 'player-score', text: String(t) }),
        el('span', { class: 'player-left', text: over ? '' : t >= state.target ? 'Past ' + state.target : '' }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.max(0, Math.min(100, t / state.target * 100)) + '%;background:' + ctx.player(p).color })])
      ]));
    });
    if (result.level) totals.appendChild(el('p', { class: 'small', text: 'Tied for the lowest score: play another hand.' }));
    box.appendChild(totals);

    if (!over) {
      var card = el('section', { class: 'card' });
      card.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: passText(passFor(handNo, n)) }),
        el('span', { class: 'small', text: 'Then play the hand at the table. When all the cards are played, count each player\'s hearts here.' })]));
      card.appendChild(el('div', { class: 'cap filter-cap', text: 'Hearts taken' }));
      var sum = state.players.reduce(function (t, p) { return t + (hand.hearts[p] || 0); }, 0);
      state.players.forEach(function (p) {
        var h = hand.hearts[p] || 0;
        card.appendChild(el('div', { class: 'line' }, [el('span', { text: name(p) }), el('span', { class: 'row stepper' }, [
          el('button', { text: '−', label: 'One fewer heart for ' + name(p), disabled: h === 0, on: function () { hand.hearts[p] = Math.max(0, h - 1); ctx.redraw(); } }),
          el('span', { class: 'num', text: String(h) }),
          el('button', { text: '+', label: 'One more heart for ' + name(p), disabled: h >= 13 || sum >= 13, on: function () { hand.hearts[p] = Math.min(13, h + 1); ctx.redraw(); } })
        ])]));
      });
      card.appendChild(el('p', { class: 'small', text: sum + ' of 13 hearts counted.' }));
      card.appendChild(el('div', { class: 'cap filter-cap', text: 'The queen of spades' }));
      card.appendChild(ctx.rich ? ctx.rich('Who took the {QS}? It is worth 13.') : el('p', { class: 'small', text: 'Who took the queen of spades? It is worth 13.' }));
      var row = el('div', { class: 'row' });
      state.players.forEach(function (p) {
        row.appendChild(el('button', { class: 'chip', pressed: hand.queen === p, label: 'Queen of spades: ' + name(p), on: function () { hand.queen = hand.queen === p ? undefined : p; ctx.redraw(); } },
          [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })]));
      });
      card.appendChild(row);
      var c = check(hand, state.players);
      if (c.ok) {
        var r = handPoints(hand, state.players, state.moon);
        card.appendChild(el('div', { class: 'cap filter-cap', text: 'This hand' }));
        if (r.shooter) card.appendChild(el('p', { class: 'flash-inline', role: 'status', text: name(r.shooter) + ' shot the moon!' }));
        var ul = el('ul', { class: 'plain' });
        state.players.forEach(function (p) {
          ul.appendChild(el('li', { class: 'line' }, [el('span', { text: name(p) + (r.points[p].lines.length ? ': ' + r.points[p].lines.map(function (l) { return l.what.toLowerCase(); }).join(', ') : ': nothing') }),
            el('span', { class: 'num', text: (r.points[p].total > 0 ? '+' : '') + r.points[p].total })]));
        });
        card.appendChild(ul);
      } else card.appendChild(el('p', { class: 'small', text: c.why }));
      card.appendChild(el('button', { class: 'primary wide', disabled: !c.ok, text: 'Add this hand', on: function () { var next = addHand(state, hand); ui.hand = null; ctx.save(next); } }));
      box.appendChild(card);
    }
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Hands so far' }));
    if (!state.hands.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    state.hands.slice().reverse().forEach(function (h, i) {
      var r = handPoints(h, state.players, state.moon);
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Hand ' + (state.hands.length - i) + (r.shooter ? ', moon' : '') }),
        el('span', { class: 'small', text: state.players.map(function (p) { return name(p) + ' ' + r.points[p].total; }).join(', ') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [el('button', { text: 'Undo last hand', disabled: !state.hands.length, on: function () { ui.hand = null; ctx.save(undo(state)); } })]));
    box.appendChild(log);
    return box;
  }

  var game = {
    id: 'hearts',
    name: 'Hearts',
    tagline: 'Dodge the hearts and the queen of spades. Lowest score wins.',
    players: [3, 5],
    playersNote: 'Best with four. Three or five can play with a card or two taken out.',
    minutes: '30 to 45',
    difficulty: 'easy to learn',
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: false,
    options: [
      { id: 'target', label: 'The game ends at', help: '100 is usual. 50 makes a shorter game.', choices: [{ value: 100, label: '100 points' }, { value: 50, label: '50 points' }] },
      { id: 'moon', label: 'Shooting the moon', help: 'What happens when one player takes every heart and the queen of spades.', choices: [{ value: 'plus', label: 'Everyone else gets 26' }, { value: 'minus', label: 'The shooter takes off 26' }] }
    ],
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    details: details,
    goodState: function (m) { return Array.isArray(m.hands) && typeof m.target === 'number'; },
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
