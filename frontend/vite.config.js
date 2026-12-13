import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite 的 root 默认取 cwd 而非 config 所在目录，这里显式固定为 frontend/，
// 保证从项目根或 frontend 内调用 vite 行为一致
const root = path.dirname(fileURLToPath(import.meta.url));
const API = 'http://127.0.0.1:9210';

export default defineConfig({
  root,
  plugins: [react()],
  server: {
    port: 9212,
    open: false,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/sites': { target: API, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
