/** El mismo texto aunque cambien mayúsculas, tildes o espacios. */
export function normalizeText(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clave corta de un nombre (comercio o persona). Es un resumen numérico (cyrb53) y no el nombre, porque los filtros
 * viajan en la dirección de la página y ahí no debe quedar dónde compra el usuario ni a quién le presta.
 */
export function textKey(prefix: string, name: string): string {
  const text = normalizeText(name);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${prefix}${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}
