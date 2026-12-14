import { fileURLToPath } from 'node:url'
import { createServer, loadEnv } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))

export function clientKey() {
  return loadEnv('development', root, 'VITE_').VITE_CLERK_PUBLISHABLE_KEY
}

export async function startClient() {
  const vite = await createServer({
    root,
    logLevel: 'warn',
    clearScreen: false,
  })
  await vite.listen()
  return vite.resolvedUrls?.local[0] || vite.resolvedUrls?.network[0] || 'http://localhost:3000/'
}
