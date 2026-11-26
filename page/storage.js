;(function () {
  var set = magpie.options.set
  var MAX = 8 * 1024 * 1024
  var token = document.querySelector('meta[name="purge-token"]').content
  async function post(path, body) {
    var response
    try {
      response = await fetch(new URL(path, location.href), {
        method: "POST", headers: { "Content-Type": "application/json", "X-Purge-Token": token }, body: JSON.stringify(body),
      })
    } catch (error) {
      throw new Error("人设上传连接失败：" + (error.message || error))
    }
    var result
    try { result = await response.json() } catch (_) { throw new Error("人设上传接口返回 HTTP " + response.status + "，请刷新插件页面后重试。") }
    if (!response.ok) throw new Error(result.error || "Persona upload failed (HTTP " + response.status + ")")
    return result
  }
  var uploaded = new Map()
  async function upload(text) {
    // WeakMap cannot key strings. Cache only the last four bodies, to avoid
    // uploading an unchanged draft again after an options.set retry.
    if (uploaded.has(text)) return uploaded.get(text)
    var bytes = new TextEncoder().encode(text)
    if (bytes.length > MAX) throw new Error("Persona exceeds 8 MiB")
    var begin = await post("api/uploads", { bytes: bytes.length })
    for (var offset = 0, index = 0; offset < bytes.length; offset += 128 * 1024, index++) {
      var part = bytes.subarray(offset, offset + 128 * 1024), binary = ""
      for (var j = 0; j < part.length; j += 8192) binary += String.fromCharCode.apply(null, part.subarray(j, j + 8192))
      await post("api/uploads/" + begin.id, { index: index, data: btoa(binary) })
    }
    var ref = await post("api/uploads/" + begin.id + "/finish", {})
    if (uploaded.size >= 4) uploaded.delete(uploaded.keys().next().value)
    uploaded.set(text, ref)
    return ref
  }
  magpie.options.set = async function (options) {
    var next = { ...options, library: { ...(options.library || {}), personas: { ...((options.library || {}).personas || {}) } } }
    var personas = next.library.personas
    for (var id of Object.keys(personas)) {
      var item = personas[id]
      if (item && typeof item.body === "string") {
        var ref = await upload(item.body)
        personas[id] = { ...item, ...ref }
        delete personas[id].body
      }
    }
    // Keep metadata under the host's 64 KiB request envelope as well.
    if (new TextEncoder().encode(JSON.stringify(next)).length > 60 * 1024) throw new Error("Persona names and metadata exceed the settings limit")
    return set(next)
  }
})()
