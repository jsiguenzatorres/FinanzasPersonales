import { createHash } from 'node:crypto';

/**
 * Rechaza contraseñas que ya aparecieron en filtraciones, consultando Have I Been Pwned (Supabase solo lo hace en su
 * plan Pro). La contraseña no sale del servidor: se envían los 5 primeros caracteres de su huella SHA-1 y la respuesta
 * trae todas las que empiezan así, para comparar aquí.
 */
export const LEAKED_PASSWORD = 'Esa contraseña aparece en filtraciones de otros sitios. Usa una distinta.';

export async function isLeakedPassword(password: string): Promise<boolean> {
  const hash = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      // El relleno hace que todas las respuestas pesen parecido; sus entradas vienen con 0 apariciones.
      headers: { 'Add-Padding': 'true' },
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rest = hash.slice(5);
    return (await response.text()).split('\n').some((line) => {
      const [suffix, times] = line.trim().split(':');
      return suffix === rest && Number(times) > 0;
    });
  } catch (error) {
    // Si el servicio no responde, no se le impide a nadie crear su cuenta.
    console.warn('No se pudo consultar Have I Been Pwned:', (error as Error).message);
    return false;
  }
}
