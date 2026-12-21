import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDayDate, formatWeekRange } from "./weekUtils.js";

export async function exportWeeklyLogbookPdf({ weekStart, entries, studentMeta }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const weekLabel = formatWeekRange(weekStart);

  const studentName = studentMeta?.name || "Danish Rafiqi bin Kamarul Nizam";
  const studentMatric = studentMeta?.matric || "2418551";
  const studentProgramme =
    studentMeta?.programme || "B.Eng (Hons) Materials Engineering (IIUM x MCUT 2+2 Dual-Degree)";
  const courseCode =
    studentMeta?.courseCode || "MTRE 3500 — Engineering Industrial Training";

  // Header Banner
  doc.setFillColor(30, 58, 95);
  doc.rect(12, 12, pageWidth - 24, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("UNIVERSITY INDUSTRIAL TRAINING WEEKLY LOGBOOK", pageWidth / 2, 19, {
    align: "center",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`${courseCode}  |  Week (Mon–Sat): ${weekLabel}`, pageWidth / 2, 24.5, {
    align: "center",
  });

  // Student Metadata Grid
  autoTable(doc, {
    startY: 31,
    margin: { left: 12, right: 12 },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.2, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 32 },
      1: { cellWidth: 62 },
      2: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 30 },
      3: { cellWidth: 62 },
    },
    body: [
      ["Student Name", studentName, "Matric No.", studentMatric],
      ["Programme", studentProgramme, "Week (Mon–Sat)", weekLabel],
    ],
  });

  // Read embedded photos directly from IndexedDB entries (100% offline)
  const photoMap = new Map();
  for (let i = 0; i < entries.length; i++) {
    const dataUrl = entries[i]?.photo_data_url;
    if (dataUrl && dataUrl.startsWith("data:image/")) {
      photoMap.set(i, dataUrl);
    }
  }

  const tableBody = entries.length
    ? entries.map((entry, idx) => {
        const mainText = entry.formal_entry || entry.rough_text || "(No description)";
        const activityCell = entry.location_label
          ? `${mainText}\n\nLocation: ${entry.location_label}`
          : mainText;
        return [
          `${formatDayDate(entry.entry_date)}\n[${entry.language === "ms" ? "BM" : "EN"}]`,
          activityCell,
          entry.skills_applied || "Engineering documentation & technical practice",
          photoMap.has(idx) ? "" : "—",
        ];
      })
    : [
        [
          {
            content: "No logbook entries recorded for this week.",
            colSpan: 4,
            styles: { halign: "center", fontStyle: "italic", textColor: [100, 116, 139] },
          },
        ],
      ];

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 5,
    margin: { left: 12, right: 12 },
    theme: "grid",
    headStyles: {
      fillColor: [30, 58, 95],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8.2,
      cellPadding: 2.5,
      valign: "top",
      textColor: [15, 23, 42],
      overflow: "linebreak",
    },
    columnStyles: {
      0: { cellWidth: 30, fontStyle: "bold" },
      1: { cellWidth: 78 },
      2: { cellWidth: 42 },
      3: { cellWidth: 36, halign: "center", minCellHeight: 24 },
    },
    head: [["Date", "Activities / Tasks", "Engineering Skills Applied", "Attached Photos"]],
    body: tableBody,
    didDrawCell: (data) => {
      if (
        data.section === "body" &&
        data.column.index === 3 &&
        photoMap.has(data.row.index)
      ) {
        const imgData = photoMap.get(data.row.index);
        const fmt = imgData.startsWith("data:image/png") ? "PNG" : "JPEG";
        const pad = 2;
        const imgW = Math.min(32, data.cell.width - pad * 2);
        const imgH = Math.min(22, data.cell.height - pad * 2);
        try {
          doc.addImage(
            imgData,
            fmt,
            data.cell.x + (data.cell.width - imgW) / 2,
            data.cell.y + pad,
            imgW,
            imgH
          );
        } catch {
          // ignore unrenderable image format
        }
      }
    },
  });

  // Supervisor Sign-Off Block
  let signY = doc.lastAutoTable.finalY + 8;
  if (signY > 245) {
    doc.addPage();
    signY = 18;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(30, 58, 95);
  doc.text("SUPERVISOR VERIFICATION & SIGN-OFF", 12, signY);

  autoTable(doc, {
    startY: signY + 3,
    margin: { left: 12, right: 12 },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 4, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 112 },
      1: { cellWidth: 74, halign: "center", valign: "middle" },
    },
    body: [
      [
        "Supervisor Comments:\n\n_____________________________________________\n\nSupervisor Name: _____________________________\nDesignation: _________________________________\nSignature & Date: ____________________________",
        "Official Company Stamp\n\n\n\n\n(Stamp & Initial Here)",
      ],
    ],
  });

  doc.save(`InternOS_Logbook_Week_${weekStart}.pdf`);
}
