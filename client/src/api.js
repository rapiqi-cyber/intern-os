export const API_BASE =
  import.meta.env.VITE_API_BASE || "http://localhost:3001";

const MAX_VERCEL_PAYLOAD_BYTES = 4.2 * 1024 * 1024; // Safety cap below Vercel's 4.5 MB limit

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore non-json error body
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export function getHealth() {
  return request("/api/health");
}

// ---------- Module 1: Local Hunt Mode (http://localhost:3001) ----------
export function listJobs() {
  return request("/api/jobs");
}

export function createJob(payload) {
  return request("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function updateJob(id, payload) {
  return request(`/api/jobs/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteJob(id) {
  return request(`/api/jobs/${id}`, { method: "DELETE" });
}

export function analyzeJob(id, jdText) {
  return request(`/api/jobs/${id}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(jdText !== undefined ? { jd_text: jdText } : {}),
  });
}

// ---------- Module 2: Vercel Serverless AI Polisher (/api/expand) ----------
export async function expandLogbookWithPin({
  text = "",
  audioBase64 = "",
  audioMimeType = "",
  imageBase64 = "",
  imageMimeType = "image/jpeg",
  language = "en",
  entryDate = "",
  locationLabel = "",
  pin = "",
}) {
  const bodyString = JSON.stringify({
    text,
    audioBase64,
    audioMimeType,
    imageBase64,
    imageMimeType,
    language,
    entryDate,
    locationLabel,
  });

  if (bodyString.length > MAX_VERCEL_PAYLOAD_BYTES) {
    const err = new Error(
      "Attachment is too large for serverless upload (must stay under 4.5 MB). Try a shorter voice clip."
    );
    err.status = 413;
    throw err;
  }

  const res = await fetch("/api/expand", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-app-pin": pin,
    },
    body: bodyString,
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    const err = new Error(
      data?.error ||
        (res.status === 404
          ? "/api/expand is unavailable on plain Vite dev server. Deploy to Vercel or run `vercel dev` to use serverless AI polishing."
          : `AI polish failed (HTTP ${res.status})`)
    );
    err.status = res.status;
    err.code = data?.code || "";
    throw err;
  }

  return data;
}
