/** Una ruta de esta misma app, o `fallback`. Evita que un enlace armado por otro mande a un sitio ajeno. */
export function safePath(path: string | null | undefined, fallback = '/app'): string {
  return path && /^\/(?![/\\])[^\s\\]*$/.test(path) ? path : fallback;
}
