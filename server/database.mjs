import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const dataDir = process.env.DATA_DIR || '/data';

export function openDatabase() {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dataDir, 'workbench.sqlite'), { timeout: 5000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS projects (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      board TEXT NOT NULL,
      firmware TEXT NOT NULL,
      status TEXT NOT NULL,
      pins TEXT NOT NULL,
      notes TEXT NOT NULL,
      updated TEXT NOT NULL,
      pin_map TEXT NOT NULL DEFAULT '[]'
    ) STRICT;
    CREATE TABLE IF NOT EXISTS photos (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      jpeg BLOB NOT NULL,
      PRIMARY KEY (project_id, id)
    ) STRICT;
  `);
  const pinMapColumn = db.prepare("SELECT 1 FROM pragma_table_info('projects') WHERE name='pin_map'");
  if (!pinMapColumn.get()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!pinMapColumn.get()) {
        db.exec("ALTER TABLE projects ADD COLUMN pin_map TEXT NOT NULL DEFAULT '[]'");
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      db.close();
      throw error;
    }
  }
  return db;
}
