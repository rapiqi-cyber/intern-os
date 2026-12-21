import keywordData from "../data/semiconductorKeywords.json";
import { analyzeJobDescription } from "./jdMatcher.js";

export const SKILL_OVERRIDES_STORAGE_KEY = "intern_os_skill_overrides";

export const ROLE_PRESET_OPTIONS = [
  { value: "general", label: "General" },
  { value: "packaging", label: "Packaging" },
  { value: "process", label: "Process / Fab" },
  { value: "fa_reliability", label: "FA / Reliability" },
  { value: "quality_yield", label: "Quality / Yield" },
];

export const CANDIDATE_HIGHLIGHTS = [
  "Danish Rafiqi bin Kamarul Nizam — 3rd-year B.Eng (Hons) Materials Engineering (IIUM x MCUT Taiwan 2+2 Dual-Degree, CGPA 3.29/4.00, Dean's List)",
  "Credentials: ASU & Intel Semiconductor Packaging Specialization; MCUT CVD Lab License",
  "Internship Window: June 2027 – September 2027 (min. 10 weeks, IIUM EIT MTRE 3500; Malaysia)",
];

/**
 * Auto-selects the best semiconductor role preset from a job title.
 */
export function inferRolePreset(roleTitle = "") {
  const title = String(roleTitle || "").toLowerCase();
  if (!title) return "general";

  if (
    /packag|osat|assembly|substrate|mold|die\s?attach|flip[\s-]?chip|wire\s?bond|solder|smt|bga|qfn|tim\b|thermal|npi/.test(
      title
    )
  ) {
    return "packaging";
  }

  if (
    /failure\s?analysis|\bfa\b|reliab|characteriz|qualif|jedec|aec|metrology|analytical|lab\b/.test(
      title
    )
  ) {
    return "fa_reliability";
  }

  if (
    /quality|yield|\bspc\b|\bqe\b|compliance|rohs|reach|imds|audit|supplier|defect|fmea|six\s?sigma/.test(
      title
    )
  ) {
    return "quality_yield";
  }

  if (
    /process|integration|fab|wafer|thin[\s-]?film|cvd|pvd|etch|litho|cmp|equipment|sustaining|mosfet|manufacturing|production/.test(
      title
    )
  ) {
    return "process";
  }

  return "general";
}

export function getSkillOverrides() {
  try {
    const raw = localStorage.getItem(SKILL_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

export function saveSkillOverrides(overrides) {
  const clean = {};
  for (const [key, val] of Object.entries(overrides || {})) {
    clean[key] = Boolean(val);
  }
  try {
    localStorage.setItem(SKILL_OVERRIDES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function resetSkillOverrides() {
  try {
    localStorage.removeItem(SKILL_OVERRIDES_STORAGE_KEY);
  } catch {
    // ignore
  }
  return {};
}

export function isSkillEnabled(item, overrides = {}) {
  return Object.prototype.hasOwnProperty.call(overrides, item.id)
    ? Boolean(overrides[item.id])
    : Boolean(item.hasSkill);
}

export function countEnabledSkills(overrides = {}) {
  let count = 0;
  for (const item of keywordData.keywords) {
    if (isSkillEnabled(item, overrides)) count++;
  }
  return { enabled: count, total: keywordData.keywords.length };
}

export function buildJobAiPrompt(job, analysis = null, rolePreset = "general", overrides = {}) {
  const fit =
    analysis ||
    (job.jd_text
      ? analyzeJobDescription(job.jd_text, rolePreset, overrides)
      : null);

  const matchedTerms = fit?.matched?.map((m) => m.term) || [];
  const missingTerms = fit?.missing?.map((m) => m.term) || [];

  return [
    "Act as a semiconductor & materials engineering internship career coach.",
    "Help tailor my application strictly using my verified background — never fabricate skills, tools, or metrics.",
    "",
    "=== TARGET INTERNSHIP ===",
    `Company: ${job.company || "(Not specified)"}`,
    `Role: ${job.role || "(Not specified)"}`,
    `Role Track Preset: ${rolePreset}`,
    job.location ? `Location: ${job.location}` : "",
    job.url ? `URL: ${job.url}` : "",
    "",
    "=== MY PROFILE HIGHLIGHTS ===",
    ...CANDIDATE_HIGHLIGHTS.map((h) => `- ${h}`),
    "",
    fit
      ? [
          `=== LOCAL JD FIT SUMMARY (${fit.score}% weighted match, ${fit.totalFound} keywords found) ===`,
          `Matched Skills: ${matchedTerms.length ? matchedTerms.join(", ") : "None detected"}`,
          `Missing Keywords to Address / Prepare: ${
            missingTerms.length ? missingTerms.join(", ") : "None detected"
          }`,
        ].join("\n")
      : "",
    "",
    "=== JOB DESCRIPTION ===",
    job.jd_text?.trim() || "(No JD text saved yet — paste JD here)",
    "",
    "=== PLEASE PROVIDE ===",
    "1. Top 3 tailored resume bullets strictly grounded in my verified background.",
    "2. Brief talking points to address the Missing Keywords honestly in an interview.",
    "3. A concise, formal IIUM EIT (MTRE 3500) application email for June–September 2027.",
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");
}
