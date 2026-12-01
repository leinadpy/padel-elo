import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC en vez de esbuild: la inyección de dependencias de Nest necesita emitDecoratorMetadata.
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        target: 'es2022',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    globalSetup: './test/global-setup.ts',
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
