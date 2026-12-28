import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Workspace packages resolve to their TypeScript sources (export condition `source`, as in the runner),
// so a fresh checkout does not need packages built to dist before admin tests and builds.
export default defineConfig({
  base: '/admin/',
  resolve: { conditions: ['source', 'module', 'browser', 'development|production'] },
  build: {
    assetsInlineLimit: 0,
    modulePreload: {
      // WebKit can reuse a failed modulepreload after a reload, blocking retries.
      // Keep initial HTML preloads. Vite still loads the CSS for dynamic imports.
      resolveDependencies: (_, deps, { hostType }) => (hostType === 'html' ? deps : []),
    },
  },
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    // The first test of a file also loads its panel: on a busy machine that took more than the default five seconds,
    // and a test that is cut off goes on in the background and takes the rest of its file along.
    testTimeout: 20_000,
  },
});
