/* Spades for Card Night Scorekeeper: four players in two partnerships.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (basic Spades for four), with Wikipedia as a second source, in our own words. */
(function (root) {
  'use strict';

  var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var NIL = 100, BLIND = 200, BAG_LIMIT = 10, BAG_COST = 100;

  /* Seats are tapped going left, so partners are seats 1 and 3, and 2 and 4. */
  function teams(players) { return [[players[0], players[2]], [players[1], players[3]]]; }

  /* Who wins a trick: the highest spade, or if no spade was played, the highest card of the suit led. */
  function trickWinner(cards) {
    var led = cards[0].slice(-1), best = 0;
    function beats(a, b) {
      var sa = a.slice(-1), sb = b.slice(-1);
      if (sa === sb) return RANKS.indexOf(a.slice(0, -1)) > RANKS.indexOf(b.slice(0, -1));
      return sa === 'S' || (sb !== 'S' && sa === led && sb !== led);
    }
    cards.forEach(function (c, i) { if (i && beats(c, cards[best])) best = i; });
    return best;
  }

  /* One team's result for one hand. bid 0 means nil. A nil bidder's tricks never count toward the
     partner's bid, but they are overtricks (bags) all the same, worth 1 point each like any bag. */
  function teamHand(pair, hand) {
    var lines = [], points = 0, bags = 0, contract = 0, made = 0;
    pair.forEach(function (p) {
      var bid = hand.bids[p], got = hand.tricks[p] || 0;
      if (bid === 0) {
        var worth = hand.blind && hand.blind[p] ? BLIND : NIL, kind = hand.blind && hand.blind[p] ? 'Blind nil' : 'Nil';
        if (got === 0) { points += worth; lines.push({ who: p, what: kind + ' made', points: worth }); }
        else {
          /* Hands added since the bag rule (C26) carry nilBags: their failed-nil tricks score 1 each. Older hands keep the score they were played under. */
          var gain = hand.nilBags ? got : 0;
          points += gain - worth; bags += got; lines.push({ who: p, what: kind + ' failed: took ' + got + ', so ' + got + (got === 1 ? ' bag' : ' bags'), points: gain - worth });
        }
      } else { contract += bid; made += got; }
    });
    if (contract > 0) {
      if (made >= contract) {
        var over = made - contract;
        points += contract * 10 + over; bags += over;
        lines.push({ what: 'Bid ' + contract + ', took ' + made + (over ? ': ' + over + (over === 1 ? ' bag' : ' bags') : ''), points: contract * 10 + over });
      } else {
        points -= contract * 10;
        lines.push({ what: 'Bid ' + contract + ', took only ' + made, points: -contract * 10 });
      }
    }
    return { points: points, bags: bags, lines: lines };
  }
  function check(hand, players) {
    var bidsIn = players.every(function (p) { return hand.bids && hand.bids[p] >= 0 && hand.bids[p] <= 13; });
    if (!bidsIn) return { ok: false, why: 'Every player needs a bid.' };
    var sum = players.reduce(function (s, p) { return s + (hand.tricks && hand.tricks[p] > 0 ? hand.tricks[p] : 0); }, 0);
    if (sum !== 13) return { ok: false, why: 'The tricks add up to ' + sum + '. There are 13 in a hand.' };
    return { ok: true };
  }

  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: options.target || 500, hands: [], pending: null };
  }
  /* Totals and bags build up hand by hand; every 10 bags cost 100. The game ends at the end of a hand
     in which a team reaches the target: the higher team wins, and level means another hand. */
  function score(state) {
    var T = teams(state.players), team = [{ score: 0, bags: 0 }, { score: 0, bags: 0 }], winner = null, history = [];
    state.hands.forEach(function (h) {
      if (winner !== null) return;
      var row = T.map(function (pair, i) {
        var r = teamHand(pair, h);
        team[i].score += r.points; team[i].bags += r.bags;
        var penalty = 0;
        while (team[i].bags >= BAG_LIMIT) { team[i].bags -= BAG_LIMIT; team[i].score -= BAG_COST; penalty -= BAG_COST; }
        if (penalty) r.lines.push({ what: 'Ten bags: 100 off', points: penalty });
        return r;
      });
      history.push(row);
      var hi = Math.max(team[0].score, team[1].score);
      if (hi >= state.target && team[0].score !== team[1].score) winner = team[0].score > team[1].score ? 0 : 1;
    });
    var totals = {};
    T.forEach(function (pair, i) { pair.forEach(function (p) { totals[p] = team[i].score; }); });
    return { totals: totals, team: team, teams: T, hands: history,
      winner: winner === null ? null : T[winner][0], winners: winner === null ? null : T[winner].slice(),
      level: winner === null && Math.max(team[0].score, team[1].score) >= state.target };
  }
  function copyOf(o) { var out = {}, k; for (k in (o || {})) out[k] = o[k]; return out; }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function setBids(state, bids, blind) { return copy(state, { pending: { bids: bids, blind: blind || {} } }); }
  function addHand(state, tricks) {
    if (score(state).winner !== null || !state.pending) return state;
    var hand = { bids: state.pending.bids, blind: state.pending.blind || {}, tricks: {}, dealer: state.dealer, nilBags: true };
    state.players.forEach(function (p) { hand.tricks[p] = tricks[p] > 0 ? Math.floor(tricks[p]) : 0; });
    if (!check(hand, state.players).ok) return state;
    return copy(state, { hands: state.hands.concat([hand]), pending: null, dealer: (state.dealer + 1) % 4 });
  }
  function undo(state) {
    if (state.pending) return copy(state, { pending: null });
    if (!state.hands.length) return state;
    var last = state.hands[state.hands.length - 1];
    return copy(state, { hands: state.hands.slice(0, -1), pending: { bids: last.bids, blind: last.blind }, dealer: last.dealer });
  }
  /* Blind nil is only allowed to a team at least 100 points behind. */
  function blindAllowed(state, p) {
    var s = score(state), i = s.teams[0].indexOf(p) >= 0 ? 0 : 1;
    return s.team[1 - i].score - s.team[i].score >= 100;
  }
  function progress(state) { return 'Hand ' + (state.hands.length + 1) + (state.pending ? ', bids made' : '') + ', to ' + state.target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.hands)) return [];
    var s = score(detail);
    return s.hands.map(function (row, i) {
      return 'Hand ' + (i + 1) + ': ' + s.teams.map(function (pair, t) { return pair.map(nameOf).join(' and ') + ' ' + (row[t].points >= 0 ? '+' : '') + row[t].points; }).join(', ');
    });
  }

  /* ---------- the worked example: the bids, one trick, the count, and a bag penalty ---------- */
  function exampleSteps() {
    var P = ['Ana', 'Ben', 'Cy', 'Dee'], T = teams(P), steps = [];
    var tname = function (i) { return T[i].join(' and '); };
    var zero = {}; zero[tname(0)] = 0; zero[tname(1)] = 0;
    steps.push({ title: 'The bids', scored: false, totals: zero,
      text: 'Ana and Cy are partners, sitting opposite, against Ben and Dee. Dee dealt, so Ana bids first. Ana bids 4, Ben 3, Cy bids [nil], and Dee 4. So Ana must take 4 tricks for her side while Cy takes none, and Ben and Dee need 7 between them.' });
    var cards = ['KH', '4H', '9H', '3S'], w = P[trickWinner(cards)];
    steps.push({ title: 'A trick won with a spade', label: 'Ana, Ben, Cy, Dee play:', cards: cards, scored: false, totals: zero,
      text: 'Ana leads {KH}. Ben and Cy follow with hearts. Dee has no hearts left, so Dee may [trump] with a spade: even the {3S} beats every heart. ' + w + ' takes the trick.', winner: w });
    var hand = { bids: { Ana: 4, Ben: 3, Cy: 0, Dee: 4 }, blind: {}, tricks: { Ana: 5, Ben: 2, Cy: 0, Dee: 6 } };
    var a = teamHand(T[0], hand), b = teamHand(T[1], hand), totals = {};
    totals[tname(0)] = a.points; totals[tname(1)] = b.points;
    var lines = [];
    [[0, a], [1, b]].forEach(function (x) { x[1].lines.forEach(function (l) { lines.push({ who: l.who || tname(x[0]), what: l.what, points: l.points }); }); });
    steps.push({ title: 'Counting the hand', lines: lines, totals: totals,
      text: 'After 13 tricks: Ana took 5, Cy none, Ben 2 and Dee 6. Ana made her 4 with one trick over, a [bag]. Cy made nil: 100. Ben and Dee bid 7 and took 8: 70, and 1 for the bag.' });
    var state = { players: P, target: 500, hands: [hand,
      { bids: { Ana: 2, Ben: 1, Cy: 2, Dee: 1 }, blind: {}, tricks: { Ana: 2, Ben: 5, Cy: 1, Dee: 5 } },     // Ben and Dee: 8 more bags, 9 in all
      { bids: { Ana: 4, Ben: 3, Cy: 3, Dee: 2 }, blind: {}, tricks: { Ana: 4, Ben: 3, Cy: 3, Dee: 3 } }] };  // bid 5, take 6: the tenth bag
    var s = score(state);
    var bagTotals = {}; bagTotals[tname(0)] = s.team[0].score; bagTotals[tname(1)] = s.team[1].score;
    steps.push({ title: 'Too many bags', lines: s.hands[2][1].lines.map(function (l) { return { who: tname(1), what: l.what, points: l.points }; }), totals: bagTotals,
      text: 'In the second hand Ana and Cy fall one short of 4 and lose 40, while Ben and Dee bid 2, take 10 and pick up 8 [bags|bag]. In the third, Ana and Cy make their 7: 70. Ben and Dee bid 5 and take 6: their tenth bag, and 10 bags cost 100 points. Bidding close to what you can take matters.' });
    return { intro: 'One hand of Spades between Ana and Cy, and Ben and Dee: the bids, one trick, the count, and what bags cost later on.', steps: steps,
      check: { trickWinner: w, first: totals, afterBags: bagTotals, bagsLeft: s.team[1].bags } };
  }

  var GLOSSARY = {
    partner: { word: 'Partner', means: 'The player sitting opposite you. Partners add their bids and tricks together and share one score.' },
    trick: { word: 'Trick', means: 'One card from each player, played in turn. The highest spade wins it, or if there is no spade, the highest card of the suit led.' },
    trump: { word: 'Trump', means: 'Spades beat every other suit. When you cannot follow suit, a spade wins the trick unless a higher spade is played.' },
    bid: { word: 'Bid', means: 'The number of tricks you say you will take this hand, from 1 to 13, or nil.' },
    nil: { word: 'Nil', means: 'A bid of no tricks at all. Worth 100 if you take none, and 100 off if you take even one.' },
    blind: { word: 'Blind nil', means: 'Bidding nil before looking at your cards. Worth 200, or 200 off. Only allowed to a side at least 100 points behind.' },
    bag: { word: 'Bag', means: 'A trick taken over the bid. Each is worth 1 point, but every 10 bags cost 100.' },
    broken: { word: 'Spades broken', means: 'Spades cannot be led until someone has played a spade on another suit, unless the leader has only spades.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Spades is for four players in two partnerships. Your [partner] sits opposite you.',
        'Before each hand, everyone says how many [tricks|trick] they will take: their [bid]. Your side scores by taking at least the tricks you and your partner bid, and loses points if you fall short.',
        'Spades always [trump]. The first side to reach 500 wins.'
      ] },
      { title: 'What you need', body: [
        'One ordinary deck of 52 cards, with no jokers, and four players.',
        'In each suit the ace is highest, then king, queen, jack, 10 and so on down to 2.',
        'Spades beat all other suits: even the {2S} beats the {AH}.'
      ] },
      { title: 'The deal and the bids', body: [
        'Deal all the cards one at a time, starting on the dealer\'s left: 13 each. The deal moves left each hand.',
        'Starting on the dealer\'s left, each player makes one [bid]: how many tricks they expect to take, from 1 to 13. There is one round of bidding.',
        'Your side needs as many tricks as your bid plus your partner\'s.',
        'You can also bid [nil]: you promise to take no tricks at all. Your partner\'s bid still counts on its own.',
        'A side at least 100 points behind may bid [blind nil|blind]: nil before looking at your cards. Once everyone has bid, you pass two cards face down to your partner, who passes two back.',
        { tip: 'A good first guess: count your aces and kings, and your spades beyond the third. Bid about that many.' }
      ] },
      { title: 'Your turn', body: [
        'The player on the dealer\'s left leads the first trick, and may not lead a spade.',
        'Going left, everyone plays one card. You must follow suit if you can. If you cannot, play any card: a spade will [trump] the trick.',
        'The highest spade wins the trick. If no spade was played, the highest card of the suit led wins. The winner leads next.',
        'Spades may not be led until [spades are broken|broken], unless the leader has nothing but spades.'
      ] },
      { title: 'Scoring a hand', body: [
        'Count each side\'s tricks. A nil bidder\'s tricks never help their partner\'s bid.',
        { points: [['Made your side\'s bid', '10 a trick bid'], ['Each trick over the bid (a [bag])', '1'], ['Fell short of the bid', '10 off a trick bid'], ['[Nil] made', '100'], ['Nil failed', '100 off'], ['[Blind nil|blind] made, or failed', '200, or 200 off'], ['Every 10 bags', '100 off']] },
        'If a nil fails, every trick that player took is a bag for the side. Bags carry on from hand to hand. When a side reaches 10, it loses 100, and any bags over 10 start the next count.',
        { tip: 'In the app, enter the bids before you play and the tricks after. It does the sums and counts the bags.' }
      ] },
      { title: 'Winning', body: [
        'The game ends at the end of a hand in which a side reaches 500. The higher score wins.',
        'If both sides are level, play another hand.',
        'Some tables play to 300 for a shorter game.',
        'Next, follow one hand: the bids, one trick, the count, and what bags cost.'
      ] }
    ]
  };

  var logic = { RANKS: RANKS, teams: teams, trickWinner: trickWinner, teamHand: teamHand, check: check, newGame: newGame, score: score,
    setBids: setBids, addHand: addHand, undo: undo, blindAllowed: blindAllowed, progress: progress, exampleSteps: exampleSteps };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null, box = el('div');
    function name(p) { return ctx.player(p).name; }
    function pairName(pair) { return pair.map(name).join(' and '); }
    var key = state.hands.length + (state.pending ? 'p' : 'b');
    /* After an undo, the numbers come back as they were, ready to change. */
    if (!ui.entry || ui.entryFor !== key) {
      /* Tricks already counted are held while the bids are changed, then put back. */
      var again = ui.again || {};
      if (state.pending) { ui.entry = { tricks: again.tricks || ui.heldTricks || {} }; ui.heldTricks = null; }
      else { ui.entry = { bids: again.bids || {}, blind: again.blind || {} }; ui.heldTricks = again.tricks || null; }
      ui.again = null; ui.entryFor = key;
    }
    var entry = ui.entry;

    if (over) {
      var lose = result.teams.filter(function (pair) { return pair.indexOf(result.winner) < 0; })[0];
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: pairName(result.winners) + ' win, ' + result.totals[result.winner] + ' to ' + result.totals[lose[0]] + '.' }),
        el('div', { class: 'row' }, [
          el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })
        ])
      ]));
    }
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + (state.hands.length + 1) + '. First side to ' + state.target + '.' }));
    result.teams.forEach(function (pair, i) {
      var t = result.team[i];
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(pair[0]).color }),
        el('span', { class: 'player-name', text: pairName(pair) }),
        el('span', { class: 'player-score', text: String(t.score) }),
        el('span', { class: 'player-left', text: t.bags + (t.bags === 1 ? ' bag' : ' bags') + (t.bags >= 7 ? ': careful, 10 cost 100' : '') }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.max(0, Math.min(100, t.score / state.target * 100)) + '%;background:' + ctx.player(pair[0]).color })])
      ]));
    });
    if (result.level) totals.appendChild(el('p', { class: 'small', text: 'Level at ' + state.target + ' or more: play another hand.' }));
    box.appendChild(totals);

    if (!over && !state.pending) {
      var bid = el('section', { class: 'card' });
      bid.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: the bids' }),
        el('span', { class: 'small', text: name(state.players[(state.dealer + 1) % 4]) + ' bids first. Look at your cards and say how many tricks you will take. 0 is nil.' })]));
      state.players.forEach(function (p, i) {
        var b = entry.bids[p];
        bid.appendChild(el('div', { class: 'line' }, [el('span', { text: name(p) + (b === 0 ? (entry.blind[p] ? ': blind nil' : ': nil') : '') }), el('span', { class: 'row stepper' }, [
          el('button', { text: '−', label: 'Lower bid for ' + name(p), disabled: b === undefined || b === 0, on: function () { entry.bids[p] = Math.max(0, (b || 0) - 1); if (entry.bids[p] !== 0) entry.blind[p] = false; ctx.redraw(); } }),
          el('span', { class: 'num', text: b === undefined ? '?' : b === 0 ? 'Nil' : String(b) }),
          el('button', { text: '+', label: 'Higher bid for ' + name(p), disabled: b === 13, on: function () { entry.bids[p] = b === undefined ? 1 : Math.min(13, b + 1); entry.blind[p] = false; ctx.redraw(); } })
        ])]));
        if (b === undefined) bid.appendChild(el('div', { class: 'row' }, [el('button', { class: 'quiet', text: name(p) + ' bids nil', on: function () { entry.bids[p] = 0; ctx.redraw(); } })]));
        if (b === 0 && blindAllowed(state, p)) bid.appendChild(el('div', { class: 'row' }, [el('button', { class: 'chip', pressed: !!entry.blind[p], text: 'Blind nil, before looking (200)', label: 'Blind nil for ' + name(p),
          on: function () { entry.blind[p] = !entry.blind[p]; ctx.redraw(); } })]));
      });
      var all = state.players.every(function (p) { return entry.bids[p] !== undefined; });
      if (all) result.teams.forEach(function (pair) {
        var c = pair.reduce(function (s, p) { return s + (entry.bids[p] || 0); }, 0);
        var nils = pair.filter(function (p) { return entry.bids[p] === 0; });
        bid.appendChild(el('p', { class: 'small', text: nils.length === 2 ? pairName(pair) + ' both bid nil: neither may take a trick.'
          : pairName(pair) + ' need ' + c + (c === 1 ? ' trick' : ' tricks') + nils.map(function (p) { return ', and ' + name(p) + ' none'; }).join('') + '.' }));
      });
      bid.appendChild(el('button', { class: 'primary wide', disabled: !all, text: 'Bids are in: play the hand', on: function () { ui.entry = null; ctx.save(setBids(state, entry.bids, entry.blind)); } }));
      box.appendChild(bid);
    }
    if (!over && state.pending) {
      var play = el('section', { class: 'card' }), sum = state.players.reduce(function (s, p) { return s + (entry.tricks[p] || 0); }, 0);
      play.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: play the hand' }),
        el('span', { class: 'small', text: name(state.players[(state.dealer + 1) % 4]) + ' leads. When all 13 tricks are played, count each player\'s tricks.' })]));
      state.players.forEach(function (p) {
        var t = entry.tricks[p] || 0, b = state.pending.bids[p];
        play.appendChild(el('div', { class: 'line' }, [el('span', { text: name(p) + ' (bid ' + (b === 0 ? 'nil' : b) + ')' }), el('span', { class: 'row stepper' }, [
          el('button', { text: '−', label: 'One fewer trick for ' + name(p), disabled: t === 0, on: function () { entry.tricks[p] = Math.max(0, t - 1); ctx.redraw(); } }),
          el('span', { class: 'num', text: String(t) }),
          el('button', { text: '+', label: 'One more trick for ' + name(p), disabled: sum >= 13, on: function () { entry.tricks[p] = t + 1; ctx.redraw(); } })
        ])]));
      });
      play.appendChild(el('p', { class: 'small', text: sum + ' of 13 tricks counted.' }));
      var hand = { bids: state.pending.bids, blind: state.pending.blind, tricks: entry.tricks, nilBags: true }, c = check(hand, state.players);
      if (c.ok) {
        play.appendChild(el('div', { class: 'cap filter-cap', text: 'This hand' }));
        var ul = el('ul', { class: 'plain' });
        result.teams.forEach(function (pair) {
          var r = teamHand(pair, hand);
          r.lines.forEach(function (l) { ul.appendChild(el('li', { class: 'line' }, [el('span', { text: (l.who ? name(l.who) : pairName(pair)) + ': ' + l.what }), el('span', { class: 'num', text: (l.points > 0 ? '+' : '') + l.points })])); });
        });
        play.appendChild(ul);
      }
      play.appendChild(el('button', { class: 'primary wide', disabled: !c.ok, text: 'Add this hand', on: function () { var next = addHand(state, entry.tricks); ui.entry = null; ctx.save(next); } }));
      play.appendChild(el('button', { class: 'quiet', text: 'Change the bids', on: function () { ui.entry = null; ui.again = { bids: copyOf(state.pending.bids), blind: copyOf(state.pending.blind), tricks: copyOf(entry.tricks) }; ctx.save(undo(state)); } }));
      box.appendChild(play);
    }
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Hands so far' }));
    if (!state.hands.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    result.hands.slice().reverse().forEach(function (row, i) {
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Hand ' + (result.hands.length - i) }),
        el('span', { class: 'small', text: result.teams.map(function (pair, t) { return pairName(pair) + ' ' + (row[t].points >= 0 ? '+' : '') + row[t].points; }).join(', ') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [el('button', { text: 'Undo last hand', disabled: !state.hands.length || !!state.pending, on: function () { ui.entry = null; ui.again = { tricks: copyOf(state.hands[state.hands.length - 1].tricks) }; ctx.save(undo(state)); } })]));
    box.appendChild(log);
    return box;
  }

  var game = {
    id: 'spades',
    name: 'Spades',
    tagline: 'Bid your tricks with a partner. Spades beat every other suit. First to 500.',
    players: [4, 4],
    playersNote: 'Four players in two partnerships, partners sitting opposite.',
    minutes: '45 to 60',
    difficulty: 'a few hands to learn',
    teams: true,
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: true,
    options: [{ id: 'target', label: 'Play to', help: '500 is usual. 300 makes a shorter game.', choices: [{ value: 500, label: '500 points' }, { value: 300, label: '300 points' }] }],
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    details: details,
    goodState: function (m) { return Array.isArray(m.hands) && typeof m.target === 'number' && typeof m.dealer === 'number' && m.players.length === 4; },
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
