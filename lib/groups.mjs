// options 解析:一份模式、一个人设、agent 白名单。
// 未知键一律忽略,形状不对按默认值处理,绝不抛错。

export const MODES = ["off", "append", "strict"]
export const DEFAULT_MODE = "append"

import { MAX_PERSONA_BYTES, storedPersona } from "./storage.mjs"

// The page and disk store use the same UTF-8 byte limit.
function validBody(body) {
  return typeof body === "string" && body.length <= MAX_PERSONA_BYTES && Buffer.byteLength(body, "utf8") <= MAX_PERSONA_BYTES
}

function obj(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : {}
}

export function libraryOf(options) {
  const lib = obj(options && options.library)
  return { personas: obj(lib.personas) }
}

export function modeOf(options) {
  const m = options && options.mode
  return MODES.includes(m) ? m : DEFAULT_MODE
}

export function personaBody(options) {
  const p = options && libraryOf(options).personas[options.persona]
  if (p && p.bodyRef !== undefined) return storedPersona(p.bodyRef)
  if (!p || !validBody(p.body)) return ""
  return p.body.trim()
}

// personaOf 兼容两种配置:库里的人设键,或直接写正文。
// 库里有这个键就按库取;库里没有就当字符串是正文。两条路都受上限保护。
export function personaOf(options) {
  const o = obj(options)
  const lib = libraryOf(o).personas
  if (typeof o.persona === "string" && Object.prototype.hasOwnProperty.call(lib, o.persona)) {
    return personaBody(o)
  }
  if (!validBody(o.persona)) return ""
  return o.persona.trim()
}

// agentsAllowed 读白名单:空 = 全部放行(老语义,配置缺键时行为不变);
// 非空 = 只有名单里的 ctx.agent 会被改。名单项按 trim 后比较(手改配置时
// 多打一个空格不该静默失效);agent 本身由 plan 先 trim。
export function agentsAllowed(options, agent) {
  const list = options && Array.isArray(options.agents) ? options.agents : []
  if (!list.length) return true
  return list.some((x) => typeof x === "string" && x.trim() === agent)
}

// Missing scope preserves upstream behavior. Any explicit invalid scope is
// restricted and matches nothing; a typo must never enable rewriting globally.
// Use canonical group IDs only, with exact, case-sensitive matching.
export function routeScopeOf(options) {
  const value = options && options.routeScope
  if (value === undefined) return { mode: "all", models: [] }
  const scope = obj(value)
  if (scope.mode === "all") return { mode: "all", models: [] }
  const models = scope.mode === "selected" && Array.isArray(scope.models)
    ? [...new Set(scope.models.filter((s) => typeof s === "string")
      .map((s) => s.trim()).filter((s) => /^group\/[^\s/]+$/.test(s)))]
    : []
  return { mode: "selected", models }
}

export function routeAllowed(options, model) {
  const scope = routeScopeOf(options)
  return scope.mode === "all" ||
    (typeof model === "string" && scope.models.includes(model.trim()))
}

// Native agents run before routing and cannot know the authenticated key or
// selected route. Disable both installation and already-loaded extensions.
export function nativeAllowed(options) {
  return options?.enabled === true && modeOf(options) !== "off" &&
    options.native !== false && routeScopeOf(options).mode === "all"
}

// 门禁默认值:tools 至少 3 条、没有 query 跳过、没有 cwd/session 跳过。
// 这三条都是用来滤掉旁路请求(intent/approval/title/compaction 那点调用),
// 页面可以逐项改。
export const MIN_TOOLS_DEFAULT = 3

// gateOf 读门禁形状:非法值一律回默认。minTools 取整数,负数按 0;
// 两个开关缺失按开(true = 保持跳过逻辑)。
export function gateOf(options) {
  const o = obj(options)
  let minTools = Number.isFinite(o.minTools) ? Math.floor(o.minTools) : MIN_TOOLS_DEFAULT
  if (minTools < 0) minTools = 0
  return {
    minTools,
    skipNoQuery: o.skipNoQuery !== false,
    skipNoEnv: o.skipNoEnv !== false,
  }
}
