import assert from "node:assert/strict"
import { after, test } from "node:test"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { request } from "node:http"

const HOME = mkdtempSync(join(tmpdir(), "purge-service-test-"))
process.env.MAGPIE_CLI_PURGE_HOME = HOME
const { startService } = await import("../lib/service.mjs")
const { storedPersona, MAX_PERSONA_BYTES } = await import("../lib/storage.mjs")
const server = await startService(0)
const base = "http://127.0.0.1:" + server.address().port + "/"
const html = await fetch(base)
const token = /name="purge-token" content="([a-f0-9]+)"/.exec(await html.text())[1]
const post = (path, body, extra = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Purge-Token": token, Origin: "null", ...extra }, body: JSON.stringify(body) })
after(async () => { await new Promise((resolve) => server.close(resolve)); rmSync(HOME, { recursive: true, force: true }) })

test("service page protects the token, host, origin, methods and static paths", async () => {
  assert.equal(html.headers.get("access-control-allow-origin"), null)
  assert.match(html.headers.get("content-security-policy"), /frame-ancestors 'self'/)
  assert.equal((await post("api/uploads", { bytes: 5 }, { "X-Purge-Token": "wrong" })).status, 403)
  assert.equal((await post("api/uploads", { bytes: 5 }, { Origin: "https://example.com" })).status, 403)
  const badHost = await new Promise((resolve, reject) => {
    const req = request(base, { headers: { Host: "evil.example" } }, (res) => { res.resume(); resolve(res.statusCode) })
    req.on("error", reject); req.end()
  })
  assert.equal(badHost, 403)
  assert.equal((await fetch(base + "private.json")).status, 404)
  assert.equal((await fetch(base + "api/uploads")).status, 403)
  assert.equal((await post("api/uploads", { bytes: MAX_PERSONA_BYTES + 1 })).status, 400)
})

test("chunk upload rejects duplicates/incomplete data and commits valid UTF-8", async () => {
  const body = "中文内容\n".repeat(60000)
  const bytes = Buffer.from(body)
  const begin = await (await post("api/uploads", { bytes: bytes.length })).json()
  const path = "api/uploads/" + begin.id
  assert.equal((await post(path + "/finish", {})).status, 400)
  for (let offset = 0, index = 0; offset < bytes.length; offset += 128 * 1024, index++) {
    const payload = { index, data: bytes.subarray(offset, offset + 128 * 1024).toString("base64") }
    assert.equal((await post(path, payload)).status, 200)
    assert.equal((await post(path, payload)).status, 400)
  }
  const done = await post(path + "/finish", {})
  assert.equal(done.status, 200)
  const ref = await done.json()
  assert.equal(ref.bytes, bytes.length)
  assert.equal(storedPersona(ref.bodyRef), body.trim())
  assert.equal((await post(path + "/finish", {})).status, 400)
})

test("browser save adapter uploads large bodies and keeps each request below proxy limits", async () => {
  const body = "大文件人设，包含中文和换行。\n".repeat(50000)
  let saved
  let maxRequest = 0
  const magpie = { options: { set: async (options) => { saved = options; return options } } }
  const fakeFetch = async (url, options) => {
    maxRequest = Math.max(maxRequest, Buffer.byteLength(options.body))
    return fetch(url, { ...options, headers: { ...options.headers, Origin: "null" } })
  }
  new Function("magpie", "document", "location", "fetch", readFileSync(new URL("../page/storage.js", import.meta.url), "utf8"))(
    magpie, { querySelector: () => ({ content: token }) }, { href: base }, fakeFetch,
  )
  const original = { enabled: true, persona: "large", library: { personas: { large: { name: "large", body } } } }
  await magpie.options.set(original)
  assert.equal(original.library.personas.large.body, body)
  assert.equal(saved.library.personas.large.body, undefined)
  assert.equal(storedPersona(saved.library.personas.large.bodyRef), body.trim())
  assert.ok(Buffer.byteLength(JSON.stringify(saved)) < 65536)
  assert.ok(maxRequest < 200 * 1024)
  const bad = { note: "a".repeat(65000) }
  await assert.rejects(magpie.options.set(bad), /metadata/)
})

test("browser upload reports network and proxy HTTP errors without saving incomplete options", async () => {
  for (const [fakeFetch, message] of [
    [async () => { throw new TypeError("Failed to fetch") }, /上传连接失败.*Failed to fetch/],
    [async () => new Response("<html>proxy rejected</html>", { status: 403 }), /HTTP 403/],
    [async () => Response.json({ error: "Invalid upload token; refresh the page" }, { status: 403 }), /Invalid upload token/],
  ]) {
    let wrote = false
    const magpie = { options: { set: async () => { wrote = true } } }
    new Function("magpie", "document", "location", "fetch", readFileSync(new URL("../page/storage.js", import.meta.url), "utf8"))(
      magpie, { querySelector: () => ({ content: token }) }, { href: base }, fakeFetch,
    )
    const draft = { library: { personas: { new: { name: "draft", body: "keep this draft" } } } }
    await assert.rejects(magpie.options.set(draft), message)
    assert.equal(wrote, false)
    assert.equal(draft.library.personas.new.body, "keep this draft")
  }
})
