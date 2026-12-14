import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import { validateBrowserEnv } from './browser-env.js'
import react from '@vitejs/plugin-react'

const root = fileURLToPath(new URL('.', import.meta.url))
const project = fileURLToPath(new URL('../', import.meta.url))

export default defineConfig(({ mode }) => {
  validateBrowserEnv(loadEnv(mode, root, 'VITE_'))
  // Also support starting the standalone Vite command from the client directory.
  const port = process.env.PORT || loadEnv(mode, project, 'PORT').PORT || '8000'
  const target = 'http://127.0.0.1:' + port
  const paths = ['/api', '/uploads', '/sitemap.xml', '/robots.txt']
  return {
    root,
    plugins: [react()],
    server: {
      host: process.env.DEV_HOST || true,
      port: 3000,
      strictPort: true,
      proxy: Object.fromEntries(paths.map((path) => [path, { target, changeOrigin: true }])),
    },
  }
})
