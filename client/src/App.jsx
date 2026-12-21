import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Briefcase,
  Settings,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import { getHealth } from "./api.js";
import HuntMode from "./components/HuntMode.jsx";
import LogbookMode from "./components/LogbookMode.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import { getSavedStudentMeta } from "./utils/logbookDb.js";
import { getSkillOverrides } from "./utils/skillProfile.js";

function getInitialMode() {
  const params = new URLSearchParams(window.location.search);
  const explicit = params.get("mode");
  if (explicit === "hunt" || explicit === "logbook") return explicit;
  // Mobile screens default straight to standalone Logbook Mode
  if (window.innerWidth < 768) return "logbook";
  return "logbook";
}

export default function App() {
  const [mode, setMode] = useState(getInitialMode);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logbookRefreshSignal, setLogbookRefreshSignal] = useState(0);
  const [studentMeta, setStudentMeta] = useState(() => getSavedStudentMeta());
  const [skillOverrides, setSkillOverrides] = useState(() => getSkillOverrides());

  const [health, setHealth] = useState({
    ok: false,
    loading: false,
    model: "gemini-3.5-flash-lite",
    geminiConfigured: false,
  });

  // Only probe the local Hunt Mode Express server when Hunt Mode is active
  useEffect(() => {
    if (mode !== "hunt") return;
    let active = true;
    setHealth((prev) => ({ ...prev, loading: true }));
    getHealth()
      .then((data) => {
        if (active) setHealth({ ...data, loading: false });
      })
      .catch(() => {
        if (active)
          setHealth((prev) => ({ ...prev, ok: false, loading: false }));
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const switchMode = (next) => {
    setMode(next);
    const url = new URL(window.location.href);
    url.searchParams.set("mode", next);
    window.history.replaceState({}, "", url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt="Intern OS"
              className="w-8 h-8 rounded-lg shadow-sm shrink-0"
            />
            <div className="leading-tight truncate">
              <h1 className="text-sm sm:text-base font-bold tracking-tight flex items-center gap-1.5">
                Intern OS
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                  <Sparkles className="w-2.5 h-2.5" />
                  {mode === "logbook" ? "PWA Offline" : health.aiProvider || "Zero-API"}
                </span>
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {studentMeta?.name || "Engineering Internship Workspace"}
              </p>
            </div>
          </div>

          {/* Desktop Mode Toggle Pill (on mobile, accessible cleanly via Settings) */}
          <nav
            aria-label="Workspace mode"
            className="hidden sm:flex items-center bg-slate-800/90 p-1 rounded-xl border border-slate-700/80"
          >
            <button
              type="button"
              onClick={() => switchMode("logbook")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                mode === "logbook"
                  ? "bg-emerald-500 text-white shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Logbook</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode("hunt")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                mode === "hunt"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>Hunt</span>
            </button>
          </nav>

          {/* Right Controls: Local API Pill (Hunt only) + Settings Button */}
          <div className="flex items-center gap-2">
            {mode === "hunt" && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs ${
                  health.ok
                    ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-300"
                    : "bg-rose-500/15 border-rose-400/30 text-rose-300"
                }`}
              >
                {health.ok ? (
                  <Wifi className="w-3 h-3" />
                ) : (
                  <WifiOff className="w-3 h-3" />
                )}
                {health.loading
                  ? "Checking..."
                  : health.ok
                  ? "Local API"
                  : "Local Offline"}
              </span>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open Settings and Backup"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden xs:inline sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {mode === "hunt" && !health.loading && !health.ok && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900">
            Hunt Mode requires your local desktop backend at{" "}
            <code className="font-mono font-semibold">http://localhost:3001</code>.
            Logbook Mode works 24/7 offline without it.
          </div>
        )}

        {mode === "hunt" ? (
          <HuntMode
            skillOverrides={skillOverrides}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : (
          <LogbookMode
            studentMeta={studentMeta}
            refreshSignal={logbookRefreshSignal}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      {settingsOpen && (
        <SettingsModal
          mode={mode}
          onSwitchMode={switchMode}
          studentMeta={studentMeta}
          onStudentMetaChange={setStudentMeta}
          skillOverrides={skillOverrides}
          onSkillOverridesChange={setSkillOverrides}
          onLogbookChanged={() => setLogbookRefreshSignal((n) => n + 1)}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
