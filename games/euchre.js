/* Euchre for Card Night Scorekeeper: four players in two partnerships, North American rules.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (Euchre), with Wikipedia as a second source, written in our own words. */
(function (root) {
  'use strict';

  var RANKS = ['9', '10', 'J', 'Q', 'K', 'A'];
  var SAME_COLOUR = { H: 'D', D: 'H', S: 'C', C: 'S' };

  /* Seats are tapped going left, so partners are seats 1 and 3, and 2 and 4. */
  function teams(players) { return [[players[0], players[2]], [players[1], players[3]]]; }

  /* The suit a card belongs to once trump is known: the left bower counts as a trump. */
  function suitOf(card, trump) {
    var r = card.slice(0, -1), s = card.slice(-1);
    return r === 'J' && s === SAME_COLOUR[trump] ? trump : s;
  }
  /* How strong a card is in this hand: right bower, left bower, other trumps, then the suit led. */
  function power(card, trump, led) {
    var r = card.slice(0, -1), s = card.slice(-1);
    if (r === 'J' && s === trump) return 100;
    if (r === 'J' && s === SAME_COLOUR[trump]) return 99;
    if (s === trump) return 90 + RANKS.indexOf(r);
    if (suitOf(card, trump) === led) return 10 + RANKS.indexOf(r);
    return 0;
  }
  function trickWinner(cards, trump) {
    var led = suitOf(cards[0], trump), best = 0;
    cards.forEach(function (c, i) { if (power(c, trump, led) > power(cards[best], trump, led)) best = i; });
    return best;
  }

  /* The points of one hand. `hand` = {maker: player, alone: true/false, tricks: tricks the makers took}. */
  function handPoints(hand, players) {
    var T = teams(players), mk = T[0].indexOf(hand.maker) >= 0 ? 0 : 1, t = hand.tricks, side = [0, 0], what;
    if (t >= 5) { side[mk] = hand.alone ? 4 : 2; what = hand.alone ? 'Alone and took all 5' : 'Took all 5, a march'; }
    else if (t >= 3) { side[mk] = 1; what = (hand.alone ? 'Alone, took ' : 'Took ') + t; }
    else { side[1 - mk] = 2; what = 'Euchred, the makers took only ' + t; }
    return { side: side, makers: mk, what: what };
  }
  function check(hand, players) {
    if (players.indexOf(hand.maker) < 0) return { ok: false, why: 'Who chose trump?' };
    if (typeof hand.tricks !== 'number' || !(hand.tricks >= 0 && hand.tricks <= 5)) return { ok: false, why: 'How many tricks did the makers take?' };
    return { ok: true };
  }

  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: options.target || 10, hands: [] };
  }
  function score(state) {
    var T = teams(state.players), side = [0, 0], winner = null, rows = [];
    state.hands.forEach(function (h) {
      if (winner !== null) return;
      var r = handPoints(h, state.players);
      side[0] += r.side[0]; side[1] += r.side[1]; rows.push(r);
      if (side[0] >= state.target || side[1] >= state.target) winner = side[0] > side[1] ? 0 : 1;   // only one side scores in a hand
    });
    var totals = {};
    T.forEach(function (pair, i) { pair.forEach(function (p) { totals[p] = side[i]; }); });
    return { totals: totals, side: side, teams: T, hands: rows, winner: winner === null ? null : T[winner][0], winners: winner === null ? null : T[winner].slice() };
  }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function addHand(state, hand) {
    if (score(state).winner !== null || !check(hand, state.players).ok) return state;
    return copy(state, { hands: state.hands.concat([{ maker: hand.maker, alone: !!hand.alone, tricks: Math.floor(hand.tricks), dealer: state.dealer }]), dealer: (state.dealer + 1) % 4,
      actions: (state.actions || []).concat([{ hand: true }]) });
  }
  /* Everyone passed twice. Each step is recorded, so undo takes back the last thing done: a pass or a hand. */
  function passDeal(state) { return copy(state, { dealer: (state.dealer + 1) % 4, actions: (state.actions || []).concat([{ pass: true, dealer: state.dealer }]) }); }
  function undo(state) {
    var acts = state.actions || [], last = acts[acts.length - 1];
    if (last && last.pass) return copy(state, { dealer: last.dealer, actions: acts.slice(0, -1) });
    if (!state.hands.length) return state;
    var rest = acts.slice(0, -1);
    return copy(state, { hands: state.hands.slice(0, -1), dealer: state.hands[state.hands.length - 1].dealer, actions: rest });
  }
  function progress(state) { return 'Hand ' + (state.hands.length + 1) + ', to ' + state.target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.hands)) return [];
    return detail.hands.map(function (h, i) {
      var r = handPoints(h, detail.players);
      return 'Hand ' + (i + 1) + ': ' + nameOf(h.maker) + ' chose trump' + (h.alone ? ' alone' : '') + '. ' + r.what + '.';
    });
  }

  /* ---------- the worked example: making trump, the bowers in one trick, and four ways a hand scores ---------- */
  function exampleSteps() {
    var P = ['Ana', 'Ben', 'Cy', 'Dee'], T = teams(P), tn = function (i) { return T[i].join(' and '); };
    var steps = [], z = {}; z[tn(0)] = 0; z[tn(1)] = 0;
    steps.push({ title: 'Making trump', label: 'Turned up:', cards: ['9H'], scored: false, totals: z,
      text: 'Ana and Cy play Ben and Dee. Dee deals five cards each and turns up {9H}. Ana, on the dealer\'s left, holds {JH} and two more hearts, so she [orders it up|order]. Hearts are trump, and Ana and Cy are the [makers]. Dee picks up the {9H} and throws away one card face down.' });
    var cards = ['AS', 'JD', '9S', 'KS'], w = P[trickWinner(cards, 'H')];
    steps.push({ title: 'A trick taken by the left bower', label: 'Ana, Ben, Cy, Dee play:', cards: cards, scored: false, totals: z, winner: w,
      text: 'Ana leads {AS}. Ben has no spades, so he plays {JD}. With hearts as trump, that jack is the [left bower|left]: a trump, and the second highest card of the hand. Cy and Dee follow with spades. ' + w + ' takes the trick.' });
    var hands = [{ maker: 'Ana', alone: false, tricks: 4 }, { maker: 'Ben', alone: false, tricks: 5 }, { maker: 'Dee', alone: false, tricks: 2 }, { maker: 'Ana', alone: true, tricks: 5 }];
    var state = { players: P, target: 10, hands: [] }, said = [
      'Ana and Cy take 4 of the 5 tricks. They chose trump and took at least 3: 1 point.',
      'Next hand, Ben chooses trump and Ben and Dee take all 5: a [march], 2 points.',
      'Then Dee chooses trump, but Ben and Dee take only 2. They are [euchred|euchre]: Ana and Cy score 2.',
      'Then Ana chooses trump and [goes alone|alone]: Cy puts his cards down. Ana takes all 5 by herself: 4 points.'];
    hands.forEach(function (h, i) {
      state.hands.push(h);
      var s = score(state), r = handPoints(h, P), tot = {};
      tot[tn(0)] = s.side[0]; tot[tn(1)] = s.side[1];
      steps.push({ title: ['Making it', 'A march', 'Euchred', 'Alone'][i], text: said[i], totals: tot,
        lines: [0, 1].filter(function (t) { return r.side[t]; }).map(function (t) { return { who: tn(t), what: r.what, points: r.side[t] }; }) });
    });
    return { intro: 'How trump is chosen, one trick where a jack becomes a trump, and the four ways a hand can score.', steps: steps,
      check: { trickWinner: w, final: steps[steps.length - 1].totals } };
  }

  var GLOSSARY = {
    partner: { word: 'Partner', means: 'The player sitting opposite you. Partners score together.' },
    trump: { word: 'Trump', means: 'The suit chosen for this hand. Any trump beats every card of the other suits.' },
    right: { word: 'Right bower', means: 'The jack of the trump suit: the highest card of the hand.' },
    left: { word: 'Left bower', means: 'The other jack of the same colour as trump. It becomes a trump, the second highest card, and counts as a trump for following suit.' },
    order: { word: 'Order it up', means: 'Choosing the turned-up card\'s suit as trump. The dealer then picks up that card. The dealer can choose it too, by picking it up.' },
    makers: { word: 'Makers', means: 'The side whose player chose trump. They need at least 3 of the 5 tricks.' },
    march: { word: 'March', means: 'The makers taking all 5 tricks: 2 points.' },
    euchre: { word: 'Euchred', means: 'The makers taking fewer than 3 tricks. The other side scores 2.' },
    alone: { word: 'Going alone', means: 'The player who chose trump plays without their partner. All 5 tricks alone scores 4.' },
    trick: { word: 'Trick', means: 'One card from each player in the hand (three when someone goes alone). The highest trump wins it, or if there is none, the highest card of the suit led.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Euchre is for four players in two partnerships. Your [partner] sits opposite you.',
        'Each hand, one side chooses the [trump] suit and then tries to take at least 3 of the 5 [tricks|trick]. The first side to 10 points wins.',
        'Two jacks become the strongest cards, which is the part to learn first.'
      ] },
      { title: 'What you need', body: [
        'A deck of 24 cards: the 9, 10, jack, queen, king and ace of each suit. Take them out of a normal deck and put the rest away.',
        'Once trump is chosen, the trump suit ranks like this:',
        { points: [['[Right bower|right]: the jack of trump', 'highest'], ['[Left bower|left]: the other jack of the same colour', 'second'], ['Then ace, king, queen, 10, 9 of trump', '']] },
        'If hearts are trump, {JH} is the right bower and {JD} the left bower. The {JD} is then a heart for the whole hand.',
        'The other suits run ace, king, queen, jack, 10, 9. The suit of the same colour as trump has lost its jack, so it runs ace, king, queen, 10, 9.'
      ] },
      { title: 'The deal and choosing trump', body: [
        'The dealer gives five cards to each player, in groups of two and three. The next card is turned face up; the rest are not used.',
        'Starting on the dealer\'s left, each player may [order it up|order], making that suit trump, or pass. If someone orders it up, the dealer takes the turned card into their hand and throws one card away face down.',
        'If all four pass, the card is turned down, and in the same order each player may name any other suit as trump, or pass.',
        'If all four pass again, the cards are thrown in and the next player deals.',
        { tip: 'If the dealer\'s partner orders it up, most American tables play it as usual, with the dealer as partner. In Canada and some other places, the dealer\'s partner must then go alone.' },
        { tip: 'Some tables say the dealer must choose on the second round, so a hand is never thrown in. This is called stick the dealer.' }
      ] },
      { title: 'Your turn', body: [
        'The player on the dealer\'s left leads the first trick.',
        'You must follow suit if you can. The left bower counts only as a trump: if trump is led and it is your only trump, you must play it; if its own suit is led (diamonds, when hearts are trump), it does not count as a diamond. If you cannot follow, play any card.',
        'The highest trump wins the trick. If no trump was played, the highest card of the suit led wins. The winner leads next.',
        'When they choose trump, before the first card is led, the player who chose trump may say they are [going alone|alone]. Their partner puts their cards face down and sits out the hand. The player on the lone player\'s left leads the first trick (some tables have the dealer\'s left lead, as usual).'
      ] },
      { title: 'Scoring a hand', body: [
        'The side that chose trump are the [makers]:',
        { points: [['Makers take 3 or 4 tricks', '1'], ['Makers take all 5, a [march]', '2'], ['Going alone and taking 3 or 4', '1'], ['Going alone and taking all 5', '4'], ['Makers take fewer than 3: [euchred|euchre]', '2 to the other side']] },
        { tip: 'In the app, tap who chose trump, whether they went alone, and how many tricks their side took.' }
      ] },
      { title: 'Winning', body: [
        'The first side to reach 10 points wins.',
        'Some tables play to 5 or 7 for a quicker game.',
        'Next, follow how trump is chosen, one trick, and the four ways a hand scores.'
      ] }
    ]
  };

  var logic = { RANKS: RANKS, teams: teams, suitOf: suitOf, trickWinner: trickWinner, handPoints: handPoints, check: check, newGame: newGame,
    score: score, addHand: addHand, passDeal: passDeal, undo: undo, progress: progress, exampleSteps: exampleSteps };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null, box = el('div');
    function name(p) { return ctx.player(p).name; }
    function pairName(pair) { return pair.map(name).join(' and '); }
    if (!ui.hand || ui.handFor !== state.hands.length + ':' + (state.actions || []).length) { ui.hand = {}; ui.handFor = state.hands.length + ':' + (state.actions || []).length; }
    var hand = ui.hand;
    if (over) {
      var lose = result.teams.filter(function (pair) { return pair.indexOf(result.winner) < 0; })[0];
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: pairName(result.winners) + ' win, ' + result.totals[result.winner] + ' to ' + result.totals[lose[0]] + '.' }),
        el('div', { class: 'row' }, [el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })])
      ]));
    }
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + (state.hands.length + 1) + '. First side to ' + state.target + '. ' + name(state.players[state.dealer]) + ' deals.' }));
    result.teams.forEach(function (pair, i) {
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(pair[0]).color }),
        el('span', { class: 'player-name', text: pairName(pair) }),
        el('span', { class: 'player-score', text: String(result.side[i]) }),
        el('span', { class: 'player-left', text: over ? '' : Math.max(0, state.target - result.side[i]) + ' to go' }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.min(100, result.side[i] / state.target * 100) + '%;background:' + ctx.player(pair[0]).color })])
      ]));
    });
    box.appendChild(totals);
    if (!over) {
      var card = el('section', { class: 'card' });
      card.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'After the hand' }),
        el('span', { class: 'small', text: 'Choose trump and play the five tricks at the table, then answer these.' })]));
      card.appendChild(el('div', { class: 'cap filter-cap', text: 'Who chose trump?' }));
      var row = el('div', { class: 'row' });
      state.players.forEach(function (p) {
        row.appendChild(el('button', { class: 'chip', pressed: hand.maker === p, label: 'Chose trump: ' + name(p), on: function () { hand.maker = hand.maker === p ? undefined : p; ctx.redraw(); } },
          [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })]));
      });
      card.appendChild(row);
      card.appendChild(el('div', { class: 'row' }, [el('button', { class: 'chip', pressed: !!hand.alone, text: 'They went alone', label: 'They went alone: the player who chose trump played without a partner', on: function () { hand.alone = !hand.alone; ctx.redraw(); } })]));
      card.appendChild(el('div', { class: 'cap filter-cap', text: 'Tricks their side took' }));
      card.appendChild(el('div', { class: 'line' }, [el('span', { text: hand.maker ? (hand.alone ? name(hand.maker) + ' alone' : pairName(result.teams.filter(function (pair) { return pair.indexOf(hand.maker) >= 0; })[0])) : 'The makers' }),
        el('span', { class: 'row stepper' }, [
          el('button', { text: '\u2212', key: 'fewer-tricks', label: 'One fewer trick, now ' + (hand.tricks === undefined ? 'not set' : hand.tricks), disabled: hand.tricks === 0, on: function () { hand.tricks = hand.tricks === undefined ? 0 : hand.tricks - 1; ctx.redraw(); } }),
          el('span', { class: 'num', 'aria-live': 'polite', text: hand.tricks === undefined ? '?' : String(hand.tricks) }),
          el('button', { text: '+', key: 'more-tricks', label: 'One more trick, now ' + (hand.tricks === undefined ? 'not set' : hand.tricks), disabled: hand.tricks === 5, on: function () { hand.tricks = hand.tricks === undefined ? 1 : hand.tricks + 1; ctx.redraw(); } })])]));
      var c = check(hand, state.players);
      if (c.ok) {
        var r = handPoints(hand, state.players);
        card.appendChild(el('p', { class: 'match-scores', text: r.what + ': ' + [0, 1].filter(function (t) { return r.side[t]; }).map(function (t) { return pairName(result.teams[t]) + ' +' + r.side[t]; }).join('') }));
      } else card.appendChild(el('p', { class: 'small', text: c.why }));
      card.appendChild(el('button', { class: 'primary wide', disabled: !c.ok, text: 'Add this hand', on: function () { var next = addHand(state, hand); ui.hand = null; ctx.save(next); } }));
      card.appendChild(el('button', { class: 'quiet once', text: 'Everyone passed twice: next dealer', on: function () { ui.hand = null; ctx.save(passDeal(state)); } }));
      box.appendChild(card);
    }
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Hands so far' }));
    if (!state.hands.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    state.hands.slice().reverse().forEach(function (h, i) {
      var r = handPoints(h, state.players);
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Hand ' + (state.hands.length - i) + ': ' + name(h.maker) + (h.alone ? ' alone' : '') + '. ' + r.what }),
        el('span', { class: 'small', text: [0, 1].filter(function (t) { return r.side[t]; }).map(function (t) { return pairName(result.teams[t]) + ' +' + r.side[t]; }).join('') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [el('button', { text: (state.actions || []).length && state.actions[state.actions.length - 1].pass ? 'Undo the pass' : 'Undo last hand', disabled: !state.hands.length && !(state.actions || []).length, on: function () { ui.hand = null; ctx.save(undo(state)); } })]));
    box.appendChild(log);
    return box;
  }

  var game = {
    id: 'euchre',
    name: 'Euchre',
    tagline: 'Pick trump with a partner and take three of five tricks. First to 10.',
    players: [4, 4],
    playersNote: 'Four players in two partnerships, partners sitting opposite.',
    minutes: '20 to 30',
    difficulty: 'the jacks take a hand to learn',
    teams: true,
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: true,
    options: [{ id: 'target', label: 'Play to', help: '10 is usual. 5 or 7 make a quicker game.', choices: [{ value: 10, label: '10 points' }, { value: 7, label: '7 points' }, { value: 5, label: '5 points' }] }],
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
