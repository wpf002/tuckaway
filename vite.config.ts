import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// SINGLE=1 inlines all JS and CSS into one index.html (for sharing as one file).
export default defineConfig({
  plugins: process.env.SINGLE ? [viteSingleFile()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  preview: { allowedHosts: true },
});
