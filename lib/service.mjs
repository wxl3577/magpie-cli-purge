import { createServer } from "node:http"
import { randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { join } from "node:path"
import { MAX_PERSONA_BYTES, putPersona, serviceToken, STORAGE_PORT } from "./storage.mjs"

const PAGE = fileURLToPath(new URL("../page/", import.meta.url))
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"

export async function startService(port = STORAGE_PORT) {
  const token = serviceToken()
  const uploads = new Map()
  const json = (res, code, value) => {
    res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "null", "Vary": "Origin" })
    res.end(JSON.stringify(value))
  }
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Content-Security-Policy", POLICY)
    const host = req.headers.host || ""
    if (!/^127\.0\.0\.1:\d+$/.test(host)) { res.writeHead(403); res.end(); return }
    const path = new URL(req.url, "http://" + host).pathname
    if (path.startsWith("/api/")) {
      if (req.headers.origin && req.headers.origin !== "null") { res.writeHead(403); res.end(); return }
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "Access-Control-Allow-Origin": "null", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Purge-Token", "Vary": "Origin" }); res.end(); return
      }
      if (req.method !== "POST" || req.headers["x-purge-token"] !== token) { json(res, 403, { error: "Invalid upload token; refresh the page" }); return }
      try {
        let count = 0
        const parts = []
        for await (const part of req) {
          count += part.length
          if (count > 200 * 1024) throw new Error("Upload chunk too large")
          parts.push(part)
        }
        const body = JSON.parse(Buffer.concat(parts).toString("utf8"))
        const now = Date.now()
        for (const [id, upload] of uploads) if (now - upload.at > 10 * 60 * 1000) uploads.delete(id)
        if (path === "/api/uploads") {
          if (!Number.isSafeInteger(body.bytes) || body.bytes < 1 || body.bytes > MAX_PERSONA_BYTES) throw new Error("Persona exceeds 8 MiB")
          if (uploads.size >= 4) throw new Error("Too many uploads; retry later")
          const id = randomBytes(16).toString("hex")
          uploads.set(id, { at: now, bytes: body.bytes, size: 0, parts: [], next: 0 })
          json(res, 200, { id }); return
        }
        const match = /^\/api\/uploads\/([a-f0-9]{32})(\/finish)?$/.exec(path)
        const upload = match && uploads.get(match[1])
        if (!upload) throw new Error("Upload expired; retry saving")
        if (match[2]) {
          if (upload.size !== upload.bytes) throw new Error("Incomplete upload")
          const bytes = Buffer.concat(upload.parts)
          const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
          const saved = putPersona(text)
          uploads.delete(match[1])
          json(res, 200, saved); return
        }
        if (body.index !== upload.next || typeof body.data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)) throw new Error("Invalid upload chunk")
        const bytes = Buffer.from(body.data, "base64")
        if (bytes.length > 128 * 1024 || bytes.length < 1 || upload.size + bytes.length > upload.bytes) throw new Error("Invalid chunk size")
        upload.parts.push(bytes); upload.size += bytes.length; upload.next++; upload.at = now
        json(res, 200, { received: upload.size }); return
      } catch (error) { json(res, 400, { error: String(error.message) }); return }
    }
    if (req.method !== "GET") { res.writeHead(405); res.end(); return }
    const file = path === "/" ? "index.html" : path.slice(1)
    // Only published page assets, never the data directory or arbitrary paths.
    if (!/^(?:[a-z0-9-]+\.(?:js|css|html)|icons\/[a-z0-9._-]+\.svg)$/.test(file)) { res.writeHead(404); res.end(); return }
    try {
      let content = readFileSync(join(PAGE, file))
      const ext = file.split(".").pop()
      if (file === "index.html") {
        content = Buffer.from(content.toString().replace('<script src="_magpie/bridge.js"></script>', '<meta name="purge-token" content="' + token + '"><script src="service-bridge.js"></script><script src="storage.js"></script>'))
      }
      // HTML has no CORS header: a foreign opaque frame cannot fetch the token.
      res.writeHead(200, { "Content-Type": ({ html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", svg: "image/svg+xml" })[ext] })
      res.end(content)
    } catch { res.writeHead(404); res.end() }
  })
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve) })
  server.unref()
  return server
}
