(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);

  /* ---------- persisted widget geometry ---------- */
  const LS = 'akeel.present.v1';
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { return {}; } })();
  const savePrefs = () => { try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch {} };

  const toolsEl = $('#tools');
  const timerEl = $('#timer');
  const musicEl = $('#music');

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
        el.style.width = Math.max(190, r.width + ev.clientX - ox) + 'px';
        el.style.height = Math.max(110, r.height + ev.clientY - oy) + 'px';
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
  applyGeom(musicEl, 'music');
  enableDrag(timerEl, 'timer');
  enableDrag(musicEl, 'music');
  enableResize(timerEl, 'timer');
  enableResize(musicEl, 'music');

  function setToolVisible(name, on) {
    const el = name === 'timer' ? timerEl : musicEl;
    el.hidden = !on;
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
      setToolVisible(name, el.hidden);
    });
  });
  $('[data-role="timer-close"]', timerEl).addEventListener('click', () => setToolVisible('timer', false));
  $('[data-role="music-close"]', musicEl).addEventListener('click', () => setToolVisible('music', false));

  /* ---------- timer ---------- */
  const timer = {
    total: Number(prefs.timerTotal) || 180,
    remaining: Number(prefs.timerTotal) || 180,
    endAt: 0,
    running: false,
    style: prefs.timerStyle || 'digits',
  };
  const ringEl = $('#ring');
  const ringLen = 2 * Math.PI * 42;
  ringEl.style.strokeDasharray = String(ringLen);
  const timerToggle = $('[data-role="timer-toggle"]', timerEl);
  const timerPreset = $('[data-role="timer-preset"]', timerEl);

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
  const styles = ['digits', 'ring', 'bar'];
  $('[data-role="timer-style"]', timerEl).addEventListener('click', () => {
    timer.style = styles[(styles.indexOf(timer.style) + 1) % styles.length];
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
    if (timer.remaining <= 0) {
      timer.running = false;
    }
    timerRender();
  }, 200);
  timerRender();

  /* ---------- music ---------- */
  const FADE = 3.5;
  const music = {
    moods: [],
    moodId: null,
    queue: [],
    index: 0,
    nodes: [new Audio(), new Audio()],
    active: 0,
    playing: false,
    started: false,
    fading: false,
    vol: Number.isFinite(Number(prefs.volume)) ? Number(prefs.volume) : 0.6,
    muted: false,
    actx: null,
    analysers: [null, null],
    spec: new Float32Array(24),
    buf: null,
  };
  music.nodes.forEach((n) => { n.preload = 'auto'; });
  const playBtn = $('[data-role="play"]', musicEl);
  const moodSel = $('[data-role="mood"]', musicEl);
  const volInput = $('[data-role="volume"]', musicEl);
  const muteBtn = $('[data-role="mute"]', musicEl);
  const titleEl = $('[data-role="music-title"]', musicEl);
  const spectrum = $('#musicSpectrum');
  const specCtx = spectrum ? spectrum.getContext('2d') : null;

  const effVol = () => (music.muted ? 0 : music.vol);
  const fmtTitle = (s) => String(s || 'Track').replace(/\.[a-z0-9]+$/i, '');

  function sizeSpectrum() {
    if (!spectrum) return;
    const r = spectrum.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    spectrum.width = Math.max(1, Math.floor(r.width * dpr));
    spectrum.height = Math.max(1, Math.floor(r.height * dpr));
  }

  function drawSpectrum() {
    if (!specCtx) return;
    const an = music.analysers[music.active];
    if (!an) return;
    if (!music.buf || music.buf.length !== an.frequencyBinCount) music.buf = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(music.buf);
    const W = spectrum.width;
    const H = spectrum.height;
    specCtx.clearRect(0, 0, W, H);
    const N = music.spec.length;
    const gap = Math.max(2, Math.round(W / 160));
    const bw = Math.max(2, (W - gap * (N - 1)) / N);
    const usable = Math.max(8, Math.floor(music.buf.length * 0.62));
    for (let i = 0; i < N; i++) {
      const lo = Math.floor(Math.pow(i / N, 1.55) * usable);
      const hi = Math.max(lo + 1, Math.floor(Math.pow((i + 1) / N, 1.55) * usable));
      let m = 0;
      for (let j = lo; j < hi && j < music.buf.length; j++) if (music.buf[j] > m) m = music.buf[j];
      music.spec[i] = Math.max(Math.pow(m / 255, 0.9), music.spec[i] * 0.86);
      const h = Math.max(2, music.spec[i] * H * 0.95);
      specCtx.fillStyle = 'rgba(42,33,24,.5)';
      specCtx.beginPath();
      if (specCtx.roundRect) specCtx.roundRect(i * (bw + gap), H - h, bw, h, Math.min(bw / 2, 2));
      else specCtx.rect(i * (bw + gap), H - h, bw, h);
      specCtx.fill();
    }
  }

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

  function ensureAudioGraph() {
    if (music.actx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      music.actx = new AC();
      music.nodes.forEach((el, i) => {
        const src = music.actx.createMediaElementSource(el);
        const an = music.actx.createAnalyser();
        an.fftSize = 512;
        an.smoothingTimeConstant = 0.78;
        src.connect(an);
        an.connect(music.actx.destination);
        music.analysers[i] = an;
      });
    } catch (e) {
      console.warn('audio graph failed', e);
      music.actx = null;
    }
  }

  function shuffled(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function setInfo() {
    const seg = music.queue[music.index];
    titleEl.textContent = seg ? fmtTitle(seg.title) : '—';
  }

  function startCurrent(fadeIn) {
    const seg = music.queue[music.index];
    if (!seg) return;
    ensureAudioGraph();
    if (music.actx && music.actx.state === 'suspended') music.actx.resume();
    const el = music.nodes[music.active];
    el.src = seg.file;
    el.volume = 0;
    el.play().catch(() => {});
    ramp(el, 0, effVol(), fadeIn ? 1.2 : 1.2);
    music.started = true;
    music.playing = true;
    setInfo();
    playBtn.textContent = '\u23F8';
    playBtn.setAttribute('aria-label', 'Pause');
  }

  function crossfadeTo(seg) {
    if (!seg || music.fading) return;
    if (!music.started) { startCurrent(true); return; }
    ensureAudioGraph();
    if (music.actx && music.actx.state === 'suspended') music.actx.resume();
    music.fading = true;
    const out = music.nodes[music.active];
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
      setInfo();
    });
  }

  function moodById(id) {
    return music.moods.find((m) => m.id === id) || music.moods[0] || null;
  }
  function loadMood(id) {
    music.moodId = id;
    const m = moodById(id);
    music.queue = m ? shuffled(m.segments || []) : [];
    music.index = 0;
    setInfo();
    prefs.mood = id;
    savePrefs();
  }
  function step(delta) {
    if (!music.queue.length) return;
    music.index = (music.index + delta + music.queue.length) % music.queue.length;
    const seg = music.queue[music.index];
    if (music.playing) crossfadeTo(seg);
    else {
      const el = music.nodes[music.active];
      el.src = seg.file;
      setInfo();
    }
  }

  playBtn.addEventListener('click', () => {
    if (!music.queue.length) return;
    if (music.playing) {
      music.nodes[music.active].pause();
      music.playing = false;
      playBtn.textContent = '\u25B6';
      playBtn.setAttribute('aria-label', 'Play');
      music.spec.fill(0);
      return;
    }
    ensureAudioGraph();
    if (music.actx && music.actx.state === 'suspended') music.actx.resume();
    const el = music.nodes[music.active];
    if (el.getAttribute('src') && !el.ended && el.currentTime > 0) {
      el.play().catch(() => {});
      el.volume = effVol();
      music.playing = true;
      playBtn.textContent = '\u23F8';
      playBtn.setAttribute('aria-label', 'Pause');
      setInfo();
    } else {
      startCurrent(true);
    }
  });
  $('[data-role="next"]', musicEl).addEventListener('click', () => step(1));
  $('[data-role="prev"]', musicEl).addEventListener('click', () => step(-1));
  volInput.value = String(music.vol);
  volInput.addEventListener('input', () => {
    music.vol = Number(volInput.value);
    prefs.volume = music.vol;
    savePrefs();
    if (music.playing && !music.fading) music.nodes[music.active].volume = effVol();
  });
  muteBtn.addEventListener('click', () => {
    music.muted = !music.muted;
    muteBtn.textContent = music.muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
    muteBtn.setAttribute('aria-label', music.muted ? 'Unmute' : 'Mute');
    if (music.playing && !music.fading) music.nodes[music.active].volume = effVol();
  });
  if (prefs.infoVisible === false) titleEl.hidden = true;
  $('[data-role="music-info"]', musicEl).addEventListener('click', () => {
    titleEl.hidden = !titleEl.hidden;
    prefs.infoVisible = !titleEl.hidden;
    savePrefs();
  });

  function tick() {
    const el = music.nodes[music.active];
    if (music.playing && !music.fading && Number.isFinite(el.duration)) {
      const left = el.duration - el.currentTime;
      if (left <= FADE + 0.15 && left > 0.3 && music.queue.length > 1) {
        music.index = (music.index + 1) % music.queue.length;
        crossfadeTo(music.queue[music.index]);
      }
    }
    if (music.playing) drawSpectrum();
    requestAnimationFrame(tick);
  }

  /* ---------- tools visibility (fullscreen) ---------- */
  document.addEventListener('fullscreenchange', () => {
    const fs = document.fullscreenElement;
    if (fs) {
      if (!fs.contains(toolsEl)) fs.appendChild(toolsEl);
    } else if (toolsEl.parentElement !== document.body) {
      document.body.appendChild(toolsEl);
    }
    sizeSpectrum();
  });

  /* ---------- viewer ---------- */
  const state = { catalog: null, decks: [], viewer: null, slide: 0, count: 0 };

  function updateCounter() {
    $('#counter').textContent = (state.count ? state.slide + 1 : 0) + ' / ' + (state.count || '–');
  }

  async function init() {
    sizeSpectrum();
    addEventListener('resize', sizeSpectrum);
    requestAnimationFrame(tick);

    try {
      state.catalog = await (await fetch('/api/catalog')).json();
    } catch {
      state.catalog = { moods: [], decks: [] };
    }
    music.moods = state.catalog.moods || [];
    moodSel.innerHTML = music.moods.map((m) => `<option value="${m.id}">${m.label || m.id}</option>`).join('');
    const wantedMood = prefs.mood && music.moods.some((m) => m.id === prefs.mood) ? prefs.mood : (music.moods[0] && music.moods[0].id);
    if (wantedMood) {
      moodSel.value = wantedMood;
      loadMood(wantedMood);
    }
    moodSel.addEventListener('change', () => loadMood(moodSel.value));

    state.decks = state.catalog.decks || [];
    const wanted = new URLSearchParams(location.search).get('deck');
    const deck = wanted ? state.decks.find((d) => String(d.id) === wanted) : state.decks[0];
    if (!deck) {
      $('#empty').hidden = false;
      return;
    }
    $('#deckTitle').textContent = deck.title || 'Presentation';

    const viewer = PptxViewer.createPptxViewer($('#viewer'), {
      source: deck.url,
      editable: false,
      showToolbar: false,
      showThumbnails: false,
      fileName: deck.title || 'presentation.pptx',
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
        window.__presentError = String((e && e.stack) || e);
      }
    });
  }

  init();
})();
