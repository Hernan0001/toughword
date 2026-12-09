/* It's a Tough Word — production site (toughword.com).
   Static, no server: the day's word is chosen from the visitor's local date.
   Before the launch day (Wednesday, December 9, 2026) a countdown teaser is shown instead of a puzzle. */
(function () {
  'use strict';
  var DATA = window.TOUGH_WORD_DATA;
  var WORDS = DATA.words;
  var BONUS = DATA.bonusSets;
  var SCORE = DATA.scoring;
  var ROOTS_PENALTY = SCORE.rootsPenalty || 20;
  var STORE_KEY = 'itsAToughWord.v1';
  var DAY_MS = 86400000;

  // ---------- date helpers (local calendar dates, no time zones in the math) ----------
  function isoOf(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayNumber(iso) { // days since 1970-01-01 for a YYYY-MM-DD calendar date
    var p = iso.split('-').map(Number);
    return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / DAY_MS);
  }
  function weekdayOf(iso) { // 0=Sun ... 5=Fri ... 6=Sat
    var p = iso.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  }
  function validIso(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(dayNumber(s)); }
  function prettyDate(iso) {
    var p = iso.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2])).toLocaleDateString('en-US',
      { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }
  function mod(a, n) { return ((a % n) + n) % n; }

  var EPOCH = DATA.epoch;
  function puzzleIndex(iso) { return dayNumber(iso) - dayNumber(EPOCH); } // 0 on epoch day
  function wordForDate(iso) { return WORDS[mod(puzzleIndex(iso), WORDS.length)]; }
  function isBonusDay(iso) { return weekdayOf(iso) === DATA.bonusWeekday; }
  function bonusForDate(iso) {
    // count Fridays since the first Friday on/after the epoch
    var firstFriday = dayNumber(EPOCH);
    while (weekdayOf(isoFromDay(firstFriday)) !== DATA.bonusWeekday) firstFriday++;
    var weeks = Math.floor((dayNumber(iso) - firstFriday) / 7);
    return BONUS[mod(weeks, BONUS.length)];
  }
  function isoFromDay(n) {
    var d = new Date(n * DAY_MS);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }

  // ---------- storage ----------
  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || { days: {}, bonus: {} }; }
    catch (e) { return { days: {}, bonus: {} }; }
  }
  function saveStore(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }
  var store = loadStore();
  store.days = store.days || {}; store.bonus = store.bonus || {};

  // ---------- state ----------
  var SITE_URL = 'toughword.com';
  var todayIso = isoOf(new Date());
  var currentIso = todayIso;   // always the visitor's real local date
  function isPreLaunch() { return dayNumber(todayIso) < dayNumber(EPOCH); }
  var puzzle = null;      // current day's saved state
  var bonusState = null;  // current bonus saved state

  function freshPuzzle() { return { guesses: [], wrong: 0, revealed: [], roots: false, status: 'playing', score: null }; }
  function freshBonus(n) { return { picks: new Array(n).fill(null), done: false, correct: null }; }

  // ---------- scoring ----------
  function liveScore(p) {
    return Math.max(SCORE.minimumIfSolved, SCORE.start - SCORE.revealPenalty * p.revealed.length - SCORE.wrongGuessPenalty * p.wrong - ROOTS_PENALTY * (p.roots ? 1 : 0));
  }
  function norm(s) { return (s || '').toLowerCase().replace(/[^a-z]/g, ''); }

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var el = {
    puzzleNo: $('puzzle-no'), puzzleDate: $('puzzle-date'), tabs: $('tabs'),
    viewMain: $('view-main'), viewBonus: $('view-bonus'),
    definition: $('definition'), pos: $('pos'), letters: $('letters'), tiles: $('tiles'), tileHint: $('tile-hint'),
    playArea: $('play-area'), form: $('guess-form'), input: $('guess-input'), revealBtn: $('btn-reveal'), giveupBtn: $('btn-giveup'), rootsBtn: $('btn-roots'), rootsHint: $('roots-hint'), rootsText: $('roots-text'),
    msg: $('msg'), guesses: $('guesses'), liveScore: $('live-score'), liveReveals: $('live-reveals'),
    reveal: $('reveal'), resultTitle: $('result-title'), resultWord: $('result-word'), resultPron: $('result-pron'),
    resultScore: $('result-score'), etym: $('result-etymology'), example: $('result-example'), share: $('btn-share'), toBonus: $('btn-to-bonus'),
    bonusList: $('bonus-list'), bonusSubmit: $('btn-bonus-submit'), bonusResult: $('bonus-result'), bonusScore: $('bonus-score'), bonusShare: $('btn-bonus-share'),
    modal: $('modal'), modalTitle: $('modal-title'), modalStats: $('modal-stats'), modalHelp: $('modal-help'),
    toast: $('toast'), teaser: $('view-teaser'), metaRow: $('meta-row')
  };

  function displayWord(w) { return w.word; }

  // ---------- render main ----------
  function renderMain() {
    var w = wordForDate(currentIso);
    var idx = puzzleIndex(currentIso);
    el.puzzleNo.innerHTML = 'Puzzle <strong>#' + (idx + 1) + '</strong>';
    el.puzzleDate.textContent = prettyDate(currentIso);
    el.definition.textContent = w.definition;
    el.pos.textContent = w.pos;
    el.letters.textContent = w.word.length + ' letters';

    // tiles
    el.tiles.innerHTML = '';
    el.tiles.className = 'tiles' + (w.word.length > 15 ? ' huge' : '');
    var done = puzzle.status !== 'playing';
    for (var i = 0; i < w.word.length; i++) {
      var t = document.createElement('div');
      t.className = 'tile';
      var ch = w.word[i];
      if (done) {
        t.textContent = ch;
        t.classList.add(puzzle.status === 'solved' ? 'solved' : 'givenup');
      } else if (puzzle.revealed.indexOf(i) >= 0) {
        t.textContent = ch;
        t.classList.add('revealed');
      } else {
        t.textContent = '';
      }
      el.tiles.appendChild(t);
    }
    el.tileHint.textContent = done ? '' : (puzzle.revealed.length ? puzzle.revealed.length + ' letter' + (puzzle.revealed.length > 1 ? 's' : '') + ' revealed' : '');

    // guesses list
    el.guesses.innerHTML = '';
    puzzle.guesses.forEach(function (g) { var li = document.createElement('li'); li.textContent = g; el.guesses.appendChild(li); });

    el.liveScore.textContent = liveScore(puzzle);
    el.liveReveals.textContent = puzzle.revealed.length;

    el.playArea.hidden = done;
    el.reveal.hidden = !done;
    if (done) {
      el.resultTitle.textContent = puzzle.status === 'solved' ? 'Solved!' : 'The word was';
      el.resultWord.textContent = displayWord(w);
      el.resultPron.textContent = w.pronunciation ? '/' + w.pronunciation + '/' : '';
      el.resultScore.textContent = 'Score: ' + puzzle.score + ' / 100';
      el.etym.textContent = w.etymology;
      el.example.textContent = '“' + w.example + '”';
      el.toBonus.hidden = !isBonusDay(currentIso);
    }
    // can we reveal more? leave at least nothing hidden? allow all but require the guess still.
    var hiddenLeft = 0;
    for (var j = 0; j < w.word.length; j++) if (puzzle.revealed.indexOf(j) < 0) hiddenLeft++;
    el.revealBtn.disabled = hiddenLeft === 0;
    // roots hint: locked until one wrong guess, usable once
    if (puzzle.roots) {
      el.rootsBtn.disabled = true;
      el.rootsBtn.textContent = '🌱 Roots used';
      el.rootsHint.hidden = false;
      el.rootsText.textContent = w.roots_hint || '';
    } else {
      el.rootsHint.hidden = true;
      el.rootsBtn.disabled = puzzle.wrong < 1;
      el.rootsBtn.textContent = puzzle.wrong < 1 ? '🔒 Roots (after a wrong guess)' : '🌱 Roots hint (−' + ROOTS_PENALTY + ')';
    }
  }

  function useRoots() {
    if (puzzle.status !== 'playing' || puzzle.roots || puzzle.wrong < 1) return;
    puzzle.roots = true;
    savePuzzle();
    setMsg('Roots hint revealed (−' + ROOTS_PENALTY + ').');
    renderMain();
  }

  function setMsg(text, kind) { el.msg.textContent = text || ''; el.msg.className = 'msg' + (kind ? ' ' + kind : ''); }

  function savePuzzle() { store.days[currentIso] = puzzle; saveStore(store); }

  function submitGuess(e) {
    if (e) e.preventDefault();
    if (puzzle.status !== 'playing') return;
    var w = wordForDate(currentIso);
    var raw = el.input.value.trim();
    var g = norm(raw);
    if (!g) { setMsg('Type a word first.', 'bad'); return; }
    if (g === norm(w.word)) {
      puzzle.status = 'solved';
      puzzle.score = liveScore(puzzle);
      savePuzzle();
      setMsg('');
      el.input.value = '';
      renderMain();
      return;
    }
    if (puzzle.guesses.some(function (x) { return norm(x) === g; })) {
      setMsg('You already tried that one.', 'bad');
      shake();
      return;
    }
    puzzle.guesses.push(raw);
    puzzle.wrong++;
    savePuzzle();
    el.input.value = '';
    var note = g.length !== w.word.length ? ' Not quite — it has ' + w.word.length + ' letters.' : ' Not quite.';
    setMsg(note + ' (−' + SCORE.wrongGuessPenalty + ')', 'bad');
    shake();
    renderMain();
  }
  function shake() { el.tiles.classList.remove('shake'); void el.tiles.offsetWidth; el.tiles.classList.add('shake'); }

  function revealLetter() {
    if (puzzle.status !== 'playing') return;
    var w = wordForDate(currentIso);
    for (var i = 0; i < w.word.length; i++) {
      if (puzzle.revealed.indexOf(i) < 0) { puzzle.revealed.push(i); break; }
    }
    savePuzzle();
    setMsg('Letter revealed (−' + SCORE.revealPenalty + ').');
    renderMain();
  }

  function giveUp() {
    if (puzzle.status !== 'playing') return;
    if (!giveUp.armed) {
      giveUp.armed = true;
      el.giveupBtn.textContent = 'Tap again to give up';
      setTimeout(function () { giveUp.armed = false; el.giveupBtn.textContent = 'Give up'; }, 3000);
      return;
    }
    giveUp.armed = false;
    el.giveupBtn.textContent = 'Give up';
    puzzle.status = 'gaveup';
    puzzle.score = SCORE.gaveUp;
    savePuzzle();
    setMsg('');
    renderMain();
  }

  // ---------- bonus ----------
  var bonusSet = null;
  function renderBonus() {
    bonusSet = bonusForDate(currentIso);
    el.bonusList.innerHTML = '';
    bonusSet.items.forEach(function (item, i) {
      var box = document.createElement('div');
      box.className = 'bonus-item';
      box.dataset.index = i;
      var wEl = document.createElement('div');
      wEl.className = 'bword';
      wEl.textContent = item.word;
      box.appendChild(wEl);
      var ch = document.createElement('div');
      ch.className = 'choice';
      [['real', 'Real word'], ['fake', 'Fake']].forEach(function (opt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.pick = opt[0];
        b.textContent = opt[1];
        if (bonusState.picks[i] === opt[0]) b.classList.add('picked');
        b.disabled = bonusState.done;
        b.addEventListener('click', function () {
          if (bonusState.done) return;
          bonusState.picks[i] = opt[0];
          store.bonus[currentIso] = bonusState; saveStore(store);
          renderBonus();
        });
        ch.appendChild(b);
      });
      box.appendChild(ch);
      if (bonusState.done) {
        var ok = isBonusCorrect(item, bonusState.picks[i]);
        var r = document.createElement('div');
        r.className = 'breveal ' + (ok ? 'ok' : 'no');
        var v = document.createElement('span');
        v.className = 'verdict';
        var answerText = item.real ? 'Real word' : 'Fake word';
        v.textContent = (ok ? '✓ ' : '✗ ') + answerText;
        r.appendChild(v);
        r.appendChild(document.createTextNode(item.note));
        box.appendChild(r);
      }
      el.bonusList.appendChild(box);
    });
    var allPicked = bonusState.picks.every(function (p) { return p !== null; });
    el.bonusSubmit.hidden = bonusState.done;
    el.bonusSubmit.disabled = !allPicked;
    el.bonusResult.hidden = !bonusState.done;
    if (bonusState.done) el.bonusScore.textContent = bonusState.correct + ' / ' + bonusSet.items.length + ' correct';
  }
  function isBonusCorrect(item, pick) {
    if (pick === null) return false;
    return pick === (item.real ? 'real' : 'fake');
  }
  function submitBonus() {
    if (bonusState.done) return;
    if (!bonusState.picks.every(function (p) { return p !== null; })) { toast('Answer all five first.'); return; }
    var c = 0;
    bonusSet.items.forEach(function (item, i) { if (isBonusCorrect(item, bonusState.picks[i])) c++; });
    bonusState.done = true;
    bonusState.correct = c;
    store.bonus[currentIso] = bonusState; saveStore(store);
    renderBonus();
  }

  // ---------- views ----------
  function showView(v) {
    el.viewMain.hidden = v !== 'main';
    el.viewBonus.hidden = v !== 'bonus';
    Array.prototype.forEach.call(el.tabs.querySelectorAll('.tab'), function (t) { t.classList.toggle('active', t.dataset.view === v); });
    window.scrollTo(0, 0);
  }

  // ---------- pre-launch teaser ----------
  var countdownTimer = null;
  function renderCountdown() {
    var e = EPOCH.split('-').map(Number);
    var target = new Date(e[0], e[1] - 1, e[2], 0, 0, 0, 0).getTime(); // local midnight at the start of launch day
    var left = Math.max(0, target - Date.now());
    var secs = Math.floor(left / 1000);
    $('cd-days').textContent = Math.floor(secs / 86400);
    $('cd-hours').textContent = Math.floor(secs / 3600) % 24;
    $('cd-mins').textContent = Math.floor(secs / 60) % 60;
    $('cd-secs').textContent = secs % 60;
  }
  function showTeaser(on) {
    el.teaser.hidden = !on;
    el.metaRow.hidden = on;
    if (on) {
      el.viewMain.hidden = true;
      el.viewBonus.hidden = true;
      el.tabs.hidden = true;
      renderCountdown();
      if (!countdownTimer) countdownTimer = setInterval(renderCountdown, 1000);
    } else if (countdownTimer) {
      clearInterval(countdownTimer); countdownTimer = null;
    }
  }

  // ---------- midnight rollover: move to the new day's puzzle without a reload ----------
  setInterval(function () {
    var now = isoOf(new Date());
    if (now !== todayIso) {
      todayIso = now;
      currentIso = now;
      loadDay();
    }
  }, 15000);

  function loadDay() {
    if (isPreLaunch()) { showTeaser(true); return; }
    showTeaser(false);
    puzzle = store.days[currentIso] || freshPuzzle();
    if (typeof puzzle.roots !== 'boolean') puzzle.roots = false;
    var bonus = isBonusDay(currentIso);
    el.tabs.hidden = !bonus;
    if (bonus) {
      bonusSet = bonusForDate(currentIso);
      bonusState = store.bonus[currentIso] || freshBonus(bonusSet.items.length);
    }
    renderMain();
    if (bonus) renderBonus();
    showView('main');
    setMsg('');
  }

  // ---------- stats ----------
  function computeStats() {
    var days = store.days;
    var finished = Object.keys(days).filter(function (k) { return days[k].status !== 'playing'; });
    var solved = finished.filter(function (k) { return days[k].status === 'solved'; });
    // streaks: consecutive calendar days solved
    var solvedDays = solved.map(dayNumber).sort(function (a, b) { return a - b; });
    var max = 0, run = 0, prev = null;
    solvedDays.forEach(function (n) { run = (prev !== null && n === prev + 1) ? run + 1 : 1; prev = n; if (run > max) max = run; });
    // current streak: ending today (or yesterday if today not yet solved)
    var set = {}; solvedDays.forEach(function (n) { set[n] = true; });
    // reference day = today (the visitor's local date)
    var t = dayNumber(currentIso);
    var cur = 0, start = set[t] ? t : t - 1;
    while (set[start]) { cur++; start--; }
    var buckets = [0, 0, 0, 0, 0]; // 1-20, 21-40, 41-60, 61-80, 81-100 for solved; gave up separate
    var gaveUp = 0;
    finished.forEach(function (k) {
      var d = days[k];
      if (d.status === 'gaveup') { gaveUp++; return; }
      var s = d.score;
      var b = s <= 20 ? 0 : s <= 40 ? 1 : s <= 60 ? 2 : s <= 80 ? 3 : 4;
      buckets[b]++;
    });
    var bonusDone = Object.keys(store.bonus).filter(function (k) { return store.bonus[k].done; });
    var bonusCorrect = bonusDone.reduce(function (a, k) { return a + (store.bonus[k].correct || 0); }, 0);
    return { played: finished.length, solved: solved.length, cur: cur, max: max, buckets: buckets, gaveUp: gaveUp,
      bonusPlayed: bonusDone.length, bonusCorrect: bonusCorrect };
  }
  function renderStats() {
    var s = computeStats();
    $('st-played').textContent = s.played;
    $('st-win').textContent = (s.played ? Math.round(100 * s.solved / s.played) : 0) + '%';
    $('st-streak').textContent = s.cur;
    $('st-max').textContent = s.max;
    var labels = ['1–20', '21–40', '41–60', '61–80', '81–100', 'Gave up'];
    var vals = s.buckets.concat([s.gaveUp]);
    var mx = Math.max.apply(null, vals.concat([1]));
    el.modal.querySelector('#st-dist').innerHTML = '';
    labels.forEach(function (lab, i) {
      var row = document.createElement('div'); row.className = 'row';
      var l = document.createElement('span'); l.className = 'lab'; l.textContent = lab;
      var b = document.createElement('div'); b.className = 'bar'; b.style.width = (8 + 84 * vals[i] / mx) + '%'; b.textContent = vals[i];
      if (!vals[i]) { b.style.background = '#cfc4ad'; }
      row.appendChild(l); row.appendChild(b);
      el.modal.querySelector('#st-dist').appendChild(row);
    });
    $('st-bonus').textContent = s.bonusPlayed ? s.bonusPlayed + ' bonus round' + (s.bonusPlayed > 1 ? 's' : '') + ' played · ' + s.bonusCorrect + ' correct answers' : 'No bonus rounds played yet.';
  }

  // ---------- share (no spoilers) ----------
  function scoreBar(score, status) {
    if (status === 'gaveup') return '🏳️';
    var full = Math.round(score / 10);
    var s = '';
    for (var i = 0; i < 10; i++) s += i < full ? '🟧' : '⬜';
    return s;
  }
  function mainShareText() {
    var idx = puzzleIndex(currentIso);
    var lines = ['It’s a Tough Word #' + (idx + 1)];
    if (puzzle.status === 'solved') {
      lines.push('Solved ✅ · ' + puzzle.wrong + ' wrong guess' + (puzzle.wrong === 1 ? '' : 'es') + ' · ' + puzzle.revealed.length + ' letter' + (puzzle.revealed.length === 1 ? '' : 's') + ' revealed');
    } else {
      lines.push('Gave up 🏳️');
    }
    lines.push(scoreBar(puzzle.score, puzzle.status) + ' ' + puzzle.score + '/100');
    if (puzzle.roots) lines.push('🌱 Roots hint used');
    if (isBonusDay(currentIso) && bonusState && bonusState.done) {
      lines.push('Friday bonus (real or fake?): ' + bonusState.correct + '/' + bonusSet.items.length);
    }
    var st = computeStats();
    if (st.cur > 0) lines.push('🔥 Streak: ' + st.cur);
    lines.push(SITE_URL);
    return lines.join('\n');
  }
  function bonusShareText() {
    var idx = puzzleIndex(currentIso);
    var marks = bonusSet.items.map(function (item, i) { return isBonusCorrect(item, bonusState.picks[i]) ? '🟩' : '🟥'; }).join('');
    return 'It’s a Tough Word #' + (idx + 1) + '\nFriday bonus: Real word or fake?\n' + marks + ' ' + bonusState.correct + '/' + bonusSet.items.length + '\n' + SITE_URL;
  }
  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      toast(ok ? 'Result copied.' : 'Could not copy. Here it is:\n' + text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Result copied.'); }, fallback);
    } else if (navigator.share) {
      navigator.share({ text: text }).catch(fallback);
    } else { fallback(); }
  }
  var toastTimer;
  function toast(t) {
    el.toast.textContent = t; el.toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  // ---------- modal ----------
  function openModal(which) {
    el.modal.hidden = false;
    el.modalTitle.textContent = which === 'help' ? 'How to play' : 'Statistics';
    el.modalStats.hidden = which === 'help';
    el.modalHelp.hidden = which !== 'help';
    if (which !== 'help') renderStats();
  }
  function closeModal() { el.modal.hidden = true; }


  // ---------- events ----------
  el.form.addEventListener('submit', submitGuess);
  el.revealBtn.addEventListener('click', revealLetter);
  el.rootsBtn.addEventListener('click', useRoots);
  el.giveupBtn.addEventListener('click', giveUp);
  el.bonusSubmit.addEventListener('click', submitBonus);
  el.share.addEventListener('click', function () { copyText(mainShareText()); });
  el.bonusShare.addEventListener('click', function () { copyText(bonusShareText()); });
  el.toBonus.addEventListener('click', function () { showView('bonus'); });
  Array.prototype.forEach.call(el.tabs.querySelectorAll('.tab'), function (t) {
    t.addEventListener('click', function () { showView(t.dataset.view); });
  });
  $('btn-stats').addEventListener('click', function () { openModal('stats'); });
  $('btn-help').addEventListener('click', function () { openModal('help'); });
  $('btn-close-modal').addEventListener('click', closeModal);
  el.modal.addEventListener('click', function (e) { if (e.target === el.modal) closeModal(); });

  // expose a tiny read-only hook for automated tests
  window.ToughWord = {
    wordForDate: function (iso) { return wordForDate(iso).word; },
    isBonusDay: isBonusDay,
    bonusForDate: function (iso) { return bonusForDate(iso).items.map(function (i) { return i.word; }); },
    puzzleNumber: function (iso) { return puzzleIndex(iso) + 1; },
    shareText: mainShareText,
    bonusShareText: bonusShareText
  };

  loadDay();
})();
