import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { uiText } from '../i18n/uiText.js'

// Keep the public entry independent from the authenticated SPA and its build plugins.
const root = path.dirname(fileURLToPath(import.meta.url))
const context = path.join(root, 'localContext.js')
const sceneLabels = Object.fromEntries(Object.entries(uiText)
  .filter(([key]) => key.startsWith('scene.') || key.startsWith('excel.import')).map(([key, value]) => [key, value.zh]))
await build({
  configFile: false, root, publicDir: false, envFile: false, base: '/rail/',
  plugins: [
    vue(),
    Components({ dirs: [], dts: false, resolvers: [ElementPlusResolver()] }),
    {
      name: 'public-rail-boundaries',
      generateBundle() {
        for (const id of this.getModuleIds()) {
          const relative = id.replaceAll('\\', '/')
          if (relative.includes('/node_modules/')) continue
          if (/\/src\/(?:App\.vue|main\.|router\/|services\/(?:authSession|railHandoff|api\.)|i18n\/(?:index|uiText)\.)/.test(relative)) {
            this.error('LP dependency in standalone rail tool: ' + relative)
          }
        }
      }
    }
  ],
  resolve: { alias: [
    { find: /^\.\.\/services\/railHandoff\.js$/, replacement: context },
    { find: /^\.\.\/i18n(?:\/uiText(?:\.js)?)?$/, replacement: context }
  ] },
  worker: { format: "es" },
  define: { __SCENE_LABELS__: JSON.stringify(sceneLabels) },
  build: { outDir: path.resolve(root, '../../dist-public/rail'), emptyOutDir: true, sourcemap: false,
    chunkSizeWarningLimit: 1000 }
})

