/** Dónde se recuerda, en este aparato, que los montos van ocultos. */
export const HIDE_AMOUNTS_KEY = 'nc-hide-amounts';

/** La clase de `<html>` que difumina los montos (ver `globals.css`). */
export const HIDE_CLASS = 'hide-amounts';

/** Ya se revisó la pantalla: hasta entonces se difumina todo el contenido, para que no se vea nada de paso. */
export const MARKED_CLASS = 'amounts-marked';

/** Cómo escribe la app un monto en es-SV: «$1,234.50», «-EUR 12.00», «0.5 BTC». */
const CODES =
  'USD|MXN|EUR|GBP|GTQ|HNL|NIO|CRC|PAB|COP|ARS|BRL|CLP|PEN|DOP|BOB|UYU|PYG|CAD|CHF|JPY|BTC';
const AMOUNT = new RegExp(`(?:[$€£₡₿]|\\b(?:${CODES}))\\s*-?\\d|\\d\\s*(?:[€₿]|(?:${CODES})\\b)`);

export function hasAmount(text: string): boolean {
  return AMOUNT.test(text);
}

/** Se ejecuta antes de pintar la página: sin esto los montos se verían un instante al cargar. */
export const HIDE_AMOUNTS_SCRIPT = `try{if(localStorage.getItem('${HIDE_AMOUNTS_KEY}')==='1')document.documentElement.classList.add('${HIDE_CLASS}')}catch(e){}`;
