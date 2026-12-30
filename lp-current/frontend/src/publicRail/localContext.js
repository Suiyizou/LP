import { ref } from 'vue'
export const currentLocale = ref('zh-CN')
export function takeRailManifest() { return null }
export function translateUiText(key, locale, params = {}) {
  const labels = __SCENE_LABELS__
  return (labels[key] || key).replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '')
}

