/* ============================================================
   ДАННЫЕ: вопросы из Word-документа (n — номер в документе,
   q — вопрос, o — варианты в исходном порядке, c — индекс
   правильного варианта, note — пояснение из документа)
   ============================================================ */
'use strict';
const QUESTIONS = window.EXAMPREP_QUESTIONS;

/* ============================================================
   ИНИЦИАЛИЗАЦИЯ ДАННЫХ
   ============================================================ */
const KEY = 'examPrep.v1';
const TOTAL = QUESTIONS.length;
const SESSION_SIZE = 30;
const SESSION_MIN = 50;
const TYPE_NAME = {test: 'Тест по всем вопросам', session: 'Сессия'};

QUESTIONS.forEach((q, i) => { q.id = i; q.conflict = []; });
(function markConflicts() {
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const groups = {};
  QUESTIONS.forEach(q => (groups[norm(q.q)] = groups[norm(q.q)] || []).push(q));
  QUESTIONS.forEach(q => {
    (groups[norm(q.q)]).forEach(o => {
      if (o !== q && norm(o.o[o.c]) !== norm(q.o[q.c])) q.conflict.push(o.n);
    });
  });
})();

/* ============================================================
   ХРАНИЛИЩЕ (localStorage)
   ============================================================ */
let storageOK = true;
function defaults() {
  return {v: 1, q: {}, mistakes: {}, fixedTotal: 0, history: [], runs: {test: null, session: null}, flash: null, hseq: 0};
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.v === 1) return Object.assign(defaults(), d, {runs: Object.assign({test: null, session: null}, d.runs || {})});
    }
  } catch (e) { storageOK = false; }
  return defaults();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { if (storageOK) { storageOK = false; toast('Не удаётся сохранить прогресс в этом браузере'); } }
}
let S = load();

/* ============================================================
   УТИЛИТЫ
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
function rnd(n) {
  if (window.crypto && crypto.getRandomValues) { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] % n; }
  return Math.floor(Math.random() * n);
}
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function plural(n, f) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? f[0] : (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? f[1] : f[2]);
}
const Q_FORMS = ['вопрос', 'вопроса', 'вопросов'];
const LET = ['A', 'B', 'C', 'D', 'E', 'F'];
const pad = n => String(n).padStart(2, '0');
function fmtMs(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
function fmtDate(ts) { return new Date(ts).toLocaleString('ru-RU', {day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'}); }
function pct(a, b) { return b ? Math.round(100 * a / b) : null; }
const pctTxt = p => p === null ? '—' : p + '%';

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  $('#toast').appendChild(t); setTimeout(() => t.remove(), 2600);
}
function ask({title, text, ok = 'Да', cancel = 'Отмена', danger = false, single = false}) {
  return new Promise(res => {
    const m = $('#modal');
    m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="row">${single ? '' : `<button class="btn" data-m="0">${esc(cancel)}</button>`}<button class="btn ${danger ? 'danger' : 'pri'}" data-m="1">${esc(ok)}</button></div></div>`;
    m.hidden = false;
    const done = v => { m.hidden = true; m.innerHTML = ''; document.removeEventListener('keydown', onKey, true); m.onclick = null; res(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    document.addEventListener('keydown', onKey, true);
    m.onclick = e => { const b = e.target.closest('[data-m]'); if (b) done(b.dataset.m === '1'); else if (e.target === m) done(false); };
    const first = m.querySelector(danger ? '[data-m="0"]' : '[data-m="1"]') || m.querySelector('button'); first && first.focus();
  });
}
const isModalOpen = () => !$('#modal').hidden;

/* ============================================================
   СТАТИСТИКА
   ============================================================ */
function computeStats() {
  let seen = 0, right = 0, wrong = 0, known = 0, dk = 0, repeat = 0, openM = 0, fixedM = 0;
  for (const q of QUESTIONS) {
    const r = S.q[q.id] || {}, m = S.mistakes[q.id];
    if (r.seen) seen++;
    if (r.last === 'c') right++; else if (r.last === 'w') wrong++;
    if (r.known === true) known++; else if (r.known === false) dk++;
    if (m && m.status === 'open') openM++;
    if (m && m.status === 'fixed') fixedM++;
    if ((m && m.status === 'open') || r.known === false) repeat++;
  }
  return {total: TOTAL, seen, unseen: TOTAL - seen, right, wrong, pct: pct(right, right + wrong), known, dk, unmarked: TOTAL - known - dk, repeat, openM, fixedM, fixedTotal: S.fixedTotal || 0};
}
function rec(id) { return S.q[id] || (S.q[id] = {}); }
function addMistake(id, mine) {
  S.mistakes[id] = {status: 'open', mine: mine, ts: Date.now()};
}
function fixMistake(id) {
  const m = S.mistakes[id];
  if (m && m.status === 'open') { m.status = 'fixed'; m.fixedTs = Date.now(); S.fixedTotal = (S.fixedTotal || 0) + 1; return true; }
  return false;
}

/* ============================================================
   РЕНДЕР: общие блоки
   ============================================================ */
const ICON = {
  cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 10h8M8 14h5"/></svg>',
  test: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 3h6"/></svg>',
  fix: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v4h4"/><path d="m9.5 12 2 2 3.5-4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
};
const confBadge = q => q.conflict.length ? `<span class="conf" title="Вопрос с такой же формулировкой, но другим правильным ответом, есть в №${q.conflict.join(', №')}">⚠ конфликт ответов (см. №${q.conflict.join(', №')})</span>` : '';
const qHead = q => `<div class="qno">Вопрос №${q.n}${confBadge(q)}</div><h2 class="qtext" lang="en">${esc(q.q)}</h2>`;
const noteHTML = q => q.note ? `<div class="note"><b>Пояснение из документа:</b> <span lang="en">${esc(q.note)}</span></div>` : '';

/** Все варианты в исходном порядке с подсветкой: правильный — зелёный, ошибочный выбор — красный */
function reviewOpts(q, mine) {
  return '<div class="opts">' + q.o.map((o, i) => {
    const right = i === q.c, mineHere = mine != null && o === mine;
    const cls = right ? 'ok' : (mineHere ? 'bad' : 'dim');
    const tag = right ? (mineHere ? 'Ваш ответ · верно' : 'Правильный ответ') : (mineHere ? 'Ваш ответ' : '');
    return `<div class="opt ${cls}"><span class="ltr">${LET[i]}</span><span class="txt" lang="en">${esc(o)}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</div>`;
  }).join('') + '</div>';
}
function reviewCard(q, mine, extra = '') {
  return `<div class="card rev">${qHead(q)}
    <div class="prev">${mine == null ? '<b>Ответ не дан</b> (вопрос пропущен)' : 'Ваш ответ: <b lang="en">' + esc(mine) + '</b>'}</div>
    ${reviewOpts(q, mine)}${noteHTML(q)}${extra}</div>`;
}

/* ============================================================
   ГЛАВНАЯ
   ============================================================ */
function viewHome() {
  const st = computeStats();
  const f = flashValid() ? S.flash : null;
  const rt = S.runs.test, rs = S.runs.session;
  const metaTest = rt ? `Продолжить: отвечено ${Object.keys(rt.ans).length} из ${rt.ids.length}` : `${TOTAL} ${plural(TOTAL, Q_FORMS)}`;
  const metaSes = rs ? `Идёт сессия — осталось ${fmtMs(rs.end - Date.now())}` : `${SESSION_SIZE} ${plural(SESSION_SIZE, Q_FORMS)} · ${SESSION_MIN} мин`;
  return `
  ${storageOK ? '' : '<div class="banner">Браузер не разрешает сохранять данные: прогресс не сохранится после закрытия страницы.</div>'}
  <div class="page-h"><div><h1>Выберите режим</h1><p class="sub">Все вопросы взяты из вашего документа без изменений.</p></div></div>
  <div class="grid g-stats">
    <div class="stat"><b>${st.total}</b><span>Всего вопросов</span></div>
    <div class="stat acc"><b>${st.seen}</b><span>Изучено вопросов</span></div>
    <div class="stat ok"><b>${st.right}</b><span>Правильных ответов</span></div>
    <div class="stat bad"><b>${st.wrong}</b><span>Неправильных ответов</span></div>
    <div class="stat"><b>${pctTxt(st.pct)}</b><span>Правильных, %</span></div>
    <div class="stat warn"><b>${st.repeat}</b><span>Нужно повторить</span></div>
  </div>
  <div class="grid g-modes">
    <button class="mode" data-act="nav" data-to="flash"><div class="ic">${ICON.cards}</div><h3>Флэш-карточки</h3><p>Листайте карточки, открывайте ответ и отмечайте «Знаю» / «Не знаю».</p><div class="meta">${f ? `Карточка ${f.idx + 1} из ${f.order.length} · знаю ${st.known}` : `${TOTAL} карточек`}</div></button>
    <button class="mode" data-act="nav" data-to="test"><div class="ic">${ICON.test}</div><h3>Тест по всем вопросам</h3><p>Все вопросы в случайном порядке, правильные ответы — после завершения.</p><div class="meta">${metaTest}</div></button>
    <button class="mode" data-act="nav" data-to="session"><div class="ic">${ICON.clock}</div><h3>Режим сессии</h3><p>Имитация экзамена: ${SESSION_SIZE} случайных вопросов и ${SESSION_MIN} минут на таймере.</p><div class="meta">${metaSes}</div></button>
    <button class="mode" data-act="nav" data-to="mistakes"><div class="ic">${ICON.fix}</div><h3>Работа над ошибками</h3><p>Только вопросы с ошибками и пропусками — отвечайте повторно, пока не исправите все.</p><div class="meta">${st.openM ? `Осталось исправить: ${st.openM}` : (st.fixedM ? 'Все ошибки исправлены' : 'Пока нет ошибок')}</div></button>
  </div>
  <div class="row c" style="margin-top:22px"><button class="btn" data-act="nav" data-to="list">Список всех вопросов с ответами</button><button class="btn" data-act="nav" data-to="stats">Подробная статистика и история</button></div>`;
}

/* ============================================================
   ФЛЭШ-КАРТОЧКИ
   ============================================================ */
const ui = {view: 'home', arg: null, flip: false, flashDone: false, mrun: null};

function flashValid() {
  const f = S.flash;
  return !!(f && Array.isArray(f.order) && f.order.length > 0 && f.order.every(i => QUESTIONS[i]) && f.idx >= 0 && f.idx < f.order.length);
}
function flashInit() { S.flash = {order: QUESTIONS.map(q => q.id), idx: 0, only: false}; }

function viewFlash() {
  if (!flashValid()) { flashInit(); save(); }
  const f = S.flash, st = computeStats();
  const counters = `<div class="counters"><span class="chip ok">Знаю: ${st.known}</span><span class="chip bad">Не знаю — повторить: ${st.dk}</span><span class="chip">Не отмечено: ${st.unmarked}</span></div>`;
  if (ui.flashDone) {
    return `<div class="page-h"><div><h1>Карточки пройдены</h1><p class="sub">Вы просмотрели все карточки в этой последовательности.</p></div></div>
      <div class="card"><div class="row" style="margin-bottom:14px">${counters}</div>
      <div class="row actions"><button class="btn" data-act="fBackLast">← К последней карточке</button>
      <button class="btn bad" data-act="fOnlyDont">Повторить только «Не знаю» (${st.dk})</button>
      <button class="btn pri" data-act="fRestart">Начать заново</button></div></div>`;
  }
  const q = QUESTIONS[f.order[f.idx]], r = S.q[q.id] || {};
  const prog = Math.round(100 * (f.idx + 1) / f.order.length);
  const status = r.known === true ? '<span class="chip ok">Отмечено: знаю</span>' : (r.known === false ? '<span class="chip bad">Отмечено: не знаю</span>' : '');
  return `
  <div class="page-h"><div><h1>Флэш-карточки</h1><p class="sub">${f.only ? 'Режим: только карточки «Не знаю»' : 'Все вопросы из документа'}</p></div>${counters}</div>
  <div class="row sb" style="margin-bottom:8px"><b>Карточка ${f.idx + 1} из ${f.order.length}</b>${status}</div>
  <div class="bar" style="margin-bottom:16px"><i style="width:${prog}%"></i></div>
  <div class="scene"><div class="flipper ${ui.flip ? 'on' : ''}" id="flipper">
    <div class="card face front" aria-hidden="${ui.flip}">
      ${qHead(q)}
      <div class="hint">Подумайте над ответом, затем нажмите «Показать ответ» (или пробел).</div>
    </div>
    <div class="card face back" aria-hidden="${!ui.flip}">
      <div class="qno">Ответ · вопрос №${q.n}</div>
      <h3 class="qtext" lang="en" style="font-size:17px;font-weight:600">${esc(q.q)}</h3>
      ${reviewOpts(q, null)}${noteHTML(q)}
    </div>
  </div></div>
  <div class="row c actions" style="margin-top:16px">
    <button class="btn" data-act="fPrev" ${f.idx === 0 ? 'disabled' : ''}>← Назад</button>
    <button class="btn pri" data-act="fFlip" id="flipBtn">${ui.flip ? 'Скрыть ответ' : 'Показать ответ'}</button>
    <button class="btn" data-act="fNext">Следующая карточка →</button>
  </div>
  <div class="row c actions" style="margin-top:10px">
    <button class="btn ok" data-act="fKnow">✓ Знаю</button>
    <button class="btn bad" data-act="fDont">✗ Не знаю</button>
  </div>
  <div class="row c actions" style="margin-top:18px">
    <button class="btn ghost sm" data-act="fShuffle">Перемешать</button>
    <button class="btn ghost sm" data-act="fRestart">Начать заново</button>
    <button class="btn ghost sm" data-act="fOnlyDont">Только «Не знаю»</button>
  </div>`;
}
function flashGo(delta) {
  const f = S.flash;
  const n = f.idx + delta;
  if (n < 0) return;
  if (n >= f.order.length) { ui.flashDone = true; }
  else { f.idx = n; }
  ui.flip = false; save(); render(true);
}
function flashMark(known) {
  const f = S.flash, id = f.order[f.idx];
  const r = rec(id); r.known = known; r.seen = true;
  flashGo(1);
}

/* ============================================================
   ТЕСТ / СЕССИЯ: запуск, прохождение, завершение
   ============================================================ */
function newRun(type) {
  const ids = type === 'session' ? shuffle(QUESTIONS.map(q => q.id)).slice(0, SESSION_SIZE) : shuffle(QUESTIONS.map(q => q.id));
  const opt = {};
  ids.forEach(id => { opt[id] = shuffle(QUESTIONS[id].o.map((_, i) => i)); });
  const t0 = Date.now();
  return {type, ids, opt, ans: {}, cur: 0, t0, end: type === 'session' ? t0 + SESSION_MIN * 60000 : null};
}
function viewRunIntro(type) {
  const isS = type === 'session';
  return `<div class="page-h"><div><h1>${TYPE_NAME[type]}</h1><p class="sub">${isS ? 'Имитация настоящего экзамена' : 'Полная проверка знаний по всем вопросам документа'}</p></div></div>
  <div class="card">
    <ul style="margin:0 0 18px;padding-left:20px;color:#4b5160">
      ${isS ? `<li>${SESSION_SIZE} случайных вопросов из ${TOTAL}.</li><li>Ограничение времени — ${SESSION_MIN} минут, таймер всегда на экране.</li><li>При нуле на таймере сессия завершается автоматически.</li>`
            : `<li>Все ${TOTAL} ${plural(TOTAL, Q_FORMS)} из документа, без исключений.</li><li>Можно возвращаться к любому вопросу и менять ответ.</li>`}
      <li>Вопросы и варианты ответов перемешиваются.</li>
      <li>Правильные ответы видны только после завершения.</li>
      <li>Если закрыть страницу, ${isS ? 'таймер продолжит идти, а ' : ''}прогресс сохранится.</li>
    </ul>
    <button class="btn pri" data-act="start" data-type="${type}">Начать ${isS ? 'сессию' : 'тест'}</button>
  </div>`;
}
function viewRun(type) {
  const run = S.runs[type];
  if (!run) return viewRunIntro(type);
  const n = run.ids.length, id = run.ids[run.cur], q = QUESTIONS[id], sel = run.ans[id];
  const answered = Object.keys(run.ans).length;
  const isS = type === 'session';
  const timer = isS ? `<div class="timer ${run.end - Date.now() < 60000 ? 'crit' : (run.end - Date.now() < 300000 ? 'warn' : '')}" title="Оставшееся время"><span id="timer">${fmtMs(run.end - Date.now())}</span></div>` : '';
  const opts = run.opt[id].map((oi, pos) => `
    <button class="opt ${sel === oi ? 'sel' : ''}" data-act="pick" data-i="${oi}" aria-pressed="${sel === oi}">
      <span class="ltr">${LET[pos]}</span><span class="txt" lang="en">${esc(q.o[oi])}</span></button>`).join('');
  const grid = run.ids.map((qid, p) => `<button class="${p === run.cur ? 'cur' : (run.ans[qid] !== undefined ? 'done' : '')}" data-act="goto" data-i="${p}" title="Вопрос ${p + 1}: ${run.ans[qid] !== undefined ? 'отвечен' : 'без ответа'}">${p + 1}</button>`).join('');
  return `
  <div class="run-h">
    <span class="t">${TYPE_NAME[type]}</span>${timer}
    <span class="grow"></span>
    <button class="btn ghost sm" data-act="abort" data-type="${type}">Отменить</button>
    <button class="btn bad sm" data-act="finish" data-type="${type}">Завершить досрочно</button>
  </div>
  <div class="row sb" style="margin-bottom:8px"><b>Вопрос ${run.cur + 1} / ${n}</b><span class="chip acc">Отвечено: ${answered} из ${n}</span></div>
  <div class="bar" style="margin-bottom:16px"><i style="width:${Math.round(100 * (run.cur + 1) / n)}%"></i></div>
  <div class="card">
    ${qHead(q)}
    <div class="opts">${opts}</div>
  </div>
  <div class="row sb actions" style="margin-top:14px">
    <button class="btn" data-act="prev" ${run.cur === 0 ? 'disabled' : ''}>← Предыдущий вопрос</button>
    ${run.cur === n - 1 ? `<button class="btn pri" data-act="finish" data-type="${type}">Завершить ${isS ? 'сессию' : 'тест'}</button>` : `<button class="btn pri" data-act="next">Следующий вопрос →</button>`}
  </div>
  <div class="card" style="margin-top:14px;padding:14px 16px"><b style="font-size:14px">Перейти к вопросу</b><div class="navgrid">${grid}</div></div>`;
}

async function finishEarly(type) {
  const run = S.runs[type]; if (!run) return;
  const n = run.ids.length, a = Object.keys(run.ans).length;
  const ok = await ask({
    title: 'Завершить досрочно?',
    text: `Отвечено ${a} из ${n}. Без ответа останется ${n - a} — они будут считаться пропущенными. После завершения вы увидите правильные ответы.`,
    ok: 'Завершить', cancel: 'Продолжить'
  });
  if (ok && S.runs[type]) finishRun(type, false);
}

/** Подводит итог, обновляет статистику и список ошибок, сохраняет историю */
function finishRun(type, timedOut) {
  const run = S.runs[type]; if (!run) return null;
  S.runs[type] = null;                       // защита от двойного завершения
  const now = Date.now();
  const endAt = run.end ? Math.min(now, run.end) : now;
  let correct = 0, wrong = 0, skipped = 0;
  const items = [];
  for (const id of run.ids) {
    const q = QUESTIONS[id], a = run.ans[id], r = rec(id);
    if (a === undefined) {
      skipped++; items.push({id, mine: null, res: 's'});
      const m = S.mistakes[id];
      if (m && m.status === 'open') { m.mine = null; m.ts = now; } else addMistake(id, null);
    } else if (a === q.c) {
      correct++; r.seen = true; r.right = (r.right || 0) + 1; r.last = 'c';
      fixMistake(id);
    } else {
      wrong++; r.seen = true; r.wrong = (r.wrong || 0) + 1; r.last = 'w';
      items.push({id, mine: q.o[a], res: 'w'});
      addMistake(id, q.o[a]);
    }
  }
  const hid = ++S.hseq;
  S.history.unshift({id: hid, type, ts: now, total: run.ids.length, correct, wrong, skipped, pct: pct(correct, run.ids.length), spent: endAt - run.t0, limit: run.end ? SESSION_MIN * 60000 : null, timedOut: !!timedOut, items});
  if (S.history.length > 200) S.history.length = 200;
  save();
  if (timedOut) toast('Время вышло — сессия завершена автоматически');
  location.hash = '#/result/' + hid;
  if (ui.view === 'result') route();
  return hid;
}

/* ============================================================
   РЕЗУЛЬТАТЫ
   ============================================================ */
function viewResult(hid) {
  const h = S.history.find(x => x.id === Number(hid));
  if (!h) return `<div class="card empty"><h2>Результат не найден</h2><button class="btn pri" data-act="nav" data-to="stats">К статистике</button></div>`;
  const good = h.pct >= 70, col = h.pct >= 70 ? 'var(--ok)' : (h.pct >= 50 ? 'var(--warn)' : 'var(--bad)');
  const wrongs = h.items.filter(i => i.res === 'w'), skips = h.items.filter(i => i.res === 's');
  const isS = h.type === 'session';
  const list = (arr, title, cls) => arr.length ? `<h2 class="sect">${title} <span class="chip ${cls}">${arr.length}</span></h2>` + arr.map(i => reviewCard(QUESTIONS[i.id], i.mine)).join('') : '';
  return `
  <div class="page-h"><div><h1>Результаты: ${TYPE_NAME[h.type].toLowerCase()}</h1><p class="sub">${fmtDate(h.ts)}${h.timedOut ? ' · время вышло' : ''}</p></div></div>
  <div class="card"><div class="row" style="gap:24px">
    <div class="ring" style="--p:${h.pct};--c:${col}"><div><div><b>${isS ? h.correct + ' / ' + h.total : pctTxt(h.pct)}</b><br><span>${isS ? pctTxt(h.pct) : h.correct + ' из ' + h.total}</span></div></div></div>
    <div class="grid g-stats grow" style="min-width:240px">
      <div class="stat"><b>${h.total}</b><span>Всего вопросов</span></div>
      <div class="stat ok"><b>${h.correct}</b><span>Правильных</span></div>
      <div class="stat bad"><b>${h.wrong}</b><span>Неправильных</span></div>
      <div class="stat warn"><b>${h.skipped}</b><span>Пропущено</span></div>
      <div class="stat"><b>${pctTxt(h.pct)}</b><span>Правильных, %</span></div>
      ${isS ? `<div class="stat"><b>${fmtMs(h.spent)}</b><span>Потрачено времени (из ${SESSION_MIN}:00)</span></div>` : ''}
    </div></div>
    <div class="row actions" style="margin-top:18px">
      <button class="btn pri" data-act="nav" data-to="mistakes" ${wrongs.length + skips.length ? '' : 'disabled'}>Перейти к работе над ошибками</button>
      <button class="btn" data-act="start" data-type="${h.type}">Пройти заново</button>
      <button class="btn ghost" data-act="nav" data-to="home">На главную</button>
    </div>
  </div>
  ${wrongs.length + skips.length === 0 ? `<div class="card empty" style="margin-top:14px"><div class="big">${ICON.check}</div><h2>Ошибок нет</h2><p>Все вопросы отвечены правильно.</p></div>` : ''}
  ${list(wrongs, 'Неправильные ответы', 'bad')}
  ${list(skips, 'Вопросы без ответа', 'warn')}`;
}

/* ============================================================
   РАБОТА НАД ОШИБКАМИ
   ============================================================ */
function openIds() { return QUESTIONS.filter(q => S.mistakes[q.id] && S.mistakes[q.id].status === 'open').map(q => q.id); }
function fixedIds() { return QUESTIONS.filter(q => S.mistakes[q.id] && S.mistakes[q.id].status === 'fixed').map(q => q.id); }

function startMRun(ids) {
  const perm = {};
  ids.forEach(id => perm[id] = shuffle(QUESTIONS[id].o.map((_, i) => i)));
  ui.mrun = {queue: shuffle(ids), i: 0, perm, picked: null, fixed: 0, still: 0, done: false};
  render(true);
}
function viewMistakes() {
  const m = ui.mrun;
  if (m) return m.done ? viewMRunDone() : viewMRun();
  const open = openIds(), fixed = fixedIds();
  const head = `<div class="page-h"><div><h1>Работа над ошибками</h1><p class="sub">Вопросы, на которые вы ответили неправильно или не ответили</p></div>
    <div class="row"><span class="chip bad">Осталось: ${open.length}</span><span class="chip ok">Исправлено: ${fixed.length}</span></div></div>`;
  if (!open.length && !fixed.length) {
    return head + `<div class="card empty"><div class="big">${ICON.check}</div><h2>Ошибок пока нет</h2><p>Пройдите тест или сессию — вопросы с ошибками и пропусками появятся здесь автоматически.</p>
      <div class="row c"><button class="btn pri" data-act="nav" data-to="test">Пройти тест</button><button class="btn" data-act="nav" data-to="session">Начать сессию</button></div></div>`;
  }
  const fixedBlock = fixed.length ? `<details class="fixed card" style="margin-top:16px"><summary>Исправленные ошибки (${fixed.length})</summary>${fixed.map(id => { const q = QUESTIONS[id]; return `<div class="fixed-i"><b>№${q.n}.</b> <span lang="en">${esc(q.q)}</span><br><span class="chip ok" style="margin-top:6px" lang="en">${esc(q.o[q.c])}</span></div>`; }).join('')}</details>` : '';
  if (!open.length) {
    return head + `<div class="card empty"><div class="big">${ICON.check}</div><h2>Все ошибки исправлены!</h2><p>Отличная работа: список ошибок пуст. Новые ошибки появятся после следующего теста или сессии.</p>
      <div class="row c"><button class="btn pri" data-act="nav" data-to="test">Пройти тест</button><button class="btn" data-act="nav" data-to="home">На главную</button></div></div>` + fixedBlock;
  }
  return head + `<div class="row actions" style="margin-bottom:6px"><button class="btn pri" data-act="mStart">Повторить ошибки ещё раз (${open.length})</button></div>`
    + open.map(id => {
        const q = QUESTIONS[id], mm = S.mistakes[id];
        return reviewCard(q, mm.mine, `<div class="row" style="margin-top:14px"><button class="btn sm pri" data-act="mOne" data-id="${id}">Ответить повторно</button></div>`);
      }).join('') + fixedBlock;
}
function viewMRun() {
  const m = ui.mrun, id = m.queue[m.i], q = QUESTIONS[id], mm = S.mistakes[id] || {};
  const answered = m.picked !== null;
  const opts = m.perm[id].map((oi, pos) => {
    let cls = '', tag = '';
    if (answered) {
      if (oi === q.c) { cls = 'ok'; tag = oi === m.picked ? 'Ваш ответ · верно' : 'Правильный ответ'; }
      else if (oi === m.picked) { cls = 'bad'; tag = 'Ваш ответ'; }
      else cls = 'dim';
    }
    return `<button class="opt ${cls}" ${answered ? 'disabled' : ''} data-act="mPick" data-i="${oi}"><span class="ltr">${LET[pos]}</span><span class="txt" lang="en">${esc(q.o[oi])}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</button>`;
  }).join('');
  const ok = answered && m.picked === q.c;
  return `
  <div class="run-h"><span class="t">Повторение ошибок</span><span class="grow"></span><button class="btn ghost sm" data-act="mExit">Выйти к списку</button></div>
  <div class="row sb" style="margin-bottom:8px"><b>Вопрос ${m.i + 1} из ${m.queue.length}</b><span class="row"><span class="chip ok">Исправлено: ${m.fixed}</span><span class="chip bad">Осталось: ${m.still}</span></span></div>
  <div class="bar" style="margin-bottom:16px"><i style="width:${Math.round(100 * m.i / m.queue.length)}%"></i></div>
  <div class="card">${qHead(q)}
    <div class="prev">${mm.mine == null ? 'Прошлый результат: вопрос был пропущен' : 'Прошлый ответ: <b lang="en">' + esc(mm.mine) + '</b>'}</div>
    <div class="opts">${opts}</div>
    ${answered ? `<div class="fb ${ok ? 'ok' : 'bad'}">${ok ? 'Верно! Ошибка исправлена.' : 'Неверно. Вопрос остаётся в списке для повторения.'}</div>${noteHTML(q)}` : ''}
  </div>
  <div class="row c actions" style="margin-top:14px"><button class="btn pri" data-act="mNext" ${answered ? '' : 'disabled'}>${m.i === m.queue.length - 1 ? 'Завершить' : 'Следующий вопрос →'}</button></div>`;
}
function viewMRunDone() {
  const m = ui.mrun, left = openIds().length;
  return `<div class="page-h"><div><h1>Повторение завершено</h1></div></div>
  <div class="card empty">
    ${left === 0 ? `<div class="big">${ICON.check}</div><h2>Все ошибки исправлены!</h2><p>Работа над ошибками успешно завершена: в списке не осталось ни одного вопроса.</p>`
      : `<h2>Исправлено: ${m.fixed} · Осталось: ${left}</h2><p>Неисправленные вопросы остались в списке — повторите их ещё раз.</p>`}
    <div class="row c">
      ${left ? `<button class="btn pri" data-act="mStart">Повторить ошибки ещё раз (${left})</button>` : ''}
      <button class="btn" data-act="mExit">К списку</button>
      <button class="btn ghost" data-act="nav" data-to="home">На главную</button>
    </div></div>`;
}

/* ============================================================
   СПИСОК ВСЕХ ВОПРОСОВ С ОТВЕТАМИ
   ============================================================ */
function viewList() {
  const items = QUESTIONS.map(q => `<div class="card rev litem" data-n="${q.n}" data-s="${esc((q.n + ' ' + q.q + ' ' + q.o.join(' ')).toLowerCase())}">${qHead(q)}${reviewOpts(q, null)}${noteHTML(q)}</div>`).join('');
  return `<div class="page-h"><div><h1>Список вопросов</h1><p class="sub">Все вопросы с вариантами и правильными ответами</p></div><span class="chip acc" id="lcount">Показано: ${TOTAL} из ${TOTAL}</span></div>
  <div class="lbar"><input type="search" id="lsearch" placeholder="Поиск по номеру, вопросу или ответу…" autocomplete="off"><label><input type="checkbox" id="lans" ${ui.listHide ? '' : 'checked'}> Показывать ответы</label></div>
  <div id="llist" class="${ui.listHide ? 'hide-ans' : ''}">${items}<div class="card empty" id="lnone" hidden><h2>Ничего не найдено</h2></div></div>`;
}
document.addEventListener('input', e => {
  if (e.target.id !== 'lsearch') return;
  const t = e.target.value.toLowerCase().trim();
  let shown = 0;
  document.querySelectorAll('#llist .litem').forEach(el => { const m = !t || el.dataset.s.includes(t); el.hidden = !m; if (m) shown++; });
  $('#lcount').textContent = 'Показано: ' + shown + ' из ' + TOTAL;
  $('#lnone').hidden = shown !== 0;
});
document.addEventListener('change', e => {
  if (e.target.id !== 'lans') return;
  ui.listHide = !e.target.checked;
  $('#llist').classList.toggle('hide-ans', ui.listHide);
});

/* ============================================================
   СТАТИСТИКА
   ============================================================ */
function viewStats() {
  const st = computeStats();
  const seg = (n, c) => `<i style="width:${100 * n / TOTAL}%;background:${c}"></i>`;
  const hist = S.history.length ? `<div class="tblwrap"><table class="hist"><thead><tr><th>Дата</th><th>Режим</th><th>Результат</th><th>%</th><th>Пропущено</th><th>Время</th><th></th></tr></thead><tbody>${S.history.map(h => `
    <tr><td>${fmtDate(h.ts)}</td><td>${TYPE_NAME[h.type]}${h.timedOut ? ' <span class="chip warn">время вышло</span>' : ''}</td><td><b>${h.correct}</b> / ${h.total}</td><td>${pctTxt(h.pct)}</td><td>${h.skipped}</td><td>${h.type === 'session' ? fmtMs(h.spent) : '—'}</td>
    <td><button class="btn sm" data-act="openResult" data-id="${h.id}">Подробнее</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="sub">Пока нет завершённых тестов и сессий.</p>';
  return `
  <div class="page-h"><div><h1>Статистика</h1><p class="sub">Обновляется автоматически и хранится в этом браузере</p></div></div>
  <div class="grid g-stats">
    <div class="stat"><b>${st.total}</b><span>Всего вопросов</span></div>
    <div class="stat ok"><b>${st.right}</b><span>Отвечено правильно</span></div>
    <div class="stat bad"><b>${st.wrong}</b><span>Отвечено неправильно</span></div>
    <div class="stat"><b>${st.unseen}</b><span>Ещё не изучено</span></div>
    <div class="stat acc"><b>${pctTxt(st.pct)}</b><span>Общий % правильных</span></div>
    <div class="stat ok"><b>${st.fixedTotal}</b><span>Исправлено ошибок</span></div>
    <div class="stat warn"><b>${st.openM}</b><span>Ошибок в списке</span></div>
    <div class="stat"><b>${st.known} / ${st.dk}</b><span>Карточки: знаю / не знаю</span></div>
  </div>
  <div class="card" style="margin-top:14px">
    <div class="bar stack">${seg(st.right, 'var(--ok)')}${seg(st.wrong, 'var(--bad)')}${seg(Math.max(0, st.seen - st.right - st.wrong), '#c5cef6')}</div>
    <div class="row" style="margin-top:10px"><span class="chip ok">Правильно: ${st.right}</span><span class="chip bad">Неправильно: ${st.wrong}</span><span class="chip acc">Только карточки: ${Math.max(0, st.seen - st.right - st.wrong)}</span><span class="chip">Не изучено: ${st.unseen}</span></div>
    <p class="sub" style="margin-top:10px">Для каждого вопроса учитывается его последний результат в тесте, сессии или работе над ошибками.</p>
  </div>
  <h2 class="sect">Результаты тестов и сессий</h2>
  <div class="card">${hist}</div>
  <h2 class="sect">Сброс</h2>
  <div class="card"><p class="sub" style="margin:0 0 12px">Удаляет весь прогресс, историю, список ошибок и незавершённые тесты. Сами вопросы остаются.</p>
  <button class="btn danger" data-act="reset">Сбросить всю статистику</button></div>`;
}

/* ============================================================
   РОУТЕР И РЕНДЕР
   ============================================================ */
const NAV = [['home', 'Главная'], ['flash', 'Карточки'], ['list', 'Список'], ['test', 'Тест'], ['session', 'Сессия'], ['mistakes', 'Ошибки'], ['stats', 'Статистика']];
function route() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const known = NAV.map(n => n[0]).concat(['result']);
  ui.view = known.includes(name) ? name : 'home';
  ui.arg = arg || null;
  ui.flip = false;
  if (ui.view !== 'flash') ui.flashDone = false;
  render(true);
}
function nav(to) {
  if (location.hash === '#/' + to) route(); else location.hash = '#/' + to;
}
function render(anim) {
  const v = ui.view;
  let html = '';
  if (v === 'home') html = viewHome();
  else if (v === 'flash') html = viewFlash();
  else if (v === 'test' || v === 'session') html = viewRun(v);
  else if (v === 'mistakes') html = viewMistakes();
  else if (v === 'stats') html = viewStats();
  else if (v === 'list') html = viewList();
  else if (v === 'result') html = viewResult(ui.arg);
  const app = $('#app');
  app.innerHTML = `<div class="${anim ? 'enter' : ''}">${html}</div>`;
  if (anim) window.scrollTo(0, 0);
  const cur = v === 'result' ? 'stats' : v;
  $('#nav').innerHTML = NAV.map(([k, t]) => `<button class="${k === cur ? 'on' : ''}" data-act="nav" data-to="${k}">${t}</button>`).join('');
}

/* ============================================================
   ДЕЙСТВИЯ (все кнопки)
   ============================================================ */
const ACT = {
  nav: el => nav(el.dataset.to),

  /* карточки */
  fFlip() {
    ui.flip = !ui.flip;
    const fl = $('#flipper'); if (!fl) return;
    fl.classList.toggle('on', ui.flip);
    const [fr, bk] = fl.children; fr.setAttribute('aria-hidden', ui.flip); bk.setAttribute('aria-hidden', !ui.flip);
    $('#flipBtn').textContent = ui.flip ? 'Скрыть ответ' : 'Показать ответ';
  },
  fNext() { flashGo(1); },
  fPrev() { flashGo(-1); },
  fKnow() { flashMark(true); },
  fDont() { flashMark(false); },
  fBackLast() { ui.flashDone = false; ui.flip = false; render(true); },
  fShuffle() {
    const f = S.flash; f.order = shuffle(f.order); f.idx = 0; ui.flip = false; ui.flashDone = false; save(); render(true); toast('Карточки перемешаны');
  },
  async fRestart() {
    const ok = await ask({title: 'Начать заново?', text: 'Последовательность вернётся к исходной, вы окажетесь на первой карточке, а отметки «Знаю» / «Не знаю» будут сняты. Результаты тестов и сессий сохранятся.', ok: 'Начать заново'});
    if (!ok) return;
    flashInit(); QUESTIONS.forEach(q => { if (S.q[q.id]) delete S.q[q.id].known; });
    ui.flip = false; ui.flashDone = false; save(); render(true);
  },
  fOnlyDont() {
    const ids = QUESTIONS.filter(q => (S.q[q.id] || {}).known === false).map(q => q.id);
    if (!ids.length) { toast('Нет карточек с отметкой «Не знаю»'); return; }
    S.flash = {order: ids, idx: 0, only: true}; ui.flip = false; ui.flashDone = false; save(); render(true);
  },

  /* тест / сессия */
  async start(el) {
    const type = el.dataset.type;
    if (S.runs[type]) {
      const ok = await ask({title: 'Начать заново?', text: 'Текущий незавершённый ' + (type === 'session' ? 'сеанс' : 'тест') + ' будет отменён без сохранения результата.', ok: 'Начать заново'});
      if (!ok) return;
    }
    S.runs[type] = newRun(type); save();
    if (location.hash === '#/' + type) route(); else location.hash = '#/' + type;
  },
  async abort(el) {
    const type = el.dataset.type;
    const ok = await ask({title: 'Отменить без результата?', text: 'Ответы не будут засчитаны и не попадут в статистику и список ошибок.', ok: 'Отменить прохождение', cancel: 'Вернуться', danger: true});
    if (ok) { S.runs[type] = null; save(); render(true); }
  },
  pick(el) {
    const run = S.runs[ui.view]; if (!run) return;
    const id = run.ids[run.cur], i = Number(el.dataset.i);
    if (run.ans[id] === i) delete run.ans[id]; else run.ans[id] = i;
    save(); render(false);
  },
  goto(el) { const run = S.runs[ui.view]; run.cur = Number(el.dataset.i); save(); render(true); },
  next() { const run = S.runs[ui.view]; if (run.cur < run.ids.length - 1) { run.cur++; save(); render(true); } },
  prev() { const run = S.runs[ui.view]; if (run.cur > 0) { run.cur--; save(); render(true); } },
  finish(el) { finishEarly(el.dataset.type); },
  openResult(el) { location.hash = '#/result/' + el.dataset.id; },

  /* ошибки */
  mStart() { const ids = openIds(); if (ids.length) startMRun(ids); },
  mOne(el) { startMRun([Number(el.dataset.id)]); },
  mPick(el) {
    const m = ui.mrun; if (!m || m.picked !== null) return;
    const id = m.queue[m.i], q = QUESTIONS[id], i = Number(el.dataset.i), r = rec(id);
    m.picked = i; r.seen = true;
    if (i === q.c) { r.right = (r.right || 0) + 1; r.last = 'c'; fixMistake(id); m.fixed++; }
    else { r.wrong = (r.wrong || 0) + 1; r.last = 'w'; m.still++; const mm = S.mistakes[id]; if (mm) { mm.mine = q.o[i]; mm.ts = Date.now(); } else addMistake(id, q.o[i]); }
    save(); render(false);
  },
  mNext() {
    const m = ui.mrun; if (!m || m.picked === null) return;
    if (m.i >= m.queue.length - 1) m.done = true; else { m.i++; m.picked = null; }
    render(true);
  },
  mExit() { ui.mrun = null; render(true); },

  /* сброс */
  async reset() {
    const ok = await ask({title: 'Сбросить всю статистику?', text: 'Будут удалены прогресс, результаты тестов и сессий, список ошибок и отметки карточек. Вопросы останутся. Действие нельзя отменить.', ok: 'Да, сбросить всё', cancel: 'Отмена', danger: true});
    if (!ok) return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    S = defaults(); ui.mrun = null; ui.flashDone = false; ui.flip = false;
    save(); toast('Статистика сброшена'); nav('home');
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || isModalOpen()) return;
  const fn = ACT[el.dataset.act]; if (fn) fn(el, e);
});
document.addEventListener('keydown', e => {
  if (isModalOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  const v = ui.view, onBody = document.activeElement === document.body || document.activeElement === null;
  if (v === 'flash' && !ui.flashDone) {
    if (e.key === 'ArrowRight') { ACT.fNext(); }
    else if (e.key === 'ArrowLeft') { ACT.fPrev(); }
    else if ((e.key === ' ' || e.key === 'Enter') && onBody) { e.preventDefault(); ACT.fFlip(); }
  } else if ((v === 'test' || v === 'session') && S.runs[v]) {
    const run = S.runs[v];
    if (e.key === 'ArrowRight') ACT.next(); else if (e.key === 'ArrowLeft') ACT.prev();
    else if (/^[1-6]$/.test(e.key)) { const oi = run.opt[run.ids[run.cur]][Number(e.key) - 1]; if (oi !== undefined) ACT.pick({dataset: {i: oi}}); }
  }
});
window.addEventListener('hashchange', route);

/* ============================================================
   ТАЙМЕР СЕССИИ (считает по реальному времени, переживает перезагрузку)
   ============================================================ */
function tick() {
  const run = S.runs.session; if (!run) return;
  const left = run.end - Date.now();
  const t = $('#timer');
  if (t) {
    t.textContent = fmtMs(left);
    const box = t.parentElement;
    box.classList.toggle('warn', left < 300000 && left >= 60000);
    box.classList.toggle('crit', left < 60000);
  }
  if (left <= 0) finishRun('session', true);
}
setInterval(tick, 250);

/* ============================================================
   СТАРТ
   ============================================================ */
(function boot() {
  const run = S.runs.session;
  if (run && Date.now() >= run.end) { finishRun('session', true); return; }   // время истекло, пока страница была закрыта
  if (!location.hash) history.replaceState(null, '', '#/home');
  route();
})();
