'use strict';

const STORAGE_KEY = 'sdp-progress-v1';
const TEST_SIZE = 10;
const MAX_TEST_HISTORY = 20;
const LETTERS = 'ABCD';

const app = document.getElementById('app');

const state = {
  sources: {},
  questions: [],
  byId: new Map(),
  tags: [],
  // answers: { [id]: { attempts, correct, last } }, tests: [{ date, score, total }]
  progress: { answers: {}, tests: [] },
  // { mode: 'practise' | 'test' | 'review', tag, items: [{ q, order, choice }], index }
  session: null,
};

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

function render(html) {
  app.innerHTML = html;
  window.scrollTo(0, 0);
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

function startPractise(tag) {
  const qs = state.questions.filter(q => q.tags.includes(tag));
  state.session = { mode: 'practise', tag, items: makeItems(qs), index: 0 };
  renderQuestion();
}

function startTest() {
  const qs = shuffle(state.questions).slice(0, TEST_SIZE);
  state.session = { mode: 'test', items: makeItems(qs), index: 0 };
  renderQuestion();
}

function startReview() {
  const qs = mistakeIds().map(id => state.byId.get(id));
  if (!qs.length) return renderHome();
  state.session = { mode: 'review', items: makeItems(qs), index: 0 };
  renderQuestion();
}

function sessionLabel(s) {
  if (s.mode === 'practise') return `Practise · ${s.tag}`;
  if (s.mode === 'test') return 'Test';
  return 'Review mistakes';
}

function choose(orig) {
  const s = state.session;
  if (!s) return;
  const item = s.items[s.index];
  if (s.mode === 'test') {
    // Test answers can change until "Next"; they are marked at the end.
    item.choice = orig;
  } else {
    if (item.choice !== null) return;
    item.choice = orig;
    recordAnswer(item.q.id, orig === item.q.answer);
    saveProgress();
  }
  renderQuestion();
}

function next() {
  const s = state.session;
  if (!s || s.items[s.index].choice === null) return;
  if (s.index < s.items.length - 1) {
    s.index += 1;
    renderQuestion();
  } else {
    finish();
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
  state.session = null;
  renderHome();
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
    <h1>Practise system design basics</h1>
    <p class="lead">${state.questions.length} questions across ${state.tags.length} topics.
      ${overall.attempts ? `Your accuracy so far: ${overall.accuracy}%.` : ''}</p>

    <div class="card-list">
      <button class="card" data-action="tags">
        <span class="card-title">Practise</span>
        <span class="card-sub">Pick a topic. Each answer is marked straight away.</span>
      </button>
      <button class="card" data-action="test">
        <span class="card-title">Test</span>
        <span class="card-sub">${TEST_SIZE} random questions, marked at the end.</span>
      </button>
      <button class="card" data-action="review" ${mistakes ? '' : 'disabled'}>
        <span class="card-title">Review mistakes</span>
        <span class="card-sub">${mistakes
          ? `${mistakes} question${mistakes === 1 ? '' : 's'} you last answered wrong.`
          : 'No mistakes to review yet.'}</span>
      </button>
      <button class="card" data-action="stats">
        <span class="card-title">Your stats</span>
        <span class="card-sub">Accuracy by topic and recent test scores.</span>
      </button>
    </div>

    <details class="sources">
      <summary>Sources</summary>
      <ul>${sources}</ul>
    </details>
  `);
}

function renderTags() {
  const rows = state.tags.map(tag => {
    const st = tagStats(tag);
    const meta = st.attempts ? `${st.accuracy}% · ${st.seen}/${st.total}` : `${st.total} questions`;
    return `
      <button class="card" data-action="practise" data-tag="${esc(tag)}">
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

function renderQuestion() {
  const s = state.session;
  const item = s.items[s.index];
  const q = item.q;
  const answered = item.choice !== null;
  const reveal = answered && s.mode !== 'test';
  const isLast = s.index === s.items.length - 1;

  const options = item.order.map((orig, i) => {
    let cls = 'option';
    if (reveal) {
      if (orig === q.answer) cls += ' correct';
      else if (orig === item.choice) cls += ' wrong';
    } else if (orig === item.choice) {
      cls += ' selected';
    }
    return `
      <button class="${cls}" data-action="choose" data-opt="${orig}" ${reveal ? 'disabled' : ''}>
        <span class="key">${LETTERS[i]}</span>
        <span>${esc(q.options[orig])}</span>
      </button>`;
  }).join('');

  let feedback = '';
  if (reveal) {
    const ok = item.choice === q.answer;
    const src = state.sources[q.source];
    feedback = `
      <div class="feedback ${ok ? 'ok' : 'bad'}" role="status">
        <p class="feedback-title">${ok ? 'Correct' : 'Not quite'}</p>
        <p>${esc(q.explanation)}</p>
        ${src ? `<p class="source muted">Source: <a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a></p>` : ''}
      </div>`;
  }

  const showNext = s.mode === 'test' || reveal;
  const nextLabel = isLast ? (s.mode === 'test' ? 'Finish test' : 'See results') : 'Next question';

  render(`
    <div class="quiz-head">
      <span class="quiz-label">${esc(sessionLabel(s))} · ${s.index + 1} / ${s.items.length}</span>
      <button class="link-btn" data-action="quit">Quit</button>
    </div>
    <div class="bar"><span style="width:${pct(s.index + (answered ? 1 : 0), s.items.length)}%"></span></div>

    <p class="question">${esc(q.question)}</p>
    <div class="options">${options}</div>
    ${feedback}
    ${showNext ? `
      <div class="actions">
        <button class="btn" data-action="next" ${answered ? '' : 'disabled'}>${nextLabel}</button>
      </div>` : ''}
    ${reveal ? `<div class="chips" style="margin-top:16px">${q.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
  `);
}

function renderResult() {
  const s = state.session;
  const total = s.items.length;
  const score = s.items.filter(i => i.choice === i.q.answer).length;
  const p = pct(score, total);
  const verdict = p >= 80 ? 'Great work!' : p >= 50 ? 'Good progress. Keep going.' : 'Worth another round.';

  let review = '';
  if (s.mode === 'test') {
    review = '<h2>Answers</h2>' + s.items.map((item, n) => {
      const q = item.q;
      const ok = item.choice === q.answer;
      return `
        <div class="review-item ${ok ? '' : 'bad'}">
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
      <div class="score-num">${score} / ${total}</div>
      <div class="muted">${p}% · ${verdict}</div>
    </div>
    <div class="actions">
      ${again}
      <button class="btn secondary" data-action="home">Home</button>
    </div>
    ${review}
  `);
}

function renderStats() {
  const overall = tagStats(null);
  const tests = state.progress.tests;

  const rows = state.tags.map(tag => {
    const st = tagStats(tag);
    return `
      <div class="card" style="cursor:default">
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
  if (!el || el.disabled || !state.questions.length) return;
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
  if (!s || !app.querySelector('.options') || e.metaKey || e.ctrlKey || e.altKey) return;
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
    state.tags = [...new Set(data.questions.flatMap(q => q.tags))].sort();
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
