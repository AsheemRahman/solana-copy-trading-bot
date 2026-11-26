import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { settings } from "../config/settings.js";

fs.mkdirSync(path.dirname(settings.sqlitePath), { recursive: true });

const db = new Database(settings.sqlitePath);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS processed_signatures (
    signature TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    token_mint TEXT,
    detected_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    note TEXT
  );

  CREATE TABLE IF NOT EXISTS copy_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_signature TEXT NOT NULL UNIQUE,
    token_mint TEXT NOT NULL,
    amount_lamports TEXT NOT NULL,
    status TEXT NOT NULL,
    jupiter_signature TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const insertSeen = db.prepare(`
  INSERT OR IGNORE INTO processed_signatures(signature, status, token_mint, note)
  VALUES (?, 'seen', ?, ?)
`);
const updateStatus = db.prepare(`
  UPDATE processed_signatures
  SET status = ?, token_mint = COALESCE(?, token_mint), note = ?, updated_at = datetime('now')
  WHERE signature = ?
`);
const insertAttempt = db.prepare(`
  INSERT OR IGNORE INTO copy_attempts(source_signature, token_mint, amount_lamports, status)
  VALUES (?, ?, ?, ?)
`);
const countToday = db.prepare(`
  SELECT COUNT(*) AS count FROM copy_attempts
  WHERE date(created_at) = date('now')
`);
const updateAttempt = db.prepare(`
  UPDATE copy_attempts SET status = ?, jupiter_signature = ?
  WHERE source_signature = ?
`);

export function markSeen(signature: string, mint: string | null, note: string): boolean {
  return insertSeen.run(signature, mint, note).changes === 1;
}

export function setSignatureStatus(
  signature: string,
  status: string,
  mint: string | null,
  note: string,
): void {
  updateStatus.run(status, mint, note, signature);
}

export function addLiveAttempt(
  sourceSignature: string,
  mint: string,
  amountLamports: string,
): boolean {
  return insertAttempt.run(sourceSignature, mint, amountLamports, "submitted").changes === 1;
}

export function updateLiveAttempt(sourceSignature: string, status: string, jupiterSignature: string | null): void {
  updateAttempt.run(status, jupiterSignature, sourceSignature);
}

export function getTodayLiveAttempts(): number {
  return Number((countToday.get() as { count: number }).count);
}

export function closeDatabase(): void {
  db.close();
}
