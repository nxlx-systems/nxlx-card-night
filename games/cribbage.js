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
    { id: 'go', name: 'Go', points: 1, help: 'The other player could not play without passing 31.' },
    { id: 'last', name: 'Last card', points: 1, help: 'You played the very last card of the hand.' },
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
  function undo(state) {
    if (!state.entries.length) return state;
    return copy(state, { entries: state.entries.slice(0, -1) });
  }
  function setStage(state, stage) { return copy(state, { stage: stage }); }
  function nextHand(state) {
    return copy(state, { hand: state.hand + 1, stage: 'play', dealer: (state.dealer + 1) % state.players.length });
  }
  function setDealer(state, index) { return copy(state, { dealer: index }); }

  /* Who counts, in order, once play is over: left of the dealer first, the dealer last, then the dealer's crib. */
  function showOrder(state) {
    var n = state.players.length, order = [], i;
    for (i = 1; i <= n; i++) order.push({ p: state.players[(state.dealer + i) % n], kind: 'hand' });
    order.push({ p: state.players[state.dealer], kind: 'crib' });
    return order.map(function (o) {
      o.done = state.entries.some(function (e) { return e.hand === state.hand && e.kind === o.kind && e.p === o.p; });
      return o;
    });
  }

  var logic = {
    RANKS: RANKS, SUITS: SUITS, PEG: PEG, TARGET: TARGET,
    countHand: countHand, oddHandScore: oddHandScore, impossibleHandScore: impossibleHandScore, newGame: newGame, score: score,
    addEntry: addEntry, undo: undo, setStage: setStage, nextHand: nextHand, setDealer: setDealer, showOrder: showOrder
  };

  /* ---------- the score screen ---------- */
  function screen(ctx) {
    var el = ctx.el, state = ctx.state, result = score(state);
    var ui = ctx.ui; // kept by the shell between draws: {active, counting, cards, slot, manual}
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
    totals.appendChild(el('div', { class: 'cap', text: over ? 'Final scores' : 'Hand ' + state.hand + '. First to ' + state.target + '.' + (state.stage === 'play' ? ' Tap a player, then tap what they scored.' : '') }));
    state.players.forEach(function (p, i) {
      var t = result.totals[p], isDealer = i === state.dealer;
      totals.appendChild(el('button', { class: 'player', pressed: ui.active === p, disabled: over, on: function () { ui.active = p; ctx.redraw(); } }, [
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
      play.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: the play' }), el('span', { class: 'small', text: 'Take turns laying a card and saying the running count. Tap anything that scores.' })]));
      play.appendChild(el('div', { class: 'cap', text: 'Points for ' + name(ui.active) }));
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
      play.appendChild(el('button', { class: 'primary wide', text: 'All cards played: count the hands', on: function () { change(setStage(state, 'show')); } }));
      box.appendChild(play);
    }

    if (!over && state.stage === 'show') {
      var show = el('section', { class: 'card' });
      show.appendChild(el('div', { class: 'step' }, [el('span', { class: 'step-now', text: 'Now: the show' }), el('span', { class: 'small', text: 'Each hand is counted with the starter card, in this order. The dealer counts last, then counts the crib.' })]));
      if (ui.counting) counter(show); else {
        var order = showOrder(state);
        var next = order.filter(function (o) { return !o.done; })[0];
        order.forEach(function (o) {
          var label = o.kind === 'crib' ? 'The crib (' + name(o.p) + ')' : name(o.p) + "'s hand";
          show.appendChild(el('div', { class: 'line' }, [
            el('span', { text: label }),
            o.done ? el('span', { class: 'tag', text: 'Counted' })
              : o === next ? el('button', { text: 'Count it', label: 'Count ' + label, on: function () {
                var kept = ui.starter && ui.starter.hand === state.hand ? { r: ui.starter.r, s: ui.starter.s } : null;
                ui.active = o.p; ui.counting = o.kind; ui.cards = [null, null, null, null, kept]; ui.slot = 0; ui.manual = ''; ui.manualWarn = null; ctx.redraw();
              } })
              : el('span', { class: 'small', text: 'Waits its turn' })
          ]));
        });
        show.appendChild(el('button', { class: order.every(function (o) { return o.done; }) ? 'primary wide' : 'wide', text: 'Next hand: ' + name(state.players[(state.dealer + 1) % state.players.length]) + ' deals', on: function () { change(nextHand(state)); } }));
        show.appendChild(el('button', { class: 'quiet', text: 'Back to the play', on: function () { change(setStage(state, 'play')); } }));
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
      el('button', { text: 'Undo last', disabled: !state.entries.length, on: function () { change(undo(state)); } }),
      over ? null : el('button', { text: 'Change dealer', on: function () { change(setDealer(state, (state.dealer + 1) % state.players.length)); } })
    ]));
    box.appendChild(log);
    return box;

    /* the hand counter */
    function counter(parent) {
      var isCrib = ui.counting === 'crib';
      parent.appendChild(el('div', { class: 'cap', text: isCrib ? 'Counting the crib for ' + name(ui.active) : 'Counting ' + name(ui.active) + "'s hand" }));
      parent.appendChild(el('div', { class: 'small', text: 'Tap a slot, then a rank and a suit. Four cards, then the starter.' }));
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
        parent.appendChild(el('button', { class: 'primary wide', text: 'Add ' + res.total + ' to ' + name(ui.active), on: function () {
          var kind = ui.counting; ui.counting = null;
          ui.starter = { hand: state.hand, r: ui.cards[4].r, s: ui.cards[4].s };   // the starter is the same for every hand this deal
          change(addEntry(state, { p: ui.active, pts: res.total, why: kind === 'crib' ? 'Crib counted' : 'Hand counted', kind: kind, lines: res.lines }));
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
        var kind = ui.counting; ui.counting = null; ui.manualWarn = null; ui.manual = '';
        change(addEntry(state, { p: ui.active, pts: n, why: (kind === 'crib' ? 'Crib' : 'Hand') + ' counted by hand', kind: kind }));
      }
      manual.appendChild(el('div', { class: 'row' }, [input, el('button', { text: 'Add', on: function () { saveManual(false); } }),
        ui.manualWarn && !ui.manualFixed ? el('button', { text: 'Save anyway', on: function () { saveManual(true); } }) : null]));
      if (odd) { manual.open = true; manual.appendChild(odd); }
      parent.appendChild(manual);
      parent.appendChild(el('button', { class: 'quiet', text: 'Cancel', on: function () { ui.counting = null; ui.manualWarn = null; ctx.redraw(); } }));
    }
  }

  var game = {
    id: 'cribbage',
    name: 'Cribbage',
    tagline: 'Make fifteens, pairs and runs. First to 121.',
    players: [2, 3],
    playersNote: 'Two or three players. Four players in two teams comes later.',
    minutes: '20 to 30',
    dataVersion: 1,
    usesDealer: true,
    logic: logic,
    newGame: newGame,
    score: score,
    screen: screen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = game;
  else root.CardNight.register(game);
})(typeof globalThis !== 'undefined' ? globalThis : this);
