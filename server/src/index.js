import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import fs from "node:fs";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  JOB_STATUSES,
  db,
  serializeJob,
  serializeLogEntry,
} from "./db.js";
import { generateWeeklyLogbookDocx } from "./docxExport.js";
import {
  analyzeJobDescription,
  expandLogbookEntry,
  getAiProvider,
  getGeminiModel,
  getOllamaConfig,
  isGeminiConfigured,
} from "./gemini.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "..");
const monorepoRoot = path.resolve(serverRoot, "..");

// Load .env from monorepo root first, then allow server/.env overrides
dotenv.config({ path: path.join(monorepoRoot, ".env") });
dotenv.config({ path: path.join(serverRoot, ".env"), override: true });

const uploadsDir = path.join(serverRoot, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
const PORT = Number(process.env.PORT || 3001);

const allowedStaticOrigins = new Set(
  [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    process.env.CLIENT_ORIGIN,
  ].filter(Boolean)
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (
        allowedStaticOrigins.has(origin) ||
        origin.startsWith("chrome-extension://") ||
        origin.startsWith("http://localhost:") ||
        origin.startsWith("http://127.0.0.1:")
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "") || guessExtension(file.mimetype);
    const safeBase = file.fieldname.replace(/[^a-zA-Z0-9_-]/g, "");
    cb(null, `${safeBase}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

function guessExtension(mime = "") {
  if (mime.includes("png")) return ".png";
  if (mime.includes("jpeg") || mime.includes("jpg")) return ".jpg";
  if (mime.includes("webp")) return ".webp";
  if (mime.includes("webm")) return ".webm";
  if (mime.includes("ogg")) return ".ogg";
  if (mime.includes("mp4") || mime.includes("m4a")) return ".m4a";
  if (mime.includes("mpeg") || mime.includes("mp3")) return ".mp3";
  if (mime.includes("wav")) return ".wav";
  return ".bin";
}

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
});

function getStudentMeta() {
  return {
    name: process.env.STUDENT_NAME || "Danish Rafiqi bin Kamarul Nizam",
    matric: process.env.STUDENT_MATRIC || "2418551",
    programme:
      process.env.STUDENT_PROGRAMME ||
      "B.Eng (Hons) Materials Engineering (IIUM x MCUT 2+2 Dual-Degree)",
    courseCode:
      process.env.COURSE_CODE || "MTRE 3500 — Engineering Industrial Training",
  };
}

function getMondayAndSaturday(isoDateStr) {
  const base = isoDateStr
    ? new Date(`${isoDateStr}T00:00:00`)
    : new Date();
  if (Number.isNaN(base.getTime())) {
    throw new Error("Invalid weekStart date format (expected YYYY-MM-DD)");
  }
  const day = base.getDay(); // 0=Sun, 1=Mon ... 6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(base);
  mon.setDate(base.getDate() + diffToMon);
  const sat = new Date(mon);
  sat.setDate(mon.getDate() + 5);

  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;

  return { weekStart: fmt(mon), weekEnd: fmt(sat) };
}

// ---------- Health & Config ----------
app.get("/api/health", (_req, res) => {
  const aiProvider = getAiProvider();
  const ollama = getOllamaConfig();
  res.json({
    ok: true,
    service: "intern-os-server",
    aiProvider,
    model:
      aiProvider === "ollama"
        ? ollama.model
        : aiProvider === "gemini"
        ? getGeminiModel()
        : "local-rule-engine",
    ollamaUrl: ollama.url,
    ollamaModel: ollama.model,
    geminiConfigured: isGeminiConfigured(),
    student: getStudentMeta(),
  });
});

// ---------- Module 1: Hunt Mode (Jobs Tracker) ----------
app.get("/api/jobs", (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM jobs ORDER BY updated_at DESC, id DESC")
    .all();
  res.json(rows.map(serializeJob));
});

app.post("/api/jobs", (req, res) => {
  const {
    company = "",
    role = "",
    location = "",
    url = "",
    jd_text = "",
    status = "Saved",
    date_applied = "",
    supporting_letter_ready = false,
    notes = "",
  } = req.body || {};

  if (!company.trim() || !role.trim()) {
    return res.status(400).json({ error: "Both company and role are required." });
  }

  const safeStatus = JOB_STATUSES.includes(status) ? status : "Saved";
  const appliedDate =
    safeStatus === "Applied" && !date_applied
      ? new Date().toISOString().slice(0, 10)
      : date_applied;

  const info = db
    .prepare(
      `INSERT INTO jobs (company, role, location, url, jd_text, status, date_applied, supporting_letter_ready, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      company.trim(),
      role.trim(),
      String(location).trim(),
      String(url).trim(),
      String(jd_text),
      safeStatus,
      String(appliedDate).trim(),
      supporting_letter_ready ? 1 : 0,
      String(notes)
    );

  const created = db.prepare("SELECT * FROM jobs WHERE id = ?").get(info.lastInsertRowid);
  return res.status(201).json(serializeJob(created));
});

// Chrome Extension Clipper Endpoint
app.post("/api/jobs/clip", (req, res) => {
  const {
    title = "",
    role = "",
    company = "",
    url = "",
    jd_text = "",
    location = "",
    notes = "",
  } = req.body || {};

  const resolvedRole = (title || role || "").trim();
  const resolvedCompany = String(company || "").trim();

  if (!resolvedCompany || !resolvedRole) {
    return res
      .status(400)
      .json({ error: "Payload requires at least { title, company }." });
  }

  const info = db
    .prepare(
      `INSERT INTO jobs (company, role, location, url, jd_text, status, notes)
       VALUES (?, ?, ?, ?, ?, 'Saved', ?)`
    )
    .run(
      resolvedCompany,
      resolvedRole,
      String(location).trim(),
      String(url).trim(),
      String(jd_text),
      String(notes)
    );

  const created = db.prepare("SELECT * FROM jobs WHERE id = ?").get(info.lastInsertRowid);
  return res.status(201).json({
    message: "Clipped to Saved column",
    job: serializeJob(created),
  });
});

app.patch("/api/jobs/:id", (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Job not found." });

  const body = req.body || {};
  const nextStatus =
    body.status && JOB_STATUSES.includes(body.status) ? body.status : existing.status;

  let nextDateApplied =
    body.date_applied !== undefined ? String(body.date_applied).trim() : existing.date_applied;
  if (nextStatus === "Applied" && !nextDateApplied) {
    nextDateApplied = new Date().toISOString().slice(0, 10);
  }

  db.prepare(
    `UPDATE jobs
     SET company = ?,
         role = ?,
         location = ?,
         url = ?,
         jd_text = ?,
         status = ?,
         date_applied = ?,
         supporting_letter_ready = ?,
         notes = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.company !== undefined ? String(body.company).trim() : existing.company,
    body.role !== undefined ? String(body.role).trim() : existing.role,
    body.location !== undefined ? String(body.location).trim() : existing.location,
    body.url !== undefined ? String(body.url).trim() : existing.url,
    body.jd_text !== undefined ? String(body.jd_text) : existing.jd_text,
    nextStatus,
    nextDateApplied,
    body.supporting_letter_ready !== undefined
      ? body.supporting_letter_ready
        ? 1
        : 0
      : existing.supporting_letter_ready,
    body.notes !== undefined ? String(body.notes) : existing.notes,
    id
  );

  const updated = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  return res.json(serializeJob(updated));
});

app.delete("/api/jobs/:id", (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare("DELETE FROM jobs WHERE id = ?").run(id);
  if (info.changes === 0) return res.status(404).json({ error: "Job not found." });
  return res.json({ deleted: true, id });
});

app.post("/api/jobs/:id/analyze", async (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Job not found." });

  const jdText = (req.body?.jd_text ?? existing.jd_text ?? "").trim();
  if (!jdText) {
    return res
      .status(400)
      .json({ error: "Please paste a job description (jd_text) before analyzing JD fit." });
  }

  try {
    const analysis = await analyzeJobDescription({
      company: existing.company,
      role: existing.role,
      jd_text: jdText,
    });

    db.prepare(
      `UPDATE jobs
       SET jd_text = ?,
           ai_keywords = ?,
           ai_requirements = ?,
           ai_fit_summary = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      jdText,
      JSON.stringify(analysis.keywords),
      JSON.stringify(analysis.requirements),
      analysis.fit_summary,
      id
    );

    const updated = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
    return res.json(serializeJob(updated));
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({ error: err.message || "Failed to analyze JD fit." });
  }
});

// ---------- Module 2: Logbook Mode ----------
app.get("/api/logbook", (req, res) => {
  const { weekStart } = req.query;
  if (weekStart) {
    try {
      const range = getMondayAndSaturday(String(weekStart));
      const rows = db
        .prepare(
          "SELECT * FROM logbook_entries WHERE entry_date >= ? AND entry_date <= ? ORDER BY entry_date ASC, id ASC"
        )
        .all(range.weekStart, range.weekEnd);
      return res.json(rows.map(serializeLogEntry));
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  const rows = db
    .prepare("SELECT * FROM logbook_entries ORDER BY entry_date DESC, id DESC")
    .all();
  return res.json(rows.map(serializeLogEntry));
});

const logMediaFields = upload.fields([
  { name: "audio", maxCount: 1 },
  { name: "photo", maxCount: 1 },
]);

app.post("/api/logbook", logMediaFields, (req, res) => {
  const body = req.body || {};
  const audioFile = req.files?.audio?.[0];
  const photoFile = req.files?.photo?.[0];

  const entryDate =
    (body.entry_date || "").trim() || new Date().toISOString().slice(0, 10);
  const language = body.language === "ms" ? "ms" : "en";
  const roughText = String(body.rough_text || "").trim();
  const formalEntry = String(body.formal_entry || "").trim();
  const skillsApplied = String(body.skills_applied || "").trim();
  const locationLabel = String(body.location_label || "").trim();

  const audioPath = audioFile
    ? `/uploads/${audioFile.filename}`
    : String(body.audio_path || "").trim();
  const photoPath = photoFile
    ? `/uploads/${photoFile.filename}`
    : String(body.photo_path || "").trim();

  let captureType = body.capture_type || "text";
  if (!body.capture_type) {
    const hasMedia = [Boolean(roughText), Boolean(audioPath), Boolean(photoPath)].filter(Boolean).length;
    if (hasMedia > 1) captureType = "mixed";
    else if (photoPath) captureType = "camera";
    else if (audioPath) captureType = "voice";
    else captureType = "text";
  }

  if (!roughText && !formalEntry && !audioPath && !photoPath) {
    return res
      .status(400)
      .json({ error: "Provide rough_text, formal_entry, audio, or photo." });
  }

  const info = db
    .prepare(
      `INSERT INTO logbook_entries
       (entry_date, capture_type, language, rough_text, formal_entry, skills_applied, audio_path, photo_path, location_label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      entryDate,
      captureType,
      language,
      roughText,
      formalEntry,
      skillsApplied,
      audioPath,
      photoPath,
      locationLabel
    );

  const created = db
    .prepare("SELECT * FROM logbook_entries WHERE id = ?")
    .get(info.lastInsertRowid);
  return res.status(201).json(serializeLogEntry(created));
});

app.patch("/api/logbook/:id", (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM logbook_entries WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Logbook entry not found." });

  const body = req.body || {};
  db.prepare(
    `UPDATE logbook_entries
     SET entry_date = ?,
         language = ?,
         rough_text = ?,
         formal_entry = ?,
         skills_applied = ?,
         location_label = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.entry_date !== undefined ? String(body.entry_date).trim() : existing.entry_date,
    body.language === "ms" || body.language === "en" ? body.language : existing.language,
    body.rough_text !== undefined ? String(body.rough_text) : existing.rough_text,
    body.formal_entry !== undefined ? String(body.formal_entry) : existing.formal_entry,
    body.skills_applied !== undefined ? String(body.skills_applied) : existing.skills_applied,
    body.location_label !== undefined ? String(body.location_label) : existing.location_label,
    id
  );

  const updated = db.prepare("SELECT * FROM logbook_entries WHERE id = ?").get(id);
  return res.json(serializeLogEntry(updated));
});

app.delete("/api/logbook/:id", (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM logbook_entries WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Logbook entry not found." });

  for (const relPath of [existing.audio_path, existing.photo_path]) {
    if (relPath) {
      const fullPath = path.join(uploadsDir, path.basename(relPath));
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  db.prepare("DELETE FROM logbook_entries WHERE id = ?").run(id);
  return res.json({ deleted: true, id });
});

app.post("/api/logbook/expand", logMediaFields, async (req, res) => {
  const body = req.body || {};
  const entryId = body.entry_id ? Number(body.entry_id) : null;
  const existing = entryId
    ? db.prepare("SELECT * FROM logbook_entries WHERE id = ?").get(entryId)
    : null;

  const audioFile = req.files?.audio?.[0];
  const photoFile = req.files?.photo?.[0];

  const entryDate =
    (body.entry_date || existing?.entry_date || "").trim() ||
    new Date().toISOString().slice(0, 10);
  const language = body.language === "ms" ? "ms" : "en";
  const roughText = String(body.rough_text ?? existing?.rough_text ?? "").trim();
  const locationLabel = String(
    body.location_label ?? existing?.location_label ?? ""
  ).trim();

  const audioPath = audioFile
    ? `/uploads/${audioFile.filename}`
    : String(body.audio_path || existing?.audio_path || "").trim();
  const photoPath = photoFile
    ? `/uploads/${photoFile.filename}`
    : String(body.photo_path || existing?.photo_path || "").trim();

  let audioBuffer = null;
  let audioMimeType = "";
  if (audioFile) {
    audioBuffer = fs.readFileSync(audioFile.path);
    audioMimeType = audioFile.mimetype || "audio/webm";
  } else if (audioPath) {
    const absAudio = path.join(uploadsDir, path.basename(audioPath));
    if (fs.existsSync(absAudio)) {
      audioBuffer = fs.readFileSync(absAudio);
      audioMimeType = absAudio.endsWith(".mp3")
        ? "audio/mpeg"
        : absAudio.endsWith(".wav")
        ? "audio/wav"
        : "audio/webm";
    }
  }

  let photoBuffer = null;
  let photoMimeType = "";
  if (photoFile) {
    photoBuffer = fs.readFileSync(photoFile.path);
    photoMimeType = photoFile.mimetype || "image/jpeg";
  } else if (photoPath) {
    const absPhoto = path.join(uploadsDir, path.basename(photoPath));
    if (fs.existsSync(absPhoto)) {
      photoBuffer = fs.readFileSync(absPhoto);
      photoMimeType = absPhoto.endsWith(".png") ? "image/png" : "image/jpeg";
    }
  }

  if (!roughText && !audioBuffer && !photoBuffer) {
    return res
      .status(400)
      .json({ error: "Provide rough text, audio clip, or photo to polish." });
  }

  try {
    const expanded = await expandLogbookEntry({
      roughText,
      language,
      audioBuffer,
      audioMimeType,
      photoBuffer,
      photoMimeType,
      locationLabel,
      entryDate,
    });

    const shouldSave = body.save !== "false" && body.save !== false;
    let savedEntry = null;

    if (shouldSave) {
      if (existing) {
        db.prepare(
          `UPDATE logbook_entries
           SET entry_date = ?,
               language = ?,
               rough_text = ?,
               formal_entry = ?,
               skills_applied = ?,
               audio_path = ?,
               photo_path = ?,
               location_label = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          entryDate,
          language,
          roughText,
          expanded.formal_entry,
          expanded.skills_applied,
          audioPath,
          photoPath,
          locationLabel,
          existing.id
        );
        savedEntry = serializeLogEntry(
          db.prepare("SELECT * FROM logbook_entries WHERE id = ?").get(existing.id)
        );
      } else {
        const mediaCount = [Boolean(roughText), Boolean(audioPath), Boolean(photoPath)].filter(Boolean).length;
        const captureType =
          mediaCount > 1
            ? "mixed"
            : photoPath
            ? "camera"
            : audioPath
            ? "voice"
            : "text";

        const info = db
          .prepare(
            `INSERT INTO logbook_entries
             (entry_date, capture_type, language, rough_text, formal_entry, skills_applied, audio_path, photo_path, location_label)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            entryDate,
            captureType,
            language,
            roughText,
            expanded.formal_entry,
            expanded.skills_applied,
            audioPath,
            photoPath,
            locationLabel
          );
        savedEntry = serializeLogEntry(
          db.prepare("SELECT * FROM logbook_entries WHERE id = ?").get(info.lastInsertRowid)
        );
      }
    }

    return res.json({
      ...expanded,
      audio_path: audioPath,
      photo_path: photoPath,
      entry: savedEntry,
    });
  } catch (err) {
    const status = err.statusCode || 500;
    return res
      .status(status)
      .json({ error: err.message || "Failed to polish logbook entry." });
  }
});

// Weekly Word (.docx) Export (Mon–Sat)
app.get("/api/logbook/export/docx", async (req, res) => {
  try {
    const weekStartParam = req.query.weekStart ? String(req.query.weekStart) : undefined;
    const { weekStart, weekEnd } = getMondayAndSaturday(weekStartParam);

    const rows = db
      .prepare(
        "SELECT * FROM logbook_entries WHERE entry_date >= ? AND entry_date <= ? ORDER BY entry_date ASC, id ASC"
      )
      .all(weekStart, weekEnd);

    const buffer = await generateWeeklyLogbookDocx({
      weekStart,
      weekEnd,
      entries: rows.map(serializeLogEntry),
      uploadsDir,
      studentMeta: getStudentMeta(),
    });

    const filename = `InternOS_Logbook_Week_${weekStart}.docx`;
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", buffer.length);
    return res.send(buffer);
  } catch (err) {
    return res
      .status(500)
      .json({ error: err.message || "Failed to generate Word logbook." });
  }
});

app.use((err, _req, res, _next) => {
  console.error("[Intern OS Server Error]", err);
  res.status(err.statusCode || 500).json({ error: err.message || "Internal server error" });
});

app.listen(PORT, "127.0.0.1", () => {
  const provider = getAiProvider();
  const ollama = getOllamaConfig();
  console.log(`[Intern OS] Server running on http://localhost:${PORT}`);
  console.log(
    `[Intern OS] AI provider: ${provider} (Ollama: ${ollama.url} / ${ollama.model}; zero API key required)`
  );
});
