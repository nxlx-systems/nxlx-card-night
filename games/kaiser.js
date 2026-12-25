/* Kaiser for Card Night Scorekeeper: four players in two partnerships, the prairie bidding game.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (Kaiser), with Wikipedia as a second source for the pack, in our own words. */
(function (root) {
  'use strict';

  var RANKS = ['3', '5', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var TRICKS = 8, FIVE = 5, THREE = -3, MAX_BID = 12, TARGET = 52, LIMIT = 45, RAISED_LIMIT = 56;

  /* Seats are tapped going left, so partners are seats 1 and 3, and 2 and 4. */
  function teams(players) { return [[players[0], players[2]], [players[1], players[3]]]; }
  function sideOf(players, p) { return teams(players)[0].indexOf(p) >= 0 ? 0 : 1; }

  /* Who wins a trick: the highest trump, or if there is none, the highest card of the suit led. trump is null in no trump. */
  function trickWinner(cards, trump) {
    var led = cards[0].slice(-1), best = 0;
    function power(c) {
      var s = c.slice(-1), r = RANKS.indexOf(c.slice(0, -1));
      return s === trump ? 100 + r : s === led ? 10 + r : 0;
    }
    cards.forEach(function (c, i) { if (power(c) > power(cards[best])) best = i; });
    return best;
  }

  function bidText(h) { return h.bid + (h.no ? ' no trump' : ''); }
  function signed(n) { return (n > 0 ? '+' : '') + n; }

  /* One hand for both sides. hand = {bidder, bid, no, tricks: taken by the bidder's side, five: side, three: side}.
     before = both scores as the hand began; limit = the score from which only a bid can add points. */
  function handPoints(hand, players, before, limit) {
    var mk = sideOf(players, hand.bidder), tricks = [0, 0], taken = [0, 0], side = [0, 0], what = ['', ''];
    tricks[mk] = hand.tricks; tricks[1 - mk] = TRICKS - hand.tricks;
    [0, 1].forEach(function (i) { taken[i] = tricks[i] + (hand.five === i ? FIVE : 0) + (hand.three === i ? THREE : 0); });
    var times = hand.no ? 2 : 1, made = taken[mk] >= hand.bid, other = 1 - mk;
    side[mk] = made ? taken[mk] * times : -hand.bid * times;
    what[mk] = 'Bid ' + bidText(hand) + ', took ' + (made ? '' : 'only ') + taken[mk] + (hand.no ? ', doubled' : '');
    if (taken[other] > 0 && before && before[other] >= limit) what[other] = 'Took ' + taken[other] + ', but at ' + limit + ' or more only a bid adds points';
    else { side[other] = taken[other]; what[other] = 'Took ' + taken[other]; }
    return { side: side, taken: taken, tricks: tricks, makers: mk, made: made, what: what };
  }
  function checkBid(bid, state) {
    if (!bid || state.players.indexOf(bid.bidder) < 0) return { ok: false, why: 'Who won the bidding?' };
    if (typeof bid.bid !== 'number' || bid.bid < state.minBid || bid.bid > MAX_BID) return { ok: false, why: 'How much did they bid?' };
    return { ok: true };
  }
  function check(hand, players) {
    if (typeof hand.tricks !== 'number' || !(hand.tricks >= 0 && hand.tricks <= TRICKS)) return { ok: false, why: 'How many tricks did the bidding side take?' };
    if (hand.five !== 0 && hand.five !== 1) return { ok: false, why: 'Which side took the 5 of hearts?' };
    if (hand.three !== 0 && hand.three !== 1) return { ok: false, why: 'Which side took the 3 of spades?' };
    var mk = sideOf(players, hand.bidder), none = hand.tricks === 0 ? mk : hand.tricks === TRICKS ? 1 - mk : -1;
    if (hand.five === none || hand.three === none) return { ok: false, why: 'A side with no tricks cannot have taken the 5 of hearts or the 3 of spades.' };
    return { ok: true };
  }

  /* raise: 0, or the target once a no trump bid has been made by either side. */
  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: TARGET, raise: options.raise || 0, minBid: options.minBid || 6, hands: [], pending: null };
  }
  function score(state) {
    var T = teams(state.players), side = [0, 0], winner = null, rows = [], target = state.target, limit = LIMIT;
    state.hands.forEach(function (h) {
      if (winner !== null) return;
      var r = handPoints(h, state.players, side.slice(), limit);
      side[0] += r.side[0]; side[1] += r.side[1]; rows.push(r);
      if (state.raise && h.no && r.made) { target = state.raise; limit = RAISED_LIMIT; }
      /* A hand holds 10 points, so both sides can never pass the target in the same hand. */
      if (side[0] >= target || side[1] >= target) winner = side[0] > side[1] ? 0 : 1;
    });
    var totals = {};
    T.forEach(function (pair, i) { pair.forEach(function (p) { totals[p] = side[i]; }); });
    return { totals: totals, side: side, teams: T, hands: rows, target: target, limit: limit,
      winner: winner === null ? null : T[winner][0], winners: winner === null ? null : T[winner].slice() };
  }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function setBid(state, bid) {
    if (score(state).winner !== null || !checkBid(bid, state).ok) return state;
    return copy(state, { pending: { bidder: bid.bidder, bid: bid.bid, no: !!bid.no } });
  }
  function addHand(state, count) {
    if (score(state).winner !== null || !state.pending) return state;
    var hand = { bidder: state.pending.bidder, bid: state.pending.bid, no: state.pending.no, tricks: count.tricks, five: count.five, three: count.three, dealer: state.dealer };
    if (!check(hand, state.players).ok) return state;
    return copy(state, { hands: state.hands.concat([hand]), pending: null, dealer: (state.dealer + 1) % 4 });
  }
  /* From the count back to the bid, or from a finished hand back to its count. */
  function undo(state) {
    if (state.pending) return copy(state, { pending: null });
    if (!state.hands.length) return state;
    var last = state.hands[state.hands.length - 1];
    return copy(state, { hands: state.hands.slice(0, -1), pending: { bidder: last.bidder, bid: last.bid, no: last.no }, dealer: last.dealer });
  }
  function progress(state) { return 'Hand ' + (state.hands.length + 1) + (state.pending ? ', bid made' : '') + ', to ' + score(state).target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.hands)) return [];
    var s = score(detail);
    return s.hands.map(function (r, i) {
      var h = detail.hands[i];
      return 'Hand ' + (i + 1) + ': ' + nameOf(h.bidder) + ' bid ' + bidText(h) + (r.made ? ' and made it. ' : ' and fell short. ') +
        s.teams.map(function (pair, t) { return pair.map(nameOf).join(' and ') + ' ' + signed(r.side[t]); }).join(', ');
    });
  }

  /* ---------- the worked example: the bidding, one trick with both special cards, and three ways a hand scores ---------- */
  function exampleSteps() {
    var P = ['Ana', 'Ben', 'Cy', 'Dee'], T = teams(P), tn = function (i) { return T[i].join(' and '); }, steps = [], z = {};
    z[tn(0)] = 0; z[tn(1)] = 0;
    steps.push({ title: 'The bidding', scored: false, totals: z,
      text: 'Ana and Cy play Ben and Dee. Dee dealt, so Ana speaks first. Ana passes, Ben bids 7, and Cy bids 8. Dee is the dealer, so she may [take it|take] for the same 8, and she does. Dee makes diamonds [trump] and leads.' });
    var cards = ['AH', '9H', '5H', '3S'], order = ['Dee', 'Ana', 'Ben', 'Cy'], w = order[trickWinner(cards, 'D')];
    steps.push({ title: 'Both special cards in one trick', label: 'Dee, Ana, Ben, Cy play:', cards: cards, scored: false, totals: z, winner: w,
      text: 'Dee leads {AH}. Ben sees his partner winning and gives her the {5H}, worth 5. Cy has no hearts left, so he drops the {3S} on them, 3 off. ' + w + ' takes the [trick]: 1 for the trick, 5 more, 3 off, so 3 points.' });
    var hands = [{ bidder: 'Dee', bid: 8, no: false, tricks: 6, five: 1, three: 1 },
      { bidder: 'Cy', bid: 7, no: false, tricks: 5, five: 1, three: 1 },
      { bidder: 'Ana', bid: 8, no: true, tricks: 6, five: 0, three: 1 }];
    var said = [
      'Ben and Dee take 6 tricks and both special cards: 6 and 5, less 3, is 8. That is just what Dee bid, so they score 8. Ana and Cy score their 2 tricks.',
      'Next hand, Cy bids 7. His side takes 5 tricks and neither special card, so 5 points: short of the bid. They lose the 7 they bid. Ben and Dee score 3 tricks and 5, less 3: 5.',
      'Then Ana bids 8 [no trump|no]. Her side takes 6 tricks and the {5H}: 11, which is enough, and no trump counts double: 22. Ben and Dee take 2 tricks and the {3S}: 1 off.'];
    var state = { players: P, target: TARGET, raise: 0, hands: [] };
    hands.forEach(function (h, i) {
      state.hands.push(h);
      var s = score(state), r = s.hands[i], tot = {};
      tot[tn(0)] = s.side[0]; tot[tn(1)] = s.side[1];
      steps.push({ title: ['Making the bid', 'Falling short', 'No trump counts double'][i], text: said[i], totals: tot,
        lines: [r.makers, 1 - r.makers].map(function (t) { return { who: tn(t), what: r.what[t], points: r.side[t] }; }) });
    });
    return { intro: 'How the bidding goes, a trick with both special cards in it, and three hands counted: a bid made, a bid missed, and one in no trump.', steps: steps,
      check: { trickWinner: w, totals: steps.slice(2).map(function (s) { return s.totals; }) } };
  }

  var GLOSSARY = {
    partner: { word: 'Partner', means: 'The player sitting opposite you. Partners put their tricks together and share one score.' },
    trick: { word: 'Trick', means: 'One card from each player, played in turn. The highest trump wins it, or if there is none, the highest card of the suit led. Each is worth 1 point.' },
    trump: { word: 'Trump', means: 'The suit named by the player who won the bidding. Any trump beats every card of the other suits.' },
    bid: { word: 'Bid', means: 'The number of points, not tricks, that you say your side will take this hand.' },
    no: { word: 'No trump', means: 'A bid to play with no trump suit. It beats a bid of the same number with trump, and the bidding side\'s points count double, won or lost.' },
    take: { word: 'Taking the bid', means: 'The dealer speaks last and only has to equal the highest bid to win it. Everyone else has to go higher.' },
    five: { word: 'The 5 of hearts', means: 'Worth 5 points to the side that takes it in a trick.' },
    three: { word: 'The 3 of spades', means: 'Takes 3 points off the side that takes it in a trick.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Kaiser is a favourite on the Canadian prairies, above all in Saskatchewan. It is for four players in two partnerships. Your [partner] sits opposite you.',
        'Each hand, the players [bid] for the right to name the [trump] suit. The side that wins the bidding must take at least as many points as it bid.',
        'Two cards matter more than all the others: everyone wants the {5H}, and nobody wants the {3S}. The first side to 52 points wins.'
      ] },
      { title: 'What you need', body: [
        'A deck of 32 cards. From a normal deck, keep the 8, 9, 10, jack, queen, king and ace of each suit, and add four low cards: {7D}, {7C}, {5H} and {3S}.',
        'In each suit the ace is highest, then king, queen, jack, 10, 9, 8, and the low card last.',
        { points: [['Each [trick]', '1'], ['[The 5 of hearts|five]', '5'], ['[The 3 of spades|three]', '3 off']] },
        'With 8 tricks, that makes 10 points in every hand.'
      ] },
      { title: 'The deal and the bidding', body: [
        'Deal all the cards: 8 each. The deal moves left each hand. A player with no ace, no king, queen or jack, and neither the {5H} nor the {3S} may ask for a new deal.',
        'Starting on the dealer\'s left, each player has one turn to [bid] or pass. The lowest bid is 6 and the highest is 12. A bid is a number of points, not tricks.',
        'Each bid must be higher than the last. A bid in [no trump|no] beats the same number with trump: 7 no trump beats 7, and 8 beats 7 no trump.',
        'The dealer speaks last and may [take the bid|take] by equalling it. If everyone else passes, the dealer has to bid at least the minimum.',
        { tip: 'You do not say which suit you want while bidding, only the number, and "no" for no trump.' }
      ] },
      { title: 'Your turn', body: [
        'The player who won the bidding names the [trump] suit, unless the bid was [no trump|no], and leads the first trick.',
        'Going left, everyone plays one card. You must follow suit if you can. If you cannot, play any card.',
        'The highest trump wins the [trick]. If no trump was played, the highest card of the suit led wins. The winner leads next.',
        { tip: 'When your partner is sure to win the trick, that is the moment to give them the {5H}. When the other side is sure to win it and you cannot follow suit, get rid of the {3S}.' }
      ] },
      { title: 'Scoring a hand', body: [
        'Each side adds up its tricks, 5 for the {5H}, and 3 off for the {3S}. Then:',
        { points: [['Bidding side took at least its bid', 'all it took'], ['Bidding side fell short', 'the bid, off'], ['Bid in [no trump|no]', 'doubled, won or lost'], ['The other side', 'what it took']] },
        'The other side\'s points are never doubled. They can be below zero, if the {3S} came with only one or two tricks.',
        'Close to the end there is a catch: a side with 45 points or more adds nothing when the other side won the bidding. It can still lose points. So to finish, you have to bid.',
        { tip: 'In the app, enter the bid before you play. After the hand, count the bidding side\'s tricks and tap who took the two special cards. It does the rest.' }
      ] },
      { title: 'Winning', body: [
        'The first side to reach 52 points wins. Scores can drop below zero on the way.',
        'Many Saskatchewan tables play that a [no trump|no] bid made by either side raises the game to 62, and the 45 point catch moves up to 56. You can choose this when you start a game.',
        'Some tables start the bidding at 5 or 7 instead of 6. You can choose that too.',
        'Next, follow the bidding, one trick, and three hands being counted.'
      ] }
    ]
  };

  var logic = { RANKS: RANKS, teams: teams, trickWinner: trickWinner, handPoints: handPoints, checkBid: checkBid, check: check, newGame: newGame, score: score,
    setBid: setBid, addHand: addHand, undo: undo, progress: progress, details: details, exampleSteps: exampleSteps };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null, box = el('div');
    function name(p) { return ctx.player(p).name; }
    function pairName(pair) { return pair.map(name).join(' and '); }
    var key = state.hands.length + (state.pending ? 'p' : 'b');
    /* After an undo, or a change of bid, what was entered comes back ready to change. */
    if (!ui.entry || ui.entryFor !== key) {
      var again = ui.again || {};
      if (state.pending) { ui.entry = again.count || ui.heldCount || {}; ui.heldCount = null; }
      else { ui.entry = again.bid || {}; ui.heldCount = again.count || null; }
      ui.again = null; ui.entryFor = key;
    }
    var entry = ui.entry;

    if (over) {
      var lose = result.teams.filter(function (pair) { return pair.indexOf(result.winner) < 0; })[0];
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: pairName(result.winners) + ' win, ' + result.totals[result.winner] + ' to ' + result.totals[lose[0]] + '.' }),
        el('div', { class: 'row' }, [el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })])
      ]));
    }
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + (state.hands.length + 1) + '. First side to ' + result.target + '. ' + name(state.players[state.dealer]) + ' deals.' }));
    result.teams.forEach(function (pair, i) {
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(pair[0]).color }),
        el('span', { class: 'player-name', text: pairName(pair) }),
        el('span', { class: 'player-score', text: String(result.side[i]) }),
        el('span', { class: 'player-left', text: over ? '' : result.target - result.side[i] + ' to go' + (result.side[i] >= result.limit ? ': only a bid adds points now' : '') }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.max(0, Math.min(100, result.side[i] / result.target * 100)) + '%;background:' + ctx.player(pair[0]).color })])
      ]));
    });
    if (!over && result.target !== state.target) totals.appendChild(el('p', { class: 'small', text: 'A no trump bid was made, so this game goes to ' + result.target + '.' }));
    box.appendChild(totals);

    if (!over && !state.pending) {
      var bid = el('section', { class: 'card' });
      bid.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: the bidding' }),
        el('span', { class: 'small', text: name(state.players[(state.dealer + 1) % 4]) + ' speaks first. ' + name(state.players[state.dealer]) + ' deals, speaks last, and can take the bid by equalling it.' })]));
      bid.appendChild(el('div', { class: 'cap filter-cap', text: 'Who won the bidding?' }));
      var who = el('div', { class: 'row' });
      state.players.forEach(function (p) {
        who.appendChild(el('button', { class: 'chip', pressed: entry.bidder === p, label: 'Won the bidding: ' + name(p), on: function () { entry.bidder = entry.bidder === p ? undefined : p; ctx.redraw(); } },
          [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })]));
      });
      bid.appendChild(who);
      bid.appendChild(el('div', { class: 'cap filter-cap', text: 'Their bid, in points' }));
      var nums = el('div', { class: 'row' });
      for (var n = state.minBid; n <= MAX_BID; n++) (function (v) {
        nums.appendChild(el('button', { class: 'chip', pressed: entry.bid === v, text: String(v), label: 'Bid ' + v, on: function () { entry.bid = entry.bid === v ? undefined : v; ctx.redraw(); } }));
      })(n);
      bid.appendChild(nums);
      bid.appendChild(el('div', { class: 'row' }, [el('button', { class: 'chip', pressed: !!entry.no, text: 'No trump, counts double', label: 'The bid was no trump', on: function () { entry.no = !entry.no; ctx.redraw(); } })]));
      var cb = checkBid(entry, state);
      bid.appendChild(el('p', { class: 'small', text: cb.ok ? name(entry.bidder) + ' bid ' + bidText(entry) + '. ' + (entry.no ? 'There is no trump suit.' : name(entry.bidder) + ' names trump.') : cb.why }));
      bid.appendChild(el('button', { class: 'primary wide', disabled: !cb.ok, text: 'Bid is in: play the hand', on: function () { var next = setBid(state, entry); ui.entry = null; ctx.save(next); } }));
      box.appendChild(bid);
    }
    if (!over && state.pending) {
      var P = state.pending, mk = sideOf(state.players, P.bidder), play = el('section', { class: 'card' }), t = entry.tricks;
      play.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: play the hand' }),
        el('span', { class: 'small', text: name(P.bidder) + ' bid ' + bidText(P) + ' and leads. When all 8 tricks are played, answer these.' })]));
      play.appendChild(el('div', { class: 'cap filter-cap', text: 'Tricks the bidding side took' }));
      play.appendChild(el('div', { class: 'line' }, [el('span', { text: pairName(result.teams[mk]) }), el('span', { class: 'row stepper' }, [
        el('button', { text: '\u2212', key: 'fewer-tricks', label: 'One fewer trick, now ' + (t === undefined ? 'not set' : t), disabled: t === 0, on: function () { entry.tricks = t === undefined ? 0 : t - 1; ctx.redraw(); } }),
        el('span', { class: 'num', 'aria-live': 'polite', text: t === undefined ? '?' : String(t) }),
        el('button', { text: '+', key: 'more-tricks', label: 'One more trick, now ' + (t === undefined ? 'not set' : t), disabled: t === TRICKS, on: function () { entry.tricks = t === undefined ? 1 : t + 1; ctx.redraw(); } })])]));
      if (t !== undefined) play.appendChild(el('p', { class: 'small', text: pairName(result.teams[1 - mk]) + ' took the other ' + (TRICKS - t) + '.' }));
      [['five', '5 of hearts', '5 points'], ['three', '3 of spades', '3 off']].forEach(function (c) {
        play.appendChild(el('div', { class: 'cap filter-cap', text: 'Who took the ' + c[1] + '? (' + c[2] + ')' }));
        play.appendChild(el('div', { class: 'row' }, result.teams.map(function (pair, i) {
          return el('button', { class: 'chip', pressed: entry[c[0]] === i, label: 'Took the ' + c[1] + ': ' + pairName(pair), on: function () { entry[c[0]] = entry[c[0]] === i ? undefined : i; ctx.redraw(); } },
            [el('span', { class: 'dot', style: 'background:' + ctx.player(pair[0]).color }), el('span', { text: pairName(pair) })]);
        })));
      });
      var hand = { bidder: P.bidder, bid: P.bid, no: P.no, tricks: t, five: entry.five, three: entry.three }, c = check(hand, state.players);
      if (c.ok) {
        var r = handPoints(hand, state.players, result.side, result.limit), ul = el('ul', { class: 'plain' });
        play.appendChild(el('div', { class: 'cap filter-cap', text: 'This hand' }));
        [mk, 1 - mk].forEach(function (i) { ul.appendChild(el('li', { class: 'line' }, [el('span', { text: pairName(result.teams[i]) + ': ' + r.what[i] }), el('span', { class: 'num', text: signed(r.side[i]) })])); });
        play.appendChild(ul);
      } else play.appendChild(el('p', { class: 'small', text: c.why }));
      play.appendChild(el('button', { class: 'primary wide', disabled: !c.ok, text: 'Add this hand', on: function () { var next = addHand(state, entry); ui.entry = null; ctx.save(next); } }));
      play.appendChild(el('button', { class: 'quiet', text: 'Change the bid', on: function () { ui.again = { bid: copy(P), count: copy(entry) }; ui.entry = null; ctx.save(undo(state)); } }));
      box.appendChild(play);
    }
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Hands so far' }));
    if (!state.hands.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    result.hands.slice().reverse().forEach(function (r, i) {
      var at = result.hands.length - 1 - i, h = state.hands[at];
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Hand ' + (at + 1) + ': ' + name(h.bidder) + ' bid ' + bidText(h) + (r.made ? ', made' : ', fell short') }),
        el('span', { class: 'small', text: result.teams.map(function (pair, t) { return pairName(pair) + ' ' + signed(r.side[t]); }).join(', ') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [el('button', { text: 'Undo last hand', disabled: !state.hands.length || !!state.pending, on: function () {
      var last = state.hands[state.hands.length - 1];
      ui.again = { count: { tricks: last.tricks, five: last.five, three: last.three } }; ui.entry = null; ctx.save(undo(state));
    } })]));
    box.appendChild(log);
    return box;
  }

  var game = {
    id: 'kaiser',
    name: 'Kaiser',
    tagline: 'The prairie bidding game. Chase the 5 of hearts, dodge the 3 of spades. First to 52.',
    players: [4, 4],
    playersNote: 'Four players in two partnerships, partners sitting opposite.',
    minutes: '30 to 45',
    difficulty: 'a few hands to learn',
    teams: true,
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: true,
    options: [
      { id: 'raise', label: 'Play to', help: 'Many Saskatchewan tables go to 62 once either side makes a no trump bid.', choices: [{ value: 0, label: '52 points' }, { value: 62, label: '52, or 62 after no trump' }] },
      { id: 'minBid', label: 'Lowest bid', help: '6 is usual. Some tables start at 5 or 7.', choices: [{ value: 6, label: '6' }, { value: 7, label: '7' }, { value: 5, label: '5' }] }
    ],
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    details: details,
    goodState: function (m) { return Array.isArray(m.hands) && typeof m.target === 'number' && typeof m.minBid === 'number' && typeof m.dealer === 'number' && m.players.length === 4; },
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
