import fs from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";

function formatDisplayDate(isoDate) {
  if (!isoDate) return "";
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getImageTypeFromPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "png";
  if (ext === ".gif") return "gif";
  if (ext === ".bmp") return "bmp";
  return "jpg";
}

function makeCellBorders(color = "CBD5E1") {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color },
    bottom: { style: BorderStyle.SINGLE, size: 4, color },
    left: { style: BorderStyle.SINGLE, size: 4, color },
    right: { style: BorderStyle.SINGLE, size: 4, color },
  };
}

function headerCell(text, widthPct) {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { type: ShadingType.CLEAR, color: "auto", fill: "1E3A5F" },
    verticalAlign: VerticalAlign.CENTER,
    borders: makeCellBorders("1E3A5F"),
    margins: { top: 100, bottom: 100, left: 120, right: 120 },
    children: [
      new Paragraph({
        alignment: AlignmentType.LEFT,
        children: [
          new TextRun({
            text,
            bold: true,
            color: "FFFFFF",
            size: 19,
            font: "Calibri",
          }),
        ],
      }),
    ],
  });
}

function metaRow(label1, value1, label2, value2) {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 18, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" },
        borders: makeCellBorders(),
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: label1, bold: true, size: 18, font: "Calibri", color: "334155" }),
            ],
          }),
        ],
      }),
      new TableCell({
        width: { size: 32, type: WidthType.PERCENTAGE },
        borders: makeCellBorders(),
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: value1, size: 18, font: "Calibri", color: "0F172A" }),
            ],
          }),
        ],
      }),
      new TableCell({
        width: { size: 18, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" },
        borders: makeCellBorders(),
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: label2, bold: true, size: 18, font: "Calibri", color: "334155" }),
            ],
          }),
        ],
      }),
      new TableCell({
        width: { size: 32, type: WidthType.PERCENTAGE },
        borders: makeCellBorders(),
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: value2, size: 18, font: "Calibri", color: "0F172A" }),
            ],
          }),
        ],
      }),
    ],
  });
}

export async function generateWeeklyLogbookDocx({
  weekStart,
  weekEnd,
  entries,
  uploadsDir,
  studentMeta,
}) {
  const studentName = studentMeta?.name || "Danish Rafiqi bin Kamarul Nizam";
  const studentMatric = studentMeta?.matric || "2418551";
  const studentProgramme =
    studentMeta?.programme || "B.Eng (Hons) Materials Engineering (IIUM x MCUT 2+2 Dual-Degree)";
  const courseCode = studentMeta?.courseCode || "MTRE 3500 — Engineering Industrial Training";

  const weekRangeLabel = `${formatDisplayDate(weekStart)} – ${formatDisplayDate(weekEnd)}`;

  const dataRows = [];

  if (!entries.length) {
    dataRows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 4,
            borders: makeCellBorders(),
            margins: { top: 140, bottom: 140, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: "No logbook entries recorded for this week.",
                    italics: true,
                    size: 19,
                    color: "64748B",
                    font: "Calibri",
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  } else {
    for (const entry of entries) {
      const activityText = entry.formal_entry || entry.rough_text || "(No description provided)";
      const activityParagraphs = [
        new Paragraph({
          spacing: { after: entry.location_label ? 60 : 0 },
          children: [
            new TextRun({
              text: activityText,
              size: 18,
              font: "Calibri",
              color: "0F172A",
            }),
          ],
        }),
      ];

      if (entry.location_label) {
        activityParagraphs.push(
          new Paragraph({
            children: [
              new TextRun({
                text: `Location: ${entry.location_label}`,
                italics: true,
                size: 16,
                font: "Calibri",
                color: "475569",
              }),
            ],
          })
        );
      }

      const photoChildren = [];
      if (entry.photo_path) {
        const filename = path.basename(entry.photo_path);
        const absPath = path.join(uploadsDir, filename);
        if (fs.existsSync(absPath)) {
          try {
            const imgData = fs.readFileSync(absPath);
            photoChildren.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new ImageRun({
                    data: imgData,
                    type: getImageTypeFromPath(absPath),
                    transformation: { width: 125, height: 92 },
                  }),
                ],
              })
            );
          } catch {
            photoChildren.push(
              new Paragraph({
                children: [
                  new TextRun({
                    text: filename,
                    size: 16,
                    font: "Calibri",
                    color: "475569",
                  }),
                ],
              })
            );
          }
        }
      }

      if (!photoChildren.length) {
        photoChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: "—",
                size: 18,
                font: "Calibri",
                color: "94A3B8",
              }),
            ],
          })
        );
      }

      dataRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 16, type: WidthType.PERCENTAGE },
              borders: makeCellBorders(),
              verticalAlign: VerticalAlign.TOP,
              margins: { top: 90, bottom: 90, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: formatDisplayDate(entry.entry_date),
                      bold: true,
                      size: 18,
                      font: "Calibri",
                      color: "1E293B",
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { before: 40 },
                  children: [
                    new TextRun({
                      text: entry.language === "ms" ? "[BM]" : "[EN]",
                      size: 15,
                      font: "Calibri",
                      color: "64748B",
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 42, type: WidthType.PERCENTAGE },
              borders: makeCellBorders(),
              verticalAlign: VerticalAlign.TOP,
              margins: { top: 90, bottom: 90, left: 100, right: 100 },
              children: activityParagraphs,
            }),
            new TableCell({
              width: { size: 22, type: WidthType.PERCENTAGE },
              borders: makeCellBorders(),
              verticalAlign: VerticalAlign.TOP,
              margins: { top: 90, bottom: 90, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: entry.skills_applied || "Engineering documentation & technical practice",
                      size: 18,
                      font: "Calibri",
                      color: "1E293B",
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              borders: makeCellBorders(),
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 90, bottom: 90, left: 80, right: 80 },
              children: photoChildren,
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: "UNIVERSITY INDUSTRIAL TRAINING WEEKLY LOGBOOK",
                bold: true,
                size: 26,
                color: "1E3A5F",
                font: "Calibri",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `${courseCode}  |  Week: ${weekRangeLabel}`,
                size: 19,
                color: "475569",
                font: "Calibri",
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              metaRow("Student Name", studentName, "Matric No.", studentMatric),
              metaRow("Programme", studentProgramme, "Week (Mon–Sat)", weekRangeLabel),
            ],
          }),
          new Paragraph({ spacing: { before: 180, after: 80 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                tableHeader: true,
                children: [
                  headerCell("Date", 16),
                  headerCell("Activities / Tasks Performed", 42),
                  headerCell("Engineering Skills Applied", 22),
                  headerCell("Attached Photos", 20),
                ],
              }),
              ...dataRows,
            ],
          }),
          new Paragraph({
            spacing: { before: 260, after: 100 },
            children: [
              new TextRun({
                text: "SUPERVISOR VERIFICATION & SIGN-OFF",
                bold: true,
                size: 20,
                color: "1E3A5F",
                font: "Calibri",
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 55, type: WidthType.PERCENTAGE },
                    borders: makeCellBorders(),
                    margins: { top: 110, bottom: 110, left: 120, right: 120 },
                    children: [
                      new Paragraph({
                        spacing: { after: 80 },
                        children: [
                          new TextRun({
                            text: "Industrial Supervisor Comments:",
                            bold: true,
                            size: 18,
                            font: "Calibri",
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 260 },
                        children: [
                          new TextRun({
                            text: "________________________________________________",
                            size: 18,
                            color: "94A3B8",
                            font: "Calibri",
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 80 },
                        children: [
                          new TextRun({
                            text: "Supervisor Name: _________________________________",
                            size: 18,
                            font: "Calibri",
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 80 },
                        children: [
                          new TextRun({
                            text: "Designation: _____________________________________",
                            size: 18,
                            font: "Calibri",
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: "Signature & Date: ________________________________",
                            size: 18,
                            font: "Calibri",
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 45, type: WidthType.PERCENTAGE },
                    borders: makeCellBorders(),
                    verticalAlign: VerticalAlign.CENTER,
                    margins: { top: 110, bottom: 110, left: 120, right: 120 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { after: 400 },
                        children: [
                          new TextRun({
                            text: "Official Company Stamp",
                            bold: true,
                            size: 18,
                            color: "64748B",
                            font: "Calibri",
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: "(Stamp & Initial Here)",
                            italics: true,
                            size: 16,
                            color: "94A3B8",
                            font: "Calibri",
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
