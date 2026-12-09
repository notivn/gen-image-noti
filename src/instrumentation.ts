// Next.js instrumentation (runs once per server instance). Node runtime only.
// Keep the documented `=== "nodejs"` + dynamic import shape so the bundler drops it from Edge builds.
// Production: refuse to start on an unsafe configuration (http BETTER_AUTH_URL, short SETUP_TOKEN, weak secrets...).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV === "production") {
      const { webEnv } = await import("./server/env")
      webEnv()
    }
  }
}
