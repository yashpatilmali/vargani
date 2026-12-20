// Production build: bundles our own code and @vargani/shared into dist/,
// and leaves npm dependencies as normal imports from node_modules.
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/worker.ts', 'src/seed/run.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: true,
  noExternal: ['@vargani/shared'],
});
