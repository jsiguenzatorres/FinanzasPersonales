import { captchaSiteKey } from '@/lib/captcha/config';
import { TurnstileWidget } from './turnstile-widget';

/** La casilla «no soy un robot», o nada mientras el CAPTCHA esté apagado. La página debe ser dinámica. */
export function CaptchaField() {
  const siteKey = captchaSiteKey();
  return siteKey ? <TurnstileWidget siteKey={siteKey} /> : null;
}
