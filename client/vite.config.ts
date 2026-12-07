import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function breathewisePwaPlugin(): Plugin {
  return {
    name: 'breathewise-pwa-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((fileName) => /\.(js|css|svg|png|ico|woff2?)$/i.test(fileName) && !fileName.endsWith('.map'))
        .map((fileName) => (fileName.startsWith('/') ? fileName : `/${fileName}`))
        .sort();

      // Deterministic FNV-1a 32-bit hash so sw.js rotates its shell cache on every build
      let hash = 0x811c9dc5;
      const joined = assets.join('|');
      for (let i = 0; i < joined.length; i++) {
        hash ^= joined.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
      }
      const version = `v1-${(hash >>> 0).toString(36)}`;

      const source = `self.__BW_BUILD_MANIFEST__ = ${JSON.stringify({ version, assets })};\n`;
      this.emitFile({
        type: 'asset',
        fileName: 'sw-manifest.js',
        source,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const proxyTarget = (env.VITE_API_URL || 'http://localhost:5000')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');

  return {
    plugins: [react(), breathewisePwaPlugin()],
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
