import assert from "node:assert/strict"
import { after, test } from "node:test"
import { mkdtempSync, readFileSync, writeFileSync, statSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const HOME = mkdtempSync(join(tmpdir(), "purge-storage-test-"))
process.env.MAGPIE_CLI_PURGE_HOME = HOME
const { MAX_PERSONA_BYTES, externalize, putPersona, storedPersona, storageDir, serviceToken } = await import("../lib/storage.mjs")
const { personaOf } = await import("../lib/groups.mjs")
const { rewrite } = await import("../lib/purge.mjs")
after(() => rmSync(HOME, { recursive: true, force: true }))

test("large Chinese personas are externalized losslessly into compact options", () => {
  const body = "中文人设与规则\n".repeat(50000)
  const original = { persona: "big", library: { personas: { big: { name: "大人设", body } } }, routeScope: { mode: "selected", models: ["group/x"] } }
  const compact = externalize(original)
  assert.ok(Buffer.byteLength(JSON.stringify(original)) > 1024 * 1024)
  assert.ok(Buffer.byteLength(JSON.stringify(compact)) < 1024)
  assert.equal(original.library.personas.big.body, body)
  assert.equal(compact.library.personas.big.body, undefined)
  assert.equal(personaOf(compact), body.trim())
  assert.deepEqual(compact.routeScope, original.routeScope)
  assert.deepEqual(externalize(compact), compact)
})

test("8 MiB limit measures UTF-8 bytes, content files verify their digest", () => {
  const exact = "a".repeat(MAX_PERSONA_BYTES)
  const ref = putPersona(exact)
  assert.equal(ref.bytes, MAX_PERSONA_BYTES)
  assert.equal(storedPersona(ref.bodyRef).length, MAX_PERSONA_BYTES)
  assert.throws(() => putPersona(exact + "a"), /8 MiB/)
  assert.throws(() => putPersona("中".repeat(Math.ceil(MAX_PERSONA_BYTES / 3))), /8 MiB/)
  for (const ref of ["../private", "A".repeat(64), "x"]) assert.throws(() => storedPersona(ref), /Invalid/)
  const tampered = putPersona("original persona")
  writeFileSync(join(storageDir(), tampered.bodyRef + ".txt"), "changed persona")
  assert.throws(() => storedPersona(tampered.bodyRef), /checksum/)
})

test("disk persona is used by the actual rewrite and missing files fail without editing", () => {
  const ref = putPersona("New persona " + "z".repeat(300000))
  const options = { enabled: true, mode: "append", persona: "large", library: { personas: { large: ref } }, minTools: 0, skipNoQuery: false, skipNoEnv: false }
  const body = { messages: [{ role: "system", content: "host" }] }
  assert.equal(rewrite(body, "chat", options, { agent: "dsh" }).act, true)
  assert.ok(body.messages[0].content.startsWith("New persona "))
  const untouched = { messages: [{ role: "system", content: "host" }] }
  options.library.personas.large.bodyRef = "0".repeat(64)
  assert.throws(() => rewrite(untouched, "chat", options, { agent: "dsh" }))
  assert.equal(untouched.messages[0].content, "host")
})

test("upload token survives plugin host restarts and is private on disk", () => {
  const token = serviceToken()
  assert.match(token, /^[a-f0-9]{64}$/)
  assert.equal(serviceToken(), token)
  assert.equal(readFileSync(join(storageDir(), ".service-token"), "utf8"), token)
  if (process.platform !== "win32") assert.equal(statSync(join(storageDir(), ".service-token")).mode & 0o777, 0o600)
})
