const companyInput = document.getElementById("company");
const roleInput = document.getElementById("role");
const locationInput = document.getElementById("location");
const urlInput = document.getElementById("url");
const jdInput = document.getElementById("jdText");
const jdChars = document.getElementById("jdChars");
const portalBadge = document.getElementById("portalBadge");
const serverBadge = document.getElementById("serverBadge");
const toast = document.getElementById("toast");
const saveBtn = document.getElementById("saveBtn");
const rescanBtn = document.getElementById("rescanBtn");
const clipForm = document.getElementById("clipForm");

function updateCharCount() {
  jdChars.textContent = `${jdInput.value.length.toLocaleString()} chars`;
}

function showToast(type, message, includeOpenLink = false) {
  toast.className = `toast ${type === "success" ? "toast-success" : "toast-error"}`;
  toast.textContent = message;
  if (includeOpenLink) {
    const link = document.createElement("a");
    link.href = "http://127.0.0.1:5173";
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "Open Intern OS";
    toast.appendChild(link);
  }
}

function hideToast() {
  toast.className = "toast hidden";
  toast.textContent = "";
}

function checkServerHealth() {
  chrome.runtime.sendMessage({ type: "CHECK_HEALTH" }, (res) => {
    if (chrome.runtime.lastError || !res?.ok) {
      serverBadge.textContent = "Server Offline";
      serverBadge.className = "badge badge-offline";
      return;
    }
    serverBadge.textContent = "Server Online";
    serverBadge.className = "badge badge-online";
  });
}

/**
 * Executed inside the active browser tab via chrome.scripting.executeScript.
 * Must be self-contained (no outer closures).
 */
function extractJobFromPage() {
  const cleanText = (str) =>
    String(str || "")
      .replace(/\r/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  const firstText = (selectors) => {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) {
        const text = cleanText(el.innerText || el.textContent || "");
        if (text) return text;
      }
    }
    return "";
  };

  const stripHtml = (html) => {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    return cleanText(tmp.innerText || tmp.textContent || "");
  };

  const readJsonLdJob = () => {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      try {
        const parsed = JSON.parse(script.textContent || "{}");
        const candidates = Array.isArray(parsed)
          ? parsed
          : parsed["@graph"] && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];
        for (const item of candidates) {
          const type = item?.["@type"];
          const isJob =
            type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"));
          if (isJob) {
            const loc = Array.isArray(item.jobLocation)
              ? item.jobLocation[0]
              : item.jobLocation;
            const addr = loc?.address || {};
            const locationParts = [
              addr.addressLocality,
              addr.addressRegion,
              addr.addressCountry,
            ].filter(Boolean);
            return {
              role: cleanText(item.title || ""),
              company: cleanText(item.hiringOrganization?.name || ""),
              location: cleanText(locationParts.join(", ")),
              jd_text: stripHtml(item.description || ""),
            };
          }
        }
      } catch {
        // ignore invalid JSON-LD blocks
      }
    }
    return null;
  };

  const host = window.location.hostname.toLowerCase();
  const url = window.location.href;
  const pageTitle = cleanText(document.title || "");
  const jsonLd = readJsonLdJob();

  let portal = "Generic Portal";
  let role = "";
  let company = "";
  let location = "";
  let jdText = "";

  if (host.includes("jobstreet")) {
    portal = "JobStreet";
    role = firstText([
      '[data-automation="job-detail-title"]',
      'h1[data-automation="job-detail-title"]',
      "h1",
    ]);
    company = firstText([
      '[data-automation="advertiser-name"]',
      '[data-automation="job-detail-company-name"]',
      '[data-automation="jobHeaderCompany"]',
    ]);
    location = firstText([
      '[data-automation="job-detail-location"]',
      '[data-automation="job-detail-work-type"]',
    ]);
    jdText = firstText([
      '[data-automation="jobAdDetails"]',
      '[data-automation="jobDescription"]',
      "main",
    ]);
  } else if (host.includes("linkedin.com")) {
    portal = "LinkedIn";
    role = firstText([
      ".job-details-jobs-unified-top-card__job-title h1",
      ".job-details-jobs-unified-top-card__job-title",
      "h1.t-24",
      ".top-card-layout__title",
      "h1",
    ]);
    company = firstText([
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".topcard__org-name-link",
      ".topcard__flavor a",
    ]);
    location = firstText([
      ".job-details-jobs-unified-top-card__primary-description-container .tvm__text",
      ".job-details-jobs-unified-top-card__bullet",
      ".topcard__flavor--bullet",
    ]);
    jdText = firstText([
      "#job-details",
      ".jobs-description__content",
      ".jobs-box__html-content",
      ".description__text",
    ]);
  } else if (host.includes("myworkdayjobs.com") || host.includes("myworkday.com")) {
    portal = "Workday";
    role = firstText([
      '[data-automation-id="jobPostingHeader"]',
      'h2[data-automation-id="jobPostingHeader"]',
      "h1",
    ]);
    const ogSite = document
      .querySelector('meta[property="og:site_name"]')
      ?.getAttribute("content");
    const sub = host.split(".")[0] || "";
    company = cleanText(
      ogSite || (sub ? sub.charAt(0).toUpperCase() + sub.slice(1) : "")
    );
    location = firstText([
      '[data-automation-id="locations"] dd',
      '[data-automation-id="locations"]',
    ]);
    jdText = firstText([
      '[data-automation-id="jobPostingDescription"]',
      '[data-automation-id="job-posting-details"]',
      "main",
    ]);
  }

  // Merge with JSON-LD if fields are missing
  if (jsonLd) {
    if (!role && jsonLd.role) role = jsonLd.role;
    if (!company && jsonLd.company) company = jsonLd.company;
    if (!location && jsonLd.location) location = jsonLd.location;
    if (!jdText && jsonLd.jd_text) jdText = jsonLd.jd_text;
  }

  // Generic fallbacks for any other career portal
  if (!role) {
    role = firstText(["h1", "h2"]) || pageTitle.split(/\s+[|\-–—]\s+/)[0] || "";
  }

  if (!company) {
    const ogSite = cleanText(
      document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") || ""
    );
    if (ogSite) {
      company = ogSite;
    } else {
      const parts = pageTitle.split(/\s+[|\-–—]\s+/).map(cleanText).filter(Boolean);
      if (parts.length >= 2) {
        company = parts[1];
      } else {
        const cleanHost =
          host.replace(/^(www|my|sg|id|ph|careers|jobs|apply)\./, "").split(".")[0] || "";
        company = cleanHost
          ? cleanHost.charAt(0).toUpperCase() + cleanHost.slice(1)
          : "";
      }
    }
  }

  if (!jdText) {
    jdText = cleanText(document.body?.innerText || "");
  }

  // Cap huge pages cleanly to keep payloads fast
  if (jdText.length > 20000) {
    jdText = `${jdText.slice(0, 20000)}\n\n[Truncated at 20,000 characters]`;
  }

  return {
    portal,
    url,
    pageTitle,
    company,
    role,
    location,
    jd_text: jdText,
  };
}

async function scanActiveTab() {
  hideToast();
  portalBadge.textContent = "Scanning active tab...";

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      portalBadge.textContent = "No active tab";
      return;
    }

    urlInput.value = tab.url || "";

    if (
      !tab.url ||
      tab.url.startsWith("chrome://") ||
      tab.url.startsWith("edge://") ||
      tab.url.startsWith("chrome-extension://")
    ) {
      portalBadge.textContent = "Manual Entry (Browser Page)";
      roleInput.value = tab.title || "";
      updateCharCount();
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractJobFromPage,
    });

    const data = results?.[0]?.result;
    if (!data) {
      portalBadge.textContent = "Manual Entry";
      return;
    }

    portalBadge.textContent = `Detected: ${data.portal}`;
    companyInput.value = data.company || "";
    roleInput.value = data.role || data.pageTitle || "";
    locationInput.value = data.location || "";
    urlInput.value = data.url || tab.url || "";
    jdInput.value = data.jd_text || "";
    updateCharCount();
  } catch (err) {
    portalBadge.textContent = "Manual Entry";
    showToast(
      "error",
      `Could not read this tab automatically (${err.message || "restricted page"}). You can still fill or paste details manually.`
    );
  }
}

clipForm.addEventListener("submit", (e) => {
  e.preventDefault();
  hideToast();

  const company = companyInput.value.trim();
  const title = roleInput.value.trim();
  if (!company || !title) {
    showToast("error", "Please enter both Company and Role before saving.");
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving to Intern OS...";

  chrome.runtime.sendMessage(
    {
      type: "CLIP_JOB",
      payload: {
        company,
        title,
        location: locationInput.value.trim(),
        url: urlInput.value.trim(),
        jd_text: jdInput.value.trim(),
      },
    },
    (res) => {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save to Intern OS";

      if (chrome.runtime.lastError) {
        showToast(
          "error",
          `Extension worker error: ${chrome.runtime.lastError.message}`
        );
        return;
      }

      if (!res?.ok) {
        serverBadge.textContent = "Server Offline";
        serverBadge.className = "badge badge-offline";
        showToast(
          "error",
          res?.error ||
            "Failed to save job. Check that Intern OS server is running on http://localhost:3001."
        );
        return;
      }

      serverBadge.textContent = "Server Online";
      serverBadge.className = "badge badge-online";
      showToast(
        "success",
        `Saved "${company} — ${title}" to Intern OS (Saved column).`,
        true
      );
    }
  );
});

jdInput.addEventListener("input", updateCharCount);
rescanBtn.addEventListener("click", scanActiveTab);

document.addEventListener("DOMContentLoaded", () => {
  checkServerHealth();
  scanActiveTab();
});
