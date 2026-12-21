import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clipboard,
  Copy,
  ExternalLink,
  Kanban,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  API_BASE,
  createJob,
  deleteJob,
  listJobs,
  updateJob,
} from "../api.js";
import { analyzeJobDescription } from "../utils/jdMatcher.js";
import {
  ROLE_PRESET_OPTIONS,
  buildJobAiPrompt,
  countEnabledSkills,
  inferRolePreset,
} from "../utils/skillProfile.js";

const STATUSES = ["Saved", "Tailored", "Applied", "Interview", "Offer", "Rejected"];

const STATUS_STYLES = {
  Saved: "bg-slate-100 text-slate-700 border-slate-200",
  Tailored: "bg-sky-50 text-sky-700 border-sky-200",
  Applied: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Interview: "bg-amber-50 text-amber-800 border-amber-200",
  Offer: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

const EMPTY_FORM = {
  company: "",
  role: "",
  location: "",
  url: "",
  status: "Saved",
  date_applied: "",
  supporting_letter_ready: false,
  jd_text: "",
  notes: "",
};

function isFollowUpDueClient(job) {
  if (job.follow_up_due) return true;
  if (job.status !== "Applied" || !job.date_applied) return false;
  const parsed = new Date(`${job.date_applied}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  const diffDays = (Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays > 5;
}

function scoreBadgeColor(score) {
  if (score >= 70) return "bg-emerald-100 text-emerald-800 border-emerald-300";
  if (score >= 40) return "bg-amber-100 text-amber-800 border-amber-300";
  return "bg-slate-100 text-slate-700 border-slate-300";
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

export default function HuntMode({ skillOverrides = {}, onOpenSettings }) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState("kanban");
  const [search, setSearch] = useState("");
  const [showClipperInfo, setShowClipperInfo] = useState(false);

  // Per-job selected preset (defaults via inferRolePreset) & active local JD analysis
  const [jobPresets, setJobPresets] = useState({});
  const [localAnalyses, setLocalAnalyses] = useState({});
  const [copiedJobId, setCopiedJobId] = useState(null);

  // Job Add/Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const skillCounts = useMemo(
    () => countEnabledSkills(skillOverrides),
    [skillOverrides]
  );

  const loadJobs = async () => {
    try {
      setError("");
      const data = await listJobs();
      setJobs(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  // Re-compute any open JD Fit results immediately when Settings skill toggles or presets change
  useEffect(() => {
    setLocalAnalyses((prev) => {
      const next = {};
      for (const jobId of Object.keys(prev)) {
        const job = jobs.find((j) => String(j.id) === String(jobId));
        if (job && job.jd_text?.trim()) {
          const preset = jobPresets[job.id] || inferRolePreset(job.role);
          next[job.id] = analyzeJobDescription(job.jd_text, preset, skillOverrides);
        }
      }
      return next;
    });
  }, [skillOverrides, jobPresets, jobs]);

  const getPresetForJob = (job) => jobPresets[job.id] || inferRolePreset(job.role);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (j) =>
        j.company.toLowerCase().includes(q) ||
        j.role.toLowerCase().includes(q) ||
        (j.location || "").toLowerCase().includes(q) ||
        (j.notes || "").toLowerCase().includes(q) ||
        (j.jd_text || "").toLowerCase().includes(q)
    );
  }, [jobs, search]);

  const stats = useMemo(() => {
    const followUps = jobs.filter((j) => isFollowUpDueClient(j)).length;
    const applied = jobs.filter((j) => j.status === "Applied").length;
    const interviews = jobs.filter((j) => j.status === "Interview").length;
    const offers = jobs.filter((j) => j.status === "Offer").length;
    return { total: jobs.length, applied, followUps, interviews, offers };
  }, [jobs]);

  const openCreateModal = (defaultStatus = "Saved") => {
    setEditingJob(null);
    setForm({ ...EMPTY_FORM, status: defaultStatus });
    setModalOpen(true);
  };

  const openEditModal = (job) => {
    setEditingJob(job);
    setForm({
      company: job.company || "",
      role: job.role || "",
      location: job.location || "",
      url: job.url || "",
      status: job.status || "Saved",
      date_applied: job.date_applied || "",
      supporting_letter_ready: Boolean(job.supporting_letter_ready),
      jd_text: job.jd_text || "",
      notes: job.notes || "",
    });
    setModalOpen(true);
  };

  const handleSaveJob = async (e) => {
    e.preventDefault();
    if (!form.company.trim() || !form.role.trim()) return;
    setSaving(true);
    setError("");
    try {
      if (editingJob) {
        const updated = await updateJob(editingJob.id, form);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      } else {
        const created = await createJob(form);
        setJobs((prev) => [created, ...prev]);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickUpdate = async (jobId, patch) => {
    setError("");
    try {
      const updated = await updateJob(jobId, patch);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (jobId) => {
    setError("");
    try {
      await deleteJob(jobId);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePresetChange = (job, nextPreset) => {
    setJobPresets((prev) => ({ ...prev, [job.id]: nextPreset }));
    if (job.jd_text?.trim()) {
      const result = analyzeJobDescription(job.jd_text, nextPreset, skillOverrides);
      setLocalAnalyses((prev) => ({ ...prev, [job.id]: result }));
    }
  };

  // Instant weighted semiconductor JD Fit analysis — zero cloud API calls
  const handleAnalyzeLocal = (job) => {
    if (!job.jd_text?.trim()) {
      setError(`Add JD text to "${job.company} — ${job.role}" first to run Analyze JD Fit.`);
      openEditModal(job);
      return;
    }
    setError("");
    const preset = getPresetForJob(job);
    const result = analyzeJobDescription(job.jd_text, preset, skillOverrides);
    setLocalAnalyses((prev) => ({ ...prev, [job.id]: result }));
  };

  const handleCopyPrompt = async (job) => {
    try {
      const preset = getPresetForJob(job);
      const analysis =
        localAnalyses[job.id] ||
        (job.jd_text
          ? analyzeJobDescription(job.jd_text, preset, skillOverrides)
          : null);
      const prompt = buildJobAiPrompt(job, analysis, preset, skillOverrides);
      await copyTextToClipboard(prompt);
      setCopiedJobId(job.id);
      setTimeout(() => {
        setCopiedJobId((cur) => (cur === job.id ? null : cur));
      }, 2000);
    } catch (err) {
      setError(err.message || "Could not copy prompt to clipboard.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <StatCard label="Total Tracked" value={stats.total} />
        <StatCard label="Applied" value={stats.applied} accent="text-indigo-700" />
        <StatCard
          label="Follow Up Due"
          value={stats.followUps}
          accent={stats.followUps > 0 ? "text-amber-700" : "text-slate-600"}
          highlight={stats.followUps > 0}
        />
        <StatCard label="Interviews" value={stats.interviews} accent="text-sky-700" />
        <StatCard label="Offers" value={stats.offers} accent="text-emerald-700" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, role, location, or JD keywords..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setView("kanban")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                view === "kanban"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                view === "table"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            My Skills ({skillCounts.enabled}/{skillCounts.total})
          </button>

          <button
            type="button"
            onClick={() => setShowClipperInfo((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Clipboard className="w-3.5 h-3.5" />
            Clip API
          </button>

          <button
            type="button"
            onClick={() => openCreateModal("Saved")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Internship
          </button>
        </div>
      </div>

      {/* Chrome Extension Clip API Reference Banner */}
      {showClipperInfo && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-slate-700 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-indigo-950">
              Chrome Extension Clipper Endpoint (CORS enabled for chrome-extension://*)
            </span>
            <button
              type="button"
              onClick={() => setShowClipperInfo(false)}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <pre className="bg-slate-900 text-slate-100 p-3 rounded-xl overflow-x-auto text-[11px] leading-relaxed">
{`POST ${API_BASE}/api/jobs/clip
Content-Type: application/json

{
  "title": "Packaging Process Intern",
  "company": "Intel Malaysia",
  "url": "https://jobs.intel.com/...",
  "jd_text": "Full job description text..."
}`}
          </pre>
        </div>
      )}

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

      {/* Main Views */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading applications...
        </div>
      ) : view === "kanban" ? (
        <div className="flex lg:grid lg:grid-cols-3 xl:grid-cols-6 gap-3 overflow-x-auto pb-3 snap-x">
          {STATUSES.map((status) => {
            const colJobs = filteredJobs.filter((j) => j.status === status);
            return (
              <div
                key={status}
                className="min-w-[290px] lg:min-w-0 flex-1 bg-slate-100/80 rounded-2xl border border-slate-200/80 p-2.5 flex flex-col gap-2.5 snap-start"
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full border ${STATUS_STYLES[status]}`}
                    >
                      {status}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {colJobs.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(status)}
                    title={`Add to ${status}`}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2.5 flex-1">
                  {colJobs.length === 0 ? (
                    <div className="text-center py-6 px-2 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                      No roles in {status}
                    </div>
                  ) : (
                    colJobs.map((job) => (
                      <JobCard
                        key={job.id}
                        job={job}
                        preset={getPresetForJob(job)}
                        analysis={localAnalyses[job.id] || null}
                        copied={copiedJobId === job.id}
                        onPresetChange={(p) => handlePresetChange(job, p)}
                        onEdit={() => openEditModal(job)}
                        onDelete={() => handleDelete(job.id)}
                        onAnalyze={() => handleAnalyzeLocal(job)}
                        onCopyPrompt={() => handleCopyPrompt(job)}
                        onQuickUpdate={(patch) => handleQuickUpdate(job.id, patch)}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3 px-3.5 font-semibold">Company & Role</th>
                <th className="py-3 px-3 font-semibold">Status</th>
                <th className="py-3 px-3 font-semibold">Preset</th>
                <th className="py-3 px-3 font-semibold">EIT Letter</th>
                <th className="py-3 px-3 font-semibold">Weighted JD Fit</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No applications found. Click "Add Internship" to track your first role.
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => {
                  const followUp = isFollowUpDueClient(job);
                  const fit = localAnalyses[job.id];
                  const preset = getPresetForJob(job);
                  return (
                    <tr
                      key={job.id}
                      className={followUp ? "bg-amber-50/50" : "hover:bg-slate-50/70"}
                    >
                      <td className="py-3 px-3.5 align-top">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{job.company}</span>
                          {followUp && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              Follow Up Due
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600">{job.role}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                          {job.location && (
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="w-3 h-3" />
                              {job.location}
                            </span>
                          )}
                          {job.date_applied && <span>Applied: {job.date_applied}</span>}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <select
                          aria-label="Job status"
                          value={job.status}
                          onChange={(e) =>
                            handleQuickUpdate(job.id, { status: e.target.value })
                          }
                          className={`text-xs font-semibold px-2 py-1 rounded-lg border cursor-pointer ${STATUS_STYLES[job.status]}`}
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <select
                          aria-label="Role preset"
                          value={preset}
                          onChange={(e) => handlePresetChange(job, e.target.value)}
                          className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 cursor-pointer"
                        >
                          {ROLE_PRESET_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(job.supporting_letter_ready)}
                            onChange={(e) =>
                              handleQuickUpdate(job.id, {
                                supporting_letter_ready: e.target.checked,
                              })
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Ready</span>
                        </label>
                      </td>
                      <td className="py-3 px-3 align-top max-w-xs">
                        {fit ? (
                          <div className="space-y-1">
                            <span
                              className={`inline-block text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${scoreBadgeColor(
                                fit.score
                              )}`}
                            >
                              {fit.score}% Match ({fit.matched.length}/{fit.totalFound})
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {fit.matched.slice(0, 6).map((item) => (
                                <span
                                  key={item.id}
                                  title={`${item.category} (weight ${item.weight})`}
                                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200"
                                >
                                  {item.term}
                                </span>
                              ))}
                              {fit.missing.slice(0, 4).map((item) => (
                                <span
                                  key={item.id}
                                  title={`${item.category} (weight ${item.weight})`}
                                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200"
                                >
                                  -{item.term}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Click Analyze JD Fit
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleAnalyzeLocal(job)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            Analyze JD Fit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyPrompt(job)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 cursor-pointer"
                          >
                            {copiedJobId === job.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy Prompt
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(job)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(job.id)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Job Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingJob ? "Edit Internship Application" : "Add Internship Application"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveJob} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    placeholder="e.g., Intel Malaysia"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Role *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    placeholder="e.g., Packaging Process Intern"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="Penang / Kulim"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Date Applied
                  </label>
                  <input
                    type="date"
                    value={form.date_applied}
                    onChange={(e) => setForm({ ...form, date_applied: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Job Portal URL
                </label>
                <input
                  type="url"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.supporting_letter_ready}
                  onChange={(e) =>
                    setForm({ ...form, supporting_letter_ready: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-medium">
                  University Supporting / EIT Placement Letter Ready
                </span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Job Description (JD Text — used by Analyze JD Fit &amp; Copy Prompt)
                </label>
                <textarea
                  rows={4}
                  value={form.jd_text}
                  onChange={(e) => setForm({ ...form, jd_text: e.target.value })}
                  placeholder="Paste full job description here..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Recruiter name, tailored resume version, follow-up notes..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingJob ? "Save Changes" : "Create Internship"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, accent = "text-slate-900", highlight = false }) {
  return (
    <div
      className={`rounded-2xl border p-3 shadow-xs ${
        highlight ? "bg-amber-50 border-amber-300" : "bg-white border-slate-200"
      }`}
    >
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className={`text-xl font-bold mt-0.5 ${accent}`}>{value}</div>
    </div>
  );
}

function JobCard({
  job,
  preset,
  analysis,
  copied,
  onPresetChange,
  onEdit,
  onDelete,
  onAnalyze,
  onCopyPrompt,
  onQuickUpdate,
}) {
  const followUp = isFollowUpDueClient(job);

  return (
    <article
      className={`rounded-xl border p-3 shadow-xs transition-all space-y-2.5 ${
        followUp
          ? "bg-amber-50/70 border-amber-300 ring-1 ring-amber-300/70"
          : "bg-white border-slate-200"
      }`}
    >
      {/* Top Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 leading-snug truncate">
            {job.company}
          </h3>
          <p className="text-xs text-slate-600 leading-snug">{job.role}</p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {job.url && (
            <a
              href={job.url}
              target="_blank"
              rel="noreferrer"
              className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-slate-100"
              title="Open portal link"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onEdit}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="Edit job"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
            title="Delete job"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Follow Up Due Badge */}
      {followUp && (
        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Follow Up Due (Applied {job.date_applied})
        </div>
      )}

      {/* Meta */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
        {job.location && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            {job.location}
          </span>
        )}
        {job.date_applied && !followUp && <span>Applied: {job.date_applied}</span>}
      </div>

      {/* Supporting Letter Checkbox + Status Switcher */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(job.supporting_letter_ready)}
            onChange={(e) =>
              onQuickUpdate({ supporting_letter_ready: e.target.checked })
            }
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Letter Ready</span>
        </label>

        <select
          aria-label="Move job status"
          value={job.status}
          onChange={(e) => onQuickUpdate({ status: e.target.value })}
          className="text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-0.5 text-slate-700 cursor-pointer"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Role Preset Selector */}
      <div className="flex items-center justify-between gap-2">
        <label className="text-[10.5px] font-semibold text-slate-500">
          Fit Preset:
        </label>
        <select
          aria-label="JD fit role preset"
          value={preset}
          onChange={(e) => onPresetChange(e.target.value)}
          className="flex-1 text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 cursor-pointer"
        >
          {ROLE_PRESET_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Instant Local JD Fit + 1-Click Copy Prompt Buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onAnalyze}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          Analyze JD Fit
        </button>

        <button
          type="button"
          onClick={onCopyPrompt}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              Copied!
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              Copy Prompt
            </>
          )}
        </button>
      </div>

      {/* Weighted Match %, Matched Chips & Missing Chips */}
      {analysis && (
        <div className="space-y-2 pt-1.5 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${scoreBadgeColor(
                analysis.score
              )}`}
            >
              {analysis.score}% Fit
            </span>
            <span className="text-[10.5px] text-slate-500">
              {analysis.matched.length} matched &bull; {analysis.missing.length} missing
            </span>
          </div>

          {analysis.matched.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Matched
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.matched.map((item) => (
                  <span
                    key={item.id}
                    title={`${item.category} • matched "${item.foundAs}" • weight ${item.weight}`}
                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200"
                  >
                    {item.term}
                  </span>
                ))}
              </div>
            </div>
          )}

          {analysis.missing.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                Missing
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.missing.map((item) => (
                  <span
                    key={item.id}
                    title={`${item.category} • found "${item.foundAs}" • weight ${item.weight}`}
                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200"
                  >
                    {item.term}
                  </span>
                ))}
              </div>
            </div>
          )}

          {analysis.totalFound === 0 && (
            <p className="text-[11px] text-slate-500">
              No semiconductor keywords from lexicon detected in this JD.
            </p>
          )}
        </div>
      )}

      {job.notes && (
        <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2 py-1.5 line-clamp-2">
          {job.notes}
        </p>
      )}
    </article>
  );
}
