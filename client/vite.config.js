import { defineConfig, loadEnv } from 'vite'
import { validateBrowserEnv } from './browser-env.js'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  validateBrowserEnv(loadEnv(mode, process.cwd(), 'VITE_'))
  return {
    plugins: [react()],
    server: {
      host: true,
      port: 3000,
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
        // Proxy /uploads so media files served by Express are reachable in dev
        '/uploads': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
        '/sitemap.xml': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
        '/robots.txt': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
      },
    },
  }
})
