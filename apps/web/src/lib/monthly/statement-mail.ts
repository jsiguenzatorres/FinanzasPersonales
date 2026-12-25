import { periodLongLabel } from '@flowfinance/shared/utils';
import type { Statement } from '@/lib/statements/statement';
import { escapeHtml, mailLayout, money, sanitizeForSubject } from './mail';

/** El correo que acompaña al estado de cuenta: el resumen a la vista y el detalle en el PDF. */
export function statementMail(
  statement: Statement,
  lender: string,
  unsubscribeUrl: string,
): { subject: string; html: string } {
  const month = periodLongLabel(`${statement.cut.slice(0, 7)}-01`, 'month').toLowerCase();
  const name = lender.trim() || 'Un contacto';
  const several = statement.currencies.length > 1;
  const rows = statement.currencies.flatMap((own) => {
    const label = (text: string) => (several ? `${text} (${own.currency})` : text);
    return [
      { label: label('Saldo al empezar el mes'), value: money(own.month.opening, own.currency) },
      { label: label('Préstamos y compras del mes'), value: money(own.month.lent, own.currency) },
      { label: label('Abonos del mes'), value: money(own.month.paid, own.currency) },
      { label: label('Saldo pendiente'), value: money(own.pending, own.currency), strong: true },
    ];
  });
  const settled = statement.currencies.every((own) => own.pending === 0);

  return {
    subject: `Tu estado de cuenta de ${month} con ${sanitizeForSubject(name)}`,
    html: mailLayout({
      greeting: `Hola ${statement.person}:`,
      intro: `Este es el resumen de ${month} de lo que tienes pendiente con ${name}.`,
      rows,
      closing: settled
        ? '¡Ya no debes nada! En el PDF adjunto está el detalle de tus pagos. Gracias.'
        : `En el PDF adjunto está el detalle: de dónde salió cada préstamo, su categoría, tus pagos y lo que sigue. Si algo no cuadra, escríbele a ${name}.`,
      footer: `Este estado de cuenta lo envía <strong>${escapeHtml(name)}</strong> con NovaCashtera, una vez al mes. Si no conoces a esta persona o no quieres recibirlo, <a href="${escapeHtml(unsubscribeUrl)}">deja de recibirlo aquí</a>.`,
    }),
  };
}
