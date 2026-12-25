'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AssistantMark } from './assistant-mark';
import { useAssistantLook } from './look-context';
import styles from './assistant-fab.module.css';

/** El acceso a MiCartera que acompaña todas las pantallas, menos la del propio asistente. */
export function AssistantFab() {
  const look = useAssistantLook();
  if (usePathname().startsWith('/app/finn')) return null;

  return (
    <Link
      href="/app/finn"
      aria-label="Preguntarle a MiCartera"
      title="Preguntarle a MiCartera"
      className={`${styles.fab} ${styles[look]} fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 rounded-full lg:bottom-6 lg:right-6`}
    >
      <span className={styles.ring} aria-hidden="true" />
      <span className={styles.ring} aria-hidden="true" />
      <span className={styles.body}>
        <AssistantMark size={60} />
      </span>
    </Link>
  );
}
