const API_BASE = "http://localhost:3001";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;

  if (message.type === "CHECK_HEALTH") {
    fetch(`${API_BASE}/api/health`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        sendResponse({ ok: true, data });
      })
      .catch(() => {
        sendResponse({
          ok: false,
          error: "Local Intern OS server is not running on http://localhost:3001.",
        });
      });
    return true;
  }

  if (message.type === "CLIP_JOB") {
    const payload = message.payload || {};
    fetch(`${API_BASE}/api/jobs/clip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: payload.title || "",
        company: payload.company || "",
        location: payload.location || "",
        url: payload.url || "",
        jd_text: payload.jd_text || "",
      }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          sendResponse({
            ok: false,
            error: body.error || `Server returned HTTP ${res.status}.`,
          });
          return;
        }
        sendResponse({ ok: true, data: body });
      })
      .catch(() => {
        sendResponse({
          ok: false,
          error:
            "Cannot reach Intern OS server at http://localhost:3001. Start it with: npm --prefix server run dev",
        });
      });
    return true;
  }

  return false;
});
