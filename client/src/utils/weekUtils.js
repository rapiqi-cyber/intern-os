export function toIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getMondayIso(isoDateStr) {
  const base = isoDateStr ? new Date(`${isoDateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return toIsoDate(new Date());
  const day = base.getDay(); // 0=Sun, 1=Mon...6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(base);
  mon.setDate(base.getDate() + diffToMon);
  return toIsoDate(mon);
}

export function getSaturdayIso(mondayIso) {
  const mon = new Date(`${mondayIso}T00:00:00`);
  const sat = new Date(mon);
  sat.setDate(mon.getDate() + 5);
  return toIsoDate(sat);
}

export function formatShortDate(isoDateStr) {
  if (!isoDateStr) return "";
  const d = new Date(`${isoDateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDateStr;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDayDate(isoDateStr) {
  if (!isoDateStr) return "";
  const d = new Date(`${isoDateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDateStr;
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatWeekRange(mondayIso) {
  const satIso = getSaturdayIso(mondayIso);
  return `${formatShortDate(mondayIso)} – ${formatShortDate(satIso)}`;
}

/**
 * Groups entries into Mon–Sat weeks (Sunday entries attach to the ISO week containing them).
 * Returns array sorted newest week first; entries inside each week sorted Mon -> Sat ascending.
 */
export function groupEntriesByWeek(entries) {
  const map = new Map();
  const currentWeekMon = getMondayIso(toIsoDate(new Date()));
  map.set(currentWeekMon, {
    weekStart: currentWeekMon,
    weekEnd: getSaturdayIso(currentWeekMon),
    label: formatWeekRange(currentWeekMon),
    entries: [],
  });

  for (const entry of entries) {
    const mon = getMondayIso(entry.entry_date);
    if (!map.has(mon)) {
      map.set(mon, {
        weekStart: mon,
        weekEnd: getSaturdayIso(mon),
        label: formatWeekRange(mon),
        entries: [],
      });
    }
    map.get(mon).entries.push(entry);
  }

  const weeks = Array.from(map.values()).sort((a, b) =>
    b.weekStart.localeCompare(a.weekStart)
  );

  for (const w of weeks) {
    w.entries.sort(
      (a, b) => a.entry_date.localeCompare(b.entry_date) || a.id - b.id
    );
  }

  return weeks;
}
