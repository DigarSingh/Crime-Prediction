import { defineConfig, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const offlineShell = {
  name: 'offline-shell',
  apply: 'build',
  writeBundle(options, bundle) {
    const assets = Object.keys(bundle).filter(name => /^assets\/.*\.(js|css)$/.test(name));
    const worker = readFileSync('public/sw.js', 'utf8');
    const version = createHash('sha256').update(worker + assets.join()).digest('hex').slice(0, 12);
    writeFileSync(join(options.dir, 'sw.js'), worker.replace('REVISION', version)
      .replace('/* BUILD_ASSETS */', ', ' + assets.map(name => JSON.stringify(name)).join(', ')));
  },
};

// Pages serves literal paths. Route entry points preserve query parameters
// and let the browser keep private journey tokens in the URL fragment.
const pagesRoutes = {
  name: 'pages-routes',
  apply: (_, env) => env.command === 'build' && env.mode === 'pages',
  writeBundle({ dir }) {
    const routes = ['predict', 'heatmap', 'safe-route', 'journey', 'emergency', 'contacts', 'account', 'privacy', 'delete-account', 'analytics', 'ncrb', 'admin', 'about'];
    for (const route of routes) {
      mkdirSync(join(dir, route), { recursive: true });
      copyFileSync(join(dir, 'index.html'), join(dir, route, 'index.html'));
    }
  },
};

// Allow JSX inside existing .js files so git history and imports stay clean.
const jsxInJsPlugin = {
  name: 'treat-js-files-as-jsx',
  async transform(code, id) {
    if (!id.match(/\/src\/.*\.js$/)) return null;
    return transformWithEsbuild(code, id, {
      loader: 'jsx',
      jsx: 'automatic',
    });
  },
};

export default defineConfig({
  plugins: [jsxInJsPlugin, react(), offlineShell, pagesRoutes],
  optimizeDeps: {
    esbuildOptions: {
      loader: {
        '.js': 'jsx',
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['chart.js', 'react-chartjs-2'],
          maps: ['leaflet', 'react-leaflet'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/setupTests.js',
    include: ['src/__tests__/**/*.test.{js,jsx}'],
  },
});
