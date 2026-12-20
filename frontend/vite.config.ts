import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const isPreviewPort = process.argv.some((arg) => arg === '--port=3000' || arg === '3000');
  return {
    plugins: [react(), tailwindcss()],
    cacheDir: isPreviewPort ? 'node_modules/.vite-preview' : 'node_modules/.vite',
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      port: 5713,
      strictPort: true,
      host: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
