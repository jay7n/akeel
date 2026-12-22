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
  const toolbarEl = $('#toolbar');
  let timerScale = 1;

  function saveGeom(el, key) {
    const r = el.getBoundingClientRect();
    if (key === 'timer') {
      prefs.timer = { left: Math.round(r.left), top: Math.round(r.top), scale: Number(timerScale.toFixed(3)) };
    } else {
      prefs[key] = { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    }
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
      const startScale = timerScale;
      h.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const f = 1 + ((ev.clientX - ox) / r.width + (ev.clientY - oy) / r.height) / 2;
        timerScale = Math.min(2.4, Math.max(0.8, startScale * f));
        el.style.transform = 'scale(' + timerScale + ')';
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
  $('[data-role="music-hide"]', musicEl).addEventListener('click', () => setToolVisible('music', false));

  /* ---------- TIMER / MUSIC pill: drag + collapse ---------- */
  if (prefs.toolbar) {
    toolbarEl.style.left = prefs.toolbar.left + 'px';
    toolbarEl.style.top = prefs.toolbar.top + 'px';
    toolbarEl.style.right = 'auto';
  }
  (function enableToolbar() {
    let drag = null;
    let suppressClick = false;
    toolbarEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button[data-toggle]')) return;
      const r = toolbarEl.getBoundingClientRect();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false };
      try { toolbarEl.setPointerCapture(e.pointerId); } catch {}
    });
    toolbarEl.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      const r = toolbarEl.getBoundingClientRect();
      const left = Math.min(window.innerWidth - 30, Math.max(-r.width + 40, drag.left + dx));
      const top = Math.min(window.innerHeight - 30, Math.max(0, drag.top + dy));
      toolbarEl.style.left = left + 'px';
      toolbarEl.style.top = top + 'px';
      toolbarEl.style.right = 'auto';
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      try { toolbarEl.releasePointerCapture(e.pointerId); } catch {}
      if (drag.moved) {
        saveGeom(toolbarEl, 'toolbar');
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
      }
      drag = null;
    };
    toolbarEl.addEventListener('pointerup', end);
    toolbarEl.addEventListener('pointercancel', end);
    toolbarEl.addEventListener('click', (e) => {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
    }, true);
  })();
  function setToolsCollapsed(on) {
    toolbarEl.classList.toggle('collapsed', on);
    prefs.toolsCollapsed = on;
    savePrefs();
  }
  $('[data-role="tb-collapse"]', toolbarEl).addEventListener('click', () => setToolsCollapsed(true));
  $('[data-role="tb-expand"]', toolbarEl).addEventListener('click', () => setToolsCollapsed(false));
  setToolsCollapsed(!!prefs.toolsCollapsed);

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
  const ringLen = 2 * Math.PI * 54;
  ringEl.style.strokeDasharray = String(ringLen);
  const timerToggle = $('[data-role="timer-toggle"]', timerEl);
  const timerPreset = $('[data-role="timer-preset"]', timerEl);
  const timerCap = $('#timerCap');
  const styleBtn = $('[data-role="timer-style"]', timerEl);

  /* gentle chime when the countdown reaches zero */
  let chimeCtx = null;
  function ensureChimeCtx() {
    try {
      if (!chimeCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) chimeCtx = new AC();
      }
      if (chimeCtx && chimeCtx.state === 'suspended') chimeCtx.resume();
    } catch {}
  }
  function playChime() {
    try {
      ensureChimeCtx();
      if (!chimeCtx) return;
      const t = chimeCtx.currentTime + 0.02;
      const note = (freq, start, dur, vol) => {
        const osc = chimeCtx.createOscillator();
        const g = chimeCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(vol, start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(g);
        g.connect(chimeCtx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.05);
      };
      note(880, t, 0.5, 0.22);
      note(1318.5, t + 0.28, 0.5, 0.16);
      note(1046.5, t + 0.56, 0.75, 0.15);
      note(880, t + 1.25, 0.5, 0.18);
      note(1318.5, t + 1.53, 0.9, 0.14);
    } catch {}
  }
  function applyTimerGeom() {
    const g = prefs.timer;
    if (g) {
      if (typeof g.left === 'number') timerEl.style.left = g.left + 'px';
      if (typeof g.top === 'number') timerEl.style.top = g.top + 'px';
      if (typeof g.scale === 'number') timerScale = g.scale;
      else if (typeof g.width === 'number') timerScale = g.width / (prefs.timerStyle === 'ring' ? 300 : 268);
    }
    timerScale = Math.min(2.4, Math.max(0.8, Number(timerScale) || 1));
    timerEl.style.transform = 'scale(' + timerScale + ')';
  }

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
    styleBtn.textContent = { paper: 'Style \u00b7 Paper', glass: 'Style \u00b7 Glass', ring: 'Style \u00b7 Ring' }[timer.style] || 'Style';
    timerCap.textContent = timer.running ? 'time left' : (timer.remaining <= 0 ? 'time is up' : (timer.remaining < timer.total ? 'paused' : 'time left'));
  }
  function timerSetRunning(on) {
    if (on) {
      ensureChimeCtx();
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
    if (timer.remaining <= 0) {
      timer.running = false;
      playChime();
      timerEl.classList.add('timeup');
      setTimeout(() => timerEl.classList.remove('timeup'), 1900);
    }
    timerRender();
  }, 200);
  timerRender();
  applyTimerGeom();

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
  const artBtn = $('.mb-art', musicEl);
  if (artBtn) {
    artBtn.addEventListener('click', () => playBtn.click());
    artBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playBtn.click();
      }
    });
  }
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
    updateFullscreenUI();
    if (state.presenting) schedulePresenterCheck();
  });

  /* ---------- viewer ---------- */
  const state = { catalog: null, sets: [], viewer: null, slide: 0, count: 0, presenting: false };

  function updateFullscreenUI() {
    const fs = !!document.fullscreenElement;
    document.querySelectorAll('[data-role="fullscreen"]').forEach((b) => {
      b.title = fs ? 'Exit full screen (browser)' : 'Full screen (browser)';
      b.setAttribute('aria-label', fs ? 'Exit full screen (browser)' : 'Full screen (browser)');
      b.setAttribute('aria-pressed', fs ? 'true' : 'false');
      b.classList.toggle('is-active', fs);
    });
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
  const keyhints = $('#keyhints');
  function setHints(on) {
    if (!keyhints) return;
    keyhints.hidden = !on;
    document.querySelectorAll('[data-role="hints"]').forEach((b) => {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
  }

  function updateCounter() {
    const text = (state.count ? state.slide + 1 : 0) + ' / ' + (state.count || '–');
    const a = $('#counter');
    const b = $('#showCounter');
    if (a) a.textContent = text;
    if (b) b.textContent = text;
  }

  function closePresenterIfOpen() {
    if (!state.presenting || !state.viewer) return;
    if (document.querySelector('.pptxv-presenter')) {
      try { state.viewer.togglePresenterView(); } catch {}
    }
  }
  let presenterWatch = null;
  function schedulePresenterCheck() {
    for (const d of [60, 250, 700, 1500, 2600]) setTimeout(closePresenterIfOpen, d);
  }
  function startPresenterWatch() {
    if (presenterWatch) clearInterval(presenterWatch);
    presenterWatch = setInterval(closePresenterIfOpen, 400);
  }
  function stopPresenterWatch() {
    if (presenterWatch) { clearInterval(presenterWatch); presenterWatch = null; }
  }
  function setPresentationMode(on) {
    state.presenting = !!on;
    document.body.classList.toggle('presenting', state.presenting);
    const sb = $('#showbar');
    if (sb) sb.hidden = !state.presenting;
    if (state.presenting) {
      schedulePresenterCheck();
      startPresenterWatch();
    } else {
      stopPresenterWatch();
      setHints(false);
    }
  }
  function exitPresentation() {
    try { state.viewer && state.viewer.exitPresentation(); } catch {}
  }
  async function startPresentation({ restart = false } = {}) {
    if (state.presenting || !state.viewer) return;
    if (restart) { try { state.viewer.goToSlide(0); } catch {} }
    try {
      await state.viewer.enterPresentation();
    } catch (e) {
      console.warn('presentation:', e);
    }
    schedulePresenterCheck();
  }
  function isTextTarget(t) {
    if (!t) return false;
    if (t.isContentEditable) return true;
    if (t.tagName === 'TEXTAREA') return true;
    if (t.tagName === 'INPUT') {
      const ty = (t.getAttribute('type') || 'text').toLowerCase();
      return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color'].includes(ty);
    }
    return false;
  }
  // Presenter remotes are keyboards: they send PageDown/PageUp (sometimes the
  // arrow keys or Space). Handle those ourselves so they still navigate when a
  // timer control happens to hold focus.
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (state.presenting) {
        e.preventDefault();
        e.stopPropagation();
        exitPresentation();
      } else if (keyhints && !keyhints.hidden) {
        setHints(false);
      }
      return;
    }
    if (!state.presenting || !state.viewer) return;
    if (isTextTarget(e.target)) return;
    const k = e.key;
    let action = '';
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === 'n' || k === 'N') action = 'next';
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace' || k === 'p' || k === 'P') action = 'prev';
    else if (k === ' ' || k === 'Spacebar') action = e.shiftKey ? 'prev' : 'next';
    else if (k === 'Home') action = 'first';
    else if (k === 'End') action = 'last';
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (action === 'next') state.viewer.next();
      else if (action === 'prev') state.viewer.prev();
      else if (action === 'first') state.viewer.goToSlide(0);
      else if (action === 'last') state.viewer.goToSlide(Math.max(0, (state.count || 1) - 1));
    } catch {}
  }, true);
  // Many remotes have a Start/Stop button that sends F5 (from the first slide)
  // or Shift+F5 (from the current slide). In a browser F5/S-F5 normally reloads;
  // map it to starting the show instead.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F5' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTextTarget(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    if (state.presenting) return;
    startPresentation({ restart: !e.shiftKey });
  }, true);
  window.addEventListener('keydown', (e) => {
    if (isTextTarget(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      if (state.presenting) exitPresentation();
      else startPresentation();
    } else if (e.key === '?') {
      e.preventDefault();
      setHints(keyhints ? keyhints.hidden : false);
    }
  });
  window.addEventListener('keydown', (e) => {
    if (!state.presenting) return;
    const k = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && !e.altKey) {
      if (['p', 'l', 'a', 'e', 'm', 'h', 's'].includes(k.toLowerCase())) {
        e.preventDefault();
        e.stopPropagation();
      }
    } else if (!ctrl && !e.shiftKey && !e.altKey) {
      if (['e', 'j', 's', 'b', 'w', '.', ',', 'F10', 'ContextMenu'].includes(k)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  }, true);
  $('#viewer').addEventListener('contextmenu', (e) => {
    if (state.presenting) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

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
      googleFonts: false,
      fileName: set.title || 'presentation.pptx',
      onLoad: (info) => {
        state.count = (info && info.slideCount) || 0;
        updateCounter();
      },
      onSlideChange: (i) => {
        state.slide = Number(i) || 0;
        updateCounter();
      },
      onPresentationChange: (presenting) => setPresentationMode(presenting),
      onError: (msg) => console.warn('viewer:', msg),
    });
    state.viewer = viewer;
    window.__present = { state, timer, music, get viewer() { return state.viewer; } };

    $('#prev').addEventListener('click', () => viewer.prev());
    $('#next').addEventListener('click', () => viewer.next());
    $('#present').addEventListener('click', () => startPresentation());
    const showbar = $('#showbar');
    $('[data-role="show-prev"]', showbar).addEventListener('click', () => viewer.prev());
    $('[data-role="show-next"]', showbar).addEventListener('click', () => viewer.next());
    $('[data-role="show-exit"]', showbar).addEventListener('click', exitPresentation);
    document.querySelectorAll('[data-role="fullscreen"]').forEach((b) => b.addEventListener('click', toggleFullscreen));
    document.querySelectorAll('[data-role="hints"]').forEach((b) => b.addEventListener('click', () => setHints(keyhints ? keyhints.hidden : false)));
    updateFullscreenUI();
    setHints(false);
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('button, [role="button"]');
      if (b) setTimeout(() => { try { b.blur(); } catch {} }, 0);
    });
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type === 'range'))) {
        setTimeout(() => { try { t.blur(); } catch {} }, 0);
      }
    });
  }

  init();
})();
