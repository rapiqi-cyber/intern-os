# Intern OS

Mobile-first PWA monorepo combining an **Internship Application Tracker (Hunt Mode)** and an **AI Internship Logbook (Logbook Mode)** backed by Node.js, Express, SQLite (`better-sqlite3`), and the official `@google/genai` SDK (`gemini-3.5-flash-lite`).

## Structure

- `server/` — Express API + SQLite (`server/data/intern_os.db`) + `@google/genai` + `.docx` exporter (`http://localhost:3001`)
- `client/` — React + Vite + Tailwind CSS PWA (`manifest.json` + `sw.js`, `http://localhost:5173`)
- `.env.example` — Environment template (`GEMINI_API_KEY`, `GEMINI_MODEL`, student logbook metadata)

## Quick Start

1. Copy `.env.example` to `.env` and set your `GEMINI_API_KEY`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install dependencies:
   ```powershell
   npm.cmd --prefix server install
   npm.cmd --prefix client install
   ```
3. Start both servers (in separate terminals):
   ```powershell
   npm.cmd --prefix server run dev
   npm.cmd --prefix client run dev
   ```
4. Open `http://localhost:5173`.

## Chrome Extension Clipper API

CORS is enabled for both `http://localhost:5173` and `chrome-extension://*`. Push clipped postings directly into the `Saved` column:

```http
POST http://localhost:3001/api/jobs/clip
Content-Type: application/json

{
  "title": "Process Integration Intern",
  "company": "Infineon Technologies",
  "url": "https://...",
  "jd_text": "..."
}
```
