import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_OLLAMA_URL = "http://localhost:11434";
export const DEFAULT_OLLAMA_MODEL = "qwen3:4b";

const LOCAL_KEYWORDS = [
  "Semiconductor Packaging",
  "2.5D/3D",
  "CTE Mismatch",
  "TIMs",
  "Die Attach",
  "Transfer Molding",
  "PVD",
  "CVD",
  "Wafer Fabrication",
  "Wafer Cleaning",
  "RCA Cleaning",
  "SEM",
  "EDS",
  "XRD",
  "UV-Vis",
  "Raman Spectroscopy",
  "SPC",
  "DOE",
  "JMP",
  "Python",
  "Pandas",
  "NumPy",
  "Matplotlib",
  "ANSYS",
  "FEA",
  "Fusion 360",
  "Excel",
  "Failure Analysis",
  "Power MOSFET",
  "Process Integration",
  "RoHS",
  "REACH",
  "IMDS",
  "SAP EHSM",
  "BOM",
  "Materials Engineering",
  "Cleanroom",
  "Reliability",
];

export function getAiProvider() {
  const raw = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (raw === "ollama" || raw === "gemini" || raw === "local") return raw;
  return isGeminiConfigured() ? "gemini" : "local";
}

export function getGeminiModel() {
  return (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
}

export function getOllamaConfig() {
  return {
    url: (process.env.OLLAMA_URL || DEFAULT_OLLAMA_URL).trim().replace(/\/+$/, ""),
    model: (process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL).trim(),
  };
}

export function isGeminiConfigured() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return Boolean(key && key !== "your_gemini_api_key_here");
}

function extractJson(text) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function analyzeJdLocalFallback({ company, role, jd_text }) {
  const text = String(jd_text || "").trim();
  const matched = [];
  for (const kw of LOCAL_KEYWORDS) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(kw)}(?![a-z0-9])`, "i");
    if (re.test(text)) {
      matched.push(kw);
      if (matched.length >= 8) break;
    }
  }

  const reqLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*–—]+/, "").trim())
    .filter((l) => l.length >= 16 && l.length <= 180)
    .filter((l) =>
      /\b(cgpa|gpa|degree|bachelor|month|week|minimum|experience|proficient|knowledge|skill|engineering|python|jmp|spc|doe|sem|xrd|cvd|pvd|rohs|reach|imds|ansys)\b/i.test(
        l
      )
    )
    .slice(0, 5);

  return {
    keywords: matched,
    requirements: reqLines,
    fit_summary: `Local keyword analysis for ${role || "role"} at ${
      company || "target company"
    }: detected ${matched.length} matching technical keywords without external AI.`,
    provider: "local-fallback",
    model: "rule-based-matcher",
  };
}

function expandLogbookLocalFallback({
  roughText = "",
  language = "en",
  locationLabel = "",
  toolEquipment = "",
  task = "",
  observationResult = "",
  takeaway = "",
}) {
  const ensurePeriod = (s) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);
  const cleanRough = String(roughText || "").trim();
  const tool = String(toolEquipment || "").trim();
  const taskStr = String(task || "").trim();
  const obs = String(observationResult || "").trim();
  const take = String(takeaway || "").trim();

  let formal = "";
  if (language === "ms") {
    const parts = [];
    if (tool && taskStr) {
      parts.push(
        ensurePeriod(`Dengan menggunakan ${tool}, pelatih telah melaksanakan tugasan: ${taskStr}`)
      );
    } else if (taskStr) {
      parts.push(ensurePeriod(`Pelatih telah melaksanakan tugasan: ${taskStr}`));
    } else if (cleanRough) {
      parts.push(ensurePeriod(`Pelatih telah merekodkan aktiviti harian berikut: ${cleanRough}`));
    }
    if (obs) parts.push(ensurePeriod(`Pemerhatian / Keputusan: ${obs}`));
    if (take) parts.push(ensurePeriod(`Pengajaran Kejuruteraan: ${take}`));
    if (locationLabel) parts.push(ensurePeriod(`Lokasi kerja: ${locationLabel}`));
    formal = parts.join(" ");
  } else {
    const parts = [];
    if (tool && taskStr) {
      parts.push(ensurePeriod(`Utilizing ${tool}, the trainee ${taskStr}`));
    } else if (taskStr) {
      parts.push(ensurePeriod(`The trainee completed the following task: ${taskStr}`));
    } else if (cleanRough) {
      parts.push(ensurePeriod(`The trainee documented the following engineering activity: ${cleanRough}`));
    }
    if (obs) parts.push(ensurePeriod(`Observation / Result: ${obs}`));
    if (take) parts.push(ensurePeriod(`Key Takeaway: ${take}`));
    if (locationLabel) parts.push(ensurePeriod(`Work area: ${locationLabel}`));
    formal = parts.join(" ");
  }

  const detectedSkills = [];
  const scanSource = `${tool} ${taskStr} ${cleanRough}`;
  for (const kw of LOCAL_KEYWORDS) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(kw)}(?![a-z0-9])`, "i");
    if (re.test(scanSource)) {
      detectedSkills.push(kw);
      if (detectedSkills.length >= 5) break;
    }
  }

  return {
    formal_entry: formal || cleanRough,
    skills_applied:
      tool || detectedSkills.join(", ") || "Engineering documentation & technical practice",
    provider: "local-fallback",
    model: "structured-template",
  };
}

async function callOllamaChatJson({ systemPrompt, userPrompt }) {
  const { url, model } = getOllamaConfig();
  const res = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      stream: false,
      format: "json",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const content = data?.message?.content || "";
  return { parsed: extractJson(content), model };
}

export async function analyzeJobDescription({ company, role, jd_text }) {
  const provider = getAiProvider();

  const prompt = [
    "You are an expert semiconductor and engineering internship advisor.",
    `Analyze the following job description for ${role || "an engineering internship"} at ${company || "the target company"}.`,
    "Return ONLY valid JSON matching this schema:",
    "{",
    '  "keywords": ["8 concise technical keywords/tools/processes from the JD"],',
    '  "requirements": ["4 to 6 concise key qualifications, eligibility, or technical requirements"],',
    '  "fit_summary": "2 concise sentences highlighting what the applicant should emphasize."',
    "}",
    "",
    "JOB DESCRIPTION:",
    jd_text,
  ].join("\n");

  if (provider === "ollama") {
    try {
      const { parsed, model } = await callOllamaChatJson({
        systemPrompt: "Return strictly valid JSON only.",
        userPrompt: prompt,
      });
      return {
        keywords: Array.isArray(parsed.keywords)
          ? parsed.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 8)
          : [],
        requirements: Array.isArray(parsed.requirements)
          ? parsed.requirements.map((r) => String(r).trim()).filter(Boolean).slice(0, 8)
          : [],
        fit_summary: parsed.fit_summary ? String(parsed.fit_summary).trim() : "",
        provider: "ollama",
        model,
      };
    } catch (err) {
      console.warn(`[Intern OS] Ollama unavailable (${err.message}); falling back to local JD matcher.`);
      return analyzeJdLocalFallback({ company, role, jd_text });
    }
  }

  if (provider === "gemini" && isGeminiConfigured()) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
      const model = getGeminiModel();
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: "application/json", temperature: 0.2 },
      });
      const parsed = extractJson(response.text);
      return {
        keywords: Array.isArray(parsed.keywords)
          ? parsed.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 8)
          : [],
        requirements: Array.isArray(parsed.requirements)
          ? parsed.requirements.map((r) => String(r).trim()).filter(Boolean).slice(0, 8)
          : [],
        fit_summary: parsed.fit_summary ? String(parsed.fit_summary).trim() : "",
        provider: "gemini",
        model,
      };
    } catch (err) {
      console.warn(`[Intern OS] Gemini call failed (${err.message}); falling back to local JD matcher.`);
      return analyzeJdLocalFallback({ company, role, jd_text });
    }
  }

  return analyzeJdLocalFallback({ company, role, jd_text });
}

export async function expandLogbookEntry({
  roughText,
  language = "en",
  audioBuffer = null,
  audioMimeType = "",
  photoBuffer = null,
  photoMimeType = "",
  locationLabel = "",
  entryDate = "",
  toolEquipment = "",
  task = "",
  observationResult = "",
  takeaway = "",
}) {
  const provider = getAiProvider();
  const isMalay = language === "ms";

  const langInstructions = isMalay
    ? 'Write in formal engineering Bahasa Melayu in third-person ("Pelatih telah...", never "Saya").'
    : 'Write in formal engineering English in third-person ("The trainee conducted...", never "I/my/we").';

  const prompt = [
    "You are an engineering industrial training logbook assistant.",
    langInstructions,
    "Do not invent measurements, equipment, or results not supported by the inputs.",
    'Return ONLY valid JSON: { "formal_entry": "...", "skills_applied": "comma-separated skills" }',
    entryDate ? `Entry Date: ${entryDate}` : "",
    locationLabel ? `Location: ${locationLabel}` : "",
    roughText ? `Rough Notes:\n${roughText}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  if (provider === "ollama") {
    try {
      const { parsed, model } = await callOllamaChatJson({
        systemPrompt: "Return strictly valid JSON only.",
        userPrompt: prompt,
      });
      return {
        formal_entry: parsed.formal_entry ? String(parsed.formal_entry).trim() : "",
        skills_applied: parsed.skills_applied ? String(parsed.skills_applied).trim() : "",
        provider: "ollama",
        model,
      };
    } catch (err) {
      console.warn(`[Intern OS] Ollama unavailable (${err.message}); falling back to structured template.`);
      return expandLogbookLocalFallback({
        roughText,
        language,
        locationLabel,
        toolEquipment,
        task,
        observationResult,
        takeaway,
      });
    }
  }

  if (provider === "gemini" && isGeminiConfigured()) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
      const model = getGeminiModel();
      const parts = [{ text: prompt }];
      if (audioBuffer && audioMimeType) {
        parts.push({
          inlineData: { data: audioBuffer.toString("base64"), mimeType: audioMimeType },
        });
      }
      if (photoBuffer && photoMimeType) {
        parts.push({
          inlineData: { data: photoBuffer.toString("base64"), mimeType: photoMimeType },
        });
      }
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: { responseMimeType: "application/json", temperature: 0.25 },
      });
      const parsed = extractJson(response.text);
      return {
        formal_entry: parsed.formal_entry ? String(parsed.formal_entry).trim() : "",
        skills_applied: parsed.skills_applied ? String(parsed.skills_applied).trim() : "",
        provider: "gemini",
        model,
      };
    } catch (err) {
      console.warn(`[Intern OS] Gemini call failed (${err.message}); falling back to structured template.`);
      return expandLogbookLocalFallback({
        roughText,
        language,
        locationLabel,
        toolEquipment,
        task,
        observationResult,
        takeaway,
      });
    }
  }

  return expandLogbookLocalFallback({
    roughText,
    language,
    locationLabel,
    toolEquipment,
    task,
    observationResult,
    takeaway,
  });
}
