import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AssistantMark } from './assistant-mark';

const render = (props: Parameters<typeof AssistantMark>[0]) =>
  renderToStaticMarkup(createElement(AssistantMark, props));

describe('AssistantMark', () => {
  it('es decorativo para los lectores de pantalla', () => {
    expect(render({})).toContain('aria-hidden="true"');
  });

  it('cada icono de la página usa sus propios degradados', () => {
    const page = renderToStaticMarkup(
      createElement('div', null, createElement(AssistantMark), createElement(AssistantMark)),
    );
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, used] of page.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(used);
  });

  it('en tamaños pequeños quita la órbita, y quieto no lleva animaciones', () => {
    expect(render({ size: 28 })).not.toContain('pathLength');
    expect(render({ size: 96 })).toContain('pathLength');
    expect(render({ size: 96, still: true })).not.toMatch(/<(g|ellipse|circle|path|rect) class=/);
  });
});
