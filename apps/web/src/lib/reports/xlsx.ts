import { strToU8, zipSync } from 'fflate';
import { COLORS, cellText, generatedAt } from './format';
import type { Report, ReportCell, ReportTable, ValueType } from './types';

/**
 * Excel con formato a partir de un reporte: una hoja por tabla, con montos y fechas como valores (se pueden sumar y
 * filtrar), grupos que se pliegan y lista para imprimir. Un .xlsx es un zip de XML; se escribe aquí lo justo.
 */
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Escapa el texto y quita los caracteres de control, que harían ilegible el archivo. */
const esc = (text: string): string =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const argb = (hex: string): string => `FF${hex.slice(1).toUpperCase()}`;

export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

interface Style {
  bold?: boolean;
  size?: number;
  color?: string;
  fill?: string;
  border?: 'bottom' | 'top';
  align?: 'left' | 'right';
  wrap?: boolean;
  indent?: number;
  format?: string;
}

/** Junta los estilos que se usan y les da su número, sin repetirlos. */
class Styles {
  private fonts = [font({})];
  private fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ];
  private borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  private formats: string[] = [];
  private cells = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];

  id(style: Style): number {
    const fontId = index(this.fonts, font(style));
    const fillId = style.fill
      ? index(
          this.fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="${argb(style.fill)}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const line = (side: 'top' | 'bottom') =>
      style.border === side
        ? `<${side} style="thin"><color rgb="${argb(side === 'top' ? COLORS.ink : COLORS.line)}"/></${side}>`
        : `<${side}/>`;
    const borderId = index(
      this.borders,
      `<border><left/><right/>${line('top')}${line('bottom')}<diagonal/></border>`,
    );
    const numFmtId = style.format ? 164 + index(this.formats, style.format) : 0;
    const alignment =
      `<alignment vertical="center"` +
      (style.align ? ` horizontal="${style.align}"` : '') +
      (style.indent ? ` indent="${style.indent}"` : '') +
      (style.wrap ? ' wrapText="1"' : '') +
      '/>';
    return index(
      this.cells,
      `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${alignment}</xf>`,
    );
  }

  xml(): string {
    const list = (tag: string, items: string[]) =>
      `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
    const formats = this.formats.map(
      (code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(code)}"/>`,
    );
    return (
      `${XML}<styleSheet xmlns="${MAIN}">` +
      (formats.length > 0 ? list('numFmts', formats) : '') +
      list('fonts', this.fonts) +
      list('fills', this.fills) +
      list('borders', this.borders) +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      list('cellXfs', this.cells) +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

function index(list: string[], item: string): number {
  const found = list.indexOf(item);
  return found >= 0 ? found : list.push(item) - 1;
}

function font({ bold, size = 11, color = COLORS.ink }: Style): string {
  return `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${argb(color)}"/><name val="Calibri"/><family val="2"/></font>`;
}

/** Formato de número de una moneda, con su símbolo escrito tal cual: "$"#,##0.00. */
function moneyFormat(currency: string): string {
  const parts = new Intl.NumberFormat('es-SV', { style: 'currency', currency }).formatToParts(1);
  const symbol = (parts.find((p) => p.type === 'currency')?.value ?? currency).replace(/"/g, '');
  const prefix = `"${symbol}${symbol.length > 1 ? ' ' : ''}"`;
  return `${prefix}#,##0.00;-${prefix}#,##0.00`;
}

function formatOf(type: ValueType, currency: string, value: ReportCell): string | undefined {
  switch (type) {
    case 'money':
      return moneyFormat(currency);
    case 'percent':
      return '0%';
    case 'date':
      return 'dd/mm/yyyy';
    case 'count':
      // Con decimales opcionales, Excel escribiría «90.» en los enteros.
      return Number.isInteger(value) ? '#,##0' : '#,##0.00######';
    case 'text':
      return undefined;
  }
}

/** Días desde el 30 de diciembre de 1899, que es como Excel guarda las fechas. */
const excelDate = (iso: string): number =>
  Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000) + 25_569;

function cellXml(ref: string, value: ReportCell, type: ValueType, style: number): string {
  if (value === null || value === '') return `<c r="${ref}" s="${style}"/>`;
  let number = typeof value === 'number' ? value : null;
  if (type === 'date' && typeof value === 'string') number = excelDate(value);
  if (type === 'percent' && number !== null) number /= 100;
  return number !== null && Number.isFinite(number)
    ? `<c r="${ref}" s="${style}"><v>${number}</v></c>`
    : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(String(value))}</t></is></c>`;
}

/** Nombre de hoja válido (31 caracteres, sin signos reservados) y sin repetir. */
function sheetNames(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    const clean =
      title
        .replace(/[[\]:*?/\\']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'Reporte';
    let name = clean.slice(0, 31).trim();
    for (let n = 2; used.has(name.toLowerCase()); n += 1)
      name = `${clean.slice(0, 27).trim()} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** Los datos de un gráfico de evolución, como tabla: en Excel se pueden volver a graficar. */
function chartTables(report: Report): ReportTable[] {
  return (report.charts ?? []).flatMap((chart) =>
    chart.kind === 'columns'
      ? [
          {
            title: chart.title,
            currency: chart.currency,
            columns: [
              { label: 'Período', type: 'text' as const },
              ...chart.series.map((s) => ({ label: s.label, type: chart.type })),
            ],
            rows: chart.labels.map((label, i) => ({
              cells: [label, ...chart.series.map((s) => s.values[i] ?? 0)],
            })),
          },
        ]
      : [],
  );
}

function sheetXml(report: Report, table: ReportTable, first: boolean, styles: Styles, now: Date) {
  const rows: string[] = [];
  const merges: string[] = [];
  const span = Math.max(table.columns.length, 2);
  const last = columnName(span - 1);
  const row = (cells: string, attributes = '') => {
    rows.push(`<row r="${rows.length + 1}"${attributes}>${cells}</row>`);
  };
  /** Un renglón de texto que ocupa todo el ancho de la tabla. */
  const line = (text: string, style: Style, height?: number) => {
    const n = rows.length + 1;
    const id = styles.id(style);
    const blanks = Array.from(
      { length: span - 1 },
      (_, i) => `<c r="${columnName(i + 1)}${n}" s="${id}"/>`,
    );
    row(
      cellXml(`A${n}`, text, 'text', id) + blanks.join(''),
      height ? ` ht="${height}" customHeight="1"` : '',
    );
    merges.push(`A${n}:${last}${n}`);
  };

  line(
    first ? report.title : `${report.title} · ${table.title}`,
    {
      bold: true,
      size: 16,
      color: '#FFFFFF',
      fill: COLORS.brand,
      indent: 1,
    },
    30,
  );
  const context = { color: COLORS.soft, fill: COLORS.paper, indent: 1 };
  line([report.subtitle, generatedAt(now)].filter(Boolean).join(' · '), context, 20);
  for (const filter of report.filters ?? []) line(filter, context);

  if (first && report.kpis?.length) {
    row('');
    for (const kpi of report.kpis) {
      const n = rows.length + 1;
      const format = formatOf(kpi.type, kpi.currency ?? table.currency, kpi.value);
      row(
        cellXml(`A${n}`, kpi.label, 'text', styles.id({ border: 'bottom', color: COLORS.soft })) +
          cellXml(
            `B${n}`,
            kpi.value,
            kpi.type,
            styles.id({ border: 'bottom', bold: true, size: 13, align: 'right', format }),
          ),
        ' ht="21" customHeight="1"',
      );
    }
  }
  row('');

  const header = rows.length + 1;
  row(
    table.columns
      .map((column, i) =>
        cellXml(
          `${columnName(i)}${header}`,
          column.label,
          'text',
          styles.id({
            bold: true,
            color: '#FFFFFF',
            fill: COLORS.ink,
            wrap: true,
            align: column.type === 'text' || column.type === 'date' ? 'left' : 'right',
          }),
        ),
      )
      .join(''),
    ' ht="24" customHeight="1"',
  );

  const nested = table.rows.some((r) => (r.level ?? 0) > 0);
  for (const item of table.rows) {
    const n = rows.length + 1;
    const level = item.level ?? 0;
    const strong = item.kind !== undefined;
    row(
      table.columns
        .map((column, i) =>
          cellXml(
            `${columnName(i)}${n}`,
            item.cells[i] ?? null,
            column.type,
            styles.id({
              bold: strong,
              fill: item.kind === 'group' ? COLORS.group : undefined,
              border: item.kind === 'total' ? 'top' : 'bottom',
              align: column.type === 'text' || column.type === 'date' ? 'left' : 'right',
              indent: i === 0 && level > 0 ? level * 2 : undefined,
              format: formatOf(column.type, item.currency ?? table.currency, item.cells[i] ?? null),
            }),
          ),
        )
        .join(''),
      level > 0 ? ` outlineLevel="${Math.min(level, 7)}"` : '',
    );
  }
  const dataRows = table.rows.filter((r) => r.kind !== 'total').length;
  const lastData = header + dataRows;

  if (first && report.notes?.length) {
    row('');
    for (const note of report.notes)
      line(note, { color: COLORS.soft, size: 9, wrap: true }, note.length > 90 ? 26 : 15);
  }

  const widths = table.columns.map((column, i) => {
    const longest = table.rows.reduce(
      (max, r) =>
        Math.max(
          max,
          cellText(r.cells[i] ?? null, column.type, r.currency ?? table.currency).length +
            (i === 0 ? (r.level ?? 0) * 2 : 0),
        ),
      column.label.length,
    );
    const kpi = first ? (report.kpis ?? []) : [];
    const least =
      i === 0
        ? Math.max(18, ...kpi.map((k) => k.label.length))
        : i === 1 && kpi.length > 0
          ? 18
          : 11;
    return Math.min(46, Math.max(least, longest) + 3);
  });
  while (widths.length < span) widths.push(18);

  // Los porcentajes llevan una barra dentro de la celda: se compara de un vistazo.
  const bars = table.columns.flatMap((column, i) =>
    column.type === 'percent' && column.label.startsWith('%') && dataRows > 0
      ? [
          `<conditionalFormatting sqref="${columnName(i)}${header + 1}:${columnName(i)}${lastData}"><cfRule type="dataBar" priority="${i + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FFE7C3B2"/></dataBar></cfRule></conditionalFormatting>`,
        ]
      : [],
  );
  const filterable = !nested && dataRows > 1;
  const range = `A${header}:${columnName(table.columns.length - 1)}${lastData}`;
  // Solo se fija el encabezado si no se come la pantalla de un celular.
  const pane =
    header <= 5
      ? `<pane ySplit="${header}" topLeftCell="A${header + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>`
      : '';

  return {
    header,
    filter: filterable ? range : null,
    xml:
      `${XML}<worksheet xmlns="${MAIN}">` +
      `<sheetPr><tabColor rgb="${argb(first ? COLORS.brand : COLORS.soft)}"/><outlinePr summaryBelow="0"/><pageSetUpPr fitToPage="1"/></sheetPr>` +
      `<sheetViews><sheetView showGridLines="0" workbookViewId="0"${first ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="18" customHeight="1"${nested ? ' outlineLevelRow="1"' : ''}/>` +
      `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
      `<sheetData>${rows.join('')}</sheetData>` +
      (filterable ? `<autoFilter ref="${range}"/>` : '') +
      `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` +
      bars.join('') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      `<pageSetup paperSize="1" orientation="${table.columns.length > 6 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>` +
      '<headerFooter><oddFooter>&amp;LNovaCashtera&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter>' +
      '</worksheet>',
  };
}

export function buildXlsx(report: Report, now: Date): Uint8Array {
  const own = report.tables.length > 0 ? report.tables : [EMPTY];
  const tables = [...own.slice(0, 1), ...chartTables(report), ...own.slice(1)];
  const styles = new Styles();
  const names = sheetNames(tables.map((t) => t.title));
  const sheets = tables.map((table, i) => sheetXml(report, table, i === 0, styles, now));

  const quoted = (i: number) => `'${esc(names[i]!)}'`;
  const absolute = (range: string) => range.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2');
  const defined = sheets.flatMap((sheet, i) => [
    ...(sheet.filter
      ? [
          `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${quoted(i)}!${absolute(sheet.filter)}</definedName>`,
        ]
      : []),
    // El encabezado se repite en cada página impresa.
    `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${quoted(i)}!$${sheet.header}:$${sheet.header}</definedName>`,
  ]);

  const files: Record<string, string> = {
    '[Content_Types].xml':
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join('') +
      '</Types>',
    '_rels/.rels':
      `${XML}<Relationships xmlns="${PACKAGE_RELS}">` +
      `<Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/>` +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '</Relationships>',
    'docProps/core.xml':
      `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${esc(report.title)}</dc:title><dc:creator>NovaCashtera</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now.toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
    'xl/workbook.xml':
      `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>` +
      names
        .map((name, i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('') +
      `</sheets><definedNames>${defined.join('')}</definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels':
      `${XML}<Relationships xmlns="${PACKAGE_RELS}">` +
      sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="${RELS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles.xml(),
  };
  sheets.forEach((sheet, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheet.xml));
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])),
  );
}

const EMPTY: ReportTable = { title: 'Resumen', currency: 'USD', columns: [], rows: [] };
