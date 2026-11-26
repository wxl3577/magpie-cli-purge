import { startService } from "./lib/service.mjs"
import { STORAGE_PORT } from "./lib/storage.mjs"

export default async function CLIpurge(_input, options = {}) {
  const port = Number.isInteger(options.storagePort) && options.storagePort >= 1024 && options.storagePort <= 65535 ? options.storagePort : STORAGE_PORT
  await startService(port)
  return {}
}
