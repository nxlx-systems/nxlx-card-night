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
      else if (k.indexOf('aria-') === 0) e.setAttribute(k, v);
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
    name = cleanName(name);
    if (!name || nameTaken(name)) return null;   // two players never share a name
    var data = players();
    /* The first colour nobody on the list is using, so new players stand apart. */
    var used = data.list.filter(function (x) { return !x.hidden; }).map(function (x) { return x.color; });
    var free = COLOURS.filter(function (c) { return used.indexOf(c) < 0; })[0];
    var p = { id: newId(), name: name, color: free || COLOURS[data.list.length % COLOURS.length] };
    data.list.push(p);
    write('players', data);
    return p;
  }


  /* Rename, recolour and remove. A removed player is hidden, not deleted, so old games keep their name. */
  function changePlayer(id, change) {
    var data = players();
    data.list.forEach(function (p) { if (p.id === id) change(p); });
    write('players', data);
  }
  function activePlayers() { return players().list.filter(function (p) { return !p.hidden; }); }
  function cleanName(name) { return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 24); }
  function nameTaken(name, exceptId) {
    var n = cleanName(name).toLowerCase();
    return activePlayers().some(function (p) { return p.id !== exceptId && p.name.toLowerCase() === n; });
  }
  function displayName(record, id) {
    var known = players().list.some(function (p) { return p.id === id; });
    return known ? player(id).name : ((record.names || [])[record.players.indexOf(id)] || 'Someone');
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


  /* ---------- learning pages: the same frame for every game ---------- */
  var SUIT_OF = { S: ['♠︎', 'Spades', false], H: ['♥︎', 'Hearts', true], D: ['♦︎', 'Diamonds', true], C: ['♣︎', 'Clubs', false] };
  var RANK_NAME = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };
  /* A small drawn card from a code such as 5H or 10S. */
  function miniCard(code) {
    var m = /^(10|[2-9AJQK])([SHDC])$/.exec(code || '');
    if (!m) return el('span', { text: code });
    var suit = SUIT_OF[m[2]];
    return el('span', { class: 'pc' + (suit[2] ? ' red' : ''), role: 'img', label: (RANK_NAME[m[1]] || m[1]) + ' of ' + suit[1], text: m[1] + suit[0] });
  }
  /* Text with [card words] that open their meaning and {5H} small cards. [shown words|key] picks the glossary key. */
  var MARKS = /\[([^\]|]+)(?:\|([^\]]+))?\]|\{((?:10|[2-9AJQK])[SHDC])\}/g;
  function rich(tag, text, glossary, where, cls) {
    var box = el(tag, cls ? { class: cls } : null), last = 0, m, opened = null;
    var meaningId = 'meaning-' + String(where).replace(/[^a-z0-9]/gi, '-');
    MARKS.lastIndex = 0;
    while ((m = MARKS.exec(text))) {
      if (m.index > last) box.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[3]) box.appendChild(miniCard(m[3]));
      else {
        var key = (m[2] || m[1]).toLowerCase(), word = glossary && glossary[key];
        if (!word) box.appendChild(document.createTextNode(m[1]));
        else {
          var isOpen = !!(ui.term && ui.term.key === key && ui.term.at === where);
          if (isOpen) opened = word;
          box.appendChild(el('button', { class: 'term', text: m[1], 'aria-expanded': isOpen ? 'true' : 'false', 'aria-controls': isOpen ? meaningId : null, label: m[1] + ': what it means',
            on: (function (k, wasOpen) { return function () { ui.term = wasOpen ? null : { key: k, at: where }; draw(); }; })(key, isOpen) }));
        }
      }
      last = MARKS.lastIndex;
    }
    if (last < text.length) box.appendChild(document.createTextNode(text.slice(last)));
    if (!opened) return box;
    /* The meaning opens right under the line. Inside a list row it stays in the row, so the list stays a list. */
    var meaning = el(tag === 'p' ? 'div' : 'span', { class: 'meaning', id: meaningId }, [el('b', { text: opened.word + ': ' }), rich('span', opened.means, null, where + '/m')]);
    if (tag !== 'p') { box.appendChild(meaning); return box; }
    return el('div', null, [box, meaning]);
  }
  function richBlock(item, glossary, where) {
    if (typeof item === 'string') return rich('p', item, glossary, where);
    if (item.tip) return rich('p', item.tip, glossary, where, 'tip');
    if (item.list) return el('ul', { class: 'learn-list' }, item.list.map(function (t, i) { return rich('li', t, glossary, where + '.' + i); }));
    if (item.points) return el('ul', { class: 'plain points' }, item.points.map(function (p, i) {
      return el('li', { class: 'line' }, [rich('span', p[0], glossary, where + '.' + i), el('span', { class: 'num', text: p[1] })]);
    }));
    return null;
  }
  function learnPage(g) {
    var L = g.learn, pages = L.pages.slice(), from = view.from;
    if (L.example) pages.push({ title: L.example.title, example: true });
    var at = Math.max(0, Math.min(view.page || 0, pages.length - 1)), page = pages[at];
    function turn(to) { go({ name: 'learn', id: g.id, page: to, from: from }); }
    var body = el('section', { class: 'card learn' }, [
      el('div', { class: 'cap', text: 'Page ' + (at + 1) + ' of ' + pages.length }),
      el('h2', { text: page.title })
    ]);
    if (page.example) exampleBody(g, body); else page.body.forEach(function (item, i) { body.appendChild(richBlock(item, L.glossary, at + ':' + i)); });
    main.appendChild(body);
    var nav = el('div', { class: 'row learn-nav' }, [
      at > 0 ? el('button', { text: 'Back a page', on: function () { turn(at - 1); } }) : null,
      at < pages.length - 1 ? el('button', { class: 'primary', text: 'Next: ' + pages[at + 1].title, on: function () { turn(at + 1); } }) : null
    ]);
    main.appendChild(nav);
    if (at === pages.length - 1 || from) {
      main.appendChild(el('section', { class: 'card' }, [
        from ? el('button', { class: 'primary wide', text: 'Back to your game', on: function () { go(from); } })
          : el('button', { class: 'primary wide', text: 'Start a game of ' + g.name, on: function () { go({ name: 'setup', id: g.id }); } })
      ]));
    }
    main.appendChild(el('details', { class: 'card contents' }, [el('summary', { text: 'All pages' }),
      el('ul', { class: 'plain' }, pages.map(function (p, i) {
        return el('li', null, [el('button', { class: 'quiet', text: (i + 1) + '. ' + p.title, 'aria-current': i === at ? 'page' : null, on: function () { turn(i); } })]);
      }))]));
  }
  /* The worked example: one real deal, step by step. Every point comes from the game's own scoring. */
  function exampleBody(g, box) {
    var ex = safely(function () { return g.learn.example.steps(); }, null);
    if (!ex) { box.appendChild(el('p', { class: 'warn', text: 'PROBLEM: the example could not be shown.' })); return; }
    var n = Math.max(0, Math.min(ui.step || 0, ex.steps.length - 1)), st = ex.steps[n], gl = g.learn.glossary;
    box.appendChild(rich('p', ex.intro, gl, 'ex-intro'));
    var head = el('div', { class: 'ex-step focus-here', tabIndex: -1 }, [el('div', { class: 'cap', text: 'Step ' + (n + 1) + ' of ' + ex.steps.length + ': ' + st.title })]);
    head.appendChild(rich('p', st.text, gl, 'ex' + n));
    if (st.cards && st.cards.length) head.appendChild(el('div', { class: 'ex-cards' }, [st.label ? el('span', { class: 'small', text: st.label + ' ' }) : null].concat(st.cards.map(miniCard))));
    if (st.count !== undefined) head.appendChild(el('p', { class: 'small', text: 'Running count: ' + st.count }));
    if (st.lines && st.lines.length) head.appendChild(el('ul', { class: 'plain' }, st.lines.map(function (l) {
      return el('li', { class: 'line' }, [el('span', { text: l.who + ': ' + l.what }), el('span', { class: 'num', text: '+' + l.points })]);
    })));
    else if (st.scored !== false) head.appendChild(el('p', { class: 'small', text: 'Nothing scores.' }));
    head.appendChild(el('p', { class: 'match-scores', text: Object.keys(st.totals).map(function (k) { return k + ' ' + st.totals[k]; }).join(' · ') }));
    box.appendChild(head);
    box.appendChild(el('div', { class: 'row' }, [
      n > 0 ? el('button', { text: 'Back a step', on: function () { ui.step = n - 1; ui.focusWanted = true; draw(); } }) : null,
      n < ex.steps.length - 1 ? el('button', { class: 'primary', text: 'Next step', on: function () { ui.step = n + 1; ui.focusWanted = true; draw(); } }) : null
    ]));
  }


  /* ---------- players ---------- */
  function playersPage() {
    var list = activePlayers();
    var box = el('section', { class: 'card' }, [el('h2', { text: 'Players' }),
      el('p', { class: 'small', text: 'One list for every game. A new name or colour shows everywhere, past games included.' })]);
    if (!list.length) box.appendChild(el('p', { class: 'small', text: 'No players yet. Add the first one below.' }));
    list.forEach(function (p) {
      var row = el('div', { class: 'person' });
      if (ui.editing === p.id) {
        var input = el('input', { type: 'text', maxLength: 24, value: ui.draft !== undefined ? ui.draft : p.name, label: 'New name for ' + p.name, autocomplete: 'off' });
        input.addEventListener('input', function () { ui.draft = input.value; });
        function save() {
          var name = cleanName(input.value);
          if (!name) { ui.problem = 'A name cannot be empty.'; draw(); return; }
          if (nameTaken(name, p.id)) { ui.problem = 'Someone is already called ' + name + '. Add a letter to tell them apart.'; ui.draft = input.value; draw(); return; }
          changePlayer(p.id, function (x) { x.name = name; });
          ui.editing = null; ui.draft = undefined; ui.problem = null; ui.justEdited = p.id; ui.focusWanted = true; draw();
        }
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
        row.appendChild(el('div', { class: 'row add' }, [input, el('button', { text: 'Save', on: save }),
          el('button', { class: 'quiet', text: 'Cancel', on: function () { ui.editing = null; ui.draft = undefined; ui.problem = null; ui.justEdited = p.id; ui.focusWanted = true; draw(); } })]));
        if (ui.problem) row.appendChild(el('p', { class: 'warn', role: 'alert', text: ui.problem }));
        row.appendChild(el('div', { class: 'cap', text: 'Colour' }));
        row.appendChild(el('div', { class: 'row swatches' }, COLOURS.map(function (c, i) {
          return el('button', { class: 'swatch', pressed: p.color === c, label: 'Colour ' + (i + 1) + (p.color === c ? ', chosen' : ''), style: 'background:' + c,
            on: function () { changePlayer(p.id, function (x) { x.color = c; }); draw(); } });
        })));
        var asking = ui.removing === p.id;
        row.appendChild(el('div', null, [
          asking ? el('button', { class: 'quiet', text: 'Keep ' + p.name, on: function () { ui.removing = null; draw(); } })
            : el('button', { class: 'quiet', text: 'Remove ' + p.name, on: function () { ui.removing = p.id; draw(); } }),
          asking ? el('button', { class: 'quiet', text: 'Yes, remove ' + p.name, on: function () {
            changePlayer(p.id, function (x) { x.hidden = true; }); ui.removing = null; ui.editing = null; paint(); title.focus({ preventScroll: true });
          } }) : null,
          asking ? el('p', { class: 'warn', role: 'alert', text: p.name + ' leaves the list. Their past games and any game in progress keep their name.' }) : null
        ]));
      } else {
        row.appendChild(el('div', { class: 'line person-line' }, [
          el('span', { class: 'chip-like' }, [el('span', { class: 'dot', style: 'background:' + p.color }), el('span', { text: p.name })]),
          el('button', { class: ui.justEdited === p.id ? 'focus-here' : null, text: 'Change', label: 'Change ' + p.name, on: function () { ui.editing = p.id; ui.draft = undefined; ui.problem = null; ui.removing = null; draw(); } })
        ]));
      }
      box.appendChild(row);
    });
    var add = el('input', { type: 'text', maxLength: 24, placeholder: 'Name', label: 'New player name', autocomplete: 'off', value: ui.newName || '' });
    add.addEventListener('input', function () { ui.newName = add.value; if (ui.addProblem) { ui.addProblem = null; draw(); } });
    function addOne() {
      var name = add.value.trim();
      if (!name) return;
      if (!addPlayer(name)) { ui.addProblem = 'Someone is already called ' + cleanName(name) + '.'; draw(); return; }
      ui.newName = ''; ui.addProblem = null; draw();
    }
    add.addEventListener('keydown', function (e) { if (e.key === 'Enter') addOne(); });
    box.appendChild(el('div', { class: 'row add' }, [add, el('button', { text: 'Add player', on: addOne })]));
    if (ui.addProblem) box.appendChild(el('p', { class: 'warn', role: 'alert', text: ui.addProblem }));
    main.appendChild(box);
  }

  /* ---------- history ---------- */
  function historyPage() {
    var all = read('history', { v: 1, list: [] }).list.filter(function (r) { return r && typeof r.game === 'string' && r.game && Array.isArray(r.players) && r.totals; }).slice().reverse();
    var f = ui.filter || (ui.filter = { game: null, player: null });
    var gameList = [], peopleList = [];
    all.forEach(function (r) {
      if (gameList.indexOf(r.game) < 0) gameList.push(r.game);
      r.players.forEach(function (p) { if (peopleList.indexOf(p) < 0) peopleList.push(p); });
    });
    if (!all.length) {
      main.appendChild(el('section', { class: 'card' }, [el('h2', { text: 'No finished games yet' }),
        el('p', { class: 'small', text: 'When a game ends with a winner, it lands here with the final scores.' })]));
      return;
    }
    var shown = all.filter(function (r) { return (!f.game || r.game === f.game) && (!f.player || r.players.indexOf(f.player) >= 0); });
    function gameName(id) { return games[id] ? games[id].name : id.charAt(0).toUpperCase() + id.slice(1); }
    function chips(label, items, key, nameOf) {
      var row = el('div', { class: 'row' });
      [null].concat(items).forEach(function (it) {
        row.appendChild(el('button', { class: 'chip', pressed: f[key] === it, text: it === null ? 'All' : nameOf(it), label: label + ': ' + (it === null ? 'all' : nameOf(it)),
          on: function () { f[key] = it; draw(); } }));
      });
      return row;
    }
    /* A removed player is marked, so a new player with the same name is not mistaken for them. */
    var nameFor = function (id) {
      var r = all.filter(function (x) { return x.players.indexOf(id) >= 0; })[0];
      var gone = players().list.some(function (p) { return p.id === id && p.hidden; });
      return displayName(r, id) + (gone ? ' (removed)' : '');
    };
    var filters = el('section', { class: 'card' }, [el('div', { class: 'cap', text: 'Game' }), chips('Game', gameList, 'game', gameName),
      el('div', { class: 'cap filter-cap', text: 'Player' }), chips('Player', peopleList, 'player', nameFor)]);
    main.appendChild(filters);

    /* win counts for what is shown */
    var tally = {};
    shown.forEach(function (r) {
      r.players.forEach(function (p) { tally[p] = tally[p] || { played: 0, won: 0 }; tally[p].played++; });
      if (tally[r.winner]) tally[r.winner].won++;
    });
    var order = Object.keys(tally).sort(function (a, b) { return tally[b].won - tally[a].won || tally[b].played - tally[a].played; });
    var wins = el('section', { class: 'card' }, [el('div', { class: 'cap', text: 'Wins' + (f.game ? ' at ' + gameName(f.game) : '') })]);
    order.forEach(function (p) {
      wins.appendChild(el('div', { class: 'line' }, [
        el('span', { class: 'chip-like' }, [el('span', { class: 'dot', style: 'background:' + player(p).color }), el('span', { text: nameFor(p) })]),
        el('span', { class: 'num', text: tally[p].won + ' of ' + tally[p].played })
      ]));
    });
    if (!order.length) wins.appendChild(el('p', { class: 'small', text: 'No games match.' }));
    main.appendChild(wins);

    main.appendChild(el('div', { class: 'cap shelf-cap', text: shown.length + (shown.length === 1 ? ' game' : ' games') }));
    shown.forEach(function (r) {
      var g = games[r.game], open = ui.openRecord === r.id;
      var extra = g ? safely(function () { return g.score(r.detail); }, null) : null;
      var scores = r.players.map(function (p) { return displayName(r, p) + ' ' + (r.totals[p] || 0); }).join(' · ');
      var card = el('section', { class: 'card' }, [
        el('div', { class: 'cap', text: gameName(r.game) + (when(r.ended) ? ' · ' + when(r.ended) : '') }),
        el('h2', { text: r.players.indexOf(r.winner) < 0 ? 'No winner recorded' : displayName(r, r.winner) + ' won' + (extra && extra.skunk ? ', a ' + extra.skunk : '') }),
        el('p', { class: 'match-scores', text: scores })
      ]);
      if (open && r.detail && Array.isArray(r.detail.entries)) {
        var hands = r.detail.entries.reduce(function (m, e) { return Math.max(m, e.hand || 1); }, 1);
        card.appendChild(el('p', { class: 'small', text: hands + (hands === 1 ? ' hand' : ' hands') + ', ' + r.detail.entries.length + ' scores' + (when(r.started) ? '. Started ' + when(r.started) : '') + '.' }));
        r.players.forEach(function (p) {
          var mine = r.detail.entries.filter(function (e) { return e.p === p; });
          var play = mine.filter(function (e) { return e.kind === 'play'; }).reduce(function (s, e) { return s + e.pts; }, 0);
          card.appendChild(el('div', { class: 'line' }, [el('span', { text: displayName(r, p) }), el('span', { class: 'small', text: play + ' in play, ' + (mine.reduce(function (s, e) { return s + e.pts; }, 0) - play) + ' from hands' })]));
        });
      }
      card.appendChild(el('button', { class: 'quiet', 'aria-expanded': open ? 'true' : 'false', text: open ? 'Hide the details' : 'Show the details',
        label: (open ? 'Hide the details of ' : 'Show the details of ') + gameName(r.game) + ', ' + scores + (when(r.ended) ? ', ' + when(r.ended) : ''), on: function () { ui.openRecord = open ? null : r.id; draw(); } }));
      main.appendChild(card);
    });
  }

  /* ---------- views ---------- */
  function go(next) {
    /* Rules from a game keep the game screen as it was, half-tapped cards included. */
    if (view.name === 'score' && next.name !== 'learn') pruneFinished(view.id);
    view = next; ui = next.ui || {}; delete next.ui; paint(); window.scrollTo(0, 0);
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
    else if (view.name === 'players') { title.textContent = 'Players'; playersPage(); }
    else if (view.name === 'history') { title.textContent = 'History'; historyPage(); }
    else if (view.name === 'learn') { title.textContent = 'Learn ' + games[view.id].name; learnPage(games[view.id]); }
  }
  function goBack() {
    if (view.name === 'setup') go({ name: 'game', id: view.id });
    else if (view.name === 'learn') go(view.from || { name: 'game', id: view.id });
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
        first ? el('div', { class: 'row' }, [
          first.learn ? el('button', { class: 'primary', text: 'Learn ' + first.name, on: function () { go({ name: 'learn', id: first.id, page: 0 }); } }) : null,
          el('button', { class: first.learn ? '' : 'primary', text: 'Start a game', on: function () { go({ name: 'game', id: first.id }); } })
        ]) : null
      ]);
    }
    var lines = [el('h2', { text: 'Welcome back' }),
      el('p', { text: open ? open + (open === 1 ? ' game' : ' games') + ' in progress.' : 'No games in progress. Pick a game to start one.' })];
    if (last && Array.isArray(last.players) && last.totals) {
      var others = last.players.filter(function (p) { return p !== last.winner; }).map(function (p) { return last.totals[p] || 0; });
      var who = displayName(last, last.winner);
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
        el('span', { class: 'facts', text: g.players[0] + ' to ' + g.players[1] + ' players · about ' + g.minutes + ' minutes' + (g.difficulty ? ' · ' + g.difficulty : '') })
      ]));
    });
    if (!gameIds.length) main.appendChild(el('p', { class: 'small', text: 'Loading the games…' }));
    main.appendChild(el('div', { class: 'row pair more' }, [
      el('button', { text: 'History', on: function () { go({ name: 'history' }); } }),
      el('button', { text: 'Players', on: function () { go({ name: 'players' }); } })
    ]));
  }

  function gamePage(g) {
    var open = openMatches(g.id);
    open.forEach(function (m) { main.appendChild(matchCard(g, m, false)); });
    main.appendChild(el('section', { class: 'card' }, [
      el('p', { text: g.tagline }),
      el('p', { class: 'small', text: g.playersNote || '' }),
      el('div', { class: 'row pair' }, [
        g.learn ? el('button', { class: open.length ? '' : 'primary', text: 'Learn to play', on: function () { go({ name: 'learn', id: g.id, page: 0 }); } }) : null,
        el('button', { class: g.learn ? '' : 'primary', text: open.length ? 'Start another game' : 'Start a game', on: function () { go({ name: 'setup', id: g.id }); } })
      ])
    ]));
  }

  function setup(g) {
    var data = players(), s = slot(g.id);
    if (!ui.picked) {
      ui.picked = s.last.filter(function (id) { return data.list.some(function (p) { return p.id === id && !p.hidden; }); });
      ui.dealer = 0;
    }
    var min = g.players[0], max = g.players[1];
    var who = el('section', { class: 'card' }, [
      el('h2', { text: 'Who is playing?' }),
      el('div', { class: 'cap', text: 'Pick ' + min + (max > min ? ' to ' + max : '') + ' players. Seats follow the order you tap.' })
    ]);
    var row = el('div', { class: 'row' });
    data.list.filter(function (p) { return !p.hidden; }).forEach(function (p) {
      var at = ui.picked.indexOf(p.id);
      row.appendChild(el('button', { class: 'chip', pressed: at >= 0, on: function () {
        if (at >= 0) ui.picked.splice(at, 1); else ui.picked.push(p.id);
        ui.dealer = 0; draw();
      } }, [el('span', { class: 'dot', style: 'background:' + p.color }), el('span', { text: p.name + (at >= 0 ? ' · seat ' + (at + 1) : '') })]));
    });
    if (!activePlayers().length) row.appendChild(el('p', { class: 'small', text: 'No players yet. Add the first one below.' }));
    who.appendChild(row);
    var input = el('input', { type: 'text', maxLength: 24, placeholder: 'Name', label: 'New player name', autocomplete: 'off' });
    function add() {
      var p = addPlayer(input.value);
      if (p) { ui.addProblem = null; if (ui.picked.length < max) ui.picked.push(p.id); draw(); }
      else if (cleanName(input.value)) { ui.addProblem = 'Someone is already called ' + cleanName(input.value) + '. Tap their name above, or add a letter to tell them apart.'; draw(); }
    }
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
    who.appendChild(el('div', { class: 'row add' }, [input, el('button', { text: 'Add player', on: add })]));
    if (ui.addProblem) who.appendChild(el('p', { class: 'warn', role: 'alert', text: ui.addProblem }));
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
    if (g.learn) main.appendChild(el('div', { class: 'row tools' }, [el('button', { text: 'Rules', label: 'Rules of ' + g.name + '. Your game is kept.',
      on: function () { go({ name: 'learn', id: g.id, page: 0, from: { name: 'score', id: g.id, match: view.match, ui: ui } }); } })]));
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
