import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

function localFirebaseApiPlugin(): Plugin {
  return {
    name: 'local-firebase-api-middleware',
    async configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '')
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k] && v) {
          process.env[k] = v
        }
      }
      try {
        const middlewarePath = path.resolve(process.cwd(), 'functions/devMiddleware.mjs')
        const mod = (await import(pathToFileURL(middlewarePath).href)) as {
          createLocalDevApiMiddleware?: () => (req: unknown, res: unknown, next: () => void) => void
        }
        if (typeof mod.createLocalDevApiMiddleware === 'function') {
          const apiMiddleware = mod.createLocalDevApiMiddleware()
          server.middlewares.use('/api', apiMiddleware as never)
        }
      } catch (err) {
        server.config.logger.warn(
          `Local /api dev middleware inactive (run "npm --prefix functions run build"): ${
            err instanceof Error ? err.message : String(err)
          }`
        )
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localFirebaseApiPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'firebase-vendor',
              test: /node_modules[\\/]firebase/,
              priority: 20,
            },
            {
              name: 'charts-vendor',
              test: /node_modules[\\/](recharts|d3-)/,
              priority: 15,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|react-router|framer-motion)/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 3000,
    host: true,
  },
})
