import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import en from './src/locales/en.json'
import km from './src/locales/km.json'

function startupCopy({ landing, errors }) {
  return { landing, errors: { boundary: errors.boundary } }
}

export default defineConfig({
  // Embed only public landing copy. Full catalogs remain dynamic imports.
  define: { __STARTUP_COPY__: JSON.stringify({ en: startupCopy(en), km: startupCopy(km) }) },
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    // Always use the single React copy in frontend/node_modules. A second copy
    // (e.g. from an accidental `npm install` in the repository root) crashes
    // the app with "Cannot read properties of null (reading 'useState')".
    dedupe: ['react', 'react-dom'],
  },
  server: {
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5001',
        changeOrigin: true
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        // Split heavy / stable vendor libraries into separate long-lived
        // cacheable chunks, so app-code changes don't invalidate the whole
        // bundle for returning visitors. Order matters: scoped packages
        // (e.g. @radix-ui/react-*) must be matched before generic substrings.
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return undefined
          // Shared micro-utilities used by BOTH the entry and heavy vendor
          // libs. Pin them to the eager react chunk — otherwise Rollup may
          // hoist them into a heavy chunk (e.g. clsx into vendor-charts),
          // forcing the entry to statically import it upfront.
          if (id.includes('clsx') || id.includes('tailwind-merge') || id.includes('class-variance-authority')) return 'vendor-react'
          // Tiny store helpers shared by @base-ui (eager) and recharts (lazy).
          // Left alone, Rollup puts them in vendor-charts and every page
          // preloads the whole 450 KB charts chunk just for them.
          if (id.includes('use-sync-external-store') || id.includes('/reselect/')) return 'vendor-ui'
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor') || id.includes('internmap')) return 'vendor-charts'
          if (id.includes('@xyflow')) return 'vendor-flow'
          if (id.includes('@radix-ui') || id.includes('@base-ui') || id.includes('cmdk')) return 'vendor-ui'
          if (/\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor-react'
          return undefined
        },
      },
    },
  },
})
