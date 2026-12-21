import React, { useRef, useState } from "react";
import {
  BookOpen,
  Briefcase,
  Check,
  Database,
  Download,
  KeyRound,
  Upload,
  User,
  X,
} from "lucide-react";
import {
  exportLogbookBackupJson,
  getSavedPin,
  restoreLogbookBackupJson,
  savePin,
  saveStudentMeta,
} from "../utils/logbookDb.js";
import { toIsoDate } from "../utils/weekUtils.js";

export default function SettingsModal({
  mode,
  onSwitchMode,
  studentMeta,
  onStudentMetaChange,
  onLogbookChanged,
  onClose,
}) {
  const [pinInput, setPinInput] = useState(getSavedPin());
  const [pinSavedNotice, setPinSavedNotice] = useState(false);

  const [studentForm, setStudentForm] = useState({
    name: studentMeta?.name || "",
    matric: studentMeta?.matric || "",
    programme: studentMeta?.programme || "",
    courseCode: studentMeta?.courseCode || "",
  });
  const [studentSaved, setStudentSaved] = useState(false);

  const [replaceOnRestore, setReplaceOnRestore] = useState(false);
  const [backupMsg, setBackupMsg] = useState({ type: "", text: "" });
  const fileInputRef = useRef(null);

  const handleSavePin = (e) => {
    e.preventDefault();
    savePin(pinInput);
    setPinSavedNotice(true);
    setTimeout(() => setPinSavedNotice(false), 2000);
  };

  const handleSaveStudent = (e) => {
    e.preventDefault();
    const updated = saveStudentMeta(studentForm);
    onStudentMetaChange(updated);
    setStudentSaved(true);
    setTimeout(() => setStudentSaved(false), 2000);
  };

  const handleExportBackup = async () => {
    setBackupMsg({ type: "", text: "" });
    try {
      const payload = await exportLogbookBackupJson();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `intern-os-logbook-backup-${toIsoDate(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setBackupMsg({
        type: "success",
        text: `Exported ${payload.entries.length} logbook ${
          payload.entries.length === 1 ? "entry" : "entries"
        } to JSON.`,
      });
    } catch (err) {
      setBackupMsg({ type: "error", text: err.message || "Backup export failed." });
    }
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupMsg({ type: "", text: "" });
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const result = await restoreLogbookBackupJson(parsed, {
        replace: replaceOnRestore,
      });
      if (parsed.student) {
        onStudentMetaChange(saveStudentMeta(parsed.student));
      }
      onLogbookChanged();
      setBackupMsg({
        type: "success",
        text: `Restored ${result.imported} ${
          result.imported === 1 ? "entry" : "entries"
        } into IndexedDB.`,
      });
    } catch (err) {
      setBackupMsg({
        type: "error",
        text: err.message || "Failed to import backup JSON.",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Settings & Backup</h2>
            <p className="text-[11px] text-slate-500">
              Standalone Mobile PWA &bull; Local IndexedDB Storage
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* 1. Workspace Mode Switcher */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Workspace Mode
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSwitchMode("logbook");
                  onClose();
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  mode === "logbook"
                    ? "bg-emerald-50 border-emerald-400 text-emerald-900"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <BookOpen className="w-4 h-4" />
                Logbook (PWA)
              </button>
              <button
                type="button"
                onClick={() => {
                  onSwitchMode("hunt");
                  onClose();
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  mode === "hunt"
                    ? "bg-indigo-50 border-indigo-400 text-indigo-900"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Briefcase className="w-4 h-4" />
                Hunt (Local)
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Logbook Mode defaults on mobile and runs 24/7 offline. Hunt Mode connects
              to your local desktop server (<code className="font-mono">localhost:3001</code>).
            </p>
          </section>

          {/* 2. Backup / Restore JSON */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Backup / Restore JSON (IndexedDB)
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              All logbook entries, timestamps, AI-polished text, and stamped photos live
              locally on this device. Export a JSON snapshot anytime.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Backup JSON
              </button>

              <label className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Restore JSON
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
              </label>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceOnRestore}
                onChange={(e) => setReplaceOnRestore(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Replace existing device entries when restoring (otherwise merges)</span>
            </label>

            {backupMsg.text && (
              <div
                className={`text-xs px-3 py-2 rounded-xl border ${
                  backupMsg.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                {backupMsg.text}
              </div>
            )}
          </section>

          {/* 3. Personal App PIN */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Personal AI PIN (x-app-pin)
              </h3>
            </div>
            <form onSubmit={handleSavePin} className="flex gap-2">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Matches Vercel APP_PIN env var"
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {pinSavedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </>
                ) : (
                  "Save PIN"
                )}
              </button>
            </form>
            <p className="text-[11px] text-slate-500">
              Stored in <code className="font-mono">localStorage</code> on this phone and
              sent as <code className="font-mono">x-app-pin</code> to{" "}
              <code className="font-mono">/api/expand</code>.
            </p>
          </section>

          {/* 4. Student Export Metadata */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <User className="w-4 h-4 text-slate-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Logbook Export Header Info
              </h3>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={studentForm.name}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, name: e.target.value })
                  }
                  placeholder="Student Name"
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
                <input
                  type="text"
                  value={studentForm.matric}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, matric: e.target.value })
                  }
                  placeholder="Matric No."
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <input
                type="text"
                value={studentForm.programme}
                onChange={(e) =>
                  setStudentForm({ ...studentForm, programme: e.target.value })
                }
                placeholder="Programme"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={studentForm.courseCode}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, courseCode: e.target.value })
                  }
                  placeholder="Course Code"
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {studentSaved ? "Saved!" : "Save Info"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
