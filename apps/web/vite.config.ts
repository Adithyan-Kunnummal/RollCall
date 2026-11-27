import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env.PORT_WEB ?? 5173),
    proxy: { '/api': { target: `http://localhost:${process.env.PORT_API ?? 4000}`, changeOrigin: true } },
  },
});
