(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);

  /* ---------- persisted widget geometry / visibility ---------- */
  const LS = 'akeel.present.v2';
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { return {}; } })();
  const savePrefs = () => { try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch {} };

  const toolsEl = $('#tools');
  const timerEl = $('#timer');
  const musicEl = $('#musicbar');

  function applyGeom(el, key) {
    const g = prefs[key];
    if (!g) return;
    if (typeof g.left === 'number') el.style.left = g.left + 'px';
    if (typeof g.top === 'number') el.style.top = g.top + 'px';
    if (typeof g.width === 'number') el.style.width = g.width + 'px';
    if (typeof g.height === 'number') el.style.height = g.height + 'px';
  }
  function saveGeom(el, key) {
    const r = el.getBoundingClientRect();
    prefs[key] = { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    savePrefs();
  }
  function enableDrag(el, key) {
    const head = $('[data-drag]', el);
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, select, input')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const ox = e.clientX - r.left;
      const oy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const left = Math.min(window.innerWidth - 40, Math.max(-r.width + 60, ev.clientX - ox));
        const top = Math.min(window.innerHeight - 40, Math.max(0, ev.clientY - oy));
        el.style.left = left + 'px';
        el.style.top = top + 'px';
      };
      const up = () => {
        head.removeEventListener('pointermove', move);
        head.removeEventListener('pointerup', up);
        saveGeom(el, key);
      };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
    });
  }
  function enableResize(el, key) {
    const h = $('[data-resize]', el);
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const ox = e.clientX;
      const oy = e.clientY;
      h.setPointerCapture(e.pointerId);
      const move = (ev) => {
        el.style.width = Math.max(220, r.width + ev.clientX - ox) + 'px';
        el.style.height = Math.max(140, r.height + ev.clientY - oy) + 'px';
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
        saveGeom(el, key);
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
    });
  }
  applyGeom(timerEl, 'timer');
  enableDrag(timerEl, 'timer');
  enableResize(timerEl, 'timer');

  function setToolVisible(name, on) {
    const el = name === 'timer' ? timerEl : musicEl;
    if (name === 'music') {
      el.classList.toggle('is-closed', !on);
    } else {
      el.hidden = !on;
    }
    const btn = $(`[data-toggle="${name}"]`, toolsEl);
    if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    prefs.visible = prefs.visible || {};
    prefs.visible[name] = on;
    savePrefs();
  }
  const visible = prefs.visible || { timer: true, music: true };
  setToolVisible('timer', visible.timer !== false);
  setToolVisible('music', visible.music !== false);

  toolsEl.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.toggle;
      const el = name === 'timer' ? timerEl : musicEl;
      if (name === 'music') setToolVisible(name, el.classList.contains('is-closed'));
      else setToolVisible(name, el.hidden);
    });
  });
  $('[data-role="timer-close"]', timerEl).addEventListener('click', () => setToolVisible('timer', false));

  /* ---------- timer ---------- */
  const timerStyles = ['paper', 'glass', 'ring'];
  const timer = {
    total: Number(prefs.timerTotal) || 180,
    remaining: Number(prefs.timerTotal) || 180,
    endAt: 0,
    running: false,
    style: timerStyles.includes(prefs.timerStyle) ? prefs.timerStyle : 'paper',
  };
  const ringEl = $('#ring');
  const ringLen = 2 * Math.PI * 52;
  ringEl.style.strokeDasharray = String(ringLen);
  const timerToggle = $('[data-role="timer-toggle"]', timerEl);
  const timerPreset = $('[data-role="timer-preset"]', timerEl);
  const timerCap = $('#timerCap');

  function fmtTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function timerRender() {
    const left = timer.running ? Math.max(0, (timer.endAt - Date.now()) / 1000) : timer.remaining;
    $('#timerTime').textContent = fmtTime(left);
    const frac = timer.total > 0 ? Math.max(0, Math.min(1, left / timer.total)) : 0;
    ringEl.style.strokeDashoffset = String(ringLen * (1 - frac));
    $('#timerBar').style.width = (frac * 100).toFixed(1) + '%';
    timerEl.dataset.style = timer.style;
    timerToggle.textContent = timer.running ? 'Pause' : (timer.remaining > 0 && timer.remaining < timer.total ? 'Resume' : 'Start');
    timerCap.textContent = timer.running ? 'time left' : (timer.remaining <= 0 ? 'time is up' : (timer.remaining < timer.total ? 'paused' : 'time left'));
  }
  function timerSetRunning(on) {
    if (on) {
      if (timer.remaining <= 0) timer.remaining = timer.total;
      timer.endAt = Date.now() + timer.remaining * 1000;
      timer.running = true;
    } else {
      timer.remaining = Math.max(0, (timer.endAt - Date.now()) / 1000);
      timer.running = false;
    }
    timerRender();
  }
  timerToggle.addEventListener('click', () => timerSetRunning(!timer.running));
  $('[data-role="timer-reset"]', timerEl).addEventListener('click', () => {
    timer.running = false;
    timer.remaining = timer.total;
    timerRender();
  });
  $('[data-role="timer-style"]', timerEl).addEventListener('click', () => {
    timer.style = timerStyles[(timerStyles.indexOf(timer.style) + 1) % timerStyles.length];
    prefs.timerStyle = timer.style;
    savePrefs();
    timerRender();
  });
  timerPreset.value = String(timer.total);
  timerPreset.addEventListener('change', () => {
    timer.total = Number(timerPreset.value) || 180;
    timer.remaining = timer.total;
    timer.running = false;
    prefs.timerTotal = timer.total;
    savePrefs();
    timerRender();
  });
  setInterval(() => {
    if (!timer.running) return;
    timer.remaining = Math.max(0, (timer.endAt - Date.now()) / 1000);
    if (timer.remaining <= 0) timer.running = false;
    timerRender();
  }, 200);
  timerRender();

  /* ---------- music ---------- */
  const FADE = 3.5;
  const music = {
    queue: [],
    index: 0,
    nodes: [new Audio(), new Audio()],
    active: 0,
    playing: false,
    started: false,
    fading: false,
    vol: Number.isFinite(Number(prefs.volume)) ? Number(prefs.volume) : 0.6,
    muted: false,
  };
  music.nodes.forEach((n) => { n.preload = 'auto'; });
  const playBtn = $('[data-role="play"]', musicEl);
  const prevBtn = $('[data-role="prev"]', musicEl);
  const nextBtn = $('[data-role="next"]', musicEl);
  const volInput = $('[data-role="volume"]', musicEl);
  const muteBtn = $('[data-role="mute"]', musicEl);
  const titleEl = $('#mbTitle');
  const timeEl = $('#mbTime');
  const fillEl = $('#mbFill');
  const progressEl = $('#mbProgress');

  const effVol = () => (music.muted ? 0 : music.vol);
  const fmtTitle = (s) => String(s || 'Track').replace(/\.[a-z0-9]+$/i, '');
  const activeEl = () => music.nodes[music.active];

  function ramp(el, from, to, dur, done) {
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / (dur * 1000));
      el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step);
      else if (done) done();
    };
    requestAnimationFrame(step);
  }

  function setInfo() {
    const seg = music.queue[music.index];
    titleEl.textContent = seg ? fmtTitle(seg.title) : 'No music in this set';
    updateTime();
  }

  function updateTime() {
    const el = activeEl();
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    const cur = Math.max(0, el.currentTime || 0);
    timeEl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    fillEl.style.width = dur > 0 ? Math.min(100, (cur / dur) * 100) + '%' : '0%';
  }

  function startCurrent() {
    const seg = music.queue[music.index];
    if (!seg) return;
    const el = activeEl();
    el.src = seg.file;
    el.volume = 0;
    el.play().catch(() => {});
    ramp(el, 0, effVol(), 1.2);
    music.started = true;
    music.playing = true;
    setGlyph();
    setInfo();
  }

  function crossfadeTo(seg) {
    if (!seg || music.fading) return;
    if (!music.started) { startCurrent(); return; }
    music.fading = true;
    const out = activeEl();
    const inc = music.nodes[1 - music.active];
    inc.src = seg.file;
    inc.volume = 0;
    inc.play().catch(() => {});
    ramp(inc, 0, effVol(), FADE);
    ramp(out, out.volume, 0, FADE, () => {
      out.pause();
      out.removeAttribute('src');
      music.active = 1 - music.active;
      music.fading = false;
      music.playing = true;
      setGlyph();
    });
    setInfo();
  }

  function setGlyph() {
    playBtn.textContent = music.playing ? '\u23F8' : '\u25B6';
    playBtn.setAttribute('aria-label', music.playing ? 'Pause' : 'Play');
  }

  function step(delta) {
    if (!music.queue.length) return;
    music.index = (music.index + delta + music.queue.length) % music.queue.length;
    if (music.playing) crossfadeTo(music.queue[music.index]);
    else {
      const el = activeEl();
      el.src = music.queue[music.index].file;
      setInfo();
    }
  }

  playBtn.addEventListener('click', () => {
    if (!music.queue.length) return;
    if (music.playing) {
      activeEl().pause();
      music.playing = false;
      setGlyph();
      return;
    }
    const el = activeEl();
    if (el.getAttribute('src') && !el.ended && el.currentTime > 0) {
      el.play().catch(() => {});
      el.volume = effVol();
      music.playing = true;
      setGlyph();
    } else {
      startCurrent();
    }
  });
  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  volInput.value = String(music.vol);
  volInput.addEventListener('input', () => {
    music.vol = Number(volInput.value);
    prefs.volume = music.vol;
    savePrefs();
    if (music.playing && !music.fading) activeEl().volume = effVol();
  });
  muteBtn.addEventListener('click', () => {
    music.muted = !music.muted;
    muteBtn.textContent = music.muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
    muteBtn.setAttribute('aria-label', music.muted ? 'Unmute' : 'Mute');
    if (music.playing && !music.fading) activeEl().volume = effVol();
  });

  progressEl.addEventListener('pointerdown', (e) => {
    const el = activeEl();
    if (!music.queue.length || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const seek = (ev) => {
      const r = progressEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      el.currentTime = ratio * el.duration;
      updateTime();
    };
    seek(e);
    progressEl.setPointerCapture(e.pointerId);
    const move = (ev) => seek(ev);
    const up = () => {
      progressEl.removeEventListener('pointermove', move);
      progressEl.removeEventListener('pointerup', up);
    };
    progressEl.addEventListener('pointermove', move);
    progressEl.addEventListener('pointerup', up);
  });

  function loadPlaylist(segments) {
    music.queue = (segments || []).slice();
    music.index = 0;
    for (const el of music.nodes) {
      el.pause();
      el.removeAttribute('src');
    }
    music.playing = false;
    music.started = false;
    music.fading = false;
    setGlyph();
    setInfo();
  }

  function tick() {
    const el = activeEl();
    if (music.playing && !music.fading && Number.isFinite(el.duration)) {
      updateTime();
      const left = el.duration - el.currentTime;
      if (left <= FADE + 0.15 && left > 0.3 && music.queue.length > 1) {
        music.index = (music.index + 1) % music.queue.length;
        crossfadeTo(music.queue[music.index]);
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  /* ---------- tools visibility (fullscreen) ---------- */
  document.addEventListener('fullscreenchange', () => {
    const fs = document.fullscreenElement;
    if (fs) {
      if (!fs.contains(toolsEl)) fs.appendChild(toolsEl);
    } else if (toolsEl.parentElement !== document.body) {
      document.body.appendChild(toolsEl);
    }
  });

  /* ---------- viewer ---------- */
  const state = { catalog: null, sets: [], viewer: null, slide: 0, count: 0 };

  function updateCounter() {
    $('#counter').textContent = (state.count ? state.slide + 1 : 0) + ' / ' + (state.count || '–');
  }

  function wantedSlug() {
    const m = location.pathname.match(/^\/p\/([^/]+)/);
    if (m) return decodeURIComponent(m[1]);
    return new URLSearchParams(location.search).get('deck') || '';
  }

  async function init() {
    try {
      state.catalog = await (await fetch('/api/catalog')).json();
    } catch {
      state.catalog = { presentations: [] };
    }
    state.sets = state.catalog.presentations || [];
    const wanted = wantedSlug();
    const set = state.sets.find((s) => s.slug === wanted)
      || state.sets.find((s) => String(s.id) === wanted)
      || state.sets[0];
    if (!set) {
      $('#empty').hidden = false;
      loadPlaylist([]);
      return;
    }
    $('#deckTitle').textContent = set.title || 'Presentation';
    loadPlaylist(set.segments);
    if (!set.pptx) {
      $('#empty').hidden = false;
      return;
    }

    const viewer = PptxViewer.createPptxViewer($('#viewer'), {
      source: set.pptx,
      editable: false,
      showToolbar: false,
      showThumbnails: false,
      fileName: set.title || 'presentation.pptx',
      onLoad: (info) => {
        state.count = (info && info.slideCount) || 0;
        updateCounter();
      },
      onSlideChange: (i) => {
        state.slide = Number(i) || 0;
        updateCounter();
      },
      onError: (msg) => console.warn('viewer:', msg),
    });
    state.viewer = viewer;
    window.__present = { state, timer, music, get viewer() { return state.viewer; } };

    $('#prev').addEventListener('click', () => viewer.prev());
    $('#next').addEventListener('click', () => viewer.next());
    $('#present').addEventListener('click', async () => {
      try {
        await viewer.enterPresentation();
      } catch (e) {
        console.warn('presentation:', e);
      }
    });
  }

  init();
})();
