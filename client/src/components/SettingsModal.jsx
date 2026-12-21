import React, { useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Briefcase,
  Check,
  CheckSquare,
  Database,
  Download,
  KeyRound,
  RotateCcw,
  Search,
  Upload,
  User,
  X,
} from "lucide-react";
import keywordData from "../data/semiconductorKeywords.json";
import {
  exportLogbookBackupJson,
  getSavedPin,
  restoreLogbookBackupJson,
  savePin,
  saveStudentMeta,
} from "../utils/logbookDb.js";
import {
  countEnabledSkills,
  isSkillEnabled,
  resetSkillOverrides,
  saveSkillOverrides,
} from "../utils/skillProfile.js";
import { toIsoDate } from "../utils/weekUtils.js";

export default function SettingsModal({
  mode,
  onSwitchMode,
  studentMeta,
  onStudentMetaChange,
  skillOverrides = {},
  onSkillOverridesChange,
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

  const [skillQuery, setSkillQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");

  const [replaceOnRestore, setReplaceOnRestore] = useState(false);
  const [backupMsg, setBackupMsg] = useState({ type: "", text: "" });
  const fileInputRef = useRef(null);

  const skillCounts = useMemo(
    () => countEnabledSkills(skillOverrides),
    [skillOverrides]
  );

  const filteredKeywords = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    return keywordData.keywords.filter((item) => {
      if (activeCategory !== "all" && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.term.toLowerCase().includes(q) ||
        (keywordData.categories[item.category] || "").toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [skillQuery, activeCategory]);

  const handleToggleSkill = (item) => {
    const current = isSkillEnabled(item, skillOverrides);
    const next = saveSkillOverrides({ ...skillOverrides, [item.id]: !current });
    onSkillOverridesChange?.(next);
  };

  const handleResetSkills = () => {
    const cleared = resetSkillOverrides();
    onSkillOverridesChange?.(cleared);
  };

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
      <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Settings, Skills &amp; Backup
            </h2>
            <p className="text-[11px] text-slate-500">
              Zero-API Offline PWA &bull; IndexedDB &amp; localStorage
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
          </section>

          {/* 2. Customizable Semiconductor Skills Checklist (from semiconductorKeywords.json) */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-indigo-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  My Completed Skills ({skillCounts.enabled} / {skillCounts.total})
                </h3>
              </div>
              <button
                type="button"
                onClick={handleResetSkills}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Defaults
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Toggle skills on/off as you complete labs or courses (e.g.,{" "}
              <code className="font-mono text-[11px]">uv_vis</code>,{" "}
              <code className="font-mono text-[11px]">sem</code>,{" "}
              <code className="font-mono text-[11px]">jmp</code>,{" "}
              <code className="font-mono text-[11px]">ansys_fea</code>). Saved to{" "}
              <code className="font-mono text-[11px]">localStorage</code> and applied live
              in Hunt Mode.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={skillQuery}
                  onChange={(e) => setSkillQuery(e.target.value)}
                  placeholder="Filter skills (e.g., sem, uv_vis, jmp, ansys_fea)..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              <select
                aria-label="Filter skill category"
                value={activeCategory}
                onChange={(e) => setActiveCategory(e.target.value)}
                className="text-xs font-medium bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700 cursor-pointer"
              >
                <option value="all">All Categories</option>
                {Object.entries(keywordData.categories).map(([catKey, catLabel]) => (
                  <option key={catKey} value={catKey}>
                    {catLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {filteredKeywords.map((item) => {
                const checked = isSkillEnabled(item, skillOverrides);
                return (
                  <label
                    key={item.id}
                    className={`flex items-start gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleSkill(item)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="min-w-0 leading-tight">
                      <span className="font-semibold block truncate">{item.term}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {item.id}
                      </span>
                    </span>
                  </label>
                );
              })}
              {filteredKeywords.length === 0 && (
                <div className="col-span-full py-4 text-center text-xs text-slate-400">
                  No skills match "{skillQuery}".
                </div>
              )}
            </div>
          </section>

          {/* 3. Backup / Restore JSON */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Backup / Restore JSON (IndexedDB)
              </h3>
            </div>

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

          {/* 4. Optional Personal App PIN */}
          <section className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-slate-500" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Optional Serverless AI PIN (Not Required)
              </h3>
            </div>
            <form onSubmit={handleSavePin} className="flex gap-2">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Optional Vercel APP_PIN"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl"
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
          </section>

          {/* 5. Student Export Metadata */}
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
