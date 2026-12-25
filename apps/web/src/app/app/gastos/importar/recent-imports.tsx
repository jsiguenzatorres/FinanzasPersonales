'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@flowfinance/ui';
import { undoImportAction } from '@/lib/import/actions';

export interface RecentImport {
  reference: string;
  createdAt: string;
  count: number;
}

export function UndoImport({ reference, onUndone }: { reference: string; onUndone?: () => void }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();

  const undo = () =>
    startTransition(async () => {
      const result = await undoImportAction(reference).catch(() => ({
        ok: false as const,
        error: 'No se pudo deshacer. Revisa tu conexión.',
      }));
      setAsking(false);
      if (result.ok) {
        toast.success('Importación deshecha.');
        onUndone?.();
      } else toast.error(result.error);
      router.refresh();
    });

  if (!asking) {
    return (
      <Button type="button" variant="outline" className="h-11" onClick={() => setAsking(true)}>
        Deshacer
      </Button>
    );
  }
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant="ghost"
        className="h-11"
        disabled={pending}
        onClick={() => setAsking(false)}
      >
        No
      </Button>
      <Button type="button" className="h-11" disabled={pending} onClick={undo}>
        {pending ? 'Quitando…' : 'Sí, quitarlos'}
      </Button>
    </div>
  );
}

export function RecentImports({ imports }: { imports: RecentImport[] }) {
  if (imports.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg">Importaciones recientes</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {imports.map(({ reference, createdAt, count }) => (
          <li key={reference} className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="font-medium">{count === 1 ? '1 movimiento' : `${count} movimientos`}</p>
              <p className="text-sm text-muted-foreground">
                {new Date(createdAt).toLocaleString('es-SV', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'America/El_Salvador',
                })}
              </p>
            </div>
            <UndoImport reference={reference} />
          </li>
        ))}
      </ul>
    </section>
  );
}
