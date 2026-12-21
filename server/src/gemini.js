import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function getGeminiModel() {
  return (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
}

export function isGeminiConfigured() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return Boolean(key && key !== "your_gemini_api_key_here");
}

function getClient() {
  if (!isGeminiConfigured()) {
    const err = new Error(
      "GEMINI_API_KEY is not configured. Copy .env.example to .env and add your Google AI Studio API key."
    );
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
}

function extractJson(text) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

export async function analyzeJobDescription({ company, role, jd_text }) {
  const ai = getClient();
  const model = getGeminiModel();

  const prompt = [
    "You are an expert semiconductor and engineering internship advisor.",
    `Analyze the following job description for ${role || "an engineering internship"} at ${company || "the target company"}.`,
    "Return ONLY valid JSON matching this schema:",
    "{",
    '  "keywords": ["8 concise technical keywords/tools/processes from the JD"],',
    '  "requirements": ["4 to 6 concise key qualifications, eligibility, or technical requirements"],',
    '  "fit_summary": "2 concise sentences highlighting what the applicant should emphasize on their resume and interview."',
    "}",
    "",
    "Rules:",
    "- Extract strictly from the provided JD text; do not invent requirements.",
    "- Keep each keyword short (1-4 words) and limit keywords to at most 8 items.",
    "",
    "JOB DESCRIPTION:",
    jd_text,
  ].join("\n");

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  const parsed = extractJson(response.text);
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 8)
    : [];
  const requirements = Array.isArray(parsed.requirements)
    ? parsed.requirements.map((r) => String(r).trim()).filter(Boolean).slice(0, 8)
    : [];
  const fit_summary = parsed.fit_summary ? String(parsed.fit_summary).trim() : "";

  return { keywords, requirements, fit_summary, model };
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
}) {
  const ai = getClient();
  const model = getGeminiModel();
  const isMalay = language === "ms";

  const langInstructions = isMalay
    ? [
        "Write in formal engineering Bahasa Melayu suitable for a Malaysian university industrial training logbook (e.g., IIUM / UTM / USM format).",
        'Use formal third-person perspective (e.g., "Pelatih telah menjalankan...", "Aktiviti pemeriksaan dilakukan..."). Never use first-person ("Saya", "Aku").',
      ].join(" ")
    : [
        "Write in formal engineering English suitable for a university industrial training logbook (e.g., IIUM EIT MTRE 3500).",
        'Use formal third-person / objective engineering style (e.g., "The trainee conducted...", "Process parameters were evaluated..."). Never use first-person ("I", "my", "we").',
      ].join(" ");

  const prompt = [
    "You are an engineering industrial training logbook assistant.",
    langInstructions,
    "Synthesize the provided rough notes, voice recording (if attached), and workplace photo (if attached) into a concise, accurate, formal daily logbook entry.",
    "Do not invent measurements, equipment, or results that are not supported by the inputs.",
    "",
    "Return ONLY valid JSON matching this schema:",
    "{",
    '  "formal_entry": "A well-structured 2-4 sentence formal third-person engineering logbook paragraph.",',
    '  "skills_applied": "Comma-separated list of 3-5 relevant engineering skills, tools, or procedures applied."',
    "}",
    "",
    entryDate ? `Entry Date: ${entryDate}` : "",
    locationLabel ? `Location / Work Area: ${locationLabel}` : "",
    roughText ? `Rough Notes:\n${roughText}` : "Rough Notes: (none provided; rely on attached audio/photo)",
  ]
    .filter(Boolean)
    .join("\n");

  const parts = [{ text: prompt }];

  if (audioBuffer && audioMimeType) {
    parts.push({
      inlineData: {
        data: audioBuffer.toString("base64"),
        mimeType: audioMimeType,
      },
    });
  }

  if (photoBuffer && photoMimeType) {
    parts.push({
      inlineData: {
        data: photoBuffer.toString("base64"),
        mimeType: photoMimeType,
      },
    });
  }

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      responseMimeType: "application/json",
      temperature: 0.25,
    },
  });

  const parsed = extractJson(response.text);
  return {
    formal_entry: parsed.formal_entry ? String(parsed.formal_entry).trim() : "",
    skills_applied: parsed.skills_applied ? String(parsed.skills_applied).trim() : "",
    model,
  };
}
