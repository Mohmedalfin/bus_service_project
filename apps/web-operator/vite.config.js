import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: semua /api diteruskan ke API Gateway sehingga browser memakai origin yang sama
// (tanpa CORS). Frontend tidak pernah memanggil service internal.
const GATEWAY_ORIGIN = 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
    proxy: { '/api': { target: GATEWAY_ORIGIN, changeOrigin: false } }
  },
  build: { sourcemap: false },
  test: {
    environment: 'jsdom',
    setupFiles: ['@travel-booking/ui/testing/setup'],
    include: ['src/**/*.spec.{js,jsx}']
  }
});
