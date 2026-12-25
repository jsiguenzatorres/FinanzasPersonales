'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, FileSpreadsheet, FileText, Loader2, Lock, Share2 } from 'lucide-react';
import { Button } from '@flowfinance/ui';
import {
  canShareFile,
  createReportFile,
  downloadFile,
  type ReportFormat,
} from '@/lib/reports/save';
import type { Report } from '@/lib/reports/types';
import { Sheet } from './panel/sheet';
import { usePlusLocked } from './plus/plus-context';

const FORMATS = [
  {
    format: 'pdf',
    icon: FileText,
    label: 'PDF',
    help: 'Para leer, imprimir o enviar.',
  },
  {
    format: 'xlsx',
    icon: FileSpreadsheet,
    label: 'Excel',
    help: 'Con montos y fechas listos para sumar y filtrar.',
  },
] as const satisfies readonly {
  format: ReportFormat;
  icon: typeof FileText;
  label: string;
  help: string;
}[];

/** Exporta lo que se ve en la pantalla, con los mismos filtros y el mismo orden. */
export function ExportButton({
  report,
}: {
  /** El reporte, o cómo armarlo en el momento con lo que esté elegido. */
  report: Report | (() => Report);
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ReportFormat | null>(null);
  const [failed, setFailed] = useState(false);
  /** Archivo listo en un celular: ahí se elige entre enviarlo y guardarlo. */
  const [ready, setReady] = useState<File | null>(null);
  const locked = usePlusLocked();

  const start = () => {
    setReady(null);
    setFailed(false);
    setOpen(true);
  };

  const create = async (format: ReportFormat) => {
    setBusy(format);
    setFailed(false);
    try {
      const file = await createReportFile(typeof report === 'function' ? report() : report, format);
      if (canShareFile(file)) setReady(file);
      else {
        downloadFile(file);
        setOpen(false);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  const share = async (file: File) => {
    try {
      await navigator.share({ files: [file], title: file.name });
      setOpen(false);
    } catch (error) {
      // Cerrar el menú del celular sin elegir nada no es una falla.
      if ((error as Error).name !== 'AbortError') downloadFile(file);
    }
  };

  if (locked) {
    return (
      <Button asChild variant="outline" className="h-10 w-10 shrink-0 p-0 sm:w-auto sm:px-4">
        <Link href="/app/plan" aria-label="Exportar a PDF o Excel: parte del plan Plus">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:ml-2 sm:inline">Exportar</span>
        </Link>
      </Button>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={start}
        aria-label="Exportar a PDF o Excel"
        className="h-10 w-10 shrink-0 p-0 sm:w-auto sm:px-4"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:ml-2 sm:inline">Exportar</span>
      </Button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={ready ? 'Tu archivo está listo' : 'Exportar'}
      >
        {ready ? (
          <div className="space-y-3">
            <p className="break-all text-sm text-muted-foreground">{ready.name}</p>
            <Button type="button" className="h-12 w-full" onClick={() => share(ready)}>
              <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Enviar o compartir
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full"
              onClick={() => {
                downloadFile(ready);
                setOpen(false);
              }}
            >
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Guardar en el dispositivo
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Sale lo que ves ahora, con los mismos filtros.
            </p>
            {FORMATS.map(({ format, icon: Icon, label, help }) => (
              <button
                key={format}
                type="button"
                disabled={busy !== null}
                onClick={() => create(format)}
                className="flex min-h-16 w-full items-center gap-4 rounded-xl border border-border px-4 py-3 text-left transition-colors hover:bg-muted active:scale-[0.99] disabled:opacity-60"
              >
                {busy === format ? (
                  <Loader2
                    className="h-6 w-6 shrink-0 animate-spin text-primary"
                    aria-hidden="true"
                  />
                ) : (
                  <Icon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
                )}
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {busy === format ? 'Creando el archivo…' : help}
                  </span>
                </span>
              </button>
            ))}
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {failed ? (
                <span className="text-ff-red">
                  No se pudo crear el archivo. Revisa tu conexión e inténtalo de nuevo.
                </span>
              ) : (
                'El archivo se crea en tu dispositivo.'
              )}
            </p>
          </div>
        )}
      </Sheet>
    </>
  );
}
