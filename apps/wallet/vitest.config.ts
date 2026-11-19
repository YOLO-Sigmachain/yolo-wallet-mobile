import { fileURLToPath } from 'url';
import { defineConfig } from 'vitest/config';

// Unit tests run in Node with the nodejs ergo-lib-wasm build. The browser
// plugins in vite.config.ts are not needed here.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: '@',
        replacement: fileURLToPath(new URL('./src', import.meta.url)),
      },
    ],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // @rosen-clients and @rosen-bridge packages ship ESM with extensionless imports that plain
    // Node cannot resolve; let vite transform them.
    server: { deps: { inline: [/@rosen-clients/, /@rosen-bridge/] } },
  },
});
