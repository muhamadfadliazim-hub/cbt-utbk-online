import { SantriAttemptRecap } from "@/lib/baznasSeed";

export interface ScoreBracketStat {
  label: string;
  count: number;
  pct: number;
  color: string;
}

export interface SubtestAggregateStat {
  subject: string;
  count: number;
  avgScore: number;
  fullMark: number;
  minScore: number;
  maxScore: number;
  totalCorrect: number;
  totalQuestions: number;
  accuracyPct: number;
}

export interface TryoutAnalyticsResult {
  totalAttempts: number;
  averageScore: number;
  medianScore: number;
  minScore: number;
  maxScore: number;
  brackets: ScoreBracketStat[];
  subtestStats: SubtestAggregateStat[];
  strongestSubtest: SubtestAggregateStat | null;
  weakestSubtest: SubtestAggregateStat | null;
}

export function computeAttemptAnalytics(
  attempts: SantriAttemptRecap[],
  forceScale?: "IRT" | "KLASIK"
): TryoutAnalyticsResult {
  if (attempts.length === 0) {
    return {
      totalAttempts: 0,
      averageScore: 0,
      medianScore: 0,
      minScore: 0,
      maxScore: 0,
      brackets: [],
      subtestStats: [],
      strongestSubtest: null,
      weakestSubtest: null,
    };
  }

  const sortedScores = attempts.map((a) => a.score).sort((a, b) => a - b);
  const sum = sortedScores.reduce((acc, v) => acc + v, 0);
  const mid = Math.floor(sortedScores.length / 2);
  const medianRaw =
    sortedScores.length % 2 === 1
      ? sortedScores[mid]
      : (sortedScores[mid - 1] + sortedScores[mid]) / 2;

  const isClassicOnly =
    forceScale === "KLASIK" ||
    (forceScale !== "IRT" && attempts.every((a) => !a.isIRT));

  const averageScore = isClassicOnly
    ? Math.round((sum / sortedScores.length) * 10) / 10
    : Math.round(sum / sortedScores.length);
  const medianScore = isClassicOnly
    ? Math.round(medianRaw * 10) / 10
    : Math.round(medianRaw);

  const bracketDefs = isClassicOnly
    ? [
        { label: ">= 80 (Sangat Baik)", match: (s: number) => s >= 80, color: "#059669" },
        { label: "65 - 79 (Baik)", match: (s: number) => s >= 65 && s < 80, color: "#0284C7" },
        { label: "50 - 64 (Cukup)", match: (s: number) => s >= 50 && s < 65, color: "#D97706" },
        { label: "< 50 (Perlu Pembinaan)", match: (s: number) => s < 50, color: "#DC2626" },
      ]
    : [
        { label: ">= 650 (Sangat Tinggi)", match: (s: number) => s >= 650, color: "#059669" },
        { label: "550 - 649 (Kompetitif)", match: (s: number) => s >= 550 && s < 650, color: "#10B981" },
        { label: "450 - 549 (Menengah)", match: (s: number) => s >= 450 && s < 550, color: "#0284C7" },
        { label: "350 - 449 (Pemantapan)", match: (s: number) => s >= 350 && s < 450, color: "#D97706" },
        { label: "< 350 (Dasar)", match: (s: number) => s < 350, color: "#DC2626" },
      ];

  const brackets: ScoreBracketStat[] = bracketDefs.map((def) => {
    const count = sortedScores.filter(def.match).length;
    return {
      label: def.label,
      count,
      pct: Math.round((count / sortedScores.length) * 100),
      color: def.color,
    };
  });

  const subMap = new Map<
    string,
    {
      subject: string;
      scores: number[];
      fullMark: number;
      totalCorrect: number;
      totalQuestions: number;
    }
  >();

  for (const att of attempts) {
    for (const sub of att.subscores || []) {
      const existing = subMap.get(sub.subject) || {
        subject: sub.subject,
        scores: [],
        fullMark: sub.fullMark || 1000,
        totalCorrect: 0,
        totalQuestions: 0,
      };
      existing.scores.push(sub.score);
      existing.totalCorrect += sub.correct || 0;
      existing.totalQuestions += sub.total || 0;
      subMap.set(sub.subject, existing);
    }
  }

  const subtestStats: SubtestAggregateStat[] = Array.from(subMap.values()).map((entry) => {
    const count = entry.scores.length;
    const avg = entry.scores.reduce((a, b) => a + b, 0) / Math.max(1, count);
    return {
      subject: entry.subject,
      count,
      avgScore: entry.fullMark <= 100 ? Math.round(avg * 10) / 10 : Math.round(avg),
      fullMark: entry.fullMark,
      minScore: Math.min(...entry.scores),
      maxScore: Math.max(...entry.scores),
      totalCorrect: entry.totalCorrect,
      totalQuestions: entry.totalQuestions,
      accuracyPct:
        entry.totalQuestions > 0
          ? Math.round((entry.totalCorrect / entry.totalQuestions) * 100)
          : 0,
    };
  });

  const sortedByScore = [...subtestStats].sort((a, b) => b.avgScore - a.avgScore);
  const strongestSubtest = sortedByScore[0] || null;
  const weakestSubtest =
    sortedByScore.length > 1 ? sortedByScore[sortedByScore.length - 1] : null;

  return {
    totalAttempts: attempts.length,
    averageScore,
    medianScore,
    minScore: sortedScores[0],
    maxScore: sortedScores[sortedScores.length - 1],
    brackets,
    subtestStats,
    strongestSubtest,
    weakestSubtest,
  };
}

export function shortSubtestLabel(subject: string): string {
  const codeMatch = subject.match(/\(([^)]+)\)\s*$/);
  if (codeMatch) return codeMatch[1];
  return subject.length > 16 ? `${subject.slice(0, 14)}..` : subject;
}

export type ReportCell = string | number | null | undefined;

export interface ExportWorkbookOptions {
  filename: string;
  sheetName: string;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: ReportCell[][];
  analytics?: TryoutAnalyticsResult;
  extraSummary?: { label: string; value: string | number }[];
}

export async function downloadExcelWorkbook(opts: ExportWorkbookOptions): Promise<void> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();

  const normalizedRows = opts.rows.map((r) =>
    r.map((cell) => (cell === null || cell === undefined ? "-" : cell))
  );

  const mainSheetData: (string | number)[][] = [
    [opts.title],
    ...(opts.subtitle ? [[opts.subtitle]] : []),
    [],
    opts.headers,
    ...normalizedRows,
  ];

  const mainWs = XLSX.utils.aoa_to_sheet(mainSheetData);
  mainWs["!cols"] = opts.headers.map((h, colIdx) => {
    const headerRowOffset = opts.subtitle ? 3 : 2;
    let maxLen = h.length;
    for (let r = headerRowOffset + 1; r < mainSheetData.length; r++) {
      const val = String(mainSheetData[r]?.[colIdx] ?? "");
      if (val.length > maxLen) maxLen = val.length;
    }
    return { wch: Math.min(40, Math.max(8, maxLen + 3)) };
  });
  XLSX.utils.book_append_sheet(wb, mainWs, opts.sheetName.slice(0, 31));

  if (opts.analytics || (opts.extraSummary && opts.extraSummary.length > 0)) {
    const statsData: (string | number)[][] = [
      [opts.title],
      ["Ringkasan Statistik & Analisis Subtes"],
      [],
      ["Metrik", "Nilai"],
      ...(opts.extraSummary || []).map((s) => [s.label, s.value]),
    ];

    if (opts.analytics && opts.analytics.totalAttempts > 0) {
      statsData.push(
        ["Total Sesi Selesai", opts.analytics.totalAttempts],
        ["Rata-rata Skor", opts.analytics.averageScore],
        ["Median Skor", opts.analytics.medianScore],
        ["Skor Minimum", opts.analytics.minScore],
        ["Skor Maksimum", opts.analytics.maxScore],
        [],
        ["Distribusi Rentang Skor", "Jumlah Sesi", "Persentase (%)"],
        ...opts.analytics.brackets.map((b) => [b.label, b.count, b.pct]),
        []
      );

      if (opts.analytics.subtestStats.length > 0) {
        statsData.push(
          ["Subtes", "Jumlah Sesi", "Rata-rata Skor", "Min", "Max", "Total Benar", "Total Soal", "Akurasi (%)"],
          ...opts.analytics.subtestStats.map((s) => [
            s.subject,
            s.count,
            s.avgScore,
            s.minScore,
            s.maxScore,
            s.totalCorrect,
            s.totalQuestions,
            s.accuracyPct,
          ])
        );
      }
    }

    const statsWs = XLSX.utils.aoa_to_sheet(statsData);
    statsWs["!cols"] = [
      { wch: 42 },
      { wch: 16 },
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, statsWs, "Statistik & Subtes");
  }

  const outName = opts.filename.endsWith(".xlsx") ? opts.filename : `${opts.filename}.xlsx`;
  XLSX.writeFile(wb, outName);
}

export interface ExportPdfOptions {
  filename: string;
  title: string;
  subtitle?: string;
  accentRgb?: [number, number, number];
  kpis?: { label: string; value: string }[];
  headers: string[];
  rows: ReportCell[][];
  analytics?: TryoutAnalyticsResult;
}

export async function downloadPdfReport(opts: ExportPdfOptions): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const accent = opts.accentRgb || [30, 58, 138];

  // Top banner
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(opts.title, 12, 11);

  if (opts.subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(opts.subtitle, 12, 18);
  }

  const printedAt = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  doc.setFontSize(8);
  doc.text(`Dicetak: ${printedAt} WIB`, pageWidth - 12, 18, { align: "right" });

  let cursorY = 30;

  if (opts.kpis && opts.kpis.length > 0) {
    const gap = 3;
    const boxW = (pageWidth - 24 - gap * (opts.kpis.length - 1)) / opts.kpis.length;
    opts.kpis.forEach((kpi, idx) => {
      const x = 12 + idx * (boxW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, cursorY, boxW, 14, 2, 2, "FD");
      doc.setTextColor(100, 116, 139);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.text(kpi.label, x + 3, cursorY + 5);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(10);
      doc.text(String(kpi.value).slice(0, 24), x + 3, cursorY + 11);
    });
    cursorY += 19;
  }

  // Main participant/session recap table
  const cleanRows = opts.rows.map((r) =>
    r.map((cell) => (cell === null || cell === undefined ? "-" : String(cell)))
  );

  autoTable(doc, {
    startY: cursorY,
    head: [opts.headers],
    body: cleanRows,
    margin: { left: 12, right: 12, top: 14, bottom: 14 },
    theme: "grid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: accent,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 8;

  // Subtest & Distribution analytics section if data available
  if (opts.analytics && opts.analytics.totalAttempts > 0) {
    if (cursorY > pageHeight - 50) {
      doc.addPage();
      cursorY = 16;
    }

    if (opts.analytics.subtestStats.length > 0) {
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("Statistik Rata-rata per Subtes", 12, cursorY);

      autoTable(doc, {
        startY: cursorY + 3,
        head: [["Subtes", "Sesi", "Rata-rata", "Skor Min", "Skor Max", "Benar / Total", "Akurasi"]],
        body: opts.analytics.subtestStats.map((s) => [
          s.subject,
          String(s.count),
          String(s.avgScore),
          String(s.minScore),
          String(s.maxScore),
          `${s.totalCorrect}/${s.totalQuestions}`,
          `${s.accuracyPct}%`,
        ]),
        margin: { left: 12, right: 12, bottom: 14 },
        theme: "striped",
        styles: { fontSize: 8, cellPadding: 2.2 },
        headStyles: { fillColor: [2, 132, 199], textColor: [255, 255, 255], fontStyle: "bold" },
      });

      cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 8;
    }

    if (opts.analytics.brackets.length > 0) {
      if (cursorY > pageHeight - 40) {
        doc.addPage();
        cursorY = 16;
      }
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("Distribusi Rentang Skor", 12, cursorY);

      autoTable(doc, {
        startY: cursorY + 3,
        head: [["Rentang Skor", "Jumlah Sesi", "Persentase"]],
        body: opts.analytics.brackets.map((b) => [b.label, String(b.count), `${b.pct}%`]),
        margin: { left: 12, right: 12, bottom: 14 },
        theme: "striped",
        tableWidth: 140,
        styles: { fontSize: 8, cellPadding: 2.2 },
        headStyles: { fillColor: accent, textColor: [255, 255, 255], fontStyle: "bold" },
      });
    }
  }

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("AZ Academy CBT • Laporan Resmi Hasil Ujian", 12, pageHeight - 6);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - 12, pageHeight - 6, {
      align: "right",
    });
  }

  const outName = opts.filename.endsWith(".pdf") ? opts.filename : `${opts.filename}.pdf`;
  doc.save(outName);
}

// ============================================================================
// PER-STUDENT & COMBINED RAPORT PDF GENERATOR (A4 PORTRAIT)
// ============================================================================

export interface StudentRaportSubscore {
  category: string;
  score: number;
  correctCount?: number;
  totalQuestions?: number;
}

export interface StudentRaportPayload {
  id?: string;
  name: string;
  identifierLabel?: string;
  identifierValue?: string;
  kelas?: string;
  pesantrenName?: string;
  programLabel?: string;
  targetUniv1?: string;
  targetMajor1?: string;
  targetUniv2?: string;
  targetMajor2?: string;
  packageTitle: string;
  examType?: string;
  dateIso?: string | null;
  totalScore: number;
  isIRT?: boolean;
  subscores: StudentRaportSubscore[];
  rank?: number;
  cohortCount?: number;
  cohortAvg?: number;
  cohortHighest?: number;
}

export interface StudentRaportPdfOptions {
  filename?: string;
  student: StudentRaportPayload;
  accentRgb?: [number, number, number];
  footerText?: string;
}

export interface CombinedStudentRaportsPdfOptions {
  filename?: string;
  students: StudentRaportPayload[];
  accentRgb?: [number, number, number];
  footerText?: string;
}

type JsPdfInstance = InstanceType<typeof import("jspdf").jsPDF>;
type AutoTableFn = (typeof import("jspdf-autotable"))["default"];

const SUBTEST_ADVICE: Record<string, { focus: string; tip: string }> = {
  PU: {
    focus: "Silogisme, deduksi & pola argumen",
    tip: "Latih soal penarikan kesimpulan logis dan analisis sebab-akibat dengan batas waktu 1 menit/soal.",
  },
  PPU: {
    focus: "Makna kata, sinonim & kepaduan paragraf",
    tip: "Perbanyak membaca teks nonfiksi ilmiah serta pelajari konteks imbuhan, konjungsi, dan klausa efektif.",
  },
  PBM: {
    focus: "PUEBI, kalimat efektif & ide pokok",
    tip: "Review kaidah EYD V (tanda baca, kata baku, huruf kapital) dan latihan identifikasi kalimat tidak efektif.",
  },
  PK: {
    focus: "Aljabar, geometri & statistika dasar",
    tip: "Kuasai rumus cepat perbandingan, fungsi, pertidaksamaan, dan strategi eliminasi angka pada soal kuantitatif.",
  },
  LBI: {
    focus: "Inferensi teks panjang & evaluasi argumen",
    tip: "Gunakan teknik skimming ide pokok per paragraf sebelum menjawab pertanyaan tersirat pada wacana panjang.",
  },
  LBE: {
    focus: "Main idea, tone & vocabulary in context",
    tip: "Bangun kosakata akademik berbahasa Inggris dan latih mengidentifikasi tujuan penulis serta rujukan pronomina.",
  },
  PM: {
    focus: "Pemodelan cerita & aplikasi matematika",
    tip: "Biasakan menerjemahkan soal cerita nyata ke model aljabar/peluang/fungsi sebelum menghitung.",
  },
};

function resolveSubtestCode(category: string): string {
  const upper = category.toUpperCase();
  if (upper.includes("PENALARAN UMUM") || /\bPU\b/.test(upper)) return "PU";
  if (upper.includes("PENGETAHUAN DAN PEMAHAMAN UMUM") || upper.includes("PEMAHAMAN UMUM") || /\bPPU\b/.test(upper)) return "PPU";
  if (upper.includes("BACAAN") || upper.includes("MENULIS") || /\bPBM\b/.test(upper)) return "PBM";
  if (upper.includes("KUANTITATIF") || /\bPK\b/.test(upper)) return "PK";
  if (upper.includes("BAHASA INDONESIA") || /\bLBI\b/.test(upper)) return "LBI";
  if (upper.includes("BAHASA INGGRIS") || /\bLBE\b/.test(upper)) return "LBE";
  if (upper.includes("MATEMATIKA") || /\bPM\b/.test(upper)) return "PM";
  return shortSubtestLabel(category);
}

function getRaportOverallCategory(
  score: number,
  isIRT: boolean
): { label: string; rgb: [number, number, number]; bgRgb: [number, number, number] } {
  if (!isIRT) {
    if (score >= 75) return { label: "Kompetitif (Tinggi)", rgb: [5, 150, 105], bgRgb: [209, 250, 229] };
    if (score >= 60) return { label: "Peluang Baik", rgb: [2, 132, 199], bgRgb: [224, 242, 254] };
    return { label: "Perlu Pemantapan", rgb: [180, 83, 9], bgRgb: [254, 243, 199] };
  }
  if (score >= 550) return { label: "Kompetitif PTN", rgb: [5, 150, 105], bgRgb: [209, 250, 229] };
  if (score >= 500) return { label: "Peluang PTN", rgb: [2, 132, 199], bgRgb: [224, 242, 254] };
  return { label: "Perlu Pemantapan", rgb: [180, 83, 9], bgRgb: [254, 243, 199] };
}

function getSubtestStatus(
  score: number,
  isIRT: boolean
): { label: string; rgb: [number, number, number] } {
  if (!isIRT) {
    if (score >= 75) return { label: "Sangat Baik", rgb: [5, 150, 105] };
    if (score >= 60) return { label: "Cukup", rgb: [2, 132, 199] };
    return { label: "Penguatan", rgb: [180, 83, 9] };
  }
  if (score >= 530) return { label: "Sangat Baik", rgb: [5, 150, 105] };
  if (score >= 490) return { label: "Cukup", rgb: [2, 132, 199] };
  return { label: "Penguatan", rgb: [180, 83, 9] };
}

function formatRaportDateId(dateIso?: string | null): string {
  if (!dateIso) return "-";
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return dateIso.trim() || "-";
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function slugifyFilename(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "Siswa";
}

function getLastAutoTableY(doc: unknown, fallback: number): number {
  if (typeof doc === "object" && doc !== null && "lastAutoTable" in doc) {
    const tableInfo = (doc as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    if (typeof tableInfo?.finalY === "number") {
      return tableInfo.finalY;
    }
  }
  return fallback;
}

function renderStudentRaportPage(
  doc: JsPdfInstance,
  autoTable: AutoTableFn,
  student: StudentRaportPayload,
  accentRgb: [number, number, number],
  isFirstPage: boolean
): void {
  if (!isFirstPage) {
    doc.addPage("a4", "portrait");
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const isIRT = student.isIRT !== false;
  const threshold = isIRT ? 500 : 65;

  // 1. Emerald/Accent Header Banner
  doc.setFillColor(...accentRgb);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 25, pageWidth, 2.2, "F");

  doc.setTextColor(209, 250, 229);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  const topTag = (student.programLabel || "PROGRAM EVALUASI TRYOUT UTBK-SNBT • AZ ACADEMY").toUpperCase();
  doc.text(topTag, margin, 8);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.text("RAPORT HASIL EVALUASI TRYOUT SISWA", margin, 15.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(236, 253, 245);
  const subtitleText = [
    student.pesantrenName || "AZ Academy CBT",
    student.packageTitle,
  ]
    .filter(Boolean)
    .join("  •  ");
  doc.text(subtitleText.slice(0, 92), margin, 21.5);

  // Header right pill: Date & Scale
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageWidth - margin - 46, 5.5, 46, 14, 2.2, 2.2, "F");
  doc.setTextColor(...accentRgb);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text(isIRT ? "SKALA IRT 200-1000" : "SKALA 0 - 100", pageWidth - margin - 23, 11, {
    align: "center",
  });
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);
  doc.setFontSize(7.5);
  doc.text(`Tgl: ${formatRaportDateId(student.dateIso)}`, pageWidth - margin - 23, 16, {
    align: "center",
  });

  // 2. Identity Card + Hero Score Card
  const cardTop = 31;
  const cardHeight = 33;
  const infoCardWidth = 114;
  const scoreCardX = margin + infoCardWidth + 4;
  const scoreCardWidth = contentWidth - infoCardWidth - 4;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cardTop, infoCardWidth, cardHeight, 2.5, 2.5, "FD");

  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text("IDENTITAS PESERTA", margin + 4, cardTop + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const studentNameLines = doc.splitTextToSize(student.name.toUpperCase(), infoCardWidth - 8);
  doc.text(studentNameLines[0] || student.name, margin + 4, cardTop + 11.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const idPart = `${student.identifierLabel || "ID"}: ${student.identifierValue || "-"}`;
  const classPart = student.kelas ? `Kelas: ${student.kelas}` : "";
  doc.text([idPart, classPart].filter(Boolean).join("   •   "), margin + 4, cardTop + 17.2);

  if (student.targetMajor1 || student.targetUniv1) {
    const t1 = `Target 1: ${student.targetMajor1 || "-"} (${student.targetUniv1 || "-"})`;
    doc.text(t1.slice(0, 62), margin + 4, cardTop + 22.8);
  } else {
    doc.text(`Paket Ujian: ${student.packageTitle}`.slice(0, 62), margin + 4, cardTop + 22.8);
  }

  if (student.targetMajor2 || student.targetUniv2) {
    const t2 = `Target 2: ${student.targetMajor2 || "-"} (${student.targetUniv2 || "-"})`;
    doc.text(t2.slice(0, 62), margin + 4, cardTop + 28.2);
  } else if (student.pesantrenName) {
    doc.text(`Instansi: ${student.pesantrenName}`.slice(0, 62), margin + 4, cardTop + 28.2);
  }

  // Hero Score Card
  const category = getRaportOverallCategory(student.totalScore, isIRT);
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.45);
  doc.roundedRect(scoreCardX, cardTop, scoreCardWidth, cardHeight, 2.5, 2.5, "FD");

  doc.setTextColor(...accentRgb);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.text("SKOR TOTAL", scoreCardX + scoreCardWidth / 2, cardTop + 6, { align: "center" });

  doc.setFontSize(23);
  doc.text(String(Math.round(student.totalScore)), scoreCardX + scoreCardWidth / 2, cardTop + 18, {
    align: "center",
  });

  doc.setFillColor(...category.bgRgb);
  doc.roundedRect(scoreCardX + 6, cardTop + 22.2, scoreCardWidth - 12, 7.2, 1.8, 1.8, "F");
  doc.setTextColor(...category.rgb);
  doc.setFontSize(7.8);
  doc.text(category.label, scoreCardX + scoreCardWidth / 2, cardTop + 27, { align: "center" });

  // 3. Cohort Summary Strip (4 KPI Boxes)
  const kpiTop = cardTop + cardHeight + 4;
  const kpiHeight = 14;
  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const subscores = student.subscores || [];
  const aboveCount = subscores.filter((sub) => sub.score >= threshold).length;
  const diffFromAvg =
    student.cohortAvg && student.cohortAvg > 0
      ? Math.round(student.totalScore - student.cohortAvg)
      : null;

  const kpiItems: Array<{ label: string; value: string; color: [number, number, number] }> = [
    {
      label: "PERINGKAT",
      value:
        student.rank && student.cohortCount
          ? `#${student.rank} dari ${student.cohortCount}`
          : "-",
      color: [15, 23, 42],
    },
    {
      label: "RATA-RATA KELOMPOK",
      value: student.cohortAvg && student.cohortAvg > 0 ? String(Math.round(student.cohortAvg)) : "-",
      color: [51, 65, 85],
    },
    {
      label: "SELISIH RATA-RATA",
      value:
        diffFromAvg === null
          ? "-"
          : diffFromAvg >= 0
          ? `+${diffFromAvg} poin`
          : `${diffFromAvg} poin`,
      color: diffFromAvg === null ? [51, 65, 85] : diffFromAvg >= 0 ? [5, 150, 105] : [185, 28, 28],
    },
    {
      label: `SUBTES >= ${threshold}`,
      value: subscores.length > 0 ? `${aboveCount} / ${subscores.length} subtes` : "-",
      color: accentRgb,
    },
  ];

  kpiItems.forEach((item, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, kpiTop, kpiW, kpiHeight, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, x + 3, kpiTop + 4.8);
    doc.setFontSize(9.5);
    doc.setTextColor(...item.color);
    doc.text(item.value, x + 3, kpiTop + 10.8);
  });

  // 4. Subtests Table
  const tableTitleY = kpiTop + kpiHeight + 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Rincian Nilai per Subtes & Fokus Penguatan", margin, tableTitleY);

  const tableRows =
    subscores.length > 0
      ? subscores.map((sub, idx) => {
          const code = resolveSubtestCode(sub.category);
          const status = getSubtestStatus(sub.score, isIRT);
          const advice = SUBTEST_ADVICE[code]?.focus || "Evaluasi materi & latihan soal terukur";
          const benarStr =
            typeof sub.correctCount === "number" && typeof sub.totalQuestions === "number" && sub.totalQuestions > 0
              ? `${sub.correctCount} / ${sub.totalQuestions}`
              : typeof sub.correctCount === "number"
              ? String(sub.correctCount)
              : "-";
          return [
            String(idx + 1),
            sub.category,
            String(Math.round(sub.score)),
            benarStr,
            status.label,
            advice,
          ];
        })
      : [["-", "Belum ada rincian skor subtes pada sesi ini", "-", "-", "-", "-"]];

  autoTable(doc, {
    startY: tableTitleY + 2.5,
    margin: { left: margin, right: margin },
    head: [["No", "Subtes Ujian", "Skor", "Benar", "Status", "Fokus Pembinaan"]],
    body: tableRows,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: accentRgb,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 60, halign: "left", fontStyle: "bold" },
      2: { cellWidth: 16, halign: "center", fontStyle: "bold" },
      3: { cellWidth: 19, halign: "center" },
      4: { cellWidth: 24, halign: "center", fontStyle: "bold" },
      5: { cellWidth: 54, halign: "left" },
    },
    didParseCell: (hookData) => {
      if (hookData.section === "body" && hookData.column.index === 4) {
        const textVal = String(hookData.cell.raw || "");
        if (textVal === "Sangat Baik") {
          hookData.cell.styles.textColor = [5, 150, 105];
        } else if (textVal === "Cukup") {
          hookData.cell.styles.textColor = [2, 132, 199];
        } else if (textVal === "Penguatan") {
          hookData.cell.styles.textColor = [180, 83, 9];
        }
      }
    },
  });

  let curY = getLastAutoTableY(doc, tableTitleY + 60) + 6;

  // 5. Visual Bar Chart per Subtest
  if (subscores.length > 0) {
    const displayedBars = subscores.slice(0, 8);
    const chartBoxHeight = 10 + displayedBars.length * 6.2;
    if (curY + chartBoxHeight > pageHeight - 54) {
      doc.addPage("a4", "portrait");
      curY = 18;
    }

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, curY, contentWidth, chartBoxHeight, 2.5, 2.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Profil Grafik Capaian Subtes (Garis Batas Target = ${threshold})`,
      margin + 4,
      curY + 5.8
    );

    const maxScale = isIRT
      ? Math.max(800, ...displayedBars.map((s) => Math.ceil(s.score / 100) * 100))
      : 100;
    const labelColW = 16;
    const scoreColW = 14;
    const barStartX = margin + 4 + labelColW;
    const barMaxW = contentWidth - 8 - labelColW - scoreColW;

    displayedBars.forEach((sub, idx) => {
      const rowY = curY + 9.2 + idx * 6.2;
      const code = resolveSubtestCode(sub.category);
      const ratio = Math.max(0.02, Math.min(1, sub.score / maxScale));
      const barW = barMaxW * ratio;
      const status = getSubtestStatus(sub.score, isIRT);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      doc.text(code.slice(0, 6), margin + 4, rowY + 3.2);

      // Background track
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(barStartX, rowY, barMaxW, 3.8, 1, 1, "F");

      // Filled bar
      doc.setFillColor(...status.rgb);
      doc.roundedRect(barStartX, rowY, barW, 3.8, 1, 1, "F");

      // Threshold guide marker
      const thresholdX = barStartX + barMaxW * Math.min(1, threshold / maxScale);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.35);
      doc.line(thresholdX, rowY - 0.5, thresholdX, rowY + 4.3);

      // Score value
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(String(Math.round(sub.score)), margin + contentWidth - 4, rowY + 3.2, {
        align: "right",
      });
    });

    curY += chartBoxHeight + 5;
  }

  // 6. Strategic Analysis & Recommendations Box
  const sortedDesc = [...subscores].sort((a, b) => b.score - a.score);
  const sortedAsc = [...subscores].sort((a, b) => a.score - b.score);
  const topSubs = sortedDesc
    .slice(0, 2)
    .map((s) => `${resolveSubtestCode(s.category)} (${Math.round(s.score)})`)
    .join(" & ");
  const weakSubs = sortedAsc.slice(0, 2);
  const weakListText = weakSubs
    .map((s) => `${resolveSubtestCode(s.category)} (${Math.round(s.score)})`)
    .join(" & ");
  const weakestCode = weakSubs[0] ? resolveSubtestCode(weakSubs[0].category) : "";
  const weakestTip =
    SUBTEST_ADVICE[weakestCode]?.tip ||
    "Perbanyak latihan soal bertahap dan evaluasi kembali pembahasan soal yang masih keliru.";

  const recLines: string[] = [];
  if (subscores.length > 0) {
    recLines.push(
      `• Kekuatan Utama: Subtes tertinggi berada pada ${topSubs}. Pertahankan akurasi pengerjaan agar tetap menjadi penopang skor total.`
    );
    recLines.push(
      `• Prioritas Peningkatan: Fokuskan penguatan pada ${weakListText}. ${weakestTip}`
    );
  } else {
    recLines.push(
      "• Catatan Evaluasi: Data rincian subtes belum tersedia; gunakan skor total sebagai tolok ukur awal persiapan tryout berikutnya."
    );
  }

  if (student.targetMajor1 || student.targetUniv1) {
    const targetText = `${student.targetMajor1 || "Program Studi"} - ${student.targetUniv1 || "PTN Pilihan"}`;
    const readiness =
      student.totalScore >= (isIRT ? 550 : 75)
        ? `Skor saat ini menunjukkan modal daya saing baik menuju target ${targetText}; lanjutkan penguatan pada subtes terendah.`
        : `Untuk mendekati peluang aman target ${targetText}, targetkan kenaikan +40 hingga +80 poin melalui drill mingguan dan evaluasi pembahasan.`;
    recLines.push(`• Keselarasan Target PTN: ${readiness}`);
  }

  const recBody = recLines.join("\n");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const wrappedRec = doc.splitTextToSize(recBody, contentWidth - 10);
  const recBoxHeight = Math.max(24, 11 + wrappedRec.length * 4.2);

  if (curY + recBoxHeight > pageHeight - 16) {
    doc.addPage("a4", "portrait");
    curY = 18;
  }

  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, curY, contentWidth, recBoxHeight, 2.5, 2.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(...accentRgb);
  doc.text("Analisis & Rekomendasi Belajar Personal", margin + 4, curY + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(wrappedRec, margin + 4, curY + 11.2);
}

function applyPortraitRaportFooters(
  doc: JsPdfInstance,
  footerText?: string
): void {
  const totalPages = doc.getNumberOfPages();
  const printedDate = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.setTextColor(100, 116, 139);
    doc.text(
      footerText || `AZ Academy CBT • Raport Evaluasi Akademik • Dicetak ${printedDate}`,
      14,
      pageHeight - 6.5
    );
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - 14, pageHeight - 6.5, {
      align: "right",
    });
  }
}

export async function downloadStudentRaportPdf(
  opts: StudentRaportPdfOptions
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const accentRgb: [number, number, number] = opts.accentRgb || [6, 95, 70];
  renderStudentRaportPage(doc, autoTable, opts.student, accentRgb, true);
  applyPortraitRaportFooters(doc, opts.footerText);

  const defaultName = `Raport_${slugifyFilename(opts.student.name)}.pdf`;
  const rawName = opts.filename || defaultName;
  const outName = rawName.endsWith(".pdf") ? rawName : `${rawName}.pdf`;
  doc.save(outName);
}

export async function downloadCombinedStudentRaportsPdf(
  opts: CombinedStudentRaportsPdfOptions
): Promise<void> {
  if (opts.students.length === 0) return;

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const accentRgb: [number, number, number] = opts.accentRgb || [6, 95, 70];
  opts.students.forEach((student, index) => {
    renderStudentRaportPage(doc, autoTable, student, accentRgb, index === 0);
  });
  applyPortraitRaportFooters(doc, opts.footerText);

  const dateStr = new Date().toISOString().split("T")[0];
  const rawName = opts.filename || `Raport_Gabungan_Siswa_${dateStr}.pdf`;
  const outName = rawName.endsWith(".pdf") ? rawName : `${rawName}.pdf`;
  doc.save(outName);
}
