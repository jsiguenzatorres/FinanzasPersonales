import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  // Next compila el JSX con el runtime automático (tsconfig "jsx": "preserve"); sin esto, Vitest exigiría
  // `import React` en cada componente que una prueba renderice.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
