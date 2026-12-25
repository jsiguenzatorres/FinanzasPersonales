import { jsPDF } from 'jspdf';
import { autoTable, type CellDef, type RowInput } from 'jspdf-autotable';
import { niceScale } from '@/lib/nice-scale';
import { COLORS, cellText, generatedAt, money } from './format';
import type { Report, ReportCell, ReportChart, ReportTable, ValueType } from './types';

export const PDF_MIME = 'application/pdf';

const MARGIN = 40;
const FOOTER = 34;
const MAX_BARS = 10;

/** Lo que la letra estándar del PDF sabe dibujar además del latín básico. */
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

/** Deja solo lo que se puede dibujar: sin emojis, y con un signo equivalente cuando lo hay. */
export function pdfText(text: string): string {
  return [
    ...text
      .normalize('NFC')
      .replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ')
      .replace(/\u2212/g, '-')
      .replace(/→/g, '›'),
  ]
    .filter((char) => {
      const code = char.codePointAt(0)!;
      return (code >= 32 && code < 127) || (code >= 160 && code <= 255) || EXTRA.includes(char);
    })
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Un valor como texto del PDF. Si el símbolo de la moneda no se puede dibujar (₡), se usa su código (CRC). */
function valueText(value: ReportCell, type: ValueType, currency: string): string {
  const text = cellText(value, type, currency);
  if (type !== 'money' || typeof value !== 'number') return pdfText(text);
  return pdfText(text) === text.replace(/[\u00a0\u202f]/g, ' ')
    ? pdfText(text)
    : pdfText(money(value, currency, 'code'));
}

type Doc = jsPDF & { lastAutoTable?: { finalY: number } };

/** PDF tamaño carta con lo mismo que la pantalla. `logo` es una imagen PNG como data URL. */
export function buildPdf(report: Report, now: Date, logo?: string): ArrayBuffer {
  const tables = report.tables.filter((t) => !t.excelOnly);
  const wide = tables.some((t) => t.columns.length > 6);
  const doc: Doc = new jsPDF({
    unit: 'pt',
    format: 'letter',
    orientation: wide ? 'landscape' : 'portrait',
    compress: true,
  });
  doc.setProperties({ title: report.title, creator: 'NovaCashtera', author: 'NovaCashtera' });
  doc.setLanguage('es');
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const inner = width - MARGIN * 2;

  const write = (
    text: string,
    x: number,
    y: number,
    {
      size = 9,
      bold = false,
      color = COLORS.ink as string,
      align = 'left' as 'left' | 'right' | 'center',
    } = {},
  ) => {
    doc
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(size)
      .setTextColor(color);
    doc.text(pdfText(text), x, y, { align });
  };
  /** Recorta un texto para que quepa en un ancho. */
  const fit = (text: string, max: number, size: number, bold = false): string => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size);
    let clean = pdfText(text);
    if (doc.getTextWidth(clean) <= max) return clean;
    while (clean.length > 1 && doc.getTextWidth(`${clean}…`) > max) clean = clean.slice(0, -1);
    return `${clean.trimEnd()}…`;
  };

  // ── Encabezado ──
  let y = 34;
  if (logo) doc.addImage(logo, 'PNG', width - MARGIN - 22, y - 2, 22, 22);
  write('NovaCashtera', width - MARGIN - (logo ? 28 : 0), y + 13, {
    size: 11,
    bold: true,
    color: COLORS.brand,
    align: 'right',
  });
  write(fit(report.title, inner - 150, 19, true), MARGIN, y + 16, { size: 19, bold: true });
  y += 32;
  const context = [report.subtitle, generatedAt(now)].filter(Boolean).join(' · ');
  const lines: string[] = [context, ...(report.filters ?? [])].flatMap((text) => {
    doc.setFont('helvetica', 'normal').setFontSize(9);
    return doc.splitTextToSize(pdfText(text), inner) as string[];
  });
  for (const text of lines) {
    write(text, MARGIN, y, { color: COLORS.soft });
    y += 12;
  }
  doc
    .setDrawColor(COLORS.brand)
    .setLineWidth(1.5)
    .line(MARGIN, y, width - MARGIN, y);
  y += 16;

  /** Pasa de página si lo que sigue no cabe. */
  const room = (needed: number) => {
    if (y + needed <= height - FOOTER - 10) return;
    doc.addPage();
    y = MARGIN;
  };

  // ── Cifras ──
  const kpis = report.kpis ?? [];
  const perRow = wide ? 6 : 4;
  for (let i = 0; i < kpis.length; i += perRow) {
    const slice = kpis.slice(i, i + perRow);
    const gap = 8;
    const box = (inner - gap * (slice.length - 1)) / slice.length;
    room(52);
    slice.forEach((kpi, j) => {
      const x = MARGIN + j * (box + gap);
      doc.setFillColor(COLORS.paper).roundedRect(x, y, box, 44, 5, 5, 'F');
      write(fit(kpi.label, box - 20, 8), x + 10, y + 15, { size: 8, color: COLORS.soft });
      const text = valueText(kpi.value, kpi.type, kpi.currency ?? 'USD') || '—';
      write(fit(text, box - 20, 13, true), x + 10, y + 33, { size: 13, bold: true });
    });
    y += 58;
  }

  // ── Gráficos ──
  for (const chart of report.charts ?? []) {
    const size = chart.kind === 'columns' ? 150 : 24 + Math.min(chart.items.length, MAX_BARS) * 17;
    room(size + 10);
    write(chart.title, MARGIN, y + 8, { size: 11, bold: true });
    if (chart.kind === 'columns') drawColumns(chart, y + 16, size - 16);
    else drawBars(chart, y + 16);
    y += size + 14;
  }

  function drawBars(chart: Extract<ReportChart, { kind: 'bars' }>, top: number) {
    const max = Math.max(...chart.items.map((i) => Math.abs(i.value)), 0.01);
    const labelWidth = inner * 0.3;
    const valueWidth = 80;
    const plot = inner - labelWidth - valueWidth - 12;
    // Las que no caben se juntan, así las barras siguen sumando el total.
    const shown =
      chart.items.length > MAX_BARS
        ? [
            ...chart.items.slice(0, MAX_BARS - 1),
            {
              label: 'Otros',
              value: chart.items.slice(MAX_BARS - 1).reduce((sum, i) => sum + i.value, 0),
            },
          ]
        : chart.items;
    const limit = Math.max(max, ...shown.map((i) => Math.abs(i.value)));
    shown.forEach((item, i) => {
      const line = top + i * 17;
      write(fit(item.label, labelWidth - 6, 8.5), MARGIN, line + 10, { size: 8.5 });
      doc
        .setFillColor(COLORS[item.value < 0 ? 'negative' : chart.color])
        .rect(
          MARGIN + labelWidth,
          line + 3,
          Math.max(1, (Math.abs(item.value) / limit) * plot),
          8,
          'F',
        );
      write(valueText(item.value, chart.type, chart.currency), width - MARGIN, line + 10, {
        size: 8.5,
        align: 'right',
      });
    });
  }

  function drawColumns(
    chart: Extract<ReportChart, { kind: 'columns' }>,
    top: number,
    chartHeight: number,
  ) {
    const several = chart.series.length > 1;
    if (several) {
      let x = width - MARGIN;
      for (const series of [...chart.series].reverse()) {
        doc.setFont('helvetica', 'normal').setFontSize(8);
        const text = pdfText(series.label);
        x -= doc.getTextWidth(text);
        write(text, x, top - 8, { size: 8, color: COLORS.soft });
        x -= 11;
        doc.setFillColor(COLORS[series.color]).rect(x, top - 14, 7, 7, 'F');
        x -= 12;
      }
    }
    const ticks = niceScale(
      Math.max(...chart.series.flatMap((s) => s.values), 0),
      chart.type === 'count',
    );
    const max = ticks[ticks.length - 1]!;
    const axis = 58;
    const plotTop = top + 8;
    const plotHeight = chartHeight - 26;
    const plotWidth = inner - axis;
    for (const tick of ticks) {
      const lineY = plotTop + plotHeight * (max > 0 ? 1 - tick / max : 1);
      doc
        .setDrawColor(COLORS.line)
        .setLineWidth(0.5)
        .line(MARGIN + axis, lineY, width - MARGIN, lineY);
      write(
        valueText(tick, chart.type, chart.currency).replace(/\.00$/, ''),
        MARGIN + axis - 6,
        lineY + 3,
        {
          size: 7,
          color: COLORS.soft,
          align: 'right',
        },
      );
    }
    const slot = plotWidth / Math.max(chart.labels.length, 1);
    const bar = Math.min(22, (slot * 0.7) / chart.series.length);
    const longest = Math.max(...chart.labels.map((l) => l.length), 1) * 4 + 6;
    const every = Math.max(1, Math.ceil(longest / slot));
    chart.labels.forEach((label, i) => {
      const center = MARGIN + axis + slot * (i + 0.5);
      const start = center - (bar * chart.series.length + (chart.series.length - 1)) / 2;
      chart.series.forEach((series, j) => {
        const tall = max > 0 ? (Math.max(0, series.values[i] ?? 0) / max) * plotHeight : 0;
        if (tall <= 0) return;
        doc
          .setFillColor(COLORS[series.color])
          .rect(start + j * (bar + 1), plotTop + plotHeight - tall, bar, tall, 'F');
      });
      if (i % every === 0) {
        write(label, center, plotTop + plotHeight + 11, {
          size: 7,
          color: COLORS.soft,
          align: 'center',
        });
      }
    });
  }

  // ── Tablas ──
  for (const table of tables) {
    room(70);
    write(table.title, MARGIN, y + 8, { size: 11, bold: true });
    drawTable(table, y + 16);
    y = (doc.lastAutoTable?.finalY ?? y) + 22;
  }

  function drawTable(table: ReportTable, startY: number) {
    const size = table.columns.length > 12 ? 6.5 : table.columns.length > 8 ? 7.5 : 8.5;
    const align = table.columns.map((c) =>
      c.type === 'text' || c.type === 'date' ? ('left' as const) : ('right' as const),
    );
    const body: RowInput[] = table.rows.map((row) =>
      table.columns.map((column, i): CellDef => {
        const text = valueText(row.cells[i] ?? null, column.type, row.currency ?? table.currency);
        // En un grupo o un total, una fecha vacía no es un dato que falte.
        const missing =
          i > 0 &&
          column.type !== 'text' &&
          row.kind !== 'total' &&
          !(row.kind === 'group' && column.type === 'date');
        return {
          content: text || (missing ? '—' : ''),
          styles: {
            halign: align[i],
            fontStyle: row.kind ? 'bold' : 'normal',
            ...(row.kind === 'group' ? { fillColor: COLORS.group } : {}),
            ...(row.kind === 'total' ? { lineWidth: { top: 1 }, lineColor: COLORS.ink } : {}),
            ...(i === 0 && row.level
              ? { cellPadding: { top: 4, bottom: 4, right: 5, left: 5 + row.level * 14 } }
              : {}),
          },
        };
      }),
    );
    autoTable(doc, {
      startY,
      margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: FOOTER + 6 },
      theme: 'plain',
      head: [
        table.columns.map((column, i) => ({
          content: pdfText(column.label),
          styles: { halign: align[i] },
        })),
      ],
      body,
      styles: {
        font: 'helvetica',
        fontSize: size,
        textColor: COLORS.ink,
        cellPadding: 4,
        lineColor: COLORS.line,
        lineWidth: { bottom: 0.4 },
        overflow: 'linebreak',
      },
      headStyles: { fillColor: COLORS.ink, textColor: '#FFFFFF', fontStyle: 'bold', lineWidth: 0 },
      columnStyles: Object.fromEntries(
        // Los montos y las fechas no se parten en dos renglones; el espacio lo ceden los textos.
        table.columns.map((c, i) => [
          i,
          c.type === 'text' ? { minCellWidth: 60 } : { overflow: 'visible' as const },
        ]),
      ),
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      ...(table.columns.length > 14
        ? { horizontalPageBreak: true, horizontalPageBreakRepeat: 0 }
        : {}),
    });
  }

  for (const note of report.notes ?? []) {
    doc.setFont('helvetica', 'normal').setFontSize(8);
    const parts = doc.splitTextToSize(pdfText(note), inner) as string[];
    room(parts.length * 10 + 4);
    parts.forEach((part, i) => write(part, MARGIN, y + i * 10, { size: 8, color: COLORS.soft }));
    y += parts.length * 10 + 4;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    write(fit(report.title, inner - 120, 8), MARGIN, height - 20, { size: 8, color: COLORS.soft });
    write(`Página ${page} de ${pages}`, width - MARGIN, height - 20, {
      size: 8,
      color: COLORS.soft,
      align: 'right',
    });
  }
  return doc.output('arraybuffer');
}
