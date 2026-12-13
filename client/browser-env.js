// Vite exposes VITE_* values to the browser. Reject accidental private configuration before bundling.
export function validateBrowserEnv(env) {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_')) continue
    if (
      /SECRET|PRIVATE_KEY|MONGO(DB)?_URI|DATABASE_URL|ACCESS_TOKEN/.test(name) ||
      /^(?:sk_(?:test|live)_|mongodb(?:\+srv)?:\/\/)/i.test(value.trim())
    ) {
      throw new Error('Remove private credentials from the client environment. Configure them on the server.')
    }
  }
  const key = env.VITE_CLERK_PUBLISHABLE_KEY
  if (key && !/^pk_(test|live)_/.test(key)) {
    throw new Error('VITE_CLERK_PUBLISHABLE_KEY must contain the Clerk publishable key.')
  }
}
