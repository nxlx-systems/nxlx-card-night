/* Cribbage for Card Night Scorekeeper.
   Two halves: `logic` has no screen work and is what the tests call; `screen` draws the score screen. */
(function (root) {
  'use strict';

  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  var SUITS = ['Spades', 'Hearts', 'Diamonds', 'Clubs'];
  var SUIT_MARKS = ['♠︎', '♥︎', '♦︎', '♣︎'];
  var TARGET = 121;

  /* Things that score during the play of the cards. */
  var PEG = [
    { id: 'fifteen', name: 'Fifteen', points: 2, help: 'The running count reached exactly 15.' },
    { id: 'thirtyone', name: 'Thirty-one', points: 2, help: 'The running count reached exactly 31.' },
    { id: 'pair', name: 'Pair', points: 2, help: 'You played a card of the same rank as the one before.' },
    { id: 'three', name: 'Three of a kind', points: 6, help: 'The third card of the same rank in a row.' },
    { id: 'four', name: 'Four of a kind', points: 12, help: 'The fourth card of the same rank in a row.' },
    { id: 'run3', name: 'Run of 3', points: 3, help: 'The last three cards played make a sequence, in any order.' },
    { id: 'run4', name: 'Run of 4', points: 4, help: 'The last four cards played make a sequence, in any order.' },
    { id: 'run5', name: 'Run of 5', points: 5, help: 'The last five cards played make a sequence, in any order.' },
    { id: 'run6', name: 'Run of 6', points: 6, help: 'The last six cards played make a sequence, in any order. Rare.' },
    { id: 'run7', name: 'Run of 7', points: 7, help: 'The last seven cards played make a sequence, in any order. The longest possible.' },
    { id: 'go', name: 'Go', points: 1, help: 'The other player could not play without passing 31. Not as well as Thirty-one: 31 scores 2 instead.' },
    { id: 'last', name: 'Last card', points: 1, help: 'You played the very last card of the hand. Not if it made 31: that scores 2 instead.' },
    { id: 'heels', name: 'Jack turned up', points: 2, help: 'The starter card is a jack. The dealer scores 2 (his heels).' }
  ];

  function combos(list, k) {
    if (k === 0) return [[]];
    if (list.length < k) return [];
    var head = list[0], rest = list.slice(1);
    return combos(rest, k - 1).map(function (c) { return [head].concat(c); }).concat(combos(rest, k));
  }
  function rankName(card) { return RANKS[card.r - 1]; }
  function cardValue(card) { return Math.min(card.r, 10); }

  /* Count a hand of four cards with the starter. A card is {r: 1..13, s: 0..3}.
     Returns {total, lines: [{what, points}]} so every point has its reason. */
  function countHand(hand, starter, isCrib) {
    var all = hand.concat([starter]), lines = [], k;
    for (k = 2; k <= 5; k++) {
      combos(all, k).forEach(function (c) {
        var sum = c.reduce(function (s, x) { return s + cardValue(x); }, 0);
        if (sum === 15) lines.push({ what: 'Fifteen: ' + c.map(rankName).join(' + '), points: 2 });
      });
    }
    combos(all, 2).forEach(function (c) {
      if (c[0].r === c[1].r) lines.push({ what: 'Pair of ' + rankName(c[0]) + 's', points: 2 });
    });
    for (k = 5; k >= 3; k--) {
      var runs = combos(all, k).filter(function (c) {
        var r = c.map(function (x) { return x.r; }).sort(function (a, b) { return a - b; });
        return r.every(function (v, i) { return i === 0 || v === r[i - 1] + 1; });
      });
      if (runs.length) {
        runs.forEach(function (c) {
          var sorted = c.slice().sort(function (a, b) { return a.r - b.r; });
          lines.push({ what: 'Run of ' + k + ': ' + sorted.map(rankName).join(' '), points: k });
        });
        break;
      }
    }
    var handFlush = hand.every(function (c) { return c.s === hand[0].s; });
    if (handFlush && starter.s === hand[0].s) lines.push({ what: 'Flush: all five cards are ' + SUITS[starter.s], points: 5 });
    else if (handFlush && !isCrib) lines.push({ what: 'Flush: the four hand cards are ' + SUITS[hand[0].s], points: 4 });
    if (hand.some(function (c) { return c.r === 11 && c.s === starter.s; })) {
      lines.push({ what: 'Jack in the hand matches the starter suit (his nobs)', points: 1 });
    }
    return { total: lines.reduce(function (s, l) { return s + l.points; }, 0), lines: lines };
  }

  /* A hand or crib can never count 19, 25, 26, 27, or more than 29. */
  /* Out of range entirely: never saved, even with "Save anyway". */
  function impossibleHandScore(n) { return !(n >= 0 && n <= 29) || Math.floor(n) !== n; }
  function oddHandScore(n) {
    if (n < 0) return 'A score cannot be less than 0.';
    if (n > 29) return 'No hand can count more than 29.';
    if (n === 19 || n === 25 || n === 26 || n === 27) return 'No hand can count exactly ' + n + '.';
    return null;
  }

  function newGame(playerIds, options) {
    options = options || {};
    return { v: 1, players: playerIds.slice(), dealer: options.dealer || 0, target: TARGET, hand: 1, stage: 'play', entries: [] };
  }

  /* Totals, the winner, and how big the win was. The first player to reach the target wins,
     and nothing after that counts. */
  function score(state) {
    var totals = {}, winner = null;
    state.players.forEach(function (p) { totals[p] = 0; });
    state.entries.forEach(function (e) {
      if (winner !== null) return;
      totals[e.p] = Math.min(state.target, totals[e.p] + e.pts);
      if (totals[e.p] >= state.target) winner = e.p;
    });
    var skunk = null;
    if (winner !== null) {
      var best = Math.max.apply(null, state.players.filter(function (p) { return p !== winner; }).map(function (p) { return totals[p]; }));
      if (best < 61) skunk = 'double skunk'; else if (best < 91) skunk = 'skunk';
    }
    return { totals: totals, winner: winner, skunk: skunk };
  }

  function copy(state, changes) {
    var out = {}, k;
    for (k in state) out[k] = state[k];
    for (k in changes) out[k] = changes[k];
    return out;
  }
  /* entry: {p, pts, why, kind: 'play' | 'hand' | 'crib' | 'manual', lines?} */
  function addEntry(state, entry) {
    if (score(state).winner !== null) return state;
    if (state.players.indexOf(entry.p) < 0 || !(entry.pts >= 0)) return state;
    var e = { p: entry.p, pts: entry.pts, why: entry.why, kind: entry.kind, hand: state.hand };
    if (entry.lines) e.lines = entry.lines;
    return copy(state, { entries: state.entries.concat([e]) });
  }
  /* Undo takes back the last step. Once a new hand is dealt and nothing is scored in it yet, the last
     step is the deal itself, so undo goes back to the hand before, with its dealer and stage. */
  function canUndo(state) { return (state.deals || []).length > 0 || state.entries.some(function (e) { return e.hand === state.hand; }) || (state.hand === 1 && state.entries.length > 0); }
  function undo(state) {
    var deals = state.deals || [];
    var scoredNow = state.entries.some(function (e) { return e.hand === state.hand; });
    if (!scoredNow && deals.length) {
      var back = deals[deals.length - 1];
      return copy(state, { hand: state.hand - 1, dealer: back.dealer, stage: back.stage, deals: deals.slice(0, -1) });
    }
    if (!scoredNow && state.hand > 1) return state;   // a game saved before deals were kept: nothing in this hand to take back
    if (!state.entries.length) return state;
    return copy(state, { entries: state.entries.slice(0, -1) });
  }
  function setStage(state, stage) { return copy(state, { stage: stage }); }
  function nextHand(state) {
    var deals = (state.deals || []).concat([{ dealer: state.dealer, stage: state.stage }]);
    return copy(state, { hand: state.hand + 1, stage: 'play', dealer: (state.dealer + 1) % state.players.length, deals: deals });
  }
  function setDealer(state, index) { return copy(state, { dealer: index }); }

  /* Who counts, in order, once play is over: left of the dealer first, the dealer last, then the dealer's crib. */
  function showOrder(state) {
    var n = state.players.length, order = [], i;
    for (i = 1; i <= n; i++) order.push({ p: state.players[(state.dealer + i) % n], kind: 'hand' });
    order.push({ p: state.players[state.dealer], kind: 'crib' });
    return order.map(function (o) {
      /* A deal has one crib, whoever is marked as dealer now. */
      o.done = state.entries.some(function (e) { return e.hand === state.hand && e.kind === o.kind && (o.kind === 'crib' || e.p === o.p); });
      return o;
    });
  }

  /* One short line for the shelf: how far along this game is. */
  function progress(state) { return 'Hand ' + state.hand + (state.stage === 'show' ? ', counting the hands' : ''); }

  var logic = {
    RANKS: RANKS, SUITS: SUITS, PEG: PEG, TARGET: TARGET,
    countHand: countHand, pegPoints: pegPoints, exampleSteps: exampleSteps, oddHandScore: oddHandScore, impossibleHandScore: impossibleHandScore, newGame: newGame, score: score,
    addEntry: addEntry, undo: undo, setStage: setStage, nextHand: nextHand, setDealer: setDealer, showOrder: showOrder, progress: progress
  };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, result = score(state);
    var ui = ctx.ui; // kept by the shell between draws: {active, count, cards, slot, manual, starter}
    if (!ui.active || state.players.indexOf(ui.active) < 0) ui.active = state.players[(state.dealer + 1) % state.players.length];
    var over = result.winner !== null;
    var box = el('div');
    function name(p) { return ctx.player(p).name; }
    function change(next) { ctx.save(next); }

    if (over) {
      var text = name(result.winner) + ' wins' + (result.skunk ? ', a ' + result.skunk : '') + '.';
      box.appendChild(el('div', { class: 'banner', role: 'status' }, [
        el('div', { class: 'banner-title', text: text }),
        result.skunk ? el('div', { class: 'small', text: result.skunk === 'skunk' ? 'A skunk: nobody else reached 91.' : 'A double skunk: nobody else reached 61.' }) : null,
        el('div', { class: 'row' }, [
          el('button', { class: 'primary', text: 'Play again', on: function () { ctx.playAgain(); } }),
          el('button', { text: 'Back to the games', on: function () { ctx.leave(); } })
        ])
      ]));
    }

    /* totals */
    var totals = el('section', { class: 'card' });
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + state.hand + '. First to ' + state.target + '.' }));
    state.players.forEach(function (p, i) {
      var t = result.totals[p], isDealer = i === state.dealer;
      totals.appendChild(el('div', { class: 'player' }, [
        el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }),
        el('span', { class: 'player-name' }, [el('span', { text: name(p) }), isDealer ? el('span', { class: 'tag', text: 'Dealer' }) : null]),
        el('span', { class: 'player-score', text: String(t) }),
        el('span', { class: 'player-left', text: over ? '' : (state.target - t) + ' to go' }),
        el('span', { class: 'track' }, [el('span', { class: 'track-fill', style: 'width:' + (t / state.target * 100) + '%;background:' + ctx.player(p).color })])
      ]));
    });
    box.appendChild(totals);

    if (!over && state.stage === 'play') {
      var play = el('section', { class: 'card' });
      play.appendChild(el('div', { class: 'step focus-here', tabIndex: -1 }, [el('span', { class: 'step-now', text: 'Now: the play' }), el('span', { class: 'small', text: 'Take turns laying a card and saying the running count. Tap anything that scores.' })]));
      play.appendChild(el('div', { class: 'cap', text: 'Who scored?' }));
      var who = el('div', { class: 'row who' });
      state.players.forEach(function (p) {
        who.appendChild(el('button', { class: 'chip', pressed: ui.active === p, label: name(p) + ' scored', on: function () { ui.active = p; ctx.redraw(); } },
          [el('span', { class: 'dot', style: 'background:' + ctx.player(p).color }), el('span', { text: name(p) })]));
      });
      play.appendChild(who);
      play.appendChild(el('div', { class: 'cap', text: 'What did ' + name(ui.active) + ' score?' }));
      var grid = el('div', { class: 'grid' });
      PEG.forEach(function (g) {
        var who = g.id === 'heels' ? state.players[state.dealer] : ui.active; // the jack turned up always goes to the dealer
        grid.appendChild(el('button', { class: 'tile', title: g.help, on: function () { change(addEntry(state, { p: who, pts: g.points, why: g.name, kind: 'play' })); } }, [
          el('span', { text: g.id === 'heels' ? g.name + ' (' + name(who) + ' deals)' : g.name }), el('span', { class: 'num', text: '+' + g.points })
        ]));
      });
      play.appendChild(grid);
      play.appendChild(el('details', null, [el('summary', { text: 'What do these mean?' }), el('ul', { class: 'plain' }, PEG.map(function (g) {
        return el('li', null, [el('b', { text: g.name + ' (' + g.points + '): ' }), el('span', { text: g.help })]);
      }))]));
      play.appendChild(el('button', { class: 'primary wide', text: 'All cards played: count the hands', on: function () { ui.focusWanted = true; change(setStage(state, 'show')); } }));
      box.appendChild(play);
    }

    if (!over && state.stage === 'show') {
      /* The show is a walk: the app opens each hand in the right order, so nobody has to pick whose turn it is. */
      var show = el('section', { class: 'card' });
      var order = showOrder(state);
      var next = order.filter(function (o) { return !o.done; })[0];
      show.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: the show' }), el('span', { class: 'small', text: 'Each hand is counted with the starter card. The app takes you through them in order.' })]));
      order.forEach(function (o) {
        var label = o.kind === 'crib' ? 'The crib (' + name(o.p) + ')' : name(o.p) + "'s hand";
        var made = state.entries.filter(function (e) { return e.hand === state.hand && e.kind === o.kind && (o.kind === 'crib' || e.p === o.p); }).pop();
        show.appendChild(el('div', { class: 'line' }, [
          el('span', { text: label }),
          o.done ? el('span', { class: 'num', text: 'Counted +' + made.pts })
            : o === next ? el('span', { class: 'tag', text: 'Now' })
            : el('span', { class: 'small', text: 'After that' })
        ]));
      });
      if (next) {
        var key = state.hand + ':' + next.kind + ':' + next.p;
        if (!ui.count || ui.count.key !== key) {
          var kept = ui.starter && ui.starter.hand === state.hand ? { r: ui.starter.r, s: ui.starter.s } : null;
          ui.count = { key: key, p: next.p, kind: next.kind, step: order.indexOf(next) + 1, of: order.length };
          ui.cards = [null, null, null, null, kept]; ui.slot = 0; ui.manual = ''; ui.manualWarn = null;
        }
        counter(show);
      } else {
        ui.count = null;
        show.appendChild(el('button', { class: 'primary wide focus-here', text: 'Next hand: ' + name(state.players[(state.dealer + 1) % state.players.length]) + ' deals', on: function () { ui.focusWanted = true; change(nextHand(state)); } }));
      }
      show.appendChild(el('button', { class: 'quiet', text: 'Back to the play', on: function () { ui.count = null; ui.focusWanted = true; change(setStage(state, 'play')); } }));
      if (ui.skipping !== undefined && ui.skipping !== false && ui.skipping !== state.hand) ui.skipping = false;
      if (next && !ui.skipping) show.appendChild(el('button', { class: 'quiet', text: 'Deal the next hand without counting the rest', on: function () { ui.skipping = state.hand; ctx.redraw(); } }));
      if (next && ui.skipping) {
        show.appendChild(el('button', { class: 'quiet', text: 'Keep counting', on: function () { ui.skipping = false; ctx.redraw(); } }));
        show.appendChild(el('button', { class: 'quiet', text: 'Yes, deal the next hand', on: function () { ui.skipping = false; ui.count = null; ui.focusWanted = true; change(nextHand(state)); } }));
        show.appendChild(el('p', { class: 'warn', role: 'alert', text: 'The hands not counted yet will score nothing. Undo last takes back the deal if you change your mind.' }));
      }
      box.appendChild(show);
    }

    /* what was scored */
    var log = el('section', { class: 'card' });
    log.appendChild(el('div', { class: 'cap', text: 'What was scored' }));
    if (!state.entries.length) log.appendChild(el('div', { class: 'small', text: 'Nothing yet.' }));
    var list = el('ul', { class: 'plain' });
    state.entries.slice().reverse().slice(0, 8).forEach(function (e) {
      var li = el('li', { class: 'line' }, [el('span', { text: name(e.p) + ': ' + e.why }), el('span', { class: 'num', text: '+' + e.pts })]);
      list.appendChild(li);
      if (e.lines && e.lines.length) list.appendChild(el('li', { class: 'small reasons', text: e.lines.map(function (l) { return l.what + ' (' + l.points + ')'; }).join('; ') }));
    });
    log.appendChild(list);
    log.appendChild(el('div', { class: 'row' }, [
      el('button', { text: 'Undo last', disabled: !canUndo(state), on: function () { change(undo(state)); } }),
      over || state.stage !== 'play' ? null : el('button', { class: 'once', text: 'Change dealer', on: function () { change(setDealer(state, (state.dealer + 1) % state.players.length)); } })
    ]));
    box.appendChild(log);
    return box;

    /* the hand counter */
    function counter(parent) {
      var c0 = ui.count, isCrib = c0.kind === 'crib', isDealer = c0.p === state.players[state.dealer];
      parent.appendChild(el('div', { class: 'cap count-cap focus-here', tabIndex: -1, text: 'Step ' + c0.step + ' of ' + c0.of + ': ' + (isCrib ? 'the crib, which is ' + name(c0.p) + "'s" : name(c0.p) + "'s hand") }));
      parent.appendChild(el('div', { class: 'small', text: isCrib ? 'The crib is a second hand for the dealer. Turn it over and count it the same way, except that a flush only counts if all five cards match.'
        : isDealer ? 'The dealer counts last.' : c0.step === 1 ? (state.players.length === 2 ? 'The player who did not deal counts first.' : 'The player to the left of the dealer counts first.') : 'Next around the table.' }));
      parent.appendChild(el('div', { class: 'small', text: 'Tap in the four cards, then the starter. Tap a rank, then a suit.' }));
      var slots = el('div', { class: 'slots' });
      ui.cards.forEach(function (c, i) {
        var label = c && c.s !== null ? RANKS[c.r - 1] + ' ' + SUIT_MARKS[c.s] : c ? RANKS[c.r - 1] + ' ?' : (i === 4 ? 'Starter' : 'Card ' + (i + 1));
        var red = c && (c.s === 1 || c.s === 2);
        slots.appendChild(el('button', { class: 'slot' + (red ? ' red' : '') + (c && c.s !== null ? ' filled' : ''), pressed: ui.slot === i, text: label,
          label: c && c.s !== null ? RANKS[c.r - 1] + ' of ' + SUITS[c.s] : (i === 4 ? 'Starter card, empty' : 'Card ' + (i + 1) + ', empty'),
          on: function () { ui.slot = i; ctx.redraw(); } }));
      });
      parent.appendChild(slots);
      var ranks = el('div', { class: 'ranks' });
      RANKS.forEach(function (r, i) {
        ranks.appendChild(el('button', { text: r, on: function () { var old = ui.cards[ui.slot]; ui.cards[ui.slot] = { r: i + 1, s: old ? old.s : null }; ctx.redraw(); } }));
      });
      parent.appendChild(ranks);
      var suits = el('div', { class: 'suits' });
      SUITS.forEach(function (s, i) {
        suits.appendChild(el('button', { class: i === 1 || i === 2 ? 'red' : '', text: SUIT_MARKS[i] + ' ' + s, on: function () {
          var c = ui.cards[ui.slot]; if (!c) return; c.s = i; if (ui.slot < 4) ui.slot++; ctx.redraw();
        } }));
      });
      parent.appendChild(suits);
      var full = ui.cards.every(function (c) { return c && c.s !== null; });
      var seen = {}, dup = false;
      ui.cards.forEach(function (c) { if (c && c.s !== null) { var key = c.r + '-' + c.s; if (seen[key]) dup = true; seen[key] = true; } });
      if (dup) parent.appendChild(el('div', { class: 'warn', role: 'alert', text: 'The same card is in there twice. Check the cards.' }));
      if (full && !dup) {
        var res = countHand(ui.cards.slice(0, 4), ui.cards[4], isCrib);
        var ul = el('ul', { class: 'plain' });
        if (!res.lines.length) ul.appendChild(el('li', { class: 'line' }, [el('span', { text: 'Nothing scores in this hand.' }), el('span', { class: 'num', text: '0' })]));
        res.lines.forEach(function (l) { ul.appendChild(el('li', { class: 'line' }, [el('span', { text: l.what }), el('span', { class: 'num', text: '+' + l.points })])); });
        parent.appendChild(ul);
        parent.appendChild(el('button', { class: 'primary wide', text: 'Add ' + res.total + ' to ' + name(c0.p), on: function () {
          var kind = c0.kind; ui.count = null; ui.focusWanted = true;
          ui.starter = { hand: state.hand, r: ui.cards[4].r, s: ui.cards[4].s };   // the starter is the same for every hand this deal
          change(addEntry(state, { p: c0.p, pts: res.total, why: kind === 'crib' ? 'Crib counted' : 'Hand counted', kind: kind, lines: res.lines }));
        } }));
      }
      /* or type the number yourself */
      var manual = el('details', null, [el('summary', { text: 'Counted it yourself? Enter the number' })]);
      var input = el('input', { type: 'number', inputMode: 'numeric', min: '0', max: '29', value: ui.manual || '', label: 'Points counted' });
      input.addEventListener('input', function () { ui.manual = input.value; });
      var odd = ui.manualWarn ? el('div', { class: 'warn', role: 'alert', text: ui.manualWarn + (ui.manualFixed ? '' : ' Check the count, or save it anyway.') }) : null;
      function saveManual(force) {
        var n = Number(input.value);
        if (input.value === '' || isNaN(n)) return;
        if (impossibleHandScore(n)) { ui.manualWarn = 'A hand counts a whole number from 0 to 29.'; ui.manualFixed = true; ui.manual = input.value; ctx.redraw(); return; }
        var problem = oddHandScore(n);
        if (problem && !force) { ui.manualWarn = problem; ui.manualFixed = false; ui.manual = input.value; ctx.redraw(); return; }
        var kind = c0.kind; ui.count = null; ui.manualWarn = null; ui.manual = ''; ui.focusWanted = true;
        change(addEntry(state, { p: c0.p, pts: n, why: (kind === 'crib' ? 'Crib' : 'Hand') + ' counted by hand', kind: kind }));
      }
      manual.appendChild(el('div', { class: 'row' }, [input, el('button', { text: 'Add', on: function () { saveManual(false); } }),
        ui.manualWarn && !ui.manualFixed ? el('button', { text: 'Save anyway', on: function () { saveManual(true); } }) : null]));
      if (odd) { manual.open = true; manual.appendChild(odd); }
      parent.appendChild(manual);
    }
  }


  /* ---------- the play: points for the card just laid ---------- */
  /* `laid` is every card laid since the count last went back to 0, oldest first. */
  function pegPoints(laid) {
    var lines = [], last = laid[laid.length - 1], k;
    if (!last) return lines;
    var countNow = laid.reduce(function (s, c) { return s + cardValue(c); }, 0);
    if (countNow === 15) lines.push({ what: 'Fifteen', points: 2 });
    if (countNow === 31) lines.push({ what: 'Thirty-one', points: 2 });
    var same = 1;
    for (k = laid.length - 2; k >= 0 && laid[k].r === last.r; k--) same++;
    if (same === 2) lines.push({ what: 'Pair of ' + rankName(last) + 's', points: 2 });
    if (same === 3) lines.push({ what: 'Three ' + rankName(last) + 's in a row', points: 6 });
    if (same === 4) lines.push({ what: 'Four ' + rankName(last) + 's in a row', points: 12 });
    for (k = laid.length; k >= 3; k--) {
      var r = laid.slice(-k).map(function (c) { return c.r; }).sort(function (a, b) { return a - b; });
      if (r.every(function (v, i) { return i === 0 || v === r[i - 1] + 1; })) { lines.push({ what: 'Run of ' + k, points: k }); break; }
    }
    return lines;
  }
  function parseCard(code) {
    var m = /^(10|[2-9AJQK])([SHDC])$/.exec(code);
    return { r: RANKS.indexOf(m[1]) + 1, s: 'SHDC'.indexOf(m[2]) };
  }

  /* ---------- the worked example: one deal between Ben and Ana ---------- */
  var EXAMPLE = {
    dealer: 'Ana', other: 'Ben',
    hands: { Ben: ['4C', '5D', '6H', 'JS'], Ana: ['6D', '7C', '8D', '9C'] },
    thrown: { Ben: ['KH', '2D'], Ana: ['QC', '10H'] },
    starter: '5S',
    play: [
      { who: 'Ben', card: '4C', say: 'Ben leads, because Ana dealt. A 4 is a safe lead: no single card can take the count from 4 to 15.' },
      { who: 'Ana', card: '6D', say: 'Ana lays a 6.' },
      { who: 'Ben', card: '5D', say: 'Ben\'s 5 brings the count to exactly 15. The last three cards, 4, 6 and 5, also make a [run]: the order they were laid in does not matter.' },
      { who: 'Ana', card: '7C', say: 'Ana\'s 7 makes the run longer: 4, 6, 5 and 7 are 4 5 6 7, a run of four.' },
      { who: 'Ben', card: '6H', say: 'Ben lays his 6. The last three cards, 5, 7 and 6, make a run again.' },
      { go: 'Ben', say: 'Ana holds an 8 and a 9. Either one would take the count past 31, so she says "[go]". Ben\'s last card is a jack, worth 10, so he cannot lay it either. Ben laid the last card, so he scores 1 for the go. The count goes back to 0.' },
      { who: 'Ana', card: '8D', say: 'Ana starts the new count, because Ben laid the last card before it.' },
      { who: 'Ben', card: 'JS', say: 'Ben lays his jack: 8 and 10 make 18.' },
      { who: 'Ana', card: '9C', say: 'No points: 8, jack, 9 is not a run, because a run cannot have a gap.' },
      { last: 'Ana', say: 'Ana laid the very last card of the play, so she scores 1.' }
    ]
  };
  function exampleSteps() {
    var totals = { Ben: 0, Ana: 0 }, steps = [], laid = [], table = [], starter = parseCard(EXAMPLE.starter);
    function snap(step) { step.totals = { Ben: totals.Ben, Ana: totals.Ana }; steps.push(step); }
    function add(who, lines) { lines.forEach(function (l) { l.who = who; totals[who] += l.points; }); return lines; }
    snap({ title: 'The deal', scored: false, label: 'Ben keeps', cards: EXAMPLE.hands.Ben,
      text: 'Ana [deals|dealer] six cards each. Ben keeps {4C} {5D} {6H} {JS}, which work well together, and puts {KH} {2D} into Ana\'s [crib]. Ana keeps {6D} {7C} {8D} {9C}, a long run, and puts {QC} {10H} into her own crib.' });
    snap({ title: 'The starter', scored: false, cards: [EXAMPLE.starter],
      text: 'Ben [cuts|cut] the deck and Ana turns up the top card: the [starter], {5S}. It is not a jack, so no one scores yet. Everyone counts the starter with their hand at the end.' });
    EXAMPLE.play.forEach(function (p) {
      if (p.card) {
        laid.push(parseCard(p.card)); table.push(p.card);
        var countNow = laid.reduce(function (s, c) { return s + cardValue(c); }, 0);
        snap({ title: p.who + ' lays ' + ({ J: 'a jack', Q: 'a queen', K: 'a king', A: 'an ace', '8': 'an 8' }[p.card.slice(0, -1)] || 'a ' + p.card.slice(0, -1)), text: p.say, label: 'Laid since the count began:', cards: table.slice(), count: countNow, lines: add(p.who, pegPoints(laid)) });
      } else if (p.go) {
        snap({ title: 'Go', text: p.say, lines: add(p.go, [{ what: 'Go', points: 1 }]) });
        laid = []; table = [];
      } else {
        snap({ title: 'Last card', text: p.say, lines: add(p.last, [{ what: 'Last card', points: 1 }]) });
      }
    });
    function show(who, codes, isCrib, title, say) {
      var res = countHand(codes.map(parseCard), starter, isCrib);
      snap({ title: title, text: say, label: 'With the starter:', cards: codes.concat([EXAMPLE.starter]), lines: add(who, res.lines.map(function (l) { return { what: l.what, points: l.points }; })) });
    }
    show('Ben', EXAMPLE.hands.Ben, false, 'Ben counts his hand', 'Now the [show]. Ben did not deal, so he counts first. He has two 5s, one in his hand and the starter, so each fifteen can be made once with each 5, and so can the run 4 5 6. That is why some lines look the same: each uses a different 5. His jack is a spade, the same suit as the starter, so he also scores 1 for [his nobs|nobs].');
    show('Ana', EXAMPLE.hands.Ana, false, 'Ana counts her hand', 'Ana counts next, because the dealer counts last. The starter turns her 6 7 8 9 into a run of five.');
    show('Ana', EXAMPLE.thrown.Ben.concat(EXAMPLE.thrown.Ana), true, 'Ana counts the crib', 'Last, Ana turns over the crib and counts it with the starter, as a hand of her own. Each card worth 10 makes 15 with the 5.');
    steps[steps.length - 1].text += ' After one deal it is Ben ' + totals.Ben + ', Ana ' + totals.Ana + '. Ben deals the next hand.';
    return { intro: 'One whole deal between Ben and Ana, from the deal to the crib. Ana deals. Tap Next step to play it through.', steps: steps };
  }

  /* ---------- the learning pages, in our own words ---------- */
  var GLOSSARY = {
    dealer: { word: 'Dealer', means: 'The player who shares out the cards this hand. The deal moves one player to the left each hand. The dealer owns the crib.' },
    crib: { word: 'Crib', means: 'A spare hand of four cards, made of the cards the players put aside after the deal (with three players, one card comes straight from the deck). It belongs to the dealer and is counted last.' },
    cut: { word: 'Cut', means: 'Lift part of the deck off the top, so the card below can be turned over.' },
    starter: { word: 'Starter', means: 'The card turned face up after the cut. It counts as a fifth card in every hand and in the crib.' },
    heels: { word: 'His heels', means: 'When the starter is a jack, the dealer scores 2 straight away.' },
    count: { word: 'Running count', means: 'The total of the cards laid since the count last went back to 0. It can never go past 31.' },
    go: { word: 'Go', means: 'What you say when you cannot lay a card without taking the count past 31. The last player to lay a card scores 1.' },
    fifteen: { word: 'Fifteen', means: 'Cards whose values add up to exactly 15, such as {7C} {8D}, or {5H} {KS}. Worth 2.' },
    pair: { word: 'Pair', means: 'Two cards of the same rank, such as {9H} {9S}. Worth 2. A queen and a king are not a pair, even though both are worth 10.' },
    run: { word: 'Run', means: 'Three or more cards in order, with no gaps, such as {3C} {4H} {5S}. Suits do not matter. Worth 1 point for each card.' },
    flush: { word: 'Flush', means: 'All four cards of a hand in the same suit. Worth 4, or 5 if the starter matches too. In the crib, a flush only counts if all five cards are one suit, for 5.' },
    nobs: { word: 'His nobs', means: 'A jack in your hand of the same suit as the starter. Worth 1.' },
    show: { word: 'The show', means: 'The part of each hand after the play, when everyone counts their cards with the starter.' },
    play: { word: 'The play', means: 'The part of each hand where players take turns laying cards and keeping the running count.' },
    skunk: { word: 'Skunk', means: 'Winning by a lot: the loser has not reached 91. Below 61 it is a double skunk.' },
    board: { word: 'Cribbage board', means: 'A wooden board with holes and pegs, the usual way to keep score. This app does the same job.' },
    peg: { word: 'Pegging', means: 'Scoring points, from moving a peg along the board. Points in the play are often called pegging.' }
  };
  var LEARN = {
    glossary: GLOSSARY,
    pages: [
      { title: 'The idea', body: [
        'Cribbage is a race to 121 points for two or three players.',
        'You score in two ways. In [the play|play], you take turns laying cards and score for making totals of 15 or 31, pairs and runs. In [the show|show], you count the cards in your hand.',
        'Players usually keep score with pegs on a [board]. In Card Night, the app is your board: tap what scored, and it keeps the totals.',
        { tip: 'You do not need to remember all of this. While you play, the app shows what can score, and counts each hand for you.' }
      ] },
      { title: 'What you need', body: [
        'One ordinary deck of 52 cards, with no jokers.',
        'Each card has a value for adding up:',
        { points: [['Ace', '1'], ['2 to 10', 'their number'], ['Jack, queen, king', '10 each']] },
        'For runs, the cards go in their usual order: A 2 3 4 5 6 7 8 9 10 J Q K. The ace is always low, so {QH} {KS} {AC} is not a run.',
        'A [board] is nice to have, but you do not need one.'
      ] },
      { title: 'The deal', body: [
        'To choose the first [dealer], each player cuts the deck. The lowest card deals, and the ace is lowest. After each hand, the deal moves one player to the left.',
        { list: [
          'Two players: the dealer gives six cards to each player. Each player picks two cards to put face down in the [crib].',
          'Three players: the dealer gives five cards to each player and one card straight into the crib. Each player puts one card in the crib.'
        ] },
        'Everyone now holds four cards, and the crib has four. The crib belongs to the dealer and is counted at the very end.',
        'Next, the player to the left of the dealer [cuts|cut] the deck and the dealer turns over the top card. This is the [starter]. If it is a jack, the dealer scores 2 straight away ([his heels|heels]).',
        { tip: 'Choosing what goes in the crib is the main decision of the game. If you are the dealer, give the crib cards that go together. If not, give it cards that do not.' }
      ] },
      { title: 'Your turn: the play', body: [
        'The player to the left of the dealer goes first. Take turns laying one card face up in front of you and saying the new total, the [running count|count]. Keep your own cards in front of you.',
        'The count can never go past 31. If you can lay a card, you must. If you cannot lay any card without going past 31, say "[go]". The others carry on laying cards if they can, even if that means one player lays several cards in a row.',
        'When no one can lay a card, the last player who did scores 1 for the go, or 2 if the count is exactly 31. The count goes back to 0, and the player after the one who laid the last card starts again.',
        'You score when the card you lay makes:',
        { points: [['A count of exactly 15', '2'], ['A count of exactly 31', '2'], ['A [pair] with the card before it', '2'], ['Three of the same rank in a row', '6'], ['Four of the same rank in a row', '12'], ['A [run] of three or more with the cards before it, in any order', '1 a card']] },
        'Pairs and runs only count within one count. Once the count goes back to 0, a card cannot pair with or run on from cards laid before.',
        'The very last card of the play scores 1, unless it made 31.',
        { tip: 'In the app, tap who scored, then tap what they made. The app adds it up.' }
      ] },
      { title: 'Scoring the hands', body: [
        'After the play comes [the show|show]. Pick up your four cards and count them together with the [starter], so each hand has five cards.',
        'The order matters. The player to the left of the dealer counts first, and the dealer counts last. Then the dealer turns over the [crib] and counts it the same way.',
        'Count every way the cards score. One card can be part of many scores:',
        { points: [['Each set of cards that adds up to [15|fifteen]', '2'], ['Each [pair]', '2'], ['Each [run] of three or more', '1 a card'], ['A [flush]: four hand cards of one suit', '4'], ['A flush with the starter too', '5'], ['A jack of the starter\'s suit ([his nobs|nobs])', '1']] },
        'For example, {6H} {6S} {7C} {8D} with a {2C} starter scores 14. Three fifteens: the 7 and 8, and each 6 with the 7 and the 2, for 6. The pair of 6s, for 2. Two runs of 6 7 8, one with each 6, for 6.',
        'In the crib, a flush only counts if all five cards, the starter included, are one suit.',
        { tip: 'In the app, tap in your four cards and the starter. It counts the hand and lists every point, so you learn to see them yourself.' }
      ] },
      { title: 'Winning', body: [
        'The first player to reach 121 wins, the moment they reach it, even in the middle of a hand. Nothing after that counts.',
        'This is why the counting order matters: near the end, the player who counts first can win before the dealer counts.',
        'If the loser has not reached 91, the win is a [skunk]. Below 61 it is a double skunk. Some tables count a skunk as two wins.',
        'Next, follow one whole deal from start to finish.'
      ] }
    ]
  };

  var game = {
    id: 'cribbage',
    name: 'Cribbage',
    tagline: 'Make fifteens, pairs and runs. First to 121.',
    players: [2, 3],
    playersNote: 'Two or three players. Four players in two teams comes later.',
    minutes: '20 to 30',
    difficulty: 'easy to start, plenty to learn',
    learn: { glossary: GLOSSARY, pages: LEARN.pages, example: { title: 'Try a hand', steps: exampleSteps } },
    dataVersion: 1,
    usesDealer: true,
    logic: logic,
    newGame: newGame,
    score: score,
    progress: progress,
    goodState: function (m) {
      return Array.isArray(m.entries) && Array.isArray(m.players) && m.players.length >= 2 && typeof m.hand === 'number' && m.hand >= 1 &&
        typeof m.target === 'number' && m.target > 0 && (m.stage === 'play' || m.stage === 'show') &&
        typeof m.dealer === 'number' && m.dealer >= 0 && m.dealer < m.players.length && (m.deals === undefined || Array.isArray(m.deals));
    },
    /* Lines for the history page's details. */
    details: function (detail, nameOf) {
      if (!detail || !Array.isArray(detail.entries)) return [];
      var hands = detail.entries.reduce(function (m, e) { return Math.max(m, e.hand || 1); }, 1);
      return [hands + (hands === 1 ? ' hand' : ' hands') + ', ' + detail.entries.length + ' scores.'].concat(detail.players.map(function (p) {
        /* Added up in order and stopped at the target, as the score is: points past 121 do not count. */
        var cap = detail.target || Infinity, run = 0, play = 0, hands = 0;
        detail.entries.forEach(function (e) {
          if (e.p !== p) return;
          var pts = Math.max(0, Math.min(e.pts, cap - run)); run += pts;
          if (e.kind === 'play') play += pts; else hands += pts;
        });
        return nameOf(p) + ': ' + play + ' in the play, ' + hands + ' from hands';
      }));
    },
    dealsOnNextHand: true,
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
