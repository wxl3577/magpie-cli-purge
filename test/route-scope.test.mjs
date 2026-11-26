import assert from "node:assert/strict"
import { test } from "node:test"
import { nativeAllowed, routeAllowed, routeScopeOf } from "../lib/groups.mjs"
import { plan } from "../lib/purge.mjs"

const selected = { routeScope: { mode: "selected", models: ["group/purge-coding"] } }

test("missing scope and explicit all preserve upstream behavior", () => {
  for (const options of [undefined, {}, { routeScope: { mode: "all" } }]) {
    assert.equal(routeAllowed(options, "provider/model"), true)
    assert.equal(routeAllowed(options, undefined), true)
  }
})

test("selected groups use exact case-sensitive canonical IDs", () => {
  assert.equal(routeAllowed(selected, "group/purge-coding"), true)
  assert.equal(routeAllowed(selected, " group/purge-coding "), true)
  for (const model of [undefined, null, "", "purge-coding", "group/Purge-coding", "group/purge-coding-extra", "chat/group/purge-coding", "provider/model"]) {
    assert.equal(routeAllowed(selected, model), false, String(model))
  }
  assert.deepEqual(routeScopeOf({ routeScope: { mode: "selected", models: [" group/a ", "group/a", 7, "group/b", "group/*/x", "provider/x", "group/a b"] } }),
    { mode: "selected", models: ["group/a", "group/b"] })
})

test("empty or malformed explicit scopes match nothing", () => {
  for (const routeScope of [null, false, [], "all", {}, { mode: "typo" }, { mode: "selected" }, { mode: "selected", models: [] }, { mode: "selected", models: "group/purge-coding" }]) {
    assert.equal(routeAllowed({ routeScope }, "group/purge-coding"), false, JSON.stringify(routeScope))
    assert.equal(nativeAllowed({ enabled: true, routeScope }), false)
  }
})

test("scope is an additional gate and only host ctx.model is consulted", () => {
  const body = { model: "group/purge-coding", metadata: { model: "group/purge-coding" }, messages: [{ role: "system", content: "host" }] }
  const options = { ...selected, mode: "strict", minTools: 0, skipNoQuery: false, skipNoEnv: false, agents: ["claude"] }
  const before = JSON.stringify(body)
  assert.equal(plan(body, "chat", options, { agent: "claude", model: "provider/model" }).act, false)
  assert.equal(plan(body, "chat", options, { agent: "claude" }).act, false)
  assert.equal(plan(body, "chat", options, { agent: "codex", model: "group/purge-coding" }).act, false)
  assert.equal(plan(body, "chat", options, { agent: "claude", model: "group/purge-coding" }).act, true)
  assert.equal(JSON.stringify(body), before)
})

test("native extension requires global scope and respects native:false", () => {
  const options = { enabled: true, mode: "append" }
  assert.equal(nativeAllowed(options), true)
  assert.equal(nativeAllowed({ ...options, ...selected }), false)
  assert.equal(nativeAllowed({ ...options, native: false }), false)
  assert.equal(nativeAllowed({ ...options, mode: "off" }), false)
  assert.equal(nativeAllowed({ ...options, enabled: false }), false)
})
