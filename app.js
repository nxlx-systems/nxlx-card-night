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
    try { var raw = localStorage.getItem(PREFIX + key); return raw ? JSON.parse(raw) : fallback; }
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

  /* ---------- one saved slot per game ---------- */
  function slot(id) { return read('game.' + id, { v: 1, current: null, last: [] }); }
  function saveSlot(id, data) { return write('game.' + id, data); }
  function addHistory(record) {
    var h = read('history', { v: 1, list: [] });
    h.list.push(record);
    write('history', h);
  }

  /* ---------- views ---------- */
  function go(next) { view = next; ui = {}; draw(); window.scrollTo(0, 0); }
  function draw() {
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

  function shelf() {
    if (!read('welcomed', false)) {
      main.appendChild(el('section', { class: 'card welcome' }, [
        el('h2', { text: 'Welcome' }),
        el('p', { text: 'Card Night teaches classic card games and keeps the score while you play.' }),
        el('p', { text: 'You do not need to know any of the games yet. Nothing leaves this device, and there is no account.' }),
        el('button', { class: 'primary', text: 'Start', on: function () { write('welcomed', true); draw(); } })
      ]));
    }
    var open = gameIds.filter(function (id) { return games[id] && slot(id).current; });
    open.forEach(function (id) {
      var g = games[id], s = slot(id).current;
      main.appendChild(el('section', { class: 'card resume' }, [
        el('div', { class: 'cap', text: 'Game in progress' }),
        el('h2', { text: g.name }),
        el('p', { class: 'small', text: s.players.map(function (p) { return player(p).name; }).join(', ') }),
        el('button', { class: 'primary', text: 'Resume', on: function () { go({ name: 'score', id: id }); } })
      ]));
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
    var s = slot(g.id);
    main.appendChild(el('section', { class: 'card' }, [
      el('p', { text: g.tagline }),
      el('p', { class: 'small', text: g.playersNote || '' }),
      s.current ? el('button', { class: 'primary wide', text: 'Resume the game in progress', on: function () { go({ name: 'score', id: g.id }); } }) : null,
      el('button', { class: s.current ? 'wide' : 'primary wide', text: 'Start a new game', on: function () { go({ name: 'setup', id: g.id }); } })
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
        saveSlot(g.id, { v: 1, current: state, last: ui.picked.slice() });
        go({ name: 'score', id: g.id });
      } })
    ]));
  }

  function scoreScreen(g) {
    var s = slot(g.id);
    if (!s.current) { go({ name: 'game', id: g.id }); return; }
    var ctx = {
      el: el, state: s.current, ui: ui, player: player,
      redraw: draw,
      save: function (next) {
        s.current = next;
        var result = g.score(next);
        if (result.winner !== null && !next.recorded) {
          next.recorded = true;
          addHistory({ id: newId(), game: g.id, ended: new Date().toISOString(), started: next.started, players: next.players.slice(),
            names: next.players.map(function (p) { return player(p).name; }), totals: result.totals, winner: result.winner, detail: next });
        }
        saveSlot(g.id, s); draw();
      },
      playAgain: function () {
        var old = s.current, n = old.players.length;
        var state = g.newGame(old.players, { dealer: ((old.dealer || 0) + 1) % n });
        state.started = new Date().toISOString();
        s.current = state; saveSlot(g.id, s); ui = {}; draw(); window.scrollTo(0, 0);
      },
      leave: function () { s.current = null; saveSlot(g.id, s); go({ name: 'shelf' }); }
    };
    main.appendChild(g.screen(ctx));
    if (g.score(s.current).winner === null) {
      main.appendChild(el('section', { class: 'card' }, [
        el('button', { class: 'quiet', text: 'End this game without a winner', on: function () {
          if (ui.ending) { s.current = null; saveSlot(g.id, s); go({ name: 'shelf' }); } else { ui.ending = true; draw(); }
        } }),
        ui.ending ? el('p', { class: 'warn', role: 'alert', text: 'This throws the game away. Tap again to end it, or carry on playing.' }) : null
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
      loadGames(gameIds, draw);
    }).catch(function () {
      main.textContent = '';
      main.appendChild(el('p', { class: 'warn', text: 'The list of games could not be read. Open the app from its web address and try again.' }));
    });
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    window.addEventListener('error', function () { /* one game failing must not blank the page */ });
  }

  root.CardNight = { register: register, version: APP_VERSION, prefix: PREFIX };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
