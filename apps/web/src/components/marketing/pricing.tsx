'use client';

import Link from 'next/link';
import { PLANS } from '@flowfinance/shared/config';
import { Button, cn } from '@flowfinance/ui';
import { PLUS_MODULES } from '@/lib/plans/features';
import { Reveal, RevealGroup, RevealItem } from './reveal';

const CARDS = [
  {
    name: PLANS.free.displayName,
    price: '$0',
    period: '',
    description: 'Lleva tus cuentas sin pagar',
    features: [
      'Cuentas, gastos, tarjetas, deudas, metas y presupuesto sin límite',
      'Préstamos familiares, con portal y recordatorios',
      'Calculadora de ISSS, AFP y renta',
      `${PLANS.free.limits.finnMessagesPerMonth} mensajes a MiCartera al mes`,
      `${PLANS.free.limits.receiptsPerMonth} recibos leídos con foto al mes`,
      `${PLANS.free.limits.itinerariesPerMonth} itinerario de viaje al mes`,
      `${PLANS.free.limits.assistsPerMonth} ayudas con IA al mes (sugerencias y notas de voz)`,
      `${PLANS.free.limits.attachments.maxCount} archivos adjuntos`,
    ],
    action: 'Crear cuenta gratis',
    featured: false,
  },
  {
    name: PLANS.plus.displayName,
    price: `$${PLANS.plus.priceMonthlyUsd}`,
    period: '/mes',
    description: `o $${PLANS.plus.priceAnnualUsd} al año · IVA incluido`,
    features: [
      'Todo lo de Gratis',
      `${PLANS.plus.limits.finnMessagesPerMonth} mensajes a MiCartera al mes`,
      `${PLANS.plus.limits.receiptsPerMonth} recibos con foto y ${PLANS.plus.limits.itinerariesPerMonth} itinerarios al mes`,
      `${PLANS.plus.limits.assistsPerMonth} ayudas con IA al mes`,
      `${PLANS.plus.limits.attachments.maxCount.toLocaleString('en-US')} archivos adjuntos`,
      ...PLUS_MODULES,
    ],
    action: 'Empezar gratis',
    featured: true,
  },
];

export function Pricing() {
  return (
    <section id="precios" className="relative bg-landing-paper py-28">
      <div className="mx-auto max-w-6xl px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-landing-terracotta">// Precios</p>
          <h2 className="mt-4 font-display text-4xl tracking-tight text-landing-ink sm:text-5xl">
            Empieza gratis, crece cuando lo necesites
          </h2>
          <p className="mt-4 text-lg text-landing-ink-soft">Hoy estamos en acceso anticipado: no se cobra nada y todas las funciones están abiertas.</p>
        </Reveal>

        <RevealGroup className="mx-auto mt-16 grid max-w-3xl gap-5 sm:grid-cols-2" stagger={0.07}>
          {CARDS.map((plan) => (
            <RevealItem key={plan.name}>
              <div
                className={cn(
                  'flex h-full flex-col rounded-2xl border p-6',
                  plan.featured
                    ? 'border-landing-terracotta/40 bg-gradient-to-b from-landing-terracotta/[0.08] to-transparent'
                    : 'border-landing-ink/10 bg-landing-cream',
                )}
              >
                {plan.featured && (
                  <span className="mb-4 inline-flex w-fit items-center rounded-full bg-landing-terracotta/15 px-3 py-1 font-mono text-[11px] text-landing-terracotta">
                    Próximamente
                  </span>
                )}
                <p className="font-display text-lg text-landing-ink">{plan.name}</p>
                <p className="mt-1 text-xs text-landing-ink-soft">{plan.description}</p>
                <p className="mt-5 font-mono text-3xl text-landing-ink">
                  {plan.price}
                  <span className="text-base text-landing-ink-soft">{plan.period}</span>
                </p>

                <ul className="mt-6 flex-1 space-y-2.5">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-landing-ink-soft">
                      <span className="mt-1 h-1 w-1 flex-shrink-0 rounded-full bg-landing-terracotta" />
                      {f}
                    </li>
                  ))}
                </ul>

                <Button
                  asChild
                  className={cn(
                    'mt-6 rounded-full',
                    plan.featured
                      ? 'bg-landing-terracotta text-landing-cream hover:bg-landing-terracotta-deep'
                      : 'border border-landing-ink/20 bg-transparent text-landing-ink hover:bg-landing-ink/5',
                  )}
                >
                  <Link href="/signup">{plan.action}</Link>
                </Button>
              </div>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>
    </section>
  );
}
