import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { loadSqliteFile, saveSqliteFile } from './audioStore'
import type { DayCount, Entry } from '../types'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  date TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  audio_path TEXT NOT NULL,
  audio_mime TEXT NOT NULL,
  raw_transcript TEXT NOT NULL,
  journal_markdown TEXT NOT NULL,
  model TEXT NOT NULL,
  language TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_date_created
  ON entries (date, created_at);
`

let sqlModule: SqlJsStatic | null = null
let db: Database | null = null

async function getSql(): Promise<SqlJsStatic> {
  if (!sqlModule) {
    sqlModule = await initSqlJs({ locateFile: () => wasmUrl })
  }
  return sqlModule
}

async function persist(): Promise<void> {
  if (!db) return
  await saveSqliteFile(db.export())
}

function rowToEntry(row: Record<string, unknown>): Entry {
  return {
    id: String(row.id),
    createdAt: String(row.created_at),
    date: String(row.date),
    durationMs: Number(row.duration_ms),
    audioPath: String(row.audio_path),
    audioMime: String(row.audio_mime),
    rawTranscript: String(row.raw_transcript),
    journalMarkdown: String(row.journal_markdown),
    model: String(row.model),
    language: String(row.language),
  }
}

function queryAll(sql: string, params: Array<string | number> = []): Record<string, unknown>[] {
  if (!db) throw new Error('SQLite henüz açılmadı')
  const stmt = db.prepare(sql)
  stmt.bind(params)
  const rows: Record<string, unknown>[] = []
  while (stmt.step()) {
    rows.push(stmt.getAsObject())
  }
  stmt.free()
  return rows
}

export async function openJournalDb(): Promise<void> {
  const SQL = await getSql()
  const saved = await loadSqliteFile()
  db = saved ? new SQL.Database(saved) : new SQL.Database()
  db.run(SCHEMA)
  await persist()
}

export async function insertEntry(entry: Entry): Promise<void> {
  if (!db) throw new Error('SQLite henüz açılmadı')
  db.run(
    `INSERT INTO entries (
      id, created_at, date, duration_ms, audio_path, audio_mime,
      raw_transcript, journal_markdown, model, language
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.createdAt,
      entry.date,
      entry.durationMs,
      entry.audioPath,
      entry.audioMime,
      entry.rawTranscript,
      entry.journalMarkdown,
      entry.model,
      entry.language,
    ],
  )
  await persist()
}

export function listEntries(): Entry[] {
  return queryAll(
    `SELECT * FROM entries ORDER BY created_at DESC`,
  ).map(rowToEntry)
}

export function listEntriesByDate(date: string): Entry[] {
  return queryAll(
    `SELECT * FROM entries WHERE date = ? ORDER BY created_at ASC`,
    [date],
  ).map(rowToEntry)
}

export function listEntriesByDateRange(startDate: string, endDate: string): Entry[] {
  return queryAll(
    `SELECT * FROM entries
     WHERE date >= ? AND date <= ?
     ORDER BY date ASC, created_at ASC`,
    [startDate, endDate],
  ).map(rowToEntry)
}

export function countEntriesByMonth(year: number, month: number): DayCount[] {
  const prefix = `${year}-${String(month).padStart(2, '0')}`
  return queryAll(
    `SELECT date, COUNT(*) AS count
     FROM entries
     WHERE date LIKE ?
     GROUP BY date
     ORDER BY date`,
    [`${prefix}-%`],
  ).map((row) => ({
    date: String(row.date),
    count: Number(row.count),
  }))
}
