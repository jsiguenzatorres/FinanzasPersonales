import { reportFileName } from './format';
import type { Report } from './types';

export type ReportFormat = 'pdf' | 'xlsx';

/**
 * Crea el archivo en el dispositivo: los datos no se envían a ningún lado. Las bibliotecas se descargan solo la primera
 * vez que alguien exporta.
 */
export async function createReportFile(
  report: Report,
  format: ReportFormat,
  now = new Date(),
): Promise<File> {
  const name = reportFileName(report, format, now);
  if (format === 'xlsx') {
    const { buildXlsx, XLSX_MIME } = await import('./xlsx');
    return new File([buildXlsx(report, now) as BlobPart], name, { type: XLSX_MIME });
  }
  const [{ buildPdf, PDF_MIME }, logo] = await Promise.all([import('./pdf'), loadLogo()]);
  return new File([buildPdf(report, now, logo)], name, { type: PDF_MIME });
}

/** El símbolo de la app; sin conexión o si falla, el PDF sale igual pero solo con el nombre. */
async function loadLogo(): Promise<string | undefined> {
  try {
    const response = await fetch('/icons/icon-192.png');
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Algunos navegadores leen el archivo un momento después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Si el dispositivo puede mandar el archivo por WhatsApp, correo, etc. En una computadora se prefiere descargar. */
export function canShareFile(file: File): boolean {
  return (
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] }) &&
    window.matchMedia('(pointer: coarse)').matches
  );
}
