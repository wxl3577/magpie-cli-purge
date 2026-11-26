;(async function () {
  try {
    await magpie.ready
    var target = magpie.service
    if (!target) {
      var options = await magpie.options.get()
      target = "http://127.0.0.1:" + (options.storagePort || 3479) + "/"
    }
    var url = new URL(target, location.href)
    var origin = new URL(location.href).searchParams.get("_o")
    if (origin) url.searchParams.set("_o", origin)
    location.replace(url.href)
  } catch (error) {
    document.getElementById("launch-status").textContent = "CLI Purge: " + error.message
  }
})()
