import { defineConfig } from 'vite';
import path from 'node:path';
import react from '@vitejs/plugin-react-swc';
import nodecg from './vite-plugin-nodecg.mts';
import { nodecgSchemas } from './vite-plugin-nodecg-schemas.mts';
import rollupEsbuild from 'rollup-plugin-esbuild';
import rollupExternals from 'rollup-plugin-node-externals';
import { BUNDLE_NAME } from './bundleName.mts';

export default defineConfig({
  server: {
    port: 9080,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  plugins: [
    react(),
    nodecg({
      bundleName: BUNDLE_NAME,
      graphics: './src/browser/graphics/*/index.tsx',
      dashboard: './src/browser/dashboard/*/index.tsx',
      extension: {
        input: './src/extension/index.ts',
        plugins: [rollupEsbuild(), rollupExternals()],
      },
      server: { port: 9080 },
    }),
    nodecgSchemas(),
  ]
});
