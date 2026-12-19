// SQLite lokal lewat node:sqlite (pola yang sama dengan Rin Studio, D-77).
// Hanya diimpor dari kode server (route handler / server component).
import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

export const DATA_DIR = process.env.HARNESS_DATA_DIR || path.join(process.cwd(), "data")

const g = globalThis as unknown as { __harnessDb?: DatabaseSync }

export function getDb(): DatabaseSync {
  if (g.__harnessDb) return g.__harnessDb
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })
  const file = path.join(DATA_DIR, "harness.db")
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,           -- sha256 dari token cookie, token aslinya tidak disimpan
      created_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      user_agent TEXT
    );
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'worker',   -- orchestrator | worker
      skills TEXT NOT NULL DEFAULT '[]',     -- JSON array kata kunci
      model TEXT,                            -- NULL = model default dari Settings
      sprite TEXT NOT NULL,                  -- JSON {hair, shirt, skin, desk}
      app TEXT,                              -- id aplikasi yang terhubung, bila ada
      paused INTEGER NOT NULL DEFAULT 0,
      session_id TEXT,                       -- sesi CLI untuk melanjutkan percakapan
      session_provider TEXT,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL,                  -- queued | running | done | failed
      progress REAL NOT NULL DEFAULT 0,
      steps INTEGER NOT NULL DEFAULT 0,
      tools TEXT NOT NULL DEFAULT '[]',
      provider TEXT,
      model TEXT,
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL,
      error TEXT,
      message_id INTEGER,
      created_at INTEGER NOT NULL,
      started_at INTEGER,
      ended_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS tasks_created ON tasks (created_at);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL,                    -- user | agent | sys
      agent_id TEXT,
      task_id INTEGER,
      text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'done',   -- streaming | done | error
      created_at INTEGER NOT NULL
    );
  `)
  // Migrasi kolom (Tahap 3). ALTER TABLE ADD COLUMN aman diulang karena dicek dulu.
  const addColumn = (table: string, col: string, def: string) => {
    const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`)
  }
  addColumn("agents", "access", "TEXT NOT NULL DEFAULT 'web'")
  addColumn("agents", "workdir", "TEXT")
  addColumn("agents", "app_tools", "TEXT NOT NULL DEFAULT '[]'")
  addColumn("agents", "skill_ids", "TEXT NOT NULL DEFAULT '[]'")
  addColumn("tasks", "kind", "TEXT NOT NULL DEFAULT 'user'")
  addColumn("tasks", "parent_id", "INTEGER")
  addColumn("tasks", "files", "TEXT NOT NULL DEFAULT '[]'")
  db.exec("CREATE INDEX IF NOT EXISTS tasks_parent ON tasks (parent_id)")
  addColumn("tasks", "attempts", "INTEGER NOT NULL DEFAULT 0")
  // Memory per agent (Tahap 8a). agent_id 'team' = dibagi ke semua agent. Pencarian pakai skor kata kunci di JS
  // (src/lib/memory.ts): maks 60 baris per agent, jadi tidak perlu FTS5 beserta trigger sinkronnya.
  db.exec(`
    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY,
      agent_id TEXT NOT NULL,
      kind TEXT NOT NULL,              -- fact | pref | lesson
      text TEXT NOT NULL,              -- maks 240 karakter, satu hal saja
      norm TEXT NOT NULL,              -- huruf kecil tanpa tanda baca: untuk dedup
      pinned INTEGER NOT NULL DEFAULT 0,
      uses INTEGER NOT NULL DEFAULT 0, -- berapa kali disuntik
      task_id INTEGER,                 -- asal
      created_at INTEGER NOT NULL,
      last_used INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS memories_dedup ON memories (agent_id, norm);
  `)
  // Konfirmasi sebelum agent menulis (docs/KONFIRMASI.md). agents.confirm: 1 = selalu tanya (bawaan).
  db.exec(`
    CREATE TABLE IF NOT EXISTS approvals (
      id INTEGER PRIMARY KEY,
      task_id INTEGER NOT NULL,
      agent_id TEXT NOT NULL,
      tool TEXT NOT NULL,              -- Write | Edit | MultiEdit | NotebookEdit
      path TEXT,                       -- relatif ke folder kerja
      preview TEXT NOT NULL,           -- ringkasan perubahan, maks 4 KB
      status TEXT NOT NULL,            -- pending | allowed | denied | expired
      note TEXT,
      created_at INTEGER NOT NULL,
      decided_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS approvals_task ON approvals (task_id);
  `)
  addColumn("agents", "confirm", "INTEGER NOT NULL DEFAULT 1")
  // Instruksi tambahan dari pengguna untuk satu agent (mis. "jawab ringkas"), masuk ke system prompt.
  addColumn("agents", "instructions", "TEXT NOT NULL DEFAULT ''")
  recoverTasks(db)
  try {
    fs.chmodSync(file, 0o600)
  } catch {}
  g.__harnessDb = db
  return db
}

/** Catatan yang ditambahkan ke prompt saat tugas diulang setelah terputus. */
export const RESUME_NOTE = "(Catatan harness: run sebelumnya untuk tugas ini terputus karena server dimulai ulang. Periksa dulu pekerjaan yang mungkin sudah setengah jadi, jangan mengulang perubahan yang sudah ada, lalu selesaikan.)\n\n"
export const MAX_ATTEMPTS = 2

/**
 * Proses CLI tidak selamat dari restart server. Tugas antre tetap antre; tugas yang sedang berjalan
 * diulang otomatis (maks MAX_ATTEMPTS kali) dengan catatan agar agent memeriksa pekerjaan setengah jadi.
 */
export function recoverTasks(db: DatabaseSync, now = Date.now()) {
  db.prepare("UPDATE tasks SET status = 'failed', error = 'Terputus karena server dimulai ulang (sudah diulang ' || attempts || ' kali)', ended_at = ? WHERE status = 'running' AND attempts >= ?").run(now, MAX_ATTEMPTS)
  db.prepare(
    "UPDATE tasks SET status = 'queued', attempts = attempts + 1, progress = 0, steps = 0, error = NULL, started_at = NULL, prompt = CASE WHEN substr(prompt, 1, ?) = ? THEN prompt ELSE ? || prompt END WHERE status = 'running'",
  ).run(RESUME_NOTE.length, RESUME_NOTE, RESUME_NOTE)
  db.prepare("UPDATE messages SET status = 'error', text = CASE WHEN text = '' THEN 'Terputus karena server dimulai ulang.' ELSE text || '\n\n**Terputus** karena server dimulai ulang.' END WHERE status = 'streaming'").run()
}

export function getSetting<T>(key: string): T | null {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined
  if (!row) return null
  try {
    return JSON.parse(row.value) as T
  } catch {
    return null
  }
}

export function setSetting(key: string, value: unknown) {
  getDb()
    .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .run(key, JSON.stringify(value), Date.now())
}
