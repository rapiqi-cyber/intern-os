import { openDB } from "idb";

const DB_NAME = "intern-os-logbook";
const DB_VERSION = 1;
const STORE_NAME = "entries";

export const APP_PIN_STORAGE_KEY = "intern_os_app_pin";
export const STUDENT_META_STORAGE_KEY = "intern_os_student_meta";

export const DEFAULT_STUDENT_META = {
  name: "Danish Rafiqi bin Kamarul Nizam",
  matric: "2418551",
  programme: "B.Eng (Hons) Materials Engineering (IIUM x MCUT 2+2 Dual-Degree)",
  courseCode: "MTRE 3500 — Engineering Industrial Training",
};

let dbPromise = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {
            keyPath: "id",
            autoIncrement: true,
          });
          store.createIndex("by_date", "entry_date");
        }
      },
    });
  }
  return dbPromise;
}

export function getSavedPin() {
  try {
    return localStorage.getItem(APP_PIN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function savePin(pin) {
  try {
    const trimmed = String(pin || "").trim();
    if (trimmed) {
      localStorage.setItem(APP_PIN_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(APP_PIN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function getSavedStudentMeta() {
  try {
    const raw = localStorage.getItem(STUDENT_META_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDENT_META };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STUDENT_META, ...parsed };
  } catch {
    return { ...DEFAULT_STUDENT_META };
  }
}

export function saveStudentMeta(meta) {
  const merged = { ...DEFAULT_STUDENT_META, ...meta };
  try {
    localStorage.setItem(STUDENT_META_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
  return merged;
}

export async function getAllLogEntries() {
  const db = await getDb();
  const rows = await db.getAll(STORE_NAME);
  return rows.sort(
    (a, b) =>
      String(b.entry_date || "").localeCompare(String(a.entry_date || "")) ||
      Number(b.id || 0) - Number(a.id || 0)
  );
}

export async function addLogEntry(entry) {
  const db = await getDb();
  const now = new Date().toISOString();
  const record = {
    entry_date: entry.entry_date || now.slice(0, 10),
    capture_type: entry.capture_type || "text",
    language: entry.language === "ms" ? "ms" : "en",
    rough_text: String(entry.rough_text || ""),
    formal_entry: String(entry.formal_entry || ""),
    tool_equipment: String(entry.tool_equipment || ""),
    task: String(entry.task || ""),
    observation_result: String(entry.observation_result || ""),
    takeaway: String(entry.takeaway || ""),
    skills_applied: String(entry.skills_applied || ""),
    photo_data_url: String(entry.photo_data_url || ""),
    audio_data_url: String(entry.audio_data_url || ""),
    audio_mime_type: String(entry.audio_mime_type || ""),
    location_label: String(entry.location_label || ""),
    created_at: entry.created_at || now,
    updated_at: now,
  };
  const id = await db.add(STORE_NAME, record);
  return { ...record, id };
}

export async function updateLogEntry(id, patch) {
  const db = await getDb();
  const existing = await db.get(STORE_NAME, id);
  if (!existing) {
    throw new Error("Logbook entry not found in IndexedDB.");
  }
  const updated = {
    ...existing,
    ...patch,
    id: existing.id,
    updated_at: new Date().toISOString(),
  };
  await db.put(STORE_NAME, updated);
  return updated;
}

export async function deleteLogEntry(id) {
  const db = await getDb();
  await db.delete(STORE_NAME, id);
  return { deleted: true, id };
}

export async function exportLogbookBackupJson() {
  const entries = await getAllLogEntries();
  return {
    app: "Intern OS",
    schema_version: 1,
    exported_at: new Date().toISOString(),
    student: getSavedStudentMeta(),
    entries,
  };
}

export async function restoreLogbookBackupJson(payload, { replace = false } = {}) {
  if (!payload || !Array.isArray(payload.entries)) {
    throw new Error("Invalid backup file: expected a JSON object with an entries array.");
  }
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);

  if (replace) {
    await store.clear();
  }

  let imported = 0;
  for (const raw of payload.entries) {
    if (!raw || typeof raw !== "object") continue;
    const now = new Date().toISOString();
    const record = {
      entry_date: String(raw.entry_date || now.slice(0, 10)),
      capture_type: String(raw.capture_type || "text"),
      language: raw.language === "ms" ? "ms" : "en",
      rough_text: String(raw.rough_text || ""),
      formal_entry: String(raw.formal_entry || ""),
      tool_equipment: String(raw.tool_equipment || ""),
      task: String(raw.task || ""),
      observation_result: String(raw.observation_result || ""),
      takeaway: String(raw.takeaway || ""),
      skills_applied: String(raw.skills_applied || ""),
      photo_data_url: String(raw.photo_data_url || ""),
      audio_data_url: String(raw.audio_data_url || ""),
      audio_mime_type: String(raw.audio_mime_type || ""),
      location_label: String(raw.location_label || ""),
      created_at: String(raw.created_at || now),
      updated_at: String(raw.updated_at || now),
    };
    if (replace && Number.isInteger(raw.id) && raw.id > 0) {
      record.id = raw.id;
      await store.put(record);
    } else {
      await store.add(record);
    }
    imported++;
  }

  await tx.done;

  if (payload.student && typeof payload.student === "object") {
    saveStudentMeta(payload.student);
  }

  return { imported };
}
