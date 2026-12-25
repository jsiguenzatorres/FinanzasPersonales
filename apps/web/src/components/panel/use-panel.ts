'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { comparisonRanges } from '@flowfinance/shared/utils';
import { loadPanelDataAction } from '@/lib/dashboard/panel/actions';
import { mergePanelData, type PanelData } from '@/lib/dashboard/panel/facts';
import {
  effectiveGrain,
  normalize,
  parseState,
  scopeFacts,
  serializeState,
  type PanelState,
} from '@/lib/dashboard/panel/state';

export interface PanelSource {
  initialData: PanelData;
  /** Desde qué fecha vienen cargados los movimientos; más atrás se piden al navegar. */
  loadedFrom: string;
  currency: string;
  today: string;
  initialQuery: string;
}

/**
 * Lo que comparten el panel del inicio y el resumen de gastos: lo elegido (que queda en la dirección de la página), los
 * movimientos y la carga de años anteriores al navegar hacia atrás.
 */
export function usePanel(
  { initialData, loadedFrom, currency, today, initialQuery }: PanelSource,
  /** Con qué se abre la pantalla si la dirección no dice otra cosa. */
  defaults?: PanelState,
  /** Parámetro de la página que hay que conservar en la dirección: `ver=resumen`. */
  keep?: string,
) {
  const [base] = useState(defaults);
  const [state, setState] = useState<PanelState>(() =>
    parseState(new URLSearchParams(initialQuery), today, base),
  );
  const [data, setData] = useState(initialData);
  const [from, setFrom] = useState(loadedFrom);
  const [failedFrom, setFailedFrom] = useState<string | null>(null);

  const update = (change: Partial<PanelState>) =>
    setState((current) => normalize({ ...current, ...change }));

  // La dirección guarda lo elegido: recargar, volver atrás desde un movimiento o compartir conserva la vista.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const query = [keep, serializeState(state, today, base).toString()].filter(Boolean).join('&');
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [state, today, base, keep]);

  const grain = effectiveGrain(state);
  const comparison = useMemo(() => comparisonRanges(state.period, today), [state.period, today]);

  // Si se navega más atrás de lo cargado (contando el período de comparación), se piden esos años completos.
  const neededFrom =
    comparison.previous.from < from ? `${comparison.previous.from.slice(0, 4)}-01-01` : null;
  const loading = neededFrom !== null && failedFrom !== neededFrom;
  useEffect(() => {
    if (!neededFrom || failedFrom === neededFrom) return;
    let cancelled = false;
    const to = new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    loadPanelDataAction(neededFrom, to)
      .catch(() => null)
      .then((older) => {
        if (cancelled) return;
        if (!older) {
          setFailedFrom(neededFrom);
          return;
        }
        setData((current) => mergePanelData(current, older));
        setFrom(neededFrom);
      });
    return () => {
      cancelled = true;
    };
  }, [neededFrom, failedFrom, from]);

  const money = useMemo(() => {
    const full = new Intl.NumberFormat('es-SV', { style: 'currency', currency });
    const whole = new Intl.NumberFormat('es-SV', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    });
    const compact = new Intl.NumberFormat('es-SV', {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    return {
      full: (n: number) => full.format(n),
      whole: (n: number) => whole.format(n),
      axis: (n: number) => (n >= 10_000 ? compact.format(n) : n.toLocaleString('es-SV')),
    };
  }, [currency]);

  const scoped = useMemo(() => scopeFacts(data.facts, state.scope), [data.facts, state.scope]);

  return {
    state,
    setState,
    update,
    data,
    /** Movimientos de quien se eligió ver, sin filtrar por fecha ni por variables. */
    scoped,
    grain,
    comparison,
    money,
    loading,
    /** No se pudieron leer las fechas que se están viendo. */
    incomplete: failedFrom !== null && failedFrom === neededFrom,
    retry: () => setFailedFrom(null),
  };
}
