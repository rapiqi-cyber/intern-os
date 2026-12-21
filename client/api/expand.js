import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

function stripDataUrlPrefix(b64 = "") {
  const s = String(b64 || "").trim();
  const idx = s.indexOf(",");
  return s.startsWith("data:") && idx !== -1 ? s.slice(idx + 1) : s;
}

function verifyPin(provided, expected) {
  const a = Buffer.from(String(provided || ""), "utf8");
  const b = Buffer.from(String(expected || ""), "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractJson(text) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  // Personal PIN protection to safeguard API credits
  const expectedPin = (process.env.APP_PIN || "").trim();
  if (!expectedPin) {
    return res.status(500).json({
      error: "APP_PIN is not configured in Vercel environment variables.",
      code: "PIN_NOT_CONFIGURED",
    });
  }

  const providedPin = String(req.headers["x-app-pin"] || "").trim();
  if (!verifyPin(providedPin, expectedPin)) {
    return res.status(401).json({
      error: "Invalid or missing App PIN. Please enter your personal PIN.",
      code: "INVALID_PIN",
    });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return res.status(500).json({
      error: "GEMINI_API_KEY is not configured in Vercel environment variables.",
    });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

    const {
      text = "",
      audioBase64 = "",
      audioMimeType = "",
      imageBase64 = "",
      imageMimeType = "image/jpeg",
      language = "en",
      entryDate = "",
      locationLabel = "",
    } = body;

    const cleanText = String(text || "").trim();
    const cleanAudio = stripDataUrlPrefix(audioBase64);
    const cleanImage = stripDataUrlPrefix(imageBase64);

    if (!cleanText && !cleanAudio && !cleanImage) {
      return res.status(400).json({
        error: "Provide rough text, audioBase64, or imageBase64 to expand.",
      });
    }

    const isMalay = language === "ms";
    const langInstructions = isMalay
      ? [
          "Write in formal engineering Bahasa Melayu suitable for a Malaysian university industrial training logbook (e.g., IIUM MTRE 3500).",
          'Use formal third-person passive/objective perspective (e.g., "Pelatih telah menjalankan...", "Aktiviti pemeriksaan dilakukan..."). Never use first-person ("Saya", "Aku").',
        ].join(" ")
      : [
          "Write in formal engineering English suitable for a university industrial training logbook (e.g., IIUM EIT MTRE 3500).",
          'Use formal third-person / objective engineering style (e.g., "The trainee conducted...", "Process parameters were evaluated..."). Never use first-person ("I", "my", "we").',
        ].join(" ");

    const prompt = [
      "You are an engineering industrial training logbook assistant.",
      langInstructions,
      "Synthesize the provided rough notes, voice clip (if attached), and stamped photo (if attached) into a concise, accurate, formal daily logbook entry.",
      "Do not invent measurements, equipment, or results not supported by the inputs.",
      "",
      "Return ONLY valid JSON matching this schema:",
      "{",
      '  "formal_entry": "A well-structured 2-4 sentence formal third-person engineering logbook paragraph.",',
      '  "skills_applied": "Comma-separated list of 3-5 relevant engineering skills, tools, or procedures applied."',
      "}",
      "",
      entryDate ? `Entry Date: ${entryDate}` : "",
      locationLabel ? `Location / Work Area: ${locationLabel}` : "",
      cleanText
        ? `Rough Notes:\n${cleanText}`
        : "Rough Notes: (none provided; rely on attached audio/photo)",
    ]
      .filter(Boolean)
      .join("\n");

    const parts = [{ text: prompt }];

    if (cleanAudio) {
      parts.push({
        inlineData: {
          data: cleanAudio,
          mimeType: audioMimeType || "audio/webm",
        },
      });
    }

    if (cleanImage) {
      parts.push({
        inlineData: {
          data: cleanImage,
          mimeType: imageMimeType || "image/jpeg",
        },
      });
    }

    const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.25,
      },
    });

    const parsed = extractJson(response.text);
    return res.status(200).json({
      formal_entry: parsed.formal_entry ? String(parsed.formal_entry).trim() : "",
      skills_applied: parsed.skills_applied ? String(parsed.skills_applied).trim() : "",
      model,
    });
  } catch (err) {
    console.error("[Intern OS Vercel /api/expand Error]", err);
    return res.status(500).json({
      error: err?.message || "Failed to generate formal logbook entry.",
    });
  }
}
