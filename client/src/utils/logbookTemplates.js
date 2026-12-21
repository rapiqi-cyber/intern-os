import { formatDayDate, formatWeekRange } from "./weekUtils.js";

/**
 * Formats structured 4-field logbook inputs into a formal, third-person
 * engineering logbook paragraph (works 100% offline with zero AI API keys).
 */
export function formatStructuredLogEntry({
  tool_equipment = "",
  task = "",
  observation_result = "",
  takeaway = "",
  language = "en",
}) {
  const tool = String(tool_equipment || "").trim();
  const taskText = String(task || "").trim();
  const obs = String(observation_result || "").trim();
  const take = String(takeaway || "").trim();

  const ensurePeriod = (s) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);

  if (language === "ms") {
    const parts = [];
    if (tool && taskText) {
      parts.push(
        ensurePeriod(
          `Dengan menggunakan ${tool}, pelatih telah melaksanakan tugasan: ${taskText}`
        )
      );
    } else if (taskText) {
      parts.push(ensurePeriod(`Pelatih telah melaksanakan tugasan: ${taskText}`));
    } else if (tool) {
      parts.push(ensurePeriod(`Pelatih telah mengendalikan peralatan/perisian ${tool}`));
    }
    if (obs) {
      parts.push(ensurePeriod(`Pemerhatian / Keputusan: ${obs}`));
    }
    if (take) {
      parts.push(ensurePeriod(`Pengajaran Kejuruteraan: ${take}`));
    }
    return parts.join(" ");
  }

  const parts = [];
  if (tool && taskText) {
    const loweredTask =
      taskText.charAt(0).toLowerCase() + taskText.slice(1);
    parts.push(
      ensurePeriod(`Utilizing ${tool}, the trainee ${loweredTask}`)
    );
  } else if (taskText) {
    const startsWithSubject = /^(the trainee|trainee|performed|conducted|assisted|analyzed|evaluated|prepared|completed)/i.test(
      taskText
    );
    parts.push(
      ensurePeriod(
        startsWithSubject
          ? taskText.replace(/^performed/i, "The trainee performed")
          : `The trainee completed the assigned task: ${taskText}`
      )
    );
  } else if (tool) {
    parts.push(ensurePeriod(`The trainee operated and configured ${tool}`));
  }

  if (obs) {
    parts.push(ensurePeriod(`Observation / Result: ${obs}`));
  }
  if (take) {
    parts.push(ensurePeriod(`Key Takeaway: ${take}`));
  }

  return parts.join(" ");
}

/**
 * Bundles all rough notes and structured fields for a Mon–Sat week into a
 * single ready-to-paste prompt for free Gemini / ChatGPT web chat.
 */
export function buildWeeklyLogbookPrompt({ weekStart, entries, language = "en", studentMeta }) {
  const weekLabel = formatWeekRange(weekStart);
  const isMalay = language === "ms";

  const lines = [
    isMalay
      ? "Bertindak sebagai penyunting buku log latihan industri kejuruteraan universiti (format IIUM MTRE 3500)."
      : "Act as a university engineering industrial training logbook editor (IIUM EIT MTRE 3500 format).",
    isMalay
      ? 'Tulis semula nota kasar mingguan di bawah kepada catatan buku log harian yang formal dalam sudut pandang orang ketiga ("Pelatih telah...", tiada "Saya") bersama senarai kemahiran kejuruteraan bagi setiap hari dan satu ringkasan mingguan.'
      : 'Rewrite the rough weekly notes below into formal, third-person daily engineering logbook entries ("The trainee conducted...", no first-person "I/my/we") plus a concise "Engineering Skills Applied" list for each day and a 3-sentence weekly summary.',
    isMalay
      ? "Jangan reka sebarang data, peralatan, atau keputusan yang tiada dalam nota."
      : "Do not fabricate any equipment, measurements, or results not present in the notes.",
    "",
    `Student: ${studentMeta?.name || "Danish Rafiqi bin Kamarul Nizam"} (${studentMeta?.matric || "2418551"})`,
    `Programme: ${studentMeta?.programme || "B.Eng (Hons) Materials Engineering"}`,
    `Week (Mon–Sat): ${weekLabel}`,
    "",
    "=== DAILY ENTRIES ===",
  ];

  if (!entries || entries.length === 0) {
    lines.push("(No entries recorded for this week yet.)");
  } else {
    for (const e of entries) {
      lines.push(`\nDate: ${formatDayDate(e.entry_date)}`);
      if (e.location_label) lines.push(`Location: ${e.location_label}`);
      if (e.tool_equipment) lines.push(`Tool / Equipment: ${e.tool_equipment}`);
      if (e.task) lines.push(`Task: ${e.task}`);
      if (e.observation_result) lines.push(`Observation / Result: ${e.observation_result}`);
      if (e.takeaway) lines.push(`Takeaway: ${e.takeaway}`);
      if (e.rough_text && !e.task) lines.push(`Rough Notes: ${e.rough_text}`);
      if (e.formal_entry && !e.rough_text && !e.task) {
        lines.push(`Current Draft: ${e.formal_entry}`);
      }
      if (e.skills_applied) lines.push(`Skills Noted: ${e.skills_applied}`);
    }
  }

  return lines.join("\n");
}
