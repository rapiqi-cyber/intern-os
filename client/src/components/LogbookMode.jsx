import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Camera,
  Database,
  Download,
  FileDown,
  FileText,
  Globe,
  KeyRound,
  Keyboard,
  Loader2,
  MapPin,
  Mic,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { expandLogbookWithPin } from "../api.js";
import { exportWeeklyLogbookDocx } from "../utils/docxExport.js";
import {
  addLogEntry,
  deleteLogEntry,
  getAllLogEntries,
  getSavedPin,
  savePin,
  updateLogEntry,
} from "../utils/logbookDb.js";
import { exportWeeklyLogbookPdf } from "../utils/pdfExport.js";
import {
  formatDayDate,
  groupEntriesByWeek,
  toIsoDate,
} from "../utils/weekUtils.js";

const MAX_VOICE_SECONDS = 75; // Capped inside 60–90s window to stay well under Vercel's 4.5 MB limit
const MAX_PHOTO_WIDTH = 1024;
const PHOTO_JPEG_QUALITY = 0.7;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read media file."));
    reader.readAsDataURL(blob);
  });
}

export default function LogbookMode({ studentMeta, refreshSignal = 0, onOpenSettings }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [language, setLanguage] = useState("en"); // 'en' | 'ms'
  const [selectedWeekStart, setSelectedWeekStart] = useState("");
  const [polishingId, setPolishingId] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  // Active capture sheet: null | 'text' | 'voice' | 'camera'
  const [captureModal, setCaptureModal] = useState(null);

  // One-time PIN prompt modal
  const [pinPromptState, setPinPromptState] = useState({
    open: false,
    reason: "",
    resolve: null,
  });

  const loadEntries = useCallback(async () => {
    try {
      setError("");
      const data = await getAllLogEntries();
      setEntries(data);
    } catch (err) {
      setError(err.message || "Failed to load local IndexedDB logbook.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEntries();
  }, [loadEntries, refreshSignal]);

  const requestPinFromUser = useCallback((reason = "") => {
    return new Promise((resolve) => {
      setPinPromptState({ open: true, reason, resolve });
    });
  }, []);

  const handlePinSubmit = (enteredPin) => {
    const trimmed = String(enteredPin || "").trim();
    if (trimmed) savePin(trimmed);
    const resolver = pinPromptState.resolve;
    setPinPromptState({ open: false, reason: "", resolve: null });
    if (resolver) resolver(trimmed || null);
  };

  const handlePinCancel = () => {
    const resolver = pinPromptState.resolve;
    setPinPromptState({ open: false, reason: "", resolve: null });
    if (resolver) resolver(null);
  };

  /**
   * Calls /api/expand with personal x-app-pin header.
   * Prompts once if no PIN is saved yet, and re-prompts once on HTTP 401.
   */
  const callAiExpand = useCallback(
    async (payload) => {
      let pin = getSavedPin();
      if (!pin) {
        pin = await requestPinFromUser(
          "Enter your personal App PIN once to unlock AI polishing on this device."
        );
        if (!pin) {
          throw new Error("AI polish cancelled — App PIN is required.");
        }
      }

      try {
        return await expandLogbookWithPin({ ...payload, pin });
      } catch (err) {
        if (err.status === 401 || err.code === "INVALID_PIN") {
          const retryPin = await requestPinFromUser(
            "Incorrect App PIN. Please enter your personal PIN to continue."
          );
          if (!retryPin) {
            throw new Error("Invalid App PIN.");
          }
          return await expandLogbookWithPin({ ...payload, pin: retryPin });
        }
        throw err;
      }
    },
    [requestPinFromUser]
  );

  const weeks = useMemo(() => groupEntriesByWeek(entries), [entries]);

  useEffect(() => {
    if (!selectedWeekStart && weeks.length > 0) {
      setSelectedWeekStart(weeks[0].weekStart);
    } else if (
      selectedWeekStart &&
      weeks.length > 0 &&
      !weeks.some((w) => w.weekStart === selectedWeekStart)
    ) {
      setSelectedWeekStart(weeks[0].weekStart);
    }
  }, [weeks, selectedWeekStart]);

  const activeWeek = useMemo(
    () => weeks.find((w) => w.weekStart === selectedWeekStart) || weeks[0],
    [weeks, selectedWeekStart]
  );

  const handleEntryAdded = (created) => {
    setEntries((prev) => [created, ...prev]);
    setCaptureModal(null);
  };

  const handleDelete = async (id) => {
    try {
      await deleteLogEntry(id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePolishExisting = async (entry) => {
    setPolishingId(entry.id);
    setError("");
    try {
      const expanded = await callAiExpand({
        text: entry.rough_text || entry.formal_entry,
        audioBase64: entry.audio_data_url || "",
        audioMimeType: entry.audio_mime_type || "audio/webm",
        imageBase64: entry.photo_data_url || "",
        language,
        entryDate: entry.entry_date,
        locationLabel: entry.location_label,
      });

      const updated = await updateLogEntry(entry.id, {
        language,
        formal_entry: expanded.formal_entry,
        skills_applied: expanded.skills_applied || entry.skills_applied,
      });
      setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } catch (err) {
      setError(err.message);
    } finally {
      setPolishingId(null);
    }
  };

  const handleExportPdf = async () => {
    if (!activeWeek) return;
    setExportingPdf(true);
    setError("");
    try {
      await exportWeeklyLogbookPdf({
        weekStart: activeWeek.weekStart,
        entries: activeWeek.entries,
        studentMeta,
      });
    } catch (err) {
      setError(err.message || "PDF export failed.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportDocx = async () => {
    if (!activeWeek) return;
    setExportingDocx(true);
    setError("");
    try {
      await exportWeeklyLogbookDocx({
        weekStart: activeWeek.weekStart,
        entries: activeWeek.entries,
        studentMeta,
      });
    } catch (err) {
      setError(err.message || "Word (.docx) export failed.");
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="space-y-4 pb-28">
      {/* Top Controls: Language Toggle & Weekly Export */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">
                Daily Industrial Training Logbook
              </h2>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                title="Stored locally in IndexedDB — click to Backup / Restore JSON"
              >
                <Database className="w-3 h-3" />
                On-Device Offline
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Grouped Mon–Sat &bull; Instant offline capture &bull; Browser PDF/Word export
            </p>
          </div>

          {/* English / Bahasa Melayu Toggle */}
          <div className="inline-flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start">
            <Globe className="w-3.5 h-3.5 text-slate-500 ml-1.5" />
            <button
              type="button"
              onClick={() => setLanguage("en")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                language === "en"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage("ms")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                language === "ms"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Bahasa Melayu
            </button>
          </div>
        </div>

        {/* Week Selector + 1-Click Browser Export Buttons */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              aria-label="Select week"
              value={activeWeek?.weekStart || ""}
              onChange={(e) => setSelectedWeekStart(e.target.value)}
              className="w-full md:w-auto text-xs sm:text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 cursor-pointer"
            >
              {weeks.map((w) => (
                <option key={w.weekStart} value={w.weekStart}>
                  Week: {w.label} ({w.entries.length}{" "}
                  {w.entries.length === 1 ? "entry" : "entries"})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!activeWeek || exportingPdf}
              className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              Export PDF
            </button>

            <button
              type="button"
              onClick={handleExportDocx}
              disabled={!activeWeek || exportingDocx}
              className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {exportingDocx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Export Word (.docx)
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Daily Timeline */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Opening phone logbook...
        </div>
      ) : !activeWeek || activeWeek.entries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-700">
            No logbook entries for {activeWeek?.label || "this week"}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Tap Type, Voice, or Camera below to log your day offline. Entries save
            instantly to your phone (IndexedDB) and can be AI-polished anytime.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeWeek.entries.map((entry) => (
            <LogEntryCard
              key={entry.id}
              entry={entry}
              language={language}
              polishing={polishingId === entry.id}
              onPolish={() => handlePolishExisting(entry)}
              onDelete={() => handleDelete(entry.id)}
            />
          ))}
        </div>
      )}

      {/* Fixed Bottom 3-Button Capture Dock */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-lg pb-safe">
        <div className="max-w-xl mx-auto px-3 pt-2.5 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setCaptureModal("text")}
            className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 px-3 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
          >
            <Keyboard className="w-4 h-4" />
            <span>Type</span>
          </button>

          <button
            type="button"
            onClick={() => setCaptureModal("voice")}
            className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 px-3 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setCaptureModal("camera")}
            className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 px-3 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>Camera</span>
          </button>
        </div>
      </div>

      {/* Capture Modals */}
      {captureModal === "text" && (
        <TypeCaptureModal
          language={language}
          onLanguageChange={setLanguage}
          onCallAiExpand={callAiExpand}
          onClose={() => setCaptureModal(null)}
          onSaved={handleEntryAdded}
        />
      )}
      {captureModal === "voice" && (
        <VoiceCaptureModal
          language={language}
          onLanguageChange={setLanguage}
          onCallAiExpand={callAiExpand}
          onClose={() => setCaptureModal(null)}
          onSaved={handleEntryAdded}
        />
      )}
      {captureModal === "camera" && (
        <CameraCaptureModal
          language={language}
          onLanguageChange={setLanguage}
          onCallAiExpand={callAiExpand}
          onClose={() => setCaptureModal(null)}
          onSaved={handleEntryAdded}
        />
      )}

      {/* One-Time Personal App PIN Modal */}
      {pinPromptState.open && (
        <PinPromptModal
          reason={pinPromptState.reason}
          onSubmit={handlePinSubmit}
          onCancel={handlePinCancel}
        />
      )}
    </div>
  );
}

function LogEntryCard({ entry, language, polishing, onPolish, onDelete }) {
  const [showRough, setShowRough] = useState(false);

  return (
    <article className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
            {formatDayDate(entry.entry_date)}
          </span>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase">
            {entry.capture_type}
          </span>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
            {entry.language === "ms" ? "Bahasa Melayu" : "English"}
          </span>
          {entry.location_label && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <MapPin className="w-3 h-3" />
              {entry.location_label}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onDelete}
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
          title="Delete log entry"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content */}
      {entry.formal_entry ? (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Formal Third-Person Logbook Entry
          </div>
          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
            {entry.formal_entry}
          </p>
          {entry.rough_text && (
            <button
              type="button"
              onClick={() => setShowRough((v) => !v)}
              className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
            >
              {showRough ? "Hide original rough notes" : "Show original rough notes"}
            </button>
          )}
          {showRough && entry.rough_text && (
            <p className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              {entry.rough_text}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Rough Draft Notes
          </div>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {entry.rough_text || "(Media capture — tap Polish with AI to generate formal entry)"}
          </p>
        </div>
      )}

      {/* Skills Applied */}
      {entry.skills_applied && (
        <div className="flex flex-wrap gap-1.5">
          {entry.skills_applied
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((skill) => (
              <span
                key={skill}
                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200"
              >
                {skill}
              </span>
            ))}
        </div>
      )}

      {/* Attached Local Media (IndexedDB Data URLs) */}
      {(entry.audio_data_url || entry.photo_data_url) && (
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          {entry.photo_data_url && (
            <div className="w-full sm:w-52 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              <img
                src={entry.photo_data_url}
                alt="Timestamped logbook capture"
                className="w-full h-36 object-cover"
              />
            </div>
          )}
          {entry.audio_data_url && (
            <div className="flex-1 flex flex-col justify-center bg-slate-50 rounded-xl p-3 border border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500 mb-1.5">
                Voice Note Attachment (Offline)
              </span>
              <audio controls src={entry.audio_data_url} className="w-full h-9" />
            </div>
          )}
        </div>
      )}

      {/* Polish Button */}
      <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
        <button
          type="button"
          onClick={onPolish}
          disabled={polishing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 cursor-pointer"
        >
          {polishing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Polishing ({language === "ms" ? "BM" : "EN"})...
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              {entry.formal_entry
                ? `Re-Polish in ${language === "ms" ? "Bahasa Melayu" : "English"}`
                : `Polish with AI (${language === "ms" ? "BM" : "EN"})`}
            </>
          )}
        </button>
      </div>
    </article>
  );
}

/* ---------- Modal 1: Type Rough Notes ---------- */
function TypeCaptureModal({
  language,
  onLanguageChange,
  onCallAiExpand,
  onClose,
  onSaved,
}) {
  const [entryDate, setEntryDate] = useState(toIsoDate(new Date()));
  const [roughText, setRoughText] = useState("");
  const [skillsApplied, setSkillsApplied] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  const handleSave = async (useAi) => {
    if (!roughText.trim()) {
      setErr("Please type your rough notes first.");
      return;
    }
    setSubmitting(true);
    setErr("");
    try {
      let formalEntry = "";
      let resolvedSkills = skillsApplied.trim();

      if (useAi) {
        const expanded = await onCallAiExpand({
          text: roughText.trim(),
          language,
          entryDate,
          locationLabel: locationLabel.trim(),
        });
        formalEntry = expanded.formal_entry || "";
        resolvedSkills = expanded.skills_applied || resolvedSkills;
      }

      const created = await addLogEntry({
        entry_date: entryDate,
        capture_type: "text",
        language,
        rough_text: roughText.trim(),
        formal_entry: formalEntry,
        skills_applied: resolvedSkills,
        location_label: locationLabel.trim(),
      });
      onSaved(created);
    } catch (e) {
      setErr(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="Type Daily Log Entry" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Date
            </label>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Output Language
            </label>
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="en">English (Formal)</option>
              <option value="ms">Bahasa Melayu (Formal)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Rough Daily Notes *
          </label>
          <textarea
            rows={4}
            value={roughText}
            onChange={(e) => setRoughText(e.target.value)}
            placeholder="e.g., Ran SEM inspection on 5 die-attach samples, noticed minor voiding near edge, plotted thickness trend in JMP with senior engineer..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Skills Applied (optional)
            </label>
            <input
              type="text"
              value={skillsApplied}
              onChange={(e) => setSkillsApplied(e.target.value)}
              placeholder="SEM/EDS, JMP SPC, Die Attach"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Location / Lab (optional)
            </label>
            <input
              type="text"
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              placeholder="FA Lab / Cleanroom Bay 2"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        {err && <p className="text-xs text-rose-600">{err}</p>}

        <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave(false)}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Save Offline Draft
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave(true)}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Polish with AI & Save
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Modal 2: Voice Recorder (Capped at 75s / Low-Bitrate for Vercel 4.5MB limit) ---------- */
function VoiceCaptureModal({
  language,
  onLanguageChange,
  onCallAiExpand,
  onClose,
  onSaved,
}) {
  const [entryDate, setEntryDate] = useState(toIsoDate(new Date()));
  const [roughText, setRoughText] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioDataUrl, setAudioDataUrl] = useState("");
  const [audioMimeType, setAudioMimeType] = useState("audio/webm");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopRecording = useCallback(() => {
    clearInterval(timerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  const startRecording = async () => {
    setErr("");
    setAudioDataUrl("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

      const recorderOptions = { audioBitsPerSecond: 32000 };
      if (mimeType) recorderOptions.mimeType = mimeType;

      const recorder = new MediaRecorder(stream, recorderOptions);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        const finalMime = (recorder.mimeType || "audio/webm").split(";")[0];
        const blob = new Blob(chunksRef.current, { type: finalMime });
        stream.getTracks().forEach((t) => t.stop());
        try {
          const dataUrl = await blobToDataUrl(blob);
          setAudioMimeType(finalMime);
          setAudioDataUrl(dataUrl);
        } catch (readErr) {
          setErr(readErr.message);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_VOICE_SECONDS) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch (e) {
      setErr(`Microphone access unavailable: ${e.message}`);
    }
  };

  const handleSubmit = async (useAi) => {
    if (!audioDataUrl) {
      setErr("Record a short voice clip first.");
      return;
    }
    setSubmitting(true);
    setErr("");
    try {
      let formalEntry = "";
      let skillsApplied = "";

      if (useAi) {
        const expanded = await onCallAiExpand({
          text: roughText.trim(),
          audioBase64: audioDataUrl,
          audioMimeType,
          language,
          entryDate,
        });
        formalEntry = expanded.formal_entry || "";
        skillsApplied = expanded.skills_applied || "";
      }

      const created = await addLogEntry({
        entry_date: entryDate,
        capture_type: "voice",
        language,
        rough_text: roughText.trim(),
        formal_entry: formalEntry,
        skills_applied: skillsApplied,
        audio_data_url: audioDataUrl,
        audio_mime_type: audioMimeType,
      });
      onSaved(created);
    } catch (e) {
      setErr(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="Voice Note Capture (Max 75s)" onClose={onClose}>
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Date
            </label>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Language
            </label>
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="en">English</option>
              <option value="ms">Bahasa Melayu</option>
            </select>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-center space-y-3">
          <div className="text-2xl font-mono font-bold text-slate-900">
            {String(Math.floor(seconds / 60)).padStart(2, "0")}:
            {String(seconds % 60).padStart(2, "0")}
            <span className="text-xs font-normal text-slate-400 ml-1.5">
              / 01:15 max
            </span>
          </div>

          <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-indigo-600 h-full transition-all"
              style={{ width: `${Math.min(100, (seconds / MAX_VOICE_SECONDS) * 100)}%` }}
            />
          </div>

          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-indigo-600 text-white hover:bg-indigo-700 text-sm font-semibold shadow-sm cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              {audioDataUrl ? "Re-Record Clip" : "Start Recording"}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-rose-600 text-white hover:bg-rose-700 text-sm font-semibold animate-pulse cursor-pointer"
            >
              <Square className="w-4 h-4" />
              Stop Recording
            </button>
          )}

          {audioDataUrl && (
            <audio controls src={audioDataUrl} className="w-full mt-2" />
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Optional Context Note
          </label>
          <input
            type="text"
            value={roughText}
            onChange={(e) => setRoughText(e.target.value)}
            placeholder="Optional keywords or equipment ID..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
          />
        </div>

        {err && <p className="text-xs text-rose-600">{err}</p>}

        <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting || !audioDataUrl}
            onClick={() => handleSubmit(false)}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Save Audio Offline
          </button>
          <button
            type="button"
            disabled={submitting || !audioDataUrl}
            onClick={() => handleSubmit(true)}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Transcribe & Polish with AI
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Modal 3: Camera Capture + Canvas Compression (max 1024px, JPEG 0.7) & Stamp ---------- */
function CameraCaptureModal({
  language,
  onLanguageChange,
  onCallAiExpand,
  onClose,
  onSaved,
}) {
  const [entryDate, setEntryDate] = useState(toIsoDate(new Date()));
  const [roughText, setRoughText] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [stampedDataUrl, setStampedDataUrl] = useState("");
  const [stampedKb, setStampedKb] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (e) {
      setErr(
        `Camera access unavailable (${e.message}). Select a photo below to compress and stamp it.`
      );
    }
  };

  const fetchGpsLocation = () => {
    if (!navigator.geolocation) {
      setErr("Geolocation is not supported by this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        setLocationLabel(`GPS ${lat}, ${lng}`);
      },
      (geoErr) => setErr(`GPS unavailable: ${geoErr.message}`),
      { timeout: 6000 }
    );
  };

  const stampAndCompressSource = (source, width, height) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Resize to max width 1024px to keep payload compact (<4.5 MB Vercel limit)
    const scale = width > MAX_PHOTO_WIDTH ? MAX_PHOTO_WIDTH / width : 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);

    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    const now = new Date();
    const dateLine = now.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const timeLine = now.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const lines = [`${dateLine}  ${timeLine}`];
    if (locationLabel.trim()) {
      lines.push(locationLabel.trim());
    }

    const fontSize = Math.max(16, Math.round(canvas.width * 0.025));
    ctx.font = `600 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    const padX = Math.round(fontSize * 0.7);
    const padY = Math.round(fontSize * 0.55);
    const lineHeight = Math.round(fontSize * 1.32);
    const boxWidth =
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2;
    const boxHeight = lines.length * lineHeight + padY * 1.6;

    const margin = Math.round(fontSize * 0.8);
    const boxX = margin;
    const boxY = canvas.height - boxHeight - margin;

    ctx.fillStyle = "rgba(15, 23, 42, 0.74)";
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);

    ctx.fillStyle = "#34d399";
    ctx.fillRect(boxX, boxY, 5, boxHeight);

    ctx.fillStyle = "#ffffff";
    lines.forEach((line, idx) => {
      ctx.fillText(line, boxX + padX + 4, boxY + padY + lineHeight * (idx + 0.75));
    });

    const dataUrl = canvas.toDataURL("image/jpeg", PHOTO_JPEG_QUALITY);
    setStampedDataUrl(dataUrl);
    setStampedKb(Math.round((dataUrl.length * 0.75) / 1024));
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    stampAndCompressSource(video, video.videoWidth, video.videoHeight);
    stopCamera();
  };

  const handleFileFallback = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      stampAndCompressSource(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(objUrl);
    };
    img.src = objUrl;
  };

  const handleSubmit = async (useAi) => {
    if (!stampedDataUrl) {
      setErr("Capture or choose a photo first.");
      return;
    }
    setSubmitting(true);
    setErr("");
    try {
      let formalEntry = "";
      let skillsApplied = "";

      if (useAi) {
        const expanded = await onCallAiExpand({
          text: roughText.trim(),
          imageBase64: stampedDataUrl,
          imageMimeType: "image/jpeg",
          language,
          entryDate,
          locationLabel: locationLabel.trim(),
        });
        formalEntry = expanded.formal_entry || "";
        skillsApplied = expanded.skills_applied || "";
      }

      const created = await addLogEntry({
        entry_date: entryDate,
        capture_type: "camera",
        language,
        rough_text: roughText.trim(),
        formal_entry: formalEntry,
        skills_applied: skillsApplied,
        photo_data_url: stampedDataUrl,
        location_label: locationLabel.trim(),
      });
      onSaved(created);
    } catch (e) {
      setErr(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="Camera Capture (Compressed & Stamped)" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Date
            </label>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Language
            </label>
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="en">English</option>
              <option value="ms">Bahasa Melayu</option>
            </select>
          </div>
        </div>

        {/* Optional GPS / Location Stamp Input */}
        <div className="flex gap-2">
          <input
            type="text"
            value={locationLabel}
            onChange={(e) => setLocationLabel(e.target.value)}
            placeholder="Optional GPS / Lab stamp (bottom-left)"
            className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl"
          />
          <button
            type="button"
            onClick={fetchGpsLocation}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            GPS
          </button>
        </div>

        {/* Video / Preview Area */}
        <div className="rounded-2xl bg-slate-900 overflow-hidden border border-slate-200">
          {stampedDataUrl ? (
            <img
              src={stampedDataUrl}
              alt="Stamped preview"
              className="w-full max-h-64 object-contain bg-slate-950"
            />
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full max-h-60 object-cover ${cameraActive ? "block" : "hidden"}`}
            />
          )}

          {!cameraActive && !stampedDataUrl && (
            <div className="p-6 text-center text-slate-300 space-y-3">
              <Camera className="w-8 h-8 mx-auto text-emerald-400" />
              <p className="text-xs">
                Auto-resized to max 1024px JPEG (0.7) with Date, Time &amp; GPS stamped on
                the bottom-left via <code className="text-emerald-300">&lt;canvas&gt;</code>.
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Open Live Camera
                </button>
                <label className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Select Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileFallback}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {cameraActive && (
            <div className="p-3 bg-slate-900 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={captureFromVideo}
                className="px-5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Capture & Stamp
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="px-3 py-2 rounded-full bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <canvas ref={canvasRef} className="hidden" />

        {stampedDataUrl && (
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Compressed size: ~{stampedKb} KB (JPEG 0.7, max 1024px)</span>
            <button
              type="button"
              onClick={() => {
                setStampedDataUrl("");
                setStampedKb(0);
              }}
              className="font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Retake
            </button>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Caption / Rough Notes (optional)
          </label>
          <input
            type="text"
            value={roughText}
            onChange={(e) => setRoughText(e.target.value)}
            placeholder="e.g., Die-attach oven thermal profile setup..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
          />
        </div>

        {err && <p className="text-xs text-rose-600">{err}</p>}

        <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting || !stampedDataUrl}
            onClick={() => handleSubmit(false)}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Save Photo Offline
          </button>
          <button
            type="button"
            disabled={submitting || !stampedDataUrl}
            onClick={() => handleSubmit(true)}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Analyze Photo & Polish Entry
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Modal 4: Personal App PIN Prompt ---------- */
function PinPromptModal({ reason, onSubmit, onCancel }) {
  const [pin, setPin] = useState("");

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!pin.trim()) return;
    onSubmit(pin.trim());
  };

  return (
    <ModalShell title="Enter Personal App PIN" onClose={onCancel}>
      <form onSubmit={handleFormSubmit} className="space-y-3.5">
        <div className="flex items-start gap-2.5 bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-900">
          <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
          <p>{reason || "Enter your personal PIN to authorize AI polishing."}</p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            App PIN
          </label>
          <input
            autoFocus
            required
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter your APP_PIN"
            className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            Save & Continue
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ModalShell({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
