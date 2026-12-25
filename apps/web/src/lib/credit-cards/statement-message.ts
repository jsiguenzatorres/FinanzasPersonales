/** Lo que devuelve `save_card_statement`. */
export interface SavedStatement {
  interest_added: number;
  interest_known: number;
  fees_added: number;
  in_opening_balance: boolean;
}

const money = (n: number) => n.toFixed(2);

/** Qué pasó con los cobros del banco al guardar el estado de cuenta. */
export function savedMessage(saved: SavedStatement, interest: number): string {
  if (saved.in_opening_balance) {
    return 'Guardado. Ese corte es anterior a la tarjeta en la app: sus cobros ya estaban en el saldo con que la registraste.';
  }
  const added = [
    saved.interest_added > 0 ? `${money(saved.interest_added)} de intereses` : '',
    saved.fees_added > 0 ? `${money(saved.fees_added)} de comisiones` : '',
  ].filter(Boolean);
  const known =
    saved.interest_known > 0
      ? interest < saved.interest_known
        ? ` Ojo: tus compras a cuotas suman ${money(saved.interest_known)} de intereses en este corte, más de lo que cobró el banco. Revisa su tasa.`
        : ` ${money(saved.interest_known)} de intereses de compras a cuotas ya estaban.`
      : '';
  return (
    (added.length > 0 ? `Guardado. Se sumaron a tu deuda ${added.join(' y ')}.` : 'Guardado.') +
    known
  );
}
