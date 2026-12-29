import { parseManifest } from './manifest.js'
self.onmessage = async ({ data }) => {
  try {
    const result = await parseManifest(data)
    self.postMessage(result)
  } catch {
    self.postMessage({rows: [], errors: ['无法读取文件。请用模板重新保存清单并重试。']})
  }
}

