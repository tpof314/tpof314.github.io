'use strict';

const STORAGE_KEY = 'owasp-llm-progress-v1';
const TEST_SIZE = 10;
const MAX_TEST_HISTORY = 20;
const LETTERS = 'ABCD';

const app = document.getElementById('app');
const shutterEl = document.getElementById('shutter');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const GLYPHS = '█▓▒░<>/\\[]{}#$%&*+=?01';

const state = {
  sources: {},
  questions: [],
  byId: new Map(),
  tags: [],
  // answers: { [id]: { attempts, correct, last } }, tests: [{ date, score, total }]
  progress: { answers: {}, tests: [] },
  // { mode: 'practise' | 'test' | 'review', tag, items: [{ q, order, choice }], index, streak }
  session: null,
};

// True while a screen transition is running; input is ignored until it ends.
let busy = false;

// ---------- helpers ----------

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pct(n, d) {
  return d ? Math.round((n / d) * 100) : 0;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

const motion = () => !reducedMotion.matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function render(html) {
  app.innerHTML = html;
  // Restart the entrance animation for the new screen.
  app.classList.remove('enter');
  void app.offsetWidth;
  app.classList.add('enter');
  window.scrollTo(0, 0);
}

function centre(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Runs fn behind a screen transition: 'shutter' closes the blast doors over the
// whole page, 'warp' pulls the current question board away into the grid.
async function transition(kind, fn) {
  if (busy) return;
  busy = true;
  try {
    FX.warp();
    if (motion()) {
      if (kind === 'shutter') {
        shutterEl.classList.add('closed');
        await sleep(280);
      } else {
        app.querySelectorAll('.board, .after').forEach(el => el.classList.add('warp-out'));
        await sleep(180);
      }
    }
    fn();
    if (kind === 'shutter' && motion()) await sleep(60);
  } finally {
    shutterEl.classList.remove('closed');
    busy = false;
  }
}

// Decrypts text into el: resolved characters, a short band of random glyphs,
// then the rest kept invisible so the layout does not jump.
function scramble(el, text) {
  if (!el || !motion()) return;
  const start = performance.now();
  const dur = Math.min(750, 250 + text.length * 5);
  function frame(now) {
    if (!el.isConnected) return;
    const k = Math.min(1, (now - start) / dur);
    const n = Math.floor(k * text.length);
    const band = Math.min(text.length, n + 10);
    let noise = '';
    for (let i = n; i < band; i++) {
      noise += text[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    el.innerHTML = k < 1
      ? `${esc(text.slice(0, n))}<span class="glyph">${esc(noise)}</span><span class="ghost">${esc(text.slice(band))}</span>`
      : esc(text);
    if (k < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function countUp(el, to, ms) {
  if (!el) return;
  if (!motion()) { el.textContent = to; return; }
  const start = performance.now();
  (function frame(now) {
    const k = Math.min(1, (now - start) / ms);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(frame);
  })(start);
}

// ---------- progress (stored in this browser only) ----------

function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (p && typeof p.answers === 'object') {
      return { answers: p.answers, tests: Array.isArray(p.tests) ? p.tests : [] };
    }
  } catch (e) { /* storage unavailable or corrupt: start fresh */ }
  return { answers: {}, tests: [] };
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  } catch (e) { /* private mode etc.: progress lasts for this page load only */ }
}

function recordAnswer(id, ok) {
  const a = state.progress.answers[id] || { attempts: 0, correct: 0, last: null };
  a.attempts += 1;
  if (ok) a.correct += 1;
  a.last = ok;
  state.progress.answers[id] = a;
}

function mistakeIds() {
  return state.questions
    .filter(q => state.progress.answers[q.id] && state.progress.answers[q.id].last === false)
    .map(q => q.id);
}

function tagStats(tag) {
  let attempts = 0, correct = 0, seen = 0, total = 0;
  for (const q of state.questions) {
    if (tag && !q.tags.includes(tag)) continue;
    total += 1;
    const a = state.progress.answers[q.id];
    if (!a) continue;
    seen += 1;
    attempts += a.attempts;
    correct += a.correct;
  }
  return { total, seen, attempts, correct, accuracy: pct(correct, attempts) };
}

// ---------- sessions ----------

function makeItems(questions) {
  return shuffle(questions).map(q => ({
    q,
    order: shuffle(q.options.map((_, i) => i)),
    choice: null,
  }));
}

function startSession(session) {
  transition('shutter', () => {
    state.session = { ...session, index: 0, streak: 0 };
    renderQuestion();
  });
}

function startPractise(tag) {
  const qs = state.questions.filter(q => q.tags.includes(tag));
  startSession({ mode: 'practise', tag, items: makeItems(qs) });
}

function startTest() {
  const qs = shuffle(state.questions).slice(0, TEST_SIZE);
  startSession({ mode: 'test', items: makeItems(qs) });
}

function startReview() {
  const qs = mistakeIds().map(id => state.byId.get(id));
  if (!qs.length) return renderHome();
  startSession({ mode: 'review', items: makeItems(qs) });
}

function sessionLabel(s) {
  if (s.mode === 'practise') return `Practise · ${s.tag}`;
  if (s.mode === 'test') return 'Test';
  return 'Review mistakes';
}

// Answers update the question board in place (rather than re-rendering) so the
// chosen button survives to play its effect.
function choose(orig) {
  const s = state.session;
  if (!s || busy) return;
  const item = s.items[s.index];
  const btn = app.querySelector(`.option[data-opt="${orig}"]`);
  if (!btn) return;
  btn.classList.add('pressed');
  setTimeout(() => btn.classList.remove('pressed'), 160);

  if (s.mode === 'test') {
    // Test answers can change until "Next"; they are marked at the end.
    item.choice = orig;
    for (const b of app.querySelectorAll('.option')) {
      const on = Number(b.dataset.opt) === orig;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on);
    }
    const cell = app.querySelectorAll('.cell')[s.index];
    if (cell) cell.classList.add('done');
    app.querySelector('[data-action="next"]').disabled = false;
    const c = centre(btn);
    FX.press(c.x, c.y);
    return;
  }

  if (item.choice !== null) return;
  item.choice = orig;
  const ok = orig === item.q.answer;
  recordAnswer(item.q.id, ok);
  saveProgress();
  s.streak = ok ? s.streak + 1 : 0;
  revealAnswer(s, item, btn, ok);
}

function revealAnswer(s, item, btn, ok) {
  const board = app.querySelector('.board');
  const cell = app.querySelectorAll('.cell')[s.index];
  for (const b of app.querySelectorAll('.option')) {
    b.className = optionClass(item, Number(b.dataset.opt), true);
    b.disabled = true;
  }
  app.querySelector('.after').innerHTML = afterHTML(s);
  updateStreak(s);
  const nextBtn = app.querySelector('[data-action="next"]');
  if (nextBtn) nextBtn.focus({ preventScroll: true });

  const c = centre(btn);
  if (ok) {
    board.classList.add('verified');
    const t = cell ? centre(cell) : c;
    FX.correct(c.x, c.y, t.x, t.y, () => cell && cell.classList.add('ok'), s.streak);
  } else {
    board.classList.add('glitch');
    setTimeout(() => board.classList.remove('glitch'), 600);
    if (cell) cell.classList.add('bad');
    FX.wrong(c.x, c.y);
  }
}

function next() {
  const s = state.session;
  if (!s || busy || s.items[s.index].choice === null) return;
  if (s.index < s.items.length - 1) {
    transition('warp', () => {
      s.index += 1;
      renderQuestion();
    });
  } else {
    transition('shutter', finish);
  }
}

function finish() {
  const s = state.session;
  if (s.mode === 'test') {
    for (const item of s.items) recordAnswer(item.q.id, item.choice === item.q.answer);
    const score = s.items.filter(i => i.choice === i.q.answer).length;
    state.progress.tests.unshift({ date: new Date().toISOString(), score, total: s.items.length });
    state.progress.tests.length = Math.min(state.progress.tests.length, MAX_TEST_HISTORY);
    saveProgress();
  }
  renderResult();
}

function quit() {
  const s = state.session;
  if (s && s.mode === 'test' && s.items.some(i => i.choice !== null)) {
    if (!confirm('Quit this test? Your answers will not be saved.')) return;
  }
  transition('shutter', renderHome);
}

// ---------- views ----------

function renderHome() {
  state.session = null;
  const mistakes = mistakeIds().length;
  const overall = tagStats(null);
  const sources = Object.values(state.sources)
    .map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`)
    .join('');

  render(`
    <p class="kicker">// Control deck</p>
    <h1>Practise OWASP Top 10 for LLMs 2026</h1>
    <p class="lead">${state.questions.length} questions across ${state.tags.length} topics.
      ${overall.attempts ? `Your accuracy so far: ${overall.accuracy}%.` : ''}</p>

    <div class="card-list">
      ${blade('tags', 'MOD-01', 'Practise', 'Pick a topic. Each answer is marked straight away.')}
      ${blade('test', 'MOD-02', 'Test', `${TEST_SIZE} random questions, marked at the end.`)}
      ${blade('review', 'MOD-03', 'Review mistakes', mistakes
        ? `${mistakes} question${mistakes === 1 ? '' : 's'} you last answered wrong.`
        : 'No mistakes to review yet.', !mistakes)}
      ${blade('stats', 'MOD-04', 'Your stats', 'Accuracy by topic and recent test scores.')}
    </div>

    <details class="sources">
      <summary>Sources</summary>
      <ul>${sources}</ul>
    </details>
  `);
}

// A home-screen card styled as a server blade slotted into a rack.
function blade(action, code, title, sub, disabled = false) {
  return `
    <button class="card" data-action="${action}" ${disabled ? 'disabled' : ''}>
      <i class="led" aria-hidden="true"></i><i class="vent" aria-hidden="true"></i>
      <span class="card-kicker">${code}</span>
      <span class="card-title">${esc(title)}</span>
      <span class="card-sub">${esc(sub)}</span>
    </button>`;
}

function renderTags() {
  const rows = state.tags.map(tag => {
    const st = tagStats(tag);
    const meta = st.attempts ? `${st.accuracy}% · ${st.seen}/${st.total}` : `${st.total} questions`;
    return `
      <button class="card" data-action="practise" data-tag="${esc(tag)}">
        <i class="led" aria-hidden="true"></i><i class="vent" aria-hidden="true"></i>
        <span class="tag-row">
          <span class="card-title">${esc(tag)}</span>
          <span class="tag-meta">${meta}</span>
        </span>
        <span class="bar"><span style="width:${pct(st.seen, st.total)}%"></span></span>
      </button>`;
  }).join('');

  render(`
    <div class="quiz-head">
      <span class="quiz-label">Practise</span>
      <button class="link-btn" data-action="home">Home</button>
    </div>
    <h1>Choose a topic</h1>
    <p class="lead">The bar shows how many questions in the topic you have tried.</p>
    <div class="card-list">${rows}</div>
  `);
}

function optionClass(item, orig, reveal) {
  if (reveal) {
    if (orig === item.q.answer) return 'option correct';
    if (orig === item.choice) return 'option wrong';
    return 'option dim';
  }
  return orig === item.choice ? 'option selected' : 'option';
}

// The power-cell progress strip: one cell per question, coloured by result.
function cellsHTML(s) {
  const total = s.items.length;
  const label = `aria-label="Question ${s.index + 1} of ${total}"`;
  if (total > 40) {
    return `<div class="bar" role="img" ${label}><span style="width:${pct(s.index, total)}%"></span></div>`;
  }
  const cells = s.items.map((it, i) => {
    let cls = 'cell';
    if (i === s.index) cls += ' cur';
    if (i < s.index) cls += s.mode === 'test' ? ' done' : it.choice === it.q.answer ? ' ok' : ' bad';
    return `<i class="${cls}"></i>`;
  }).join('');
  return `<div class="cells" role="img" ${label}>${cells}</div>`;
}

// Everything below the board: feedback, the next button and topic chips.
function afterHTML(s) {
  const item = s.items[s.index];
  const q = item.q;
  const answered = item.choice !== null;
  const reveal = answered && s.mode !== 'test';
  const isLast = s.index === s.items.length - 1;
  let html = '';

  if (reveal) {
    const ok = item.choice === q.answer;
    const src = state.sources[q.source];
    const letter = LETTERS[item.order.indexOf(q.answer)];
    html += `
      <div class="feedback ${ok ? 'ok' : 'bad'}" role="status">
        <p class="feedback-title">
          <span class="prompt">&gt;</span> ${ok ? 'Correct' : 'Not quite'}
          <span class="stamp">${ok ? '// Access granted' : `// Answer: ${letter}`}</span>
        </p>
        <p>${esc(q.explanation)}</p>
        ${src ? `<p class="source muted">Source: <a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a></p>` : ''}
      </div>`;
  }

  if (s.mode === 'test' || reveal) {
    const nextLabel = isLast ? (s.mode === 'test' ? 'Finish test' : 'See results') : 'Next question';
    html += `
      <div class="actions">
        <button class="btn" data-action="next" ${answered ? '' : 'disabled'}>${nextLabel}<span class="kbd" aria-hidden="true">↵</span></button>
      </div>`;
  }

  if (reveal) {
    html += `<div class="chips">${q.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>`;
  }
  return html;
}

function updateStreak(s) {
  const el = app.querySelector('.streak');
  if (!el) return;
  const show = s.mode !== 'test' && s.streak >= 2;
  el.hidden = !show;
  if (!show) return;
  el.textContent = `×${s.streak} streak`;
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function renderQuestion() {
  const s = state.session;
  const item = s.items[s.index];
  const q = item.q;
  const reveal = item.choice !== null && s.mode !== 'test';

  const options = item.order.map((orig, i) => `
      <button class="${optionClass(item, orig, reveal)}" data-action="choose" data-opt="${orig}" style="--i:${i}"
        ${s.mode === 'test' ? `aria-pressed="${orig === item.choice}"` : ''} ${reveal ? 'disabled' : ''}>
        <span class="key">${LETTERS[i]}</span>
        <span class="opt-text">${esc(q.options[orig])}</span>
        <span class="armed" aria-hidden="true">Locked</span>
      </button>`).join('');

  render(`
    <div class="quiz-head">
      <span class="quiz-label">${esc(sessionLabel(s))}</span>
      <button class="link-btn" data-action="quit">Quit</button>
    </div>
    ${cellsHTML(s)}

    <section class="board" aria-labelledby="qtext">
      <i class="corners" aria-hidden="true"></i>
      <div class="board-hud">
        <span class="qnum">Q·${pad(s.index + 1)}/${pad(s.items.length)}</span>
        <span>ID #${String(q.id).padStart(3, '0')}</span>
        <span class="streak" hidden></span>
      </div>
      <p class="question" id="qtext">
        <span class="sr-only">${esc(q.question)}</span>
        <span class="q-text" aria-hidden="true">${esc(q.question)}</span>
      </p>
      <div class="options">${options}</div>
      <i class="fxlayer" aria-hidden="true"><i class="scan"></i></i>
    </section>
    <div class="after">${afterHTML(s)}</div>
  `);
  updateStreak(s);
  scramble(app.querySelector('.q-text'), q.question);
}

function rankFor(p) {
  return p >= 90 ? 'S' : p >= 75 ? 'A' : p >= 50 ? 'B' : 'C';
}

function renderResult() {
  const s = state.session;
  const total = s.items.length;
  const score = s.items.filter(i => i.choice === i.q.answer).length;
  const p = pct(score, total);
  const verdict = p >= 80 ? 'Great work!' : p >= 50 ? 'Good progress. Keep going.' : 'Worth another round.';
  const rank = rankFor(p);

  let review = '';
  if (s.mode === 'test') {
    review = '<h2>Debrief</h2>' + s.items.map((item, n) => {
      const q = item.q;
      const ok = item.choice === q.answer;
      return `
        <div class="review-item ${ok ? '' : 'bad'}" style="--i:${n}">
          <p class="q">${n + 1}. ${esc(q.question)}</p>
          ${ok
            ? `<p><span class="ans-ok">${esc(q.options[q.answer])}</span></p>`
            : `<p>Your answer: <span class="ans-bad">${esc(q.options[item.choice])}</span></p>
               <p>Correct: <span class="ans-ok">${esc(q.options[q.answer])}</span></p>`}
          <p class="muted">${esc(q.explanation)}</p>
        </div>`;
    }).join('');
  }

  let again;
  if (s.mode === 'practise') {
    again = `
      <button class="btn" data-action="practise" data-tag="${esc(s.tag)}">Practise ${esc(s.tag)} again</button>
      <button class="btn secondary" data-action="tags">Choose another topic</button>`;
  } else if (s.mode === 'test') {
    again = '<button class="btn" data-action="test">Take another test</button>';
  } else {
    const left = mistakeIds().length;
    again = left
      ? `<button class="btn" data-action="review">Review remaining ${left} mistake${left === 1 ? '' : 's'}</button>`
      : '<p class="muted" style="text-align:center">No mistakes left. Nice.</p>';
  }

  render(`
    <div class="quiz-head">
      <span class="quiz-label">${esc(sessionLabel(s))} · Results</span>
      <button class="link-btn" data-action="home">Home</button>
    </div>
    <div class="score">
      <div class="gauge">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <linearGradient id="gauge-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#29f0ff"/>
              <stop offset="1" stop-color="#ff2bd6"/>
            </linearGradient>
          </defs>
          <circle class="track" cx="60" cy="60" r="52" pathLength="100"/>
          <circle class="fill" cx="60" cy="60" r="52" pathLength="100"/>
        </svg>
        <div class="gauge-centre">
          <span class="score-num" aria-hidden="true">0</span>
          <span class="score-of">/ ${total}</span>
          <span class="sr-only">${score} out of ${total}</span>
        </div>
      </div>
      <div class="rank rank-${rank}" aria-label="Rank ${rank}">${rank}</div>
      <div class="muted">${p}% · ${verdict}</div>
    </div>
    <div class="actions">
      ${again}
      <button class="btn secondary" data-action="home">Home</button>
    </div>
    ${review}
  `);

  // Play the readout once the shutter has opened.
  setTimeout(() => {
    const fill = app.querySelector('.gauge .fill');
    if (!fill) return;
    fill.style.strokeDashoffset = 100 - p;
    countUp(app.querySelector('.score-num'), score, 1100);
    if (rank === 'S' || rank === 'A') {
      setTimeout(() => {
        const badge = app.querySelector('.rank');
        if (badge) { const c = centre(badge); FX.celebrate(c.x, c.y); }
      }, 900);
    }
  }, motion() ? 350 : 0);
}

function renderStats() {
  const overall = tagStats(null);
  const tests = state.progress.tests;

  const rows = state.tags.map(tag => {
    const st = tagStats(tag);
    return `
      <div class="card static">
        <span class="tag-row">
          <span class="card-title">${esc(tag)}</span>
          <span class="tag-meta">${st.attempts ? `${st.accuracy}% (${st.correct}/${st.attempts})` : 'Not tried'}</span>
        </span>
        <span class="bar"><span style="width:${st.accuracy}%"></span></span>
      </div>`;
  }).join('');

  const history = tests.length
    ? `<ul class="history">${tests.slice(0, 10).map(t => `
        <li><span>${esc(new Date(t.date).toLocaleString())}</span><strong>${t.score} / ${t.total}</strong></li>`).join('')}
      </ul>`
    : '<p class="muted">No tests taken yet.</p>';

  render(`
    <div class="quiz-head">
      <span class="quiz-label">Stats</span>
      <button class="link-btn" data-action="home">Home</button>
    </div>
    <h1>Your stats</h1>
    <p class="lead small">Saved in this browser only. Nothing is sent anywhere.</p>

    <div class="stat-grid">
      <div class="stat"><span class="stat-num">${overall.seen}/${overall.total}</span><span class="stat-label">Questions tried</span></div>
      <div class="stat"><span class="stat-num">${overall.accuracy}%</span><span class="stat-label">Accuracy</span></div>
      <div class="stat"><span class="stat-num">${mistakeIds().length}</span><span class="stat-label">To review</span></div>
    </div>

    <h2>Recent tests</h2>
    ${history}

    <h2>By topic</h2>
    <div class="card-list">${rows}</div>

    <div class="actions">
      <button class="btn danger" data-action="reset">Reset all progress</button>
    </div>
  `);
}

// ---------- events ----------

app.addEventListener('click', handleAction);
document.querySelector('.topbar').addEventListener('click', handleAction);

function handleAction(e) {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled || busy || !state.questions.length) return;
  if (el.dataset.action !== 'choose') {
    // Keyboard "clicks" have no pointer position; use the button's centre.
    const c = e.detail ? { x: e.clientX, y: e.clientY } : centre(el);
    FX.press(c.x, c.y);
  }
  switch (el.dataset.action) {
    case 'home': return quitOrHome();
    case 'tags': return renderTags();
    case 'practise': return startPractise(el.dataset.tag);
    case 'test': return startTest();
    case 'review': return startReview();
    case 'stats': return renderStats();
    case 'choose': return choose(Number(el.dataset.opt));
    case 'next': return next();
    case 'quit': return quit();
    case 'reset':
      if (confirm('Reset all scores, mistakes and test history?')) {
        state.progress = { answers: {}, tests: [] };
        saveProgress();
        renderStats();
      }
  }
}

function quitOrHome() {
  if (state.session && app.querySelector('[data-action="quit"]')) return quit();
  renderHome();
}

// Keyboard shortcuts for desktop: 1-4 / A-D to answer, Enter to continue.
document.addEventListener('keydown', e => {
  const s = state.session;
  if (!s || busy || !app.querySelector('.options') || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toUpperCase();
  let i = '1234'.indexOf(key);
  if (i < 0) i = LETTERS.indexOf(key);
  const item = s.items[s.index];
  if (i >= 0 && i < item.order.length) {
    if (s.mode === 'test' || item.choice === null) choose(item.order[i]);
  } else if (e.key === 'Enter' && item.choice !== null) {
    e.preventDefault();
    next();
  }
});

// ---------- boot ----------

async function init() {
  state.progress = loadProgress();
  try {
    const res = await fetch('questions.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.sources = data.sources || {};
    state.questions = data.questions;
    state.byId = new Map(data.questions.map(q => [q.id, q]));
    // Topics are the "LLMnn-Name" tags; the other tags are redundant labels.
    state.tags = [...new Set(data.questions.flatMap(q => q.tags).filter(t => /^LLM\d\d-/.test(t)))].sort();
    for (const q of state.questions) q.tags = q.tags.filter(t => /^LLM\d\d-/.test(t));
    renderHome();
  } catch (err) {
    render(`
      <div class="error">
        <p><strong>Could not load questions.json</strong> (${esc(err.message)}).</p>
        <p>Browsers block loading files when the page is opened directly from disk.
          Serve the folder instead, for example:</p>
        <p><code>python3 -m http.server 8000</code></p>
        <p>then open <code>http://localhost:8000</code>.</p>
      </div>
    `);
  }
}

init();
