import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
  define: {
    __DEV__: 'true',
  },
  test: {
    environment: 'node',
    include: [
      'utils/**/*.test.ts',
      'services/**/*.test.ts',
      'stores/**/*.test.ts',
    ],
  },
});
