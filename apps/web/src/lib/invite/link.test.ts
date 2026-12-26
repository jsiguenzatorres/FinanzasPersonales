import { describe, expect, it } from 'vitest';
import { inviteUrl } from './link';

describe('enlace para invitar', () => {
  it('es la portada, sin barra al final', () => {
    expect(inviteUrl('https://app.ejemplo.com/')).toBe('https://app.ejemplo.com');
    expect(inviteUrl('https://app.ejemplo.com')).toBe('https://app.ejemplo.com');
  });
});
