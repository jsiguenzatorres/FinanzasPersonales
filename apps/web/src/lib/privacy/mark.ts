import { hasAmount } from './amounts';

/** Lo pone este archivo en cada elemento cuyo texto propio trae un monto. */
const AUTO = 'data-amount';
/** Zonas que se ven siempre (por ejemplo, precios de los planes o lo que se está por confirmar). */
const SHOW = '[data-show-amounts]';

/** El texto escrito directamente en el elemento, sin el de sus hijos: se difumina lo más pequeño posible. */
function ownText(el: Element): string {
  let text = '';
  for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
  return text;
}

function mark(el: Element) {
  // Un selector cerrado muestra la opción elegida; el texto de las opciones no se puede difuminar.
  const text = el instanceof HTMLSelectElement ? (el.selectedOptions[0]?.text ?? '') : ownText(el);
  const hide =
    el.tagName !== 'OPTION' && el.tagName !== 'SCRIPT' && hasAmount(text) && !el.closest(SHOW);
  if (hide !== el.hasAttribute(AUTO)) el.toggleAttribute(AUTO, hide);
}

function markTree(root: Element) {
  mark(root);
  root.querySelectorAll('*').forEach(mark);
}

/** Marca los montos de la página y sigue marcando lo que aparezca. Devuelve cómo dejar de hacerlo. */
export function watchAmounts(root: Element): () => void {
  markTree(root);
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') {
        if (m.target.parentElement) mark(m.target.parentElement);
        continue;
      }
      if (m.target instanceof Element) mark(m.target);
      m.addedNodes.forEach((node) => {
        if (node instanceof Element) markTree(node);
      });
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  // Cambiar la opción de un selector no muta la página.
  const onChange = (e: Event) => {
    if (e.target instanceof HTMLSelectElement) mark(e.target);
  };
  root.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    root.removeEventListener('change', onChange);
  };
}
