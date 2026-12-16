import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, 'akeel.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS scenes (
      id          TEXT PRIMARY KEY,
      label       TEXT NOT NULL,
      note        TEXT NOT NULL DEFAULT '',
      video       TEXT NOT NULL DEFAULT '',
      video_title TEXT NOT NULL DEFAULT '',
      image       TEXT NOT NULL DEFAULT '',
      sort        INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tracks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      scene_id   TEXT NOT NULL,
      title      TEXT NOT NULL DEFAULT '',
      url        TEXT NOT NULL,
      seconds    REAL NOT NULL DEFAULT 0,
      sort       INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (scene_id) REFERENCES scenes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_tracks_scene ON tracks(scene_id, sort);
    CREATE TABLE IF NOT EXISTS decks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      title      TEXT NOT NULL DEFAULT '',
      slug       TEXT NOT NULL DEFAULT '',
      url        TEXT NOT NULL DEFAULT '',
      bytes      INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deck_tracks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      deck_id    INTEGER NOT NULL,
      title      TEXT NOT NULL DEFAULT '',
      url        TEXT NOT NULL,
      seconds    REAL NOT NULL DEFAULT 0,
      sort       INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_deck_tracks ON deck_tracks(deck_id, sort);
  `);
  const deckCols = db.prepare('PRAGMA table_info(decks)').all();
  if (!deckCols.some((c) => c.name === 'slug')) {
    db.exec("ALTER TABLE decks ADD COLUMN slug TEXT NOT NULL DEFAULT ''");
  }
  return db;
}

export function seedFromCatalog(db, catalogPath) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM scenes').get().n;
  if (count > 0 || !fs.existsSync(catalogPath)) return;
  let catalog;
  try {
    catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  } catch {
    return;
  }
  const now = Date.now();
  const insertScene = db.prepare(
    `INSERT INTO scenes (id, label, note, video, image, sort, created_at)
     VALUES (@id, @label, @note, @video, @image, @sort, @created_at)`
  );
  const insertTrack = db.prepare(
    `INSERT INTO tracks (scene_id, title, url, seconds, sort, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const tx = db.transaction(() => {
    (catalog.moods || []).forEach((m, i) => {
      insertScene.run({
        id: m.id,
        label: m.label || m.id,
        note: m.note || '',
        video: m.video || '',
        image: m.image || '',
        sort: i,
        created_at: now,
      });
      (m.segments || []).forEach((s, j) => {
        insertTrack.run(m.id, s.title || '', s.file, s.seconds || 0, j, now);
      });
    });
  });
  tx();
}
