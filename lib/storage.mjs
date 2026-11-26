import { createHash, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"

export const MAX_PERSONA_BYTES = 8 * 1024 * 1024
export const STORAGE_PORT = 3479

export function storageDir() {
  const configured = process.env.MAGPIE_CLI_PURGE_HOME?.trim()
  const home = process.env.HOME?.trim()
  return join(configured && isAbsolute(configured) ? configured : join(home && isAbsolute(home) ? home : homedir(), ".magpie-cli-purge"), "personas")
}

export function putPersona(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Empty persona")
  const bytes = Buffer.from(text, "utf8")
  if (bytes.length > MAX_PERSONA_BYTES) throw new Error("Persona exceeds 8 MiB")
  const bodyRef = createHash("sha256").update(bytes).digest("hex")
  const dir = storageDir()
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, bodyRef + ".txt")
  if (!existsSync(file)) {
    const temp = join(dir, "." + randomBytes(16).toString("hex") + ".tmp")
    writeFileSync(temp, bytes, { mode: 0o600, flag: "wx" })
    renameSync(temp, file)
  }
  return { bodyRef, bytes: bytes.length }
}

export function serviceToken() {
  const dir = storageDir()
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, ".service-token")
  try { writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" }) }
  catch (error) { if (error.code !== "EEXIST") throw error }
  const token = readFileSync(file, "utf8")
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid persona service token file")
  return token
}

const cache = new Map()
export function storedPersona(ref) {
  if (typeof ref !== "string" || !/^[a-f0-9]{64}$/.test(ref)) throw new Error("Invalid persona reference")
  const file = join(storageDir(), ref + ".txt")
  const st = statSync(file)
  if (!st.isFile() || st.size > MAX_PERSONA_BYTES) throw new Error("Persona exceeds 8 MiB")
  const cached = cache.get(file)
  if (cached && cached.mtime === st.mtimeMs && cached.size === st.size) return cached.body
  const bytes = readFileSync(file)
  if (createHash("sha256").update(bytes).digest("hex") !== ref) throw new Error("Persona file checksum mismatch")
  const body = bytes.toString("utf8").trim()
  if (cache.size >= 4) cache.delete(cache.keys().next().value)
  cache.set(file, { mtime: st.mtimeMs, size: st.size, body })
  return body
}

// Returns a detached options object. Immutable content files are retained when
// a draft is discarded, so old configuration backups can still resolve them.
export function externalize(options) {
  const out = structuredClone(options)
  const personas = out?.library?.personas || {}
  for (const item of Object.values(personas)) {
    if (!item || typeof item !== "object") continue
    if (typeof item.body === "string") {
      Object.assign(item, putPersona(item.body))
      delete item.body
    }
  }
  return out
}
