import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* dev server: http://localhost:5174, /api is proxied to the Express API on 5050.
   publicDir -> ../images : every file there is served at "/" (e.g. /logo.jpg)
   and copied into dist on build.
   On Vercel, /api/* is served by the serverless function (see ../vercel.json). */
export default defineConfig({
  plugins: [react()],
  publicDir: '../images',
  server: {
    port: 5174,
    proxy: { '/api': 'http://localhost:5050' },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: { xlsx: ['xlsx'], react: ['react', 'react-dom'] },
      },
    },
  },
});
