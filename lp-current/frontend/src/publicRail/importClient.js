import { railText, railLocale } from '../i18n/publicRailMessages.js'
const prepared = new WeakMap()
const MAX_TEXT = 12000
const abortError = () => new DOMException(railText('recognitionCanceled'), 'AbortError')
function guard(signal) {
  if (signal?.aborted) throw abortError()
}
function validateFile(file) {
  if (!file?.size || file.size > 5 * 1024 * 1024) throw Error(railText('chooseANonEmptyFile'))
}

function parseLocally(data, signal) {
  guard(signal)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parseWorker.js', import.meta.url), { type: 'module' })
    const stop = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      worker.terminate()
    }
    const abort = () => { stop(); reject(abortError()) }
    const timer = setTimeout(() => {
      stop()
      reject(Error(railText('readTimedOutSplitOr')))
    }, 18000)
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = e => { stop(); resolve(e.data) }
    worker.onerror = worker.onmessageerror = () => {
      stop()
      reject(Error(railText('checkTheContentOrRefresh')))
    }
    try { worker.postMessage({ ...data, locale: railLocale() }) }
    catch (e) { stop(); reject(e) }
  })
}

// Build the confirmation preview entirely in the browser. Keep it bound to the
// selected File, rather than parsing a possibly different file after consent.
export async function prepareTable(file, signal) {
  guard(signal)
  validateFile(file)
  if (!prepared.has(file)) {
    const result = await parseLocally({ mode: 'excel', file, extract: true }, signal)
    if (result.errors?.length) throw Error(result.errors[0])
    prepared.set(file, result)
  }
  return prepared.get(file)
}

function dataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error(railText('chooseADifferentImage')))
    reader.readAsDataURL(blob)
  })
}
async function jpeg(file, signal) {
  validateFile(file)
  if (!/^image\/(?:png|jpeg|webp)$/i.test(file.type) && !/\.(?:png|jpe?g|webp)$/i.test(file.name))
    throw Error(railText('selectAPngJpgOr'))
  const image = new Image()
  const url = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')
  try {
    image.src = url
    await image.decode().catch(() => { throw Error(railText('chooseAClearerScreenshot')) })
    const w = image.naturalWidth, h = image.naturalHeight
    if (!w || !h) throw Error(railText('invalidSourceImageDimensions'))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error(railText('useABrowserWithImage'))
    // Re-encode the pixels, keeping the original file and metadata off the wire.
    const scale = Math.min(1, 2048 / Math.max(w, h))
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.91, 0.81, 0.69, 0.54, 0.42]) {
      guard(signal)
      const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (result && result.type === 'image/jpeg' && result.size <= 1400000) return dataURL(result)
    }
    throw Error(railText('imageStillTooLargeCrop'))
  } finally {
    canvas.width = canvas.height = 0
    URL.revokeObjectURL(url)
  }
}

async function post(payload, signal) {
  guard(signal)
  const request = new AbortController()
  const abort = () => request.abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(abort, 100000)
  try {
    const response = await fetch('/rail/recognize', {
      method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Rail-Import': '1' },
      signal: request.signal, body: JSON.stringify(payload)
    })
    const data = await response.json().catch(() => null)
    guard(request.signal)
    if (response.status !== 200) throw Error(data?.errors?.[0] || (response.status === 429
      ? railText('tooManyRequestsTryLater') : railText('aiRecognitionUnavailableTryLater')))
    if (!Array.isArray(data?.rows) || !Array.isArray(data.errors)) throw Error(railText('invalidResultsTryAgain'))
    return data
  } catch (e) {
    guard(signal)
    if (request.signal.aborted) throw Error(railText('aiTimedOutSplitThe'))
    if (e instanceof TypeError) throw Error(railText('connectionFailedTryLater'))
    throw e
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
  }
}

export async function recognize({ mode, file, text, ai, signal }) {
  guard(signal)
  if (mode === 'image') {
    if (!ai) throw Error(railText('confirmAiRecognitionFirst'))
    return post({ mode, image: await jpeg(file, signal) }, signal)
  }
  if (mode === 'excel') {
    validateFile(file)
    if (!ai) return parseLocally({ mode, file }, signal)
    text = (await prepareTable(file, signal)).text
  } else if (mode !== 'text') throw Error(railText('chooseAListSource'))
  if (typeof text !== 'string' || !text.trim()) throw Error(railText('enterCargoDetails'))
  if (text.length > MAX_TEXT) throw Error(railText('splitTheTextIntoParts'))
  if (!ai) return parseLocally({ mode, text }, signal)
  return post({ mode, text }, signal)
}
