// Small adapter for the documented Magpie page postMessage protocol. The
// service document keeps the same iframe WindowProxy as the launcher.
;(function () {
  var pending = new Map(), next = Date.now(), themes = [], visibility = []
  function call(method, params) {
    return new Promise(function (resolve, reject) {
      var id = ++next
      pending.set(id, { resolve: resolve, reject: reject })
      parent.postMessage({ magpie: 1, id: id, method: method, params: params }, "*")
    })
  }
  function paint(theme) {
    var root = document.documentElement
    root.dataset.theme = theme.dark ? "dark" : "light"
    root.style.colorScheme = theme.dark ? "dark" : "light only"
    root.lang = theme.lang || "en"
    Object.entries(theme.tokens || {}).forEach(function (pair) { root.style.setProperty("--magpie-" + pair[0], pair[1]) })
  }
  var api = window.magpie = {
    theme: {}, options: { get: function () { return call("options.get") }, set: function (options) { return call("options.set", { options: options }) } },
    onTheme: function (fn) { themes.push(fn) }, onVisibility: function (fn) { visibility.push(fn) },
  }
  addEventListener("message", function (event) {
    if (event.source !== parent || !event.data || event.data.magpie !== 1) return
    var message = event.data
    if (message.event === "theme") { api.theme = message.data; paint(message.data); themes.forEach(function (fn) { fn(message.data) }); return }
    if (message.event === "visibility") { visibility.forEach(function (fn) { fn(!!message.data.visible) }); return }
    var waiting = pending.get(message.id)
    if (!waiting) return
    pending.delete(message.id)
    if (message.error) waiting.reject(new Error(message.error)); else waiting.resolve(message.result)
  })
  api.ready = call("hello").then(function (theme) { api.theme = theme; paint(theme); return theme })
})()
