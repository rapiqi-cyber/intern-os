import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../data");
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "intern_os.db");
export const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export const JOB_STATUSES = [
  "Saved",
  "Tailored",
  "Applied",
  "Interview",
  "Offer",
  "Rejected",
];

db.exec(`
  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company TEXT NOT NULL,
    role TEXT NOT NULL,
    location TEXT DEFAULT '',
    url TEXT DEFAULT '',
    jd_text TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Saved'
      CHECK(status IN ('Saved','Tailored','Applied','Interview','Offer','Rejected')),
    date_applied TEXT DEFAULT '',
    supporting_letter_ready INTEGER NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    ai_keywords TEXT DEFAULT '[]',
    ai_requirements TEXT DEFAULT '[]',
    ai_fit_summary TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS logbook_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_date TEXT NOT NULL,
    capture_type TEXT NOT NULL DEFAULT 'text',
    language TEXT NOT NULL DEFAULT 'en',
    rough_text TEXT DEFAULT '',
    formal_entry TEXT DEFAULT '',
    skills_applied TEXT DEFAULT '',
    audio_path TEXT DEFAULT '',
    photo_path TEXT DEFAULT '',
    location_label TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

export function isFollowUpDue(status, dateApplied) {
  if (status !== "Applied" || !dateApplied) return false;
  const parsed = new Date(`${dateApplied}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  const diffMs = Date.now() - parsed.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  return diffDays > 5;
}

export function serializeJob(row) {
  if (!row) return null;
  let aiKeywords = [];
  let aiRequirements = [];
  try {
    aiKeywords = JSON.parse(row.ai_keywords || "[]");
  } catch {
    aiKeywords = [];
  }
  try {
    aiRequirements = JSON.parse(row.ai_requirements || "[]");
  } catch {
    aiRequirements = [];
  }

  return {
    id: row.id,
    company: row.company,
    role: row.role,
    location: row.location || "",
    url: row.url || "",
    jd_text: row.jd_text || "",
    status: row.status,
    date_applied: row.date_applied || "",
    supporting_letter_ready: Boolean(row.supporting_letter_ready),
    notes: row.notes || "",
    ai_keywords: Array.isArray(aiKeywords) ? aiKeywords : [],
    ai_requirements: Array.isArray(aiRequirements) ? aiRequirements : [],
    ai_fit_summary: row.ai_fit_summary || "",
    follow_up_due: isFollowUpDue(row.status, row.date_applied),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function serializeLogEntry(row) {
  if (!row) return null;
  return {
    id: row.id,
    entry_date: row.entry_date,
    capture_type: row.capture_type || "text",
    language: row.language || "en",
    rough_text: row.rough_text || "",
    formal_entry: row.formal_entry || "",
    skills_applied: row.skills_applied || "",
    audio_path: row.audio_path || "",
    photo_path: row.photo_path || "",
    location_label: row.location_label || "",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
