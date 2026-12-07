import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const proxyTarget = (env.VITE_API_URL || 'http://localhost:5000')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');

  return {
    plugins: [react()],
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: proxyTarget || 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
  };
});
