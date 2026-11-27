import assert from "node:assert/strict"
import { test } from "node:test"
import { createServer } from "node:http"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"

const home = mkdtempSync(join(tmpdir(), "purge-lifecycle-"))
process.env.MAGPIE_CLI_PURGE_HOME = home
const { ensureService } = await import("../lib/lifecycle.mjs")
const { default: plugin } = await import("../index.mjs")

test("host overlap does not block plugin loading and service takes over after the old host exits", async () => {
  const old = createServer((_req, res) => res.end("old host"))
  await new Promise((resolve) => old.listen(0, "127.0.0.1", resolve))
  const port = old.address().port
  const task = ensureService(port)
  try {
    assert.equal(ensureService(port), task)
    let loaded = false
    plugin({}, { storagePort: port }).then(() => { loaded = true })
    await delay(30)
    assert.equal(loaded, true, "a draining old host must not block gateway-hook registration")
    assert.equal(await (await fetch("http://127.0.0.1:" + port)).text(), "old host")
    await new Promise((resolve) => old.close(resolve))
    await task.ready
    const page = await fetch("http://127.0.0.1:" + port)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /name="purge-token"/)
    assert.equal(ensureService(port), task)
  } finally {
    if (old.listening) await new Promise((resolve) => old.close(resolve))
    await task.close()
  }
})

test("waiting for an occupied port can be cancelled without affecting its owner", async () => {
  const other = createServer((_req, res) => res.end("unrelated service"))
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve))
  const port = other.address().port
  const task = ensureService(port)
  try {
    await delay(30)
    await task.close()
    assert.equal(await (await fetch("http://127.0.0.1:" + port)).text(), "unrelated service")
    await new Promise((resolve) => other.close(resolve))
    const replacement = ensureService(port)
    assert.notEqual(replacement, task)
    await replacement.ready
    await replacement.close()
  } finally {
    if (other.listening) await new Promise((resolve) => other.close(resolve))
    await task.close()
    rmSync(home, { recursive: true, force: true })
  }
})
