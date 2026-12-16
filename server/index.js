import express from 'express';
import multer from 'multer';
import compression from 'compression';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, seedFromCatalog } from './db.js';
import { createStorage, makeKey, mimeFor } from './storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnvFile(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch {}
}
loadEnvFile(path.join(ROOT, '.env'));
loadEnvFile(path.join(ROOT, '.env.local'));
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(ADMIN_PASSWORD).digest('hex');
const COOKIE = 'akeel_admin';

if (!process.env.ADMIN_PASSWORD) {
  console.warn('[warn] ADMIN_PASSWORD not set — using "changeme"');
}

const db = openDb(DATA_DIR);
if (process.env.SEED_FROM_CATALOG !== '0') {
  seedFromCatalog(db, path.join(ROOT, 'public', 'catalog.json'));
}
const storage = createStorage({ ...process.env, DATA_DIR });

const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 500 * 1024 * 1024 },
});

/* ---------------- auth ---------------- */
const token = crypto.createHmac('sha256', SESSION_SECRET).update('admin').digest('hex');

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

function isAdmin(req) {
  const got = readCookie(req, COOKIE);
  if (!got || got.length !== token.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(token));
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'not logged in' });
  next();
}

function setCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 30}`
  );
}

/* ---------------- catalog ---------------- */
function publicCatalog() {
  const scenes = db.prepare('SELECT * FROM scenes ORDER BY sort, created_at').all();
  const tracks = db.prepare('SELECT * FROM tracks ORDER BY sort, created_at').all();
  const byScene = new Map();
  for (const t of tracks) {
    if (!byScene.has(t.scene_id)) byScene.set(t.scene_id, []);
    byScene.get(t.scene_id).push({ file: t.url, title: t.title, seconds: t.seconds });
  }
  return {
    version: 1,
    title: 'Classroom',
    moods: scenes.map((s) => ({
      id: s.id,
      label: s.label,
      note: s.note,
      video: s.video || null,
      image: s.image || null,
      segments: byScene.get(s.id) || [],
    })),
    decks: db.prepare('SELECT id, title, url FROM decks ORDER BY created_at DESC').all(),
  };
}

function adminCatalog() {
  const scenes = db.prepare('SELECT * FROM scenes ORDER BY sort, created_at').all();
  const tracks = db.prepare('SELECT * FROM tracks ORDER BY sort, created_at').all();
  return scenes.map((s) => ({
    ...s,
    tracks: tracks
      .filter((t) => t.scene_id === s.id)
      .map((t) => ({ id: t.id, title: t.title, url: t.url, seconds: t.seconds, sort: t.sort })),
  }));
}

const slug = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/* ---------------- public api ---------------- */
app.get('/api/catalog', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(publicCatalog());
});

app.post('/api/auth/login', (req, res) => {
  const pass = String(req.body?.password || '');
  const a = Buffer.from(pass);
  const b = Buffer.from(ADMIN_PASSWORD);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) return res.status(401).json({ error: 'wrong password' });
  setCookie(res);
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => res.json({ admin: isAdmin(req) }));

/* ---------------- admin api ---------------- */
app.get('/api/admin/catalog', requireAdmin, (req, res) => res.json(adminCatalog()));

/* ---------------- decks (presentations) ---------------- */
const PPT_EXT = /\.(pptx|ppt)$/i;

app.get('/api/admin/decks', requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM decks ORDER BY created_at DESC').all());
});

app.post('/api/admin/decks', requireAdmin, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    if (!PPT_EXT.test(req.file.originalname)) return res.status(400).json({ error: 'Only .pptx or .ppt files' });
    const key = makeKey('deck', 'decks', req.file.originalname);
    const url = await storage.put(key, req.file.buffer, mimeFor(req.file.originalname));
    const title = String(req.body.title || req.file.originalname.replace(PPT_EXT, '')).slice(0, 200);
    const info = db
      .prepare('INSERT INTO decks (title, url, bytes, created_at) VALUES (?, ?, ?, ?)')
      .run(title, url, req.file.size, Date.now());
    res.json({ id: Number(info.lastInsertRowid), title, url });
  } catch (e) {
    next(e);
  }
});

app.patch('/api/admin/decks/:id', requireAdmin, (req, res) => {
  const d = db.prepare('SELECT * FROM decks WHERE id = ?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Not found' });
  const title = String(req.body.title ?? d.title).slice(0, 200);
  db.prepare('UPDATE decks SET title = ? WHERE id = ?').run(title, d.id);
  res.json({ ok: true });
});

app.delete('/api/admin/decks/:id', requireAdmin, async (req, res) => {
  const d = db.prepare('SELECT * FROM decks WHERE id = ?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Not found' });
  db.prepare('DELETE FROM decks WHERE id = ?').run(d.id);
  try { await storage.remove(d.url); } catch {}
  res.json({ ok: true });
});

app.post('/api/admin/scenes', requireAdmin, (req, res) => {
  const label = String(req.body?.label || '').trim();
  if (!label) return res.status(400).json({ error: 'label required' });
  const id = slug(req.body?.id || label);
  if (!id) return res.status(400).json({ error: 'id required' });
  const exists = db.prepare('SELECT 1 FROM scenes WHERE id = ?').get(id);
  if (exists) return res.status(409).json({ error: `scene "${id}" already exists` });
  const nextSort = (db.prepare('SELECT MAX(sort) AS m FROM scenes').get().m ?? -1) + 1;
  db.prepare(
    'INSERT INTO scenes (id, label, note, sort, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, label, String(req.body?.note || ''), nextSort, Date.now());
  res.json({ ok: true, id });
});

app.patch('/api/admin/scenes/:id', requireAdmin, (req, res) => {
  const s = db.prepare('SELECT * FROM scenes WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such scene' });
  const label = req.body?.label !== undefined ? String(req.body.label) : s.label;
  const note = req.body?.note !== undefined ? String(req.body.note) : s.note;
  db.prepare('UPDATE scenes SET label = ?, note = ? WHERE id = ?').run(label, note, s.id);
  res.json({ ok: true });
});

app.delete('/api/admin/scenes/:id', requireAdmin, async (req, res) => {
  const s = db.prepare('SELECT * FROM scenes WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such scene' });
  const tracks = db.prepare('SELECT url FROM tracks WHERE scene_id = ?').all(s.id);
  await Promise.all([
    s.video ? storage.remove(s.video) : null,
    ...tracks.map((t) => storage.remove(t.url)),
  ]);
  db.prepare('DELETE FROM scenes WHERE id = ?').run(s.id);
  res.json({ ok: true });
});

app.post('/api/admin/scenes/order', requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const tx = db.transaction(() => {
    ids.forEach((id, i) => db.prepare('UPDATE scenes SET sort = ? WHERE id = ?').run(i, id));
  });
  tx();
  res.json({ ok: true });
});

app.post('/api/admin/scenes/:id/video', requireAdmin, upload.single('file'), async (req, res) => {
  const s = db.prepare('SELECT * FROM scenes WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such scene' });
  if (!req.file) return res.status(400).json({ error: 'file required' });
  const key = makeKey('video', s.id, req.file.originalname);
  const url = await storage.put(key, req.file.buffer, mimeFor(req.file.originalname));
  if (s.video) await storage.remove(s.video);
  db.prepare('UPDATE scenes SET video = ?, video_title = ? WHERE id = ?')
    .run(url, String(req.body?.title || ''), s.id);
  res.json({ ok: true, url });
});

app.delete('/api/admin/scenes/:id/video', requireAdmin, async (req, res) => {
  const s = db.prepare('SELECT * FROM scenes WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such scene' });
  if (s.video) await storage.remove(s.video);
  db.prepare("UPDATE scenes SET video = '', video_title = '' WHERE id = ?").run(s.id);
  res.json({ ok: true });
});

app.post('/api/admin/scenes/:id/tracks', requireAdmin, upload.array('files', 100), async (req, res) => {
  const s = db.prepare('SELECT * FROM scenes WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such scene' });
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'files required' });
  let titles = [];
  try { titles = JSON.parse(String(req.body?.titles || '[]')); } catch {}
  let durations = [];
  try { durations = JSON.parse(String(req.body?.durations || '[]')); } catch {}
  let sort = (db.prepare('SELECT MAX(sort) AS m FROM tracks WHERE scene_id = ?').get(s.id).m ?? -1) + 1;
  const added = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const key = makeKey('audio', s.id, f.originalname);
    const url = await storage.put(key, f.buffer, mimeFor(f.originalname));
    const title = String(titles[i] || path.parse(f.originalname).name);
    const seconds = Number(durations[i] || 0) || 0;
    const info = db.prepare(
      'INSERT INTO tracks (scene_id, title, url, seconds, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(s.id, title, url, seconds, sort++, Date.now());
    added.push({ id: Number(info.lastInsertRowid), title, url, seconds });
  }
  res.json({ ok: true, added });
});

app.patch('/api/admin/tracks/:id', requireAdmin, (req, res) => {
  const t = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!t) return res.status(404).json({ error: 'no such track' });
  const title = req.body?.title !== undefined ? String(req.body.title) : t.title;
  db.prepare('UPDATE tracks SET title = ? WHERE id = ?').run(title, t.id);
  res.json({ ok: true });
});

app.delete('/api/admin/tracks/:id', requireAdmin, async (req, res) => {
  const t = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!t) return res.status(404).json({ error: 'no such track' });
  await storage.remove(t.url);
  db.prepare('DELETE FROM tracks WHERE id = ?').run(t.id);
  res.json({ ok: true });
});

app.post('/api/admin/scenes/:id/tracks/order', requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const tx = db.transaction(() => {
    ids.forEach((id, i) => db.prepare('UPDATE tracks SET sort = ? WHERE id = ?').run(i, id));
  });
  tx();
  res.json({ ok: true });
});

/* ---------------- static ---------------- */
if (storage.kind === 'local') {
  app.use('/media', express.static(storage.mediaDir, { fallthrough: false }));
}
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  setHeaders(res, filePath) {
    if (filePath.includes(`${path.sep}vendor${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    }
  },
}));

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: err.message || 'server error' });
});

app.listen(PORT, () => {
  console.log(`akeel listening on :${PORT}  storage=${storage.kind}  data=${DATA_DIR}`);
});
