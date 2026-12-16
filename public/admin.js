(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

  const loginEl = $('#login');
  const appEl = $('#app');
  const statusEl = $('#status');
  let catalog = [];
  let decks = [];

  function setStatus(msg, ms = 2500) {
    statusEl.textContent = msg || '';
    if (msg) setTimeout(() => { if (statusEl.textContent === msg) statusEl.textContent = ''; }, ms);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, opts);
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data;
  }

  function measureDuration(file) {
    return new Promise((resolve) => {
      const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
      el.preload = 'metadata';
      const url = URL.createObjectURL(file);
      const done = (v) => { URL.revokeObjectURL(url); resolve(Number.isFinite(v) ? Math.round(v * 100) / 100 : 0); };
      el.onloadedmetadata = () => done(el.duration);
      el.onerror = () => done(0);
      el.src = url;
    });
  }

  const fmt = (s) => {
    s = Math.round(Number(s) || 0);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  /* ---------- auth ---------- */
  async function checkAuth() {
    const { admin } = await api('/api/auth/me');
    loginEl.hidden = admin;
    appEl.hidden = !admin;
    if (admin) await load();
  }

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('#password').value }),
      });
      $('#password').value = '';
      await checkAuth();
    } catch (err) {
      $('#loginError').textContent = err.message;
    }
  });

  $('#logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    await checkAuth();
  });

  /* ---------- render ---------- */
  async function load() {
    const [cat, dk] = await Promise.all([
      api('/api/admin/catalog'),
      api('/api/admin/decks'),
    ]);
    catalog = cat;
    decks = dk;
    render();
    renderDecks();
  }

  function renderDecks() {
    const root = $('#deckList');
    if (!root) return;
    root.innerHTML = '';
    if (!decks.length) {
      root.innerHTML = '<div class="deck-empty">No presentations yet — add one above.</div>';
      return;
    }
    decks.forEach((d) => root.appendChild(renderDeck(d)));
  }

  function renderDeck(d) {
    const origin = location.origin;
    const path = d.slug ? `/p/${d.slug}` : '/present.html';
    const full = origin + path;
    const card = document.createElement('div');
    card.className = 'deck';
    card.dataset.deck = d.id;
    card.innerHTML = `
      <div class="deck-head">
        <input class="deck-title" value="${esc(d.title)}" data-role="deck-title" aria-label="Presentation name"/>
        <button class="kill" data-role="delete-deck" title="Remove presentation">remove</button>
      </div>
      <div class="deck-url-row">
        <input class="deck-slug" value="${esc(d.slug)}" data-role="deck-slug" aria-label="Path"/>
        <a href="${esc(path)}" target="_blank" rel="noopener">${esc(full)}</a>
        <button class="copy" data-role="copy-url" type="button">copy url</button>
      </div>
      <div class="section-label">Presentation file</div>
      <div class="deck-pptx">
        <span class="pptx-name">${d.url ? 'PPT uploaded' : 'No PPT yet'}</span>
        <label class="file-btn">${d.url ? 'Replace PPT' : 'Upload PPT'}
          <input type="file" accept=".pptx,.ppt" data-role="pptx"/>
        </label>
        ${d.url ? '<button class="ghost" data-role="remove-pptx" type="button">Remove</button>' : ''}
      </div>
      <div class="section-label">Playlist (${d.tracks.length})</div>
      <ul class="tracks">
        ${d.tracks.map((t) => `
          <li class="track" data-track="${t.id}">
            <input value="${esc(t.title || '')}" data-role="title" aria-label="Track title"/>
            <span class="dur">${fmt(t.seconds)}</span>
            <button class="kill" data-role="delete-track" title="Remove track">remove</button>
          </li>`).join('')}
      </ul>
      <label class="file-btn">Add tracks
        <input type="file" accept="audio/*" multiple data-role="tracks"/>
      </label>
    `;

    const titleInput = $('[data-role="deck-title"]', card);
    titleInput.addEventListener('change', async () => {
      try {
        await api(`/api/admin/decks/${d.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: titleInput.value }),
        });
        setStatus('Saved');
      } catch (err) {
        setStatus('Save failed: ' + err.message, 6000);
      }
    });

    const slugInput = $('[data-role="deck-slug"]', card);
    slugInput.addEventListener('change', async () => {
      try {
        await api(`/api/admin/decks/${d.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: slugInput.value }),
        });
        setStatus('Path saved');
        await load();
      } catch (err) {
        setStatus('Save failed: ' + err.message, 6000);
      }
    });

    $('[data-role="copy-url"]', card).addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(full);
        setStatus('URL copied');
      } catch {
        setStatus('Copy failed — select the URL manually', 5000);
      }
    });

    const delBtn = $('[data-role="delete-deck"]', card);
    let armed = false;
    const disarm = () => { armed = false; delBtn.textContent = 'remove'; };
    delBtn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        delBtn.textContent = 'Sure?';
        setStatus(`Click again to delete "${d.title}"`, 4000);
        setTimeout(() => { if (armed) disarm(); }, 4000);
        return;
      }
      disarm();
      try {
        await api(`/api/admin/decks/${d.id}`, { method: 'DELETE' });
        setStatus('Presentation removed');
        await load();
      } catch (err) {
        setStatus('Remove failed: ' + err.message, 6000);
      }
    });

    $('[data-role="pptx"]', card).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const fd = new FormData();
      fd.append('file', file);
      setStatus('Uploading ' + file.name + ' — this can take a moment', 60000);
      try {
        await api(`/api/admin/decks/${d.id}/pptx`, { method: 'POST', body: fd });
        setStatus('PPT uploaded');
        await load();
      } catch (err) {
        setStatus('Upload failed: ' + err.message, 8000);
      }
    });

    const removePptx = $('[data-role="remove-pptx"]', card);
    if (removePptx) removePptx.addEventListener('click', async () => {
      try {
        await api(`/api/admin/decks/${d.id}/pptx`, { method: 'DELETE' });
        setStatus('PPT removed');
        await load();
      } catch (err) {
        setStatus('Remove failed: ' + err.message, 6000);
      }
    });

    $('[data-role="tracks"]', card).addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      setStatus('Uploading ' + files.length + ' track(s)…', 60000);
      const durations = [];
      for (const f of files) durations.push(await measureDuration(f));
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      fd.append('durations', JSON.stringify(durations));
      try {
        await api(`/api/admin/decks/${d.id}/tracks`, { method: 'POST', body: fd });
        setStatus('Tracks added');
        await load();
      } catch (err) {
        setStatus('Upload failed: ' + err.message, 8000);
      }
    });

    card.querySelectorAll('.track').forEach((li) => {
      const id = li.dataset.track;
      $('[data-role="title"]', li).addEventListener('change', async (e) => {
        try {
          await api(`/api/admin/deck-tracks/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: e.target.value }),
          });
          setStatus('Saved');
        } catch (err) {
          setStatus('Save failed: ' + err.message, 6000);
        }
      });
      $('[data-role="delete-track"]', li).addEventListener('click', async () => {
        try {
          await api(`/api/admin/deck-tracks/${id}`, { method: 'DELETE' });
          setStatus('Track removed');
          await load();
        } catch (err) {
          setStatus('Remove failed: ' + err.message, 6000);
        }
      });
    });

    return card;
  }

  const addDeckForm = $('#addDeck');
  if (addDeckForm) {
    addDeckForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/decks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: $('#newDeckTitle').value,
            slug: $('#newDeckSlug').value,
          }),
        });
        $('#newDeckTitle').value = '';
        $('#newDeckSlug').value = '';
        setStatus('Presentation added');
        await load();
      } catch (err) {
        setStatus('Add failed: ' + err.message, 6000);
      }
    });
  }

  function render() {
    const root = $('#scenes');
    root.innerHTML = '';
    if (!catalog.length) {
      root.innerHTML = '<div class="card empty">No scenes yet — add one below.</div>';
    }
    catalog.forEach((scene) => root.appendChild(renderScene(scene)));
  }

  function renderScene(scene) {
    const card = document.createElement('section');
    card.className = 'card';
    card.dataset.id = scene.id;

    card.innerHTML = `
      <div class="card-head">
        <span class="scene-id">${esc(scene.id)}</span>
        <input class="label" value="${esc(scene.label)}" data-role="label" aria-label="Scene label"/>
        <button class="iconbtn" data-role="delete-scene" title="Delete scene">×</button>
      </div>
      <input class="note" value="${esc(scene.note || '')}" placeholder="Note (shown under the label)" data-role="note"/>

      <div class="section-label">Loop video</div>
      <div class="video-wrap">
        ${scene.video
          ? `<video src="${esc(scene.video)}" muted loop playsinline autoplay></video>`
          : '<div class="video-empty">No loop yet</div>'}
        <div class="video-actions">
          <label class="file-btn">${scene.video ? 'Replace video' : 'Upload video'}
            <input type="file" accept="video/mp4,video/webm" data-role="video" />
          </label>
          ${scene.video ? '<button class="ghost" data-role="remove-video">Remove</button>' : ''}
          <button class="ghost" data-role="preview">Preview</button>
        </div>
      </div>

      <div class="section-label">Tracks (${scene.tracks.length})</div>
      <ul class="tracks">
        ${scene.tracks.map((t) => `
          <li class="track" data-track="${t.id}">
            <input value="${esc(t.title || '')}" data-role="title" aria-label="Track title"/>
            <span class="dur">${fmt(t.seconds)}</span>
            <button class="kill" data-role="delete-track" title="Remove track">remove</button>
          </li>`).join('')}
      </ul>
      <label class="file-btn" style="margin-top:12px">Add tracks
        <input type="file" accept="audio/*" multiple data-role="tracks" />
      </label>
    `;

    const label = $('[data-role="label"]', card);
    const note = $('[data-role="note"]', card);

    const saveMeta = async () => {
      await api(`/api/admin/scenes/${scene.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.value, note: note.value }),
      });
      setStatus('Saved');
    };
    label.addEventListener('change', saveMeta);
    note.addEventListener('change', saveMeta);

    // two-step delete: some embedded browsers suppress confirm() entirely
    const delBtn = $('[data-role="delete-scene"]', card);
    let armed = false;
    const disarm = () => { armed = false; delBtn.dataset.armed = ''; delBtn.textContent = '\u00d7'; delBtn.title = 'Delete scene'; };
    delBtn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        delBtn.dataset.armed = '1';
        delBtn.textContent = 'Sure?';
        delBtn.title = 'Click again to delete';
        setStatus(`Click again to delete "${scene.label}"`, 4000);
        setTimeout(() => { if (armed) disarm(); }, 4000);
        return;
      }
      disarm();
      try {
        await api(`/api/admin/scenes/${scene.id}`, { method: 'DELETE' });
        setStatus('Scene deleted');
        await load();
      } catch (err) {
        setStatus('Delete failed: ' + err.message, 5000);
      }
    });

    $('[data-role="video"]', card).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      setStatus('Uploading video…', 60000);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', file.name.replace(/\.[^.]+$/, ''));
      try {
        await api(`/api/admin/scenes/${scene.id}/video`, { method: 'POST', body: fd });
        setStatus('Video uploaded');
        await load();
      } catch (err) {
        setStatus('Upload failed: ' + err.message, 6000);
      }
    });

    $('[data-role="preview"]', card).addEventListener('click', () => {
      window.open('/?scene=' + encodeURIComponent(scene.id), '_blank');
    });

    const removeVideo = $('[data-role="remove-video"]', card);
    if (removeVideo) removeVideo.addEventListener('click', async () => {
      await api(`/api/admin/scenes/${scene.id}/video`, { method: 'DELETE' });
      setStatus('Video removed');
      await load();
    });

    $('[data-role="tracks"]', card).addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      setStatus(`Uploading ${files.length} track(s)…`, 60000);
      const durations = await Promise.all(files.map(measureDuration));
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      fd.append('titles', JSON.stringify(files.map((f) => f.name.replace(/\.[^.]+$/, ''))));
      fd.append('durations', JSON.stringify(durations));
      try {
        await api(`/api/admin/scenes/${scene.id}/tracks`, { method: 'POST', body: fd });
        setStatus('Tracks added');
        await load();
      } catch (err) {
        setStatus('Upload failed: ' + err.message, 6000);
      }
    });

    card.querySelectorAll('.track').forEach((li) => {
      const id = li.dataset.track;
      $('[data-role="title"]', li).addEventListener('change', async (e) => {
        await api(`/api/admin/tracks/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: e.target.value }),
        });
        setStatus('Saved');
      });
      $('[data-role="delete-track"]', li).addEventListener('click', async () => {
        await api(`/api/admin/tracks/${id}`, { method: 'DELETE' });
        setStatus('Track removed');
        await load();
      });
    });

    return card;
  }

  /* ---------- add scene ---------- */
  $('#addScene').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: $('#newLabel').value,
          id: $('#newId').value,
          note: $('#newNote').value,
        }),
      });
      $('#newLabel').value = '';
      $('#newId').value = '';
      $('#newNote').value = '';
      setStatus('Scene added');
      await load();
    } catch (err) {
      setStatus(err.message, 5000);
    }
  });

  checkAuth().catch((err) => {
    $('#loginError').textContent = err.message;
  });
})();
