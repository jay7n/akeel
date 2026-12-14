(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const ui = {
    moodName: $('#moodName'),
    playBtn: $('#playBtn'),
    glyph: $('#glyph'),
    track: $('#track'),
    wave: $('#wave'),
    moods: $('#moods'),
    vol: $('#vol'),
    bgv: $('#bgv'),
  };

  const FADE = 3.5;       // crossfade length, seconds
  const FADE_IN = 1.2;
  const nodes = [new Audio(), new Audio()];
  nodes.forEach(n => { n.preload = 'auto'; });

  /* live spectrum (Web Audio). Created on the first play gesture. */
  let actx = null;
  const analysers = [null, null];
  const specBars = new Float32Array(72);
  let specBuf = null;

  function ensureAudioGraph() {
    if (actx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      nodes.forEach((el, i) => {
        const src = actx.createMediaElementSource(el);
        const an = actx.createAnalyser();
        an.fftSize = 512;
        an.smoothingTimeConstant = 0.78;
        src.connect(an);
        an.connect(actx.destination);
        analysers[i] = an;
      });
    } catch (e) {
      console.warn('audio graph failed', e);
      actx = null;
    }
  }

  const state = {
    catalog: null,
    mood: null,
    queue: [],
    qi: 0,
    last: null,
    playing: false,
    active: 0,
    fading: false,
    vol: 0.6,
    blobs: new Map(),
    blobData: new Map(),
    peaks: new Map(),
    wavePeaks: null,
    loading: false,
  };

  const setTrack = t => { ui.track.textContent = t; };

  function setGlyph(playing) {
    ui.glyph.innerHTML = playing ? '&#10074;&#10074;' : '&#9654;';
    ui.playBtn.classList.toggle('is-playing', playing);
    ui.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  /* ---------- media ---------- */
  async function loadBlobs(mood) {
    await Promise.all(mood.segments.map(async seg => {
      if (state.blobs.has(seg.file)) return;
      try {
        const res = await fetch(seg.file, { mode: 'cors' });
        if (!res.ok) throw new Error(res.status);
        const blob = await res.blob();
        state.blobData.set(seg.file, blob);
        state.blobs.set(seg.file, URL.createObjectURL(blob));
      } catch (e) {
        console.warn('cannot load', seg.file, e);
      }
    }));
  }

  function shuffled(list, avoidFirst) {
    const a = list.filter(s => state.blobs.has(s.file));
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.length > 1 && avoidFirst && a[0].file === avoidFirst) {
      [a[0], a[1]] = [a[1], a[0]];
    }
    return a;
  }

  function buildQueue(mood) {
    state.queue = shuffled(mood.segments, state.last && state.last.file);
    state.qi = 0;
  }

  function nextSeg() {
    if (!state.queue.length) return null;
    if (state.qi >= state.queue.length) {
      state.queue = shuffled(state.queue, state.last && state.last.file);
      state.qi = 0;
    }
    return state.queue[state.qi++] || null;
  }

  function ramp(el, from, to, seconds, done) {
    const t0 = performance.now();
    const dur = Math.max(1, seconds * 1000);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step);
      else if (done) done();
    };
    requestAnimationFrame(step);
  }

  function startSegment(seg, fadeIn) {
    const src = state.blobs.get(seg.file);
    if (!src) return;
    const el = nodes[state.active];
    el.src = src;
    el.volume = fadeIn ? 0 : state.vol;
    el.play().catch(() => {});
    if (fadeIn) ramp(el, 0, state.vol, FADE_IN);
    state.last = seg;
    setTrack('');
    prepareWave(seg);
  }

  function crossfade(seg) {
    if (state.fading || !seg) return;
    const src = state.blobs.get(seg.file);
    if (!src) return;
    state.fading = true;
    const out = nodes[state.active];
    const inc = nodes[1 - state.active];
    inc.src = src;
    inc.volume = 0;
    inc.play().catch(() => {});
    ramp(inc, 0, state.vol, FADE);
    ramp(out, out.volume, 0, FADE, () => {
      out.pause();
      out.removeAttribute('src');
      state.active = 1 - state.active;
      state.fading = false;
      state.last = seg;
      setTrack('');
      prepareWave(seg);
    });
  }

  /* ---------- waveform ---------- */
  function drawWave(progress) {
    const c = ui.wave;
    if (!c) return;
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    const peaks = state.wavePeaks;
    const N = peaks ? peaks.length : 96;
    const gap = Math.max(2, Math.round(W / 260));
    const bw = Math.max(2, (W - gap * (N - 1)) / N);
    for (let i = 0; i < N; i++) {
      const v = peaks ? peaks[i] : 0.14;
      const h = Math.max(2, Math.pow(v, 0.6) * H * 0.9);
      const x = i * (bw + gap);
      const y = (H - h) / 2;
      g.fillStyle = (i + 0.5) / N <= progress ? 'rgba(42,33,24,.78)' : 'rgba(42,33,24,.22)';
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, bw, h, Math.min(bw / 2, 2));
      else g.rect(x, y, bw, h);
      g.fill();
    }
  }

  async function peaksFor(file) {
    if (state.peaks.has(file)) return state.peaks.get(file);
    const blob = state.blobData.get(file);
    if (!blob) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ac = new AC();
      const buf = await ac.decodeAudioData(await blob.arrayBuffer());
      const data = buf.getChannelData(0);
      const N = 72;
      const step = Math.floor(data.length / N) || 1;
      const out = new Float32Array(N);
      let max = 0;
      for (let i = 0; i < N; i++) {
        let m = 0;
        const start = i * step;
        const end = Math.min(data.length, start + step);
        const stride = Math.max(1, Math.floor((end - start) / 200));
        for (let j = start; j < end; j += stride) m = Math.max(m, Math.abs(data[j]));
        out[i] = m;
        if (m > max) max = m;
      }
      if (max > 0) for (let i = 0; i < N; i++) out[i] /= max;
      ac.close();
      state.peaks.set(file, out);
      return out;
    } catch (e) {
      console.warn('waveform decode failed', file, e);
      return null;
    }
  }

  async function prepareWave(seg) {
    state.wavePeaks = null;
    drawWave(0);
    const peaks = await peaksFor(seg.file);
    if (state.last && state.last.file === seg.file && peaks) {
      state.wavePeaks = peaks;
      drawWave(0);
    }
  }

  function sizeWave() {
    const c = ui.wave;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const r = c.getBoundingClientRect();
    c.width = Math.max(1, Math.floor(r.width * dpr));
    c.height = Math.max(1, Math.floor(r.height * dpr));
    drawWave(0);
  }

  function drawSpectrum() {
    const c = ui.wave;
    const an = analysers[state.active];
    if (!c || !an) return false;
    if (!specBuf || specBuf.length !== an.frequencyBinCount) specBuf = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(specBuf);
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    const N = specBars.length;
    const gap = Math.max(2, Math.round(W / 260));
    const bw = Math.max(2, (W - gap * (N - 1)) / N);
    const usable = Math.max(8, Math.floor(specBuf.length * 0.62));
    for (let i = 0; i < N; i++) {
      const lo = Math.floor(Math.pow(i / N, 1.55) * usable);
      const hi = Math.max(lo + 1, Math.floor(Math.pow((i + 1) / N, 1.55) * usable));
      let m = 0;
      for (let j = lo; j < hi && j < specBuf.length; j++) if (specBuf[j] > m) m = specBuf[j];
      const target = Math.pow(m / 255, 0.9);
      specBars[i] = Math.max(target, specBars[i] * 0.86);
      const h = Math.max(2, specBars[i] * H * 0.95);
      const x = i * (bw + gap);
      const y = H - h;
      g.fillStyle = 'rgba(42,33,24,.42)';
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, bw, h, Math.min(bw / 2, 2));
      else g.rect(x, y, bw, h);
      g.fill();
    }
    return true;
  }

  function tick() {
    const el = nodes[state.active];
    if (state.playing && !state.fading && isFinite(el.duration) && el.duration > 0) {
      const left = el.duration - el.currentTime;
      if (!drawSpectrum()) drawWave(el.currentTime / el.duration);
      if (left <= FADE + 0.15 && left > 0.3) crossfade(nextSeg());
    }
    requestAnimationFrame(tick);
  }

  /* ---------- controls ---------- */
  function togglePlay() {
    if (state.loading || !state.mood) return;
    if (!state.blobs.size) return;

    if (state.playing) {
      nodes[state.active].pause();
      state.playing = false;
      setGlyph(false);
      specBars.fill(0);
      return;
    }

    ensureAudioGraph();
    if (actx && actx.state === 'suspended') actx.resume();

    const el = nodes[state.active];
    if (el.src && !el.ended) {
      el.play().catch(() => {});
    } else {
      const seg = nextSeg();
      if (!seg) return;
      startSegment(seg, true);
    }
    state.playing = true;
    setGlyph(true);
  }

  async function selectMood(id) {
    if (state.loading) return;
    const mood = state.catalog.moods.find(m => m.id === id);
    if (!mood) return;

    const keepPlaying = state.playing;
    state.loading = true;
    state.mood = mood;
    state.playing = false;
    state.fading = false;
    setGlyph(false);
    nodes.forEach(n => { n.pause(); n.removeAttribute('src'); n.volume = 0; });

    ui.moodName.textContent = mood.label;
    [...ui.moods.children].forEach(b => b.classList.toggle('on', b.dataset.id === id));
    ui.playBtn.disabled = true;
    state.wavePeaks = null;
    drawWave(0);
    setTrack('Loading…');

    const sceneEl = document.querySelector('.scene');
    if (mood.image) sceneEl.style.backgroundImage = 'url("' + mood.image + '")';
    else sceneEl.style.backgroundImage = '';

    if (mood.video) {
      if (ui.bgv.dataset.src !== mood.video) {
        ui.bgv.dataset.src = mood.video;
        ui.bgv.src = mood.video;
      }
      ui.bgv.play().catch(() => {});
    } else {
      delete ui.bgv.dataset.src;
      ui.bgv.removeAttribute('src');
    }

    await loadBlobs(mood);
    buildQueue(mood);
    state.loading = false;

    const n = state.queue.length;
    ui.playBtn.disabled = n === 0;

    if (!n) {
      setTrack('No tracks yet');
      return;
    }
    if (keepPlaying) {
      const seg = nextSeg();
      if (seg) {
        startSegment(seg, true);
        state.playing = true;
        setGlyph(true);
      }
    } else {
      setTrack('Ready · ' + n + ' tracks');
    }
  }

  /* ---------- boot ---------- */
  async function init() {
    try {
      let res = await fetch('/api/catalog', { cache: 'no-store' });
      if (!res.ok) res = await fetch('/catalog.json', { cache: 'no-store' });
      state.catalog = await res.json();
    } catch (e) {
      setTrack('Catalog missing');
      return;
    }

    const saved = localStorage.getItem('classroom.vol');
    if (saved !== null && !isNaN(+saved)) {
      state.vol = Math.min(1, Math.max(0, +saved));
    }
    ui.vol.value = Math.round(state.vol * 100);

    state.catalog.moods.forEach(m => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill';
      b.dataset.id = m.id;
      b.textContent = m.label;
      b.addEventListener('click', () => selectMood(m.id));
      ui.moods.appendChild(b);
    });

    ui.playBtn.addEventListener('click', togglePlay);
    ui.vol.addEventListener('input', () => {
      state.vol = +ui.vol.value / 100;
      localStorage.setItem('classroom.vol', String(state.vol));
      if (!state.fading) nodes[state.active].volume = state.vol;
    });

    // safety net: if a track ends without the fade firing
    nodes.forEach(n => n.addEventListener('ended', () => {
      if (!state.playing || state.fading || n !== nodes[state.active]) return;
      const seg = nextSeg();
      if (seg) startSegment(seg, false);
      else { state.playing = false; setGlyph(false); }
    }));

    sizeWave();
    addEventListener('resize', sizeWave);
    requestAnimationFrame(tick);
    const wanted = new URLSearchParams(location.search).get('scene');
    const first = state.catalog.moods.find(m => m.id === wanted) || state.catalog.moods[0];
    await selectMood(first.id);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }

  init();
})();
