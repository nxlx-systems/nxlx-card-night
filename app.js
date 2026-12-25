/* Card Night Scorekeeper: the shell. It owns the game shelf, players, setup and saving.
   Each game is its own file in games/ and registers itself with CardNight.register(). */
(function (root) {
  'use strict';

  var APP_VERSION = 4;
  var PREFIX = 'nxcn.';            // every saved key starts with this; never rename
  var COLOURS = ['#d6452f', '#2f6fd6', '#2f8f5b', '#c9961a', '#8a4fd6', '#d62f8a'];
  var games = {};                  // id -> game module
  var problems = {};               // id -> true when a game file failed to load
  var gameIds = [];                // order on the shelf
  var view = { name: 'shelf' };
  /* A fast second tap after the screen is redrawn would land on whatever button took the first one's place
     (a new hand's score tiles, a second pass, a shorter lesson step, the first button of a new screen).
     Taps in the next moment after a redraw are ignored. */
  /* Only a tap on a different button at the same spot is ignored: a repeated tap on the same button, a tap
     elsewhere, and keyboard presses (detail 0) always count. A button marked `once` (it moves the deal on,
     so a second tap would do it twice) ignores its own repeat too. */
  var savedAt = 0, TAP_GAP = 450, lastTap = null;
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('main button') : null;
    if (!b || !e.detail) return;
    var label = b.getAttribute('data-key') || b.getAttribute('aria-label') || b.textContent, since = Date.now() - savedAt;
    if (lastTap && since >= 0 && since < TAP_GAP && (label !== lastTap.label || b.classList.contains('once')) &&
        Math.abs(e.clientX - lastTap.x) < 32 && Math.abs(e.clientY - lastTap.y) < 32) { e.preventDefault(); e.stopPropagation(); return; }
    lastTap = { label: label, x: e.clientX, y: e.clientY };
  }, true);
  var ui = {};                     // per-screen scratch state, kept between draws
  var saveFailed = false;
  /* Set when a game ended but its History record did not fit. It stays until the record is saved. */
  var historyUnsaved = false;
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
      else if (k === 'key') e.setAttribute('data-key', v);   // a name for the tap guard when the label changes with each tap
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
  /* Readers that never hand back a broken shape, whatever is saved. */
  function players() {
    var d = read('players', { v: 1, list: [] });
    if (!Array.isArray(d.list)) d = { v: 1, list: [] };
    d.list = d.list.filter(function (p) { return p && typeof p.id === 'string' && typeof p.name === 'string'; });
    return d;
  }
  function historyData() {
    var h = read('history', { v: 1, list: [] });
    if (!Array.isArray(h.list)) h = { v: 1, list: [] };
    h.list = h.list.filter(function (r) { return r && typeof r === 'object'; });
    return h;
  }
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
  /* Cut by characters, not code units, so an emoji at the end is never cut in half. */
  function cleanName(name) { return Array.from(String(name || '').trim().replace(/\s+/g, ' ')).slice(0, 24).join(''); }
  function nameTaken(name, exceptId) {
    var n = cleanName(name).toLowerCase();
    return activePlayers().some(function (p) { return p.id !== exceptId && p.name.toLowerCase() === n; });
  }
  /* A game won by partners records both of them. Older records hold one winner. */
  function winnersOf(r) { return Array.isArray(r.winners) && r.winners.length ? r.winners : [r.winner]; }
  function displayName(record, id) {
    var known = players().list.some(function (p) { return p.id === id; });
    if (known) return player(id).name;
    var ps = record && Array.isArray(record.players) ? record.players : [];
    return ((record && record.names) || [])[ps.indexOf(id)] || 'Someone';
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
    var h = historyData(), at = -1;
    h.list.forEach(function (r, i) { if (r.id === record.id) at = i; });
    if (at >= 0) h.list[at] = record; else h.list.push(record);
    return write('history', h);
  }
  function dropHistory(id) {
    var h = historyData();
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
  /* A finished game is kept only while its end card can still be open. On start-up only games that
     ended more than six hours ago go, so opening a second window does not take the end card (and its
     Undo and New game) away from the first. */
  function recordFor(g, m, result) {
    var copyOf = JSON.parse(JSON.stringify(m)); delete copyOf.historyUnsaved;
    return { id: m.recordId, game: g.id, ended: new Date().toISOString(), started: m.started, players: m.players.slice(),
      names: m.players.map(function (p) { return player(p).name; }), totals: result.totals, winner: result.winner, winners: result.winners || [result.winner], detail: copyOf };
  }
  function pruneFinished(id, oldOnly, onlyMatch) {
    var g = games[id];
    if (!g) return;
    var cutoff = Date.now() - 6 * 3600 * 1000;
    var ended = {};
    if (oldOnly) historyData().list.forEach(function (r) { if (r && r.id) ended[r.id] = Date.parse(r.ended); });
    var changed = false, s = slot(id), keep = s.matches.filter(function (m) {
      if (winnerOf(g, m) === null) return true;
      if (m.historyUnsaved) {   // try its History record again; until it fits, the game is not thrown away
        var ok = !!m.recordId && putHistory(recordFor(g, m, g.score(m)));
        if (!ok) return true;
        delete m.historyUnsaved; changed = true;
      }
      if (onlyMatch && m.id !== onlyMatch) return true;   // leaving one game never clears another window's end card
      return oldOnly ? ended[m.recordId] > cutoff : false;
    });
    if (changed || keep.length !== s.matches.length) { s.matches = keep; saveSlot(id, s); }
    if (changed) historyUnsaved = slotsHoldUnsaved();
  }
  function slotsHoldUnsaved() {
    return Object.keys(games).some(function (id) { return slot(id).matches.some(function (m) { return m.historyUnsaved; }); });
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
    var exampleDone = true;
    if (page.example) exampleDone = exampleBody(g, body); else page.body.forEach(function (item, i) { body.appendChild(richBlock(item, L.glossary, at + ':' + i)); });
    main.appendChild(body);
    var nav = el('div', { class: 'row learn-nav' }, [
      at > 0 ? el('button', { text: 'Back: ' + pages[at - 1].title, on: function () { turn(at - 1); } }) : null,
      at < pages.length - 1 ? el('button', { class: 'primary', text: 'Next: ' + pages[at + 1].title, on: function () { turn(at + 1); } }) : null
    ]);
    main.appendChild(nav);
    if (at === pages.length - 1 || from) {
      var lead = at === pages.length - 1 && exampleDone;   // one orange button: Next until the last page (and the last step), then the way out
      main.appendChild(el('section', { class: 'card' }, [
        el('div', { class: 'cap', text: from ? 'Done reading?' : 'Ready to play?' }),
        from ? el('button', { class: lead ? 'primary wide' : 'wide', text: 'Back to your game', on: function () { go(from); } })
            : el('button', { class: lead ? 'primary wide' : 'wide', text: 'Start a game of ' + g.name, on: function () { go({ name: 'setup', id: g.id }); } })
      ]));
    }
    main.appendChild(el('details', { class: 'card contents' }, [el('summary', { text: 'Jump to a page (' + pages.length + ' in all)' }),
      el('ul', { class: 'plain' }, pages.map(function (p, i) {
        return el('li', null, [el('button', { class: 'quiet', text: (i + 1) + '. ' + p.title, 'aria-current': i === at ? 'page' : null, on: function () { turn(i); } })]);
      }))]));
  }
  /* The worked example: one real deal, step by step. Every point comes from the game's own scoring. */
  var lessonStep = {};   // the step reached in each worked example, kept while the app is open
  function exampleBody(g, box) {
    var ex = safely(function () { return g.learn.example.steps(); }, null);
    if (!ex) { box.appendChild(el('p', { class: 'warn', text: 'PROBLEM: the example could not be shown.' })); return true; }
    var n = Math.max(0, Math.min(ui.step !== undefined ? ui.step : lessonStep[g.id] || 0, ex.steps.length - 1)), st = ex.steps[n], gl = g.learn.glossary;
    lessonStep[g.id] = n;
    box.appendChild(rich('p', ex.intro, gl, 'ex-intro'));
    box.appendChild(el('p', { class: 'small ex-hint', text: 'It plays out in ' + ex.steps.length + ' steps, all on this page. The step buttons below move through it.' }));
    var dots = el('div', { class: 'ex-dots', 'aria-hidden': 'true' }, ex.steps.map(function (s, i) { return el('span', { class: i <= n ? 'on' : null }); }));
    var head = el('div', { class: 'ex-step focus-here', tabIndex: -1 }, [dots, el('div', { class: 'cap', text: 'Step ' + (n + 1) + ' of ' + ex.steps.length + ': ' + st.title })]);
    head.appendChild(rich('p', st.text, gl, 'ex' + n));
    if (st.cards && st.cards.length) head.appendChild(el('div', { class: 'ex-cards' }, [st.label ? el('span', { class: 'small', text: st.label + ' ' }) : null].concat(st.cards.map(miniCard))));
    if (st.count !== undefined) head.appendChild(el('p', { class: 'small', text: 'Running count: ' + st.count }));
    if (st.lines && st.lines.length) head.appendChild(el('ul', { class: 'plain' }, st.lines.map(function (l) {
      return el('li', { class: 'line' }, [el('span', { text: l.who + ': ' + l.what }), el('span', { class: 'num', text: (l.points > 0 ? '+' : '') + l.points })]);
    })));
    else if (st.scored !== false) head.appendChild(el('p', { class: 'small', text: 'Nothing scores.' }));
    head.appendChild(el('p', { class: 'match-scores', text: Object.keys(st.totals).map(function (k) { return k + ' ' + st.totals[k]; }).join(' · ') }));
    /* Two fixed places, so Next step never moves under the finger when Previous step appears. */
    head.appendChild(el('div', { class: 'ex-nav' }, [
      n > 0 ? el('button', { text: 'Previous step', on: function () { ui.step = n - 1; ui.focusWanted = true; draw(); } }) : el('span'),
      n < ex.steps.length - 1 ? el('button', { class: 'primary', text: 'Next step', on: function () { ui.step = n + 1; ui.focusWanted = true; draw(); } })
        : el('p', { class: 'small ex-done', text: 'That was the last step.' })
    ]));
    box.appendChild(head);
    return n === ex.steps.length - 1;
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
          return el('button', { class: 'swatch', key: 'colour-' + p.id + '-' + i, pressed: p.color === c, label: 'Colour ' + (i + 1) + (p.color === c ? ', chosen' : ''), style: 'background:' + c,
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
    var all = historyData().list.filter(function (r) { return r && typeof r.game === 'string' && r.game && Array.isArray(r.players) && r.totals; }).slice().reverse();
    var f = ui.filter || (ui.filter = { game: null, player: null });
    var keepFilter = function () {   // after a removal, a filter with nothing left goes back to All
      if (f.game && !all.some(function (r) { return r.game === f.game; })) f.game = null;
      if (f.player && !all.some(function (r) { return r.players.indexOf(f.player) >= 0; })) f.player = null;
    };
    keepFilter();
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
      winnersOf(r).forEach(function (w) { if (tally[w]) tally[w].won++; });   // partners share a win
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
        el('h2', { text: r.players.indexOf(r.winner) < 0 ? 'No winner recorded' : winnersOf(r).map(function (w) { return displayName(r, w); }).join(' and ') + ' won' + (extra && extra.skunk ? ', a ' + extra.skunk : '') }),
        el('p', { class: 'match-scores', text: scores })
      ]);
      if (open) {
        /* Each game says what its details are. */
        var lines = g && g.details ? safely(function () { return g.details(r.detail, function (p) { return displayName(r, p); }); }, []) : [];
        if (when(r.started)) card.appendChild(el('p', { class: 'small', text: 'Started ' + when(r.started) + '.' }));
        (Array.isArray(lines) ? lines : []).forEach(function (t) { card.appendChild(el('p', { class: 'small detail-line', text: String(t) })); });
        /* A game ended by a wrong tap can be taken out of History, with its win. Two taps, like Delete on the shelf. */
        var asking = ui.forgetting === r.id;
        card.appendChild(asking ? el('button', { class: 'quiet', text: 'Keep it', on: function () { ui.forgetting = null; draw(); } })
          : el('button', { class: 'quiet', text: 'Remove from History', label: 'Remove from History: ' + gameName(r.game) + ', ' + scores, on: function () { ui.forgetting = r.id; draw(); } }));
        if (asking) {
          card.appendChild(el('button', { class: 'quiet', text: 'Yes, remove it', on: function () { dropHistory(r.id); ui.forgetting = null; ui.openRecord = null; draw(); } }));
          card.appendChild(el('p', { class: 'warn', role: 'alert', text: 'This takes the game and its win out of History. It cannot be brought back.' }));
        }
      }
      card.appendChild(el('button', { class: 'quiet', 'aria-expanded': open ? 'true' : 'false', text: open ? 'Hide the details' : 'Show the details',
        id: 'toggle-' + r.id, label: (open ? 'Hide the details of ' : 'Show the details of ') + gameName(r.game) + ', ' + scores + (when(r.ended) ? ', ' + when(r.ended) : ''), on: function () { ui.openRecord = open ? null : r.id; ui.focusId = 'toggle-' + r.id; draw(); } }));
      main.appendChild(card);
    });
  }


  /* ---------- backup, restore, the safety copy and updates ---------- */
  var CACHE_NAME = 'nxcn-app';
  var SAFETY = 'safety';                         // the copy taken before an update or a restore
  var KEY_OK = /^(players|history|welcomed|game\.[a-z0-9-]+)$/;
  var LINKS = { sibling: 'https://nxlx.gumroad.com/l/phase-ten-scorekeeper', shop: 'https://nxlx.gumroad.com' };
  var conflictNote = false, offered = null, updateState = null, flash = null;
  function allData() {
    var data = {}, i, k;
    try {
      for (i = 0; i < localStorage.length; i++) {
        k = localStorage.key(i);
        if (k && k.indexOf(PREFIX) === 0 && KEY_OK.test(k.slice(PREFIX.length))) {
          try { data[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k)); } catch (err) {}
        }
      }
    } catch (err) {}
    return data;
  }
  /* Replace every Card Night key with `data`. Keys of other apps, and the safety copy, are never touched. */
  function replaceAll(data) {
    var old = Object.keys(allData());
    try {
      old.forEach(function (k) { localStorage.removeItem(PREFIX + k); });
      Object.keys(data).forEach(function (k) { if (KEY_OK.test(k)) localStorage.setItem(PREFIX + k, JSON.stringify(data[k])); });
      saveFailed = false; return true;
    } catch (err) { saveFailed = true; return false; }
  }
  function takeSafety(why) { return write(SAFETY, { at: new Date().toISOString(), why: why, from: APP_VERSION, data: allData() }); }
  function safetyCopy() { var s = read(SAFETY, null); return s && s.data && typeof s.data === 'object' ? s : null; }
  function summary(data) {
    var people = (data.players && Array.isArray(data.players.list) ? data.players.list : []).filter(function (p) { return !p.hidden; }).length;
    var done = data.history && Array.isArray(data.history.list) ? data.history.list.length : 0, open = 0;
    Object.keys(data).forEach(function (k) {
      if (!/^game\./.test(k) || !data[k] || !Array.isArray(data[k].matches)) return;
      var g = games[k.slice(5)];
      open += data[k].matches.filter(function (m) { return !g || safely(function () { return winnerOf(g, m) === null; }, true); }).length;   // a finished game waiting on its end card is not in progress
    });
    return people + (people === 1 ? ' player, ' : ' players, ') + done + (done === 1 ? ' finished game' : ' finished games') + ' and ' + open + (open === 1 ? ' game in progress' : ' games in progress');
  }
  function goodShape(k, v) {
    var isObj = function (x) { return !!x && typeof x === 'object' && !Array.isArray(x); };
    if (k === 'welcomed') return typeof v === 'boolean';
    if (k === 'players') return isObj(v) && Array.isArray(v.list) && v.list.every(function (p) { return isObj(p) && typeof p.id === 'string' && typeof p.name === 'string'; });
    if (k === 'history') return isObj(v) && Array.isArray(v.list) && v.list.every(function (r) { return isObj(r) && Array.isArray(r.players); });
    var g = games[k.slice(5)];
    return isObj(v) && Array.isArray(v.matches) && v.matches.every(function (m) { return isObj(m) && Array.isArray(m.players) && (!g || !g.goodState || safely(function () { return g.goodState(m); }, false)); });
  }
  function backupText(data) { return JSON.stringify({ kind: 'card-night-backup', format: 1, app: APP_VERSION, made: new Date().toISOString(), data: data || allData() }, null, 1); }
  function parseBackup(text) {
    text = String(text || '').replace(/^﻿/, '').trim();
    var a = text.indexOf('{'), b = text.lastIndexOf('}'), b2;   // allow extra words around a pasted backup
    try { b2 = JSON.parse(text.slice(a, b + 1)); } catch (err) { return { problem: 'This is not a Card Night backup, or part of it is missing.' }; }
    if (!b2 || b2.kind !== 'card-night-backup' || !b2.data || typeof b2.data !== 'object') return { problem: 'This is not a Card Night backup.' };
    if (!(b2.format >= 1)) return { problem: 'This backup could not be read.' };
    if (b2.format > 1) return { problem: 'This backup was made by a newer version of Card Night. Update the app, then try again.' };
    var data = {}, bad = false;
    Object.keys(b2.data).forEach(function (k) {
      if (!KEY_OK.test(k)) return;
      if (/^game\./.test(k) && gameIds.indexOf(k.slice(5)) < 0) return;      // a game this app does not have
      if (goodShape(k, b2.data[k])) data[k] = b2.data[k]; else bad = true;
    });
    if (bad) return { problem: 'This backup is damaged, so it was not used. Nothing was changed.' };
    return { data: data, made: b2.made };
  }
  function backupFile(data) {
    if (data && data.type === 'click') data = null;   // called from a button
    var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };   // the local date, not the UTC one
    var name = 'card-night-backup-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
    var file = new File([backupText(data)], name, { type: 'application/json' });
    /* Share the file alone: a title or text is saved as a second file on some phones. */
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file] }).catch(function (err) { if (err && err.name !== 'AbortError') download(); });
        return;
      }
    } catch (err) {}
    download();
    function download() {
      var url = URL.createObjectURL(file), link = el('a', { href: url, download: name });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }
  }
  function checkUpdate(byHand) {
    if (updateState === 'downloading') return;
    if (!byHand && navigator.onLine === false) return;
    if (byHand) { updateState = 'checking'; draw(); }
    fetch('version.json?fresh=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('version.json ' + r.status); return r.json(); })
      .then(function (v) {
        offered = v && Number(v.version) > APP_VERSION && Array.isArray(v.files) ? v : null;
        updateState = offered ? 'new' : 'current';
        if (view.name === 'shelf' || view.name === 'more') draw();
      })
      .catch(function () { if (byHand) { updateState = 'offline'; draw(); } });
  }
  /* Download every file first. Only when all arrived and really are the new version: safety copy, then switch, then reload. */
  function applyUpdate(v) {
    /* The offered list must be the app's own files, inside the app. */
    var t = Date.now(), files = [];
    v.files.concat(['index.html']).forEach(function (f) { if (typeof f === 'string' && files.indexOf(f) < 0) files.push(f); });
    if (files.indexOf('app.js') < 0 || files.some(function (f) { return /^([a-z]+:|\/|\.\.)/i.test(f) || f.indexOf('..') >= 0; })) {
      updateState = 'failed'; flash = 'That update does not look right, so it was not used. Nothing was changed.'; draw(); return;
    }
    updateState = 'downloading'; draw();
    files.push('version.json');
    Promise.all(files.map(function (f) {
      return fetch(f + '?fresh=' + t, { cache: 'no-store' }).then(function (res) {
        if (!res.ok) throw new Error(f + ' ' + res.status);
        if (f !== 'app.js' && f !== 'index.html' && f !== 'version.json') return [f, res];
        return res.clone().text().then(function (txt) {
          if (f === 'app.js' && txt.indexOf('APP_VERSION = ' + v.version + ';') < 0) throw new Error('not the new version');
          if (f === 'index.html' && txt.indexOf('Card Night') < 0) throw new Error('not the app page');
          if (f === 'version.json' && JSON.parse(txt).version !== v.version) throw new Error('version changed');
          return [f, res];
        });
      });
    })).then(function (got) {
      if (!takeSafety('update')) { var full = new Error('full'); full.full = true; throw full; }
      if (!window.caches) return null;
      /* Keep the old copy of every file, so a failed switch can be put back as it was. */
      return caches.open(CACHE_NAME).then(function (cache) {
        return Promise.all(got.map(function (x) { return cache.match(x[0]); })).then(function (olds) {
          var order = got.filter(function (x) { return x[0] !== 'version.json'; }).concat(got.filter(function (x) { return x[0] === 'version.json'; }));
          return order.reduce(function (p, x) { return p.then(function () { return cache.put(x[0], x[1]); }); }, Promise.resolve()).catch(function () {
            return Promise.all(got.map(function (x, i) { return olds[i] ? cache.put(x[0], olds[i]) : cache.delete(x[0]); })).then(function () {
              var e = new Error('switch failed'); e.putBack = true; throw e;
            }, function () { var e = new Error('mixed'); e.mixed = true; throw e; });
          });
        });
      });
    }).then(function () {
      /* Ready. If the player went into a game meanwhile, wait until they leave it. */
      if (view.name === 'more' || view.name === 'shelf') location.reload(); else reloadWhenFree = true;
    }, function (err) {
      updateState = 'failed';
      flash = err && err.full ? 'Update stopped: this device is out of storage space for the safety copy. Nothing was changed. Save a backup file from More, then remove the old safety copy there.'
        : err && err.mixed ? 'PROBLEM: the update stopped halfway and could not be undone. Your games and scores are safe. Connect to the internet and tap Update now again to finish it.'
        : 'The update did not finish, so nothing was changed. Try again with a better connection.';
      if (err && err.mixed) offered = v;
      if (err && err.message === 'version changed') { flash = 'A newer update came out while this one downloaded. Checking again.'; updateState = 'checking'; draw(); checkUpdate(); return; }
      draw();
    });
  }

  /* ---------- More: backup, restore, updates, install, about ---------- */
  function morePage() {
    var safe = safetyCopy();
    if (flash) main.appendChild(el('p', { class: 'card flash', role: 'status', text: flash }));
    flash = null;
    main.appendChild(el('section', { class: 'card' }, [el('h2', { text: 'Back up' }),
      el('p', { class: 'small', text: 'One file with every player, game and score on this device: ' + summary(allData()) + '. Keep it somewhere safe, such as your cloud storage.' }),
      el('div', { class: 'row pair' }, [el('button', { class: 'primary', text: 'Save a backup file', on: backupFile }),
        el('button', { text: ui.copied ? 'Copied' : 'Copy as text', on: function () {
          var done = function () { ui.copied = true; draw(); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(backupText()).then(done, function () { ui.showText = true; draw(); });
          else { ui.showText = true; draw(); }
        } })]),
      ui.showText ? el('textarea', { class: 'backup-text', readOnly: true, value: backupText(), label: 'Backup as text. Select it all and copy it.' }) : null
    ]));

    var restore = el('section', { class: 'card' }, [el('h2', { text: 'Restore' }),
      el('p', { class: 'small', text: 'Put back a backup. It replaces everything on this device, and a safety copy of what is here now is kept first.' })]);
    if (ui.pending) {
      restore.appendChild(el('p', { class: 'warn', role: 'alert', text: 'This backup' + (when(ui.pending.made) ? ' from ' + when(ui.pending.made) : '') + ' holds ' + summary(ui.pending.data) + '. Restoring replaces everything on this device.' }));
      restore.appendChild(el('div', { class: 'row' }, [
        el('button', { text: 'Keep what is here', on: function () { ui.pending = null; draw(); } }),
        el('button', { text: 'Yes, replace everything', on: function () {
          var data = ui.pending.data, snap = allData(); ui.pending = null;
          if (!takeSafety('restore')) { flash = 'This device is out of storage space, so a safety copy could not be kept. Nothing was changed. Save a backup file, then remove the old safety copy below.'; draw(); return; }
          if (!replaceAll(data)) {
            flash = replaceAll(snap) ? 'The backup did not fit on this device. Everything you had is back as it was.'
              : 'PROBLEM: the backup did not fit, and putting back what was here also failed. What you had is kept in the safety copy below.';
            draw(); return;
          }
          flash = 'Backup restored: ' + summary(allData()) + '.'; ui = {}; draw();
        } })
      ]));
    } else {
      var picker = el('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'vh', id: 'restore-file', tabIndex: -1, 'aria-label': 'Backup file to restore' });
      picker.addEventListener('change', function () {
        var f = picker.files && picker.files[0];
        if (!f) return;
        if (f.size > 5000000) { ui.restoreProblem = 'That file is far too big to be a Card Night backup.'; draw(); return; }
        f.text().then(function (txt) { var r = parseBackup(txt); if (r.problem) { ui.restoreProblem = r.problem; } else { ui.pending = r; ui.restoreProblem = null; } draw(); },
          function () { ui.restoreProblem = 'That file could not be read.'; draw(); });
      });
      restore.appendChild(picker);
      restore.appendChild(el('div', { class: 'row pair' }, [el('button', { text: 'Pick a backup file', on: function () { picker.click(); } }),
        el('button', { text: 'Paste a backup', on: function () { ui.paste = !ui.paste; draw(); } })]));
      if (ui.paste) {
        var area = el('textarea', { class: 'backup-text', label: 'Paste the backup text here', placeholder: 'Paste the backup text here', value: ui.pasteText || '' });
        area.addEventListener('input', function () { ui.pasteText = area.value; });
        restore.appendChild(area);
        restore.appendChild(el('button', { class: 'wide', text: 'Read the pasted backup', on: function () {
          var r = parseBackup(area.value); if (r.problem) ui.restoreProblem = r.problem; else { ui.pending = r; ui.restoreProblem = null; ui.paste = false; } draw();
        } }));
      }
      if (ui.restoreProblem) restore.appendChild(el('p', { class: 'warn', role: 'alert', text: ui.restoreProblem }));
    }
    if (ui.rescue) restore.appendChild(el('button', { class: 'primary wide', text: 'Save what you had as a file', on: function () { backupFile(ui.rescue); } }));
    if (safe) {
      var asking = ui.undoSafety;
      restore.appendChild(el('div', { class: 'cap filter-cap', text: 'Safety copy' }));
      restore.appendChild(el('p', { class: 'small', text: 'Saved ' + when(safe.at) + ', just before ' + (safe.why === 'update' ? 'an update' : 'a restore') + ': ' + summary(safe.data) + '. Use it if anything looks wrong.' }));
      restore.appendChild(asking ? el('div', { class: 'row' }, [
        el('button', { text: 'Keep what is here', on: function () { ui.undoSafety = false; draw(); } }),
        el('button', { text: 'Yes, put the safety copy back', on: function () {
          /* A swap: what is here now becomes the safety copy, so this can be undone too. */
          var now = { at: new Date().toISOString(), why: 'restore', from: APP_VERSION, data: allData() };
          if (!replaceAll(safe.data) || !write(SAFETY, now)) {
            /* Undo: what was here goes back. If even that fails, offer it as a file at once. */
            if (replaceAll(now.data)) { write(SAFETY, safe); flash = 'There is not enough storage space to swap safely. Nothing was changed.'; }
            else { ui.rescue = now.data; flash = 'PROBLEM: the swap did not fit on this device. Save what you had as a file now, with the button below.'; }
            ui.undoSafety = false; draw(); return;
          }
          flash = 'Safety copy put back: ' + summary(allData()) + '.'; ui = {}; draw();
        } })]) : el('div', { class: 'row' }, ui.dropSafety ? [
          el('button', { text: 'Yes, remove it', on: function () { try { localStorage.removeItem(PREFIX + SAFETY); } catch (err) {} ui.dropSafety = false; flash = 'Safety copy removed.'; draw(); } }),
          el('button', { text: 'Keep the safety copy', on: function () { ui.dropSafety = false; draw(); } })   // second, where Remove was tapped
        ] : [
          el('button', { text: 'Put the safety copy back', on: function () { ui.undoSafety = true; draw(); } }),
          el('button', { text: 'Remove the safety copy', on: function () { ui.dropSafety = true; draw(); } })
        ]));
    }
    main.appendChild(restore);

    var upd = el('section', { class: 'card' }, [el('h2', { text: 'Updates' }), el('p', { class: 'small', text: 'You have version ' + APP_VERSION + '. Updates only happen when you tap Update now, and your scores are kept.' })]);
    var said = { checking: 'Checking…', current: 'This is the latest version.', offline: 'Could not check. You may be offline.', downloading: 'Downloading the update…', failed: 'The last update did not finish. Nothing was changed.' }[updateState];
    if (offered) upd.appendChild(el('p', { text: 'Version ' + offered.version + ' is ready: ' + (offered.notes || 'a newer version.') + ' Update it from the home page.' }));
    else if (said) upd.appendChild(el('p', { role: 'status', text: said }));
    upd.appendChild(el('button', { text: 'Check for updates', on: function () { checkUpdate(true); } }));
    main.appendChild(upd);

    main.appendChild(el('section', { class: 'card' }, [el('h2', { text: 'Put it on your home screen' }),
      el('p', { class: 'small', text: 'Installed, Card Night opens like an app and works with no connection.' }),
      el('details', null, [el('summary', { text: 'iPhone or iPad' }), el('ul', { class: 'learn-list' }, [
        el('li', { text: 'Open this page in Safari.' }), el('li', { text: 'Tap the Share button (a square with an arrow), then Add to Home Screen.' }),
        el('li', { text: 'On iPhone and iPad, the home screen app keeps its own scores, apart from Safari. To move scores across, back up in one and restore in the other.' })])]),
      el('details', null, [el('summary', { text: 'Android' }), el('ul', { class: 'learn-list' }, [
        el('li', { text: 'Open this page in Chrome.' }), el('li', { text: 'Tap the menu (three dots), then Add to Home screen or Install app.' })])]),
      el('details', null, [el('summary', { text: 'Computer' }), el('ul', { class: 'learn-list' }, [
        el('li', { text: 'In Chrome or Edge: click the install button at the right end of the address bar, or open the menu and choose Install.' }),
        el('li', { text: 'In Safari on a Mac: File, then Add to Dock.' })])])
    ]));

    main.appendChild(el('section', { class: 'card' }, [el('h2', { text: 'About' }),
      el('p', { text: 'Card Night Scorekeeper, also called NXLX.Scorekeeper. Made by Anthony Giglio, NXLX.Systems, Saskatoon.' }),
      el('p', { class: 'small', text: 'No account, no ads, no subscription. Everything stays on this device.' }),
      el('p', { class: 'small', text: 'The rules are written in our own words. Sources: pagat.com and the American Cribbage Congress.' }),
      el('div', { class: 'row pair' }, [
        el('a', { class: 'button-link', href: LINKS.sibling, target: '_blank', rel: 'noopener', text: 'Phase 10 Scorekeeper' }),
        el('a', { class: 'button-link', href: LINKS.shop, target: '_blank', rel: 'noopener', text: 'More from NXLX' })
      ])
    ]));
  }

  /* ---------- views ---------- */
  var reloadWhenFree = false;
  function go(next) {
    if (reloadWhenFree && (next.name === 'shelf' || next.name === 'more')) { location.reload(); return; }
    /* Rules from a game keep the game screen as it was, half-tapped cards included. */
    if (view.name === 'score' && next.name !== 'learn') pruneFinished(view.id, false, view.match);
    view = next; ui = next.ui || {}; delete next.ui; conflictNote = false; paint(); window.scrollTo(0, 0);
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
    var enabled = all.filter(function (n) { return !n.disabled; });
    var target = same || enabled[Math.min(was.index, enabled.length - 1)];
    if (target) target.focus({ preventScroll: true });
  }
  function draw() {
    var was = describe(document.activeElement);
    paint();
    /* A screen can ask for focus on its next step (ui.focusWanted) by marking one element focus-here. */
    var want = ui.focusWanted ? main.querySelector('.focus-here') : null;
    ui.focusWanted = false;
    var banner = ui.focusBanner ? main.querySelector('.banner') : null;
    var byId = ui.focusId ? document.getElementById(ui.focusId) : null;
    ui.focusBanner = false; ui.focusId = null;
    if (want) { want.focus({ preventScroll: true }); want.scrollIntoView({ block: 'nearest' }); }
    else if (banner) { banner.tabIndex = -1; banner.focus({ preventScroll: true }); }   // the game just ended: start from the result, not from Undo
    else if (byId) byId.focus({ preventScroll: true });
    else refocus(was);
  }
  function paint() {
    savedAt = Date.now();
    main.textContent = '';
    notice.textContent = '';
    if (historyUnsaved) {
      notice.appendChild(el('span', { text: 'A game ended, but there was no room on this device to add it to History. It is kept until there is. Save a backup, then free some space. ' }));
      notice.appendChild(el('button', { text: 'Back up now', on: backupFile }));
    } else if (saveFailed) {
      notice.appendChild(el('span', { text: 'The last change could not be saved on this device. Its storage may be full, or private browsing may be on. ' }));
      notice.appendChild(el('button', { text: 'Back up now', on: backupFile }));
    } else if (conflictNote) {
      notice.appendChild(el('span', { text: 'This game was changed in another window, so this screen now shows the latest scores. Your last tap here was not saved: make it again.' }));
    }
    notice.hidden = !(saveFailed || historyUnsaved || conflictNote);
    var back = view.name !== 'shelf';
    backButton.hidden = !back;
    if (view.name === 'shelf') { title.textContent = 'Card Night'; shelf(); }
    else if (view.name === 'game') { title.textContent = games[view.id].name; gamePage(games[view.id]); }
    else if (view.name === 'setup') { title.textContent = 'New game'; setup(games[view.id]); }
    else if (view.name === 'score') { title.textContent = games[view.id].name; scoreScreen(games[view.id]); }
    else if (view.name === 'more') { title.textContent = 'More'; morePage(); }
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
    var past = historyData().list;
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
      var won = winnersOf(last);
      var others = [];
      last.players.filter(function (p) { return won.indexOf(p) < 0; }).forEach(function (p) { var t = last.totals[p] || 0; if (!(games[last.game] && games[last.game].teams) || others.indexOf(t) < 0) others.push(t); });   // partners share one score
      var who = won.map(function (w) { return displayName(last, w); }).join(' and ');
      var what = games[last.game] ? games[last.game].name : last.game;
      lines.push(el('p', { class: 'small', text: 'Last finished: ' + what + ', ' + who + ' won ' + (last.totals[last.winner] || 0) + ' to ' + others.join(' and ') + '.' }));
    }
    return el('section', { class: 'card welcome' }, lines);
  }

  function shelf() {
    main.appendChild(welcomeCard());
    if (flash) main.appendChild(el('p', { class: 'card flash', role: 'status', text: flash }));
    flash = null;
    /* Updates are offered here only, never during a game. */
    if (offered) {
      var v = offered;
      main.appendChild(el('section', { class: 'card update' }, [el('h2', { text: 'Update available' }),
        el('p', { text: 'Version ' + v.version + ': ' + (v.notes || 'a newer version.') }),
        el('p', { class: 'small', text: updateState === 'downloading' ? 'Downloading. The app reloads when it is done.' : 'Your games and scores are kept, and a safety copy is saved first.' }),
        updateState === 'downloading' ? null : el('div', { class: 'row' }, ui.updating ? [
          el('button', { text: 'Not now', on: function () { ui.updating = false; draw(); } }),
          el('button', { class: 'primary', text: 'Yes, update now', on: function () { ui.updating = false; applyUpdate(v); } })
        ] : [el('button', { class: 'primary', text: 'Update now', on: function () { ui.updating = true; draw(); } })])
      ]));
    }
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
        el('span', { class: 'facts', text: (g.players[0] === g.players[1] ? g.players[0] : g.players[0] + ' to ' + g.players[1]) + ' players · about ' + g.minutes + ' minutes' + (g.difficulty ? ' · ' + g.difficulty : '') })
      ]));
    });
    if (!gameIds.length) main.appendChild(el('p', { class: 'small', text: 'Loading the games…' }));
    main.appendChild(el('div', { class: 'row pair more' }, [
      el('button', { text: 'History', on: function () { go({ name: 'history' }); } }),
      el('button', { text: 'Players', on: function () { go({ name: 'players' }); } }),
      el('button', { text: 'More', label: 'More: backup, updates, install, about', on: function () { go({ name: 'more' }); } })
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
    /* A player removed in another window drops out of the picked seats. */
    var before = ui.picked.length;
    ui.picked = ui.picked.filter(function (id) { return data.list.some(function (p) { return p.id === id && !p.hidden; }); });
    if (ui.picked.length !== before) ui.dealer = 0;
    /* A game's choices can change how many may play (Gin Rummy is for two), so they are settled first. */
    ui.opts = ui.opts || {};
    (g.options || []).forEach(function (o) { if (ui.opts[o.id] === undefined) ui.opts[o.id] = o.choices[0].value; });
    var range = g.playersFor ? safely(function () { return g.playersFor(ui.opts); }, g.players) : g.players;
    var min = range[0], max = range[1];
    /* Choices a game offers before it starts, such as the target score. The first choice is the usual one.
       A choice marked `first` (Which rummy?) comes before the players. */
    function optionCard(o) {
      var orow = el('div', { class: 'row' });
      o.choices.forEach(function (c) {
        orow.appendChild(el('button', { class: 'chip', pressed: ui.opts[o.id] === c.value, text: c.label, on: function () { ui.opts[o.id] = c.value; draw(); } }));
      });
      var chosen = o.choices.filter(function (c) { return c.value === ui.opts[o.id]; })[0];
      main.appendChild(el('section', { class: 'card' }, [el('h2', { text: o.label }), o.help ? el('div', { class: 'small', text: o.help }) : null, orow,
        chosen && chosen.help ? el('p', { class: 'small', text: chosen.help }) : null]));
    }
    (g.options || []).filter(function (o) { return o.first; }).forEach(optionCard);
    var who = el('section', { class: 'card' }, [
      el('h2', { text: 'Who is playing?' }),
      el('div', { class: 'cap', text: 'Pick ' + min + (max > min ? ' to ' + max : '') + ' players. Tap them in order going left around the table.' + (g.teams ? ' ' + (g.teamsNote || 'Partners sit opposite: seats 1 and 3 play seats 2 and 4.') : '') })
    ]);
    var row = el('div', { class: 'row' });
    data.list.filter(function (p) { return !p.hidden; }).forEach(function (p) {
      var at = ui.picked.indexOf(p.id);
      row.appendChild(el('button', { class: 'chip', key: 'seat-' + p.id, pressed: at >= 0, on: function () {
        if (at >= 0) ui.picked.splice(at, 1); else ui.picked.push(p.id);
        ui.dealer = 0; draw();
      } }, [el('span', { class: 'dot', style: 'background:' + p.color }), el('span', { text: p.name + (at >= 0 ? ' · seat ' + (at + 1) : '') })]));
    });
    if (!activePlayers().length) row.appendChild(el('p', { class: 'small', text: 'No players yet. Add the first one below.' }));
    who.appendChild(row);
    /* What is typed is kept in ui, so tapping a chip or coming back to the app does not wipe it. */
    var input = el('input', { type: 'text', maxLength: 24, placeholder: 'Name', label: 'New player name', autocomplete: 'off', value: ui.newName || '' });
    input.addEventListener('input', function () { ui.newName = input.value; });
    function add() {
      var p = addPlayer(input.value);
      if (p) { ui.addProblem = null; ui.newName = ''; if (ui.picked.length < max) ui.picked.push(p.id); draw(); }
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
    /* Choices a game offers before it starts, such as the target score. The first choice is the usual one. */
    (g.options || []).filter(function (o) { return !o.first; }).forEach(optionCard);
    var hint = ui.picked.length < min ? 'Pick at least ' + min + ' players to start.' : ui.picked.length > max ? (g.nameFor ? safely(function () { return g.nameFor(ui.opts); }, g.name) : g.name) + ' takes at most ' + max + ' players here.' : '';
    main.appendChild(el('section', { class: 'card' }, [
      hint ? el('p', { class: 'small', text: hint }) : null,
      el('button', { class: 'primary wide', disabled: !enough, text: 'Start ' + g.name, on: function () {
        var opts = { dealer: ui.dealer }, ok;
        for (ok in ui.opts) opts[ok] = ui.opts[ok];
        var state = g.newGame(ui.picked, opts);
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
      rich: function (text) { return rich('p', text, g.learn && g.learn.glossary, 'score', 'small'); },
      redraw: draw,
      save: function (next) {
        savedAt = Date.now();
        /* Another window may have changed this game since it was drawn here. Theirs is newer: keep it. */
        var painted = s.matches[at], stored = slot(g.id).matches.filter(function (m) { return m.id === view.match; })[0];
        if (!stored || (stored.rev || 0) !== (painted.rev || 0)) { conflictNote = true; ui = {}; draw(); return; }
        conflictNote = false;
        next.rev = (painted.rev || 0) + 1;
        next.id = view.match;
        ui.ending = false;
        var result = g.score(next);
        if (result.winner !== null) {
          if (!next.recordId) next.recordId = newId();
          if (putHistory(recordFor(g, next, result))) { delete next.historyUnsaved; }
          else { next.historyUnsaved = true; historyUnsaved = true; }   // the game is kept until its record fits
          ui.focusBanner = true;
        } else if (next.recordId) {
          dropHistory(next.recordId);   // the win was undone
        }
        putMatch(g.id, next); draw();
      },
      newGame: function () {
        var old = s.matches[at], n = old.players.length;
        var stored = slot(g.id).matches.filter(function (m) { return m.id === old.id; })[0];
        if (!stored || (stored.rev || 0) !== (old.rev || 0)) { conflictNote = true; ui = {}; draw(); return; }
        /* Most games already moved the deal on when the last hand was added, so the next game starts with
           that dealer. A game that moves the deal only when the next hand is dealt (Cribbage) moves it here. */
        var od = (old.dealer || 0) % n;
        var nd = !g.dealsOnNextHand ? od : g.nextDealer ? g.nextDealer(od, n) : (od + 1) % n;
        /* Back to the setup page, with the same people, choices and next dealer filled in. The finished
           game is in History already; go() takes it off the table. */
        var opts = {};
        (g.options || []).forEach(function (o) { if (old[o.id] !== undefined) opts[o.id] = old[o.id]; });
        go({ name: 'setup', id: g.id, ui: { picked: old.players.slice(), dealer: nd, opts: opts } });
      },
      leave: function () { go({ name: 'shelf' }); }   // go() clears a finished game, unless History had no room for it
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
    var endCard = winnerOf(g, s.matches[at]) !== null && !s.matches[at].historyUnsaved && main.querySelector('.banner .banner-title');
    if (endCard) endCard.parentNode.insertBefore(el('div', { class: 'small', text: 'Saved in History.' }), endCard.parentNode.querySelector('.row'));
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
    /* Another tab or the installed app saved: show its newer data here. */
    window.addEventListener('storage', function (e) { if ((!e.key || e.key.indexOf(PREFIX) === 0) && view.name !== 'more') draw(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { if (view.name !== 'more') draw(); checkUpdate(false); } });
    if (location.protocol === 'https:') checkUpdate(false);
    fetch('version.json').then(function (r) { return r.json(); }).then(function (v) {
      gameIds = Array.isArray(v.games) ? v.games : [];
      loadGames(gameIds, function () { gameIds.forEach(function (id) { pruneFinished(id, true); }); historyUnsaved = slotsHoldUnsaved(); draw(); });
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
