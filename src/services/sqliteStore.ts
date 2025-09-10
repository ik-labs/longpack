import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { config } from '../config';
import { MemoryItem } from '../schemas';

let db: Database.Database | null = null;

function ensureDB(): Database.Database {
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
  if (!db) {
    db = new Database(path.join(config.dataDir, 'longpack.db'));
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        metadata TEXT,
        pinned INTEGER DEFAULT 0,
        salience REAL DEFAULT 0,
        tags TEXT,
        created_at INTEGER,
        updated_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS policy (
        key TEXT PRIMARY KEY,
        value REAL
      );
    `);
  }
  return db;
}

export function upsertMemories(items: MemoryItem[]): string[] {
  const d = ensureDB();
  const now = Date.now();
  const ids: string[] = [];
  const stmt = d.prepare(`INSERT INTO memories (id, content, metadata, pinned, salience, tags, created_at, updated_at)
    VALUES (@id, @content, @metadata, @pinned, @salience, @tags, @created_at, @updated_at)
    ON CONFLICT(id) DO UPDATE SET
      content=excluded.content,
      metadata=excluded.metadata,
      pinned=excluded.pinned,
      salience=excluded.salience,
      tags=excluded.tags,
      updated_at=excluded.updated_at`);
  const tx = d.transaction((arr: MemoryItem[]) => {
    for (const it of arr) {
      const id = it.id || randomUUID();
      ids.push(id);
      stmt.run({
        id,
        content: it.content,
        metadata: JSON.stringify(it.metadata || {}),
        pinned: it.pinned ? 1 : 0,
        salience: it.salience || 0,
        tags: JSON.stringify(it.tags || []),
        created_at: it.createdAt || now,
        updated_at: now,
      });
    }
  });
  tx(items);
  return ids;
}

export function retrieveMemories(params: { query?: string; limit?: number; tags?: string[] }): MemoryItem[] {
  const d = ensureDB();
  const rows = d.prepare(`SELECT * FROM memories ORDER BY updated_at DESC LIMIT ?`).all(params.limit || 10);
  return rows.map(r => ({
    id: r.id,
    content: r.content,
    metadata: JSON.parse(r.metadata || '{}'),
    pinned: !!r.pinned,
    salience: r.salience || 0,
    tags: JSON.parse(r.tags || '[]'),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function getAllMemories(): MemoryItem[] {
  const d = ensureDB();
  const rows = d.prepare(`SELECT * FROM memories`).all();
  return rows.map(r => ({
    id: r.id,
    content: r.content,
    metadata: JSON.parse(r.metadata || '{}'),
    pinned: !!r.pinned,
    salience: r.salience || 0,
    tags: JSON.parse(r.tags || '[]'),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function updatePolicy(values: Partial<Record<'recency'|'pinned'|'salience'|'semantic'|'dedup', number>>) {
  const d = ensureDB();
  const stmt = d.prepare(`INSERT INTO policy (key, value) VALUES (@key, @value)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`);
  const tx = d.transaction((entries: [string, number][]) => {
    for (const [key, value] of entries) stmt.run({ key, value });
  });
  tx(Object.entries(values) as any);
}

export function readPolicy(): Record<string, number> {
  const d = ensureDB();
  const rows = d.prepare(`SELECT key, value FROM policy`).all();
  return Object.fromEntries(rows.map((r: any) => [r.key, r.value]));
}
