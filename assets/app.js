/*!
 * CET-6 刷题助手 · 主程序
 * 纯本地运行：题库、错题、统计都保存在浏览器的 localStorage。
 */
(function () {
  'use strict';

  const P = window.CETParser;
  if (!P) {
    document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif">题库解析器加载失败，请确认 assets/parser.js 存在。</div>';
    return;
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const BANK_KEY = 'cet6.bank.v1';
  const PROGRESS_KEY = 'cet6.progress.v1';
  const DRAFTS_KEY = 'cet6.drafts.v1';
  const PREFS_KEY = 'cet6.prefs.v1';
  const LIVE_KEY = 'cet6.live.v1';
  const MARKS_KEY = 'cet6.marks.v1';
  const NOTES_KEY = 'cet6.notes.v1';
  // file:// 打开时回落到本机服务；用 http 打开时跟随当前来源，手机访问也能走到电脑上的 SAPI 服务
  const TTS_SERVER = location.protocol === 'file:' ? 'http://127.0.0.1:17655' : location.origin;
  const DAY_MS = 86400000;
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const ACCENTS = {
    listening: { accent: '#2f6fed', soft: '#e9f0ff' },
    reading: { accent: '#0f9b8e', soft: '#e4f7f3' },
    writing: { accent: '#d97706', soft: '#fff4df' },
    translation: { accent: '#b4538b', soft: '#fbeaf4' },
    'writing-translation': { accent: '#a8632c', soft: '#f8ecdf' }
  };
  const STATUS_TEXT = {
    correct: '正确',
    partial: '部分达标',
    wrong: '错误',
    unanswered: '未作答',
    pending: '待自评'
  };

  /* ------------------------------------------------------------------ */
  /* 小工具                                                              */
  /* ------------------------------------------------------------------ */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }
  function escapeAttr(value) { return escapeHtml(value); }
  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function todayKey(d) {
    const dt = d || new Date();
    return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
  }
  function dayStart(d) {
    const dt = d ? new Date(d) : new Date();
    dt.setHours(0, 0, 0, 0);
    return dt;
  }
  function formatDate(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    const now = new Date();
    const diff = dayStart(now) - dayStart(d);
    const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (diff === 0) return '今天 ' + hm;
    if (diff === DAY_MS) return '昨天 ' + hm;
    if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  }
  function formatClock(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }
  function formatDuration(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    if (total < 60) return total + ' 秒';
    const m = Math.floor(total / 60);
    const s = total % 60;
    if (m < 60) return m + ' 分' + (s ? ' ' + s + ' 秒' : '');
    return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function clampText(text, n) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function countWords(text) {
    const m = String(text || '').trim().match(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g);
    return m ? m.length : 0;
  }
  function estimateWords(text) {
    const n = countWords(text);
    return n || Math.round(String(text || '').length / 2);
  }
  function safeJsonParse(str, fallback) {
    try { return JSON.parse(str); } catch (e) { return fallback; }
  }
  function storageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function storageSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      toast('本地存储空间不足，刚才的修改可能没有保存。请先导出题库备份。', 'error');
      return false;
    }
  }
  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }
  function accentFor(category) { return ACCENTS[category] || ACCENTS.reading; }
  function topById(id) { return P.TOP_CATEGORIES.find(t => t.id === id); }
  function topForCategory(category) {
    return P.TOP_CATEGORIES.find(t => t.categories.indexOf(category) >= 0) || P.TOP_CATEGORIES[1];
  }
  function topName(id) { const t = topById(id); return t ? t.name : '练习'; }
  function displaySubtype(topId, subtypeId) {
    const st = P.SUBTYPES[subtypeId];
    if (!st) return subtypeId || '未细分';
    const top = topById(topId);
    if (top && top.id === 'writing-translation') {
      return (st.category === 'writing' ? '写作 · ' : '翻译 · ') + st.name;
    }
    return st.name;
  }
  function subtypeLabel(item) {
    const st = P.SUBTYPES[item.q.subtype];
    return st ? st.name : (item.q.subtype || '未细分');
  }
  function categoryLabel(item) { return P.categoryName(item.q.category); }
  function getOptions(item) {
    if (item.q.options && item.q.options.length >= 2) return item.q.options;
    if (item.g.sharedOptions && item.g.sharedOptions.length >= 2) return item.g.sharedOptions;
    return [];
  }
  function isChoice(item) {
    if (item.q.category === 'writing' || item.q.category === 'translation') return false;
    return getOptions(item).length >= 2;
  }
  function isCloze(item) {
    return !!(item && item.g && item.g.subtype === 'banked-cloze');
  }
  function clozeUsage(item) {
    const used = {};
    if (!session || !item) return used;
    const map = getItemMap();
    Object.keys(session.answers).forEach(qid => {
      if (qid === item.q.id) return;
      const ans = session.answers[qid];
      if (!ans || !ans.choice) return;
      const other = map[qid];
      if (!other || other.g.id !== item.g.id) return;
      used[ans.choice] = { number: other.q.number, qid };
    });
    return used;
  }
  function isWriting(item) {
    return item.q.category === 'writing' || item.q.category === 'translation';
  }
  function itemKey(item) { return item.q.id; }
  function getItemMap() {
    const map = {};
    state.bank.groups.forEach(g => g.questions.forEach(q => { map[q.id] = { q, g }; }));
    return map;
  }
  function allItems() {
    const out = [];
    state.bank.groups.forEach(g => g.questions.forEach(q => out.push({ q, g })));
    return out;
  }
  function progressFor(qid) {
    return state.progress.items[qid] || { seen: 0, correct: 0, wrong: 0, score: 0 };
  }
  function groupHasMissingAnswers(g) {
    if (g.category === 'writing' || g.category === 'translation') return false;
    return g.questions.some(q => {
      const opts = (q.options && q.options.length >= 2) ? q.options : (g.sharedOptions || []);
      return opts.length >= 2 && !q.answer;
    });
  }

  /* ------------------------------------------------------------------ */
  /* 状态                                                                */
  /* ------------------------------------------------------------------ */
  const state = {
    bank: { version: 1, groups: [], meta: { name: '题库' } },
    progress: { items: {}, attempts: [], daily: {}, wrong: {}, lastResult: null },
    drafts: {},
    prefs: { ttsRate: 0.95, realRate: 1 },
    setup: null,
    importDraft: null,
    analysisTarget: null,
    bankFilter: 'all',
    bankSearch: '',
    wrongFilter: 'all',
    resultFilter: 'all',
    result: null,
    marks: {},
    notes: {},
    ttsRate: 0.95
  };
  let session = null;
  let timerHandle = null;
  let draftTimer = null;
  let noteTimer = null;
  let ttsState = { speaking: false, groupId: null };
  let ttsReady = null;         // null=未检测，true/false=服务可用性
  let lastClozeSelect = null;  // 最近聚焦的选词填空下拉
  let activeHls = null;
  const openTranscripts = new Set();
  let storageOK = true;

  /* ------------------------------------------------------------------ */
  /* 初始化                                                              */
  /* ------------------------------------------------------------------ */
  function defaultProgress() {
    return { items: {}, attempts: [], daily: {}, wrong: {}, history: {}, done: {}, lastResult: null };
  }

  function normalizeLoadedProgress(raw) {
    const p = Object.assign(defaultProgress(), raw || {});
    p.items = p.items && typeof p.items === 'object' ? p.items : {};
    p.attempts = Array.isArray(p.attempts) ? p.attempts : [];
    p.daily = p.daily && typeof p.daily === 'object' ? p.daily : {};
    p.wrong = p.wrong && typeof p.wrong === 'object' ? p.wrong : {};
    p.history = p.history && typeof p.history === 'object' ? p.history : {};
    p.done = p.done && typeof p.done === 'object' ? p.done : {};
    for (const id of Object.keys(p.items)) {
      const it = p.items[id] || {};
      it.seen = Number(it.seen) || 0;
      it.correct = Number(it.correct) || 0;
      it.wrong = Number(it.wrong) || 0;
      if (it.score == null) it.score = it.correct;
      p.items[id] = it;
    }
    return p;
  }

  function seedBank() {
    if (window.REAL_BANK) {
      try {
        const r = P.normalizeBank(window.REAL_BANK, { source: 'real' });
        if (r.bank.groups.length) {
          r.bank.version = Number(window.REAL_BANK.version) || 1;
          r.bank.meta = Object.assign({}, r.bank.meta, { name: r.bank.meta.name || 'CET-6 历年真题', real: true });
          return r.bank;
        }
      } catch (e) { console.warn('真题库加载失败', e); }
    }
    return { version: 1, groups: [], meta: { name: '我的真题库' } };
  }

  function loadState() {
    try {
      localStorage.setItem('__cet6_test__', '1');
      localStorage.removeItem('__cet6_test__');
    } catch (e) { storageOK = false; }

    let removedMock = false;
    const savedBank = storageGet(BANK_KEY, null);
    if (savedBank && Array.isArray(savedBank.groups)) {
      try {
        const normalized = P.normalizeBank(savedBank, { source: 'local' });
        const kept = normalized.bank.groups.filter(g => g.source !== 'builtin' && !(g.meta && g.meta.builtin));
        removedMock = kept.length !== normalized.bank.groups.length;
        normalized.bank.groups = kept;
        state.bank = normalized.bank;
        if (!state.bank.groups.length) state.bank.meta = { name: '我的真题库' };
        else state.bank.meta = Object.assign({}, savedBank.meta, normalized.bank.meta, { builtin: false });
        const builtinVersion = Number(window.REAL_BANK && window.REAL_BANK.version) || 0;
        const savedVersion = Number(savedBank.version) || 0;
        if (builtinVersion > savedVersion && !(savedBank.meta && savedBank.meta.cleared)) {
          const fresh = seedBank();
          const realIds = new Set(fresh.groups.map(g => g.id));
          const custom = normalized.bank.groups.filter(g => !realIds.has(g.id) && g.source !== 'real');
          state.bank = fresh;
          state.bank.groups = state.bank.groups.concat(custom);
          saveBank();
        }
        if (removedMock) saveBank();
      } catch (e) {
        state.bank = seedBank();
      }
    } else {
      state.bank = seedBank();
      saveBank();
    }
    if (!state.bank.groups.length && !(state.bank.meta && state.bank.meta.cleared)) {
      const seeded = seedBank();
      if (seeded.groups.length) {
        state.bank = seeded;
        saveBank();
      }
    }
    if (removedMock && !state.bank.groups.length) {
      state.progress = defaultProgress();
      state.lastResult = null;
      state.result = null;
      state.drafts = {};
      saveProgress();
      saveDrafts();
    } else {
      state.progress = normalizeLoadedProgress(storageGet(PROGRESS_KEY, defaultProgress()));
      state.lastResult = removedMock ? null : (state.progress.lastResult || null);
      state.result = state.lastResult;
      if (removedMock) {
        state.progress.lastResult = null;
        pruneProgress();
        saveProgress();
      }
      state.drafts = storageGet(DRAFTS_KEY, {}) || {};
    }
    state.prefs = Object.assign({ ttsRate: 0.95, showZh: false, realRate: 1 }, storageGet(PREFS_KEY, {}));
    state.ttsRate = Number(state.prefs.ttsRate) || 0.95;
    state.realRate = Number(state.prefs.realRate) || 1;
    state.showZh = !!state.prefs.showZh;
    state.live = storageGet(LIVE_KEY, null);
    state.marks = storageGet(MARKS_KEY, {}) || {};
    state.notes = storageGet(NOTES_KEY, {}) || {};
  }

  function saveBank() { storageSet(BANK_KEY, state.bank); }
  function saveProgress() { storageSet(PROGRESS_KEY, state.progress); }
  function saveDrafts() { storageSet(DRAFTS_KEY, state.drafts); }
  function savePrefs() { storageSet(PREFS_KEY, state.prefs); }
  function saveMarks() { storageSet(MARKS_KEY, state.marks); }
  function saveNotes() { storageSet(NOTES_KEY, state.notes); }

  function renderOriginNotice() {
    const bar = $('#originNotice');
    if (!bar) return;
    const host = location.hostname;
    let msg = '';
    if (location.protocol === 'file:') {
      msg = '你现在是直接双击 index.html 打开的（file://），这个入口的做题记录和桌面「CET6刷题助手」快捷方式（127.0.0.1:17655）不是同一份。建议用快捷方式打开；已经做过的记录可以在「学习统计 → 导出学习记录」里搬到另一个入口。';
    } else if (host !== '127.0.0.1' && host !== 'localhost') {
      msg = '你现在通过 ' + location.host + ' 访问，做题记录只存在这个地址下，和本机 127.0.0.1 的记录不互通。手机和平板各自独立。';
    }
    bar.textContent = msg;
    bar.hidden = !msg;
    if (msg && location.protocol === 'file:') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-light btn-xs notice-btn';
      btn.textContent = '切到 127.0.0.1 入口';
      btn.addEventListener('click', () => {
        btn.disabled = true;
        fetch('http://127.0.0.1:17655/health', { mode: 'no-cors', cache: 'no-store' })
          .then(() => { location.href = 'http://127.0.0.1:17655/'; })
          .catch(() => { btn.disabled = false; toast('本机服务没起来，请用桌面「CET6刷题助手」快捷方式打开', 'warn'); });
      });
      bar.appendChild(document.createTextNode(' '));
      bar.appendChild(btn);
    }
  }

  function init() {
    loadState();
    bindEvents();
    updateNavBadge();
    renderHome();
    renderResumeSlot();
    renderOriginNotice();
    probeTts();
    if (!storageOK) {
      setTimeout(() => toast('当前浏览器限制了本地存储。题库可以正常使用，但刷新后可能丢失记录；建议导出备份。', 'warn', 6500), 800);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 中断续做                                                            */
  /* ------------------------------------------------------------------ */
  function hasLive() {
    return !!(state.live && state.live.session && Array.isArray(state.live.session.ids) && state.live.session.ids.length);
  }
  function saveLive() {
    if (!session || session.finished) return;
    state.live = {
      at: Date.now(),
      session: {
        ids: session.ids,
        answers: session.answers,
        index: session.index,
        startAt: session.startAt,
        elapsed: session.elapsed,
        mode: session.mode,
        config: session.config,
        title: session.title,
        groupedMode: session.groupedMode,
        listeningGrouped: session.listeningGrouped,
        submittedUnits: session.submittedUnits || {},
        timeFrozen: !!session.timeFrozen
      }
    };
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(state.live)); } catch (e) {}
    renderResumeSlot();
  }
  function clearLive() {
    state.live = null;
    try { localStorage.removeItem(LIVE_KEY); } catch (e) {}
    renderResumeSlot();
  }
  function answeredCount(s) {
    if (!s) return 0;
    return s.ids.filter(id => {
      const x = (s.answers || {})[id];
      return x && (x.choice || (x.text && String(x.text).trim()) || x.graded);
    }).length;
  }
  function renderResumeSlot() {
    const btn = $('#btnResumeTop');
    const drop = $('#btnDropLive');
    if (!btn) return;
    if (!hasLive()) {
      btn.hidden = true;
      btn.textContent = '继续上次练习';
      btn.removeAttribute('title');
      if (drop) drop.hidden = true;
      return;
    }
    const s = state.live.session;
    const done = answeredCount(s);
    btn.hidden = false;
    btn.textContent = '继续上次（' + done + '/' + s.ids.length + '）';
    const when = formatDate(state.live.at);
    btn.title = (s.title || '上次练习') + ' · ' + when + ' 离开，已答 ' + done + ' / ' + s.ids.length;
    if (drop) drop.hidden = false;
  }
  function resumeLive() {
    if (!hasLive()) { toast('没有找到上次的进度', 'warn'); return; }
    const s = state.live.session;
    session = {
      ids: s.ids.slice(),
      answers: s.answers || {},
      index: Math.min(s.index || 0, s.ids.length - 1),
      startAt: s.startAt || Date.now(),
      elapsed: s.elapsed || 0,
      mode: s.mode || 'instant',
      config: s.config || {},
      title: s.title || '练习',
      groupedMode: !!s.groupedMode,
      listeningGrouped: !!s.listeningGrouped,
      submittedUnits: s.submittedUnits || {},
      timeFrozen: !!s.timeFrozen,
      finished: false
    };
    state.resultFilter = 'all';
    state.markTarget = null;
    ttsState = { speaking: false, groupId: null };
    destroyHls();
    openTranscripts.clear();
    try { speechSynthesis.cancel(); } catch (e) {}
    showView('quiz');
    if (session.timeFrozen) stopTimer(); else startTimer();
    toast('已恢复到上次离开的位置');
  }

  /* ------------------------------------------------------------------ */
  /* 视图 / 弹窗                                                         */
  /* ------------------------------------------------------------------ */
  function showView(name) {
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
    $$('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.nav === name));
    document.body.classList.toggle('quiz-mode', name === 'quiz');
    if (name !== 'quiz') stopRealAudio();
    if (name === 'home') renderHome();
    if (name === 'bank') renderBank();
    if (name === 'wrong') renderWrong();
    if (name === 'stats') renderStats();
    if (name === 'quiz' && session) renderQuiz();
    window.scrollTo(0, 0);
  }

  function anyModalOpen() { return !!$('.modal-backdrop:not([hidden])'); }
  function resetModals() {
    $$('.modal-backdrop').forEach(m => { m.hidden = true; });
    document.body.classList.remove('modal-open');
  }
  function showModal(id) {
    const el = $('#' + id);
    if (!el) return;
    el.hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(function () {
      if (!el.hidden) {
        const primary = el.querySelector('[data-modal-focus]') || el.querySelector('.modal-card .btn-primary') || el.querySelector('.modal-card button:not([data-close])');
        if (primary) { try { primary.focus({ preventScroll: true }); } catch (e) { primary.focus(); } }
      }
    }, 30);
  }
  function hideModal(id) {
    const el = $('#' + id);
    if (!el) return;
    const had = el.contains(document.activeElement);
    el.hidden = true;
    if (!anyModalOpen()) document.body.classList.remove('modal-open');
    if (had) { const back = $('#btnQuickStart'); if (back) { try { back.focus({ preventScroll: true }); } catch (e) {} } }
  }
  function closeTopModal() {
    const open = $$('.modal-backdrop:not([hidden])');
    if (!open.length) return false;
    const top = open[open.length - 1];
    hideModal(top.id);
    return true;
  }

  let confirmAction = null;
  function askConfirm(title, message, okText, cb) {
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    $('#confirmOk').textContent = okText || '确认';
    confirmAction = cb;
    $('#confirmCancel').hidden = false;
    showModal('confirmModal');
  }

  function toast(message, type, duration) {
    const wrap = $('#toastWrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.innerHTML = icon(type === 'error' ? 'alert' : (type === 'warn' ? 'alert' : 'check')) + '<span>' + escapeHtml(message) + '</span>';
    wrap.appendChild(el);
    const ttl = duration || 3600;
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 220);
    }, ttl);
  }

  /* ------------------------------------------------------------------ */
  /* 统计工具                                                            */
  /* ------------------------------------------------------------------ */
  function statsForItems(items) {
    let attempts = 0, score = 0, correct = 0, done = 0;
    items.forEach(item => {
      const p = state.progress.items[item.q.id];
      if (!p) return;
      done++;
      attempts += p.seen || 0;
      score += (p.score != null ? p.score : (p.correct || 0));
      correct += p.correct || 0;
    });
    return {
      total: items.length,
      done,
      attempts,
      correct,
      score,
      rate: attempts ? Math.round((score / attempts) * 100) : null
    };
  }
  /* 篇（题组）级别：判断“这一篇是否已经做过” */
  function groupItems(g) { return (g.questions || []).map(q => ({ q, g })); }
  function groupRecord(gid) { return (state.progress.done || {})[gid] || null; }
  function isGroupDone(gid) { return !!groupRecord(gid); }
  function groupAnsweredCount(g) {
    return (g.questions || []).filter(q => {
      const p = state.progress.items[q.id];
      return p && p.seen > 0;
    }).length;
  }
  function markGroupDone(gid) {
    const g = state.bank.groups.find(x => x.id === gid);
    if (!g || !g.questions.length) return;
    let answered = 0, correct = 0;
    g.questions.forEach(q => {
      const p = state.progress.items[q.id];
      if (!p || !p.seen) return;
      answered++;
      if (p.lastCorrect) correct++;
    });
    if (!answered) return;
    state.progress.done = state.progress.done || {};
    state.progress.done[gid] = {
      at: Date.now(),
      total: g.questions.length,
      answered,
      correct,
      accuracy: Math.round((correct / answered) * 100),
      title: g.title,
      category: g.category,
      subtype: g.subtype
    };
    saveProgress();
  }
  function markSessionGroups(ids, map) {
    const seen = new Set();
    (ids || []).forEach(id => {
      const item = map[id];
      if (!item || !item.g) return;
      if (seen.has(item.g.id)) return;
      seen.add(item.g.id);
      const total = item.g.questions.length;
      const answered = item.g.questions.filter(q => {
        const p = state.progress.items[q.id];
        return p && p.seen > 0;
      }).length;
      // 答过大半（至少 60%）就算做过，避免“只差一题”又整篇重发
      if (answered && answered >= Math.ceil(total * 0.6)) markGroupDone(item.g.id);
    });
  }
  function doneUnitCount() {
    return Object.keys(state.progress.done || {}).filter(gid => state.bank.groups.some(g => g.id === gid)).length;
  }

  function overallStats() {
    const items = allItems();
    const s = statsForItems(items);
    return {
      total: items.length,
      done: s.done,
      attempts: s.attempts,
      score: s.score,
      rate: s.rate,
      wrong: Object.keys(state.progress.wrong).length,
      streak: computeStreak(),
      today: (state.progress.daily[todayKey()] || {}).answered || 0
    };
  }
  function computeStreak() {
    let cursor = new Date();
    let key = todayKey(cursor);
    let count = 0;
    if (!(state.progress.daily[key] && state.progress.daily[key].answered > 0)) {
      cursor = new Date(cursor.getTime() - DAY_MS);
      key = todayKey(cursor);
      if (!(state.progress.daily[key] && state.progress.daily[key].answered > 0)) return 0;
    }
    while (count < 365) {
      const d = state.progress.daily[todayKey(cursor)];
      if (!d || !(d.answered > 0)) break;
      count++;
      cursor = new Date(cursor.getTime() - DAY_MS);
    }
    return count;
  }
  function dailyScoreForCategory(category) {
    let attempts = 0, score = 0, correct = 0, done = 0;
    allItems().forEach(item => {
      if (item.q.category !== category) return;
      const p = state.progress.items[item.q.id];
      if (!p) return;
      done++;
      attempts += p.seen || 0;
      score += (p.score != null ? p.score : (p.correct || 0));
      correct += p.correct || 0;
    });
    return { attempts, score, correct, done, rate: attempts ? Math.round((score / attempts) * 100) : null };
  }
  function weakestTarget() {
    const rows = [];
    P.TOP_CATEGORIES.forEach(top => {
      top.subtypes.forEach(subId => {
        const items = allItems().filter(i => i.q.subtype === subId);
        const s = statsForItems(items);
        if (items.length && s.attempts > 0) {
          rows.push({ top, subId, items, s });
        }
      });
    });
    rows.sort((a, b) => (a.s.rate - b.s.rate) || (b.s.attempts - a.s.attempts));
    if (rows.length) {
      const r = rows[0];
      return {
        top: r.top.id,
        category: P.SUBTYPES[r.subId].category,
        subtype: r.subId,
        label: r.top.name + ' · ' + displaySubtype(r.top.id, r.subId)
      };
    }
    for (const top of P.TOP_CATEGORIES) {
      for (const subId of top.subtypes) {
        const items = allItems().filter(i => i.q.subtype === subId);
        if (items.length) {
          return {
            top: top.id,
            category: P.SUBTYPES[subId].category,
            subtype: subId,
            label: top.name + ' · ' + displaySubtype(top.id, subId)
          };
        }
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* 首页                                                                */
  /* ------------------------------------------------------------------ */
  function dailyGoal() {
    // 用最近两周的作答量估一个现实一点的日目标；数据不足时退回 20
    const daily = state.progress.daily || {};
    const days = Object.keys(daily).sort();
    if (days.length < 4) return 20;
    const nums = days.slice(-14).map(k => (daily[k] && daily[k].answered) || 0).filter(n => n > 0);
    if (!nums.length) return 20;
    nums.sort((a, b) => a - b);
    const med = nums[Math.floor(nums.length / 2)];
    return Math.max(10, Math.round(med / 5) * 5);
  }

  function renderHome() {
    resetModals();
    renderResumeSlot();
    const overall = overallStats();
    const goal = dailyGoal();
    $('#heroTodayText').textContent = overall.today + ' / ' + goal + ' 题';
    $('#heroTodayText').title = '目标按最近两周的作答中位数自动估算';
    $('#heroTodayBar').style.width = clamp((overall.today / goal) * 100, 0, 100) + '%';
    $('#heroAccuracy').textContent = overall.rate == null ? '—' : overall.rate + '%';
    $('#heroDone').textContent = overall.done;
    $('#heroWrong').textContent = overall.wrong;
    $('#heroStreak').textContent = overall.streak;
    const donePct = overall.total ? Math.round((overall.done / overall.total) * 100) : 0;
    const ring = $('#heroRing');
    ring.style.setProperty('--p', donePct);
    $('#heroRingText').textContent = donePct + '%';
    updateNavBadge();

    const categoryGrid = $('#categoryGrid');
    if (!overall.total) {
      categoryGrid.innerHTML = '<div class="empty-state empty-bank-home">' +
        '<div class="empty-icon">' + icon('library') + '</div>' +
        '<span class="section-kicker">REAL PAPERS ONLY</span>' +
        '<h3>题库为空</h3>' +
        '<p>可以导入新的历年真题，或恢复内置的 2021–2025 真题库。支持粘贴文字，或选择 TXT / MD / JSON 文件；PDF 可以先转成文字再导入。</p>' +
        '<div class="empty-bank-actions"><button class="btn btn-primary" data-open-import>' + icon('upload') + '导入历年真题</button>' +
        '<button class="btn btn-light" data-restore-real>' + icon('refresh') + '恢复内置真题</button>' +
        '<a class="btn btn-light" href="题库格式示例.txt" target="_blank" rel="noopener">查看格式示例</a></div>' +
        '<p class="empty-bank-note">恢复后会自动出现听力、阅读、写作与翻译的细分题型。</p>' +
        '</div>';
      return;
    }
    categoryGrid.innerHTML = P.TOP_CATEGORIES.map(top => {
      const a = accentFor(top.id);
      const items = allItems().filter(i => top.categories.indexOf(i.q.category) >= 0);
      const s = statsForItems(items);
      const pct = items.length ? Math.round((s.done / items.length) * 100) : 0;
      const subRows = top.subtypes.map(subId => {
        const st = P.SUBTYPES[subId];
        const subItems = items.filter(i => i.q.subtype === subId);
        const ss = statsForItems(subItems);
        const disabled = !subItems.length;
        const subGroups = state.bank.groups.filter(g => g.subtype === subId && top.categories.indexOf(g.category) >= 0 && (g.questions || []).length);
        const unitMode = (top.id === 'listening' || top.id === 'reading') && subGroups.some(g => g.questions.length > 1);
        const doneG = subGroups.filter(g => isGroupDone(g.id)).length;
        const meta = disabled ? '暂无题目'
          : (subItems.length + ' 题' +
            (unitMode ? ' · 已练 ' + doneG + '/' + subGroups.length + ' 篇' : '') +
            (ss.attempts ? ' · 正确率 ' + ss.rate + '%' : ''));
        return '<button class="subtype-row" ' + (disabled ? 'disabled' : '') +
          ' data-start-top="' + escapeAttr(top.id) + '" data-start-subtype="' + escapeAttr(subId) + '">' +
          '<span class="sub-name">' + escapeHtml(displaySubtype(top.id, subId)) + '</span>' +
          '<span class="sub-meta">' + escapeHtml(meta) + '</span>' +
          icon('chevron-right') + '</button>';
      }).join('');
      return '<article class="category-card" style="--accent:' + a.accent + ';--soft:' + a.soft + '">' +
        '<div class="cat-head"><div class="cat-icon">' + icon(top.icon) + '</div>' +
        '<div><h3>' + escapeHtml(top.name) + '</h3><p>' + escapeHtml(top.en) + '</p></div>' +
        '<span class="cat-count">' + items.length + ' 题</span></div>' +
        '<p class="cat-desc">' + escapeHtml(top.desc) + '</p>' +
        '<div class="cat-progress"><div class="cat-progress-bar"><span style="width:' + pct + '%"></span></div><b>' +
        (s.attempts ? s.rate + '%' : '未练') + '</b></div>' +
        '<div class="subtype-list">' + subRows + '</div>' +
        '<div class="cat-footer"><button class="cat-all" data-start-top="' + escapeAttr(top.id) + '"' + (items.length ? '' : ' disabled') + '>全部练习' + icon('arrow-right') + '</button>' +
        '<span>已练 ' + s.done + ' / ' + items.length + '</span></div></article>';
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* 题库页                                                              */
  /* ------------------------------------------------------------------ */
  function matchGroupSearch(g, q) {
    if (!q) return true;
    const needle = q.toLowerCase();
    if ((g.title || '').toLowerCase().includes(needle)) return true;
    if ((g.passage || '').toLowerCase().includes(needle)) return true;
    return (g.questions || []).some(item =>
      (item.stem || '').toLowerCase().includes(needle) ||
      (item.explanation || '').toLowerCase().includes(needle)
    );
  }

  function renderBank() {
    const groups = state.bank.groups;
    const all = allItems();
    const choiceQs = all.filter(i => isChoice(i));
    const answered = choiceQs.filter(i => i.q.answer).length;
    const answerRate = choiceQs.length ? Math.round((answered / choiceQs.length) * 100) : 100;
    $('#bankSummary').innerHTML = [
      ['题库总题数', all.length, 'accent'],
      ['题组数量', groups.length, ''],
      ['覆盖分类', new Set(groups.map(g => g.category)).size, ''],
      ['选择题答案完整度', answerRate + '%', '']
    ].map(([label, value, cls]) => '<div class="summary-item ' + cls + '"><strong>' + value + '</strong><span>' + label + '</span></div>').join('');

    $$('#bankFilters .chip').forEach(c => c.classList.toggle('active', c.dataset.bankFilter === state.bankFilter));
    const STATUS_FILTERS = ['all', 'undone', 'done'];
    const filtered = groups.filter(g => {
      if (state.bankFilter === 'undone' && isGroupDone(g.id)) return false;
      if (state.bankFilter === 'done' && !isGroupDone(g.id)) return false;
      if (STATUS_FILTERS.indexOf(state.bankFilter) < 0 && g.category !== state.bankFilter) return false;
      return matchGroupSearch(g, state.bankSearch);
    });

    if (!filtered.length) {
      $('#bankList').innerHTML = '<div class="empty-state"><div class="empty-icon">' + icon('library') + '</div>' +
        '<h3>' + (groups.length ? '没有匹配的题组' : '题库里还没有真题') + '</h3>' +
        '<p>' + (groups.length ? '换个关键词或分类试试。' : '题库为空。可以导入新的真题，或恢复内置真题库。') + '</p>' +
        '<button class="btn btn-primary" data-open-import>' + icon('upload') + '导入题库</button></div>';
      return;
    }

    $('#bankList').innerHTML = filtered.map(g => {
      const a = accentFor(g.category);
      const missing = groupHasMissingAnswers(g);
      const rec = groupRecord(g.id);
      const touched = groupAnsweredCount(g);
      const doneBadge = rec
        ? '<span class="badge done">' + (rec.answered && rec.total && rec.answered < rec.total
            ? '已做 ' + rec.answered + '/' + rec.total
            : '已做 ' + (rec.accuracy == null ? '完成' : rec.accuracy + '%')) + '</span>'
        : (touched ? '<span class="badge neutral">做过 ' + touched + '/' + g.questions.length + ' 题</span>' : '');
      const source = g.source === 'builtin' ? '内置示例' : (g.source === 'text' ? '文本导入' : '题库导入');
      return '<div class="bank-group" style="--accent:' + a.accent + ';--soft:' + a.soft + '">' +
        '<div class="bank-group-icon">' + icon(P.CATEGORIES[g.category] ? P.CATEGORIES[g.category].icon : 'book') + '</div>' +
        '<div class="bank-group-main"><div class="bank-group-title"><h3>' + escapeHtml(g.title) + '</h3>' +
        '<span class="badge">' + escapeHtml(P.categoryName(g.category)) + '</span>' +
        '<span class="badge neutral">' + escapeHtml(P.subtypeName(g.subtype)) + '</span>' +
        (missing ? '<span class="badge warn">缺答案</span>' : '') + doneBadge + '</div>' +
        '<div class="bank-group-meta"><span>' + g.questions.length + ' 题</span><i class="dot-sep"></i><span>' + escapeHtml(source) + '</span>' +
        '<i class="dot-sep"></i><span>' + escapeHtml(clampText(g.questions[0] ? g.questions[0].stem : g.title, 42)) + '</span></div></div>' +
        '<div class="bank-group-actions"><button class="btn btn-light" data-bank-start="' + escapeAttr(g.id) + '">练这组</button>' +
        '<button class="icon-btn" title="查看题组" data-bank-view="' + escapeAttr(g.id) + '">' + icon('file') + '</button>' +
        '<button class="icon-btn danger" title="删除题组" data-bank-delete="' + escapeAttr(g.id) + '">' + icon('trash') + '</button></div></div>';
    }).join('');
  }

  function openGroupModal(groupId) {
    const g = state.bank.groups.find(x => x.id === groupId);
    if (!g) return;
    $('#groupModalKicker').textContent = P.categoryName(g.category).toUpperCase() + ' · ' + P.subtypeName(g.subtype);
    $('#groupModalTitle').textContent = g.title;
    const qHtml = g.questions.map((q, i) => {
      const opts = getOptions({ q, g });
      return '<div class="group-detail-q"><h4>第 ' + (i + 1) + ' 题 · ' + escapeHtml(q.stem) + '</h4>' +
        (opts.length ? '<div class="opts">' + opts.map(o => '<span>' + escapeHtml(o.key) + '. ' + escapeHtml(o.text) + '</span>').join('') + '</div>' : '') +
        (q.answer ? '<div class="ans">答案：' + escapeHtml(q.answer) + '</div>' : '') +
        (q.explanation ? '<div class="exp">' + escapeHtml(q.explanation) + '</div>' : '') +
        (q.answerText ? '<div class="ref">' + escapeHtml(q.answerText) + '</div>' : '') + '</div>';
    }).join('');
    $('#groupModalBody').innerHTML =
      '<div class="group-detail-meta"><span class="badge">' + escapeHtml(P.categoryName(g.category)) + '</span>' +
      '<span class="badge neutral">' + escapeHtml(P.subtypeName(g.subtype)) + '</span>' +
      '<span class="badge neutral">' + g.questions.length + ' 题</span></div>' +
      (g.passage ? '<div class="group-detail-passage">' + escapeHtml(g.passage) + '</div>' : '') +
      (g.sharedOptions && g.sharedOptions.length ? '<div class="group-detail-meta">' + g.sharedOptions.map(o => '<span class="badge neutral">' + escapeHtml(o.key + '. ' + o.text) + '</span>').join('') + '</div>' : '') +
      qHtml +
      '<div class="modal-actions"><button class="btn btn-light" data-close="groupModal">关闭</button><button class="btn btn-primary" data-group-start="' + escapeAttr(g.id) + '">练这组' + icon('arrow-right') + '</button></div>';
    showModal('groupModal');
  }

  function deleteGroup(groupId) {
    const g = state.bank.groups.find(x => x.id === groupId);
    if (!g) return;
    askConfirm('删除题组', '确定删除「' + g.title + '」吗？这组里的 ' + g.questions.length + ' 道题会从题库移除，但历史交卷记录会保留。', '删除', () => {
      state.bank.groups = state.bank.groups.filter(x => x.id !== groupId);
      pruneProgress();
      saveBank();
      renderBank();
      renderHome();
      toast('题组已删除');
    });
  }

  function pruneProgress() {
    const ids = new Set(allItems().map(i => i.q.id));
    Object.keys(state.progress.items).forEach(id => { if (!ids.has(id)) delete state.progress.items[id]; });
    Object.keys(state.progress.wrong).forEach(id => { if (!ids.has(id)) delete state.progress.wrong[id]; });
    saveProgress();
    updateNavBadge();
  }

  function restoreRealBank() {
    if (!window.REAL_BANK) { toast('没有可恢复的内置题库', 'warn'); return; }
    askConfirm('恢复内置真题', '会用内置的 2021–2025 真题库替换当前题组。你自己导入的题会消失，建议先导出备份。', '恢复', () => {
      const seed = seedBank();
      if (!seed.groups.length) { toast('内置题库读取失败', 'error'); return; }
      seed.meta.cleared = false;
      state.bank = seed;
      state.lastResult = null;
      state.result = null;
      state.progress.lastResult = null;
      saveBank();
      pruneProgress();
      saveProgress();
      renderBank();
      renderHome();
      toast('已恢复内置真题库（21 套）');
    });
  }

  function clearBank() {
    askConfirm('清空题库', '会删除当前全部题组，学习统计保留。建议先导出 JSON 备份；清空后可以重新导入真题，或在题库页点“恢复内置真题”。', '清空题库', () => {
      state.bank = { version: 1, groups: [], meta: { name: '我的真题库', cleared: true } };
      state.lastResult = null;
      state.result = null;
      state.progress.lastResult = null;
      saveBank();
      pruneProgress();
      saveProgress();
      renderBank();
      renderHome();
      toast('题库已清空，可以重新导入真题');
    });
  }

  function exportBank() {
    const exportData = {
      version: 1,
      meta: Object.assign({}, state.bank.meta, { exportedAt: new Date().toISOString() }),
      groups: state.bank.groups
    };
    const stamp = todayKey().replace(/-/g, '');
    downloadText('CET6-题库-' + stamp + '.json', JSON.stringify(exportData, null, 2));
    toast('题库 JSON 已导出');
  }

  function exportProgress() {
    const payload = {
      type: 'cet6-progress',
      version: 1,
      origin: location.origin,
      exportedAt: new Date().toISOString(),
      progress: state.progress,
      marks: state.marks || {},
      notes: state.notes || {}
    };
    downloadText('CET6-学习记录-' + todayKey().replace(/-/g, '') + '.json', JSON.stringify(payload, null, 2));
    toast('学习记录已导出');
  }

  function mergeProgress(incoming, incomingMarks, incomingNotes) {
    if (!incoming || typeof incoming !== 'object') throw new Error('bad');
    const cur = state.progress;
    const inItems = incoming.items && typeof incoming.items === 'object' ? incoming.items : {};
    Object.keys(inItems).forEach(id => {
      const a = cur.items[id];
      const b = inItems[id] || {};
      if (!a) { cur.items[id] = b; return; }
      const bNewer = (b.lastAt || 0) > (a.lastAt || 0);
      cur.items[id] = {
        seen: Math.max(a.seen || 0, Number(b.seen) || 0),
        correct: Math.max(a.correct || 0, Number(b.correct) || 0),
        wrong: Math.max(a.wrong || 0, Number(b.wrong) || 0),
        score: Math.max(a.score || 0, Number(b.score) || 0),
        firstAt: Math.min(a.firstAt || Date.now(), b.firstAt || Date.now()),
        lastAt: Math.max(a.lastAt || 0, b.lastAt || 0),
        lastCorrect: bNewer ? b.lastCorrect : a.lastCorrect
      };
    });
    ['wrong', 'done'].forEach(k => {
      cur[k] = Object.assign({}, (incoming[k] && typeof incoming[k] === 'object') ? incoming[k] : {}, cur[k] || {});
    });
    const attempts = new Map();
    (cur.attempts || []).concat(Array.isArray(incoming.attempts) ? incoming.attempts : []).forEach(x => {
      if (x && x.id) attempts.set(x.id, x);
    });
    cur.attempts = Array.from(attempts.values()).sort((x, y) => (x.date || 0) - (y.date || 0)).slice(-80);
    const daily = cur.daily || {};
    Object.keys(incoming.daily || {}).forEach(k => {
      const b = incoming.daily[k] || {};
      const a = daily[k] || { answered: 0, correct: 0, score: 0 };
      daily[k] = {
        answered: Math.max(a.answered || 0, Number(b.answered) || 0),
        correct: Math.max(a.correct || 0, Number(b.correct) || 0),
        score: Math.max(a.score || 0, Number(b.score) || 0)
      };
    });
    cur.daily = daily;
    if (incomingMarks && typeof incomingMarks === 'object') {
      state.marks = state.marks || {};
      Object.keys(incomingMarks).forEach(gid => {
        const mine = state.marks[gid] || [];
        (Array.isArray(incomingMarks[gid]) ? incomingMarks[gid] : []).forEach(m => {
          if (m && !mine.some(x => Math.abs(x.s - m.s) < 2 && Math.abs(x.e - m.e) < 2)) mine.push(m);
        });
        state.marks[gid] = mine;
      });
      saveMarks();
    }
    if (incomingNotes && typeof incomingNotes === 'object') {
      state.notes = Object.assign({}, incomingNotes, state.notes || {});
      saveNotes();
    }
    saveProgress();
  }

  function pickProgressFile() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      if (!f) { inp.remove(); return; }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || '{}'));
          mergeProgress(data.progress || data, data.marks, data.notes);
          renderHome();
          renderBank();
          renderStats();
          updateNavBadge();
          toast('学习记录已合并到本机');
        } catch (e) {
          toast('这个文件不是学习记录备份', 'error');
        }
        inp.remove();
      };
      reader.onerror = () => { toast('文件读取失败', 'error'); inp.remove(); };
      reader.readAsText(f);
    });
    inp.click();
  }

  function clearDoneMarks() {
    askConfirm('清空「已做」标记', '会清空篇目完成标记，做过的篇会重新出现在练习里；错题本和正确率统计都保留。确定吗？', '清空标记', () => {
      state.progress.done = {};
      saveProgress();
      renderHome();
      renderBank();
      renderStats();
      toast('已清空「已做」标记');
    });
  }


  function wrongEntries() {
    const map = getItemMap();
    return Object.keys(state.progress.wrong).map(id => {
      const item = map[id];
      const rec = state.progress.wrong[id];
      if (!item) return null;
      return { item, rec };
    }).filter(Boolean).sort((a, b) => (b.rec.lastAt || 0) - (a.rec.lastAt || 0));
  }

  function renderWrong() {
    $$('#wrongFilters .chip').forEach(c => c.classList.toggle('active', c.dataset.wrongFilter === state.wrongFilter));
    let rows = wrongEntries();
    if (state.wrongFilter !== 'all') {
      rows = rows.filter(r => {
        const top = topForCategory(r.item.q.category);
        return top.id === state.wrongFilter;
      });
    }
    const btn = $('#btnReviewWrong');
    btn.disabled = !rows.length;
    btn.style.opacity = rows.length ? '1' : '.45';
    const analyzeBtn = $('#btnAnalyzeWrong');
    if (analyzeBtn) {
      analyzeBtn.disabled = !rows.length;
      analyzeBtn.style.opacity = rows.length ? '1' : '.45';
    }

    if (!rows.length) {
      $('#wrongList').innerHTML = '<div class="empty-state"><div class="empty-icon">' + icon('check') + '</div>' +
        '<h3>错题本是空的</h3><p>做错的题会自动收进来。现在去练一组，错题和解析都会留在这里。</p>' +
        '<button class="btn btn-primary" data-nav="home">' + icon('play') + '去练习</button></div>';
      return;
    }
    $('#wrongList').innerHTML = rows.map(({ item, rec }) => {
      const a = accentFor(item.q.category);
      const options = getOptions(item);
      const correctText = item.q.answer ? (item.q.answer + (options.find(o => o.key === item.q.answer) ? '. ' + options.find(o => o.key === item.q.answer).text : '')) : '参考范文/自评';
      const lastChoice = rec.lastChoice ? rec.lastChoice + (options.find(o => o.key === rec.lastChoice) ? '. ' + options.find(o => o.key === rec.lastChoice).text : '') : '—';
      return '<div class="wrong-card"><div class="wrong-head"><span class="wrong-no">' + escapeHtml(rec.count || 1) + '</span>' +
        '<div class="wrong-main"><h3 class="wrong-title">' + escapeHtml(clampText(item.q.stem, 180)) + '</h3>' +
        '<div class="wrong-meta"><span class="badge" style="--accent:' + a.accent + ';--soft:' + a.soft + '">' + escapeHtml(P.categoryName(item.q.category)) + '</span>' +
        '<span>' + escapeHtml(P.subtypeName(item.q.subtype)) + '</span><span>错 ' + (rec.count || 1) + ' 次</span><span>' + formatDate(rec.lastAt) + '</span>' +
        (rec.streak ? '<span style="color:var(--green)">已连续答对 ' + rec.streak + ' 次</span>' : '') + '</div></div>' +
        '<div class="wrong-actions"><button class="btn btn-light btn-xs" data-wrong-start="' + escapeAttr(item.q.id) + '">练这道</button>' +
        '<button class="icon-btn danger" title="移出错题本" data-wrong-remove="' + escapeAttr(item.q.id) + '">' + icon('x') + '</button></div></div>' +
        '<div class="answer-compare"><span>你的答案 <b class="bad">' + escapeHtml(lastChoice) + '</b></span><span>正确答案 <b class="good">' + escapeHtml(correctText) + '</b></span></div>' +
        (item.q.explanation ? '<p class="wrong-explanation">' + escapeHtml(clampText(item.q.explanation, 220)) + '</p>' : '') + '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* 学习统计                                                            */
  /* ------------------------------------------------------------------ */
  function renderStats() {
    resetModals();
    const overall = overallStats();
    const days = Object.keys(state.progress.daily).filter(k => state.progress.daily[k] && state.progress.daily[k].answered > 0).length;
    $('#statTiles').innerHTML = [
      { label: '已练题目', value: overall.done, sub: '去重后的题目数', tint: '#e1f0e8' },
      { label: '已练篇目', value: doneUnitCount(), sub: '共 ' + state.bank.groups.length + ' 篇，练过不再出', tint: '#eef3e6' },
      { label: '累计作答', value: overall.attempts, sub: '含重复练习', tint: '#e9f0ff' },
      { label: '总正确率', value: overall.rate == null ? '—' : overall.rate + '%', sub: '按每次作答计算', tint: '#fbf0d8' },
      { label: '连续练习', value: overall.streak + ' 天', sub: '保持节奏', tint: '#fbeaf4' }
    ].map(t => '<div class="stat-tile" style="--tint:' + t.tint + '"><span class="stat-label">' + t.label + '</span><strong>' + t.value + '</strong><small>' + t.sub + '</small></div>').join('');

    const chart = [];
    const max = Math.max(1, ...Object.keys(state.progress.daily).map(k => state.progress.daily[k].answered || 0));
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * DAY_MS);
      const key = todayKey(d);
      const rec = state.progress.daily[key] || { answered: 0 };
      const pct = rec.answered ? Math.max(4, Math.round((rec.answered / max) * 100)) : 2;
      chart.push('<div class="week-col' + (i === 0 ? ' today' : '') + '"><div class="week-bar-wrap"><div class="week-bar" style="height:' + pct + '%" title="' +
        rec.answered + ' 题"></div></div><div class="week-label"><b>' + rec.answered + '</b>' + WEEK[d.getDay()] + '<br>' + (d.getMonth() + 1) + '/' + d.getDate() + '</div></div>');
    }
    $('#weekChart').innerHTML = chart.join('');
    const hasWeekData = Object.keys(state.progress.daily).some(k => (state.progress.daily[k] || {}).answered > 0);
    if (!hasWeekData) {
      $('#weekChart').innerHTML = '<div class="chart-empty">最近 7 天还没有记录，做一组题就会出现在这里</div>';
    }

    const accRows = Object.values(P.CATEGORIES).map(cat => {
      const s = dailyScoreForCategory(cat.id);
      const a = accentFor(cat.id);
      const pct = s.rate == null ? 0 : s.rate;
      return '<div class="acc-row"><div class="acc-label">' + escapeHtml(cat.name) + '<span>' + s.done + ' 题已练</span></div>' +
        '<div class="acc-track"><span style="width:' + pct + '%;--bar:' + a.accent + '"></span></div>' +
        '<div class="acc-value">' + (s.rate == null ? '—' : s.rate + '%') + '</div></div>';
    }).join('');
    $('#accuracyList').innerHTML = accRows;

    const attempts = state.progress.attempts.slice().reverse().slice(0, 10);
    if (!attempts.length) {
      $('#attemptList').innerHTML = '<div class="empty-state" style="padding:30px 20px"><div class="empty-icon">' + icon('chart') + '</div><h3>还没有交卷记录</h3><p>完成一次练习后，这里会显示分数、用时和题型分布。</p></div>';
    } else {
      $('#attemptList').innerHTML = attempts.map(a => {
        const weighted = a.score != null ? a.score : (a.correct || 0);
        const acc = a.total ? Math.round((weighted / a.total) * 100) : 0;
        return '<div class="attempt-row attempt-clickable" data-analyze-attempt="' + escapeAttr(a.id) + '" role="button" tabindex="0"><div><div class="attempt-title">' + escapeHtml(a.title || '练习') + '</div>' +
          '<div class="attempt-sub">' + formatDate(a.date) + ' · ' + formatDuration(a.elapsed || 0) + ' · ' + (a.answered || 0) + ' 题作答</div></div>' +
          '<div class="attempt-score">' + acc + '% <small>(' + (a.correct || 0) + '/' + (a.total || 0) + ')</small></div>' +
          '<div><button class="btn btn-light btn-xs" data-analyze-attempt="' + escapeAttr(a.id) + '">' + icon('sparkles') + 'AI 分析</button></div></div>';
      }).join('');
    }

    const info = $('#recordInfo');
    if (info) {
      const originText = location.protocol === 'file:' ? 'file:// 直接打开（和快捷方式不互通）' : location.host;
      info.innerHTML = [
        ['当前入口', originText],
        ['数据存放', storageOK ? '浏览器本地存储正常' : '浏览器禁用了本地存储'],
        ['已做篇目', doneUnitCount() + ' / ' + state.bank.groups.length],
        ['答题明细', overall.done + ' 题 · 累计 ' + overall.attempts + ' 次作答']
      ].map(([k, v]) => '<div class="record-row"><span>' + k + '</span><b>' + escapeHtml(String(v)) + '</b></div>').join('');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 开始练习                                                            */
  /* ------------------------------------------------------------------ */
  function candidatesFor(config) {
    const all = allItems();
    if (config && config.ids) {
      const ids = new Set(config.ids);
      return all.filter(i => ids.has(i.q.id));
    }
    if (config && config.subtype) return all.filter(i => i.q.subtype === config.subtype);
    if (config && config.category) return all.filter(i => i.q.category === config.category);
    if (config && config.top) {
      const top = topById(config.top);
      return all.filter(i => top && top.categories.indexOf(i.q.category) >= 0);
    }
    return all;
  }

  function candidateUnits(candidates) {
    const map = new Map();
    candidates.forEach(item => {
      if (!map.has(item.g.id)) map.set(item.g.id, { g: item.g, items: [] });
      map.get(item.g.id).items.push(item);
    });
    return Array.from(map.values());
  }

  function openSetup(config) {
    if (!config) return;
    let candidates = candidatesFor(config);
    // 随机抽篇时不要把写作/翻译混进来（它们没有“篇”的概念，会退化成单题模式）
    if (config.kind === 'all' && /随机/.test(config.label || '')) {
      const picked = candidates.filter(i => i.q.category === 'listening' || i.q.category === 'reading');
      if (picked.length) candidates = picked;
    }
    if (!candidates.length) {
      toast('这个分类下暂时没有题目，先导入题库或换一个题型。', 'warn');
      return;
    }
    const allUnits = candidateUnits(candidates);
    const willGroup = candidates.every(item => item.q.category === 'listening' || item.q.category === 'reading') &&
      candidates.some(item => item.g.questions.length > 1);
    // 只有按篇练习才套用“跳过做过的”；点单重练、错题本、写作翻译都不过滤
    let includeDone = !willGroup || config.kind === 'group' || config.kind === 'wrong';
    let units = includeDone ? allUnits : allUnits.filter(u => !isGroupDone(u.g.id));
    if (!units.length) { units = allUnits; includeDone = true; }
    let defaultCount = units.length <= 3 ? 'all' : '3';
    if (config.kind === 'group') defaultCount = 'all';
    state.setup = {
      config,
      candidates,
      allUnits,
      units,
      includeDone,
      count: defaultCount,
      order: (config.kind === 'wrong' || config.kind === 'all' || config.kind === 'quick') ? 'random' : 'seq',
      feedback: 'instant'
    };
    const feedbackBlock = $('#setupFeedbackBlock');
    if (feedbackBlock) feedbackBlock.style.display = willGroup ? 'none' : '';
    state.setup.willGroup = willGroup;
    const doneBlock = $('#setupDone');
    if (doneBlock && doneBlock.parentElement) {
      doneBlock.parentElement.style.display = (willGroup && config.kind !== 'group' && config.kind !== 'wrong') ? '' : 'none';
    }
    const skippedNow = allUnits.length - units.length;
    const skipNote = skippedNow > 0 ? ('；已自动跳过 ' + skippedNow + ' 篇做过的') : '';
    $('#setupTitle').textContent = config.label || '开始练习';
    $('#setupSub').textContent = willGroup
      ? ('共 ' + units.length + ' 篇 · ' + candidates.length + ' 题；每篇的所有小题一起做' + skipNote)
      : ('共 ' + candidates.length + ' 题；本次含写作/翻译，逐题作答，不合并成篇' + skipNote);
    $$('#setupDone button').forEach(b => b.classList.toggle('active', (b.dataset.done === 'all') === !!includeDone));
    $$('#setupCount button').forEach(b => { b.classList.toggle('active', b.dataset.count === defaultCount); });
    $$('#setupOrder button').forEach(b => { b.classList.toggle('active', b.dataset.order === state.setup.order); });
    $$('#setupFeedback button').forEach(b => { b.classList.toggle('active', b.dataset.feedback === 'instant'); });
    renderSetupSummary();
    showModal('setupModal');
  }

  function renderSetupSummary() {
    if (!state.setup) return;
    const s = state.setup;
    const units = s.units || candidateUnits(s.candidates);
    const available = units.length;
    const take = s.count === 'all' ? available : Math.min(Number(s.count), available);
    const questions = units.slice(0, take).reduce((n, u) => n + u.items.length, 0);
    const orderText = s.order === 'random' ? '随机打乱' : '按题库顺序';
    const feedText = s.willGroup ? '每篇提交后看解析' : (s.feedback === 'instant' ? '答完立即看解析' : '交卷后统一看解析');
    $$('#setupCount button').forEach(b => {
      const n = b.dataset.count === 'all' ? available : Number(b.dataset.count);
      b.disabled = n > available;
    });
    $('#setupSummary').innerHTML = '本次将练习 <b>' + take + '</b> 篇（共 ' + questions + ' 题，可用 ' + available + ' 篇） · ' + orderText + ' · ' + feedText +
      '<br><span class="warn">同一篇文章/听力的所有小题会放在一起，不再拆成单题。</span>' +
      ((s.allUnits || []).length > available
        ? '<br>本次已跳过 <b>' + ((s.allUnits || []).length - available) + '</b> 篇做过的；想重练可以在上面选「含做过的」。'
        : '');
    $('#setupStart').disabled = take === 0;
  }

  function refreshSetupUnits() {
    const s = state.setup;
    if (!s || !s.willGroup) return;
    const all = s.allUnits || candidateUnits(s.candidates);
    s.allUnits = all;
    let units = s.includeDone ? all : all.filter(u => !isGroupDone(u.g.id));
    if (!units.length) { units = all; s.includeDone = true; }
    s.units = units;
    if (s.count !== 'all' && Number(s.count) > units.length) s.count = 'all';
    $$('#setupCount button').forEach(b => b.classList.toggle('active', b.dataset.count === s.count));
    $$('#setupDone button').forEach(b => b.classList.toggle('active', (b.dataset.done === 'all') === !!s.includeDone));
    const skipped = all.length - units.length;
    $('#setupSub').textContent = (s.willGroup
      ? ('共 ' + units.length + ' 篇 · ' + s.candidates.length + ' 题；每篇的所有小题一起做')
      : ('共 ' + s.candidates.length + ' 题；本次含写作/翻译，逐题作答，不合并成篇')) +
      (skipped > 0 ? ('；已自动跳过 ' + skipped + ' 篇做过的') : '');
    renderSetupSummary();
  }

  function startSetup() {
    if (!state.setup) return;
    const s = state.setup;
    const allUnits = s.allUnits || candidateUnits(s.candidates);
    let units = s.includeDone ? allUnits : allUnits.filter(u => !isGroupDone(u.g.id));
    if (!units.length) units = allUnits;
    const availableUnits = units.length;
    const takeUnits = s.count === 'all' ? availableUnits : Math.min(Number(s.count), availableUnits);
    let selectedUnits = s.order === 'random' ? shuffle(units) : units.slice();
    selectedUnits = selectedUnits.slice(0, takeUnits);
    const chosen = selectedUnits.flatMap(u => u.items);
    if (!chosen.length) { toast('没有可练习的题目', 'warn'); return; }
    const groupedMode = chosen.every(item => item.q.category === 'listening' || item.q.category === 'reading') &&
      chosen.some(item => item.g.questions.length > 1);
    const config = Object.assign({}, s.config);
    session = {
      ids: chosen.map(i => i.q.id),
      answers: {},
      index: 0,
      startAt: Date.now(),
      elapsed: 0,
      mode: s.feedback,
      config,
      title: config.label || '练习',
      groupedMode,
      listeningGrouped: groupedMode,
      submittedUnits: {},
      finished: false
    };
    state.resultFilter = 'all';
    state.markTarget = null;
    ttsState = { speaking: false, groupId: null };
    destroyHls();
    openTranscripts.clear();
    lastClozeSelect = null;
    clearLive();
    try { speechSynthesis.cancel(); } catch (e) {}
    hideModal('setupModal');
    showView('quiz');
    startTimer();
    window.scrollTo(0, 0);
  }

  function startGroup(groupId) {
    const g = state.bank.groups.find(x => x.id === groupId);
    if (!g || !g.questions.length) { toast('这组没有题目', 'warn'); return; }
    hideModal('groupModal');
    openSetup({
      kind: 'group', ids: g.questions.map(q => q.id), label: g.title,
      category: g.category, subtype: g.subtype, groupId: g.id
    });
  }

  /* ------------------------------------------------------------------ */
  /* 答题计时 / 会话                                                     */
  /* ------------------------------------------------------------------ */
  function currentItem() {
    if (!session || !session.ids.length) return null;
    const id = session.ids[session.index];
    const map = getItemMap();
    return map[id] || null;
  }

  function startTimer() {
    stopTimer();
    let ticks = 0;
    const tick = () => {
      if (!session) return;
      session.elapsed = Date.now() - session.startAt;
      const el = $('#quizTimer');
      if (el) el.textContent = formatClock(session.elapsed);
      ticks++;
      if (ticks % 5 === 0) saveLive();
    };
    tick();
    timerHandle = setInterval(tick, 1000);
  }
  function stopTimer() {
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = null;
  }

  function selectOptionFor(qid, key) {
    const item = getItemMap()[qid];
    if (!item || !isChoice(item)) return;
    const opts = getOptions(item);
    if (!opts.some(o => o.key === key)) return;
    let ans = session.answers[qid];
    if (ans && ans.graded) return;
    if (isCloze(item)) {
      const used = clozeUsage(item);
      if (used[key]) {
        toast('这个词已被第 ' + used[key].number + ' 空使用；先改那一空，或换一个词。', 'warn');
        return;
      }
      if (ans && ans.choice === key) {
        delete session.answers[qid];
        renderQuiz();
        return;
      }
      ans = ans || {};
      ans.choice = key;
      ans.at = Date.now();
      ans.graded = false;
      ans.correct = null;
      session.answers[qid] = ans;
      renderQuiz();
      return;
    }
    if (!ans) ans = {};
    ans.choice = key;
    ans.at = Date.now();
    if (session.groupedMode) {
      ans.graded = false;
      ans.correct = null;
      session.answers[qid] = ans;
      if (item.q.category === 'listening') {
        // 不要整页重绘，否则正在播放的听力会中断；只更新选项状态。
        $$('[data-opt-q="' + qid + '"]').forEach(btn => btn.classList.remove('selected'));
        const chosen = $('[data-opt-q="' + qid + '"][data-opt="' + key + '"]');
        if (chosen) chosen.classList.add('selected');
        refreshGroupQnav();
        return;
      }
      renderQuiz();
      return;
    }
    const hasAnswer = !!item.q.answer;
    if (hasAnswer && session.mode === 'instant') {
      ans.correct = key === item.q.answer;
      ans.graded = true;
    } else {
      ans.graded = false;
      ans.correct = null;
    }
    session.answers[qid] = ans;
    if (session.mode === 'instant' && ans.graded) recordAnswer(item, ans);
    renderQuiz();
    if (window.innerWidth < 860) {
      const stage = $('#questionStage');
      if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function selectOption(key) {
    const item = currentItem();
    if (item) selectOptionFor(item.q.id, key);
  }

  function selfGrade(score) {
    const item = currentItem();
    if (!item) return;
    const qid = item.q.id;
    let ans = session.answers[qid];
    if (!ans) ans = {};
    if (isWriting(item) && !ans.text) {
      toast('先写一点内容，再自评。', 'warn');
      return;
    }
    ans.selfScore = Number(score);
    ans.graded = true;
    ans.correct = Number(score) >= 0.6;
    if (isWriting(item)) ans.submitted = true;
    session.answers[qid] = ans;
    recordAnswer(item, ans);
    renderQuiz();
  }

  function submitWriting() {
    const item = currentItem();
    if (!item) return;
    const qid = item.q.id;
    const textarea = $('[data-writing-input]');
    const text = textarea ? textarea.value : ((session.answers[qid] || {}).text || '');
    if (!text.trim()) { toast('还没有写内容，先写几行再提交。', 'warn'); return; }
    let ans = session.answers[qid] || {};
    ans.text = text;
    ans.submitted = true;
    session.answers[qid] = ans;
    state.drafts[qid] = text;
    saveDrafts();
    renderQuiz();
    setTimeout(() => {
      const ref = $('.reference-box');
      if (ref) ref.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  }

  function nextQuestion() {
    if (!session) return;
    if (session.index < session.ids.length - 1) {
      session.index++;
      renderQuiz();
      window.scrollTo(0, 0);
    } else {
      requestFinish();
    }
  }
  function prevQuestion() {
    if (!session) return;
    if (session.index > 0) {
      session.index--;
      renderQuiz();
      window.scrollTo(0, 0);
    }
  }
  function jumpTo(index) {
    if (!session) return;
    session.index = clamp(index, 0, session.ids.length - 1);
    renderQuiz();
    window.scrollTo(0, 0);
  }

  function listeningUnits() {
    if (!session) return [];
    const map = getItemMap();
    const units = [];
    let current = null;
    session.ids.forEach((id, index) => {
      const item = map[id];
      if (!item) return;
      if (!current || current.g.id !== item.g.id) {
        current = { g: item.g, start: index, ids: [] };
        units.push(current);
      }
      current.ids.push(id);
    });
    return units;
  }

  function currentListeningUnit(units) {
    const list = units || listeningUnits();
    if (!list.length || !session) return null;
    return list.find(u => session.index >= u.start && session.index < u.start + u.ids.length) || list[0];
  }

  function refreshGroupQnav() {
    if (!session) return;
    const units = listeningUnits();
    const unit = currentListeningUnit(units);
    const answered = session.ids.filter(id => {
      const x = session.answers[id];
      return x && (x.choice || x.graded);
    }).length;
    const el = $('#qnavAnswered');
    if (el) el.textContent = answered + ' / ' + session.ids.length;
    if (!unit) return;
    const idx = units.indexOf(unit);
    const btn = $('[data-unit-index="' + idx + '"]');
    if (btn) {
      const allAnswered = unit.ids.every(id => {
        const x = session.answers[id];
        return x && (x.choice || x.graded);
      });
      btn.classList.toggle('done', allAnswered);
    }
  }

  function jumpToUnit(index) {
    if (!session || !session.groupedMode) return;
    const units = listeningUnits();
    if (!units.length) return;
    const unit = units[clamp(index, 0, units.length - 1)];
    stopLocalAudio();
    session.index = unit.start;
    renderQuiz();
    window.scrollTo(0, 0);
  }

  function nextUnit() {
    if (!session) return;
    const units = listeningUnits();
    const unit = currentListeningUnit(units);
    if (!unit) return;
    const idx = units.indexOf(unit);
    if (!session.submittedUnits || !session.submittedUnits[unit.g.id]) {
      submitUnit();
      return;
    }
    if (idx < units.length - 1) {
      jumpToUnit(idx + 1);
    } else {
      requestFinish();
    }
  }

  function prevUnit() {
    if (!session) return;
    const units = listeningUnits();
    const unit = currentListeningUnit(units);
    const idx = units.indexOf(unit);
    if (idx > 0) jumpToUnit(idx - 1);
  }

  /* ------------------------------------------------------------------ */
  /* 答题界面                                                            */
  /* ------------------------------------------------------------------ */
  function currentAnswer(qid) {
    return session.answers[qid] || null;
  }

  function renderQuiz() {
    if (!session) return;
    resetModals();
    const zhBtn = $('#btnZhToggle');
    if (zhBtn) {
      zhBtn.classList.toggle('active', !!state.showZh);
      zhBtn.textContent = state.showZh ? '中文 ✓' : '中文';
    }
    if (session.groupedMode) { renderListeningGroup(); return; }
    const item = currentItem();
    if (!item) return;
    const total = session.ids.length;
    const ans = currentAnswer(item.q.id);
    const top = topForCategory(item.q.category);
    const a = accentFor(item.q.category);
    const badge = $('#quizCategoryBadge');
    badge.textContent = P.categoryName(item.q.category);
    badge.style.background = a.soft;
    badge.style.color = a.accent;
    $('#quizTitle').textContent = session.title;
    $('#quizCounter').textContent = (session.index + 1) + ' / ' + total;
    $('#quizProgressBar').style.width = ((session.index + 1) / total * 100) + '%';
    $('#quizTimer').textContent = formatClock(session.elapsed);

    const answeredCount = session.ids.filter(id => {
      const x = session.answers[id];
      return x && (x.choice || (x.text && x.text.trim()) || x.graded);
    }).length;
    $('#qnavAnswered').textContent = answeredCount + ' / ' + total;

    $('#qnavGrid').innerHTML = session.ids.map((id, idx) => {
      const x = session.answers[id];
      const done = !!(x && (x.choice || (x.text && x.text.trim()) || x.graded));
      const wrong = !!(x && x.graded && !x.correct);
      const noted = !!(state.notes[id] && String(state.notes[id]).trim());
      return '<button class="qnav-btn' + (done ? ' done' : '') + (wrong ? ' wrong' : '') + (noted ? ' has-note' : '') + (idx === session.index ? ' current' : '') +
        '" data-qindex="' + idx + '" title="第 ' + (idx + 1) + ' 题' + (noted ? ' · 有笔记' : '') + '">' + (idx + 1) + '</button>';
    }).join('');

    const isReading = item.g.category === 'reading' && !!item.g.passage;
    const split = isReading;
    const listening = item.g.category === 'listening';
    const writing = isWriting(item);
    const opts = getOptions(item);
    const locked = !!(ans && ans.graded);
    const hasAnswer = !!item.q.answer;

    let passageHtml = '';
    if (split) {
      passageHtml = '<div class="passage-pane"><div class="passage-card" data-passage-card><div class="passage-head"><span>READING PASSAGE</span><b>约 ' +
        estimateWords(item.g.passage) + ' 词</b><span class="passage-tools">' + passageToolsHtml(item.g.id) +
        '<button class="passage-toggle" data-action="toggle-passage" type="button">展开全文</button></span></div>' +
        '<div class="passage-text" data-gid="' + escapeAttr(item.g.id) + '">' + renderPassage(item.g.passage, item.g.id) + '</div></div></div>';
    }

    let audioHtml = '';
    if (listening && (item.g.passage || item.g.audio)) {
      const showTranscript = openTranscripts.has(item.g.id);
      const realHtml = realAudioHtml(item.g, showTranscript);
      if (realHtml) {
        audioHtml = realHtml;
      } else {
      const playing = ttsState.speaking && ttsState.groupId === item.g.id;
      audioHtml = '<div class="listen-box' + (playing ? ' playing' : '') + '">' +
        '<button class="listen-play' + (playing ? ' playing' : '') + '" data-action="tts-play" title="播放听力（本机语音）">' +
            icon(playing ? 'pause' : 'play') + '</button>' +
            '<div class="listen-info" data-action="tts-play" role="button" title="点这里播放"><strong>听力播放 · 本机语音</strong><span>首次播放会先生成音频，请稍候</span></div>' +
            '<div class="listen-wave"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
            '<select class="listen-rate" data-tts-rate title="朗读速度">' +
            [0.75, 0.9, 1, 1.15].map(r => '<option value="' + r + '"' + (Math.abs(state.ttsRate - r) < 0.01 ? ' selected' : '') + '>' + r + '×</option>').join('') +
            '</select>' + ttsChipHtml() +
        '<button class="transcript-toggle" data-action="toggle-transcript">' + (showTranscript ? '隐藏原文' : '查看原文') + '</button></div>' +
        '<audio class="local-tts-audio" controls preload="none" style="display:none"></audio>' +
        (item.g.passage ? transcriptHtml(item.g, showTranscript) : '');
      }
    }

    let questionBody = '';
    if (writing) {
      const text = (ans && ans.text) || state.drafts[item.q.id] || '';
      const submitted = !!(ans && ans.submitted);
      const words = countWords(text);
      const isTranslation = item.q.category === 'translation';
      questionBody = '<div class="q-meta"><span class="num">第 ' + (session.index + 1) + ' 题</span><span class="type">' +
        (isTranslation ? '翻译 · 自评' : '写作 · 自评') + '</span><span class="points">建议 ' + (isTranslation ? '15–20 分钟' : '25–30 分钟') + '</span></div>' +
        '<div class="stem prompt-stem">' + renderPrompt(item.q.stem) + '</div>' +
        '<div class="writing-area"><textarea data-writing-input placeholder="' + (isTranslation ? '在这里写英文译文…' : '在这里写英文作文…') + '"' + (submitted ? ' disabled' : '') + '>' + escapeHtml(text) + '</textarea>' +
        '<div class="writing-tools"><span>' + (isTranslation ? '先抓主干，再调整语序和搭配' : '建议 150–200 词，结构清晰') + '</span><span class="word-count' + (words && (words < 120 || words > 230) && !isTranslation ? ' warn' : '') + '">' + words + ' 词</span></div>' +
        (submitted ? '' : '<button class="btn btn-primary submit-writing" data-action="writing-submit">' + icon('check') + '提交并对照参考</button>') +
        '</div>' +
        (submitted ? renderReference(item, ans) : '<div class="tip-box">提交后会显示参考' + (isTranslation ? '译文' : '范文') + '，并请你自评。本题不计入选择题正确率，但会计入练习记录。</div>');
    } else if (opts.length) {
      const shared = opts !== item.q.options;
      const longOpts = opts.some(o => o.text.length > 55);
      const many = opts.length >= 10;
      const cloze = isCloze(item);
      const used = cloze ? clozeUsage(item) : {};
      const optionHtml = opts.map(o => {
        const selected = ans && ans.choice === o.key;
        const usedInfo = used[o.key];
        let cls = 'option-btn' + (shared ? ' shared-option' : '') + (selected ? ' selected' : '');
        let mark = '';
        let disabled = !!locked;
        if (cloze && usedInfo && !selected) {
          cls += ' used';
          mark = '<span class="opt-mark">已选</span>';
          disabled = true;
        } else if (cloze && selected) {
          mark = '<span class="opt-mark">已选这空</span>';
        } else if (locked && hasAnswer) {
          if (o.key === item.q.answer) { cls += ' correct'; mark = '<span class="opt-mark">正确答案</span>'; }
          else if (selected) { cls += ' wrong'; mark = '<span class="opt-mark" style="color:var(--red)">你的选择</span>'; }
          else { cls += ' dimmed'; }
          cls += ' locked';
        } else if (locked && !hasAnswer && selected) {
          cls += ' selected';
        }
        return '<button class="' + cls + '" data-opt="' + escapeAttr(o.key) + '"' + (disabled ? ' disabled' : '') + '>' +
          '<span class="opt-key">' + escapeHtml(o.key) + '</span><span class="opt-text">' + escapeHtml(o.text) + '</span>' + mark + '</button>';
      }).join('');
      const bankHint = cloze
        ? '<div class="tip-box" style="margin:0 0 12px">每个词只能用一次；选过的词会在其他空变暗。选词填空交卷后统一看答案。</div>'
        : (shared ? '<div class="tip-box" style="margin:0 0 12px">从共享词库/选项中选择一个。' + (many ? '本题选项较多，可先排除明显不符的选项。' : '') + '</div>' : '');
      questionBody = '<div class="q-meta"><span class="num">第 ' + (session.index + 1) + ' 题</span><span class="type">' +
        escapeHtml(P.subtypeName(item.q.subtype)) + ' · ' + (many ? '多选项' : '单选') + '</span><span class="points">' +
        (cloze ? '选词填空 · 交卷后评分' : '点击选项作答') + '</span></div>' +
        '<div class="stem stem-en">' + renderStem(item.q.stem) + zhHint(item.q) + '</div>' + bankHint +
        '<div class="option-list' + (shared ? ' shared' : '') + (many ? ' many' : '') + (longOpts ? ' long' : '') + '">' + optionHtml + '</div>' +
        renderChoiceFeedback(item, ans);
    } else {
      questionBody = '<div class="q-meta"><span class="num">第 ' + (session.index + 1) + ' 题</span><span class="type">' + escapeHtml(P.subtypeName(item.q.subtype)) + '</span></div>' +
        '<div class="stem">' + renderStem(item.q.stem) + '</div>' +
        '<div class="tip-box">这道题没有识别到选项或参考答案。你可以先作答，再根据原文/解析自评。</div>' +
        (ans && ans.graded
          ? '<div class="feedback ' + (ans.correct ? 'good' : 'bad') + '"><div><div class="feedback-head">' + icon(ans.correct ? 'check' : 'x') + '已自评：' + (ans.correct ? '答对' : '答错') + '</div>' +
            (item.q.explanation ? '<div class="feedback-explain">' + renderExplain(item.q.explanation) + '</div>' : '') + selfGradeHtml(item, ans) + '</div></div>'
          : '<div style="margin-top:15px">' + selfGradeHtml(item, ans) + '</div>');
    }

    const strategyHtml = listening ? '<div class="strategy-card"><span>' + icon('headphones') + '听力训练提示</span>' +
      '<div>先看题干圈关键词</div><div>注意 but / however 后的信息</div><div>错题对照原文精听</div></div>' : '';
    $('#questionStage').innerHTML =
      '<div class="question-stage' + (split ? ' split' : '') + '">' + passageHtml +
      '<div class="answer-pane">' + audioHtml + '<div class="question-card">' + questionBody + '</div>' + noteHtml(item.q.id) + strategyHtml +
      '<div class="quiz-footer"><button class="btn btn-light" data-action="prev"' + (session.index === 0 ? ' disabled' : '') + '>' + icon('arrow-right', '') + '上一题</button>' +
      '<span class="helper">键盘 A–O 选择 · ← → 切题</span>' +
      '<button class="btn btn-primary" data-action="next">' + (session.index === session.ids.length - 1 ? '交卷' : '下一题') + icon('arrow-right') + '</button></div>' +
      '</div></div>';
    // 修正“上一题”图标方向
    const prevBtn = $('#questionStage [data-action="prev"]');
    if (prevBtn) { const svg = prevBtn.querySelector('svg'); if (svg) svg.style.transform = 'rotate(180deg)'; }
    wireRealAudio();
  }

  function renderListeningGroup() {
    if (!session) return;
    const units = listeningUnits();
    const unit = currentListeningUnit(units);
    if (!unit) return;
    const unitIndex = units.indexOf(unit);
    const map = getItemMap();
    const items = unit.ids.map(id => map[id]).filter(Boolean);
    const total = session.ids.length;
    const answered = session.ids.filter(id => {
      const x = session.answers[id];
      return x && (x.choice || x.graded);
    }).length;
    const g = unit.g;
    const a = accentFor(g.category);
    const prevAudio = $('.real-audio');
    if (prevAudio && prevAudio.dataset.gid && prevAudio.dataset.gid !== g.id) stopRealAudio();
    const submitted = !!(session.submittedUnits && session.submittedUnits[g.id]);
    const badge = $('#quizCategoryBadge');
    badge.textContent = P.categoryName(g.category);
    badge.style.background = a.soft;
    badge.style.color = a.accent;
    $('#quizTitle').textContent = session.title;
    $('#quizCounter').textContent = '第 ' + (unitIndex + 1) + ' / ' + units.length + ' 篇 · ' + items.length + ' 题';
    $('#quizProgressBar').style.width = ((unitIndex + 1) / units.length * 100) + '%';
    $('#quizTimer').textContent = formatClock(session.elapsed);
    $('#qnavAnswered').textContent = answered + ' / ' + total;

    $('#qnavGrid').innerHTML = units.map((u, i) => {
      const allAnswered = u.ids.every(id => {
        const x = session.answers[id];
        return x && (x.choice || x.graded);
      });
      const anyWrong = u.ids.some(id => {
        const x = session.answers[id];
        return x && x.graded && !x.correct;
      });
      return '<button class="qnav-btn' + (allAnswered ? ' done' : '') + (anyWrong ? ' wrong' : '') +
        (i === unitIndex ? ' current' : '') + '" data-unit-index="' + i + '" title="第 ' + (i + 1) + ' 篇 · ' + u.ids.length + ' 题">' +
        (i + 1) + '</button>';
    }).join('');

    let materialHtml = '';
    if (g.category === 'listening' && (g.audio || g.passage)) {
      const showTranscript = openTranscripts.has(g.id);
      const realHtml = realAudioHtml(g, showTranscript);
      if (realHtml) {
        materialHtml = realHtml;
      } else {
      const playing = ttsState.speaking && ttsState.groupId === g.id;
      materialHtml = '<div class="listen-box' + (playing ? ' playing' : '') + '">' +
          '<button class="listen-play' + (playing ? ' playing' : '') + '" data-action="tts-play" title="播放本篇听力（本机语音）">' +
          icon(playing ? 'pause' : 'play') + '</button>' +
          '<div class="listen-info"><strong>播放本篇听力 · 本机语音</strong><span>首次播放会先生成音频，请稍候</span></div>' +
          '<div class="listen-wave"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
          '<select class="listen-rate" data-tts-rate title="朗读速度">' +
          [0.75, 0.9, 1, 1.15].map(r => '<option value="' + r + '"' + (Math.abs(state.ttsRate - r) < 0.01 ? ' selected' : '') + '>' + r + '×</option>').join('') +
          '</select>' + ttsChipHtml() +
          '<button class="transcript-toggle" data-action="toggle-transcript">' + (showTranscript ? '隐藏原文' : '查看原文') + '</button></div>' +
          '<audio class="local-tts-audio" controls preload="none" style="display:none"></audio>' +
          transcriptHtml(g, showTranscript);
      }
    } else if (g.passage) {
      materialHtml = '<div class="group-passage-card" data-passage-card><div class="passage-head"><span>READING PASSAGE</span><b>约 ' +
        estimateWords(g.passage) + ' 词</b><span class="passage-tools">' + passageToolsHtml(g.id) +
        '<button class="passage-toggle" data-action="toggle-passage" type="button">展开全文</button></span></div>' +
        '<div class="passage-text" data-gid="' + escapeAttr(g.id) + '">' + renderPassage(g.passage, g.id) + '</div></div>';
    }

    const wordBank = (g.subtype === 'banked-cloze' && g.sharedOptions.length)
      ? (function () {
        const usedSet = {};
        items.forEach(it => {
          const a = session.answers[it.q.id];
          if (a && a.choice) usedSet[a.choice] = true;
        });
        return '<div class="group-wordbank"><span class="wb-label">词库 A–O（每个词只用一次，点词自动填入当前空）</span>' +
          g.sharedOptions.map(o => {
            const used = !!usedSet[o.key];
            return '<button class="wb-word' + (used ? ' used' : '') + '" data-wb-key="' + escapeAttr(o.key) + '"' +
              (used ? ' disabled' : '') + ' type="button">' +
              escapeHtml(o.key) + '. ' + escapeHtml(o.text) + '</button>';
          }).join('') + '</div>';
      })()
      : '';

    const questionsHtml = items.map(item => {
      const q = item.q;
      const ans = session.answers[q.id];
      const locked = !!(ans && ans.graded);
      const hasAnswer = !!q.answer;
      const compact = q.subtype === 'banked-cloze' || q.subtype === 'matching';
      let answerHtml = '';
      if (compact) {
        const used = q.subtype === 'banked-cloze' ? clozeUsage(item) : {};
        const opts = getOptions(item);
        answerHtml = '<select class="group-select" data-select-q="' + escapeAttr(q.id) + '"' + (locked ? ' disabled' : '') + '>' +
          '<option value="">请选择</option>' + opts.map(o => {
            const usedByOther = used[o.key] && (!ans || ans.choice !== o.key);
            return '<option value="' + escapeAttr(o.key) + '"' + (ans && ans.choice === o.key ? ' selected' : '') +
              (usedByOther ? ' disabled' : '') + '>' + escapeHtml(o.key) + ') ' + escapeHtml(o.text) +
              (usedByOther ? '（已被其他空选）' : '') + '</option>';
          }).join('') + '</select>';
      } else {
        const opts = getOptions(item);
        answerHtml = '<div class="option-list">' + opts.map(o => {
          const selected = ans && ans.choice === o.key;
          let cls = 'option-btn' + (selected ? ' selected' : '');
          let mark = '';
          if (locked && hasAnswer) {
            if (o.key === q.answer) { cls += ' correct'; mark = '<span class="opt-mark">正确答案</span>'; }
            else if (selected) { cls += ' wrong'; mark = '<span class="opt-mark" style="color:var(--red)">你的选择</span>'; }
            else { cls += ' dimmed'; }
            cls += ' locked';
          }
          return '<button class="' + cls + '" data-opt-q="' + escapeAttr(q.id) + '" data-opt="' + escapeAttr(o.key) + '"' +
            (locked ? ' disabled' : '') + '><span class="opt-key">' + escapeHtml(o.key) + '</span><span class="opt-text">' +
            escapeHtml(o.text) + '</span>' + mark + '</button>';
        }).join('') + '</div>';
      }
      const markCount = (state.marks[g.id] || []).filter(m => m.q === q.id).length;
      return '<div class="group-question"><div class="q-meta"><span class="num">第 ' + q.number + ' 题</span>' +
        '<span class="type">' + escapeHtml(P.subtypeName(q.subtype)) + '</span>' +
        (g.passage ? '<button type="button" class="q-mark-btn' + (state.markTarget === q.id ? ' active' : '') + (markCount ? ' has-marks' : '') +
          '" data-mark-for="' + escapeAttr(q.id) + '" data-mark-gid="' + escapeAttr(g.id) + '" data-mark-num="' + escapeAttr(String(q.number)) +
          '" data-count="' + markCount + '" title="点这里，再在原文点句子/划词，标成这道题的答案来源">' + icon('target') + '定位句</button>' : '') + '</div>' +
        '<div class="stem' + (compact ? '' : ' stem-en') + '">' + renderStem(q.stem) + zhHint(q) + '</div>' +
        answerHtml + renderChoiceFeedback(item, ans) + noteHtml(q.id, true) + '</div>';
    }).join('');

    const footer = submitted
      ? '<button class="btn btn-light" data-action="prev-unit"' + (unitIndex === 0 ? ' disabled' : '') + '>' + icon('arrow-right', '') + '上一篇</button>' +
        '<span class="helper">本篇已提交' + (unitIndex === units.length - 1 ? ' · 可以交卷了' : ' · 继续下一篇') + '</span>' +
        '<button class="btn btn-primary" data-action="' + (unitIndex === units.length - 1 ? 'finish-quiz' : 'next-unit') + '">' +
        (unitIndex === units.length - 1 ? '交卷' : '下一篇') + icon('arrow-right') + '</button>'
      : '<button class="btn btn-light" data-action="prev-unit"' + (unitIndex === 0 ? ' disabled' : '') + '>' + icon('arrow-right', '') + '上一篇</button>' +
        '<span class="helper">同一篇的题已放在一起 · 全部选完后提交</span>' +
        '<button class="btn btn-primary" data-action="submit-unit">' + icon('check') + '提交本篇</button>';

    $('#questionStage').innerHTML =
      '<div class="listening-group-stage">' + materialHtml + wordBank +
      '<div class="group-questions">' + questionsHtml + '</div>' +
      '<div class="quiz-footer">' + footer + '</div></div>';
    const prevBtn = $('#questionStage [data-action="prev-unit"] svg');
    if (prevBtn) prevBtn.style.transform = 'rotate(180deg)';
    wireRealAudio();
    setTimeout(initHlsAudio, 0);
  }

  function destroyHls() {    if (activeHls) {
      try { activeHls.destroy(); } catch (e) {}
      activeHls = null;
    }
  }

  function initHlsAudio() {
    destroyHls();
    const audio = $('audio[data-hls-src]');
    if (!audio) return;
    const src = audio.dataset.hlsSrc;
    if (!src) return;
    const start = Number(audio.dataset.start) || 0;
    const end = Number(audio.dataset.end) || 0;
    if (!window.Hls || !window.Hls.isSupported()) {
      // Safari can play HLS natively; otherwise fall back to the "朗读原文" button.
      audio.src = src;
      return;
    }
    const hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
    activeHls = hls;
    hls.loadSource(src);
    hls.attachMedia(audio);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      try { if (start) audio.currentTime = start; } catch (e) {}
    });
    hls.on(window.Hls.Events.ERROR, (event, data) => {
      if (data && data.fatal) {
        toast('原声音频加载失败，可能是网络或跨域限制；可以点“朗读原文”先用浏览器朗读。', 'warn', 6000);
      }
    });
    audio.addEventListener('loadedmetadata', () => {
      try { if (start && audio.currentTime < start) audio.currentTime = start; } catch (e) {}
    }, { once: true });
    audio.addEventListener('play', () => {
      try {
        if (!audio.currentTime || audio.currentTime < start || (end && audio.currentTime >= end)) audio.currentTime = start;
      } catch (e) {}
    });
    audio.addEventListener('timeupdate', () => {
      if (end && audio.currentTime >= end) audio.pause();
    });
  }

  function submitUnit() {
    if (!session) return;
    const unit = currentListeningUnit();
    if (!unit) return;
    stopLocalAudio();
    const map = getItemMap();
    let missing = 0;
    unit.ids.forEach(id => {
      const ans = session.answers[id];
      if (!ans || !ans.choice) missing++;
    });
    if (missing) { toast('还有 ' + missing + ' 题没选，先全部选完再提交本篇。', 'warn'); return; }
    unit.ids.forEach(id => {
      const item = map[id];
      const ans = session.answers[id];
      if (!item || !ans) return;
      if (item.q.answer) {
        ans.correct = ans.choice === item.q.answer;
        ans.graded = true;
        recordAnswer(item, ans);
      }
    });
    if (!session.submittedUnits) session.submittedUnits = {};
    session.submittedUnits[unit.g.id] = true;
    markGroupDone(unit.g.id);
    const units = listeningUnits();
    const unitIdx = units.indexOf(unit);
    const isLastUnit = units.length <= 1 || unitIdx === units.length - 1;
    if (isLastUnit) {
      // 最后一篇提交后停表：对答案、看原文和错题不再计入做题时间
      session.timeFrozen = true;
      stopTimer();
    }
    renderQuiz();
    toast(isLastUnit && units.length <= 1
      ? '本篇已提交，计时已停。看完原文和错题后，点右下角「交卷」出练习报告'
      : '本篇已提交，答案和解析已显示');
  }

  function renderChoiceFeedback(item, ans) {
    if (!ans || (!ans.choice && !ans.graded)) return '';
    if (isCloze(item) && !ans.graded) {
      const chosen = getOptions(item).find(o => o.key === ans.choice);
      return '<div class="feedback neutral"><div><div class="feedback-head">' +
        icon('check') + '已选 ' + escapeHtml(ans.choice) + (chosen ? '. ' + escapeHtml(chosen.text) : '') +
        '</div><p class="feedback-explain">选词填空提交本篇后统一评分；已选单词会在其他空里变暗，方便排除。</p></div></div>';
    }
    const hasAnswer = !!item.q.answer;
    if (session.groupedMode && !ans.graded) {
      const chosen = getOptions(item).find(o => o.key === ans.choice);
      return '<div class="feedback neutral"><div><div class="feedback-head">' + icon('check') + '已选 ' +
        escapeHtml(ans.choice) + (chosen ? '. ' + escapeHtml(chosen.text) : '') +
        '</div><p class="feedback-explain">提交本篇后统一看答案和解析。现在还可以修改。</p></div></div>';
    }
    if (!ans.graded) {
      if (session.mode === 'exam') {
        return '<div class="feedback neutral">' + icon('clock') + '<div><div class="feedback-head">已选择 ' + escapeHtml(ans.choice || '') + '</div><p class="feedback-explain">交卷后统一查看答案。现在还可以修改选择。</p></div></div>';
      }
      return '<div class="feedback neutral"><div><div class="feedback-head">' + icon('alert') + '题库缺少这道题的标准答案</div>' +
        '<p class="feedback-explain">请对照原文/解析自评，方便统计错题。</p>' + selfGradeHtml(item, ans) + '</div></div>';
    }
    if (!hasAnswer) {
      return '<div class="feedback ' + (ans.correct ? 'good' : 'bad') + '"><div><div class="feedback-head">' +
        icon(ans.correct ? 'check' : 'x') + '已自评：' + (ans.correct ? '答对' : '答错') + '</div>' +
        '<p class="feedback-explain">本题没有标准答案，结果按自评记录。</p>' + selfGradeHtml(item, ans) + '</div></div>';
    }
    const correct = ans.correct;
    const correctOpt = getOptions(item).find(o => o.key === item.q.answer);
    return '<div class="feedback ' + (correct ? 'good' : 'bad') + '"><div><div class="feedback-head">' +
      icon(correct ? 'check' : 'x') + (correct ? '回答正确' : '回答错误') + '</div>' +
      '<p class="feedback-answer">正确答案：<b>' + escapeHtml(item.q.answer) + (correctOpt ? '. ' + escapeHtml(correctOpt.text) : '') + '</b></p>' +
      (item.q.explanation ? '<div class="feedback-explain">' + renderExplain(item.q.explanation) + '</div>' : '') + '</div></div>';
  }

  function selfGradeHtml(item, ans) {
    const chosen = ans && ans.selfScore != null ? Number(ans.selfScore) : null;
    const writing = isWriting(item);
    const options = writing
      ? [[1, '达标'], [0.6, '基本达标'], [0, '待提高']]
      : [[1, '答对了'], [0, '答错了']];
    return '<div class="self-grade"><span>自评：</span>' + options.map(([score, label]) =>
      '<button data-action="self-grade" data-score="' + score + '" class="' + (chosen === score ? 'chosen' : '') + '">' + label + '</button>'
    ).join('') + '</div>';
  }

  function renderReference(item, ans) {
    const isTranslation = item.q.category === 'translation';
    const ref = item.q.answerText || '';
    return '<div class="reference-box"><h4>' + icon('book') + (isTranslation ? '参考译文' : '参考范文') + '</h4>' +
      '<div class="reference-text">' + (ref ? escapeHtml(ref) : '暂无参考' + (isTranslation ? '译文' : '范文') + '，可以对照解析自评。') + '</div>' +
      (item.q.explanation ? '<p class="reference-explain">' + escapeHtml(item.q.explanation) + '</p>' : '') +
      '<div class="self-grade"><span>对照后自评：</span>' +
      [[1, '达标'], [0.6, '基本达标'], [0, '待提高']].map(([score, label]) =>
        '<button data-action="self-grade" data-score="' + score + '" class="' + (ans && Number(ans.selfScore) === score ? 'chosen' : '') + '">' + label + '</button>'
      ).join('') + '</div></div>';
  }

  function zhHint(q) {
    if (!state.showZh || !q || !q.stemZh) return '';
    return '<span class="stem-zh">中文提示：' + escapeHtml(q.stemZh) + '</span>';
  }

  function renderStem(text) {
    return escapeHtml(text).replace(/_{2,}/g, '<span class="inline-blank">______</span>').replace(/\n/g, '<br>');
  }
  function renderPrompt(text) {
    return escapeHtml(text).replace(/\n/g, '<br>');
  }
  function renderExplain(text) {
    return String(text || '').split(/\n{2,}/).map(p => '<p>' + escapeHtml(p).replace(/\n/g, '<br>') + '</p>').join('');
  }
  const HL_COLORS = ['#ffe08a', '#c4e7c9', '#c9dcff', '#f6cbe0', '#e3d2ff', '#ffdcb8'];
  function marksFor(gid, len) {
    const g = state.bank.groups.find(x => x.id === gid);
    const qs = (g && g.questions) || [];
    return ((state.marks && state.marks[gid]) || []).map(m => {
      const s = Math.max(0, Math.min(len, Number(m.s) || 0));
      const e = Math.max(0, Math.min(len, Number(m.e) || 0));
      const qi = m.q ? qs.findIndex(q => q.id === m.q) : -1;
      return { s, e, q: m.q || '', n: m.n || '', color: qi >= 0 ? HL_COLORS[qi % HL_COLORS.length] : '' };
    }).filter(m => m.e > m.s).sort((a, b) => a.s - b.s);
  }
  function escapeRangeHtml(text, start, end, ranges) {
    let out = '';
    let pos = start;
    ranges.forEach(r => {
      const s = Math.max(r.s, pos, start);
      const e = Math.min(r.e, end);
      if (e <= s) return;
      if (s > pos) out += escapeHtml(text.slice(pos, s));
      out += '<mark class="hl" data-hl="1"' +
        (r.n ? ' data-n="' + escapeAttr(String(r.n)) + '"' : '') +
        (r.color ? ' style="--hl:' + escapeAttr(r.color) + '"' : '') + '>' +
        escapeHtml(text.slice(s, e)) + '</mark>';
      pos = e;
    });
    if (pos < end) out += escapeHtml(text.slice(pos, end));
    return out;
  }
  function renderPassage(text, gid) {
    const raw = String(text || '');
    const ranges = gid ? marksFor(gid, raw.length) : [];
    const blocks = [];
    const re = /\n{2,}/g;
    let last = 0, m;
    while ((m = re.exec(raw))) {
      blocks.push({ s: last, e: m.index });
      last = m.index + m[0].length;
    }
    blocks.push({ s: last, e: raw.length });
    return blocks.map(b => {
      let html = escapeRangeHtml(raw, b.s, b.e, ranges);
      html = html.replace(/\((\d{1,2})\)(\s*)(_{2,})/g, (m, n, sp, u) => '<span class="blank">(' + n + ')' + sp + u + '</span>');
      html = html.replace(/^([A-G])([.、])(\s+)/gm, '<span class="para-label">$1$2</span>$3');
      return '<p data-s="' + b.s + '">' + html + '</p>';
    }).join('');
  }

  function passageRaw(gid) {
    const g = state.bank.groups.find(x => x.id === gid);
    return g ? String(g.passage || '') : '';
  }
  function hasMarks(gid) { return !!(state.marks[gid] && state.marks[gid].length); }
  function passageOffset(box, node, offset) {
    if (!node) return null;
    let el = node.nodeType === 3 ? node.parentElement : node;
    if (!el || !box.contains(el)) el = (node.parentElement || box);
    const p = el.closest ? el.closest('p[data-s]') : null;
    if (!p || !box.contains(p)) return null;
    try {
      const r = document.createRange();
      r.setStart(p, 0);
      if (node.nodeType === 1) {
        const child = node.childNodes[Math.min(offset, Math.max(0, node.childNodes.length - 1))];
        if (child) r.setEndBefore(child); else r.setEnd(node, 0);
      } else {
        r.setEnd(node, Math.min(offset, node.textContent.length));
      }
      return Number(p.dataset.s || 0) + r.toString().length;
    } catch (e) { return null; }
  }
  function sentenceRange(raw, idx) {
    const isEnd = ch => /[.!?。！？]/.test(ch);
    let s = Math.max(0, Math.min(raw.length, idx));
    let e = s;
    while (s > 0 && !isEnd(raw[s - 1])) s--;
    while (e < raw.length && !isEnd(raw[e])) e++;
    if (e < raw.length) e++;
    while (s < e && /\s/.test(raw[s])) s++;
    while (e > s && /\s/.test(raw[e - 1])) e--;
    return { s, e };
  }
  function markTargetFor(gid) {
    const g = state.bank.groups.find(x => x.id === gid);
    if (!g || !state.markTarget) return '';
    return (g.questions || []).some(q => q.id === state.markTarget) ? state.markTarget : '';
  }
  function refreshMarkButtons(gid) {
    $$('[data-mark-for]').forEach(b => {
      if (b.dataset.markGid !== gid) return;
      const n = (state.marks[gid] || []).filter(m => m.q === b.dataset.markFor).length;
      b.dataset.count = String(n);
      b.classList.toggle('has-marks', n > 0);
      b.classList.toggle('active', state.markTarget === b.dataset.markFor);
    });
  }
  function refreshPassageBoxes(gid) {
    const g = state.bank.groups.find(x => x.id === gid);
    if (!g) return;
    $$('.passage-text[data-gid]').forEach(box => {
      if (box.dataset.gid !== gid) return;
      const card = box.closest('.passage-card');
      const top = card ? card.scrollTop : 0;
      box.innerHTML = renderPassage(g.passage, gid);
      if (card) card.scrollTop = top;
    });
    $$('[data-action="clear-marks"]').forEach(b => {
      if (b.dataset.gid === gid) b.hidden = !hasMarks(gid);
    });
    const hint = $('.hl-hint[data-gid="' + gid + '"]');
    if (hint) hint.textContent = hasMarks(gid) ? '已标记 ' + state.marks[gid].length + ' 处' : '点句子 / 划词高亮';
    refreshMarkButtons(gid);
  }
  function addMark(gid, s, e, qid) {
    const raw = passageRaw(gid);
    s = clamp(Math.round(s), 0, raw.length);
    e = clamp(Math.round(e), 0, raw.length);
    if (e - s < 2) return;
    const g = state.bank.groups.find(x => x.id === gid);
    const q = qid && g ? (g.questions || []).find(x => x.id === qid) : null;
    const list = (state.marks[gid] = (state.marks[gid] || []).slice());
    const out = [];
    list.forEach(m => {
      if (m.e <= s || m.s >= e) { out.push(m); return; }
      if (m.s < s) out.push(Object.assign({}, m, { e: s }));
      if (m.e > e) out.push(Object.assign({}, m, { s: e }));
    });
    out.push({ s, e, q: q ? q.id : '', n: q ? q.number : '', at: Date.now() });
    out.sort((a, b) => a.s - b.s);
    state.marks[gid] = out;
    saveMarks();
    refreshPassageBoxes(gid);
  }
  function removeMarkAt(gid, pos) {
    const list = state.marks[gid] || [];
    const kept = list.filter(m => !(pos >= m.s && pos <= m.e));
    if (kept.length === list.length) return false;
    state.marks[gid] = kept;
    saveMarks();
    refreshPassageBoxes(gid);
    return true;
  }
  function clearMarks(gid) {
    if (!hasMarks(gid)) return;
    delete state.marks[gid];
    saveMarks();
    refreshPassageBoxes(gid);
    toast('已清除本篇标记');
  }
  function caretOffsetFromPoint(box, x, y) {
    let range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(x, y);
    } else if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      if (p) {
        range = document.createRange();
        range.setStart(p.offsetNode, p.offset);
      }
    }
    if (!range || !box.contains(range.startContainer)) return null;
    return passageOffset(box, range.startContainer, range.startOffset);
  }
  function toggleSentenceMark(gid, pos) {
    if (removeMarkAt(gid, pos)) return;
    const raw = passageRaw(gid);
    const r = sentenceRange(raw, pos);
    if (r.e - r.s < 2) return;
    addMark(gid, r.s, r.e, markTargetFor(gid));
  }
  function selectionOffsets(box, sel) {
    if (!sel || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    if (!box.contains(r.startContainer) || !box.contains(r.endContainer)) return null;
    const s = passageOffset(box, r.startContainer, r.startOffset);
    const e = passageOffset(box, r.endContainer, r.endOffset);
    if (s == null || e == null || e - s < 2) return null;
    return { s, e };
  }
  function hideHlBar() {
    const bar = $('#hlBar');
    if (bar) { bar.hidden = true; bar.removeAttribute('data-gid'); bar.removeAttribute('data-s'); bar.removeAttribute('data-e'); }
  }
  function showHlBar(box, sel, offsets) {
    const bar = $('#hlBar');
    if (!bar || !offsets) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    bar.dataset.gid = box.dataset.gid;
    bar.dataset.s = String(offsets.s);
    bar.dataset.e = String(offsets.e);
    bar.hidden = false;
    const qid = markTargetFor(box.dataset.gid);
    const g = state.bank.groups.find(x => x.id === box.dataset.gid);
    const q = qid && g ? (g.questions || []).find(x => x.id === qid) : null;
    const applyBtn = bar.querySelector('[data-hl-apply]');
    if (applyBtn) applyBtn.textContent = q ? '标为第 ' + q.number + ' 题' : '高亮所选';
    bar.style.top = Math.max(8, rect.top - 44) + 'px';
    bar.style.left = Math.max(8, Math.min(window.innerWidth - 170, rect.left + rect.width / 2 - 70)) + 'px';
  }
  function handlePassagePointer(e) {
    const box = e.target.closest ? e.target.closest('.passage-text[data-gid]') : null;
    if (!box) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      const offs = selectionOffsets(box, sel);
      if (offs) { showHlBar(box, sel, offs); return; }
    }
    if (e.type === 'click') {
      const pos = caretOffsetFromPoint(box, e.clientX, e.clientY);
      if (pos == null) return;
      toggleSentenceMark(box.dataset.gid, pos);
    }
  }
  function passageToolsHtml(gid) {
    const g = state.bank.groups.find(x => x.id === gid);
    const qs = (g && g.questions) || [];
    const target = markTargetFor(gid);
    const options = ['<option value="">通用标记</option>'].concat(qs.map(q =>
      '<option value="' + escapeAttr(q.id) + '"' + (target === q.id ? ' selected' : '') + '>第 ' + escapeHtml(String(q.number)) + ' 题</option>'
    )).join('');
    return '<span class="hl-hint" data-gid="' + escapeAttr(gid) + '">' +
      (hasMarks(gid) ? '已标记 ' + state.marks[gid].length + ' 处' : '点句子 / 划词高亮') + '</span>' +
      '<select class="mark-target" data-mark-target="' + escapeAttr(gid) + '" title="高亮算哪个题的答案来源">' + options + '</select>' +
      '<button class="passage-clear" data-action="clear-marks" data-gid="' + escapeAttr(gid) + '"' + (hasMarks(gid) ? '' : ' hidden') + '>清除标记</button>';
  }
  function noteHtml(qid, compact) {
    const val = state.notes[qid] || '';
    const field = '<textarea class="q-note-input" data-note-input="' + escapeAttr(qid) + '" rows="' + (compact ? 2 : 3) + '" placeholder="写定位句、排除理由、生词或错因…">' + escapeHtml(val) + '</textarea>';
    if (compact) {
      return '<details class="q-note-details"' + (val ? ' open' : '') + '><summary>' + icon('file') + '本题笔记' +
        (val ? '<i class="note-dot"></i>' : '') + '</summary>' + field + '</details>';
    }
    return '<div class="question-card q-note-card"><div class="q-note-head"><span>' + icon('file') + '本题笔记</span><small>自动保存到本机</small></div>' + field + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 语音朗读                                                            */
  /* ------------------------------------------------------------------ */
  function pickEnglishVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const en = voices.filter(v => /^en(-|_)/i.test(v.lang));
    // 优先用本机 Microsoft 语音（Zira/David/Aria），避免 Google 在线语音被网络拦截后“无声”。
    const local = en.find(v => v.localService && /Zira|David|Aria|Jenny|Mark|Samantha|Daniel/i.test(v.name)) ||
      en.find(v => v.localService);
    if (local) return local;
    const preferred = en.find(v => /Microsoft Aria|Microsoft Jenny|Google US English|Samantha|Daniel/i.test(v.name));
    return preferred || en[0] || null;
  }
  /* ---------------- 真题原声听力 ---------------- */
  let realAudioEl = null;
  function realAudioInfo(g) {
    if (!g || !window.CET6_AUDIO) return null;
    const info = window.CET6_AUDIO[g.id];
    return info && info.file ? info : null;
  }
  function transcriptHtml(g, show) {
    if (!g || !g.passage) return '';
    return '<div class="transcript-panel' + (show ? '' : ' hidden') + '">' +
      '<div class="transcript-tools">' + passageToolsHtml(g.id) + '</div>' +
      '<div class="passage-text transcript-text" data-gid="' + escapeAttr(g.id) + '">' + renderPassage(g.passage, g.id) + '</div></div>';
  }
  function realAudioHtml(g, showTranscript) {
    const info = realAudioInfo(g);
    if (!info) return null;
    const shortLabel = String(info.label || '').replace(/^Section [A-C] · /, '');
    return '<div class="listen-box with-audio real-audio-box" data-action="real-play" role="button" title="点整条横条播放 / 暂停">' +
      '<button class="listen-play" data-action="real-play" title="播放本段真题原声">' + icon('play') + '</button>' +
      '<div class="listen-info" data-action="real-play" role="button" title="点这里播放 / 暂停">' +
      '<strong>真题原声 · ' + escapeHtml(shortLabel) + '</strong>' +
      '<span>点击播放 / 暂停 · 可拖动进度、调倍速</span></div>' +
      '<div class="listen-wave"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '<button class="transcript-toggle" data-action="toggle-transcript">' + (showTranscript ? '隐藏原文' : '查看原文') + '</button>' +
      '</div>' +
      '<div class="real-audio-controls"><audio class="real-audio" data-gid="' + escapeAttr(g.id) + '" controls preload="metadata" src="' + escapeAttr(info.file) + '"></audio>' +
      '<select class="listen-rate" data-real-rate title="播放速度">' +
      [0.75, 1, 1.25, 1.5].map(r => '<option value="' + r + '"' + (Math.abs((state.realRate || 1) - r) < 0.01 ? ' selected' : '') + '>' + r + '×</option>').join('') +
      '</select><span class="real-audio-tag">' + escapeHtml(info.set || '') + '</span></div>' +
      (g.passage ? transcriptHtml(g, showTranscript) : '');
  }
  function wireRealAudio() {
    const audio = $('.real-audio');
    if (!audio) { realAudioEl = null; return; }
    realAudioEl = audio;
    const btn = $('.listen-play[data-action="real-play"]');
    const setIcon = on => {
      if (!btn) return;
      btn.classList.toggle('playing', on);
      btn.innerHTML = icon(on ? 'pause' : 'play');
    };
    if (audio.dataset.wired === '1') return;
    audio.dataset.wired = '1';
    audio.addEventListener('play', () => {
      if (ttsState.speaking) stopLocalAudio();
      $$('.real-audio').forEach(a => { if (a !== audio) { try { a.pause(); } catch (e) {} } });
      setIcon(true);
    });
    audio.addEventListener('pause', () => setIcon(false));
    audio.addEventListener('ended', () => setIcon(false));
    audio.addEventListener('error', () => {
      toast('真题音频加载失败。确认 assets/audio 目录还在（它指向 D:\\DoubaoData\\cet6-audio\\clips）。', 'warn', 6000);
    });
    try { audio.playbackRate = state.realRate || 1; } catch (e) {}
    const rate = $('[data-real-rate]');
    if (rate) {
      rate.addEventListener('change', () => {
        const r = Number(rate.value) || 1;
        state.realRate = r;
        if (realAudioEl) { try { realAudioEl.playbackRate = r; } catch (e) {} }
        const s = state.prefs || (state.prefs = {});
        s.realRate = r;
        savePrefs();
      });
    }
  }
  function toggleRealAudio() {
    if (!realAudioEl) return;
    if (realAudioEl.paused) {
      if (ttsState.speaking) stopLocalAudio();
      const p = realAudioEl.play();
      if (p && p.catch) p.catch(() => toast('音频没能播放，点下方播放器上的播放键试试。', 'warn'));
    } else {
      try { realAudioEl.pause(); } catch (e) {}
    }
  }
  function stopRealAudio() {
    $$('.real-audio').forEach(a => { try { a.pause(); a.currentTime = 0; } catch (e) {} });
    realAudioEl = null;
  }

  function playTTS(text) {
    if (!text) { toast('本题没有听力原文，无法朗读。', 'warn'); return; }
    const audio = $('.local-tts-audio');
    const item = currentItem();
    if (ttsState.speaking) {
      if (audio) { try { audio.pause(); audio.currentTime = 0; } catch (e) {} }
      if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (e) {} }
      ttsState.speaking = false;
      ttsState.groupId = null;
      updateTTSDom(false);
      return;
    }
    if (ttsState.localBusy) return;
    ttsState.localBusy = true;
    toast('正在生成本地语音，请稍候…', '', 3000);
    fetch(TTS_SERVER + '/say', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: text
    }).then(res => {
      if (!res.ok) throw new Error('status ' + res.status);
      return res.blob();
    }).then(blob => {
      ttsState.localBusy = false;
      if (!audio) throw new Error('no audio element');
      const url = URL.createObjectURL(blob);
      audio.src = url;
      audio.style.display = 'block';
      audio.onended = () => {
        URL.revokeObjectURL(url);
        ttsState.speaking = false;
        ttsState.groupId = null;
        updateTTSDom(false);
      };
      ttsState.speaking = true;
      ttsState.groupId = item ? item.g.id : null;
      audio.play().then(() => updateTTSDom(true)).catch(() => {
        toast('本地语音已生成，点播放器上的播放键即可收听。', 'warn', 5000);
      });
    }).catch(() => {
      ttsState.localBusy = false;
      ttsReady = false;
      updateTtsChip();
      speakFallback(text, item);
    });
  }

  function speakFallback(text, item) {
    if (!('speechSynthesis' in window)) {
      toast('本机语音服务没有响应，浏览器也不支持朗读。请用桌面快捷方式重新打开程序（它会自动启动语音服务）。', 'warn', 6000);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = state.ttsRate || 0.95;
    utter.pitch = 1;
    const voice = pickEnglishVoice();
    if (voice) utter.voice = voice;
    utter.onstart = () => {
      ttsState.speaking = true;
      ttsState.groupId = item ? item.g.id : null;
      updateTTSDom(true);
    };
    utter.onend = () => { ttsState.speaking = false; ttsState.groupId = null; updateTTSDom(false); };
    utter.onerror = () => { ttsState.speaking = false; ttsState.groupId = null; updateTTSDom(false); };
    ttsState.speaking = true;
    ttsState.groupId = item ? item.g.id : null;
    window.speechSynthesis.speak(utter);
    updateTTSDom(true);
    if (!voice) toast('没有找到英语语音包，将使用系统默认语音。', 'warn');
  }
  function stopLocalAudio() {
    const audio = $('.local-tts-audio');
    if (audio) {
      try { audio.pause(); audio.currentTime = 0; } catch (e) {}
    }
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (e) {} }
    if (ttsState.speaking) {
      ttsState.speaking = false;
      ttsState.groupId = null;
      updateTTSDom(false);
    }
  }

  function updateTTSDom(playing) {
    const box = $('.listen-box');
    if (!box) return;
    box.classList.toggle('playing', playing);
    const btn = box.querySelector('.listen-play');
    if (btn) {
      btn.classList.toggle('playing', playing);
      btn.innerHTML = icon(playing ? 'pause' : 'play');
    }
  }

  function probeTts() {
    const done = ok => {
      ttsReady = ok;
      updateTtsChip();
    };
    if (!window.fetch) { done(false); return; }
    fetch(TTS_SERVER + '/health', { cache: 'no-store' })
      .then(res => done(res.ok))
      .catch(() => done(false));
  }
  function updateTtsChip() {
    $$('.tts-chip').forEach(el => {
      el.classList.toggle('on', ttsReady === true);
      el.classList.toggle('off', ttsReady === false);
      el.textContent = ttsReady === true ? '本机语音就绪' : (ttsReady === false ? '语音未就绪' : '语音检测中');
      el.title = ttsReady === false ? '点击查看怎么启动本机语音服务' : '本机语音服务（电脑端 SAPI）';
    });
  }
  function ttsChipHtml() {
    const cls = ttsReady === true ? 'on' : (ttsReady === false ? 'off' : '');
    const text = ttsReady === true ? '本机语音就绪' : (ttsReady === false ? '语音未就绪' : '语音检测中');
    return '<button class="tts-chip ' + cls + '" data-action="tts-help" type="button" title="本机语音服务（电脑端 SAPI）">' + text + '</button>';
  }
  function ttsHelp() {
    if (ttsReady === false) {
      toast('本机语音服务没有响应：请用桌面「CET-6刷题助手」快捷方式启动（它会自动拉起服务），或在程序目录运行 launch.ps1；也可以先用浏览器朗读顶一下。', 'warn', 8000);
      probeTts();
    } else {
      toast('本机语音已就绪，点听力条任意位置即可播放。', '', 3000);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 交卷 / 结果                                                         */
  /* ------------------------------------------------------------------ */
  function requestFinish() {
    if (!session) return;
    // 所有篇目都已“提交本篇”，交卷不再弹未作答确认，直接出报告
    const submittedIds = {};
    listeningUnits().forEach(u => {
      if (session.submittedUnits && session.submittedUnits[u.g.id]) u.ids.forEach(id => { submittedIds[id] = true; });
    });
    if (session.ids.length && session.ids.every(id => submittedIds[id])) { doFinish(); return; }
    let missing = 0, pending = 0;
    session.ids.forEach(id => {
      const item = getItemMap()[id];
      const ans = session.answers[id];
      if (!item) return;
      if (isWriting(item)) {
        if (!ans || !ans.text || !ans.text.trim()) missing++;
        else if (!ans.graded) pending++;
      } else if (isCloze(item) || session.groupedMode) {
        // 选词填空/按篇模式统一提交后评分，不进入“待自评”
        if (!ans || !ans.choice) missing++;
      } else {
        if (!ans || !ans.choice) missing++;
        else if (session.mode === 'instant' && !ans.graded) pending++;
        else if (!item.q.answer && !ans.graded) pending++;
      }
    });
    if (missing || pending) {
      const parts = [];
      if (missing) parts.push('还有 ' + missing + ' 题未作答');
      if (pending) parts.push('有 ' + pending + ' 题待自评');
      askConfirm('确认交卷', parts.join('，') + '。未作答/未评分将按 0 分计入本次结果。', '仍然交卷', doFinish);
    } else {
      doFinish();
    }
  }

  function doFinish() {
    if (!session) return;
    const map = getItemMap();
    const details = [];
    session.ids.forEach((id, idx) => {
      const item = map[id];
      if (!item) return;
      const ans = session.answers[id] || null;
      const q = item.q;
      const options = getOptions(item).map(o => ({ key: o.key, text: o.text }));
      let score = 0;
      let status = 'unanswered';
      if (ans) {
        if (isWriting(item)) {
          if (ans.graded && ans.selfScore != null) score = Number(ans.selfScore);
          else if (ans.text && ans.text.trim()) status = 'pending';
          if (ans.text && ans.text.trim() && ans.graded) status = score >= 0.9 ? 'correct' : (score > 0 ? 'partial' : 'wrong');
          else if (ans.text && ans.text.trim() && !ans.graded) status = 'pending';
        } else if (ans.choice) {
          if (q.answer) {
            ans.correct = ans.choice === q.answer;
            ans.graded = true;
            score = ans.correct ? 1 : 0;
            status = ans.correct ? 'correct' : 'wrong';
          } else if (ans.graded && ans.selfScore != null) {
            score = Number(ans.selfScore);
            status = score >= 0.9 ? 'correct' : (score > 0 ? 'partial' : 'wrong');
          } else {
            status = 'pending';
          }
        } else if (ans.graded && ans.selfScore != null) {
          score = Number(ans.selfScore);
          status = score >= 0.9 ? 'correct' : (score > 0 ? 'partial' : 'wrong');
        }
        if (ans.graded) recordAnswer(item, ans);
      }
      details.push({
        id, index: idx + 1, number: q.number, stem: q.stem,
        stemZh: q.stemZh || '',
        options,
        optionsZh: q.optionsZh || null,
        answer: q.answer || '', answerText: q.answerText || '', explanation: q.explanation || '',
        category: q.category, subtype: q.subtype, groupTitle: item.g.title,
        passage: (q.category === 'listening' || q.category === 'reading') ? clampText(item.g.passage || '', 3200) : '',
        userChoice: (ans && ans.choice) || '', userText: (ans && ans.text) || '',
        status, score, selfGrade: ans && ans.selfScore != null ? Number(ans.selfScore) : null,
        submitted: !!(ans && ans.submitted)
      });
    });
    markSessionGroups(session.ids, map);
    const total = details.length;
    const scoreSum = details.reduce((s, d) => s + (d.status === 'correct' ? 1 : d.status === 'partial' ? d.score : 0), 0);
    const correctCount = details.filter(d => d.status === 'correct').length;
    const answered = details.filter(d => d.userChoice || (d.userText && d.userText.trim())).length;
    const wrongCount = details.filter(d => d.status === 'wrong' || d.status === 'partial' || d.status === 'pending').length;
    const accuracy = total ? Math.round((scoreSum / total) * 100) : 0;
    const breakdownMap = {};
    details.forEach(d => {
      const key = d.subtype || 'unknown';
      if (!breakdownMap[key]) breakdownMap[key] = { subtype: key, label: P.subtypeName(key), category: d.category, total: 0, score: 0, correct: 0 };
      breakdownMap[key].total++;
      breakdownMap[key].score += d.status === 'correct' ? 1 : (d.status === 'partial' ? d.score : 0);
      if (d.status === 'correct') breakdownMap[key].correct++;
    });
    const breakdown = Object.values(breakdownMap).map(b => Object.assign(b, { rate: b.total ? Math.round((b.score / b.total) * 100) : 0 }));
    breakdown.sort((a, b) => a.rate - b.rate);

    const result = {
      id: 'r_' + Date.now(),
      date: Date.now(),
      title: session.title,
      config: session.config,
      total, answered, correctCount, wrongCount, scoreSum: Math.round(scoreSum * 10) / 10,
      accuracy, elapsed: session.elapsed,
      mode: session.mode,
      details, breakdown
    };

    stopTimer();
    try { speechSynthesis.cancel(); } catch (e) {}
    stopLocalAudio();
    destroyHls();
    ttsState = { speaking: false, groupId: null };
    session.finished = true;
    clearLive();

    const attempt = {
      id: result.id, date: result.date, title: result.title, total, answered,
      correct: correctCount, score: result.scoreSum, accuracy,
      elapsed: result.elapsed, resultId: result.id
    };
    state.progress.attempts.push(attempt);
    if (state.progress.attempts.length > 80) state.progress.attempts = state.progress.attempts.slice(-80);
    state.progress.history = state.progress.history || {};
    const wrongDetails = result.details.filter(d => ['wrong', 'partial', 'pending', 'unanswered'].indexOf(d.status) >= 0);
    state.progress.history[result.id] = Object.assign({}, result, {
      details: wrongDetails.length ? wrongDetails : result.details.slice(0, 8)
    });
    const historyIds = Object.keys(state.progress.history)
      .sort((a, b) => (state.progress.history[b].date || 0) - (state.progress.history[a].date || 0));
    historyIds.slice(12).forEach(id => { delete state.progress.history[id]; });
    state.progress.lastResult = result;
    state.lastResult = result;
    state.result = result;
    state.resultFilter = 'all';
    saveProgress();
    updateNavBadge();
    session = null;
    document.body.classList.remove('quiz-mode');
    showView('result');
    renderResult(result);
  }

  function resultTitle(acc) {
    if (acc >= 85) return '状态很稳，继续保持。';
    if (acc >= 70) return '基础不错，再抠细节。';
    if (acc >= 55) return '有进步空间，重点复盘。';
    return '先把错题吃透，再往前走。';
  }

  function localDiagnosis(result) {
    const out = [];
    if (!result || !result.details || !result.details.length) return ['还没有可分析的练习数据。'];
    const wrong = result.details.filter(d => d.status === 'wrong' || d.status === 'partial' || d.status === 'pending');
    if (!wrong.length) {
      out.push('本次没有错题，正确率 ' + result.accuracy + '%。可以尝试提高速度，或换更高难度的题组。');
    } else {
      const byCat = {};
      wrong.forEach(d => { byCat[d.category] = (byCat[d.category] || 0) + 1; });
      const order = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
      const names = order.map(([c, n]) => P.categoryName(c) + ' ' + n + ' 题').join('、');
      out.push('本次主要失分在：' + names + '。优先复盘这些题，而不是平均用力。');
      const advice = {
        listening: '听力：先读题干划关键词，听时抓转折词、数字和态度词；错题要精听原文，确认是“没听到”还是“同义替换没反应”。',
        reading: '阅读：先定位再比对，警惕绝对化选项和偷换概念；选词填空先判断词性，再看搭配。',
        writing: '写作：先保证结构完整（观点—论据—总结），再替换低级表达；对照范文时重点看连接词和句式变化。',
        translation: '翻译：先拆主干、定时态，再补修饰成分；文化词不会就解释性翻译，不要空着。'
      };
      order.slice(0, 2).forEach(([c]) => { if (advice[c]) out.push(advice[c]); });
    }
    const unanswered = result.details.filter(d => d.status === 'unanswered').length;
    if (unanswered) out.push('有 ' + unanswered + ' 题未作答。考试时遇到卡题要先标记跳过，保证能拿的分不丢。');
    if (result.elapsed > 45 * 60 * 1000) out.push('本次用时较长，建议下次给每篇阅读/听力设一个时间上限，训练节奏。');
    if (result.details.some(d => d.status === 'pending')) out.push('有题目还没有自评。写作/翻译建议对照参考范文，给一个诚实的等级，否则统计会失真。');
    return out.slice(0, 4);
  }

  function renderResult(result) {
    if (!result) return;
    resetModals();
    const acc = result.accuracy;
    const est = Math.min(710, Math.round(290 + acc * 4.2));
    const a = result.accuracy >= 70 ? '#e0b166' : '#d98a72';
    const diag = localDiagnosis(result);
    const breakdownHtml = result.breakdown.map(b => {
      const c = accentFor(b.category);
      return '<div class="breakdown-row"><div>' + escapeHtml(b.label) + '</div><div class="bar"><span style="width:' + b.rate + '%;background:' + c.accent + '"></span></div>' +
        '<div class="score"><b>' + b.rate + '%</b> · ' + b.total + ' 题</div></div>';
    }).join('') || '<p class="page-sub">本次没有分题型数据。</p>';

    $('#resultContent').innerHTML =
      '<div class="result-hero"><div class="score-ring" style="--score:' + acc + '"><div class="score-ring-inner"><strong>' + acc + '%</strong><span>正确率</span></div></div>' +
      '<div class="result-copy"><span class="section-kicker" style="color:#d8b06a">PRACTICE REPORT</span><h1>' + resultTitle(acc) + '</h1>' +
      '<p>' + escapeHtml(result.title) + ' · ' + formatDate(result.date) + '。本次共 ' + result.total + ' 题，作答 ' + result.answered + ' 题，' +
      '其中完全正确 ' + result.correctCount + ' 题，待巩固 ' + result.wrongCount + ' 题。</p>' +
      '<div class="result-est">按正确率线性粗算约 <b>' + est + ' / 710</b>（0% 按保底 290 计，仅参考，非官方换算）</div>' +
      '<div class="result-metrics"><div class="result-metric"><strong>' + result.correctCount + ' / ' + result.total + '</strong><span>完全正确</span></div>' +
      '<div class="result-metric"><strong>' + formatDuration(result.elapsed) + '</strong><span>本次用时</span></div>' +
      '<div class="result-metric"><strong>' + (result.total - result.answered) + '</strong><span>未作答</span></div>' +
      '<div class="result-metric"><strong>' + result.wrongCount + '</strong><span>错题 / 待自评</span></div></div>' +
      '<div class="result-actions"><button class="btn btn-primary" data-action="retry-result">' + icon('refresh') + '再练一次</button>' +
      '<button class="btn btn-light" data-action="review-wrong-result">' + icon('target') + '重练本次错题</button>' +
      '<button class="btn btn-light" data-action="home">返回首页</button></div></div></div>' +
      '<div class="result-grid"><div class="result-panel"><h2>题型表现</h2><p class="panel-sub">正确率越低越靠前，方便找到短板</p><div class="breakdown-list">' + breakdownHtml + '</div></div>' +
      '<div class="ai-result-card"><div class="ai-orb">' + icon('sparkles') + '</div><h2>让 AI 帮你分析错题</h2>' +
      '<p>把本次错题、你的选择、正确答案和解析整理成提示词，打开 DeepSeek 免费网页版时自动填入输入框，按 Enter 即可得到错因归类、知识点和同类练习。</p>' +
      '<button class="btn btn-primary" data-action="open-analysis">' + icon('external') + '生成 AI 错题分析</button>' +
      '<div class="local-diagnosis"><h4>本地快速诊断</h4><ul>' + diag.map(x => '<li>' + escapeHtml(x) + '</li>').join('') + '</ul></div></div></div>' +
      '<div class="review-section"><div class="review-head"><div><h2>逐题复盘</h2><p>点击任意题目展开选项、答案和解析</p></div>' +
      '<div class="review-filters" id="reviewFilters">' +
      [['all', '全部'], ['wrong', '错题'], ['unanswered', '未作答']].map(([k, label]) =>
        '<button class="chip' + (state.resultFilter === k ? ' active' : '') + '" data-result-filter="' + k + '">' + label + '</button>').join('') +
      '</div></div><div class="review-list" id="reviewList"></div></div>';
    renderReviewList(result);
  }

  function renderReviewList(result) {
    if (!result) result = state.result;
    if (!result) return;
    $$('#reviewFilters .chip').forEach(c => c.classList.toggle('active', c.dataset.resultFilter === state.resultFilter));
    let details = result.details;
    if (state.resultFilter === 'wrong') details = details.filter(d => d.status !== 'correct' && d.status !== 'unanswered');
    if (state.resultFilter === 'unanswered') details = details.filter(d => d.status === 'unanswered');
    if (!details.length) {
      $('#reviewList').innerHTML = '<div class="empty-state" style="padding:35px 20px"><div class="empty-icon">' + icon('check') + '</div><h3>这个筛选下没有题目</h3><p>换个筛选条件看看。</p></div>';
      return;
    }
    $('#reviewList').innerHTML = details.map(d => {
      const statusClass = d.status === 'correct' ? 'ok' : (d.status === 'unanswered' ? 'skip' : 'no');
      const statusIcon = d.status === 'correct' ? 'check' : (d.status === 'unanswered' ? 'clock' : 'x');
      const userText = d.userChoice ? (d.userChoice + (d.options.find(o => o.key === d.userChoice) ? '. ' + d.options.find(o => o.key === d.userChoice).text : '')) : (d.userText ? '已写 ' + countWords(d.userText) + ' 词' : '—');
      const correctText = d.answer ? (d.answer + (d.options.find(o => o.key === d.answer) ? '. ' + d.options.find(o => o.key === d.answer).text : '')) : (d.answerText ? '参考范文/译文' : '无标准答案');
      const opts = d.options.map(o => {
        let cls = 'review-option';
        if (o.key === d.answer) cls += ' correct';
        else if (d.userChoice === o.key) cls += ' chosen-wrong';
        return '<div class="' + cls + '">' + escapeHtml(o.key) + '. ' + escapeHtml(o.text) + (o.key === d.answer ? ' ✓' : (d.userChoice === o.key ? ' ← 你的选择' : '')) + '</div>';
      }).join('');
      return '<div class="review-item"><div class="review-item-head" data-review-toggle>' +
        '<span class="review-status ' + statusClass + '">' + icon(statusIcon) + '</span>' +
        '<div class="review-item-main"><h3>第 ' + (d.number || d.index) + ' 题 · ' + escapeHtml(clampText(d.stem, 120)) + '</h3>' +
        '<div class="review-item-sub"><span>' + escapeHtml(P.categoryName(d.category)) + ' · ' + escapeHtml(P.subtypeName(d.subtype)) + '</span>' +
        '<span>你的答案 <b class="' + (d.status === 'correct' ? 'good' : 'bad') + '">' + escapeHtml(userText) + '</b></span>' +
        '<span>正确答案 <b class="good">' + escapeHtml(correctText) + '</b></span>' +
        '<span>' + STATUS_TEXT[d.status] + '</span></div></div><span class="review-expand">展开</span></div>' +
        '<div class="review-item-body">' + (opts ? '<div class="review-options">' + opts + '</div>' : '') +
        (d.userText ? '<div class="review-writing"><b>我的作答：</b><br>' + escapeHtml(d.userText) + '</div>' : '') +
        (d.answerText ? '<div class="review-ref"><b>参考：</b><br>' + escapeHtml(d.answerText) + '</div>' : '') +
        (d.explanation ? '<div class="review-explanation">' + escapeHtml(d.explanation) + '</div>' : '') +
        (state.notes[d.id] ? '<div class="review-note"><b>我的笔记：</b><br>' + escapeHtml(state.notes[d.id]) + '</div>' : '') +
        '</div></div>';
    }).join('');
  }

  function retryResult() {
    if (!state.result && !state.lastResult) return;
    const result = state.result || state.lastResult;
    const config = Object.assign({}, result.config || { kind: 'all', label: result.title });
    openSetup(config);
  }

  function retryWrongResult() {
    const result = state.result || state.lastResult;
    if (!result) return;
    const ids = result.details.filter(d => d.status === 'wrong' || d.status === 'partial' || d.status === 'pending').map(d => d.id);
    if (!ids.length) { toast('本次没有需要重练的错题，做得不错。'); return; }
    openSetup({ kind: 'wrong', ids, label: '本次错题重练' });
  }

  /* ------------------------------------------------------------------ */
  /* AI 错题分析                                                         */
  /* ------------------------------------------------------------------ */
  function buildWrongBookResult(rows) {
    const details = rows.map(({ item, rec }, idx) => ({
      id: item.q.id,
      index: idx + 1,
      number: item.q.number,
      stem: item.q.stem,
      options: getOptions(item).map(o => ({ key: o.key, text: o.text })),
      answer: item.q.answer || '',
      answerText: item.q.answerText || '',
      explanation: item.q.explanation || '',
      category: item.q.category,
      subtype: item.q.subtype,
      groupTitle: item.g.title,
      passage: (item.q.category === 'listening' || item.q.category === 'reading') ? clampText(item.g.passage || '', 900) : '',
      userChoice: rec.lastChoice || '',
      userText: '',
      status: 'wrong',
      score: 0,
      selfGrade: null,
      submitted: false
    }));
    const breakdownMap = {};
    details.forEach(d => {
      const key = d.subtype || 'unknown';
      if (!breakdownMap[key]) breakdownMap[key] = { subtype: key, label: P.subtypeName(key), category: d.category, total: 0, score: 0, correct: 0, rate: 0 };
      breakdownMap[key].total++;
    });
    return {
      id: 'wrongbook_' + Date.now(),
      date: Date.now(),
      title: '错题本 · ' + details.length + ' 道待巩固',
      config: { kind: 'wrong', ids: details.map(d => d.id), label: '错题本重练' },
      total: details.length,
      answered: details.filter(d => d.userChoice).length,
      correctCount: 0,
      wrongCount: details.length,
      scoreSum: 0,
      accuracy: 0,
      elapsed: 0,
      mode: 'review',
      isWrongBook: true,
      details,
      breakdown: Object.values(breakdownMap)
    };
  }

  function buildAnalysisPrompt(result) {
    if (!result || !result.details) return '';
    const targets = result.details.filter(d => ['wrong', 'partial', 'pending', 'unanswered'].indexOf(d.status) >= 0);
    const selected = (targets.length ? targets : result.details.slice(0, 8)).slice(0, 12);
    const breakdown = result.breakdown.map(b => b.label + ' ' + b.rate + '%（' + b.total + ' 题）').join('；');
    const lines = [];
    lines.push('你是一位资深的大学英语六级（CET-6）辅导老师。请根据我这次练习的数据，用中文做一次具体、可执行的错题分析。');
    lines.push('');
    lines.push('【练习概况】');
    lines.push('- 练习名称：' + result.title);
    lines.push('- 完成时间：' + formatDate(result.date));
    if (result.isWrongBook) {
      lines.push('- 范围：错题本中 ' + result.total + ' 道待巩固题目（按最近一次错误记录整理）。');
      lines.push('- 说明：这不是一次完整模考，而是累积错题的集中诊断，请重点找共性错因。');
    } else {
      lines.push('- 结果：共 ' + result.total + ' 题，作答 ' + result.answered + ' 题，完全正确 ' + result.correctCount + ' 题，正确率 ' + result.accuracy + '%。');
      lines.push('- 用时：' + formatDuration(result.elapsed));
      lines.push('- 题型表现：' + (breakdown || '无分题型数据'));
      lines.push('- 写作/翻译为对照参考后自评（达标=1，基本达标=0.6，待提高=0）。');
    }
    lines.push('');
    lines.push('【原文/听力材料】');
    const groupedPassages = new Map();
    selected.forEach(d => {
      if (d.passage && !groupedPassages.has(d.groupTitle)) groupedPassages.set(d.groupTitle, d.passage);
    });
    if (!groupedPassages.size) lines.push('（题库没有保存这篇文章的原文。）');
    groupedPassages.forEach((passage, title) => {
      lines.push('');
      lines.push('《' + title + '》');
      lines.push(passage);
    });
    lines.push('');
    lines.push('【需要重点分析的题目】');
    if (!selected.length) lines.push('本次没有错题。');
    selected.forEach((d, i) => {
      lines.push('');
      lines.push((i + 1) + '. [' + P.categoryName(d.category) + ' · ' + P.subtypeName(d.subtype) + '] 第 ' + (d.number || d.index) + ' 题');
      lines.push('题干：' + d.stem);
      if (d.stemZh) lines.push('题干翻译：' + d.stemZh);
      if (d.options && d.options.length) {
        lines.push('选项：' + d.options.map(o => o.key + '. ' + o.text).join(' | '));
        if (d.optionsZh) {
          const trans = d.options.map(o => o.key + '. ' + (d.optionsZh[o.key] || '')).filter(x => !x.endsWith('. '));
          if (trans.length) lines.push('选项翻译：' + trans.join(' | '));
        }
      }
      lines.push('我的答案：' + (d.userChoice || (d.userText ? '（见下方作文/译文）' : '未作答')));
      if (d.userChoice) {
        const uo = d.options.find(o => o.key === d.userChoice);
        if (uo) lines.push('我的选项内容：' + uo.text);
      }
      lines.push('正确答案：' + (d.answer || (d.answerText ? '参考范文/译文' : '题库未提供标准答案')));
      if (d.answer) {
        const co = d.options.find(o => o.key === d.answer);
        if (co) lines.push('正确选项内容：' + co.text);
      }
      lines.push('系统判定：' + STATUS_TEXT[d.status] + (d.status === 'pending' ? '（尚未自评）' : ''));
      if (d.explanation) lines.push('题库解析：' + d.explanation);
      if (d.userText) lines.push('我的作文/译文：\n' + d.userText);
      if (d.answerText) lines.push('参考范文/译文：\n' + d.answerText);
    });
    if (targets.length > selected.length) {
      lines.push('');
      lines.push('（错题较多，以上只列出了前 ' + selected.length + ' 道；其余错题请在总体建议中一并考虑。）');
    }
    lines.push('');
    lines.push('【请按以下结构回答】');
    lines.push('1. 总体诊断：用 3–5 句话说明我的主要失分点，不要只重复分数。');
    lines.push('2. 逐题分析：每道题说明我为什么错、正确答案的依据、涉及的词汇/语法/解题技巧，以及下次如何避免。');
    lines.push('3. 能力短板：归纳 2–3 个最需要补强的能力点，按优先级排序。');
    lines.push('4. 7 天训练计划：每天给出 20–40 分钟可执行的任务。');
    lines.push('5. 同类练习：为每个主要短板出 2 道难度接近的练习题，附答案和简短解析。');
    lines.push('');
    lines.push('【要求】');
    lines.push('- 用中文回答；英文例词、例句保留英文。');
    lines.push('- 不要泛泛而谈，要引用我提供的题干、选项或原文。');
    lines.push('- 如果发现题库答案或我的自评可能有误，请直接指出并解释。');
    lines.push('- 不要编造我没有提供的题目信息。');
    let prompt = lines.join('\n');
    if (prompt.length > 15000) {
      prompt = prompt.slice(0, 14800) + '\n\n（内容较长，已截断；请基于以上信息分析。）';
    }
    return prompt;
  }

  function buildShortPrompt(result) {
    if (!result || !result.details) return '';
    const wrong = result.details.filter(d => ['wrong', 'partial', 'pending', 'unanswered'].indexOf(d.status) >= 0);
    const picked = (wrong.length ? wrong : result.details).slice(0, 8);
    const lines = [];
    lines.push('你是CET-6辅导老师。请用中文分析这次练习，重点讲错因、知识点和下次怎么避免。');
    lines.push('练习：' + result.title + '；共' + result.total + '题，正确率' + result.accuracy + '%。');
    lines.push('错题：');
    picked.forEach((d, i) => {
      const stem = String(d.stem || '').replace(/\s+/g, ' ').slice(0, 85);
      const mine = d.userChoice || (d.userText ? '已写作文/译文' : '未作答');
      const right = d.answer || (d.answerText ? '参考范文/译文' : '无标准答案');
      lines.push((i + 1) + '. [' + P.subtypeName(d.subtype) + '] ' + stem + ' 我选:' + mine + ' 正确:' + right);
    });
    lines.push('请按：1) 总体失分点；2) 每题一句错因；3) 3条可执行建议；4) 2道同类练习。');
    let text = lines.join('\n');
    if (encodeURIComponent(text).length > 5600) {
      text = text.slice(0, 1200) + '\n（内容已压缩，请按现有信息分析。）';
    }
    return text;
  }

  function openShortPrompt() {
    const target = state.analysisTarget || state.result || state.lastResult;
    if (!target) { toast('先完成一次练习再生成分析。', 'warn'); return; }
    const short = buildShortPrompt(target);
    const url = 'https://chat.deepseek.com/?q=' + encodeURIComponent(short);
    if (url.length > 7000) { toast('短提示词仍然过长，请用复制粘贴方式。', 'warn'); return; }
    window.open(url, '_blank');
    toast('已用短提示词打开 DeepSeek；完整提示词仍可用“只复制”备用。', '', 5000);
  }

  function openAnalysis(result) {
    const target = result || state.result || state.lastResult;
    if (!target || !target.details) {
      toast('先完成一次练习并交卷，才能生成错题分析。', 'warn');
      return;
    }
    state.analysisTarget = target;
    const prompt = buildAnalysisPrompt(target);
    const ta = $('#analysisPrompt');
    ta.value = prompt;
    $('#promptLength').textContent = prompt.length + ' 字';
    showModal('analysisModal');
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    return fallbackCopy(text);
  }

  async function copyAndOpen() {
    const text = $('#analysisPrompt').value;
    if (!text) { toast('提示词为空', 'warn'); return; }
    // DeepSeek 网页版支持 ?q= 预填：打开后提示词会直接出现在输入框中。
    // 同时复制一份作为兜底，登录/预填失败时可以 Ctrl+V。
    const encoded = encodeURIComponent(text);
    const canPrefill = encoded.length <= 6000;
    const target = canPrefill
      ? 'https://chat.deepseek.com/?q=' + encoded
      : 'https://chat.deepseek.com/';
    const syncOK = fallbackCopy(text);
    const win = window.open(target, '_blank');
    let ok = syncOK;
    if (!syncOK) ok = await copyText(text);
    if (win && canPrefill) {
      toast('已打开 DeepSeek，提示词会自动填入输入框；登录后按 Enter 发送即可。', '', 5200);
    } else if (win) {
      toast('提示词太长，免费网页版 URL 放不下（会 414）；已复制，打开后按 Ctrl+V 粘贴，或改用“短提示词直达”。', 'warn', 7000);
    } else {
      toast('浏览器拦截了新窗口。请允许弹窗，或手动打开 chat.deepseek.com。', 'warn', 6000);
    }
    if (!ok) toast('复制也失败了，可在弹窗中手动全选复制。', 'warn');
  }

  /* ------------------------------------------------------------------ */
  /* 导入                                                                */
  /* ------------------------------------------------------------------ */
  function openImport() {
    state.importDraft = null;
    $('#importInput').value = '';
    $('#importPreview').innerHTML = '<div class="empty-preview"><div class="empty-illustration">' + icon('file') + '<span>解析结果会显示在这里</span></div><p>识别后可以检查分类和题数，再决定是否导入。</p></div>';
    showModal('importModal');
  }

  function renderImportPreview() {
    const draft = state.importDraft;
    const pane = $('#importPreview');
    if (!draft) {
      pane.innerHTML = '<div class="empty-preview"><div class="empty-illustration">' + icon('file') + '<span>解析结果会显示在这里</span></div><p>识别后可以检查分类和题数，再决定是否导入。</p></div>';
      return;
    }
    const groups = draft.groups || [];
    if (!groups.length) {
      pane.innerHTML = '<div class="import-warnings"><strong>没有识别出题目。</strong><ul>' +
        (draft.warnings || ['请检查格式']).slice(0, 8).map(w => '<li>' + escapeHtml(w) + '</li>').join('') +
        '</ul></div>';
      return;
    }
    const byCat = {};
    groups.forEach(g => { byCat[g.category] = (byCat[g.category] || 0) + g.questions.length; });
    const catText = Object.keys(byCat).map(c => P.categoryName(c) + ' ' + byCat[c] + ' 题').join(' · ');
    const warnings = (draft.warnings || []).slice(0, 8);
    const groupHtml = groups.map((g, i) => {
      const missing = groupHasMissingAnswers(g);
      const catOptions = Object.values(P.CATEGORIES).map(c =>
        '<option value="' + c.id + '"' + (g.category === c.id ? ' selected' : '') + '>' + escapeHtml(c.name) + '</option>').join('');
      const subOptions = Object.values(P.SUBTYPES).filter(s => s.category === g.category).map(s =>
        '<option value="' + s.id + '"' + (g.subtype === s.id ? ' selected' : '') + '>' + escapeHtml(s.name) + '</option>').join('');
      return '<div class="import-group" data-index="' + i + '"><div class="import-group-head">' +
        '<span class="badge" style="--accent:' + accentFor(g.category).accent + ';--soft:' + accentFor(g.category).soft + '">' + escapeHtml(P.categoryName(g.category)) + '</span>' +
        '<input class="import-group-title" value="' + escapeAttr(g.title) + '" aria-label="题组标题">' +
        '<select data-import-category aria-label="分类">' + catOptions + '</select>' +
        '<select data-import-subtype aria-label="细分题型">' + subOptions + '</select></div>' +
        '<div class="import-group-meta">' + g.questions.length + ' 题' + (missing ? ' · <span class="warn">有题目缺少答案，练习时可自评</span>' : ' · 答案已识别') + '</div>' +
        '<div class="import-group-stems">' + escapeHtml(clampText(g.questions[0] ? g.questions[0].stem : '', 110)) + '</div></div>';
    }).join('');
    pane.innerHTML = '<div class="import-summary"><strong>识别结果</strong><span class="badge neutral">' + groups.length + ' 个题组</span>' +
      '<span class="badge neutral">' + groups.reduce((n, g) => n + g.questions.length, 0) + ' 题</span></div>' +
      '<div class="import-group-meta" style="margin:-4px 0 10px">' + escapeHtml(catText) + '</div>' +
      (warnings.length ? '<div class="import-warnings"><strong>需要注意</strong><ul>' + warnings.map(w => '<li>' + escapeHtml(w) + '</li>').join('') + '</ul></div>' : '') +
      '<div class="import-groups">' + groupHtml + '</div>' +
      '<div class="import-footer"><label class="check"><input type="checkbox" id="skipDuplicates" checked>跳过已存在的重复题目</label>' +
      '<div class="actions"><button class="btn btn-light btn-xs" data-close="importModal">取消</button>' +
      '<button class="btn btn-primary btn-sm" data-import-confirm>导入到题库</button></div></div>';
  }

  function syncImportDraft() {
    if (!state.importDraft) return;
    $$('#importPreview .import-group').forEach(card => {
      const i = Number(card.dataset.index);
      const g = state.importDraft.groups[i];
      if (!g) return;
      const title = card.querySelector('.import-group-title');
      const cat = card.querySelector('[data-import-category]');
      const sub = card.querySelector('[data-import-subtype]');
      if (title) g.title = title.value.trim() || g.title;
      if (cat) g.category = cat.value;
      if (sub) g.subtype = sub.value;
    });
  }

  function parseImport() {
    const text = $('#importInput').value.trim();
    if (!text) { toast('先把试卷内容粘贴进来，或选择一个文件。', 'warn'); return; }
    const result = P.parseAny(text, { name: '我的题库', source: 'import' });
    state.importDraft = { groups: result.groups || [], warnings: result.warnings || [], sourceType: result.sourceType };
    if (!state.importDraft.groups.length) {
      renderImportPreview();
      toast('没有识别出题目，请查看右侧提示。', 'warn');
      return;
    }
    renderImportPreview();
  }

  function questionSignature(q) {
    return String(q.stem || '').replace(/\s+/g, ' ').trim().toLowerCase() + '||' +
      (q.options || []).map(o => o.key + o.text).join('|');
  }

  function doImport() {
    if (!state.importDraft) return;
    syncImportDraft();
    const skipDup = $('#skipDuplicates') ? $('#skipDuplicates').checked : true;
    const existingQ = new Set();
    const existingQIds = new Set();
    const existingGIds = new Set();
    state.bank.groups.forEach(g => {
      existingGIds.add(g.id);
      g.questions.forEach(q => { existingQ.add(questionSignature(q)); existingQIds.add(q.id); });
    });
    let addedGroups = 0, addedQuestions = 0, skipped = 0;
    const newGroups = [];
    state.importDraft.groups.forEach(g => {
      if (!g.questions || !g.questions.length) return;
      const cloned = JSON.parse(JSON.stringify(g));
      if (!P.CATEGORIES[cloned.category]) cloned.category = 'reading';
      if (!P.SUBTYPES[cloned.subtype] || P.SUBTYPES[cloned.subtype].category !== cloned.category) {
        cloned.subtype = Object.values(P.SUBTYPES).find(s => s.category === cloned.category).id;
      }
      cloned.source = 'import';
      cloned.title = cloned.title || P.subtypeName(cloned.subtype);
      cloned.questions.forEach(q => { q.category = cloned.category; q.subtype = cloned.subtype; });
      const filtered = cloned.questions.filter(q => {
        if (skipDup && existingQ.has(questionSignature(q))) { skipped++; return false; }
        return true;
      });
      if (!filtered.length) return;
      cloned.questions = filtered;
      if (!cloned.id || existingGIds.has(cloned.id)) {
        cloned.id = P.makeQuestionId(cloned.title + '|' + Date.now() + '|' + Math.random());
      }
      cloned.questions.forEach((q, idx) => {
        q.number = q.number || idx + 1;
        if (!q.id || existingQIds.has(q.id)) {
          q.id = P.makeQuestionId([cloned.category, q.number, q.stem, (q.options || []).map(o => o.key + o.text).join('|'), Math.random()].join('||'));
        }
        existingQIds.add(q.id);
        existingQ.add(questionSignature(q));
      });
      newGroups.push(cloned);
      addedGroups++;
      addedQuestions += cloned.questions.length;
    });
    if (!newGroups.length) {
      hideModal('importModal');
      toast('没有新增题目（可能全部与现有题库重复）。', 'warn');
      return;
    }
    state.bank.groups = state.bank.groups.concat(newGroups);
    state.bank.meta = Object.assign({}, state.bank.meta, { name: '我的题库', updatedAt: Date.now() });
    saveBank();
    state.importDraft = null;
    hideModal('importModal');
    showView('bank');
    renderBank();
    renderHome();
    toast('已导入 ' + addedQuestions + ' 题（' + addedGroups + ' 个题组）' + (skipped ? '，跳过重复 ' + skipped + ' 题' : '') + '。');
  }

  /* ------------------------------------------------------------------ */
  /* 练习记录写入                                                        */
  /* ------------------------------------------------------------------ */
  function recordAnswer(item, ans) {
    if (!item || !ans || !ans.graded || ans.recorded) return;
    const qid = item.q.id;
    const p = state.progress.items[qid] || { seen: 0, correct: 0, wrong: 0, score: 0, firstAt: Date.now() };
    const weight = ans.selfScore != null ? Number(ans.selfScore) : (ans.correct ? 1 : 0);
    p.seen = (p.seen || 0) + 1;
    p.correct = (p.correct || 0) + (weight >= 0.6 ? 1 : 0);
    p.wrong = (p.wrong || 0) + (weight < 0.6 ? 1 : 0);
    p.score = (p.score || 0) + weight;
    p.lastAt = Date.now();
    p.lastCorrect = weight >= 0.6;
    state.progress.items[qid] = p;

    const key = todayKey();
    const d = state.progress.daily[key] || { answered: 0, correct: 0, score: 0 };
    d.answered = (d.answered || 0) + 1;
    d.correct = (d.correct || 0) + (weight >= 0.6 ? 1 : 0);
    d.score = (d.score || 0) + weight;
    state.progress.daily[key] = d;

    const w = state.progress.wrong[qid];
    if (weight < 0.6) {
      state.progress.wrong[qid] = {
        count: (w && w.count ? w.count : 0) + 1,
        lastAt: Date.now(),
        lastChoice: ans.choice || '',
        streak: 0
      };
    } else if (w) {
      w.streak = (w.streak || 0) + 1;
      w.lastCorrectAt = Date.now();
      state.progress.wrong[qid] = w;
    }
    ans.recorded = true;
    saveProgress();
    updateNavBadge();
  }

  function updateNavBadge() {
    const badge = $('#navWrongBadge');
    if (!badge) return;
    const n = Object.keys(state.progress.wrong).length;
    badge.textContent = n;
    badge.dataset.zero = n ? '0' : '1';
  }

  /* ------------------------------------------------------------------ */
  /* 事件绑定                                                            */
  /* ------------------------------------------------------------------ */
  function bindEvents() {
    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('input', handleInput);
    document.addEventListener('keydown', handleKeydown);
    document.addEventListener('click', handlePassagePointer);
    document.addEventListener('mousedown', e => {
      if (!(e.target.closest && e.target.closest('#hlBar'))) hideHlBar();
    });
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.anchorNode) return;
      const anchorEl = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
      if (!anchorEl || !anchorEl.closest) return;
      const box = anchorEl.closest('.passage-text[data-gid]');
      if (!box) return;
      const offs = selectionOffsets(box, sel);
      if (offs) showHlBar(box, sel, offs);
    });
    document.addEventListener('focusin', e => {
      const t = e.target;
      if (t && t.matches && t.matches('[data-select-q]')) lastClozeSelect = t;
    });
    window.addEventListener('beforeunload', () => { saveLive(); });
    window.addEventListener('pagehide', () => { saveLive(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveLive(); });
    $$('.modal-backdrop').forEach(m => {
      m.addEventListener('mousedown', e => {
        if (e.target === m && m.id !== 'importModal') hideModal(m.id);
      });
    });
    const fileInput = $('#importFile');
    if (fileInput) {
      fileInput.addEventListener('change', () => {
        const f = fileInput.files && fileInput.files[0];
        if (f) readImportFile(f);
        fileInput.value = '';
      });
    }
    const drop = $('#importInput');
    if (drop) {
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.style.borderColor = '#b9aa8b'; });
      drop.addEventListener('dragleave', () => { drop.style.borderColor = ''; });
      drop.addEventListener('drop', e => {
        e.preventDefault();
        drop.style.borderColor = '';
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) readImportFile(f);
      });
    }
  }

  function readImportFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const buffer = reader.result;
      let text = '';
      try {
        text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
        // 很多 Windows 记事本文件是 GBK 编码；出现替换字符时自动再试一次。
        if (text.indexOf('\uFFFD') >= 0) {
          try {
            const gbk = new TextDecoder('gbk', { fatal: false }).decode(buffer);
            if (gbk && gbk.indexOf('\uFFFD') < 0) text = gbk;
          } catch (ignore) {}
        }
      } catch (e) {
        text = '';
      }
      $('#importInput').value = text;
      toast('已读取「' + file.name + '」，点击“智能识别”开始解析。');
    };
    reader.onerror = () => toast('文件读取失败，请换一个文件试试。', 'error');
    reader.readAsArrayBuffer(file);
  }

  function handleClick(e) {
    const target = e.target;
    // 关闭弹窗
    const close = target.closest('[data-close]');
    if (close) { hideModal(close.dataset.close); return; }

    // 顶部导航
    const nav = target.closest('[data-nav]');
    if (nav) {
      switchView(nav.dataset.nav);
      return;
    }

    if (target.closest('#btnOpenImport') || target.closest('#btnBankImport') || target.closest('[data-open-import]')) {
      openImport(); return;
    }
    if (target.closest('#btnQuickStart') || target.closest('#heroStart')) {
      if (!allItems().length) {
        openImport();
        toast('题库为空，先导入你手上的历年真题。', 'warn');
        return;
      }
      openSetup({ kind: 'all', label: '随机 3 篇练习' }); return;
    }
    if (target.closest('#heroWeak')) {
      const t = weakestTarget();
      if (!t) {
        openImport();
        toast('题库为空，先导入真题后才能练习。', 'warn');
        return;
      }
      openSetup({ kind: 'subtype', top: t.top, category: t.category, subtype: t.subtype, label: t.label });
      return;
    }
    if (target.closest('#btnOpenAnalyzer')) {
      if (state.lastResult) openAnalysis(state.lastResult);
      else toast('先完成一次练习并交卷，结果页会自动生成 AI 错题分析。', 'warn');
      return;
    }
    if (target.closest('#btnExportBank')) { exportBank(); return; }
    if (target.closest('#btnRestoreReal') || target.closest('[data-restore-real]')) { restoreRealBank(); return; }
    if (target.closest('#btnResetBank')) { clearBank(); return; }
    if (target.closest('#btnReviewWrong')) {
      const rows = wrongEntries();
      if (!rows.length) { toast('错题本是空的', 'warn'); return; }
      openSetup({ kind: 'wrong', ids: rows.map(r => r.item.q.id), label: '错题本重练' });
      return;
    }
    if (target.closest('#btnAnalyzeWrong')) {
      const rows = wrongEntries();
      if (!rows.length) { toast('错题本是空的', 'warn'); return; }
      openAnalysis(buildWrongBookResult(rows));
      return;
    }
    if (target.closest('#btnResetStats')) {
      askConfirm('清空学习统计', '会清空所有答题记录、正确率和错题本，但不会删除题库。确定吗？', '清空统计', () => {
        state.progress = defaultProgress();
        state.lastResult = null;
        state.result = null;
        saveProgress();
        renderStats();
        renderHome();
        updateNavBadge();
        toast('学习统计已清空');
      });
      return;
    }
    if (target.closest('#btnExportRecord')) { exportProgress(); return; }
    if (target.closest('#btnImportRecord')) { pickProgressFile(); return; }
    if (target.closest('#btnClearDone')) { clearDoneMarks(); return; }
    if (target.closest('#btnQuitQuiz')) {
      askConfirm('退出本次练习', '进度会暂存，之后可以从顶栏「继续上次」接着做；交卷前退出不会生成报告。', '退出', () => {
        saveLive();
        stopTimer();
        try { speechSynthesis.cancel(); } catch (err) {}
        stopLocalAudio();
        destroyHls();
        ttsState = { speaking: false, groupId: null };
        session = null;
        document.body.classList.remove('quiz-mode');
        showView('home');
      });
      return;
    }
    if (target.closest('#btnFinishQuiz')) { requestFinish(); return; }

    // 设置弹窗
    if (target.closest('#setupStart')) { startSetup(); return; }
    if (target.closest('#setupCount button')) {
      const btn = target.closest('#setupCount button');
      if (btn.disabled) return;
      state.setup.count = btn.dataset.count;
      $$('#setupCount button').forEach(b => b.classList.toggle('active', b === btn));
      renderSetupSummary(); return;
    }
    if (target.closest('#setupOrder button')) {
      const btn = target.closest('#setupOrder button');
      state.setup.order = btn.dataset.order;
      $$('#setupOrder button').forEach(b => b.classList.toggle('active', b === btn));
      renderSetupSummary(); return;
    }
    if (target.closest('#setupDone button')) {
      const btn = target.closest('#setupDone button');
      state.setup.includeDone = btn.dataset.done === 'all';
      refreshSetupUnits(); return;
    }
    if (target.closest('#setupFeedback button')) {
      const btn = target.closest('#setupFeedback button');
      state.setup.feedback = btn.dataset.feedback;
      $$('#setupFeedback button').forEach(b => b.classList.toggle('active', b === btn));
      renderSetupSummary(); return;
    }

    // 导入
    if (target.closest('#btnImportFile')) { $('#importFile').click(); return; }
    if (target.closest('#btnImportClear')) { $('#importInput').value = ''; state.importDraft = null; renderImportPreview(); return; }
    if (target.closest('#btnParseImport')) { parseImport(); return; }
    if (target.closest('[data-import-confirm]')) { doImport(); return; }
    if (target.closest('[data-action="submit-unit"]')) { submitUnit(); return; }

    // 分类开始按钮
    const start = target.closest('[data-start-top]');
    if (start) {
      const topId = start.dataset.startTop;
      const subtypeId = start.dataset.startSubtype;
      if (subtypeId) {
        const st = P.SUBTYPES[subtypeId];
        openSetup({
          kind: 'subtype', top: topId, category: st.category, subtype: subtypeId,
          label: topName(topId) + ' · ' + displaySubtype(topId, subtypeId)
        });
      } else {
        openSetup({ kind: 'top', top: topId, label: topName(topId) + '专项练习' });
      }
      return;
    }

    // 题库操作
    const bankView = target.closest('[data-bank-view]');
    if (bankView) { openGroupModal(bankView.dataset.bankView); return; }
    const bankDelete = target.closest('[data-bank-delete]');
    if (bankDelete) { deleteGroup(bankDelete.dataset.bankDelete); return; }
    const bankStart = target.closest('[data-bank-start]');
    if (bankStart) { startGroup(bankStart.dataset.bankStart); return; }
    const bankFilter = target.closest('[data-bank-filter]');
    if (bankFilter) { state.bankFilter = bankFilter.dataset.bankFilter; renderBank(); return; }

    // 错题操作
    const wrongStart = target.closest('[data-wrong-start]');
    if (wrongStart) {
      openSetup({ kind: 'wrong', ids: [wrongStart.dataset.wrongStart], label: '错题重练' });
      return;
    }
    const wrongRemove = target.closest('[data-wrong-remove]');
    if (wrongRemove) {
      delete state.progress.wrong[wrongRemove.dataset.wrongRemove];
      saveProgress(); renderWrong(); renderHome(); updateNavBadge();
      toast('已移出错题本');
      return;
    }
    const wrongFilter = target.closest('[data-wrong-filter]');
    if (wrongFilter) { state.wrongFilter = wrongFilter.dataset.wrongFilter; renderWrong(); return; }

    // 题组详情里的开始
    const groupStart = target.closest('[data-group-start]');
    if (groupStart) { startGroup(groupStart.dataset.groupStart); return; }

    // 弹窗确认
    if (target.closest('#confirmOk')) {
      const cb = confirmAction;
      confirmAction = null;
      hideModal('confirmModal');
      if (cb) cb();
      return;
    }
    if (target.closest('#confirmCancel')) { confirmAction = null; hideModal('confirmModal'); return; }

    // 分析
    if (target.closest('#btnCopyPrompt')) {
      const text = $('#analysisPrompt').value;
      copyText(text).then(ok => toast(ok ? '提示词已复制' : '复制失败，请手动全选复制', ok ? '' : 'warn'));
      return;
    }
    if (target.closest('#btnShortPrompt')) { openShortPrompt(); return; }
    if (target.closest('#btnCopyAndOpen')) { copyAndOpen(); return; }

    // 答题卡（听力按篇）
    const unitNav = target.closest('[data-unit-index]');
    if (unitNav) { jumpToUnit(Number(unitNav.dataset.unitIndex)); return; }
    const qnav = target.closest('[data-qindex]');
    if (qnav) { jumpTo(Number(qnav.dataset.qindex)); return; }

    // 上次进度
    if (target.closest('#btnResumeTop') || target.closest('[data-action="resume-live"]')) { resumeLive(); return; }
    if (target.closest('#btnDropLive') || target.closest('[data-action="drop-live"]')) {
      askConfirm('丢弃上次练习进度', '丢弃后无法恢复，已答的记录不会进入统计。', '丢弃', () => { clearLive(); toast('已丢弃上次的进度'); });
      return;
    }
    if (target.closest('[data-action="tts-help"]')) { ttsHelp(); return; }
    if (target.closest('#btnZhToggle') || target.closest('[data-action="toggle-zh"]')) {
      state.showZh = !state.showZh;
      state.prefs.showZh = state.showZh;
      savePrefs();
      const zb = $('#btnZhToggle');
      if (zb) { zb.classList.toggle('active', state.showZh); zb.textContent = state.showZh ? '中文 ✓' : '中文'; }
      if (session) renderQuiz();
      toast(state.showZh ? '已显示题干中文提示（题库里有的题才会显示）' : '已隐藏中文提示', '', 2500);
      return;
    }
    if (target.closest('[data-action="toggle-passage"]')) {
      const card = target.closest('[data-passage-card]');
      if (card) {
        const on = card.classList.toggle('expanded');
        const b = card.querySelector('.passage-toggle');
        if (b) b.textContent = on ? '收起' : '展开全文';
      }
      return;
    }
    const markBtn = target.closest('[data-mark-for]');
    if (markBtn) {
      const qid = markBtn.dataset.markFor;
      state.markTarget = state.markTarget === qid ? null : qid;
      $$('[data-mark-target]').forEach(sel => { sel.value = state.markTarget || ''; });
      $$('[data-mark-for]').forEach(b => b.classList.toggle('active', b.dataset.markFor === state.markTarget));
      const card = $('.passage-card, .group-passage-card');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(state.markTarget ? '现在点原文句子或划词，就标成第 ' + (markBtn.dataset.markNum || '') + ' 题的答案来源' : '已退出定位句标记');
      return;
    }
    if (target.closest('[data-action="clear-marks"]')) {
      const gid = target.closest('[data-action="clear-marks"]').dataset.gid;
      if (gid) clearMarks(gid);
      return;
    }
    if (target.closest('[data-hl-apply]')) {
      const bar = $('#hlBar');
      if (bar && bar.dataset.gid) addMark(bar.dataset.gid, Number(bar.dataset.s), Number(bar.dataset.e), markTargetFor(bar.dataset.gid));
      try { window.getSelection().removeAllRanges(); } catch (e) {}
      hideHlBar();
      return;
    }
    if (target.closest('[data-hl-cancel]')) {
      try { window.getSelection().removeAllRanges(); } catch (e) {}
      hideHlBar();
      return;
    }
    // 词库点词 → 填入当前空
    const wb = target.closest('[data-wb-key]');
    if (wb) {
      if (wb.disabled) return;
      pickWordBank(wb.dataset.wbKey);
      return;
    }

    // 选项
    const opt = target.closest('[data-opt]');
    if (opt) {
      if (opt.dataset.optQ) selectOptionFor(opt.dataset.optQ, opt.dataset.opt);
      else selectOption(opt.dataset.opt);
      return;
    }

    // 答题 / 结果动作
    const actionEl = target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'prev') { prevQuestion(); return; }
      if (action === 'next') { nextQuestion(); return; }
      if (action === 'prev-unit') { prevUnit(); return; }
      if (action === 'next-unit') { nextUnit(); return; }
      if (action === 'finish-quiz') { requestFinish(); return; }
      if (action === 'real-play') { toggleRealAudio(); return; }
      if (action === 'tts-play') {
        const item = currentItem();
        if (item) playTTS(item.g.passage);
        return;
      }
      if (action === 'toggle-transcript') {
        const item = currentItem();
        if (!item) return;
        if (openTranscripts.has(item.g.id)) openTranscripts.delete(item.g.id);
        else openTranscripts.add(item.g.id);
        renderQuiz();
        return;
      }
      if (action === 'writing-submit') { submitWriting(); return; }
      if (action === 'self-grade') { selfGrade(Number(actionEl.dataset.score)); return; }
      if (action === 'open-analysis') { openAnalysis(state.result || state.lastResult); return; }
      if (action === 'retry-result') { retryResult(); return; }
      if (action === 'review-wrong-result') { retryWrongResult(); return; }
      if (action === 'home') { showView('home'); return; }
    }

    // 历史记录 → AI 分析
    const attemptBtn = target.closest('[data-analyze-attempt]');
    if (attemptBtn) {
      const id = attemptBtn.dataset.analyzeAttempt;
      const saved = (state.progress.history && state.progress.history[id]) ||
        (state.lastResult && state.lastResult.id === id ? state.lastResult : null);
      if (!saved) {
        toast('这条历史记录是旧版本，没有保存题目详情；重新做一次练习后就能分析。', 'warn', 5000);
      } else {
        openAnalysis(saved);
      }
      return;
    }

    // 结果筛选
    const resultFilter = target.closest('[data-result-filter]');
    if (resultFilter) {
      state.resultFilter = resultFilter.dataset.resultFilter;
      renderReviewList(state.result || state.lastResult);
      return;
    }

    // 展开复盘
    const reviewToggle = target.closest('[data-review-toggle]');
    if (reviewToggle) {
      const card = reviewToggle.closest('.review-item');
      if (card) {
        card.classList.toggle('open');
        const exp = card.querySelector('.review-expand');
        if (exp) exp.textContent = card.classList.contains('open') ? '收起' : '展开';
      }
      return;
    }
  }

  function pickWordBank(key) {
    if (!session || !session.groupedMode) return;
    const unit = currentListeningUnit();
    if (!unit) return;
    const selects = $$('[data-select-q]');
    if (!selects.length) return;
    let target = null;
    if (lastClozeSelect && document.contains(lastClozeSelect) && !lastClozeSelect.disabled) {
      target = lastClozeSelect;
    }
    if (!target) {
      target = selects.find(s => !s.value && !s.disabled) || null;
    }
    if (!target) {
      toast('这篇的空都填满了；先改掉某一空的答案再填新词。', 'warn');
      return;
    }
    const qid = target.dataset.selectQ;
    const used = {};
    $$('[data-select-q]').forEach(s => { if (s.value && s.dataset.selectQ !== qid) used[s.value] = true; });
    if (used[key]) {
      toast('“' + key + '”已经被其他空用了，每个词只能用一次。', 'warn');
      return;
    }
    target.value = key;
    selectOptionFor(qid, key);
    const numEl = target.closest('.group-question');
    const numText = numEl ? ((numEl.querySelector('.num') || {}).textContent || '').replace(/\s+/g, '') : '';
    toast('已把 ' + key + ' 填入' + (numText ? numText.replace('题', '空') : '当前空'), '', 2000);
  }

  function switchView(name) {
    if (name === 'quiz') return;
    if (name === 'result') {
      if (state.lastResult) { showView('result'); renderResult(state.lastResult); }
      return;
    }
    showView(name);
  }

  function handleChange(e) {
    const target = e.target;
    if (target.matches('[data-mark-target]')) {
      state.markTarget = target.value || null;
      $$('[data-mark-target]').forEach(sel => { sel.value = state.markTarget || ''; });
      $$('[data-mark-for]').forEach(b => b.classList.toggle('active', b.dataset.markFor === state.markTarget));
      const gid = target.dataset.markTarget;
      const hint = $('.hl-hint[data-gid="' + gid + '"]');
      if (hint) hint.textContent = state.markTarget ? '下一次标记会带题号' : (hasMarks(gid) ? '已标记 ' + state.marks[gid].length + ' 处' : '点句子 / 划词高亮');
      return;
    }
    if (target.matches('[data-select-q]')) {
      const qid = target.dataset.selectQ;
      const value = target.value;
      if (!value) {
        delete session.answers[qid];
        renderQuiz();
      } else {
        selectOptionFor(qid, value);
      }
      return;
    }
    if (target.matches('[data-import-category]')) {
      syncImportDraft();
      const card = target.closest('.import-group');
      const g = state.importDraft.groups[Number(card.dataset.index)];
      if (!g) return;
      g.category = target.value;
      const valid = Object.values(P.SUBTYPES).filter(s => s.category === g.category);
      if (!valid.some(s => s.id === g.subtype)) g.subtype = valid[0] ? valid[0].id : g.subtype;
      renderImportPreview();
      return;
    }
    if (target.matches('[data-import-subtype]')) {
      syncImportDraft();
      const card = target.closest('.import-group');
      const g = state.importDraft.groups[Number(card.dataset.index)];
      if (!g) return;
      g.subtype = target.value;
      return;
    }
    if (target.matches('[data-tts-rate]')) {
      state.ttsRate = Number(target.value) || 0.95;
      state.prefs.ttsRate = state.ttsRate;
      savePrefs();
      if (ttsState.speaking) {
        try { speechSynthesis.cancel(); } catch (err) {}
        ttsState = { speaking: false, groupId: null };
        toast('语速已更新，重新点击播放即可生效。');
      }
      return;
    }
  }

  function handleInput(e) {
    const target = e.target;
    if (target.id === 'bankSearch') {
      state.bankSearch = target.value;
      renderBank();
      return;
    }
    if (target.matches('[data-writing-input]')) {
      if (!session) return;
      const item = currentItem();
      if (!item) return;
      let ans = session.answers[item.q.id] || {};
      ans.text = target.value;
      session.answers[item.q.id] = ans;
      state.drafts[item.q.id] = target.value;
      clearTimeout(draftTimer);
      draftTimer = setTimeout(saveDrafts, 400);
      const wc = target.closest('.writing-area') && target.closest('.writing-area').querySelector('.word-count');
      if (wc) wc.textContent = countWords(target.value) + ' 词';
      return;
    }
    if (target.matches('[data-note-input]')) {
      const qid = target.dataset.noteInput;
      if (!qid) return;
      state.notes[qid] = target.value;
      clearTimeout(noteTimer);
      noteTimer = setTimeout(saveNotes, 400);
      return;
    }
    if (target.classList.contains('import-group-title')) {
      syncImportDraft();
      return;
    }
    if (target.id === 'analysisPrompt') {
      $('#promptLength').textContent = target.value.length + ' 字';
    }
  }

  function trapTab(e) {
    const modals = $$('.modal-backdrop:not([hidden])');
    if (!modals.length) return;
    const top = modals[modals.length - 1];
    const focusables = $$('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', top)
      .filter(el => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!top.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
      return;
    }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); return; }
    if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function handleKeydown(e) {
    if (e.key === 'Escape') {
      if (closeTopModal()) return;
      if (session && !session.finished) {
        $('#btnQuitQuiz').click();
      }
      return;
    }
    if (e.key === 'Tab') { trapTab(e); return; }
    if (!document.body.classList.contains('quiz-mode') || !session || anyModalOpen()) return;
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (session.groupedMode) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); prevUnit(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); nextUnit(); return; }
      if (e.key === 'Enter') { e.preventDefault(); nextUnit(); return; }
      return;
    }
    const item = currentItem();
    if (!item) return;
    const ans = currentAnswer(item.q.id);
    const locked = !!(ans && ans.graded);
    const key = e.key.toUpperCase();
    if (/^[A-P]$/.test(key) && isChoice(item) && !locked) {
      const opts = getOptions(item);
      if (opts.some(o => o.key === key)) {
        e.preventDefault();
        selectOption(key);
      }
      return;
    }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prevQuestion(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); nextQuestion(); return; }
    if (e.key === 'Enter' && !isWriting(item)) {
      e.preventDefault();
      if (locked || session.mode === 'exam') nextQuestion();
      else toast('先选择一个答案，或点击“下一题”跳过。', 'warn');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 启动                                                                */
  /* ------------------------------------------------------------------ */
  init();
})();




