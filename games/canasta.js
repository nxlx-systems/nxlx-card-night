/* Canasta for Card Night Scorekeeper: classic Canasta. Four play in two partnerships; two or three play for themselves.
   `logic` has no screen work and is what the tests call; `screen` draws the score screen.
   Rules follow pagat.com (Classic Canasta), with Bicycle and Wikipedia as second sources, written in our own words. */
(function (root) {
  'use strict';

  var NATURAL = 500, MIXED = 300, RED = 100, ALL_RED = 800, OUT = 100, CONCEALED = 200, TARGET = 5000;
  var PACK_POINTS = 1180;                      // every card of both decks and the four jokers, red threes aside
  var LEAST_NATURAL = 35, LEAST_MIXED = 50;    // the cheapest seven cards that make each canasta

  /* Four players: seats are tapped going left, so partners are seats 1 and 3, and 2 and 4. Two or three: one side each. */
  function sides(players) {
    return players.length === 4 ? [[players[0], players[2]], [players[1], players[3]]] : players.map(function (p) { return [p]; });
  }
  function sideOf(players, p) {
    var at = -1;
    sides(players).forEach(function (s, i) { if (s.indexOf(p) >= 0) at = i; });
    return at;
  }
  /* What one card is worth, melded or held. Red threes are bonus cards and are counted apart. */
  function cardPoints(rank) {
    if (rank === 'Joker') return 50;
    if (rank === 'A' || rank === '2') return 20;
    if (['8', '9', '10', 'J', 'Q', 'K'].indexOf(rank) >= 0) return 10;
    return 5;
  }
  function worth(cards) { return cards.reduce(function (s, c) { return s + cardPoints(c.slice(0, -1)); }, 0); }
  /* The least a side's first meld of a hand must be worth, from its score as the hand begins. */
  function opening(total) { return total < 0 ? 15 : total < 1500 ? 50 : total < 3000 ? 90 : 120; }

  /* One side of a hand. s = {natural, mixed: canastas, red: red threes, down: card points melded, held: card points left in hand}.
     A side with nothing melded loses its red threes' value instead of gaining it. */
  function sideHand(s, out, concealed) {
    var lines = [], points = 0;
    function add(what, n) { points += n; lines.push({ what: what, points: n }); }
    if (s.natural) add(s.natural + (s.natural === 1 ? ' natural canasta' : ' natural canastas'), s.natural * NATURAL);
    if (s.mixed) add(s.mixed + (s.mixed === 1 ? ' mixed canasta' : ' mixed canastas'), s.mixed * MIXED);
    if (s.red) {
      var red = s.red === 4 ? ALL_RED : s.red * RED;
      add((s.red === 4 ? 'All 4 red threes' : s.red + (s.red === 1 ? ' red three' : ' red threes')) + (s.down > 0 ? '' : ', but nothing melded'), s.down > 0 ? red : -red);
    }
    if (out) add(concealed ? 'Went out concealed' : 'Went out', concealed ? CONCEALED : OUT);
    add('Cards melded', s.down);
    if (s.held) add('Cards left in hand', -s.held);
    return { points: points, lines: lines };
  }
  function handResult(hand, players) {
    var o = hand.out ? sideOf(players, hand.out) : -1;
    return hand.sides.map(function (s, i) { return sideHand(s, i === o, hand.concealed); });
  }

  function given(x) { return typeof x === 'number' && !isNaN(x); }
  function check(hand, players) {
    var S = hand.sides, n = sides(players).length, sum = 0, red = 0, bad = null;
    if (hand.out !== null && players.indexOf(hand.out) < 0) return { ok: false, why: 'Who went out?' };
    if (!S || S.length !== n || !S.every(function (s) { return given(s.down) && given(s.held); })) return { ok: false, why: 'Enter both card counts for every side (0 is fine).' };
    S.forEach(function (s) {
      [s.down, s.held].forEach(function (v) { if (v < 0 || v % 5 !== 0) bad = bad || 'Card points always end in 0 or 5, and are never below 0.'; });
      if (s.down < s.natural * LEAST_NATURAL + s.mixed * LEAST_MIXED) bad = bad || 'The cards melded are too few for that many canastas. Count the cards inside the canastas too.';
      sum += s.down + s.held; red += s.red;
    });
    if (bad) return { ok: false, why: bad };
    if (sum > PACK_POINTS) return { ok: false, why: 'Those cards add up to ' + sum + '. Both decks together hold ' + PACK_POINTS + '. Leave the bonuses out: the app adds them.' };
    if (red > 4) return { ok: false, why: 'There are only 4 red threes.' };
    if (hand.out !== null) {
      var s = S[sideOf(players, hand.out)];
      if (s.natural + s.mixed < 1) return { ok: false, why: 'A side needs a canasta before it can go out.' };
      if (players.length < 4 && s.held > 0) return { ok: false, why: 'The player who went out has no cards left in hand.' };
    }
    return { ok: true };
  }

  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: options.target || TARGET, hands: [] };
  }
  /* The game ends at the end of a hand in which a side reaches the target: the highest wins, and level at the top plays on. */
  function score(state) {
    var T = sides(state.players), side = T.map(function () { return 0; }), winner = null, rows = [], hi = 0;
    state.hands.forEach(function (h) {
      if (winner !== null) return;
      var r = handResult(h, state.players);
      r.forEach(function (x, i) { side[i] += x.points; });
      rows.push(r);
      hi = Math.max.apply(null, side);
      if (hi >= state.target && side.filter(function (x) { return x === hi; }).length === 1) winner = side.indexOf(hi);
    });
    var totals = {};
    T.forEach(function (s, i) { s.forEach(function (p) { totals[p] = side[i]; }); });
    return { totals: totals, side: side, sides: T, hands: rows, level: winner === null && hi >= state.target,
      winner: winner === null ? null : T[winner][0], winners: winner === null ? null : T[winner].slice() };
  }
  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  function copyHand(h) { return { out: h.out, concealed: !!h.concealed, sides: h.sides.map(function (s) { return { natural: s.natural, mixed: s.mixed, red: s.red, down: s.down, held: s.held }; }) }; }
  function blankHand(players) { return { out: undefined, concealed: false, sides: sides(players).map(function () { return { natural: 0, mixed: 0, red: 0, down: undefined, held: undefined }; }) }; }
  function addHand(state, hand) {
    if (score(state).winner !== null || !check(hand, state.players).ok) return state;
    var h = copyHand(hand);
    if (h.out === null) h.concealed = false;
    h.dealer = state.dealer;
    return copy(state, { hands: state.hands.concat([h]), dealer: (state.dealer + 1) % state.players.length });
  }
  function undo(state) {
    if (!state.hands.length) return state;
    return copy(state, { hands: state.hands.slice(0, -1), dealer: state.hands[state.hands.length - 1].dealer });
  }
  function signed(n) { return (n > 0 ? '+' : '') + n; }
  function progress(state) { return 'Hand ' + (state.hands.length + 1) + ', to ' + state.target; }
  function details(detail, nameOf) {
    if (!detail || !Array.isArray(detail.hands)) return [];
    var s = score(detail);
    return s.hands.map(function (row, i) {
      return 'Hand ' + (i + 1) + ': ' + s.sides.map(function (side, t) {
        return side.map(nameOf).join(' and ') + ' ' + signed(row[t].points) + ' (' + row[t].lines.map(function (l) { return l.what.toLowerCase() + ' ' + signed(l.points); }).join(', ') + ')';
      }).join('. ') + '.';
    });
  }

  /* ---------- the worked example: opening, a canasta, and three hands counted ---------- */
  function exampleSteps() {
    var P = ['Ana', 'Ben', 'Cy', 'Dee'], T = sides(P), tn = function (i) { return T[i].join(' and '); }, steps = [], z = {};
    z[tn(0)] = 0; z[tn(1)] = 0;
    var first = ['KH', 'KS', 'KD', '9C', '9D', '2S'], can = ['KH', 'KS', 'KD', 'KC', 'KC', 'KS', 'KH'];
    steps.push({ title: 'The first meld', label: 'Ana lays down:', cards: first, scored: false, totals: z,
      text: 'Ana and Cy play Ben and Dee. Both sides are at 0, so a side\'s first [melds|meld] of the hand must be worth at least ' + opening(0) + '. Ana lays three kings (30) and two 9s with a [wild] {2S} (40): ' + worth(first) + ' in all. That opens for Cy too.' });
    steps.push({ title: 'A natural canasta', label: 'The kings, later on:', cards: can, scored: false, totals: z,
      text: 'Ana and Cy keep adding kings until there are seven: a [canasta]. With no wild card in it, it is a [natural] one, worth ' + NATURAL + ' at the end of the hand, besides ' + worth(can) + ' for the cards themselves. Now their side may go out.' });
    var hands = [
      { out: 'Ana', concealed: false, sides: [{ natural: 1, mixed: 1, red: 2, down: 285, held: 25 }, { natural: 0, mixed: 1, red: 1, down: 160, held: 75 }] },
      { out: 'Ben', concealed: false, sides: [{ natural: 0, mixed: 0, red: 1, down: 0, held: 140 }, { natural: 0, mixed: 1, red: 0, down: 120, held: 45 }] },
      { out: 'Cy', concealed: true, sides: [{ natural: 1, mixed: 0, red: 0, down: 150, held: 60 }, { natural: 0, mixed: 0, red: 0, down: 90, held: 110 }] }];
    var state = { players: P, target: TARGET, hands: [] }, said = [
      'Ana goes out. Her side has the kings, a [mixed] canasta and two [red threes|red]. Their melded cards add up to 285, and Cy still holds 25. Ben and Dee have one mixed canasta and one red three.',
      'Next hand, Ben goes out early. Ana and Cy have not melded anything, so their [red three|red] counts against them, and so do all the cards they hold.',
      'Then Cy goes out [concealed]: seven queens and four aces, all in one turn, with nothing laid down before. That is worth ' + CONCEALED + '. Ana still holds 60.'];
    hands.forEach(function (h, i) {
      state.hands.push(h);
      var s = score(state), tot = {}, lines = [];
      T.forEach(function (x, t) { tot[tn(t)] = s.side[t]; s.hands[i][t].lines.forEach(function (l) { lines.push({ who: tn(t), what: l.what, points: l.points }); }); });
      var more = i === 2 ? ' At ' + s.side[0] + ' points, Ana and Cy need ' + opening(s.side[0]) + ' to open the next hand. Ben and Dee, at ' + s.side[1] + ', need ' + opening(s.side[1]) + '.' : '';
      steps.push({ title: ['Counting a hand', 'Caught with nothing melded', 'Going out concealed'][i], text: said[i] + more, lines: lines, totals: tot });
    });
    return { intro: 'A first meld, a canasta, and three hands counted: a usual one, one where a side is caught with nothing down, and one where a player goes out all at once.', steps: steps,
      check: { first: worth(first), canasta: worth(can), totals: steps.slice(2).map(function (s) { return s.totals; }) } };
  }

  var GLOSSARY = {
    meld: { word: 'Meld', means: 'Three or more cards of the same rank laid face up, such as {KH} {KS} {KD}. Suits do not matter, and there are no runs.' },
    canasta: { word: 'Canasta', means: 'A meld of seven cards or more. Your side needs one to go out.' },
    natural: { word: 'Natural canasta', means: 'A canasta with no wild cards. Worth 500. It is often stacked with a red card on top.' },
    mixed: { word: 'Mixed canasta', means: 'A canasta with one, two or three wild cards. Worth 300. It is often stacked with a black card on top.' },
    wild: { word: 'Wild card', means: 'A joker or any 2. It can stand for any rank from 4 up to ace.' },
    red: { word: 'Red three', means: 'A bonus card, {3H} or {3D}. Worth 100, or 800 for all four, but only if your side has melded. If not, it counts against you.' },
    black: { word: 'Black three', means: 'Discard {3S} or {3C} and the next player cannot take the pile. Black threes can only be melded in the turn you go out, three or four together with no wild cards.' },
    pile: { word: 'Discard pile', means: 'The face-up pile. When you take it, you take all of it.' },
    frozen: { word: 'Frozen', means: 'A discard pile that can only be taken with two natural cards from your hand that match the top card.' },
    concealed: { word: 'Concealed', means: 'Going out in one turn, canasta included, when you have not laid down any cards before. Worth 200 in place of 100.' },
    partner: { word: 'Partner', means: 'The player sitting opposite you. Partners build the same melds and share one score.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Canasta is a game of collecting. You lay down [melds|meld], three or more cards of the same rank, and build them up to seven: a [canasta].',
        'It is best with four players in two partnerships, your [partner] sitting opposite you. Two or three can play too, each for themselves.',
        'A hand ends when someone goes out by getting rid of all their cards. The first side to 5000 points wins.'
      ] },
      { title: 'What you need', body: [
        'Two ordinary decks shuffled together, with their four jokers: 108 cards. The jokers and all the 2s are [wild].',
        'What each card is worth:',
        { points: [['Joker', '50'], ['Ace, 2', '20'], ['King down to 8', '10'], ['7 down to 4, and [black threes|black]', '5']] },
        '[Red threes|red] are bonus cards, counted on their own.'
      ] },
      { title: 'The deal', body: [
        { list: ['Four players: 11 cards each.', 'Three players: 13 cards each.', 'Two players: 15 cards each.'] },
        'The rest is the stock, face down. Turn its top card face up to start the [discard pile|pile]. If that is a wild card or a red three, the pile starts [frozen]: turn more cards onto it until an ordinary card shows.',
        'Lay any [red three|red] you are dealt face up in front of you and draw another card in its place. Do the same whenever you draw one later.'
      ] },
      { title: 'Your turn', body: [
        'The player on the dealer\'s left starts, and turns go to the left. Draw one card from the stock (two cards when two or three play), or take the whole [discard pile|pile]. Then meld if you want to, and discard one card.',
        'A [meld] needs at least two natural cards and may hold at most three [wild] cards. You and your partner add to the same melds.',
        'Your side\'s first melds of a hand must be worth enough, going by your score:',
        { points: [['Below 0', '15'], ['0 to 1495', '50'], ['1500 to 2995', '90'], ['3000 or more', '120']] },
        'To take the pile, you must use its top card at once: with two matching cards from your hand, with one matching card and a wild card, or on a meld your side already has.',
        'The pile is [frozen] for your side until you have melded, and for everyone once a wild card is in it. Then only two matching natural cards from your hand will do. A pile topped by a wild card or a [black three|black] cannot be taken.',
        { tip: 'In the app, the score card shows what each side needs to open this hand.' }
      ] },
      { title: 'Going out', body: [
        'You may go out once your side has a [canasta]. With two players, you need two. Meld all your cards, or all but one and discard the last.',
        'If your side has no canasta yet, you must always keep at least one card.',
        'Before going out, you may ask your partner, "May I go out?" You have to do as they say.',
        'If you have not laid down a single card before, and go out all in one turn with a whole canasta, you are [concealed].',
        'If the stock runs out, play goes on only while each player can take the last discard. Then the hand ends and nobody gets the bonus for going out.'
      ] },
      { title: 'Scoring and winning', body: [
        'At the end of a hand, each side adds up:',
        { points: [['Each [natural] canasta', '500'], ['Each [mixed] canasta', '300'], ['Each [red three|red]', '100'], ['All four red threes', '800'], ['Going out', '100'], ['Going out [concealed]', '200'], ['Every card melded', 'its worth'], ['Every card left in hand', 'its worth, off']] },
        'The cards inside a canasta count as melded cards too. If a side has melded nothing, its red threes are taken off instead.',
        'When a side reaches 5000 at the end of a hand, the highest score wins. If the top is level, play another hand.',
        { tip: 'To count cards quickly, make piles worth 100: ten 10s, or five aces and 2s, or two jokers. In the app, enter the card points and tap the rest. It adds the bonuses.' }
      ] }
    ]
  };

  var logic = { sides: sides, cardPoints: cardPoints, worth: worth, opening: opening, sideHand: sideHand, handResult: handResult, check: check, newGame: newGame, score: score,
    addHand: addHand, undo: undo, progress: progress, exampleSteps: exampleSteps };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, ui = ctx.ui, result = score(state), over = result.winner !== null, box = el('div'), P = state.players;
    function name(p) { return ctx.player(p).name; }
    function sideName(side) { return side.map(name).join(' and '); }
    if (!ui.hand || ui.handFor !== state.hands.length) { ui.hand = ui.again || blankHand(P); ui.again = null; ui.handFor = state.hands.length; }
    var hand = ui.hand;

    if (over) {
      var rest = result.sides.map(function (s, i) { return i; }).filter(function (i) { return result.sides[i].indexOf(result.winner) < 0; });
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: sideName(result.winners) + (result.winners.length > 1 ? ' win, ' : ' wins, ') + result.totals[result.winner] + ' to ' + rest.map(function (i) { return result.side[i]; }).join(' and ') + '.' }),
        el('div', { class: 'row' }, [el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })])
      ]));
    }
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + (state.hands.length + 1) + '. First to ' + state.target + '. ' + name(P[state.dealer]) + ' deals.' }));
    result.sides.forEach(function (side, i) {
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(side[0]).color }),
        el('span', { class: 'player-name', text: sideName(side) }),
        el('span', { class: 'player-score', text: String(result.side[i]) }),
        el('span', { class: 'player-left', text: over ? '' : (side.length > 1 ? 'Need ' : 'Needs ') + opening(result.side[i]) + ' to open this hand' }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + Math.max(0, Math.min(100, result.side[i] / state.target * 100)) + '%;background:' + ctx.player(side[0]).color })])
      ]));
    });
    if (result.level) totals.appendChild(el('p', { class: 'small', text: 'Level at the top: play another hand.' }));
    box.appendChild(totals);

    if (!over) {
      var card = el('section', { class: 'card' }), preview = el('div');
      /* The count is redrawn on its own while typing, so the number box keeps its place and its keyboard. */
      var showCount = function (loud) {
        preview.textContent = '';
        var c = check(hand, P);
        if (!c.ok) { preview.appendChild(el('p', { class: loud ? 'warn' : 'small', role: loud ? 'alert' : null, text: c.why })); return; }
        preview.appendChild(el('div', { class: 'cap filter-cap', text: 'This hand' }));
        handResult(hand, P).forEach(function (r, i) {
          preview.appendChild(el('ul', { class: 'plain' }, r.lines.map(function (l) { return el('li', { class: 'line' }, [el('span', { text: l.what }), el('span', { class: 'num', text: signed(l.points) })]); })
            .concat([el('li', { class: 'line' }, [el('b', { text: sideName(result.sides[i]) }), el('b', { class: 'num', text: signed(r.points) })])])));
        });
      };
      var numberBox = function (label, s, field) {
        var input = el('input', { type: 'number', inputMode: 'numeric', min: '0', step: '5', value: s[field] === undefined ? '' : String(s[field]), label: label, class: 'pts' });
        input.addEventListener('input', function () { s[field] = input.value === '' ? undefined : Number(input.value); showCount(); });
        return input;
      };
      var stepper = function (text, who, s, field, max) {
        var label = text.toLowerCase() + ' for ' + who + ', now ' + s[field];
        return el('div', { class: 'line' }, [el('span', { text: text }), el('span', { class: 'row stepper' }, [
          el('button', { text: '\u2212', key: 'fewer-' + field + who, label: 'Fewer ' + label, disabled: s[field] === 0, on: function () { s[field]--; ctx.redraw(); } }),
          el('span', { class: 'num', 'aria-live': 'polite', text: String(s[field]) }),
          el('button', { text: '+', key: 'more-' + field + who, label: 'More ' + label, disabled: s[field] >= max, on: function () { s[field]++; ctx.redraw(); } })])]);
      };
      card.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'At the end of the hand' }),
        el('span', { class: 'small', text: 'Card points: a joker is 50, an ace or 2 is 20, a king down to 8 is 10, a 7 or lower is 5. Leave out red threes.' + (P.length === 2 ? ' With two players, it takes two canastas to go out.' : '') })]));
      card.appendChild(el('div', { class: 'cap filter-cap', text: 'Who went out?' }));
      var row = el('div', { class: 'row' });
      P.forEach(function (p) {
        row.appendChild(el('button', { class: 'chip', pressed: hand.out === p, label: 'Went out: ' + name(p), on: function () { hand.out = hand.out === p ? undefined : p; ctx.redraw(); } },
          [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })]));
      });
      row.appendChild(el('button', { class: 'chip', pressed: hand.out === null, text: 'Nobody, the stock ran out', on: function () { hand.out = hand.out === null ? undefined : null; hand.concealed = false; ctx.redraw(); } }));
      card.appendChild(row);
      if (hand.out) card.appendChild(el('div', { class: 'row' }, [el('button', { class: 'chip', pressed: !!hand.concealed, text: 'Concealed, all in one turn', label: name(hand.out) + ' went out concealed, all in one turn', on: function () { hand.concealed = !hand.concealed; ctx.redraw(); } })]));
      var reds = hand.sides.reduce(function (n, s) { return n + s.red; }, 0);
      result.sides.forEach(function (side, i) {
        var s = hand.sides[i], who = sideName(side);
        card.appendChild(el('h2', { class: 'side-head', text: who }));
        card.appendChild(stepper('Natural canastas', who, s, 'natural', 9));
        card.appendChild(stepper('Mixed canastas', who, s, 'mixed', 9));
        card.appendChild(stepper('Red threes', who, s, 'red', s.red + 4 - reds));
        card.appendChild(el('div', { class: 'line' }, [el('span', { text: 'Points in cards melded' }), numberBox('Points in cards melded by ' + who, s, 'down')]));
        card.appendChild(el('div', { class: 'line' }, [el('span', { text: 'Points left in hand' }), numberBox('Points left in hand for ' + who, s, 'held')]));
      });
      showCount();
      card.appendChild(preview);
      card.appendChild(el('button', { class: 'primary wide', text: 'Add this hand', on: function () {
        if (!check(hand, P).ok) { showCount(true); return; }
        var next = addHand(state, hand); ui.hand = null; ctx.save(next);
      } }));
      box.appendChild(card);
    }
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'Hands so far' }));
    if (!state.hands.length) log.appendChild(el('div', { class: 'small', text: 'None yet.' }));
    var list = el('ul', { class: 'plain' });
    result.hands.slice().reverse().forEach(function (r, i) {
      var at = result.hands.length - 1 - i, h = state.hands[at];
      list.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Hand ' + (at + 1) + ': ' + (h.out ? name(h.out) + ' went out' + (h.concealed ? ' concealed' : '') : 'nobody went out') }),
        el('span', { class: 'small', text: result.sides.map(function (side, t) { return sideName(side) + ' ' + signed(r[t].points); }).join(', ') })]));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [el('button', { text: 'Undo last hand', disabled: !state.hands.length, on: function () { ui.again = copyHand(state.hands[state.hands.length - 1]); ui.hand = null; ctx.save(undo(state)); } })]));
    box.appendChild(log);
    return box;
  }

  var game = {
    id: 'canasta',
    name: 'Canasta',
    tagline: 'Collect seven of a kind, freeze the pile, go out in style. First to 5000.',
    players: [2, 4],
    playersNote: 'Best with four in two partnerships. Two or three play for themselves.',
    minutes: '60 to 90',
    difficulty: 'a few hands to learn',
    teams: true,
    teamsNote: 'With four, partners sit opposite: seats 1 and 3 play seats 2 and 4. Two or three play for themselves.',
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: true,
    options: [{ id: 'target', label: 'Play to', help: '5000 is usual. 3000 makes a shorter game.', choices: [{ value: 5000, label: '5000 points' }, { value: 3000, label: '3000 points' }] }],
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    details: details,
    goodState: function (m) { return Array.isArray(m.hands) && typeof m.target === 'number' && typeof m.dealer === 'number' && m.players.length >= 2 && m.players.length <= 4; },
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
