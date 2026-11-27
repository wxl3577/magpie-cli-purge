import { setTimeout as delay } from "node:timers/promises"
import { startService } from "./service.mjs"

const services = new Map()

// Magpie may keep a retired host alive while its gateway responses drain.
// Register hooks immediately; acquire the page port after that host exits.
// Waiting in the factory would hit Magpie's plugin-load timeout and disable
// the gateway hook as well as the page.
export function ensureService(port) {
  if (services.has(port)) return services.get(port)
  const abort = new AbortController()
  let server
  const task = {
    ready: null,
    async close() {
      abort.abort()
      await task.ready.catch(() => {})
      if (server?.listening) await new Promise((resolve) => server.close(resolve))
      if (services.get(port) === task) services.delete(port)
    },
  }
  services.set(port, task)
  task.ready = (async () => {
    let warned = false
    while (!abort.signal.aborted) {
      try {
        server = await startService(port)
        return server
      } catch (error) {
        if (error.code !== "EADDRINUSE") throw error
        if (!warned) {
          console.warn("[cli-purge] Page port is occupied; waiting for the previous host to release it.")
          warned = true
        }
        await delay(250, undefined, { signal: abort.signal })
      }
    }
  })()
  // Handle background rejection even when the caller only needs hook loading.
  task.ready.catch((error) => {
    if (!abort.signal.aborted) console.error("[cli-purge] Page service failed:", error.message)
    if (services.get(port) === task) services.delete(port)
  })
  return task
}
