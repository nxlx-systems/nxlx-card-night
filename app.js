/* Card Night Scorekeeper: the shell. It owns the game shelf, players, setup and saving.
   Each game is its own file in games/ and registers itself with CardNight.register(). */
(function (root) {
  'use strict';

  var APP_VERSION = 1;
  var PREFIX = 'nxcn.';            // every saved key starts with this; never rename
  var COLOURS = ['#d6452f', '#2f6fd6', '#2f8f5b', '#c9961a', '#8a4fd6', '#d62f8a'];
  var games = {};                  // id -> game module
  var problems = {};               // id -> true when a game file failed to load
  var gameIds = [];                // order on the shelf
  var view = { name: 'shelf' };
  var ui = {};                     // per-screen scratch state, kept between draws
  var saveFailed = false;
  var main, title, backButton, notice;

  /* ---------- small helpers ---------- */
  function el(tag, props, kids) {
    var e = document.createElement(tag), k;
    for (k in (props || {})) {
      var v = props[k];
      if (v === null || v === undefined) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'on') e.addEventListener('click', v);
      else if (k === 'pressed') e.setAttribute('aria-pressed', v ? 'true' : 'false');
      else if (k === 'label') e.setAttribute('aria-label', v);
      else if (k === 'role' || k === 'style' || k === 'for') e.setAttribute(k, v);
      else e[k] = v;
    }
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      var value = raw ? JSON.parse(raw) : null;
      return value === null || typeof value !== typeof fallback ? fallback : value;
    }
    catch (err) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); saveFailed = false; return true; }
    catch (err) { saveFailed = true; return false; }
  }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- players: one shared list ---------- */
  function players() { return read('players', { v: 1, list: [] }); }
  function player(id) {
    var found = players().list.filter(function (p) { return p.id === id; })[0];
    return found || { id: id, name: 'Someone', color: '#888888' };
  }
  function addPlayer(name) {
    name = name.trim().slice(0, 24);
    if (!name) return null;
    var data = players();
    var p = { id: newId(), name: name, color: COLOURS[data.list.length % COLOURS.length] };
    data.list.push(p);
    write('players', data);
    return p;
  }

  /* ---------- saved games: any number in progress for each kind of game ---------- */
  function slot(id) {
    var s = read('game.' + id, { v: 2, matches: [], last: [] });
    if (!Array.isArray(s.matches)) {
      /* The first builds kept one game per kind, under `current`. Carry it over once. */
      var old = s.current && Array.isArray(s.current.players) ? s.current : null;
      if (old && !old.id) old.id = 'first';   // a fixed id, so it is the same on every read even if saving fails
      s = { v: 2, matches: old ? [old] : [], last: Array.isArray(s.last) ? s.last : [] };
      saveSlot(id, s);
    }
    s.matches = s.matches.filter(function (m) { return m && m.id && Array.isArray(m.players); });
    if (!Array.isArray(s.last)) s.last = [];
    return s;
  }
  function saveSlot(id, data) { return write('game.' + id, data); }
  /* A finished game has one history record. It is replaced if the result changes (an undo, then a
     different winner) and removed if the game is reopened. */
  function putHistory(record) {
    var h = read('history', { v: 1, list: [] }), at = -1;
    h.list.forEach(function (r, i) { if (r.id === record.id) at = i; });
    if (at >= 0) h.list[at] = record; else h.list.push(record);
    write('history', h);
  }
  function dropHistory(id) {
    var h = read('history', { v: 1, list: [] });
    h.list = h.list.filter(function (r) { return r.id !== id; });
    write('history', h);
  }
  /* Calls into a game are guarded, so a fault in one game cannot blank the page. */
  function safely(fn, fallback) { try { return fn(); } catch (err) { return fallback; } }
  function winnerOf(g, state) { return safely(function () { return g.score(state).winner; }, null); }
  function openMatches(id) {
    var g = games[id];
    return g ? slot(id).matches.filter(function (m) { return winnerOf(g, m) === null; }) : [];
  }
  /* Save one game without touching the others: read the list again, then swap this game in by id. */
  function putMatch(id, state, replacesId) {
    var s = slot(id), at = -1, want = replacesId || state.id;
    s.matches.forEach(function (m, i) { if (m.id === want) at = i; });
    if (at >= 0) s.matches[at] = state; else s.matches.push(state);
    return saveSlot(id, s);
  }
  function clearMatch(id, matchId) {
    var s = slot(id);
    s.matches = s.matches.filter(function (m) { return m.id !== matchId; });
    saveSlot(id, s);
  }
  /* A finished game lives on in the history, not on the shelf. */
  function pruneFinished(id) {
    var g = games[id];
    if (!g) return;
    var s = slot(id), keep = s.matches.filter(function (m) { return winnerOf(g, m) === null; });
    if (keep.length !== s.matches.length) { s.matches = keep; saveSlot(id, s); }
  }
  function when(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    return safely(function () { return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }, '');
  }
  /* What tells one game in progress from another: who is playing, the score, how far along, when it began. */
  function matchFacts(g, state) {
    var totals = safely(function () { return g.score(state).totals; }, null) || {};
    var scores = state.players.map(function (p) { return player(p).name + ' ' + (totals[p] || 0); }).join(' \u00b7 ');
    var far = g.progress ? safely(function () { return g.progress(state); }, '') : '';
    var began = when(state.started);
    return [el('p', { class: 'match-scores', text: scores }),
      el('p', { class: 'small', text: [far, began ? 'Started ' + began : ''].filter(Boolean).join(' \u00b7 ') })];
  }
  /* Delete asks once more before it throws a game away. */
  function deleteButton(g, m) {
    var id = g.id, matchId = m.id, asking = ui.deleting === matchId;
    /* Each card's button has its own name, so focus cannot land on another game's Delete. */
    var which = g.name + ', ' + m.players.map(function (p) { return player(p).name; }).join(', ') + (when(m.started) ? ', started ' + when(m.started) : '');
    return el('div', null, [
      /* "Keep it" takes the place of the first tap, so a double tap cannot delete. */
      asking ? el('button', { class: 'quiet', text: 'Keep it', on: function () { ui.deleting = null; draw(); } })
        : el('button', { class: 'quiet', text: 'Delete this game', label: 'Delete this game: ' + which, on: function () { ui.deleting = matchId; draw(); } }),
      asking ? el('button', { class: 'quiet', text: 'Yes, delete this game', on: function () {
        clearMatch(id, matchId); ui.deleting = null; paint(); title.focus({ preventScroll: true });
      } }) : null,
      asking ? el('p', { class: 'warn', role: 'alert', text: 'This throws the game away. It cannot be brought back.' }) : null
    ]);
  }
  function matchCard(g, m, withName) {
    return el('section', { class: 'card resume' }, [
      el('div', { class: 'cap', text: 'Game in progress' }),
      withName ? el('h2', { text: g.name }) : null
    ].concat(matchFacts(g, m), [
      el('button', { class: 'primary wide', text: 'Resume', label: 'Resume ' + g.name + ': ' + m.players.map(function (p) { return player(p).name; }).join(', '),
        on: function () { go({ name: 'score', id: g.id, match: m.id }); } }),
      deleteButton(g, m)
    ]));
  }

  /* ---------- views ---------- */
  function go(next) {
    if (view.name === 'score') pruneFinished(view.id);
    view = next; ui = {}; paint(); window.scrollTo(0, 0);
    (backButton.hidden ? title : backButton).focus({ preventScroll: true });
  }
  function describe(node) {
    if (!node || !main.contains(node)) return null;
    var all = Array.prototype.slice.call(main.querySelectorAll('button,input,summary'));
    return { tag: node.tagName, label: node.getAttribute('aria-label') || node.textContent, index: all.indexOf(node) };
  }
  function refocus(was) {
    if (!was) return;
    var all = Array.prototype.slice.call(main.querySelectorAll('button,input,summary'));
    var same = all.filter(function (n) { return n.tagName === was.tag && (n.getAttribute('aria-label') || n.textContent) === was.label && !n.disabled; })[0];
    var target = same || all[Math.min(was.index, all.length - 1)];
    if (target) target.focus({ preventScroll: true });
  }
  function draw() {
    var was = describe(document.activeElement);
    paint();
    /* A screen can ask for focus on its next step (ui.focusWanted) by marking one element focus-here. */
    var want = ui.focusWanted ? main.querySelector('.focus-here') : null;
    ui.focusWanted = false;
    if (want) { want.focus({ preventScroll: true }); want.scrollIntoView({ block: 'start' }); }
    else refocus(was);
  }
  function paint() {
    main.textContent = '';
    notice.hidden = !saveFailed;
    var back = view.name !== 'shelf';
    backButton.hidden = !back;
    if (view.name === 'shelf') { title.textContent = 'Card Night'; shelf(); }
    else if (view.name === 'game') { title.textContent = games[view.id].name; gamePage(games[view.id]); }
    else if (view.name === 'setup') { title.textContent = 'New game'; setup(games[view.id]); }
    else if (view.name === 'score') { title.textContent = games[view.id].name; scoreScreen(games[view.id]); }
  }
  function goBack() {
    if (view.name === 'setup') go({ name: 'game', id: view.id });
    else go({ name: 'shelf' });
  }

  /* The card at the top of the shelf. It stays, and its words follow what is going on:
     a first visit, games in progress, the last game finished. */
  function welcomeCard() {
    var open = 0;
    gameIds.forEach(function (id) { open += openMatches(id).length; });
    var past = read('history', { v: 1, list: [] }).list;
    var last = past.length ? past[past.length - 1] : null;
    if (!open && !last && !players().list.length) {
      var first = games[gameIds[0]];
      return el('section', { class: 'card welcome' }, [
        el('h2', { text: 'Welcome to Card Night' }),
        el('p', { text: 'Learn classic card games and keep the score while you play. You do not need to know any of them yet.' }),
        el('p', { class: 'small', text: 'Nothing leaves this device, and there is no account.' }),
        first ? el('p', { text: 'New to card games? ' + first.name + ' is a good first one.' }) : null,
        first ? el('button', { class: 'primary', text: 'Start with ' + first.name, on: function () { go({ name: 'game', id: first.id }); } }) : null
      ]);
    }
    var lines = [el('h2', { text: 'Welcome back' }),
      el('p', { text: open ? open + (open === 1 ? ' game' : ' games') + ' in progress.' : 'No games in progress. Pick a game to start one.' })];
    if (last && Array.isArray(last.players) && last.totals) {
      var others = last.players.filter(function (p) { return p !== last.winner; }).map(function (p) { return last.totals[p] || 0; });
      var who = (last.names || [])[last.players.indexOf(last.winner)] || player(last.winner).name;
      var what = games[last.game] ? games[last.game].name : last.game;
      lines.push(el('p', { class: 'small', text: 'Last finished: ' + what + ', ' + who + ' won ' + (last.totals[last.winner] || 0) + ' to ' + others.join(' and ') + '.' }));
    }
    return el('section', { class: 'card welcome' }, lines);
  }

  function shelf() {
    main.appendChild(welcomeCard());
    gameIds.forEach(function (id) {
      openMatches(id).forEach(function (m) { main.appendChild(matchCard(games[id], m, true)); });
    });
    main.appendChild(el('div', { class: 'cap shelf-cap', text: 'Games' }));
    gameIds.forEach(function (id) {
      var g = games[id];
      if (!g) {
        main.appendChild(el('section', { class: 'card' }, [
          el('h2', { text: id.charAt(0).toUpperCase() + id.slice(1) }),
          el('p', { class: 'warn', text: 'PROBLEM: this game did not load. The other games still work.' })
        ]));
        return;
      }
      main.appendChild(el('button', { class: 'card game-card', on: function () { go({ name: 'game', id: id }); } }, [
        el('span', { class: 'game-name', text: g.name }),
        el('span', { class: 'small', text: g.tagline }),
        el('span', { class: 'facts', text: g.players[0] + ' to ' + g.players[1] + ' players · about ' + g.minutes + ' minutes' })
      ]));
    });
    if (!gameIds.length) main.appendChild(el('p', { class: 'small', text: 'Loading the games…' }));
  }

  function gamePage(g) {
    var open = openMatches(g.id);
    open.forEach(function (m) { main.appendChild(matchCard(g, m, false)); });
    main.appendChild(el('section', { class: 'card' }, [
      el('p', { text: g.tagline }),
      el('p', { class: 'small', text: g.playersNote || '' }),
      el('button', { class: open.length ? 'wide' : 'primary wide', text: open.length ? 'Start another game' : 'Start a new game', on: function () { go({ name: 'setup', id: g.id }); } })
    ]));
  }

  function setup(g) {
    var data = players(), s = slot(g.id);
    if (!ui.picked) {
      ui.picked = s.last.filter(function (id) { return data.list.some(function (p) { return p.id === id; }); });
      ui.dealer = 0;
    }
    var min = g.players[0], max = g.players[1];
    var who = el('section', { class: 'card' }, [
      el('h2', { text: 'Who is playing?' }),
      el('div', { class: 'cap', text: 'Pick ' + min + (max > min ? ' to ' + max : '') + ' players. Seats follow the order you tap.' })
    ]);
    var row = el('div', { class: 'row' });
    data.list.forEach(function (p) {
      var at = ui.picked.indexOf(p.id);
      row.appendChild(el('button', { class: 'chip', pressed: at >= 0, on: function () {
        if (at >= 0) ui.picked.splice(at, 1); else ui.picked.push(p.id);
        ui.dealer = 0; draw();
      } }, [el('span', { class: 'dot', style: 'background:' + p.color }), el('span', { text: p.name + (at >= 0 ? ' · seat ' + (at + 1) : '') })]));
    });
    if (!data.list.length) row.appendChild(el('p', { class: 'small', text: 'No players yet. Add the first one below.' }));
    who.appendChild(row);
    var input = el('input', { type: 'text', maxLength: 24, placeholder: 'Name', label: 'New player name', autocomplete: 'off' });
    function add() { var p = addPlayer(input.value); if (p) { if (ui.picked.length < max) ui.picked.push(p.id); draw(); } }
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
    who.appendChild(el('div', { class: 'row add' }, [input, el('button', { text: 'Add player', on: add })]));
    main.appendChild(who);

    var enough = ui.picked.length >= min && ui.picked.length <= max;
    if (g.usesDealer && enough) {
      var deal = el('section', { class: 'card' }, [el('h2', { text: 'Who deals first?' }),
        el('div', { class: 'small', text: 'Not sure? Each cut the deck: the lowest card deals.' })]);
      var drow = el('div', { class: 'row' });
      ui.picked.forEach(function (id, i) {
        drow.appendChild(el('button', { class: 'chip', pressed: ui.dealer === i, text: player(id).name, on: function () { ui.dealer = i; draw(); } }));
      });
      deal.appendChild(drow);
      main.appendChild(deal);
    }
    var hint = ui.picked.length < min ? 'Pick at least ' + min + ' players to start.' : ui.picked.length > max ? g.name + ' takes at most ' + max + ' players here.' : '';
    main.appendChild(el('section', { class: 'card' }, [
      hint ? el('p', { class: 'small', text: hint }) : null,
      el('button', { class: 'primary wide', disabled: !enough, text: 'Start ' + g.name, on: function () {
        var state = g.newGame(ui.picked, { dealer: ui.dealer });
        state.started = new Date().toISOString();
        state.id = newId();
        s.matches.push(state); s.last = ui.picked.slice();
        saveSlot(g.id, s);
        go({ name: 'score', id: g.id, match: state.id });
      } })
    ]));
  }

  function scoreScreen(g) {
    var s = slot(g.id), at = -1;
    s.matches.forEach(function (m, i) { if (m.id === view.match) at = i; });
    if (at < 0) { go({ name: 'game', id: g.id }); return; }
    var ctx = {
      el: el, state: s.matches[at], ui: ui, player: player,
      redraw: draw,
      save: function (next) {
        next.id = view.match;
        ui.ending = false;
        var result = g.score(next);
        if (result.winner !== null) {
          if (!next.recordId) next.recordId = newId();
          putHistory({ id: next.recordId, game: g.id, ended: new Date().toISOString(), started: next.started, players: next.players.slice(),
            names: next.players.map(function (p) { return player(p).name; }), totals: result.totals, winner: result.winner, detail: next });
        } else if (next.recordId) {
          dropHistory(next.recordId);   // the win was undone
        }
        putMatch(g.id, next); draw();
      },
      playAgain: function () {
        var old = s.matches[at], n = old.players.length;
        var state = g.newGame(old.players, { dealer: ((old.dealer || 0) + 1) % n });
        state.started = new Date().toISOString();
        state.id = newId();
        putMatch(g.id, state, old.id); view.match = state.id; ui = {}; draw(); window.scrollTo(0, 0);
      },
      leave: function () { clearMatch(g.id, view.match); go({ name: 'shelf' }); }
    };
    var drawn = safely(function () { return g.screen(ctx); }, null);
    if (!drawn) {
      main.appendChild(el('section', { class: 'card' }, [
        el('p', { class: 'warn', role: 'alert', text: 'PROBLEM: this game could not be shown. Your other games are not affected.' }),
        el('button', { text: 'Back to the games', on: function () { go({ name: 'shelf' }); } })
      ]));
      return;
    }
    main.appendChild(drawn);
    if (winnerOf(g, s.matches[at]) === null) {
      main.appendChild(el('section', { class: 'card' }, [
        ui.ending ? el('button', { class: 'quiet', text: 'Carry on playing', on: function () { ui.ending = false; draw(); } })
          : el('button', { class: 'quiet', text: 'End this game without a winner', on: function () { ui.ending = true; draw(); } }),
        ui.ending ? el('button', { class: 'quiet', text: 'Yes, end this game', on: function () { clearMatch(g.id, view.match); go({ name: 'shelf' }); } }) : null,
        ui.ending ? el('p', { class: 'warn', role: 'alert', text: 'This throws the game away. It cannot be brought back.' }) : null
      ]));
    }
  }

  /* ---------- loading the games ---------- */
  function register(game) { games[game.id] = game; }
  function loadGames(ids, done) {
    var left = ids.length;
    if (!left) done();
    ids.forEach(function (id) {
      var s = document.createElement('script');
      s.src = 'games/' + id + '.js';
      s.onload = s.onerror = function () { if (!games[id]) problems[id] = true; if (--left === 0) done(); };
      document.head.appendChild(s);
    });
  }
  function start() {
    main = document.getElementById('main');
    title = document.getElementById('title');
    backButton = document.getElementById('back');
    notice = document.getElementById('notice');
    backButton.addEventListener('click', goBack);
    document.getElementById('version').textContent = 'Version ' + APP_VERSION;
    draw();
    fetch('version.json').then(function (r) { return r.json(); }).then(function (v) {
      gameIds = Array.isArray(v.games) ? v.games : [];
      loadGames(gameIds, function () { gameIds.forEach(pruneFinished); draw(); });
    }).catch(function () {
      main.textContent = '';
      main.appendChild(el('p', { class: 'warn', text: 'The list of games could not be read. Open the app from its web address and try again.' }));
    });
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  root.CardNight = { register: register, version: APP_VERSION, prefix: PREFIX };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
